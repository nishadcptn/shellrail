// One bar per monitor: strip, groups, widgets, overflow and auto-hide.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {groupFor} from '../lib/config.js';
import {resolveStyle, boxCss, padding, parseColor, css, textCss, ruleState, inherited} from '../lib/style.js';
import {formatDate, splitPattern} from '../lib/dateformat.js';
import {appName, createNode, setCss} from './blocks.js';
import {Panel} from './popup.js';
import {scaleFactor, scrollDelta} from './draw.js';
import {SPECIAL} from './special.js';
import {MusicBar} from './music.js';
import {detailsFor} from './details.js';
import {setOrientation} from './compat.js';

const A = Clutter.ActorAlign;
const NATIVE = new Set(['system', 'network', 'wifi', 'battery', 'bluetooth', 'audio', 'microphone', 'nowPlaying', 'calendar', 'disk', 'inputSource', 'privacy']);

/** Left, center and right sections; the center stays centered until it would touch a side. */
const Strip = GObject.registerClass(class SbStrip extends St.Widget {
    _init() { super._init({x_expand: true, y_expand: true}); this.sections = ['left', 'center', 'right'].map(() => { const b = new St.BoxLayout({y_expand: true}); this.add_child(b); return b; }); }
    vfunc_get_preferred_width() { return [0, 0]; }
    vfunc_get_preferred_height(w) { return [0, Math.max(0, ...this.sections.map(s => s.get_preferred_height(w)[1]))]; }
    vfunc_allocate(box) {
        this.set_allocation(box); const c = this.get_theme_node().get_content_box(box), W = c.x2 - c.x1, w = this.sections.map(s => s.get_preferred_width(-1)[1]), gap = this.gap ?? 0;
        const right = Math.min(w[2], W), left = Math.min(w[0], Math.max(0, W - right - gap)), lo = w[0] ? left + gap : 0, hi = W - (w[2] ? right + gap : 0), center = Math.min(w[1], Math.max(0, hi - lo)), x = Math.max(lo, Math.min((W - center) / 2, hi - center));
        for (const [i, [a, b]] of [[0, left], [x, x + center], [W - right, W]].entries()) this.sections[i].allocate(new Clutter.ActorBox({x1: c.x1 + Math.round(a), x2: c.x1 + Math.round(b), y1: c.y1, y2: c.y2}));
    }
});

