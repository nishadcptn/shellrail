// Getting store items, checking them, and putting them on disk and in the configuration.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {readItem, readCatalog, mergeCatalogs, access, validId, addWidget, removeWidget, useIcons, iconsOf, installed, newer, STORE_URL} from '../lib/store.js';
import {itemFiles} from '../lib/files.js';
import {exists, ls} from './document.js';

const sha = bytes => GLib.compute_checksum_for_bytes(GLib.ChecksumType.SHA256, bytes);
const curl = (url, max) => new Promise((ok, no) => {
    try { const p = Gio.Subprocess.new(['curl', '-fsSL', '--max-time', '20', '--max-filesize', String(max), '--proto', /^http:\/\/127\.0\.0\.1[:/]/.test(url) ? '=http' : '=https', '--', url], Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE); p.communicate_async(null, null, (x, r) => { try { const [, out] = x.communicate_finish(r); if (x.get_successful()) ok(out); else no(new Error('The download failed. Check your connection.')); } catch (e) { no(e); } }); } catch (e) { no(e); }
});

/** Where an installed item lives. */
export const home = (doc, item) => item.kind === 'icons' ? `${doc.root}/icons/${item.id}` : `${doc.root}/packages/${item.id}/${item.version}`;
function wipe(dir) { const f = Gio.File.new_for_path(dir); let e; try { e = f.enumerate_children('standard::name,standard::type', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null); } catch { return; } let i; while ((i = e.next_file(null))) if (i.get_file_type() !== Gio.FileType.DIRECTORY) f.get_child(i.get_name()).delete(null); e.close(null); f.delete(null); }
/** Write a whole folder beside its place, then swap it in, so a failure never leaves half an item. */
export function writeFolder(dir, files) {
    const parent = GLib.path_get_dirname(dir), tmp = `${parent}/.new-${GLib.path_get_basename(dir)}-${GLib.random_int()}`; GLib.mkdir_with_parents(tmp, 0o755);
    try { for (const [n, b] of Object.entries(files)) Gio.File.new_for_path(`${tmp}/${n}`).replace_contents(b, null, false, Gio.FileCreateFlags.NONE, null); wipe(dir); Gio.File.new_for_path(tmp).move(Gio.File.new_for_path(dir), Gio.FileCopyFlags.NONE, null, null); } catch (e) { wipe(tmp); throw e; }
}
const contents = (dir, names) => Object.fromEntries(names.map(n => [n, GLib.file_get_contents(`${dir}/${n}`)[1]]));

