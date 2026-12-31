// The update window: what's new, the download, and what to do next. Arguments: configuration file, page.
import Adw from 'gi://Adw?version=1';
import Gdk from 'gi://Gdk?version=4.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';
import {available, updateOptions, WEEK} from '../lib/updates.js';
import {spinner} from './widgets.js';
import {APT, Install, aptSource, canUpdate, check, fromApt, installedVersion, logOut, readState, saveState} from './updater.js';

const HERE = GLib.path_get_dirname(GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0])), V = Gtk.Orientation.VERTICAL, H = Gtk.Orientation.HORIZONTAL;
const PAGES = 'https://github.com/nishadcptn/shellrail/releases';
const label = (text, css = [], props = {}) => new Gtk.Label({label: text, wrap: true, justify: Gtk.Justification.CENTER, css_classes: css, ...props});
const read = p => { try { return JSON.parse(new TextDecoder().decode(GLib.file_get_contents(p)[1])); } catch { return {}; } };

class Window {
    constructor(app, config) {
        this.options = updateOptions(read(config)); this.body = new Gtk.Box({orientation: V, spacing: 12, margin_start: 24, margin_end: 24, margin_bottom: 24}); const tb = new Adw.ToolbarView({content: this.body}); tb.add_top_bar(new Adw.HeaderBar({show_title: false}));
        this.win = new Adw.ApplicationWindow({application: app, title: 'Shellrail update', default_width: 400, resizable: false, content: tb}); this.win.connect('close-request', () => this.job ? !this.job.cancel() : false);
        const keys = new Gtk.ShortcutController(); keys.add_shortcut(Gtk.Shortcut.new(Gtk.ShortcutTrigger.parse_string('Escape'), Gtk.CallbackAction.new(() => { this.win.close(); return true; }))); this.win.add_controller(keys);
    }
    open(page) {
        this.win.present(); if (this.job) return; const s = readState(), have = installedVersion(HERE), r = available(s, have);
        if (s.running && s.running !== have) this.done(have); else if (page === 'blocked' && s.blocked) this.blocked(s, have); else if (r) this.news(r, have); else this.look();
    }
    show(title, children, ...buttons) {
        this.win.set_default_size(400, -1);
        for (let c; (c = this.body.get_first_child());) this.body.remove(c); this.body.append(label(title, ['title-2'])); children.forEach(c => this.body.append(c)); const row = new Gtk.Box({orientation: H, spacing: 9, homogeneous: true, margin_top: 8});
        buttons.forEach(([text, run, main]) => { const b = new Gtk.Button({label: text, css_classes: main ? ['suggested-action'] : [], height_request: 40, hexpand: true}); b.connect('clicked', () => run(b)); row.append(b); if (main) this.win.default_widget = b; }); this.body.append(row); (buttons.find(b => b[2]) ? this.win.default_widget : row.get_last_child()).grab_focus();
    }
    close() { this.win.close(); }
    news(r, have) {
        const list = new Gtk.Box({orientation: V, spacing: 7, css_classes: ['card', 'notes']}); r.notes.forEach(n => { const row = new Gtk.Box({spacing: 9}); row.append(label('•', [], {valign: Gtk.Align.START})); row.append(label(n, [], {justify: Gtk.Justification.LEFT, xalign: 0, hexpand: true})); list.append(row); });
        const more = new Gtk.LinkButton({label: 'Read everything that changed', uri: `${PAGES}/tag/v${r.version}`, halign: Gtk.Align.CENTER}), own = canUpdate(HERE), later = ['Later', () => { saveState({later: {version: r.version, until: Date.now() + WEEK}}); this.close(); }], top = [label(`You have ${have}`, ['dim-label']), ...(r.notes.length ? [list] : []), more];
        if (fromApt(HERE) && aptSource()) {
            const code = label(APT, ['card', 'monospace', 'notes'], {selectable: true, focusable: false}); this.show(`Shellrail ${r.version}`, [...top, label('You installed Shellrail with apt. Update it in Software Updater, or run this in a terminal:'), code], later, ['Copy command', b => { this.win.get_clipboard().set(APT); b.label = 'Copied'; }, true]); return;
        }
        if (fromApt(HERE)) { this.show(`Shellrail ${r.version}`, [...top, label('You installed Shellrail from a downloaded package. Download the new shellrail.deb and open it to update.')], later, ['Open the download page', () => { new Gtk.UriLauncher({uri: `${PAGES}/tag/v${r.version}`}).launch(this.win, null, null); }, true]); return; }
        if (!own) { this.show(`Shellrail ${r.version}`, [...top, label('This copy wasn’t installed in your home folder, so update it the way you installed it.')], ['Close', () => this.close()]); return; }
        this.show(`Shellrail ${r.version}`, top, later, ['Update', () => this.update(r, have), true]);
    }
    async update(r, have) {
        const bar = new Gtk.ProgressBar({margin_top: 6}), text = label(`Downloading ${r.version}`, ['dim-label']), job = this.job = new Install(r, HERE); this.show('Updating…', [bar, text], ['Cancel', () => job.cancel()]);
        try { const ok = await job.run(x => { bar.fraction = x; if (x === 1) text.label = `Installing ${r.version}`; }); this.job = null; if (ok) this.done(r.version); else this.news(r, have); }
        catch (e) { this.job = null; this.failed(e.message, have, () => this.update(r, have)); }
    }
    failed(why, have, again) { this.show('The update didn’t work', [label(`${why} You still have ${installedVersion(HERE) === have ? have : 'an unfinished copy. Try again before you log out'}.`)], ['Close', () => this.close()], ['Try again', again, true]); }
    done(version) { this.show('Log out to finish', [label(`Shellrail ${version} is installed and starts the next time you log in. Save your work before you log out.`)], ['Not now', () => this.close()], ['Log out…', () => logOut().then(() => this.close(), () => this.body.append(label('GNOME didn’t answer. Log out from the system menu instead.', ['error']))), true]); }
    blocked(s, have) { const {version, gnome} = s.blocked, r = available(s, have), need = Math.min(...gnome.map(Number)), now = Number(s.gnome); this.show(need > now ? `Shellrail ${version} needs GNOME ${need}` : `Shellrail ${version} isn’t for your GNOME`, [label(`You have GNOME ${s.gnome}, so ${r?.version ?? have} is the newest version for you.`)], ['Close', () => this.close()], ...(r ? [[`See ${r.version}`, () => this.news(r, have), true]] : [])); }
    async look() {
        this.show('Looking for a new version…', [spinner(32)], ['Close', () => this.close()]); const have = installedVersion(HERE);
        try { const s = await check(this.options.url, readState().gnome ?? '50'), r = available(s, have); if (r) this.news(r, have); else if (s.blocked) this.blocked(s, have); else this.show('You have the newest version', [label(`Shellrail ${have}`, ['dim-label'])], ['Close', () => this.close()]); }
        catch (e) { this.show('Couldn’t check', [label(e.message)], ['Close', () => this.close()], ['Try again', () => this.look(), true]); }
    }
}
const app = new Adw.Application({application_id: 'io.github.nishadcptn.Shellrail.Update', flags: Gio.ApplicationFlags.HANDLES_COMMAND_LINE}); let main = null;
app.connect('startup', () => { const p = new Gtk.CssProvider(); p.load_from_string('.notes { padding: 13px 16px; }'); Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), p, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION); });
app.connect('command-line', (_a, line) => { const [config, page] = line.get_arguments().slice(-2); if (!main) { main = new Window(app, config); main.win.connect('destroy', () => { main = null; }); } main.open(page); return 0; });
app.run(['update', ARGV[0] ?? '', ARGV[1] ?? '']);
