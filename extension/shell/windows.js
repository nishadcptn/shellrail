// An app's open windows as pictures under the dock, and which Chrome profile a window belongs to.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {parseProfiles, matchWindows} from '../lib/dock.js';
import {textCss, parseColor, css, inherited} from '../lib/style.js';
import {appName, symbolIcon} from './blocks.js';
import {scaleFactor} from './draw.js';
import {Box} from './compat.js';

const A = Clutter.ActorAlign, V = Clutter.Orientation.VERTICAL, WAIT = 15000;
const CHROME = new Set(['google-chrome.desktop', 'com.google.Chrome.desktop']);
// Locking the screen turns extensions off and on again, so what's known about open windows lives outside the class.
const known = new Map();
/** After an app is updated, GNOME can hold a second entry with the same ID, so windows are gathered by ID. */
export const windowsOf = a => { const id = a.get_id(), all = [a, ...Shell.AppSystem.get_default().get_running().filter(x => x !== a && x.get_id() === id)]; return [...new Set(all.flatMap(x => x.get_windows()))].filter(w => !w.skip_taskbar); };

/** Chrome doesn't say which profile a window uses. A window opened from the dock is matched to the profile that was asked for; others stay unknown until someone sets them. */
export class ChromeProfiles {
    constructor(app) {
        this.app = app; this.list = []; this.root = `${GLib.get_user_config_dir()}/google-chrome`; this.pending = []; this.listeners = new Set(); this.cancel = new Gio.Cancellable(); this.seen = new Set(this._windows().map(w => w.get_id()));
        Shell.WindowTracker.get_default().connectObject('tracked-windows-changed', () => this._match(), this);
    }
    _windows() { return [...new Set(Shell.AppSystem.get_default().get_running().filter(a => CHROME.has(a.get_id())).flatMap(windowsOf))]; }
    /** Names and pictures are read only while profiles are shown, and stay in memory. */
    refresh(on) {
        this.on = on; if (!on) { if (this.list.length) { this.list = []; this._changed(); } return; }
        Gio.File.new_for_path(`${this.root}/Local State`).load_contents_async(this.cancel, (f, r) => { let list = []; try { list = parseProfiles(new TextDecoder().decode(f.load_contents_finish(r)[1])); } catch (e) { if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED)) return; } if (!this.on) return;
            for (const p of list) { const pic = `${this.root}/${p.dir}/Google Profile Picture.png`; p.picture = GLib.file_test(pic, GLib.FileTest.EXISTS) ? GLib.filename_to_uri(pic, null) : null; } if (JSON.stringify(list) !== JSON.stringify(this.list)) { this.list = list; this._changed(); } });
    }
    handles(a) { return this.list.length > 1 && CHROME.has(a.get_id()); }
    of(w) { const dir = known.get(w.get_id()); return this.list.find(p => p.dir === dir) ?? null; }
    set(w, p) { known.set(w.get_id(), p.dir); this._changed(); }
    waiting(p) { return this.pending.some(x => x.dir === p.dir && x.until > Date.now()); }
    launch(a, p) {
        const exe = a.get_app_info()?.get_executable(); if (!exe) return; this.pending.push({dir: p.dir, until: Date.now() + WAIT});
        try { Gio.AppInfo.create_from_commandline(`${GLib.shell_quote(exe)} ${GLib.shell_quote(`--profile-directory=${p.dir}`)} --new-window`, a.get_name(), 0).launch([], global.create_app_launch_context(0, -1)); this.app.launching.start(a); } catch (e) { this.pending.pop(); this.app.notify(`Can’t open ${p.name}`, e.message); }
    }
    _match() {
        const wins = this._windows().sort((a, b) => a.get_stable_sequence() - b.get_stable_sequence()), ids = wins.map(w => w.get_id()), r = matchWindows(ids, this.seen, this.pending, Date.now());
        for (const [id, dir] of r.found) known.set(id, dir); this.pending = r.pending;
        // A new window leaves its app for a moment while GNOME identifies it, so only windows that are really gone are forgotten.
        const alive = new Set(global.display.list_all_windows().map(w => w.get_id())); this.seen = new Set([...this.seen, ...ids].filter(id => alive.has(id))); for (const id of [...known.keys()]) if (!alive.has(id)) known.delete(id); this._changed();
    }
    _changed() { for (const f of [...this.listeners]) f(); }
    listen(f) { this.listeners.add(f); return () => this.listeners.delete(f); }
    destroy() { this.on = false; this.cancel.cancel(); Shell.WindowTracker.get_default().disconnectObject(this); this.listeners.clear(); }
}

