// Reading store items from disk, for the shell and the store app.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
export const itemFiles = {
    /** The names in a folder of plain, small files; null when it holds anything else. */
    list(dir) {
        const out = []; let e = null; try { e = Gio.File.new_for_path(dir).enumerate_children('standard::name,standard::type,standard::size', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null); let i; while ((i = e.next_file(null))) { if (i.get_file_type() !== Gio.FileType.REGULAR || i.get_size() > 200000) return null; out.push(i.get_name()); } } catch { return null; } finally { e?.close(null); } return out.sort();
    },
    read: p => new TextDecoder('utf-8', {fatal: true}).decode(GLib.file_get_contents(p)[1]),
};
