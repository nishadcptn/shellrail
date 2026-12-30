// The shelf: a small window that holds files, links and text to drag out later or transform.
// It's its own app because GNOME Shell can't take drops from other apps.
import Adw from 'gi://Adw?version=1';
import Gdk from 'gi://Gdk?version=4.0';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk?version=4.0';

const DIR = ARGV[0] ?? `${GLib.get_user_state_dir()}/capsule-bar`, STORE = `${DIR}/shelf.json`, MADE = `${DIR}/shelf`;
const has = c => !!GLib.find_program_in_path(c);
const exec = argv => new Promise((ok, no) => { try { const p = Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE); p.communicate_utf8_async(null, null, (x, r) => { const [, out, err] = x.communicate_utf8_finish(r); if (x.get_successful()) ok(out); else no(new Error(err.trim().split('\n').at(-1) || 'It failed.')); }); } catch (e) { no(e); } });
/** A new name in the shelf's own folder, so originals are never touched. */
function output(path, ext) { GLib.mkdir_with_parents(MADE, 0o700); const base = GLib.path_get_basename(path).replace(/\.[^.]+$/, ''); let n = 0, p; do p = `${MADE}/${base}${n ? ` ${n}` : ''}.${ext}`; while (GLib.file_test(p, GLib.FileTest.EXISTS) && ++n); return p; }
const type = p => Gio.content_type_guess(p, null)[0], isImage = p => type(p).startsWith('image/'), isPdf = p => type(p) === 'application/pdf', isVideo = p => type(p).startsWith('video/');

const ACTIONS = [
    {title: 'Convert to JPEG', ok: i => i.path && isImage(i.path), run: async i => { const p = output(i.path, 'jpg'), b = GdkPixbuf.Pixbuf.new_from_file(i.path).apply_embedded_orientation(), k = Math.min(1, 2400 / Math.max(b.width, b.height)); b.scale_simple(Math.round(b.width * k), Math.round(b.height * k), GdkPixbuf.InterpType.BILINEAR).savev(p, 'jpeg', ['quality'], ['85']); return p; }},
    {title: 'Convert to PNG', ok: i => i.path && isImage(i.path) && type(i.path) !== 'image/png', run: async i => { const p = output(i.path, 'png'); GdkPixbuf.Pixbuf.new_from_file(i.path).apply_embedded_orientation().savev(p, 'png', [], []); return p; }},
    {title: 'Reduce PDF', ok: i => i.path && isPdf(i.path) && has('gs'), run: async i => { const p = output(i.path, 'pdf'); await exec(['gs', '-q', '-dSAFER', '-dNOPAUSE', '-dBATCH', '-sDEVICE=pdfwrite', '-dPDFSETTINGS=/ebook', `-sOutputFile=${p.replace(/%/g, '%%')}`, i.path]); if (size(p) > size(i.path) * 0.95) { GLib.unlink(p); throw new Error('PDF already compact'); } return p; }},
    {title: 'Read Text', ok: i => i.path && (isImage(i.path) && has('tesseract') || isPdf(i.path) && has('pdftotext')), run: async i => ({text: (await exec(isPdf(i.path) ? ['pdftotext', '-layout', i.path, '-'] : ['tesseract', i.path, 'stdout'])).trim()})},
    {title: 'Compress Video', ok: i => i.path && isVideo(i.path) && has('ffmpeg'), run: async i => { const p = output(i.path, 'mp4'); await exec(['ffmpeg', '-v', 'error', '-nostdin', '-i', i.path, '-vf', 'scale=-2:min(1080\\,ih)', '-c:v', 'libx264', '-crf', '26', '-preset', 'fast', '-c:a', 'aac', p]); return p; }},
    {title: 'Zip', ok: i => i.path && has('zip'), run: async i => { const p = output(i.path, 'zip'), dir = GLib.path_get_dirname(i.path); await exec(['sh', '-c', 'cd "$1" && exec zip -qr "$2" "./$3"', 'zip', dir, p, GLib.path_get_basename(i.path)]); return p; }},
];
const size = p => Gio.File.new_for_path(p).query_info('standard::size', 0, null).get_size();

