// Draws layout blocks: rows, fields, graphs, sliders, lists and the rest, in the bar and in popups.
// Each node has an `actor` and `update(parentStyle)`, which re-reads the data and restyles it.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';
import {resolveStyle, boxCss, textCss, inherited, parseColor, blockVisible, contentShadow, css} from '../lib/style.js';
import {iconName} from '../lib/icons.js';
import {fold} from '../lib/fuzzy.js';
import {Canvas, Slider, makeSwitch, paintGraph, paintProgress, paintRing, paintBattery, paintHalo} from './draw.js';

const V = Clutter.Orientation.VERTICAL, H = Clutter.Orientation.HORIZONTAL, A = Clutter.ActorAlign;
const ALIGN = {leading: A.START, center: A.CENTER, trailing: A.END};
const WHITE = {r: 255, g: 255, b: 255, a: 1};
// The closing semicolon matters: St drops a whole style that ends in a quoted value.
export const setCss = (actor, text) => { text = `${text.trimEnd().replace(/;$/, '')};`; if (actor._css !== text) { actor._css = text; actor.set_style(text); } };
const setText = (label, t) => { if (label.text !== t) label.text = t; };

let iconDir = null, pack = null;
export const setIconDir = d => { iconDir = d; };
/** Icons from a pack replace the ones it has; the rest stay as they are. */
export const setIconPack = p => { pack = p; };
export function gicon(symbol) {
    const n = iconName(symbol); if (!n) return null; const own = pack && `${n.startsWith('bundled:') ? `sb-${n.slice(8)}-symbolic` : n}.svg`; if (own && pack.names.has(own)) return Gio.icon_new_for_string(`${pack.dir}/${own}`);
    if (n.startsWith('bundled:')) return Gio.icon_new_for_string(`${iconDir}/sb-${n.slice(8)}-symbolic.svg`);
    if (n.startsWith('/')) return Gio.icon_new_for_string(n);
    return new Gio.ThemedIcon({name: n});
}
export function symbolIcon(symbol, size) { return new St.Icon({gicon: gicon(symbol), icon_size: size, y_align: A.CENTER}); }