export class Store {
    constructor(doc, extPath) { this.doc = doc; this.local = `${extPath}/store`; this.cache = `${GLib.get_user_cache_dir()}/capsule-bar/store`; this.url = (doc.json?.gnome?.store?.url ?? STORE_URL).replace(/\/?$/, '/'); if (this.url === '/') this.url = ''; this.online = []; this.bundled = ls(this.local).map(id => { const dir = `${this.local}/${id}`, i = readItem(itemFiles, dir); return i.problems.length ? null : {...i.manifest, access: access(i), dir}; }).filter(Boolean); }
    get items() { return mergeCatalogs(this.bundled, this.online).sort((a, b) => b.kind.localeCompare(a.kind) || a.name.localeCompare(b.name)); }
    /** Ask the online store, when there is one. */
    async refresh() { if (!this.url) return; this.online = readCatalog(JSON.parse(new TextDecoder().decode((await curl(`${this.url}catalog.json`, 2000000)).toArray()))); }
    /** One file of an online item. It must be exactly the file the catalog lists. */
    async file(item, name) {
        const path = `${this.cache}/${item.id}-${item.version}/${name}`; if (exists(path) && sha(new GLib.Bytes(GLib.file_get_contents(path)[1])) === item.files[name]) return path;
        const b = await curl(`${this.url}${item.id}/${encodeURIComponent(name)}`, 200000); if (sha(b) !== item.files[name]) throw new Error('This item doesn’t match the store’s list, so it wasn’t used.'); GLib.mkdir_with_parents(GLib.path_get_dirname(path), 0o700); Gio.File.new_for_path(path).replace_contents(b.toArray(), null, false, Gio.FileCreateFlags.NONE, null); return path;
    }
    /** The item's folder and what it's really able to do, read from its own files. */
    async open(item) {
        let {dir} = item; if (!dir) { dir = `${this.cache}/${item.id}-${item.version}`; const extra = itemFiles.list(dir)?.filter(n => !(n in item.files)) ?? []; extra.forEach(n => Gio.File.new_for_path(`${dir}/${n}`).delete(null)); const names = Object.keys(item.files); for (let i = 0; i < names.length; i += 8) await Promise.all(names.slice(i, i + 8).map(n => this.file(item, n))); }
        const r = readItem(itemFiles, dir); if (!r.problems.length && (r.manifest.id !== item.id || r.manifest.version !== item.version)) r.problems.push('Its name or version isn’t what the store lists'); if (r.problems.length) throw new Error(`${item.name} can’t be installed. ${r.problems[0]}.`); return {...r, dir};
    }
    /** What's installed now: {version, on, item}. `on` is false for an icon pack that isn't in use. */
    status(id, kind) {
        const j = this.doc.json ?? {}, at = kind === 'icons' ? `${this.doc.root}/icons/${id}` : (p => p && `${this.doc.root}/packages/${id}/${p.version ?? ls(`${this.doc.root}/packages/${id}`).at(-1)}`)((j.packages ?? []).find(p => p.id === id)); if (!at || !exists(`${at}/package.json`)) return null;
        const item = readItem(itemFiles, at); if (!item.manifest) return null; return {version: item.manifest.version, on: kind === 'icons' ? iconsOf(j) === id : installed(j, id), item, dir: at};
    }
    /** Items on this computer that came from the store, a shared folder or "Create your own". */
    mine() { const ids = [...ls(`${this.doc.root}/icons`).map(id => [id, 'icons']), ...(this.doc.json?.packages ?? []).map(p => [p.id, 'widget'])]; return ids.filter(([id]) => validId(id)).map(([id, k]) => this.status(id, k)).filter(Boolean).map(s => { const listed = this.items.find(i => i.id === s.item.manifest.id); return {...s.item.manifest, access: access(s.item), dir: s.dir, update: listed && newer(listed.version, s.version) ? listed : null}; }); }
    remove(item) {
        const e = this.doc.edit(j => { if (item.kind === 'icons') { if (iconsOf(j) === item.id) useIcons(j, null); } else removeWidget(j, item.id); }); if (e) return e;
        const dir = Gio.File.new_for_path(item.kind === 'icons' ? `${this.doc.root}/icons/${item.id}` : `${this.doc.root}/packages/${item.id}`); try { if (dir.query_exists(null)) dir.trash(null); } catch { /* it stays on disk, switched off */ } return null;
    }
}
/** Copy a checked item in and switch it on. Returns an error message or null. */
export function addItem(doc, opened, settings) {
    const {manifest: m, dir, files} = opened, to = home(doc, m); if (dir !== to) writeFolder(to, contents(dir, files)); return doc.edit(j => { if (m.kind === 'icons') useIcons(j, m.id); else addWidget(j, m.id, m.version, settings); });
}
export function saveMade(doc, {manifest, config}) { const enc = o => new TextEncoder().encode(`${JSON.stringify(o, null, 2)}\n`); writeFolder(home(doc, manifest), {'package.json': enc(manifest), 'config.json': enc(config)}); return doc.edit(j => addWidget(j, manifest.id, manifest.version)); }
export function shareMade(folder, {manifest, config}) { const enc = o => new TextEncoder().encode(`${JSON.stringify(o, null, 2)}\n`), {made: _m, ...rest} = manifest, dir = `${folder}/${manifest.id}`; if (exists(dir)) throw new Error(`“${manifest.id}” is already in that folder.`); writeFolder(dir, {'package.json': enc(rest), 'config.json': enc(config)}); return dir; }