/** A profile's picture in a circle, or its first letter. Without a profile, a question mark. */
export function avatar(p, size) {
    const face = p?.picture ? `background-image: url("${p.picture}"); background-size: cover;` : `background-color: ${p?.color ?? 'rgba(128,128,128,0.55)'}; color: #ffffff; font-size: ${Math.round(size * 0.56)}px; font-weight: bold; text-align: center;`;
    return new St.Bin({x_align: A.CENTER, y_align: A.CENTER, style: `width: ${size}px; height: ${size}px; border-radius: ${size}px; ${face}`, child: p?.picture ? null : new St.Label({text: p ? [...p.name][0]?.toUpperCase() ?? '?' : '?', x_align: A.CENTER, y_align: A.CENTER, x_expand: true, y_expand: true})});
}

const W = 176, H = 104, GAP = 12, COLS = 4;
class WindowsPanel {
    constructor(ctx, entry, options) {
        this.ctx = ctx; this.entry = entry; this.options = options; this.actor = new St.Widget({layout_manager: new Clutter.GridLayout({column_spacing: GAP * scaleFactor(), row_spacing: GAP * scaleFactor()}), x_expand: true});
        Shell.WindowTracker.get_default().connectObject('tracked-windows-changed', () => this._queue(), this);
    }
    _queue() { this._idle ||= GLib.idle_add(GLib.PRIORITY_DEFAULT, () => { this._idle = 0; if (!this.entry.windows().length) this.ctx.close(); else { this._key = null; this.update(this.style); this.ctx.app.popups.place(); } return GLib.SOURCE_REMOVE; }); }
    update(style) {
        this.style = style; if (this._key) return; this._key = true; this.actor.destroy_all_children(); if (this.asking) { this._ask(this.asking); return; }
        this.entry.windows().slice(0, 12).forEach((w, i) => { const t = this._tile(w); if (w === global.display.focus_window) this.ctx.focus = t; this.actor.layout_manager.attach(t, i % COLS, Math.floor(i / COLS), 1, 1); });
    }
    _go(run) { this.ctx.close(); run(); }
    _show(w) { this.asking = w; this._queue(); }
    _tile(w) {
        const {ctx, style} = this, ap = ctx.appearance, s = scaleFactor(), current = w === global.display.focus_window, ac = css(parseColor(style.accent, ap) ?? {r: 10, g: 132, b: 255, a: 1}), box = new Box({orientation: V, style: 'spacing: 8px;'}), tile = new St.Button({child: box, can_focus: true, track_hover: true, accessible_name: w.title ?? '', button_mask: St.ButtonMask.ONE | St.ButtonMask.TWO | St.ButtonMask.THREE});
        const view = new St.Widget({layout_manager: new Clutter.BinLayout(), clip_to_allocation: true, style: `width: ${W}px; height: ${H}px; border-radius: 9px; background-color: rgba(128,128,128,0.22);`}), frame = new St.Widget({layout_manager: new Clutter.BinLayout()}); frame.add_child(view); this._picture(view, w, W * s, H * s);
        const ring = new St.Widget({x_expand: true, y_expand: true}); frame.add_child(ring); const close = new St.Button({child: symbolIcon('xmark', 11), can_focus: true, track_hover: true, accessible_name: 'Close', x_align: A.END, y_align: A.START, x_expand: true, y_expand: true}); frame.add_child(close);
        const paint = () => { const over = tile.hover || close.hover || tile.has_key_focus() || close.has_key_focus(); ring.set_style(`border-radius: 9px; border: 3px solid ${current ? ac : over ? 'rgba(160,160,160,0.7)' : 'transparent'};`); close.opacity = tile.hover || close.hover || close.has_key_focus() || current ? 255 : 0; close.set_style(`margin: 6px; padding: 5px; border-radius: 11px; color: #ffffff; background-color: ${close.hover ? '#d93a3a' : 'rgba(28,28,30,0.86)'};`); }; paint(); for (const b of [tile, close]) { b.connect('notify::hover', paint); b.connect('key-focus-in', paint); b.connect('key-focus-out', paint); }
        const row = new St.BoxLayout({style: `spacing: 7px; width: ${W}px;`}), title = new St.Label({text: (w.title || appName(this.entry.app)).replace(` - ${appName(this.entry.app)}`, ''), y_align: A.CENTER, x_expand: true}); title.clutter_text.ellipsize = Pango.EllipsizeMode.END; title.set_style(`${textCss({...inherited(style), fontSize: 12, fontWeight: current ? 'bold' : 'medium'}, ap)};`);
        if (this.options.profiles) { const p = ctx.app.chrome.of(w), b = new St.Button({child: avatar(p, 18), can_focus: true, y_align: A.CENTER, accessible_name: p ? `Profile: ${p.name}` : 'Set this window’s profile'}); b.connect('clicked', () => this._show(w)); row.add_child(b); }
        row.add_child(title); box.add_child(frame); box.add_child(row); close.connect('clicked', () => w.delete(global.get_current_time()));
        tile.connect('clicked', (_b, n) => { if (n === 2) w.delete(global.get_current_time()); else if (n === 3 && this.options.profiles) this._show(w); else this._go(() => Main.activateWindow(w)); }); return tile;
    }
    /** A live, scaled copy of the window without its shadow. */
    _picture(view, w, width, height) {
        const actor = w.get_compositor_private(); if (!actor) { const icon = this.entry.app.create_icon_texture(48); icon.set({x_align: A.CENTER, y_align: A.CENTER, x_expand: true, y_expand: true}); view.add_child(icon); return; }
        const f = w.get_frame_rect(), b = w.get_buffer_rect(), k = Math.min(width / f.width, height / f.height), hold = new Clutter.Actor({width: Math.round(f.width * k), height: Math.round(f.height * k), clip_to_allocation: true, x_align: A.CENTER, y_align: A.CENTER, x_expand: true, y_expand: true});
        hold.add_child(new Clutter.Clone({source: actor, x: (b.x - f.x) * k, y: (b.y - f.y) * k, width: b.width * k, height: b.height * k})); view.add_child(hold);
    }
    /** Choose the profile of a window that was opened inside Chrome. */
    _ask(w) {
        const {ctx, style} = this, ap = ctx.appearance, text = (t, more) => new St.Label({text: t, y_align: A.CENTER, style: `${textCss({...inherited(style), fontSize: 13, ...more}, ap)};`}), box = new Box({orientation: V, x_expand: true, style: `spacing: 4px; min-width: ${W + 40}px;`}), head = text('Which profile is this window?', {fontWeight: 'bold'}); head.clutter_text.line_wrap = true; box.add_child(head);
        for (const p of ctx.app.chrome.list) { const row = new St.BoxLayout({style: 'spacing: 10px;', x_expand: true}); row.add_child(avatar(p, 20)); row.add_child(text(p.name)); const b = new St.Button({child: row, can_focus: true, track_hover: true, x_expand: true, x_align: A.FILL, accessible_name: p.name}), paint = () => b.set_style(`padding: 7px 8px; border-radius: 9px; background-color: ${b.hover || b.has_key_focus() ? 'rgba(128,128,128,0.3)' : 'transparent'};`); row.x_align = A.START; paint(); for (const e of ['notify::hover', 'key-focus-in', 'key-focus-out']) b.connect(e, paint); b.connect('clicked', () => { this.asking = null; ctx.app.chrome.set(w, p); this._queue(); }); box.add_child(b); }
        this.actor.layout_manager.attach(box, 0, 0, 1, 1);
    }
    destroy() { if (this._idle) GLib.source_remove(this._idle); this._idle = 0; Shell.WindowTracker.get_default().disconnectObject(this); }
}
/** The popup for one dock icon; `anchor` is the icon it belongs under. */
export function windowsSpec(entry, anchor, options) {
    const cols = Math.min(COLS, Math.max(1, entry.windows().length)); return {key: entry.key, pin: false, anchor, dismissOnAction: false, style: {width: cols * W + (cols - 1) * GAP + 24, paddingHorizontal: 12, paddingVertical: 12}, build: ctx => new WindowsPanel(ctx, entry, options)};
}
