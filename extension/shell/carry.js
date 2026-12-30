// Shellrail was called Capsule Bar until 0.4.0. Copy that version's settings the first time this one starts.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const OLD = 'capsule-bar', NEW = 'shellrail';
const has = p => GLib.file_test(p, GLib.FileTest.EXISTS);
function copy(from, to) {
    const src = Gio.File.new_for_path(from), kind = src.query_file_type(Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);
    if (kind === Gio.FileType.DIRECTORY) {
        GLib.mkdir_with_parents(to, 0o700); const e = src.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);
        for (let i; (i = e.next_file(null));) copy(`${from}/${i.get_name()}`, `${to}/${i.get_name()}`); e.close(null);
    } else if (!has(to)) src.copy(Gio.File.new_for_path(to), Gio.FileCopyFlags.NOFOLLOW_SYMLINKS | Gio.FileCopyFlags.ALL_METADATA, null, null);
}
/** The old files stay where they are. The settings file is written last, so a copy that fails halfway is tried again. */
export function carryOver(config = GLib.get_user_config_dir(), state = GLib.get_user_state_dir()) {
    const from = `${config}/${OLD}`, to = `${config}/${NEW}`, file = `${from}/config.json`; if (has(`${to}/config.json`) || !has(file)) return false;
    try {
        if (has(`${state}/${OLD}`)) copy(`${state}/${OLD}`, `${state}/${NEW}`);
        GLib.mkdir_with_parents(to, 0o755); const e = Gio.File.new_for_path(from).enumerate_children('standard::name', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);
        for (let i; (i = e.next_file(null));) if (i.get_name() !== 'config.json') copy(`${from}/${i.get_name()}`, `${to}/${i.get_name()}`); e.close(null);
        const text = new TextDecoder().decode(GLib.file_get_contents(file)[1]).replaceAll(`.config/${OLD}/`, `.config/${NEW}/`).replaceAll(`${OLD}@nishadcptn.github.io/bin/${OLD}`, `${NEW}@nishadcptn.github.io/bin/${NEW}`);
        GLib.file_set_contents(`${to}/config.json`, text); return true;
    } catch (e) { console.error(`[shellrail] settings from Capsule Bar: ${e.message}`); return false; }
}
