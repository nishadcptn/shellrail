// Arrange: drag widgets along the bar to move them, or press − to hide one. Every drop is saved at once and can be undone.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {canArrange, dropAt, hideWidget, moveWidget} from '../lib/arrange.js';
import {css, luminance, parseColor} from '../lib/style.js';
import {NAMES} from '../lib/names.js';
import {readFile} from './providers.js';
import {scaleFactor} from './draw.js';

/** Farther than this from the bar, a drop puts the widget back. */
const FAR = 160;
const rect = a => { const [x, y] = a.get_transformed_position(), [width, height] = a.get_transformed_size(); return {x, y, width, height}; };
export class Arrange {
    constructor(app) { this.app = app; this.undos = []; }
    _json() { try { return JSON.parse(readFile(this.app.configPath)); } catch { return null; } }
    start() {
        if (this.cover) return; const {app} = this; app.popups.close(true); if (!app.bars.length) return; if (!canArrange(this._json())) { app.notify('Can’t arrange by dragging', 'Your configuration file sets the order itself, with widgetOrder or a layout for a screen.'); return; }
        this.undos = []; const c = this.cover = new St.Widget({name: 'shellrail-arrange', reactive: true, can_focus: true, x: 0, y: 0, width: global.screen_width, height: global.screen_height}); Main.layoutManager.addTopChrome(c); this.marks = new St.Widget({x: 0, y: 0, width: c.width, height: c.height}); c.add_child(this.marks); this._pill();
        c.connect('button-press-event', (_a, e) => this._press(e)); c.connect('motion-event', (_a, e) => this._motion(e)); c.connect('button-release-event', () => this._release()); c.connect('key-press-event', (_a, e) => { if (e.get_key_symbol() !== Clutter.KEY_Escape) return Clutter.EVENT_PROPAGATE; if (this.drag) this._cancel(); else this.stop(); return Clutter.EVENT_STOP; });
        this.grab = Main.pushModal(c, {actionMode: Shell.ActionMode.POPUP}); global.focus_manager.add_group(c); this.done.grab_key_focus(); this.refresh();
    }
    stop() { if (!this.cover) return; this._cancel(); if (this._idle) GLib.source_remove(this._idle); this._idle = 0; for (const b of this.held ?? []) if (!b._gone) b.hold(false); this.held = null; Main.popModal(this.grab); global.focus_manager.remove_group(this.cover); this.cover.destroy(); this.cover = this.grab = this.marks = null; }
    _pill() {
        const s = scaleFactor(), m = Main.layoutManager.primaryMonitor, accent = parseColor(this.app._accent() ?? '#0a84ff', 'dark'), box = this.pill = new St.BoxLayout({reactive: true, style: 'spacing: 8px; padding: 8px 8px 8px 18px; border-radius: 24px; background-color: rgba(28,28,31,0.96); border: 1px solid rgba(255,255,255,0.12); color: #ffffff;'});
        box.add_child(new St.Label({text: 'Drag widgets to move them', y_align: Clutter.ActorAlign.CENTER, style: 'padding-right: 8px;'})); const button = (text, run, main) => { const b = new St.Button({label: text, can_focus: true, track_hover: true}), paint = () => b.set_style(`padding: 7px 16px; border-radius: 16px; font-weight: bold; color: ${main && luminance(accent) > 0.6 ? '#1c1c1f' : '#ffffff'}; background-color: ${main ? css(accent) : `rgba(255,255,255,${b.hover ? 0.24 : 0.14})`}; border: 2px solid ${b.has_key_focus() ? '#ffffff' : 'transparent'};`); for (const e of ['notify::hover', 'key-focus-in', 'key-focus-out']) b.connect(e, paint); b.connect('clicked', run); paint(); box.add_child(b); return b; };
        this.undo = button('Undo', () => this._undo()); this.done = button('Done', () => this.stop(), true); this.undo.visible = false; const place = () => box.set_position(Math.round(m.x + (m.width - box.width) / 2), Math.round(this.app.config.bar?.position === 'bottom' ? m.y + 90 * s : m.y + m.height - box.height - 90 * s)); box.connect('notify::width', place); box.connect('notify::height', place); this.cover.add_child(box); place();
    }
    /** After the bar was built again: mark its widgets once they have their places. */
    refresh() {
        if (!this.cover) return; this._cancel(); this.marks.destroy_all_children(); for (const b of this.app.bars) if (!this.held?.includes(b)) b.hold(true); this.held = [...this.app.bars]; this.undo.visible = this.undos.length > 0; if (this._idle) return;
        this._idle = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 60, () => { this._idle = 0; this._badges(); return GLib.SOURCE_REMOVE; });
    }
    _badges() {
        this.marks.destroy_all_children(); const own = new Set(this._json()?.widgets.map(w => w.id)), s = scaleFactor(); this.items = this.app.bars.flatMap(bar => bar.views.filter(v => v.actor.mapped && v.widget.type !== 'spacer').map(v => ({bar, view: v, id: v.widget.id, own: own.has(v.widget.id), position: v.widget.position, ...rect(v.actor), group: v.run && {name: v.run.name, ...rect(v.run.panel.actor)}})));
        for (const i of this.items) { if (!i.own) continue; const b = new St.Button({child: new St.Label({text: '−', x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER}), can_focus: true, track_hover: true, accessible_name: `Hide ${NAMES[i.view.widget.type] ?? i.id}`}), paint = () => b.set_style(`width: 14px; height: 14px; padding: 0; border-radius: 9px; font-size: 13px; font-weight: bold; color: #ffffff; background-color: ${b.hover || b.has_key_focus() ? '#c7421a' : '#5a5a60'}; border: 1px solid rgba(255,255,255,0.35);`); for (const e of ['notify::hover', 'key-focus-in', 'key-focus-out']) b.connect(e, paint); paint(); b.connect('clicked', () => this._save(j => hideWidget(j, i.id))); this.marks.add_child(b); b.set_position(Math.round(i.x + i.width - 9 * s), Math.round(Math.max(i.y - 5 * s, i.bar.monitor.y + 1))); }
    }
    _bar(x, y) { const s = scaleFactor(); return this.app.bars.find(b => { const r = rect(b.actor); return x >= r.x && x < r.x + r.width && y > r.y - FAR * s && y < r.y + r.height + FAR * s; }); }
    _press(e) {
        if (global.stage.get_event_actor(e) !== this.cover) return Clutter.EVENT_PROPAGATE; // a button's own press
        if (this.drag || e.get_button() !== 1 || !this.items) return Clutter.EVENT_STOP; const [x, y] = e.get_coords(), i = this.items.find(r => x >= r.x && x < r.x + r.width && y >= r.y - 6 && y < r.y + r.height + 6); if (!i) return Clutter.EVENT_STOP;
        if (!i.own) return Clutter.EVENT_STOP; this.drag = {item: i, from: [x, y], dx: i.x - x, was: i.view.actor.opacity}; return Clutter.EVENT_STOP;
    }
    _motion(e) {
        const d = this.drag; if (!d) return Clutter.EVENT_PROPAGATE; const [x, y] = e.get_coords(), s = scaleFactor(), accent = this.app._accent() ?? '#0a84ff';
        if (!d.ghost) { if (Math.hypot(x - d.from[0], y - d.from[1]) < 6 * s) return Clutter.EVENT_STOP; const {view} = d.item, ink = parseColor(view.style?.foreground, view.bar.appearance); d.ghost = new St.Bin({style: `background-color: ${ink && luminance(ink) < 0.4 ? 'rgba(244,243,246,0.96)' : 'rgba(28,28,31,0.92)'}; border: 2px solid ${accent}; border-radius: 14px; box-shadow: 0 6px 16px rgba(0,0,0,0.45); padding: 2px;`, child: new Clutter.Clone({source: d.item.view.actor})}); d.line = new St.Widget({visible: false, style: `background-color: ${accent}; border-radius: 2px;`}); this.cover.add_child(d.line); this.cover.add_child(d.ghost); this.marks.visible = false; }
        d.item.view.actor.opacity = 60; const m = d.item.bar.monitor, up = d.item.bar.bottom, w = d.ghost.width; d.ghost.set_position(Math.round(Math.max(m.x + 4, Math.min(x + d.dx, m.x + m.width - w - 4))), Math.round(up ? y - d.ghost.height - 14 * s : y + 18 * s)); const bar = this._bar(x, y); d.to = null; d.line.visible = false; if (!bar) return Clutter.EVENT_STOP;
        const b = rect(bar.strip.actor), {to, mark} = dropAt(this.items.filter(i => i.bar === bar && i.id !== d.item.id).map(i => ({...i, x: i.x - b.x, group: i.group && {...i.group, x: i.group.x - b.x}})), x - b.x, b.width, 60 * s); d.to = to; d.line.visible = true; d.line.set_size(4 * s, b.height - 6 * s); d.line.set_position(Math.round(b.x + mark - 2 * s), Math.round(b.y + 3 * s)); return Clutter.EVENT_STOP;
    }
    _release() { const d = this.drag; if (!d) return Clutter.EVENT_PROPAGATE; const {to} = d, {id} = d.item; this._cancel(); if (to) this._save(j => moveWidget(j, id, to)); return Clutter.EVENT_STOP; }
    _cancel() { const d = this.drag; if (!d) return; this.drag = null; d.ghost?.destroy(); d.line?.destroy(); if (this.marks) this.marks.visible = true; if (!d.item.view._dead) d.item.view.actor.opacity = d.was; }
    /** `edit` changes the settings and returns whether there's anything to save. */
    _save(edit) { const j = this._json(), was = readFile(this.app.configPath); if (!canArrange(j) || !edit(j)) return; this.undos.push(was); this._write(`${JSON.stringify(j, null, 2)}\n`); }
    _undo() { const t = this.undos.pop(); if (t) this._write(t); this.done.grab_key_focus(); }
    /** Not right away: this may run inside a click on a button that's about to go. */
    _write(text) { GLib.idle_add(GLib.PRIORITY_DEFAULT, () => { try { GLib.file_set_contents(this.app.configPath, text); } catch (e) { this.app.notify('Couldn’t save', e.message); return GLib.SOURCE_REMOVE; } if (this.app._alive) this.app.reload(); return GLib.SOURCE_REMOVE; }); }
}