/** Text with **bold**, *italics*, `code` and [links] as Pango markup. */
export function markdown(text) {
    const esc = GLib.markup_escape_text(text, -1);
    return esc.replace(/^#{1,6} (.+)$/gm, '<b>$1</b>').replace(/^[-*] /gm, '• ').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|\W)\*([^*\n]+)\*/g, '$1<i>$2</i>').replace(/`([^`\n]+)`/g, '<tt>$1</tt>').replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<u>$1</u>');
}

/**
 * ctx: {app, config, appearance, inPopup, output(), states(), perform(action), close(), openView(name), widget}
 */
export class Node {
    constructor(ctx, block, row = null) {
        this.ctx = ctx; this.block = block; this.row = row; this.children = []; this.hovered = false;
        this.actor = this[`_${block.type}`]?.() ?? new St.Widget();
        const a = ALIGN[block.alignment];
        if (a !== undefined) { this.actor.x_align = a; this.actor.x_expand = !block.fitWidth; }
        const clickable = ['onClick', 'onClickField', 'open', 'openField', 'view', 'quitField', 'nowPlayingCommand', 'selectOutputDeviceField', 'selectInputDeviceField', 'selectInputSourceField'].some(k => block[k] != null) && block.type !== 'button';
        const hoverable = clickable || block.style?.hoverBackground || block.style?.states?.hover || ctx.config.roles?.[block.role]?.states?.hover;
        if (hoverable) {
            this.actor.reactive = true; this.actor.track_hover = true;
            this.actor.connect('notify::hover', () => { this.hovered = this.actor.hover; if (this._parent) this.update(this._parent); });
        }
        if (clickable) {
            this.actor.can_focus = true;
            this.actor.connect('button-release-event', (_a, e) => { if (e.get_button() !== 1) return Clutter.EVENT_PROPAGATE; this._act(); return Clutter.EVENT_STOP; });
            this.actor.connect('key-press-event', (_a, e) => { if (![Clutter.KEY_Return, Clutter.KEY_space].includes(e.get_key_symbol())) return Clutter.EVENT_PROPAGATE; this._act(); return Clutter.EVENT_STOP; });
        }
    }
    field(name) { return this.row?.[name] ?? this.ctx.output().fields?.[name]; }
    value(name) { const o = this.ctx.output(), v = o.values?.[name] ?? o.fields?.[name]; return v === 'true' ? 1 : Number(v) || 0; }
    _act() {
        const b = this.block;
        this.ctx.perform({command: b.onClick ?? (b.onClickField ? this.field(b.onClickField) : null), open: b.open ?? (b.openField ? this.field(b.openField) : null), view: b.view, quit: b.quitField ? {pid: this.field(b.quitField), name: this.field('name')} : null, media: b.nowPlayingCommand,
            outputDevice: b.selectOutputDeviceField ? this.field(b.selectOutputDeviceField) : null, inputDevice: b.selectInputDeviceField ? this.field(b.selectInputDeviceField) : null, inputSource: b.selectInputSourceField ? this.field(b.selectInputSourceField) : null, native: b.native, row: this.row});
    }
    _control(value, done) {
        const b = this.block, final = done || b.continuous || b.set;
        if (b.set) this.ctx.perform({set: b.set, value}); else if (final && b.onChange) this.ctx.perform({command: b.onChange, control: true, env: {VALUE: String(value), SENDER: 'control.changed'}});
    }

    update(parent) {
        this._parent = parent; const {ctx, block} = this, out = ctx.output();
        const visible = blockVisible(block, out, this.row);
        if (this.actor.visible !== visible) this.actor.visible = visible;
        if (!visible) return;
        const named = block.styleSource ? out.styles?.[block.styleSource] : block.styleField ? out.styles?.[this.field(block.styleField)] : null;
        const role = block.role ?? (block.type === 'slider' && block.filled === undefined && Object.keys(ctx.config.roles?.slider ?? {}).length ? 'slider' : null);
        const states = this.hovered ? [...ctx.states(), 'hover'] : ctx.states();
        const own = resolveStyle([role ? ctx.config.roles?.[role] : null, block.style, named], states), style = this.style = {...inherited(parent), ...own};
        this.own = own; this.role = role;
        this[`${block.type}Update`]?.(style, own, out);
        this.actor.translation_x = own.offsetX ?? 0; this.actor.translation_y = own.offsetY ?? 0;
        this.actor.opacity = Math.round(255 * (own.opacity ?? 1));
    }
    /** Box properties apply only when set on this block. */
    _box(own) {
        const boxed = ['background', 'borderColor', 'paddingHorizontal', 'paddingVertical', 'paddingLeading', 'paddingTrailing', 'paddingTop', 'paddingBottom', 'width', 'height', 'minWidth', 'maxWidth', 'cornerRadius'].some(k => own[k] != null);
        return boxed ? boxCss({cornerRadius: 0, ...own, shadowColor: own.background != null ? own.shadowColor : null}, this.ctx.appearance) : '';
    }
    _css(style, own) {
        const shadow = this.ctx.inPopup ? null : contentShadow({...style, background: null}, this.ctx.appearance);
        return [textCss(style, this.ctx.appearance), 'font-feature-settings: "tnum"', shadow && `text-shadow: ${shadow}; icon-shadow: ${shadow}`, this._box(own)].filter(Boolean).join('; ');
    }
    color(style, key = 'foreground') { return parseColor(style[key], this.ctx.appearance) ?? WHITE; }

    // Containers
    _container(orientation) {
        const box = new St.BoxLayout({orientation, y_align: orientation === H ? A.CENTER : A.FILL, x_expand: this.ctx.inPopup && !this.block.fitWidth});
        for (const c of this.block.children ?? []) { const n = new Node(this.ctx, c, this.row); this.children.push(n); if (this.ctx.inPopup && orientation === V && c.alignment === undefined) n.actor.x_expand = true; box.add_child(n.actor); }
        return box;
    }
    _row() { return this._container(H); }
    _column() { return this._container(V); }
    rowUpdate(style, own) { setCss(this.actor, `spacing: ${own.spacing ?? (this.ctx.inPopup ? 6 : style.spacing ?? 6)}px; ${this._box(own)}`); this.children.forEach(c => c.update(this.role ? {...style, ...inherited(own)} : style)); }
    columnUpdate(style, own) { setCss(this.actor, `spacing: ${own.spacing ?? (this.block._top ? this.ctx.popupSpacing ?? 12 : this.ctx.inPopup ? 6 : style.spacing ?? 2)}px; ${this._box(own)}`); this.children.forEach(c => c.update(style)); }

    // Text and symbols
    _label() {
        const l = new St.Label({y_align: A.CENTER, x_expand: this.ctx.inPopup && !this.block.fitWidth && this.block.alignment === undefined && !this.block.style?.width}), t = l.clutter_text;
        if (this.block.wrap) { t.line_wrap = true; t.line_wrap_mode = Pango.WrapMode.WORD_CHAR; t.ellipsize = Pango.EllipsizeMode.NONE; } else t.ellipsize = Pango.EllipsizeMode.END;
        return l;
    }
    _text() { return this._label(); }
    _field() { return this._label(); }
    _show(text) {
        const l = this.actor, t = text ?? '';
        if (this.block.markdown) { const m = markdown(t); if (this._m !== m) { this._m = m; l.clutter_text.set_markup(m); } return; }
        const mode = this.block.transition ?? this.ctx.transition;
        if (l.text !== t && l.text && mode && mode !== 'none' && l.mapped && this.ctx.app.motion) { l.text = t; const o = Math.round(255 * (this.own.opacity ?? 1)); l.opacity = 60; if (mode !== 'fade') l.translation_y = 5; l.ease({opacity: o, translation_y: this.own.offsetY ?? 0, duration: 180, mode: Clutter.AnimationMode.EASE_OUT_QUAD}); } else setText(l, t);
    }
    textUpdate(style, own) { this._align(style, own); this._show(this.block.text); }
    fieldUpdate(style, own, out) {
        const f = this.block.field; let v = this.field(f); if (v === undefined && f === 'text' && !this.row) v = out.text;
        this._align(style, own); this._show(v === undefined ? (this.ctx.inPopup ? '—' : '') : String(v));
    }
    _align(style, own) { const right = this.block.alignment === 'trailing' && own.width; setCss(this.actor, `${this._css(style, own)}${right ? '; text-align: right' : ''}`); }
    _symbol() { return new St.Icon({y_align: A.CENTER}); }
    symbolUpdate(style, own, out) {
        const b = this.block, name = b.source ? this.field(b.source) ?? (b.source === 'icon' ? out.icon ?? this.ctx.widget?.icon : null) : b.name;
        if (this._name !== name) { this._name = name; this.actor.gicon = gicon(name); }
        this.actor.visible = !!name; const size = style.iconSize ?? (this.ctx.inPopup ? (style.fontSize ?? 13) + 1 : 13);
        setCss(this.actor, `${this._css(style, own)}; icon-size: ${size}px;`);
    }
    _appIcon() { return new St.Bin({y_align: A.CENTER}); }
    appIconUpdate(style) {
        const app = this.ctx.app.focusApp, size = (style.iconSize ?? 13) + 3, key = `${app?.get_id()}${size}${style.appIcons}`; this.actor.visible = !!app; if (this._key === key) return; this._key = key;
        this.actor.child = app ? appTexture(app, size, style.appIcons) : null;
    }
    _image() { const a = new St.Bin({y_align: A.CENTER}); a.connect('destroy', () => { this._dead = true; }); return a; }
    imageUpdate(_style, own) {
        const p = this.block.source ? this.field(this.block.source) : this.block.path, w = own.width ?? 52, h = own.height ?? 52, r = own.cornerRadius ?? 0; this.actor.visible = !!p; if (!p) return;
        this.ctx.app.images.fetch(p, file => { if (this._dead || !file) return; setCss(this.actor, `width: ${w}px; height: ${h}px; border-radius: ${r}px; background-image: url("${file.replace(/["\\\n]/g, '')}"); background-size: ${this.block.fit === 'fit' ? 'contain' : 'cover'}; background-position: center;`); });
    }
    _divider() { return new St.Widget({x_expand: true}); }
    dividerUpdate(_s, own) { const r = this.ctx.config.roles?.separator ?? {}, c = parseColor(own.background ?? r.background ?? this.ctx.config.tokens?.hairline, this.ctx.appearance) ?? {...WHITE, a: 0.15}; setCss(this.actor, `height: ${own.height ?? r.height ?? 1}px; background-color: ${css(c)};`); }
    _spacer() { return new St.Widget({x_expand: true, y_expand: true}); }

    // Drawn blocks
    _canvas(paint, params = {}) { return new Canvas((cr, w, h) => paint(cr, w, h), {y_align: A.CENTER, ...params}); }
    _track(own) { return parseColor(own.background ?? this.ctx.config.roles?.meter?.background ?? this.ctx.config.tokens?.track, this.ctx.appearance) ?? {...WHITE, a: 0.2}; }
    _graph() { return this._canvas((cr, w, h) => { const o = this.ctx.output(), b = this.block, s = this.style ?? {}, get = k => o.series?.[k] ?? []; paintGraph(cr, w, h, b.source ? get(b.source) : o.samples ?? [], this.color(s, 'accent'), {mirror: b.mirrorSource ? get(b.mirrorSource) : null, mirrorColor: this.color(s), lineWidth: b.lineWidth ?? 1.5, fill: b.fill}); }, {x_expand: this.ctx.inPopup}); }
    graphUpdate(_s, own) { setCss(this.actor, `height: ${this.block.height ?? 16}px; ${own.width ? `width: ${own.width}px;` : 'min-width: 40px;'}`); this.actor.queue_repaint(); }
    _progress() { return this._canvas((cr, w, h) => { const b = this.block, v = this.row?.[b.source] != null ? Number(this.row[b.source]) : this.value(b.source); paintProgress(cr, w, h, v, this.color(this.style, 'accent'), this._track(this.own), {radius: this.own.cornerRadius ?? h / 2, segments: b.segments ?? 0, gap: this.own.spacing ?? 2}); }, {x_expand: this.ctx.inPopup}); }
    progressUpdate(_s, own) { setCss(this.actor, `height: ${this.block.height ?? 4}px; ${own.width ? `width: ${own.width}px;` : 'min-width: 30px;'}`); this.actor.queue_repaint(); }
    _ring() {
        const stack = new St.Widget({layout_manager: new Clutter.BinLayout(), y_align: A.CENTER});
        this._c = this._canvas((cr, w, h) => paintRing(cr, w, h, this.value(this.block.source), this.color(this.style, 'accent'), this._track(this.own), this.block.lineWidth ?? 2, this.block.gap ?? 0), {x_expand: true, y_expand: true, x_align: A.FILL, y_align: A.FILL}); stack.add_child(this._c);
        for (const c of this.block.children ?? []) { const n = new Node(this.ctx, c, this.row); n.actor.x_align = A.CENTER; n.actor.y_align = A.CENTER; n.actor.x_expand = n.actor.y_expand = true; this.children.push(n); stack.add_child(n.actor); } return stack;
    }
    ringUpdate(style) { const d = style.iconSize ?? 16; setCss(this.actor, `width: ${d}px; height: ${d}px;`); this._c.queue_repaint(); this.children.forEach(c => c.update(style)); }
    _battery() { return this._canvas((cr, w, h) => { const st = this.field('state'); paintBattery(cr, w, h, this.value(this.block.source ?? 'percent'), this.color(this.style), {charging: st === 'charging', plugged: st === 'charged', service: this.ctx.inPopup && this.field('health') === 'service'}); }); }
    batteryUpdate(style) { const s = style.iconSize ?? 13, h = Math.round(s * 0.92); setCss(this.actor, `width: ${Math.round(h * 2.15) + 3}px; height: ${h}px;`); this.actor.queue_repaint(); }
    _systemHalo() { return this._canvas((cr, w, h) => { const b = this.block; paintHalo(cr, w, h, {cpu: this.value(b.source ?? 'cpu'), memory: this.value(b.rightSource ?? 'memory'), disk: this.value(b.leftSource ?? 'disk')}, this.color(this.style)); }); }
    systemHaloUpdate(style) { const d = (style.iconSize ?? 13) + 9; setCss(this.actor, `width: ${d}px; height: ${d}px;`); this.actor.queue_repaint(); }
    _equalizer() {
        this._phase = 0; const c = this._canvas((cr, w, h) => { const on = this._on, bw = w / 7; for (let i = 0; i < 4; i++) { const v = on ? 0.35 + 0.65 * Math.abs(Math.sin(this._phase * (0.7 + i * 0.23) + i * 1.7)) : 0.22, x = this.color(this.style); cr.setSourceRGBA(x.r / 255, x.g / 255, x.b / 255, x.a); cr.rectangle(i * bw * 2, h * (1 - v), bw, h * v); cr.fill(); } });
        const stop = () => { if (this._timer) GLib.source_remove(this._timer); this._timer = 0; };
        this._tick = () => { if (this._on && c.mapped && this.ctx.app.motion && !this._timer) this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT_IDLE, 120, () => { if (!this._on || !c.mapped) { this._timer = 0; return GLib.SOURCE_REMOVE; } this._phase += 0.55; c.queue_repaint(); return GLib.SOURCE_CONTINUE; }); };
        c.connect('notify::mapped', () => this._tick()); c.connect('destroy', stop); return c;
    }
    equalizerUpdate() { const h = this.block.height ?? 12; this._on = !this.block.source || this.value(this.block.source) > 0; setCss(this.actor, `width: ${h}px; height: ${h}px;`); this.actor.queue_repaint(); this._tick(); }
    _networkRates() {
        const box = new St.BoxLayout({orientation: V, y_align: A.CENTER});
        this._r = [['↑', 'upload', 'upIdle'], ['↓', 'download', 'downIdle']].map(([arrow, key, idle]) => { const row = new St.BoxLayout({x_expand: true}), a = new St.Label({text: arrow}), v = new St.Label({x_expand: true, x_align: A.END}), u = new St.Label(); [a, v, u].forEach(x => row.add_child(x)); box.add_child(row); return {row, a, v, u, key, idle}; }); return box;
    }
    networkRatesUpdate(style) {
        const size = Math.max(8, Math.round((style.fontSize ?? 13) * 0.72)); setCss(this.actor, `width: ${size * 4.6}px;`);
        for (const r of this._r) { setCss(r.row, `${textCss({...style, fontSize: size, fontWeight: 'medium'}, this.ctx.appearance)}; font-feature-settings: "tnum"; spacing: 2px;`); setText(r.v, this.field(`${r.key}Value`) ?? '0'); setText(r.u, this.field(`${r.key}Unit`) ?? 'K'); r.u.opacity = 170; r.row.opacity = this.field(r.idle) ? 130 : 255; setCss(r.a, r.key === 'download' ? `color: ${css(this.color(style, 'accent'))};` : ''); }
    }

    // Lists and controls
    _list() { const horizontal = this.block.orientation === 'horizontal'; this._box_ = new St.BoxLayout({orientation: horizontal ? H : V, x_expand: this.ctx.inPopup}); if (!this.block.maxHeight) return this._box_; const s = new St.ScrollView({child: this._box_, hscrollbar_policy: St.PolicyType.NEVER, x_expand: true}); s.set_style(`max-height: ${this.block.maxHeight}px;`); return s; }
    listUpdate(style, own, out, rows = out.lists?.[this.block.source] ?? []) {
        setCss(this._box_, `spacing: ${own.spacing ?? 6}px;`);
        while (this.children.length > rows.length) this.children.pop().actor.destroy();
        rows.forEach((row, i) => { let n = this.children[i]; if (!n) { n = new Node(this.ctx, this.block.row, row); this.children.push(n); this._box_.add_child(n.actor); } n.setRow(row); n.update(style); });
    }
    setRow(row) { this.row = row; if (this.block.type !== 'list') this.children.forEach(c => c.setRow(row)); }
    _search() { const box = new St.BoxLayout({orientation: V, x_expand: true, style: 'spacing: 8px;'}); this._entry = new St.Entry({hint_text: this.block.placeholder ?? this.block.title ?? 'Search', can_focus: true, x_expand: true}); this._entry.clutter_text.connect('text-changed', () => this._parent && this.update(this._parent)); box.add_child(this._entry); box.add_child(this._list()); return box; }
    searchUpdate(style, own, out) { this._entryCss(style, own); const q = fold(this._entry.text), keys = this.block.searchFields, all = out.lists?.[this.block.source] ?? []; this.listUpdate(style, {}, out, q ? all.filter(r => (keys ? keys.map(k => r[k]) : Object.values(r)).some(v => fold(String(v ?? '')).includes(q))) : all); }
    _entryCss(style, own) { setCss(this._entry, `${textCss(style, this.ctx.appearance)}; caret-color: ${css(this.color(style, 'accent'))}; ${boxCss({background: this.ctx.config.tokens?.track, cornerRadius: 8, paddingHorizontal: 10, paddingVertical: 6, ...own}, this.ctx.appearance)}`); }
    _input() { this._entry = new St.Entry({hint_text: this.block.placeholder ?? this.block.title ?? '', can_focus: true, x_expand: true}); this._entry.clutter_text.connect('activate', () => { const v = this._entry.text; if (!v) return; this._entry.text = ''; this.ctx.perform({command: this.block.onSubmit, control: true, env: {VALUE: v, SENDER: 'control.changed'}}); }); if (this.block.autofocus) this.ctx.focus = this._entry; return this._entry; }
    inputUpdate(style, own) { this._entryCss(style, own); }
    _button() { const b = new St.Button({label: this.block.title, can_focus: true, track_hover: true, x_expand: this.block.alignment === undefined}); b.connect('clicked', () => this._act()); b.connect('notify::hover', () => { this.hovered = b.hover; if (this._parent) this.update(this._parent); }); return b; }
    buttonUpdate(style, own) { const r = resolveStyle([{background: this.ctx.config.tokens?.track, cornerRadius: 8, paddingHorizontal: 12, paddingVertical: 6}, this.ctx.config.roles?.button, own], this.hovered ? ['hover'] : []); setCss(this.actor, `${textCss({...style, ...inherited(r)}, this.ctx.appearance)}; ${boxCss(r, this.ctx.appearance)}`); }
    _titled(control) { const row = new St.BoxLayout({x_expand: true, style: 'spacing: 10px;'}); this._title = new St.Label({text: this.block.title ?? '', y_align: A.CENTER, x_expand: control.x_expand !== true, visible: !!this.block.title && !this.block.hideTitle}); row.add_child(this._title); row.add_child(control); return row; }
    _slider() { const b = this.block, min = b.min ?? 0, max = b.max ?? 1, step = b.step ?? 0.01, filled = b.filled ?? (Object.keys(this.ctx.config.roles?.slider ?? {}).length > 0); this._s = new Slider({filled, height: b.style?.height, onChange: (v, done) => this._control(Number((Math.round((min + v * (max - min)) / step) * step).toFixed(6)), done)}); if (!this.ctx.inPopup) this._s.x_expand = false; return this._titled(this._s); }
    sliderUpdate(style, own) { const b = this.block, min = b.min ?? 0, max = b.max ?? 1; setCss(this._title, this._css(style, {})); this._s.colors = {fill: this.color(style, 'accent'), track: this._track(own), knob: WHITE}; this._s.setValue((this.value(b.source) - min) / (max - min || 1)); this._s.queue_repaint(); }
    _toggle() { this._w = makeSwitch(false, {accent: WHITE, track: WHITE}, on => this._control(on, true)); this._colors = {}; return this._titled(this._w); }
    toggleUpdate(style, own) { setCss(this._title, this._css(style, {})); const on = this.value(this.block.source) > 0; if (!this._made || this._acc !== style.accent) { this._made = true; this._acc = style.accent; const next = makeSwitch(on, {accent: this.color(style, 'accent'), track: this._track(own)}, v => this._control(v, true)); this.actor.replace_child(this._w, next); this._w = next; } this._w.setOn(on); }
    _segmented() { const box = new St.BoxLayout({x_expand: true}); this._o = (this.block.options ?? []).map(o => { const b = new St.Button({label: o.title, x_expand: true, can_focus: true}); b.connect('clicked', () => this._control(o.value, true)); box.add_child(b); return [o, b]; }); return box; }
    segmentedUpdate(style, own) { const cur = this.field(this.block.source), track = this._track(own); setCss(this.actor, `background-color: ${css(track)}; border-radius: 8px; padding: 2px;`); for (const [o, b] of this._o) { const on = o.value === cur; setCss(b, `${textCss(on ? {...style, foreground: style.accentText ?? '#ffffff'} : style, this.ctx.appearance)}; padding: 4px 8px; border-radius: 6px; background-color: ${on ? css(this.color(style, 'accent')) : 'transparent'};`); } }
    _chooser() { this._cb = new St.Button({x_expand: false, x_align: A.START, can_focus: true}); this._cb.connect('clicked', () => { const o = this.ctx.output(), group = this.field(this.block.source), opts = (o.lists?.[this.block.optionsSource] ?? []).filter(x => x.group === group), groups = o.lists?.[this.block.groupsSource] ?? []; this.ctx.app.choose(this._cb, [...groups.map(g => ({title: g.title, checked: g.value === group, run: () => this.ctx.perform({command: this.block.onChange, control: true, env: {VALUE: g.value, GROUP: g.value, SENDER: 'control.changed'}})})), null, ...opts.map(x => ({title: x.title, checked: x.value === this.field('option'), run: () => this.ctx.perform({command: this.block.onChange, control: true, env: {VALUE: x.value, GROUP: group, OPTION: x.value, SENDER: 'control.changed'}})}))]); }); return this._cb; }
    chooserUpdate(style, own, out) { const cur = this.field(this.block.source), g = (out.lists?.[this.block.groupsSource] ?? []).find(x => x.value === cur); this._cb.label = `${g?.title ?? this.block.title}  ▾`; setCss(this._cb, `${textCss(style, this.ctx.appearance)}; ${boxCss({background: this.ctx.config.tokens?.track, cornerRadius: 12, paddingHorizontal: 12, paddingVertical: 5, ...own}, this.ctx.appearance)}`); }
    _menu() { this._box_ = new St.BoxLayout({orientation: V, x_expand: true}); return this._box_; }
    menuUpdate(style, _own, out) {
        const items = out.menu ?? this.ctx.widget?.menu ?? [], sig = JSON.stringify(items); if (this._sig === sig) return; this._sig = sig; this._box_.destroy_all_children(); this.children = [];
        for (const it of items) { const n = new Node(this.ctx, {type: 'row', onClick: it.onClick, style: {paddingHorizontal: 8, paddingVertical: 5, cornerRadius: 6, hoverBackground: this.ctx.config.tokens?.track}, children: [{type: 'text', text: it.title ?? ''}, ...(it.detail ? [{type: 'text', text: it.detail, role: 'secondary', alignment: 'trailing'}] : [])]}); this.children.push(n); this._box_.add_child(n.actor); n.update(style); }
    }
}
export function createNode(ctx, block, row = null) { return new Node(ctx, block, row); }

/** This extension's own windows have no app file to name them. */
export const appName = app => { const m = /^(?:window:)?io\.github\.nishadcptn\.Shellrail\.(\w+)$/.exec(app?.get_name() ?? ''); return m ? {Store: 'Widget Store', Update: 'Shellrail', Welcome: 'Shellrail'}[m[1]] ?? m[1] : app?.get_name(); };
export function appTexture(app, size, mode = 'color') {
    const t = app.create_icon_texture(size); t.y_align = A.CENTER;
    if (mode === 'tinted' || mode === 'pixel') { t.add_effect(new Clutter.DesaturateEffect({factor: 1})); const bc = new Clutter.BrightnessContrastEffect(); bc.set_contrast(0.15); t.add_effect(bc); }
    return t;
}
