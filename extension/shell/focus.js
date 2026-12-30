// Focus mode: a timer in the bar, quiet notifications, and other widgets out of the way until it ends.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {LENGTHS, over, pauseFocus, readFocus, span} from '../lib/focus.js';
import {countdown} from '../lib/later.js';
import {formatDate} from '../lib/dateformat.js';
import {css, luminance, parseColor, textCss} from '../lib/style.js';
import {Custom, notifications} from './details.js';
import {Emitter, writeFile} from './store.js';
import {readFile} from './providers.js';

const A = Clutter.ActorAlign, HOUR = 36e5;
export class Focus extends Emitter {
    constructor(app) {
        super(); this.app = app; this.path = `${app.stateDir}/focus.json`; this.notes = new Gio.Settings({schema_id: 'org.gnome.desktop.notifications'}); let d = null; try { d = JSON.parse(readFile(this.path) || 'null'); } catch { /* start fresh */ }
        const {last, now} = readFocus(d); this.last = last; this.now = now; if (now && over(now, Date.now())) { this._late = now; this.now = null; }
    }
    /** Once the bar is up: go on after a new login, or tidy up what ended meanwhile. */
    begin() { if (this._late) this._ended(this._late); else if (this.now) { this._quiet(this.now); this._arm(); } }
    _save() { writeFile(this.path, JSON.stringify({last: this.last, now: this.now})); }
    _quiet(f) { if (f.silence) this.notes.set_boolean('show-banners', false); }
    _loud(f) { if (f.silence) this.notes.set_boolean('show-banners', f.banners); }
    start({minutes, silence, minimal}) {
        this._over?.destroy(); if (this.now) this._loud(this.now); const start = Date.now(); this.last = {minutes: LENGTHS.includes(minutes) ? minutes : this.last.minutes, silence, minimal}; this.now = {start, end: minutes ? start + minutes * 6e4 : null, paused: null, minutes, silence, minimal, banners: this.notes.get_boolean('show-banners')};
        this._save(); this._quiet(this.now); this._arm(); this._redraw();
    }
    pause() { if (!this.now) return; this.now = pauseFocus(this.now, Date.now()); this._save(); this._arm(); this.emit(); }
    stop() { const f = this.now; if (!f) return; this.now = null; this._save(); this._arm(); this._loud(f); this._redraw(); }
    _ended(f) {
        this._late = null; this.now = null; this._save(); this._arm(); const n = notifications().filter(x => x.datetime && x.datetime.to_unix() * 1000 >= f.start).length; this._loud(f); this._redraw(); if (Date.now() - f.end > HOUR) return;
        this._over = this.app.notify('Focus is over', `${f.minutes} minutes.${n ? ` ${n} notification${n > 1 ? 's' : ''} came in.` : ''}`, {urgent: f.banners, actions: [...(n ? [['Read them', () => this.app.toggleNotifications()]] : []), ['Take a break', () => this.app.later.add('5m Break')]]}) ?? null; this._over?.connect('destroy', () => { this._over = null; }); global.display.get_sound_player().play_from_theme('complete', 'Focus', null);
    }
    /** Looks at the clock at least twice a minute, so sleep doesn't stretch it. */
    _arm() { if (this._t) GLib.source_remove(this._t); this._t = 0; const f = this.now; if (!f || f.end === null || f.paused !== null) return; this._t = GLib.timeout_add(GLib.PRIORITY_DEFAULT, Math.min(3e4, Math.max(100, f.end - Date.now() + 20)), () => { this._t = 0; if (over(f, Date.now())) this._ended(f); else this._arm(); return GLib.SOURCE_REMOVE; }); }
    /** The bar is rebuilt afterwards: this may run inside a click on it. */
    _redraw() { this._r ||= GLib.idle_add(GLib.PRIORITY_DEFAULT, () => { this._r = 0; this.app.reload(); return GLib.SOURCE_REMOVE; }); }
    /** Ask how long, under a widget. */
    ask(view) { this.app.popups.open(view, focusSpec(this.app)); }
    /** From the command line: minutes, 0 for no end, pause, stop, or nothing for the last length. */
    command(what) { if (what === 'stop' || what === 'pause') { const on = !!this.now; this[what](); return on; } const minutes = what === '' ? this.last.minutes : /^\d{1,3}$/.test(what) ? Number(what) : null; if (minutes === null) return false; this.start({...this.last, minutes}); return true; }
    /** Notifications come back unless the screen is only locked. */
    destroy(locked) { if (this._t) GLib.source_remove(this._t); if (this._r) GLib.source_remove(this._r); this._t = this._r = 0; if (this.now && !locked) this._loud(this.now); }
}

