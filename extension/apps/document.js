// The configuration file, as Bar Settings and the store edit it.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {loadConfig, ACCENTS, yaruAccent} from '../lib/config.js';
import {watch} from '../watch.js';

export const esc = t => GLib.markup_escape_text(String(t), -1), read = p => new TextDecoder().decode(GLib.file_get_contents(p)[1]), exists = p => GLib.file_test(p, GLib.FileTest.EXISTS);
export const ls = d => { const out = []; try { const e = Gio.File.new_for_path(d).enumerate_children('standard::name,standard::type', 0, null); let i; while ((i = e.next_file(null))) if (i.get_file_type() === Gio.FileType.DIRECTORY) out.push(i.get_name()); } catch { /* none */ } return out.sort(); };

/** GNOME's accent color, as the bar uses it. */
export function accent() { const ubuntu = GLib.get_os_info('ID') === 'ubuntu'; try { const s = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'}); return s.settings_schema.has_key('accent-color') ? ACCENTS(ubuntu)[s.get_string('accent-color')] : yaruAccent(s.get_string('gtk-theme')); } catch { return null; } }
/** The main configuration file: every edit is checked before it's saved, and can be undone. */
export class Document {
    constructor(extPath, set = '') {
        const ext = this.ext = {path: extPath}; this.path = set || `${GLib.get_user_config_dir()}/shellrail/config.json`; this.root = GLib.path_get_dirname(this.path); this.undos = []; this.redos = []; this.listeners = [];
        if (!exists(this.path)) { GLib.mkdir_with_parents(this.root, 0o755); GLib.file_set_contents(this.path, read(`${ext.path}/default-config.json`)); } this.text = read(this.path); this.io = {home: GLib.get_home_dir(), read: p => p === this.path ? this.text : read(p), findTheme: (id, r) => [`${r}/themes/${id}`, `${ext.path}/themes/${id}`].find(d => exists(`${d}/config.json`)), findPackage: (id, v, r) => { const b = `${r}/packages/${id}`, n = v ?? ls(b).at(-1); return n && exists(`${b}/${n}/package.json`) ? `${b}/${n}` : null; }};
        this.monitor = watch(this.path, () => { try { const t = read(this.path); if (t !== this.text) { this.text = t; this.changed(); } } catch { /* being replaced */ } });
    }
    get json() { try { return JSON.parse(this.text); } catch { return null; } }
    check(text) { const old = this.text; this.text = text; try { return {result: loadConfig(this.io, this.path, {accent: accent()})}; } catch (e) { return {error: e.message}; } finally { this.text = old; } }
    save(text, history = true) { const {error} = this.check(text); if (error) return error; if (history) { this.undos.push(this.text); this.redos = []; } this.text = text; GLib.file_set_contents(this.path, text); this.changed(); return null; }
    edit(f) { const j = this.json; if (!j) { this.say('Fix the configuration file first.'); return null; } f(j); const e = this.save(`${JSON.stringify(j, null, 2)}\n`); if (e) { this.say(e); this.changed(); } return e; }
    undo() { const t = this.undos.pop(); if (t !== undefined) { this.redos.push(this.text); this.save(t, false); } } redo() { const t = this.redos.pop(); if (t !== undefined) { this.undos.push(this.text); this.save(t, false); } }
    changed() { this.listeners.forEach(f => f()); }
}
