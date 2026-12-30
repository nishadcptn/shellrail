// Popups under a widget. A click popup covers the screen so a click elsewhere closes it; a hover popup doesn't.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {resolveStyle, boxCss, textCss, padding, parseGradient, parseColor, css} from '../lib/style.js';
import {createNode, setCss} from './blocks.js';
import {Canvas, paintGradient, scaleFactor} from './draw.js';

/** A box with any background the styles allow; children go in `content`. */
export class Panel {
    constructor(params = {}) {
        this.actor = new St.Widget({layout_manager: new Clutter.BinLayout(), ...params});
        this.content = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_expand: true, y_expand: true}); this.actor.add_child(this.content);
    }
    restyle(style, appearance, options = {}) {
        const g = parseGradient(style.background, appearance), shadow = !!parseColor(style.shadowColor, appearance)?.a,
            // St draws the shadow of a gradient as a hard rectangle, so with a shadow the gradient is painted over a plain color.
            simple = g && !shadow && g.colors.length === 2 && g.angle % 90 === 0, plain = g && shadow ? css(g.colors.at(-1)) : null;
        if (g && !simple) {
            this._g = g; this._r = style.cornerRadius ?? 14;
            if (!this._canvas) { this._canvas = new Canvas((cr, w, h) => paintGradient(cr, w, h, this._g, this._r), {x_expand: true, y_expand: true}); this.actor.insert_child_at_index(this._canvas, 0); }
            this._canvas.queue_repaint();
        } else if (this._canvas) { this._canvas.destroy(); this._canvas = null; }
        setCss(this.actor, boxCss({cornerRadius: 14, ...style, background: g && !simple ? plain : style.background}, appearance, {pad: {top: 0, bottom: 0, left: 0, right: 0}, shape: true, ...options}));
    }
}

