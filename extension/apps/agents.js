// Turning the hooks for Claude Code and Codex on and off in their own settings files.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {addHooks, hasHooks, removeHooks} from '../lib/agents.js';

const home = GLib.get_home_dir(), exists = p => GLib.file_test(p, GLib.FileTest.EXISTS), read = p => new TextDecoder().decode(GLib.file_get_contents(p)[1]);
const folder = agent => agent === 'claude' ? GLib.getenv('CLAUDE_CONFIG_DIR') || `${home}/.claude` : GLib.getenv('CODEX_HOME') || `${home}/.codex`;
export const settingsFile = agent => `${folder(agent)}/${agent === 'claude' ? 'settings.json' : 'hooks.json'}`;
export const hasAgent = agent => exists(folder(agent));
export function isOn(agent) { try { return hasHooks(JSON.parse(read(settingsFile(agent)))); } catch { return false; } }
/** Returns the copy it kept of the old file, or ''. A file that can't be read is left alone. */
export function setHooks(agent, on, ext, keep = on) {
    const path = settingsFile(agent), had = exists(path); if (!had && !on) return ''; let j = {}; if (had && read(path).trim()) try { j = JSON.parse(read(path)); } catch (e) { throw new Error(`${path} can’t be read: ${e.message}`); } if (j === null || typeof j !== 'object' || Array.isArray(j)) throw new Error(`${path} isn’t in a form Shellrail knows.`);
    if (agent === 'codex' && on && !had) { const toml = `${folder(agent)}/config.toml`; if (exists(toml) && /^\s*\[+hooks(\.(?!state)|\])/m.test(read(toml))) throw new Error('Your Codex hooks are in config.toml, and Codex wants them in one place. Shellrail can’t add its own there.'); }
    if (on) addHooks(j, agent, ext); else removeHooks(j); let to = path; for (let i = 0; i < 9 && GLib.file_test(to, GLib.FileTest.IS_SYMLINK); i++) to = GLib.canonicalize_filename(GLib.file_read_link(to), GLib.path_get_dirname(to));
    const f = Gio.File.new_for_path(to), mode = had ? f.query_info('unix::mode', 0, null).get_attribute_uint32('unix::mode') & 0o777 : 0o600, copy = `${to}.before-shellrail`; if (had && keep) f.copy(Gio.File.new_for_path(copy), Gio.FileCopyFlags.OVERWRITE | Gio.FileCopyFlags.ALL_METADATA, null, null);
    GLib.file_set_contents_full(to, `${JSON.stringify(j, null, 2)}\n`, GLib.FileSetContentsFlags.CONSISTENT, mode); f.set_attribute_uint32('unix::mode', mode, 0, null); return had && keep ? copy : '';
}
/** Shellrail moved to another folder: point hooks that are on to it. Codex asks once more whether to trust them. */
export function moveHooks(agent, ext) { if (!isOn(agent)) return false; const j = JSON.parse(read(settingsFile(agent))), was = JSON.stringify(j); if (JSON.stringify(addHooks(j, agent, ext)) === was) return false; setHooks(agent, true, ext, false); return true; }
