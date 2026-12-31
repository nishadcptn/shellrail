// Google Meet in the bar. The Chrome add-on says how a call stands, and a click here is passed back to it.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {lasted, meetOptions, onColor, readMeetings} from '../lib/meet.js';
import {css, parseColor, textCss} from '../lib/style.js';
import {gicon, setCss} from './blocks.js';
import {Panel} from './focus.js';
import {Emitter, writeFile} from './store.js';
import {Box} from './compat.js';

const A = Clutter.ActorAlign, RED = '#c22b3b';
const KINDS = {mic: {on: ['bundled:mic', 'Mute'], off: ['bundled:micoff', 'Unmute']}, cam: {on: ['bundled:cam', 'Stop video'], off: ['bundled:camoff', 'Start video']}, hand: {on: ['bundled:hand', 'Lower hand'], off: ['bundled:hand', 'Raise hand']}, leave: {on: ['bundled:hangup', 'Leave']}};
const look = (kind, m) => { const on = kind === 'leave' || m[kind], [icon, name] = KINDS[kind][on ? 'on' : 'off']; return {icon, name, lit: kind === 'mic' ? !on : kind === 'hand' && on, red: kind === 'leave'}; };
const shown = m => Object.keys(KINDS).filter(k => k === 'leave' || m[k] !== null);

export class MeetDesk extends Emitter {
    constructor(app) { super(); this.app = app; this.peers = new Map(); }
    /** From the helper that Chrome started. Each Chrome profile has its own. */
    says(raw, sender) {
        let m; try { m = JSON.parse(raw); } catch { return; } if (!m || typeof m !== 'object' || !meetOptions(this.app.config).on) return;
        if (m.hello) { writeFile(`${this.app.stateDir}/meet.json`, JSON.stringify({ready: Date.now()})); this.app.notify('Chrome is ready for meetings', 'Join a call and the controls show in the bar.'); return; }
        if (typeof m.show === 'string') { this._raise(m.show); return; } if (!m.meetings) return; let p = this.peers.get(sender); if (!p) { if (this.peers.size >= 20) return; p = {watch: Gio.bus_watch_name(Gio.BusType.SESSION, sender, 0, null, () => { if (this._forget(sender)) this.emit(); })}; this.peers.set(sender, p); } p.list = readMeetings(m).map(x => ({...x, sender})); this.emit();
    }
    _forget(s) { const p = this.peers.get(s); if (!p) return false; this.peers.delete(s); Gio.bus_unwatch_name(p.watch); return true; }
    /** The call that was joined last. */
    get now() { return [...this.peers.values()].flatMap(p => p.list ?? []).sort((a, b) => b.since - a.since)[0] ?? null; }
    press(kind) { const m = this.now; if (!m) return; Gio.DBus.session.call(m.sender, '/space/shellrail/Meet', 'space.shellrail.Meet', 'Press', new GLib.Variant('(s)', [JSON.stringify({press: kind, id: m.id, ...(typeof m[kind] === 'boolean' ? {to: !m[kind]} : {})})]), null, Gio.DBusCallFlags.NO_AUTO_START, 3000, null, null); }
    /** Chrome has picked the tab, so its window carries the page's name; that can take a moment. */
    _raise(page) { if (this._r) GLib.source_remove(this._r); let n = 0; this._r = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 80, () => { const w = page && global.display.list_all_windows().find(x => x.get_title()?.startsWith(page) && /chrome/i.test(x.get_wm_class() ?? '')); if (!w && ++n < 15) return GLib.SOURCE_CONTINUE; this._r = 0; if (w) Main.activateWindow(w); return GLib.SOURCE_REMOVE; }); }
    /** After a reload or a new login helpers that still run say again how things stand. */
    hello(dbus) { dbus.emit_signal('MeetHello', null); }
    destroy() { if (this._r) GLib.source_remove(this._r); this._r = 0; for (const s of [...this.peers.keys()]) this._forget(s); this._l.clear(); }
}