export const focusSpec = app => ({style: {width: 300}, pin: false, build: ctx => app.focusMode.now ? new Running(ctx) : new Start(ctx)});
/** Rows of buttons and labels in the popup's own colors. */
export class Panel extends Custom {
    constructor(ctx) { super(ctx); this.mode = ctx.app.focusMode; this.paint = []; }
    refresh() {
        const ap = this.ctx.appearance, accent = parseColor(this.style.accent ?? '#0a84ff', ap), fg = css(parseColor(this.style.foreground, ap)) ?? '#fff', light = luminance(accent) > 0.6; this.c = {fg, accent: css(accent), on: light ? '#1c1c1f' : '#ffffff', card: 'rgba(128,128,128,0.18)', over: 'rgba(128,128,128,0.32)', text: textCss(this.style, ap)}; this.paint.forEach(f => f());
    }
    label(text, more, props = {}) { const l = new St.Label({text, y_align: A.CENTER, ...props}); this.paint.push(() => l.set_style(`${this.c.text}; ${more}`)); return l; }
    button(text, run, look) {
        const label = new St.Label({text, x_align: A.CENTER, x_expand: true}), b = new St.Button({child: label, can_focus: true, track_hover: true, x_expand: true, accessible_name: text}), paint = () => { const hot = b.hover || b.has_key_focus(), {main, chosen} = look?.() ?? {}, {c} = this; b.set_style(`padding: 9px 10px; border-radius: 9px; background-color: ${main ? c.accent : hot ? c.over : c.card}; border: 2px solid ${chosen || (main && b.has_key_focus()) ? main ? c.fg : c.accent : 'transparent'};`); label.set_style(`${c.text}; font-weight: bold; color: ${main ? c.on : c.fg};`); b.opacity = main && b.hover ? 225 : 255; };
        for (const s of ['notify::hover', 'key-focus-in', 'key-focus-out']) b.connect(s, () => this.c && paint()); b.connect('clicked', run); this.paint.push(paint); return b;
    }
    row(...items) { const r = new St.BoxLayout({style: 'spacing: 8px;', x_expand: true}); r.layout_manager.homogeneous = true; items.forEach(i => r.add_child(i)); this.actor.add_child(r); return r; }
}
class Start extends Panel {
    constructor(ctx) {
        super(ctx); const o = this.o = {...this.mode.last}; this.actor.add_child(this.label('Focus', 'font-weight: bold; font-size: 15px;'));
        const lengths = LENGTHS.map(n => this.button(n ? `${n} min` : 'No end', () => { o.minutes = n; this.refresh(); }, () => ({chosen: o.minutes === n}))); this.row(...lengths); this.toggle('silence', 'Silence notifications'); this.toggle('minimal', 'Show only the clock and music'); this.actor.add_child(this.label('Your logo, workspaces and dock stay too.', 'font-size: 11px;', {opacity: 165}));
        const go = this.button('Start', () => { ctx.close(); this.mode.start(o); }, () => ({main: true})); this.actor.add_child(go); ctx.focus = go;
    }
    toggle(key, text) {
        const {o} = this, knob = new St.Widget({y_align: A.CENTER, x_expand: true}), track = new St.Bin({child: knob, y_align: A.CENTER}), box = new St.BoxLayout({x_expand: true}), b = new St.Button({child: box, can_focus: true, track_hover: true, x_expand: true, toggle_mode: true, checked: o[key], accessible_name: text}); box.add_child(this.label(text, '', {x_expand: true})); box.add_child(track);
        const paint = () => { const {c} = this; b.set_style(`padding: 9px 11px; border-radius: 9px; background-color: ${b.hover || b.has_key_focus() ? c.over : c.card};`); track.set_style(`width: 34px; height: 20px; border-radius: 10px; background-color: ${o[key] ? c.accent : 'rgba(128,128,128,0.5)'};`); knob.x_align = o[key] ? A.END : A.START; knob.set_style('width: 16px; height: 16px; border-radius: 8px; background-color: #ffffff; margin: 0 2px;'); };
        b.connect('clicked', () => { o[key] = b.checked; paint(); }); for (const s of ['notify::hover', 'key-focus-in', 'key-focus-out']) b.connect(s, () => this.c && paint()); this.paint.push(paint); this.actor.add_child(b);
    }
}
class Running extends Panel {
    constructor(ctx) {
        super(ctx); const {mode} = this; this.actor.add_child(this.label('Focus', 'font-weight: bold; font-size: 15px;')); this.time = this.label('', 'font-weight: bold; font-size: 34px; font-feature-settings: "tnum";', {x_align: A.CENTER}); this.actor.add_child(this.time); this.note = this.label('', '', {x_align: A.CENTER, opacity: 165}); this.actor.add_child(this.note);
        const hold = this.button('Pause', () => mode.pause()); this.hold = hold; this.row(hold, this.button('Stop', () => { ctx.close(); mode.stop(); })); ctx.focus = hold;
    }
    refresh() { const f = this.mode.now; if (f) { this.time.text = countdown(span(f, Date.now())); this.note.text = f.paused !== null ? 'Paused' : f.end === null ? 'since you started' : `until ${formatDate(new Date(f.end), this.ctx.app.iface.get_string('clock-format') === '12h' ? 'h:mm a' : 'HH:mm', {})}`; this.hold.child.text = this.hold.accessible_name = f.paused !== null ? 'Continue' : 'Pause'; } super.refresh(); }
}
