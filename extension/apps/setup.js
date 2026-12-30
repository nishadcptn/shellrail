// Save your setup to a file, or use one from a file. Arguments: configuration file, then save, open or the path of a setup.
import Adw from 'gi://Adw?version=1';
import Gdk from 'gi://Gdk?version=4.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';
import {describeSetup, readSetup, saveSetup, useSetup} from '../lib/share.js';
import {clone} from '../lib/config.js';
import {NAMES} from '../lib/names.js';
import {Document, read} from './document.js';

const HERE = GLib.path_get_dirname(GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0])), V = Gtk.Orientation.VERTICAL, LIMIT = 1024 * 1024;
const label = (text, css = [], props = {}) => new Gtk.Label({label: text, wrap: true, justify: Gtk.Justification.CENTER, css_classes: css, ...props}), left = {justify: Gtk.Justification.LEFT, xalign: 0, hexpand: true};
const name = w => ['script', 'text', 'provider'].includes(w.type) || !NAMES[w.type] ? w.id : NAMES[w.type];

class Window {
    constructor(app, path) {
        this.doc = new Document(HERE, path); this.doc.say = t => { this.problem = t; }; this.body = new Gtk.Box({orientation: V, spacing: 12, margin_start: 24, margin_end: 24, margin_bottom: 24}); const tb = new Adw.ToolbarView({content: this.body}); tb.add_top_bar(new Adw.HeaderBar({show_title: false}));
        this.win = new Adw.ApplicationWindow({application: app, title: 'Your setup', default_width: 440, resizable: false, content: tb}); this.win.connect('close-request', () => { this.doc.monitor.cancel(); return false; });
        const keys = new Gtk.ShortcutController(); keys.add_shortcut(Gtk.Shortcut.new(Gtk.ShortcutTrigger.parse_string('Escape'), Gtk.CallbackAction.new(() => { this.win.close(); return true; }))); this.win.add_controller(keys);
    }
    open(mode) { this.win.present(); if (!this.doc.json) this.show('Fix your configuration file first', [label('Bar Settings → Configuration shows what’s wrong.')], ['Close', () => this.close()]); else if (mode === 'save' || !mode) this.save(); else if (mode === 'open') this.choose(); else this.look(mode); }
    close() { this.win.close(); }
    show(title, children, ...buttons) {
        this.win.set_default_size(440, -1); for (let c; (c = this.body.get_first_child());) this.body.remove(c); this.body.append(label(title, ['title-2'])); children.forEach(c => this.body.append(c)); const row = new Gtk.Box({spacing: 9, homogeneous: true, margin_top: 8});
        buttons.forEach(([text, run, main]) => { const b = new Gtk.Button({label: text, css_classes: main ? ['suggested-action'] : [], height_request: 40, hexpand: true}); b.connect('clicked', run); row.append(b); if (main) this.main = b; }); this.body.append(row); row.get_last_child().grab_focus();
    }
    save() {
        const {json} = this.doc, o = {look: true, widgets: true}, g = new Adw.PreferencesGroup(), note = label('', ['dim-label'], left); const mark = () => { const {left: out} = saveSetup(json, o); note.label = `${out.length ? `Left out: ${out.map(id => name(json.widgets.find(w => w.id === id))).join(', ')}. ` : ''}Commands, web addresses, folders and playlists are never saved in the file.`; this.main.sensitive = o.look || o.widgets; };
        for (const [k, title] of [['look', 'Look, colors and dock'], ['widgets', 'Widgets and their order']]) { const r = new Adw.SwitchRow({title, active: true}); r.connect('notify::active', () => { o[k] = r.active; mark(); }); g.add(r); }
        this.show('Save your setup', [g, note], ['Cancel', () => this.close()], ['Save file…', () => this.file('save', path => { GLib.file_set_contents(path, `${JSON.stringify(saveSetup(json, o).file, null, 2)}\n`); this.show('Saved', [label(`${GLib.path_get_basename(path)} is ready to keep or give to someone. They open it from Bar Settings → Configuration.`)], ['Done', () => this.close(), true]); }), true]); mark();
    }
    /** A file window, then `run(path)`. Cancelling leaves things as they are. */
    file(kind, run, cancelled = () => {}) {
        const filter = new Gtk.FileFilter({name: 'Setup files'}); filter.add_pattern('*.json'); const d = new Gtk.FileDialog({title: kind === 'save' ? 'Save your setup' : 'Open a setup', default_filter: filter, ...(kind === 'save' ? {initial_name: 'my-shellrail.json'} : {})});
        d[kind](this.win, null, (_d, res) => { let path; try { path = d[`${kind}_finish`](res).get_path(); } catch (e) { if (e.matches?.(Gtk.DialogError, Gtk.DialogError.DISMISSED)) cancelled(); else this.failed(e.message); return; } try { run(path); } catch (e) { this.failed(e.message); } });
    }
    failed(why) { this.show('That didn’t work', [label(why)], ['Close', () => this.close()], ['Choose another file…', () => this.choose(), true]); }
    choose() { this.show('Open a setup', [label('Choose a file saved from Shellrail. You’ll see what changes first.')], ['Cancel', () => this.close()], ['Choose a file…', () => this.file('open', p => this.look(p)), true]); }
    look(path) {
        let setup; try { if (Gio.File.new_for_path(path).query_info('standard::size', 0, null).get_size() > LIMIT) throw new Error('This file is too big to be a setup.'); setup = readSetup(read(path)); } catch (e) { this.failed(e.message); return; }
        const {json} = this.doc, {error} = this.doc.check(JSON.stringify(useSetup(clone(json), setup))); if (error) { this.failed(`It can’t be used here. ${error}`); return; } const lines = describeSetup(json, setup, name); if (!lines.length) { this.show('You already have this setup', [label('Nothing would change.')], ['Close', () => this.close()]); return; }
        const list = new Gtk.Box({orientation: V, spacing: 7, css_classes: ['card', 'notes']}); lines.forEach(t => { const r = new Gtk.Box({spacing: 9}); r.append(label('•', [], {valign: Gtk.Align.START})); r.append(label(t, [], left)); list.append(r); });
        this.show('Use this setup?', [label('This changes on your bar:', ['dim-label']), list, label('Widgets with your own commands or apps stay. You can undo this.', ['dim-label'], left)], ['Cancel', () => this.close()], ['Use it', () => { this.problem = ''; this.doc.edit(j => useSetup(j, setup)); if (this.problem) this.failed(this.problem); else this.used(); }, true]);
    }
    used() { this.show('Your bar has changed', [label('Keep it, or go back to how it was.')], ['Undo', () => { this.doc.undo(); this.close(); }], ['Keep it', () => this.close(), true]); }
}
const app = new Adw.Application({application_id: 'io.github.nishadcptn.Shellrail.Setup', flags: Gio.ApplicationFlags.HANDLES_COMMAND_LINE}); let main = null;
app.connect('startup', () => { const p = new Gtk.CssProvider(); p.load_from_string('.notes { padding: 13px 16px; }'); Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), p, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION); });
app.connect('command-line', (_a, line) => { const [config, mode] = line.get_arguments().slice(-2); if (!main) { main = new Window(app, config); main.win.connect('destroy', () => { main = null; }); } main.open(mode); return 0; });
app.run(['setup', ARGV[0] ?? '', ARGV[1] ?? 'save']);
