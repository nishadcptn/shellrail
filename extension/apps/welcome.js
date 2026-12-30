// The welcome window: a look, a dock, search and updates, one question at a time. The bar changes as you choose. Argument: configuration file.
import Adw from 'gi://Adw?version=1';
import Gdk from 'gi://Gdk?version=4.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';
import {ASKS, askOptions} from '../lib/ask.js';
import {DOCKS, dockOptions} from '../lib/dock.js';
import {LOOKS, applyLook, currentLook} from '../lib/looks.js';
import {TELLS, updateOptions} from '../lib/updates.js';
import {Document, esc} from './document.js';
import {drawAsk, drawDock, hasDock, preview, setAsk} from './pictures.js';

const HERE = GLib.path_get_dirname(GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0])), V = Gtk.Orientation.VERTICAL;
const label = (text, css, props = {}) => new Gtk.Label({label: text, css_classes: css, wrap: true, justify: Gtk.Justification.CENTER, ...props});

class Window {
    constructor(app, path) {
        const doc = this.doc = new Document(HERE, path); this.marks = []; this.at = 0; this.toasts = new Adw.ToastOverlay(); doc.say = t => this.toasts.add_toast(new Adw.Toast({title: esc(t), timeout: 4}));
        this.pages = new Adw.Carousel({interactive: false, allow_scroll_wheel: false, vexpand: true}); const steps = this.steps = [this.look(), this.dock(), this.ask(), this.updates()]; steps.forEach(s => this.pages.append(s));
        this.back = new Gtk.Button({height_request: 42, hexpand: true}); this.next = new Gtk.Button({height_request: 42, hexpand: true, css_classes: ['suggested-action']}); this.back.connect('clicked', () => { if (this.at) this.go(this.at - 1); else this.win.close(); }); this.next.connect('clicked', () => { if (this.at < steps.length - 1) this.go(this.at + 1); else this.win.close(); });
        const row = new Gtk.Box({spacing: 10, homogeneous: true, margin_top: 14}); row.append(this.back); row.append(this.next); const body = new Gtk.Box({orientation: V, spacing: 10, margin_start: 28, margin_end: 28, margin_bottom: 26}); body.append(this.pages); body.append(new Adw.CarouselIndicatorDots({carousel: this.pages})); body.append(row);
        this.toasts.child = body; const tb = new Adw.ToolbarView({content: this.toasts}); tb.add_top_bar(new Adw.HeaderBar({title_widget: new Adw.WindowTitle({title: 'Welcome to Shellrail'})})); this.win = new Adw.ApplicationWindow({application: app, title: 'Welcome to Shellrail', default_width: 700, default_height: 480, resizable: false, content: tb}); this.win.default_widget = this.next;
        const keys = new Gtk.ShortcutController(); keys.add_shortcut(Gtk.Shortcut.new(Gtk.ShortcutTrigger.parse_string('Escape'), Gtk.CallbackAction.new(() => { this.win.close(); return true; }))); this.win.add_controller(keys); const mark = () => this.marks.forEach(f => f()); doc.listeners.push(mark); mark(); this.win.connect('close-request', () => { doc.monitor.cancel(); return false; }); this.go(0);
    }
    go(n) { this.at = n; this.steps.forEach((s, i) => { s.sensitive = i === n; }); this.pages.scroll_to(this.steps[n], true); this.back.label = n ? 'Back' : 'Skip'; this.next.label = n === this.steps.length - 1 ? 'Done' : 'Next'; this.next.grab_focus(); }
    page(title, about, child) { const b = new Gtk.Box({orientation: V, spacing: 6, hexpand: true}); b.append(label(title, ['title-1'])); b.append(label(about, ['dim-label'], {margin_bottom: 14})); b.append(child); return b; }
    /** Pictures to choose from. */
    cards(items, choose, current) {
        const flow = new Gtk.Box({spacing: 14, homogeneous: true, valign: Gtk.Align.CENTER, vexpand: true, margin_start: 5, margin_end: 5, margin_top: 5, margin_bottom: 5}), all = new Map(), mark = () => { const cur = current(this.doc.json ?? {}); for (const [id, b] of all) b.active = id === cur; };
        for (const {id, name, about, area, off} of items) { const box = new Gtk.Box({orientation: V, spacing: 5, margin_bottom: 12}); area.hexpand = true; box.append(area); box.append(label(name, ['heading'], {margin_top: 4})); box.append(label(about, ['dim-label', 'caption'], {max_width_chars: 16, margin_start: 6, margin_end: 6})); const b = new Gtk.ToggleButton({child: box, css_classes: ['card', 'choice'], overflow: Gtk.Overflow.HIDDEN, sensitive: !off, focus_on_click: false}); b.connect('clicked', () => { choose(id); mark(); }); all.set(id, b); flow.append(b); }
        this.marks.push(mark); return flow;
    }
    look() { const {doc} = this; return this.page('Choose a look', 'Your bar changes as you choose. You can change everything later.', this.cards(LOOKS.map(l => { const {theme, ...extra} = l.set; return {...l, area: preview({path: HERE}, doc, theme.id, extra)}; }), id => doc.edit(j => applyLook(j, LOOKS.find(l => l.id === id))), currentLook)); }
    drawn(draw, id) { const a = new Gtk.DrawingArea({content_width: 124, content_height: 84}); a.set_draw_func((_a, cr, w, h) => draw(cr, w, h, id)); return a; }
    dock() { const {doc} = this, has = hasDock(); return this.page('Where should your apps go?', has ? 'Your pinned apps stay the same.' : 'Ubuntu Dock isn’t installed, so only the bar can show your apps.', this.cards(DOCKS.map(d => ({...d, area: this.drawn(drawDock, d.id), off: !has && !['ubuntu', 'bar'].includes(d.id)})), id => doc.edit(j => { j.gnome ??= {}; j.gnome.dock = {...j.gnome.dock, style: id}; delete j.gnome.dock.iconSize; }), j => dockOptions(j).style)); }
    ask() { return this.page('Search and ask', 'Search the web, or ask Claude or Codex if you have them installed.', this.cards(ASKS.map(a => ({...a, area: this.drawn(drawAsk, a.id)})), id => setAsk(this.doc, id), j => askOptions(j).style)); }
    updates() {
        const {doc} = this, g = new Adw.PreferencesGroup({valign: Gtk.Align.CENTER, vexpand: true}), put = (k, v) => doc.edit(j => { j.gnome ??= {}; j.gnome.updates = {...j.gnome.updates, [k]: v}; }), on = new Adw.SwitchRow({title: 'Check for updates', subtitle: 'Downloads one small file from shellrail.space once a day. It sends nothing about you.'}), tell = new Adw.ComboRow({title: 'Tell me with', model: Gtk.StringList.new(TELLS.map(t => t.name))}); let busy = false;
        const mark = () => { const o = updateOptions(doc.json ?? {}); busy = true; on.active = o.check; tell.selected = TELLS.findIndex(t => t.id === o.tell); tell.sensitive = o.check; busy = false; }; on.connect('notify::active', () => { if (!busy) put('check', on.active); }); tell.connect('notify::selected', () => { if (!busy) put('tell', TELLS[tell.selected].id); }); this.marks.push(mark); g.add(on); g.add(tell);
        g.add(new Adw.ActionRow({title: 'Change anything later', subtitle: 'Click the logo at the left end of the bar, then Bar Settings. A right-click on the bar works too.'})); return this.page('Stay up to date', 'Nothing is installed until you press Update.', g);
    }
}
const app = new Adw.Application({application_id: 'io.github.nishadcptn.Shellrail.Welcome', flags: Gio.ApplicationFlags.FLAGS_NONE}); let main = null;
app.connect('startup', () => { const p = new Gtk.CssProvider(); p.load_from_string('.choice:checked { background: var(--card-bg-color); color: inherit; box-shadow: 0 0 0 3px var(--accent-bg-color); }'); Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), p, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION); });
app.connect('activate', () => { if (!main) { main = new Window(app, ARGV[0] ?? ''); main.win.connect('destroy', () => { main = null; }); } main.win.present(); });
app.run([]);