export class Popup {
    constructor(app, view, spec, {hover = false} = {}) {
        this.app = app; this.view = view; this.spec = spec; this.hover = hover; this.widget = view.widget; this.views = [];
        const {config} = app, w = view.widget;
        const strip = s => { const {paddingHorizontal: _a, paddingVertical: _b, spacing: _c, paddingLeading: _d, paddingTrailing: _e, paddingTop: _f, paddingBottom: _g, width: _w, height: _h, opacity: _o, offsetX: _x, offsetY: _y, minWidth: _m, maxWidth: _n, states: _s, hoverBackground: _hb, hoverForeground: _hf, shadowFrom: _sf, ...rest} = s ?? {}; return rest; };
        this.style = resolveStyle([{paddingHorizontal: 16, paddingVertical: 16, spacing: 12, width: 360, cornerRadius: 14, fontSize: 13}, strip(config.defaults), config.popupDefaults, {...strip(w.style), background: undefined, borderColor: undefined}, spec.style, w.popupBackground !== undefined ? {background: w.popupBackground} : null].map(l => l && Object.fromEntries(Object.entries(l).filter(([, v]) => v !== undefined))));
        // Text sizes in a compact bar are too small or light for a panel.
        this.style.fontSize = Math.max(12, this.style.fontSize);
        this.panel = new Panel({reactive: true, style_class: 'sb-popup', can_focus: true}); this.actor = this.panel.actor;
        this.ctx = {app, config, appearance: spec.appearance ?? app.systemAppearance, inPopup: true, popupSpacing: this.style.spacing, widget: w, output: () => view.output(), states: () => [], close: () => app.popups.close(), openView: n => this.push(n),
            perform: a => { if (a.view) { this.push(a.view); return; } app.perform(a, view); if (a.control ? spec.dismissOnControl : spec.dismissOnAction ?? !!(a.command || a.open)) app.popups.close(); }};
        const s = this.style, p = padding(s); this.panel.restyle({...s, width: null, height: null}, this.ctx.appearance); if (spec.flush) { const r = s.cornerRadius; setCss(this.actor, `${this.actor.get_style()} border-radius: ${view.bar.bottom ? `${r}px ${r}px 0 0` : `0 0 ${r}px ${r}px`};`); }
        this.scroll = new St.ScrollView({hscrollbar_policy: St.PolicyType.NEVER, x_expand: true, y_expand: true}); this.body = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_expand: true}); this.scroll.set_child(this.body); this.panel.content.add_child(this.scroll);
        this.bodyCss = `padding: ${p.top}px ${p.right}px ${p.bottom}px ${p.left}px; width: ${s.width - p.left - p.right}px; ${textCss(s, this.ctx.appearance)};`;
        this._show(spec.layout, null);
        this._off = view.listen(() => this.update());
    }
    _show(layout, name) {
        this.custom?.destroy?.(); this.body.destroy_all_children(); setCss(this.body, this.bodyCss); this.custom = null; this.node = null;
        if (name) { const back = createNode(this.ctx, {type: 'row', native: {back: true}, onClick: 'back', children: [{type: 'symbol', name: 'chevron.left'}, {type: 'text', text: this.spec.titles?.[name] ?? '', role: 'heading'}]}); this.ctx.back = () => this.pop(); back._act = () => this.pop(); back.update(this.style); back.actor.set_style(`${back.actor.style ?? ''} padding-bottom: 8px;`); this.body.add_child(back.actor); }
        const build = name ? typeof layout === 'function' && layout : this.spec.build; if (build) { this.custom = build(this.ctx, this); this.body.add_child(this.custom.actor); this.custom.update(this.style); } else { this.node = createNode(this.ctx, {...layout, _top: true}); this.body.add_child(this.node.actor); this.node.update(this.style); }
    }
    push(name) { if (this.spec.views?.[name]) { this.views.push(name); this._show(this.spec.views[name], name); this.app.popups.place(); } }
    pop() { this.views.pop(); const n = this.views.at(-1); this._show(n ? this.spec.views[n] : this.spec.layout, n); this.app.popups.place(); }
    update() { this.node?.update(this.style); this.custom?.update(this.style); }
    destroy() { this._off?.(); this.spec.onDestroy?.(); this.custom?.destroy?.(); this.actor.destroy(); }
}