const Shelf = GObject.registerClass(class Shelf extends Adw.ApplicationWindow {
    _init(app) {
        super._init({application: app, title: 'Shelf', default_width: 380, default_height: 440}); this.items = []; try { const d = JSON.parse(new TextDecoder().decode(GLib.file_get_contents(STORE)[1])); if (Array.isArray(d)) this.items = d.filter(i => i.text || GLib.file_test(i.path ?? '', GLib.FileTest.EXISTS)); } catch { /* first run */ }
        const view = new Adw.ToolbarView(), bar = new Adw.HeaderBar(), paste = new Gtk.Button({icon_name: 'edit-paste-symbolic', tooltip_text: 'Paste'}), clear = new Gtk.Button({icon_name: 'user-trash-symbolic', tooltip_text: 'Clear the shelf'}); paste.connect('clicked', () => this.paste()); clear.connect('clicked', () => { this.items = []; this.save(); }); bar.pack_start(paste); bar.pack_end(clear); view.add_top_bar(bar);
        this.list = new Gtk.ListBox({selection_mode: Gtk.SelectionMode.NONE, css_classes: ['boxed-list'], margin_top: 12, margin_bottom: 12, margin_start: 12, margin_end: 12, valign: Gtk.Align.START}); this.empty = new Adw.StatusPage({icon_name: 'folder-download-symbolic', title: 'Drop things here', description: 'Files, links and text wait here until you drag them out.'}); this.stack = new Gtk.Stack(); this.stack.add_child(this.empty); this.scroll = new Gtk.ScrolledWindow({child: this.list}); this.stack.add_child(this.scroll); this.toast = new Adw.ToastOverlay({child: this.stack}); view.set_content(this.toast); this.set_content(view);
        const drop = Gtk.DropTarget.new(Gdk.FileList.$gtype, Gdk.DragAction.COPY); drop.set_gtypes([Gdk.FileList.$gtype, GObject.TYPE_STRING]); drop.connect('drop', (_t, v) => { if (typeof v === 'string') this.add({text: v}); else for (const f of v.get_files()) if (f.get_path()) this.add({path: f.get_path()}); return true; }); view.add_controller(drop);
        const keys = new Gtk.ShortcutController(); keys.add_shortcut(Gtk.Shortcut.new(Gtk.ShortcutTrigger.parse_string('<Control>v'), Gtk.CallbackAction.new(() => { this.paste(); return true; }))); keys.add_shortcut(Gtk.Shortcut.new(Gtk.ShortcutTrigger.parse_string('Escape'), Gtk.CallbackAction.new(() => { this.close(); return true; }))); this.add_controller(keys); this.render();
    }
    add(i) { if (!this.items.some(x => (x.path && x.path === i.path) || (x.text && x.text === i.text))) this.items.unshift(i); this.save(); }
    paste() { const c = this.get_clipboard(); if (c.formats.contain_gtype(Gdk.FileList.$gtype)) c.read_value_async(Gdk.FileList.$gtype, 0, null, (_c, r) => { try { for (const f of c.read_value_finish(r).get_files()) if (f.get_path()) this.add({path: f.get_path()}); } catch (e) { this.say(e.message); } }); else c.read_text_async(null, (_c, r) => { try { const t = c.read_text_finish(r); if (t?.trim()) this.add({text: t}); } catch { this.say('Nothing to paste'); } }); }
    save() { GLib.mkdir_with_parents(DIR, 0o700); GLib.file_set_contents_full(STORE, JSON.stringify(this.items), GLib.FileSetContentsFlags.CONSISTENT, 0o600); this.render(); }
    say(t) { this.toast.add_toast(new Adw.Toast({title: GLib.markup_escape_text(String(t), -1), timeout: 3})); }
    render() {
        this.list.remove_all(); this.stack.visible_child = this.items.length ? this.scroll : this.empty;
        for (const i of this.items) {
            const url = i.text && /^https?:\/\/\S+$/.test(i.text), row = new Adw.ActionRow({title: GLib.markup_escape_text(i.path ? GLib.path_get_basename(i.path) : i.text.trim().split('\n')[0].slice(0, 90), -1), subtitle: GLib.markup_escape_text(i.path ? GLib.path_get_dirname(i.path).replace(GLib.get_home_dir(), '~') : url ? 'Link' : 'Text', -1), title_lines: 1, subtitle_lines: 1, activatable: true}), icon = i.path && isImage(i.path) ? new Gtk.Picture({file: Gio.File.new_for_path(i.path), width_request: 40, height_request: 40, content_fit: Gtk.ContentFit.COVER, can_shrink: true}) : new Gtk.Image({gicon: i.path ? Gio.content_type_get_icon(type(i.path)) : new Gio.ThemedIcon({name: url ? 'insert-link-symbolic' : 'text-x-generic-symbolic'}), pixel_size: 28}); row.add_prefix(icon);
            const drag = new Gtk.DragSource({actions: Gdk.DragAction.COPY}); drag.connect('prepare', () => i.path ? Gdk.ContentProvider.new_for_value(Gdk.FileList.new_from_array([Gio.File.new_for_path(i.path)])) : Gdk.ContentProvider.new_for_value(i.text)); row.add_controller(drag); row.connect('activated', () => { if (i.path || url) Gtk.FileLauncher && i.path ? new Gtk.FileLauncher({file: Gio.File.new_for_path(i.path)}).launch(this, null, null) : new Gtk.UriLauncher({uri: i.text}).launch(this, null, null); else this.copy(i); });
            const pop = new Gtk.Popover(), box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL}), act = (t, f) => { const b = new Gtk.Button({label: t, css_classes: ['flat'], halign: Gtk.Align.FILL}); b.get_child().halign = Gtk.Align.START; b.connect('clicked', () => { pop.popdown(); f(); }); box.append(b); }; act(i.path ? 'Copy Path' : 'Copy', () => this.copy(i)); for (const a of ACTIONS) if (a.ok(i)) act(a.title, () => this.transform(a, i)); act('Remove', () => { this.items = this.items.filter(x => x !== i); this.save(); }); pop.set_child(box); row.add_suffix(new Gtk.MenuButton({icon_name: 'view-more-symbolic', popover: pop, valign: Gtk.Align.CENTER, css_classes: ['flat']})); this.list.append(row);
        }
    }
    copy(i) { this.get_clipboard().set(i.path ?? i.text); this.say('Copied'); }
    async transform(a, i) { this.say(`${a.title}…`); try { const r = await a.run(i); this.add(typeof r === 'string' ? {path: r} : r); } catch (e) { this.say(e.message); } }
});
const app = new Adw.Application({application_id: 'io.github.nishadcptn.CapsuleBar.Shelf', flags: Gio.ApplicationFlags.FLAGS_NONE});
// Opening it again closes it, so the bar's widget works as a switch.
app.connect('activate', () => { const w = app.get_active_window(); if (w) w.close(); else new Shelf(app).present(); });
app.run([]);