export class WidgetView {
    constructor(bar, widget, group) {
        this.bar = bar; this.app = bar.app; this.widget = widget; this.group = group; this.hovered = false; this.opened = false; this._offs = []; this._listeners = new Set();
        this.panel = new Panel({reactive: true, track_hover: true, can_focus: true, y_align: A.CENTER, accessible_name: widget.id}); this.actor = this.panel.actor; setOrientation(this.panel.content, Clutter.Orientation.HORIZONTAL); this.panel.content.y_align = A.CENTER;
        const {config} = this.app; this.provider = NATIVE.has(widget.type) || ['script', 'provider'].includes(widget.type) ? this.app.hub.forWidget(widget) : null; this.providerType = this.provider?.config.type;
        this.ctx = {app: this.app, config, appearance: bar.appearance, inPopup: false, widget, transition: widget.transition, output: () => this.output(), states: () => this.states(), perform: a => this.app.perform(a, this), close: () => {}};
        if (widget.type === 'spacer') { this.actor.reactive = false; return; }
        const Special = widget.music ? MusicBar : SPECIAL[widget.type]; if (Special) { this.special = new Special(this); this.panel.content.add_child(this.special.actor); }
        if (widget.overlay) { this.overlay = createNode(this.ctx, widget.overlay); this.overlay.actor.y_align = A.END; this.overlay.actor.x_expand = true; this.actor.add_child(this.overlay.actor); }
        if (this.provider) this._offs.push(this.provider.listen(() => this.changed())); if (widget.type === 'clock') this._offs.push(this.app.onClock(() => this.changed(), /s/.test((widget.format ?? '').replace(/'[^']*'/g, '')))); if (widget.type === 'activeApp') this._offs.push(this.app.onFocus(() => this.changed()));
        this.actor.connect('notify::hover', () => this._hover()); this.actor.connect('button-release-event', (_a, e) => { this.click(e.get_button(), e.get_state()); return Clutter.EVENT_STOP; });
        this.actor.connect('scroll-event', (_a, e) => this._scroll(e)); this.actor.connect('key-press-event', (_a, e) => { if (![Clutter.KEY_Return, Clutter.KEY_space].includes(e.get_key_symbol())) return Clutter.EVENT_PROPAGATE; this.click(1); return Clutter.EVENT_STOP; });
        this.actor.connect('destroy', () => this._cleanup());
    }
    listen(f) { this._listeners.add(f); return () => this._listeners.delete(f); }
    output() {
        const w = this.widget;
        if (this.provider) return this.provider.output ?? {fields: {}, values: {}};
        if (this.special?.output) return this.special.output();
        if (w.type === 'clock') { const now = new Date(), format = w.format ?? 'EEE d MMM  HH:mm', p = splitPattern(format), o = {timeZone: w.timeZone}; return {text: formatDate(now, format, o), icon: w.icon, fields: {date: formatDate(now, p.date, o), time: formatDate(now, p.time, o)}, values: {}}; }
        if (w.type === 'activeApp') return {text: appName(this.app.focusApp) ?? 'Desktop', icon: w.icon, fields: {}, values: {}};
        return {text: w.text ?? '', icon: w.icon, fields: {}, values: {}};
    }
    get dataState() { const o = this.output(); return o.state && !['hover', 'open', 'focused', 'visible', 'empty', 'mode'].includes(o.state) ? o.state : ruleState(this.widget.rules, o); }
    states() { return [this.dataState, this.hovered && 'hover', this.opened && this.widget.type !== 'dock' && 'open'].filter(Boolean); }
    layers() { const c = this.app.config, w = this.widget, g = this.group ? resolveStyle([c.groupDefaults, c.groups[this.group]?.style]) : null, o = this.output(); return [c.defaults, w.role ? c.roles?.[w.role] : null, g?.foreground ? {foreground: g.foreground} : null, w.style, o.style, o.color ? {foreground: o.color} : null]; }
    /** The capsule around this widget, or the shape a capsule of its own should match. */
    pill() { const c = this.app.config, s = resolveStyle([c.groupDefaults, this.group ? c.groups[this.group]?.style : null]); if (s.background == null) return null; const p = padding(s); return {group: !!this.group, radius: s.cornerRadius ?? 0, gap: Math.min(p.top, p.left) + (s.borderColor ? Math.max(1, Math.round(s.borderWidth ?? 1)) : 0)}; }
    /** The blocks a widget without its own layout draws. */
    layout(out) {
        const w = this.widget; if (w.layout) return w.layout; const text = {type: 'field', field: 'text', hideWhenEmpty: 'text_'}, icon = (w.icon !== '' && (w.icon ?? out.icon)) ? {type: 'symbol', source: 'icon'} : null, row = (...c) => ({type: 'row', children: c.filter(Boolean)});
        delete text.hideWhenEmpty; const label = out.text ? text : null;
        switch (this.providerType ?? w.type) {
        case 'activeApp': return row({type: 'appIcon'}, text);
        case 'audio': return row(icon, {type: 'field', field: 'changed', hideWhenEmpty: 'changed'});
        case 'microphone': case 'bluetooth': return row(icon);
        case 'system': return w.graph ? row({type: 'graph', height: 16, lineWidth: 1.2, style: {width: 40}}, icon, label) : ({...row(...[['cpu', 'cpu'], ['memorychip', 'memory']].map(([name, field]) => ({...row({type: 'symbol', name}, {type: 'field', field}), style: {spacing: 5}}))), style: {spacing: 12}});
        case 'wifi': return row(icon, w.showName ? label : null);
        case 'battery': return out.fields?.present === 'false' ? row(icon, label) : row({type: 'battery'});
        case 'network': return row({type: 'networkRates'});
        case 'privacy': return row(...['microphone', 'camera'].filter(k => !w.hideWhenIdle || out.fields?.[k] === 'true').map(k => ({type: 'symbol', name: k === 'camera' ? 'video' : out.fields?.muted === 'true' ? 'mic.slash' : 'mic', style: out.fields?.[k] === 'true' ? {foreground: k === 'camera' ? '#30d158' : '#ff9f0a'} : {opacity: 0.5}})));
        case 'calendar': return out.fields?.phase === 'none' || !out.fields?.phase ? w.hideWhenIdle ? null : row(icon) : row(icon, {...text, style: {maxWidth: 180}}, {type: 'field', field: 'countdown', hideWhenEmpty: 'countdown'});
        case 'nowPlaying': return out.text ? row({type: 'image', source: 'artwork', hideWhenEmpty: 'artwork', style: {width: 18, height: 18, cornerRadius: 4}}, {...text, style: {maxWidth: 220}}, {type: 'equalizer', source: 'playing', height: 11}) : null;
        default: return row(out.value != null && this.provider ? {type: 'graph', height: 16, lineWidth: 1.2, style: {width: 40}} : null, icon, label);
        }
    }
    changed() { this.update(); for (const f of [...this._listeners]) f(); }
    update() {
        if (this._dead) return; const w = this.widget;
        if (w.type === 'spacer') { this.actor.set_style(`width: ${w.style?.width ?? 16}px;`); return; }
        const out = this.output(), style = this.style = resolveStyle([{paddingHorizontal: 10, paddingVertical: 6, spacing: 6, iconSize: 13, fontSize: 13, cornerRadius: 14}, ...this.layers()], this.states());
        this.ctx.appearance = this.bar.appearance; let visible = true;
        // In a capsule the highlight follows its curve, with the same gap all around. A capsule of its own is as tall as the others.
        let tall = 0; const pill = this.pill(), minimum = Math.ceil((style.fontSize ?? 13) * 1.35), p = padding(style); this.inner = pill?.group ? {radius: Math.max(2, pill.radius - pill.gap), height: minimum + p.top + p.bottom} : null;
        if (this.inner && w.style?.cornerRadius == null) style.cornerRadius = this.inner.radius; else if (pill && !pill.group && style.background != null) { const more = pill.gap - (style.borderColor ? 1 : 0); tall = minimum + p.top + p.bottom + 2 * more; p.top = p.bottom = 0; }
        if (w.type === 'workspaces' && this.inner) { p.top = p.bottom = p.left = p.right = 0; if (w.style?.background == null) style.background = null; }
        // On a background of its own, the shape casts the shadow and the text stays clean.
        const inner = style.background != null ? {...style, shadowColor: null} : style;
        if (this.special) { this.special.update(inner); visible = this.special.visible !== false; } else {
            const layout = this.layout(out), key = JSON.stringify(layout); if (this._key !== key) { this._key = key; this.node?.actor.destroy(); this.node = layout ? createNode(this.ctx, layout) : null; if (this.node) this.panel.content.add_child(this.node.actor); }
            this.node?.update(inner); visible = !!this.node && (!this.provider || !!this.provider.output) && (this.node.actor.get_n_children?.() === 0 || this.node.actor.get_children().some(c => c.visible));
        }
        this.overlay?.update(style); if (w.type === 'workspaces' && this.group && !this.inner) { p.top = Math.max(0, p.top - 3); p.bottom = Math.max(0, p.bottom - 3); } this.wanted = visible; if (!this.overflowed) this.actor.visible = visible;
        this.panel.restyle({...style, width: null, height: null, minWidth: null, maxWidth: null}, this.ctx.appearance, {shape: style.shadowFrom === 'shape' || style.background != null});
        setCss(this.panel.content, `padding: ${style.height != null ? 0 : p.top}px ${p.right}px ${style.height != null ? 0 : p.bottom}px ${p.left}px; ${tall && style.height == null ? `height: ${tall}px` : `min-height: ${style.height ?? minimum}px`}; ${style.width != null ? `width: ${style.width - p.left - p.right}px;` : ''}`);
        this.actor.opacity = Math.round(255 * (style.opacity ?? 1)); this.actor.translation_x = style.offsetX ?? 0; this.actor.translation_y = style.offsetY ?? 0;
        if (this.provider?.error && this.widget.type === 'script') this.actor.opacity = 140; if (this._wasVisible !== visible) { this._wasVisible = visible; this.bar.relayout(); }
    }
    popupSpec() {
        const w = this.widget, c = this.app.config; if (w.popup) return w.popup; if (w.popupName) return c.popups[w.popupName];
        if (this.special?.popup) return this.special.popup(); if ((w.menu ?? this.output().menu)?.length) return {style: {width: 240}, layout: {type: 'menu'}};
        return w.details && !w.onClick && !w.open ? detailsFor(this) : null;
    }
    click(button = 1, state = 0) {
        const w = this.widget, env = {BUTTON: ['', 'left', 'middle', 'right'][button] ?? 'left', SENDER: 'mouse.clicked', MODIFIER: [[Clutter.ModifierType.SHIFT_MASK, 'shift'], [Clutter.ModifierType.CONTROL_MASK, 'ctrl'], [Clutter.ModifierType.MOD1_MASK, 'alt'], [Clutter.ModifierType.SUPER_MASK, 'cmd']].filter(([m]) => state & m).map(x => x[1]).join(' ')};
        this._hideTip();
        if (button === 3) { if (w.actions?.rightClick) this.app.perform({command: w.actions.rightClick, env}, this); else this.app.contextMenu(this); return; }
        if (button === 2) { if (w.actions?.middleClick) this.app.perform({command: w.actions.middleClick, env}, this); else if (['audio', 'microphone'].includes(this.providerType)) this.provider.toggleMute(); return; }
        const spec = this.popupSpec(); if (spec) { this.app.popups.toggle(this, spec); return; }
        const command = this.output().onClick ?? w.onClick; if (command || w.open) { this.app.perform({command, open: w.open, env}, this); return; }
        if (this.special?.click) this.special.click(); else if (['audio', 'microphone'].includes(this.providerType)) this.provider.toggleMute(); else if (this.providerType === 'inputSource') this.provider.next(); else if (this.providerType === 'nowPlaying') this.provider.command('playPause'); else if (this.providerType === 'bluetooth' || this.providerType === 'wifi') this.app.popups.toggle(this, detailsFor(this));
    }
    _scroll(e) {
        const d = scrollDelta(e); if (!d) return Clutter.EVENT_STOP; this._acc = (this._acc ?? 0) + d; const a = this.widget.actions;
        if (['audio', 'microphone'].includes(this.providerType) && !a?.scrollUp) { this.provider.step(d * 0.04); return Clutter.EVENT_STOP; }
        const enough = e.get_scroll_source() === Clutter.ScrollSource.FINGER ? 4 : 0.99; if (Math.abs(this._acc) < enough) return Clutter.EVENT_STOP; const up = this._acc > 0; this._acc = 0; const command = up ? a?.scrollUp : a?.scrollDown; if (command) this.app.perform({command, env: {SENDER: 'mouse.scrolled', SCROLL_DELTA: up ? 1 : -1}}, this); else this.special?.scroll?.(up); return Clutter.EVENT_STOP;
    }
    _hover() {
        this.hovered = this.actor.hover; this.update(); const w = this.widget, command = this.hovered ? w.actions?.mouseEntered : w.actions?.mouseExited; if (command) this.app.perform({command, env: {SENDER: this.hovered ? 'mouse.entered' : 'mouse.exited'}}, this);
        if (!this.hovered) { this._hideTip(); this.app.popups.closeSoon(); return; } if (this._wait) GLib.source_remove(this._wait);
        this._wait = GLib.timeout_add(GLib.PRIORITY_DEFAULT, this.app.config.bar?.hoverDelay ?? 400, () => { this._wait = 0; if (!this.hovered || this.opened) return GLib.SOURCE_REMOVE; const hoverOpen = (w.popup ?? this.app.config.popups?.[w.popupName])?.openOnHover, spec = hoverOpen ? this.popupSpec() : w.hoverLayout ? {style: {width: 240, paddingHorizontal: 12, paddingVertical: 10}, layout: w.hoverLayout} : null; if (spec && !this.app.popups.grab) this.app.popups.open(this, spec, {hover: true}); else this._tooltip(); return GLib.SOURCE_REMOVE; });
    }
    _tooltip() {
        const o = this.output(), text = this.provider?.error ?? this.widget.tooltip ?? o.tooltip; if (!text) return; this._hideTip(); const c = this.app.config, ap = this.app.systemAppearance, base = resolveStyle([c.defaults, c.popupDefaults]);
        const t = this._tip = new St.Label({text: String(text)}); t.set_style(`${textCss({...inherited(base), fontSize: 12}, ap)}; ${boxCss({background: this.widget.tooltipBackground ?? base.background, borderColor: base.borderColor, cornerRadius: 8, paddingHorizontal: 9, paddingVertical: 5}, ap)}`); Main.layoutManager.addTopChrome(t);
        const [x] = this.actor.get_transformed_position(), [w] = this.actor.get_transformed_size(), m = this.bar.monitor, gap = 6 * scaleFactor(), edge = this.bar.stripEdge(); t.set_position(Math.round(Math.max(m.x + 6, Math.min(x + (w - t.width) / 2, m.x + m.width - t.width - 6))), Math.round(this.bar.bottom ? edge - gap - t.height : edge + gap)); t.opacity = 0; t.ease({opacity: 255, duration: 120, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    }
    _hideTip() { this._tip?.destroy(); this._tip = null; }
    setOpen(v) { this.opened = v; if (this._dead) return; if (v) this._hideTip(); this.special?.opened?.(v); this.update(); this.bar.hold(v); }
    _cleanup() { this._dead = true; this._hideTip(); if (this._wait) GLib.source_remove(this._wait); this._wait = 0; this._offs.forEach(f => f()); this._offs = []; this._listeners.clear(); this.special?.destroy?.(); }
}

export class Bar {
    constructor(app, monitor) {
        this.app = app; this.monitor = monitor; const cfg = this.cfg = app.config.bar ?? {}, s = scaleFactor(), h = this.height = cfg.height ?? 40, bottom = this.bottom = cfg.position === 'bottom', offset = (cfg.offset ?? 0) + (this.below = this.panelSpace()); this.views = []; this._holds = 0; this.appearance = app.appearance(this);
        this.actor = new St.Widget({name: 'shellrail', reactive: false, layout_manager: new Clutter.BinLayout(), width: monitor.width, height: (h + offset) * s, x: monitor.x, y: this.bottom ? monitor.y + monitor.height - (h + offset) * s : monitor.y});
        const mx = this.mx = cfg.marginHorizontal ?? cfg.margin ?? 0, my = this.my = cfg.marginVertical ?? cfg.margin ?? 0; this.wrap = new St.Widget({layout_manager: new Clutter.BinLayout(), x_expand: true, y_expand: true}); this.wrap.set_style(`margin: ${this.bottom ? my : offset + my}px ${mx}px ${this.bottom ? offset + my : my}px ${mx}px;`); this.actor.add_child(this.wrap);
        this.strip = new Panel({x_expand: true, y_expand: true, reactive: true}); this.wrap.add_child(this.strip.actor); this.strip.actor.connect('button-release-event', (_a, e) => { if (e.get_button() === 3) app.contextMenu(this); return Clutter.EVENT_STOP; });
        this.sections = new Strip(); this.sections.gap = (cfg.spacing ?? 8) * s; this.strip.content.add_child(this.sections); this.sections.set_style(`padding: 0 ${cfg.inset ?? 12}px;`); this.restyle(); this._build();
        const hide = cfg.revealOnHover, auto = hide === true || (hide && app.displayMatches(hide, monitor)); this.clears = !auto && cfg.keepWindowsClear !== false; Main.layoutManager.addChrome(this.actor, {affectsStruts: this.clears, trackFullscreen: cfg.showOnFullScreen !== true}); this.actor.connect('notify::visible', () => app.placeBanners()); if (auto) this._autoHide();
        this.views.forEach(v => v.update()); this.relayout();
    }
    /** When GNOME's panel is kept, a bar at the top of the same screen goes below it. */
    panelSpace() { return this.bottom || this.app.config.gnome?.hidePanel !== false || this.monitor.index !== Main.layoutManager.primaryIndex ? 0 : Math.round(Main.layoutManager.panelBox.get_preferred_height(-1)[1] / scaleFactor()); }
    stripEdge() { const s = scaleFactor(), [, y] = this.actor.get_transformed_position(); return this.bottom ? y + this.my * s : y + this.actor.height - this.my * s; }
    /** Blur what's behind a glass bar. The blur can't follow round corners, so it stays inside them. */
    _glass(radius) { const g = this.cfg.glass, on = g && g.enabled !== false; if (!on) { this._blur?.destroy(); this._blur = null; return; } if (!this._blur) { this._blur = new St.Widget({x_expand: true, y_expand: true}); this._blur.add_effect(new Shell.BlurEffect({mode: Shell.BlurMode.BACKGROUND, radius: 40 * scaleFactor(), brightness: 1})); this.wrap.insert_child_at_index(this._blur, 0); } setCss(this._blur, `margin: ${Math.ceil(Math.min(radius, (this.height - 2 * this.my) / 2) * 0.3)}px`); }
    restyle() { const c = this.cfg, style = {cornerRadius: 0, ...(c.background !== undefined ? {background: c.background} : {}), ...c.style}, edges = style.borderEdges; this._glass(style.cornerRadius); this.strip.restyle(style, this.appearance); if (style.borderColor && edges !== 'all') { const col = css(parseColor(style.borderColor, this.appearance)), side = this.bottom ? 'top' : 'bottom'; setCss(this.strip.actor, `${boxCss({...style, borderColor: null}, this.appearance, {pad: {top: 0, bottom: 0, left: 0, right: 0}})}; border-${side}: ${Math.max(1, Math.round(style.borderWidth ?? 1))}px solid ${col};`); } }
    setAppearance(a) { if (a === this.appearance) return; this.appearance = a; this.restyle(); this._styleGroups(); this.views.forEach(v => v.update()); }
    _build() {
        const {config} = this.app, widgets = config.widgets.filter(w => this.app.displayMatches(w.display ?? 'all', this.monitor)), spacing = this.cfg.spacing ?? 8, section = {left: 0, notchLeft: 1, center: 1, notchRight: 1, right: 2}, order = ['left', 'notchLeft', 'center', 'notchRight', 'right']; this.groups = []; this.sections.sections.forEach(b => b.set_style(`spacing: ${spacing}px;`));
        for (const pos of order) {
            let run = null;
            for (const w of widgets.filter(x => x.position === pos)) {
                const g = groupFor(w, config.groups), box = this.sections.sections[section[pos]]; let view; try { view = new WidgetView(this, w, g); } catch (e) { console.error(`[shellrail] widget ${w.id}: ${e.message}\n${e.stack}`); continue; } this.views.push(view); view.actor.connect('notify::width', () => this.relayout());
                if (!g) { run = null; this._divide(box); box.add_child(view.actor); continue; }
                if (run?.name !== g) { this._divide(box); run = {name: g, panel: new Panel({y_align: A.CENTER}), views: []}; setOrientation(run.panel.content, Clutter.Orientation.HORIZONTAL); box.add_child(run.panel.actor); this.groups.push(run); } run.panel.content.add_child(view.actor); run.views.push(view); view.run = run;
            }
        }
        this.more = new St.Button({label: '⋯', visible: false, can_focus: true, y_align: A.CENTER}); this.more.connect('clicked', () => this._showMore()); this.sections.sections[2].insert_child_at_index(this.more, 0); this._styleGroups();
    }
    _divide(box) { const d = this.cfg.divider; if (!d?.background || !box.get_n_children()) return; const line = new St.Widget({y_align: A.CENTER}); line.set_style(`width: ${d.width ?? 1}px; height: ${d.height ?? 16}px; border-radius: ${d.cornerRadius ?? 0}px; background-color: ${css(parseColor(d.background, this.appearance))};`); line.opacity = 255 * (d.opacity ?? 1); box.add_child(line); }
    _styleGroups() { const c = this.app.config; for (const g of this.groups) { const s = resolveStyle([c.groupDefaults, c.groups[g.name]?.style]), p = padding(s); g.panel.restyle({cornerRadius: 0, ...s}, this.appearance); setCss(g.panel.content, `padding: ${p.top}px ${p.right}px ${p.bottom}px ${p.left}px; spacing: ${s.spacing ?? 0}px;`); } const s = resolveStyle([c.defaults]); this.more.set_style(`${textCss({...s, fontWeight: 'bold'}, this.appearance)}; padding: 0 6px;`); }
    viewAt(x, y) { return this.views.find(v => { if (!v.actor.mapped || !v.actor.reactive) return false; const [ax, ay] = v.actor.get_transformed_position(), [w, h] = v.actor.get_transformed_size(); return x >= ax && x < ax + w && y >= ay && y < ay + h; }); }
    /** Move low-priority widgets behind the More button when they don't fit. Runs after sizes settle. */
    relayout() {
        if (this._idle || this._gone) return;
        this._idle = GLib.idle_add(GLib.PRIORITY_HIGH_IDLE, () => {
            this._idle = 0; const s = scaleFactor(), gap = (this.cfg.spacing ?? 8) * s, room = this.monitor.width - 2 * (this.mx + (this.cfg.inset ?? 12)) * s, size = v => v.actor.get_preferred_width(-1)[1] + gap, shown = this.views.filter(v => v.wanted !== false); let total = shown.reduce((t, v) => t + size(v), 0); const out = new Set();
            if (total > room) for (const v of shown.map((x, i) => [x, i]).filter(([x]) => x.widget.overflow !== 'never' && x.widget.type !== 'spacer').sort((a, b) => (a[0].widget.priority ?? 0) - (b[0].widget.priority ?? 0) || b[1] - a[1]).map(x => x[0])) { if (total + 30 * s <= room) break; total -= size(v); out.add(v); }
            for (const v of this.views) { v.overflowed = out.has(v); const show = v.wanted !== false && !v.overflowed; if (v.actor.visible !== show) v.actor.visible = show; } for (const g of this.groups) { const show = g.views.some(v => v.actor.visible); if (g.panel.actor.visible !== show) g.panel.actor.visible = show; } this.more.visible = out.size > 0; this._hidden = [...out]; return GLib.SOURCE_REMOVE;
        });
    }
    _showMore() { this.app.choose(this.more, (this._hidden ?? []).map(v => ({title: v.output().text || v.widget.id, run: () => v.click(1)}))); }
    // Auto-hide: slide out of the way until the pointer reaches the edge.
    _autoHide() {
        const {monitor: m} = this, s = scaleFactor(); this.actor.reactive = true; this.actor.track_hover = true; this.away = this.bottom ? this.actor.height : -this.actor.height; this.actor.translation_y = this.away;
        this.edge = new St.Widget({reactive: true, track_hover: true, x: m.x, y: this.bottom ? m.y + m.height - 2 * s : m.y, width: m.width, height: 2 * s}); Main.layoutManager.addChrome(this.edge, {trackFullscreen: true}); this.edge.connect('notify::hover', () => this.edge.hover && this._slide(true)); this.actor.connect('notify::hover', () => { if (!this.actor.hover) this._later(); });
    }
    _slide(on) { this.actor.ease({translation_y: on ? 0 : this.away, duration: this.app.motion ? 180 : 0, mode: Clutter.AnimationMode.EASE_OUT_CUBIC}); this.edge.visible = !on; if (on) this._later(1200); }
    _later(ms = 450) { if (this._away) GLib.source_remove(this._away); this._away = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => { this._away = 0; if (!this.actor.hover && !this._holds) this._slide(false); return GLib.SOURCE_REMOVE; }); }
    hold(v) { this._holds = Math.max(0, this._holds + (v ? 1 : -1)); if (this.edge) v ? this._slide(true) : this._later(); }
    destroy() { this._gone = true; if (this._idle) GLib.source_remove(this._idle); if (this._away) GLib.source_remove(this._away); this.edge?.destroy(); this.actor.destroy(); }
}