export class PopupManager {
    constructor(app) { this.app = app; this.pinned = []; }
    isOpen(view) { return this.current?.view === view; }
    toggle(view, spec) { if (this.current?.view === view && !this.current.hover) this.close(); else this.open(view, spec); }
    open(view, spec, options = {}) {
        this.close(true); this._cancelClose();
        const p = this.current = new Popup(this.app, view, spec, options);
        if (options.hover) {
            Main.layoutManager.addTopChrome(p.actor); p.actor.track_hover = true;
            p.actor.connect('notify::hover', () => p.actor.hover ? this._cancelClose() : this.closeSoon()); p.actor.connect('button-press-event', () => { this._cancelClose(); p.stay = true; return Clutter.EVENT_PROPAGATE; });
        } else {
            this.cover = new St.Widget({reactive: true, x: 0, y: 0, width: global.screen_width, height: global.screen_height, can_focus: true}); Main.layoutManager.addTopChrome(this.cover); this.cover.add_child(p.actor);
            this.cover.connect('button-press-event', (_a, e) => this._outside(e)); this.cover.connect('touch-event', (_a, e) => e.type() === Clutter.EventType.TOUCH_BEGIN ? this._outside(e) : Clutter.EVENT_PROPAGATE);
            this.cover.connect('key-press-event', (_a, e) => { if (e.get_key_symbol() !== Clutter.KEY_Escape) return p.custom?.key?.(e) ?? Clutter.EVENT_PROPAGATE; if (p.views.length) p.pop(); else this.close(); return Clutter.EVENT_STOP; });
            this.grab = Main.pushModal(this.cover, {actionMode: Shell.ActionMode.POPUP}); (p.ctx.focus ?? p.actor).grab_key_focus();
            global.focus_manager.add_group(p.actor);
        }
        this.place(); view.setOpen(true); if (spec.onOpen) this.app.perform({command: spec.onOpen}, view);
        if (this.app.motion) { const up = view.bar.bottom, [, w] = p.actor.get_preferred_width(-1), [, h] = p.actor.get_preferred_height(w), from = spec.flush ? view.actor.get_transformed_size() : null; p.actor.set_pivot_point(0.5, up ? 1 : 0); p.actor.opacity = from ? 160 : 0; p.actor.scale_x = from ? Math.min(1, from[0] / w) : 0.96; p.actor.scale_y = from ? Math.min(1, from[1] / h) : 0.96; p.actor.ease({opacity: 255, scale_x: 1, scale_y: 1, duration: spec.flush ? 220 : 160, mode: Clutter.AnimationMode.EASE_OUT_CUBIC}); }
    }
    _outside(e) {
        const [x, y] = e.get_coords(), a = this.current.actor, [ax, ay] = a.get_transformed_position(), [w, h] = a.get_transformed_size();
        // Stopping a press here would also cancel the button under it.
        if (x >= ax && x < ax + w && y >= ay && y < ay + h) return Clutter.EVENT_PROPAGATE;
        // A click on another widget goes straight to it.
        const old = this.current.view, {key} = this.current.spec, target = this.app.bars.map(b => b.viewAt(x, y)).find(Boolean); this.close(); if (target?.special?.clickAt) target.special.clickAt(x, y, e.get_button?.() ?? 1, target === old ? key : null); else if (target && target !== old) target.click(e.get_button?.() ?? 1); return Clutter.EVENT_STOP;
    }
    place() {
        const p = this.current; if (!p) return; const {view, spec, actor} = p, s = scaleFactor(), m = view.bar.monitor, bar = view.bar, gap = spec.flush ? 0 : (spec.offset ?? this.app.config.bar?.popupOffset ?? 6) * s;
        const room = m.height - bar.actor.height - gap - 16 * s; setCss(p.scroll, `max-height: ${Math.floor(room / s)}px; ${spec.height ? `height: ${spec.height}px;` : ''}`);
        const [, w] = actor.get_preferred_width(-1), [, h] = actor.get_preferred_height(w), [ax, aw] = spec.anchor ?? [view.actor.get_transformed_position()[0], view.actor.get_transformed_size()[0]];
        const x = spec.alignment === 'leading' ? ax : spec.alignment === 'trailing' ? ax + aw - w : ax + (aw - w) / 2, edge = !spec.flush ? bar.stripEdge() : bar.bottom ? m.y + m.height : m.y + bar.below * s;
        actor.set_position(Math.round(Math.max(m.x + 8 * s, Math.min(x, m.x + m.width - w - 8 * s))), Math.round(bar.bottom ? edge - gap - Math.min(h, room) : edge + gap));
    }
    closeSoon() { if (this._timer || !this.current?.hover || this.current.stay) return; this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 260, () => { this._timer = 0; const c = this.current; if (c?.hover && !c.actor.hover && !c.view.hovered) this.close(); return GLib.SOURCE_REMOVE; }); }
    _cancelClose() { if (this._timer) GLib.source_remove(this._timer); this._timer = 0; }
    close(now = false) {
        this._cancelClose(); const p = this.current; if (!p) return; this.current = null;
        const {cover, grab} = this; this.cover = null; this.grab = null; if (grab) Main.popModal(grab);
        if (p.spec.onClose) this.app.perform({command: p.spec.onClose}, p.view); p.view.setOpen(false);
        const end = () => { p.destroy(); cover?.destroy(); }; p._off?.(); p._off = null; if (cover) cover.reactive = false;
        if (now || !this.app.motion) end(); else p.actor.ease({opacity: 0, duration: 110, mode: Clutter.AnimationMode.EASE_IN_QUAD, onComplete: end});
    }
    destroy() { this.close(true); }
}