/** What the bar shows: only the microphone, the microphone and camera, or everything, and how long it has been. */
export class MeetBar {
    constructor(view) {
        this.view = view; this.app = view.app; this.desk = this.app.meet; this.actor = new St.BoxLayout({y_align: A.CENTER}); this.visible = false; view.actor.accessible_name = 'Meeting'; this.buttons = {}; this.time = new St.Label({y_align: A.CENTER}); const {style} = meetOptions(this.app.config);
        for (const k of style === 'one' ? ['mic'] : style === 'all' ? Object.keys(KINDS) : ['mic', 'cam']) { const icon = new St.Icon({y_align: A.CENTER}), b = style === 'one' ? new St.Bin({child: icon, y_align: A.CENTER}) : new St.Button({child: icon, can_focus: true, track_hover: true, y_align: A.CENTER}); this.buttons[k] = {b, icon}; if (style !== 'one') { b.connect('clicked', () => this.desk.press(k)); for (const s of ['notify::hover', 'key-focus-in', 'key-focus-out']) b.connect(s, () => this._paint(k)); } this.actor.add_child(b); }
        this.actor.add_child(this.time); const sync = () => { view.changed(); view.bar.relayout(); }; this._offs = [this.desk.listen(sync), this.app.onClock(sync)];
    }
    output() { const m = this.desk.now, text = m ? lasted(m.since, Date.now()) : ''; return {text, tooltip: '', fields: {}, values: {}}; }
    update(style) {
        this.style = style; const m = this.meeting = this.desk.now; this.visible = !!m; if (!m) return; const ap = this.view.ctx.appearance; this.accent = parseColor(style.accent ?? this.app.config.tokens?.accent ?? '#0a84ff', ap); setCss(this.actor, 'spacing: 4px;'); setCss(this.time, `${textCss(style, ap)}; margin-left: 5px; font-feature-settings: "tnum"`); const t = this.output().text; if (this.time.text !== t) this.time.text = t;
        for (const k of Object.keys(this.buttons)) this._paint(k);
    }
    _paint(k) {
        const m = this.meeting, {b, icon} = this.buttons[k]; if (!m || !this.style) return; b.visible = shown(m).includes(k); if (!b.visible) return; const l = look(k, m), size = (this.style.iconSize ?? 13) + 2, back = l.lit ? css(this.accent) : l.red ? RED : b.hover || b.has_key_focus() ? 'rgba(128,128,128,0.35)' : 'transparent';
        if (icon._name !== l.icon) { icon._name = l.icon; icon.gicon = gicon(l.icon); } icon.icon_size = size; b.accessible_name = l.name; setCss(b, `padding: 4px ${k === 'leave' ? 7 : 6}px; border-radius: 12px; background-color: ${back}; color: ${l.lit ? onColor(this.accent) : l.red ? '#ffffff' : css(parseColor(this.style.foreground, this.view.ctx.appearance)) ?? '#ffffff'}; ${b.has_key_focus() ? 'box-shadow: 0 0 0 1px rgba(255,255,255,0.7);' : ''}`);
    }
    popup() { return this.desk.now ? meetSpec(this.app) : null; }
    destroy() { this._offs.forEach(f => f()); }
}

const meetSpec = () => ({style: {width: 356}, build: ctx => new MeetPanel(ctx)});
class MeetPanel extends Panel {
    constructor(ctx) {
        super(ctx); this.desk = ctx.app.meet; const head = new St.BoxLayout({x_expand: true, style: 'spacing: 10px;'}); this.title = this.label('', 'font-weight: bold; font-size: 15px;', {x_expand: true}); this.title.clutter_text.ellipsize = Pango.EllipsizeMode.END; this.time = this.label('', 'font-size: 12px;'); this.time.opacity = 170; head.add_child(this.title); head.add_child(this.time); this.actor.add_child(head);
        this.keys = Object.keys(KINDS).map(k => this._key(k)); this.row(...this.keys.map(x => x.b)); this.actor.add_child(this.button('Open the meeting', () => { this.desk.press('show'); ctx.close(); })); this._sync(); this._offs = [this.desk.listen(() => this._sync()), ctx.app.onClock(() => this._sync())];
    }
    _key(kind) {
        const icon = new St.Icon({icon_size: 21, x_align: A.CENTER}), name = new St.Label({x_align: A.CENTER}), col = new Box({orientation: Clutter.Orientation.VERTICAL, x_expand: true, style: 'spacing: 6px;'}), b = new St.Button({child: col, can_focus: true, track_hover: true, x_expand: true}); col.add_child(icon); col.add_child(name);
        const paint = () => { const m = this.meeting; if (!m || !this.c) return; b.visible = shown(m).includes(kind); if (!b.visible) return; const l = look(kind, m), {c} = this, hot = b.hover || b.has_key_focus(); icon.gicon = gicon(l.icon); name.text = b.accessible_name = l.name; b.set_style(`padding: 11px 2px 9px; border-radius: 12px; border: 2px solid ${b.has_key_focus() ? c.fg : 'transparent'}; background-color: ${l.lit ? c.accent : l.red ? RED : hot ? c.over : c.card}; color: ${l.lit ? c.on : l.red ? '#ffffff' : c.fg};`); name.set_style('font-size: 12px; font-weight: bold;'); b.opacity = hot && (l.lit || l.red) ? 225 : 255; };
        for (const s of ['notify::hover', 'key-focus-in', 'key-focus-out']) b.connect(s, paint); b.connect('clicked', () => this.desk.press(kind)); this.paint.push(paint); return {b, paint};
    }
    _sync() { const m = this.desk.now; if (!m) { this._end ||= GLib.idle_add(GLib.PRIORITY_DEFAULT, () => { this._end = 0; this.ctx.close(); return GLib.SOURCE_REMOVE; }); return; } this.meeting = m; this.title.text = m.title; this.time.text = lasted(m.since, Date.now()); this.keys.forEach(k => k.paint()); }
    destroy() { this._offs.forEach(f => f()); if (this._end) GLib.source_remove(this._end); this._end = 0; super.destroy(); }
}
