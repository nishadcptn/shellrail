// Tells when files change, in the bar and in the settings alike.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const stamp = p => { try { const i = Gio.File.new_for_path(p).query_info('time::modified,time::modified-usec,standard::size', 0, null); return `${i.get_attribute_uint64('time::modified')}.${i.get_attribute_uint32('time::modified-usec')} ${i.get_size()}`; } catch { return ''; } };
/**
 * Watch a file or folder, and run(file, other) when it changes. Linux allows only so many watchers for one person, and
 * other apps can use them all up: then this looks at `files` every few seconds instead.
 */
export function watch(path, run, files = [path], folder = false) {
    try { const f = Gio.File.new_for_path(path), m = folder ? f.monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null) : f.monitor_file(Gio.FileMonitorFlags.WATCH_MOVES, null); m.connect('changed', (_m, a, b) => run(a, b)); return {cancel: () => m.cancel()}; } catch {
        const seen = new Map(files.map(p => [p, stamp(p)])); let id = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 3, () => { for (const p of files) { const s = stamp(p); if (s !== seen.get(p)) { seen.set(p, s); run(Gio.File.new_for_path(p), null); } } return id ? GLib.SOURCE_CONTINUE : GLib.SOURCE_REMOVE; });
        return {cancel: () => { if (id) GLib.source_remove(id); id = 0; }};
    }
}
