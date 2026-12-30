// Run by Claude Code and Codex when they need permission, and when a turn starts or ends. Argument: claude or codex.
// Anything unexpected ends without an answer, and then the program asks in the terminal as usual.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GioUnix from 'gi://GioUnix';
import {exit} from 'system';
import {answeredIn} from '../lib/agents.js';

const LIMIT = 1024 * 1024, NAME = 'org.gnome.Shell', PATH = '/org/gnome/Shell/Extensions/Shellrail', IFACE = 'org.gnome.Shell.Extensions.Shellrail';
const text = b => new TextDecoder().decode(b), read = p => { try { return text(GLib.file_get_contents(p)[1]); } catch { return ''; } };
/** This process and the ones that started it, up to the terminal. */
function family() { const out = []; let p = String(new Gio.Credentials().get_unix_pid()); for (let i = 0; i < 25 && Number(p) > 1; i++) { out.push(Number(p)); p = /^PPid:\s*(\d+)/m.exec(read(`/proc/${p}/status`))?.[1] ?? '0'; } return out; }
function stdin() { const s = new GioUnix.InputStream({fd: 0, close_fd: false}), parts = []; let n = 0; for (;;) { const b = s.read_bytes(65536, null).toArray(); if (!b.length) break; n += b.length; if (n > LIMIT) exit(0); parts.push(b); } const all = new Uint8Array(n); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; } return text(all); }
/** Leave when the request was answered in the terminal: Claude writes that in its session file. */
function watch(j) {
    const f = Gio.File.new_for_path(j.transcript_path), found = {}; let at = -1, rest = '';
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
        try { const size = f.query_info('standard::size', 0, null).get_size(); if (at < 0) at = Math.max(0, size - LIMIT); if (size <= at) return GLib.SOURCE_CONTINUE; const s = f.read(null); s.seek(at, GLib.SeekType.SET, null); const b = s.read_bytes(Math.min(size - at, 4 * LIMIT), null); s.close(null); at += b.get_size(); const lines = (rest + text(b.toArray())).split('\n'); rest = lines.pop(); if (answeredIn(lines, j.tool_name, j.tool_input, found)) exit(0); } catch { /* not there, or not readable */ } return GLib.SOURCE_CONTINUE;
    });
}
const agent = ARGV[0], loop = new GLib.MainLoop(null, false);
try {
    const raw = stdin(), j = JSON.parse(raw), bus = Gio.bus_get_sync(Gio.BusType.SESSION, null), pids = family(), pid = pids.find(p => read(`/proc/${p}/cmdline`).split('\0').slice(0, 2).some(a => /(^|\/)(claude|codex)$/.test(a))) ?? 0, meta = JSON.stringify({pid, pids}), call = (m, args, wait, done) => bus.call(NAME, PATH, IFACE, m, new GLib.Variant('(sss)', args), null, Gio.DBusCallFlags.NO_AUTO_START, wait, null, done);
    if (j.hook_event_name === 'PermissionRequest') { if (agent === 'claude' && j.transcript_path) watch(j); call('AgentAsks', [agent, raw, meta], 595000, (_b, r) => { let out = ''; try { [out] = bus.call_finish(r).deepUnpack(); } catch { /* no bar */ } if (out) print(out); loop.quit(); }); }
    else call('AgentSays', [agent, JSON.stringify({session_id: j.session_id, cwd: j.cwd, hook_event_name: j.hook_event_name, transcript_path: j.transcript_path}), meta], 2000, () => loop.quit());
    loop.run();
} catch { /* the terminal takes over */ }
exit(0);
