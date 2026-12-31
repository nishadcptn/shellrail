// Looking for a new version and installing it. Shared by the shell, Bar Settings and the update window.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {readReleases, pick, safeUrl} from '../lib/updates.js';

const ID = 'shellrail@nishadcptn.github.io', dir = () => `${GLib.get_user_state_dir()}/shellrail`;
const read = p => new TextDecoder().decode(GLib.file_get_contents(p)[1]);
export const statePath = () => `${dir()}/update.json`;
/** {checked, release, blocked, later, told, running, gnome}. The shell writes the last two when it starts. */
export function readState() { try { const s = JSON.parse(read(statePath())); return s && typeof s === 'object' ? s : {}; } catch { return {}; } }
export function saveState(change) { const s = {...readState(), ...change}; GLib.mkdir_with_parents(dir(), 0o700); GLib.file_set_contents_full(statePath(), JSON.stringify(s), GLib.FileSetContentsFlags.CONSISTENT, 0o600); return s; }
/** The version on disk. Until the next login it can be newer than the one running. */
export function installedVersion(path) { try { return JSON.parse(read(`${path}/metadata.json`))['version-name'] ?? '0.0.0'; } catch { return '0.0.0'; } }
/** Only a copy in the user's own folder is replaced: not one from a system package, nor a link to somebody's working copy. */
export const canUpdate = path => { const home = `${GLib.get_user_data_dir()}/gnome-shell/extensions/${ID}`; return path === home && !GLib.file_test(home, GLib.FileTest.IS_SYMLINK); };

/** The copy from Shellrail's .deb: apt replaces that one, and the bar only says when there's something new. */
export const fromApt = path => path === `/usr/share/gnome-shell/extensions/${ID}` && GLib.file_test('/var/lib/dpkg/info/shellrail.list', GLib.FileTest.EXISTS);
/** Whether apt knows where to find new versions, or only this one file was downloaded. */
export const aptSource = () => GLib.file_test('/etc/apt/sources.list.d/shellrail.sources', GLib.FileTest.EXISTS);
export const APT = 'sudo apt update && sudo apt install --only-upgrade shellrail';

const start = (argv, flags) => Gio.Subprocess.new(argv, flags);
const wait = p => new Promise((ok, no) => p.communicate_async(null, null, (x, r) => { try { const [, out] = x.communicate_finish(r); ok(x.get_successful() ? out ?? new GLib.Bytes(new Uint8Array()) : null); } catch (e) { no(e); } }));
// -q ignores the user's curl settings, and the browser name says nothing about this computer.
const curl = (url, ...args) => ['curl', '-q', '-fsSL', '-A', 'Shellrail', '--proto', url.startsWith('http://') ? '=http' : '=https', ...args, '--', url];

/** Read the list of versions and remember what it says. */
export async function check(url, gnome) {
    if (!safeUrl(url)) throw new Error('The address for updates isn’t valid.');
    const out = await wait(start(curl(url, '--max-time', '20', '--max-filesize', '200000'), Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE)); if (!out) throw new Error('Couldn’t reach shellrail.space. Check your connection.');
    return saveState({checked: Date.now(), ...pick(readReleases(new TextDecoder().decode(out.toArray())), gnome)});
}

/** One download and install. `progress` gets 0 to 1. Until the last step nothing on this computer has changed. */
export class Install {
    constructor(release, path) { this.release = release; this.path = path; this.cancelled = false; this.installing = false; }
    /** Too late once GNOME has started replacing the files. */
    cancel() { if (this.installing) return false; this.cancelled = true; this._p?.force_exit(); return true; }
    async run(progress = () => {}) {
        const {release: r, path} = this, tmp = GLib.Dir.make_tmp('shellrail-XXXXXX'), file = `${tmp}/shellrail.zip`, f = Gio.File.new_for_path(file); let timer = 0;
        try {
            this._p = start(curl(r.url, '--max-time', '300', '--max-filesize', String(r.size), '-o', file), Gio.SubprocessFlags.STDERR_SILENCE);
            timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 120, () => { try { progress(Math.min(1, f.query_info('standard::size', 0, null).get_size() / r.size)); } catch { /* not started */ } return GLib.SOURCE_CONTINUE; });
            const got = await wait(this._p); GLib.source_remove(timer); timer = 0; if (this.cancelled) return false; if (!got) throw new Error('The download failed, so nothing was changed. Check your connection.');
            const [, bytes] = GLib.file_get_contents(file); if (GLib.compute_checksum_for_bytes(GLib.ChecksumType.SHA256, new GLib.Bytes(bytes)) !== r.sha256) throw new Error('The download was damaged, so nothing was changed.');
            progress(1); this.installing = true; if (!await wait(start(['gnome-extensions', 'install', '--force', file], Gio.SubprocessFlags.STDERR_SILENCE)) || installedVersion(path) !== r.version) throw new Error('GNOME couldn’t install the update.');
            await wait(start(['chmod', '+x', `${path}/bin/shellrail`], Gio.SubprocessFlags.STDERR_SILENCE));
            // the bar watches this file too: installing replaces the folder it watched, and it could miss that
            try { saveState({installed: r.version}); } catch { /* it finds out within the hour */ } return true;
        } finally { if (timer) GLib.source_remove(timer); try { f.delete(null); } catch { /* never written */ } GLib.rmdir(tmp); }
    }
}
/** GNOME shows its own question before anything closes. */
export function logOut() { return new Promise((ok, no) => Gio.DBus.session.call('org.gnome.SessionManager', '/org/gnome/SessionManager', 'org.gnome.SessionManager', 'Logout', new GLib.Variant('(u)', [0]), null, 0, -1, null, (c, r) => { try { c.call_finish(r); ok(); } catch (e) { no(e); } })); }
