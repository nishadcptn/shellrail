// Custom-drawn pieces: gradients, graphs, meters, sliders and the battery.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';
import GLib from 'gi://GLib';

export const scaleFactor = () => St.ThemeContext.get_for_stage(global.stage).scale_factor;
const set = (cr, c, a = 1) => cr.setSourceRGBA(c.r / 255, c.g / 255, c.b / 255, c.a * a);
function rounded(cr, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2)); cr.newSubPath();
    cr.arc(x + w - r, y + r, r, -Math.PI / 2, 0); cr.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
    cr.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI); cr.arc(x + r, y + r, r, Math.PI, 1.5 * Math.PI); cr.closePath();
}

export const Canvas = GObject.registerClass(class SbCanvas extends St.DrawingArea {
    _init(paint, params = {}) { super._init(params); this._paint = paint; }
    vfunc_repaint() {
        const cr = this.get_context(), [w, h] = this.get_surface_size(), s = scaleFactor();
        try { cr.scale(s, s); this._paint(cr, w / s, h / s); } catch (e) { console.error(`[shellrail] draw: ${e.message}`); } finally { cr.$dispose(); }
    }
    size(w, h) { this.set_style(`${w != null ? `width: ${w}px;` : ''}${h != null ? `height: ${h}px;` : ''}`); return this; }
});

/** A gradient of any number of colors at any angle, clipped to rounded corners. */
export function paintGradient(cr, w, h, g, radius) {
    // Stacked fills along the angle: St has no cairo gradient patterns from GJS on every version.
    const t = (g.angle - 90) * Math.PI / 180, dx = Math.cos(t), dy = Math.sin(t), len = Math.abs(w * dx) + Math.abs(h * dy);
    rounded(cr, 0, 0, w, h, radius); cr.clip(); cr.setAntialias(1);
    cr.translate(w / 2, h / 2); cr.rotate(t);
    const n = Math.max(1, Math.min(400, Math.ceil(len))), side = w + h;
    for (let i = 0; i < n; i++) {
        const p = (i + 0.5) / n; let k = g.stops.findIndex(s => s >= p); if (k < 0) k = g.stops.length - 1; const j = Math.max(0, k - 1);
        const f = g.stops[k] > g.stops[j] ? Math.min(1, Math.max(0, (p - g.stops[j]) / (g.stops[k] - g.stops[j]))) : 0, a = g.colors[j], b = g.colors[k], m = q => a[q] + (b[q] - a[q]) * f;
        set(cr, {r: m('r'), g: m('g'), b: m('b'), a: m('a')}); cr.rectangle(-len / 2 + i * len / n, -side, len / n + (g.colors.every(c => c.a === 1) ? 0.5 : 0), side * 2); cr.fill();
    }
}

export function paintGraph(cr, w, h, samples, color, {mirror = null, mirrorColor = null, lineWidth = 1.5, fill = false} = {}) {
    const line = (data, y0, dy, c) => {
        if (data.length < 2) return;
        const step = w / 59, x0 = w - (data.length - 1) * step, y = v => y0 + dy * Math.max(0, Math.min(1, v));
        cr.newPath(); data.forEach((v, i) => i ? cr.lineTo(x0 + i * step, y(v)) : cr.moveTo(x0, y(v)));
        if (fill) { cr.strokePreserve(); }
        cr.setLineWidth(lineWidth); cr.setLineJoin(1); cr.setLineCap(1); set(cr, c);
        if (fill) { cr.lineTo(w, y0); cr.lineTo(x0, y0); cr.closePath(); set(cr, c, 0.22); cr.fill(); cr.newPath(); data.forEach((v, i) => i ? cr.lineTo(x0 + i * step, y(v)) : cr.moveTo(x0, y(v))); set(cr, c); }
        cr.stroke();
    };
    const pad = lineWidth / 2 + 0.5;
    if (mirror) { line(mirror, h / 2 - 0.5, -(h / 2 - pad), mirrorColor ?? color); line(samples, h / 2 + 0.5, h / 2 - pad, color); } else line(samples, h - pad, -(h - 2 * pad), color);
}

export function paintProgress(cr, w, h, value, fill, track, {radius = h / 2, segments = 0, gap = 2} = {}) {
    const v = Math.max(0, Math.min(1, value || 0));
    if (segments) {
        const sw = (w - gap * (segments - 1)) / segments, lit = Math.ceil(v * segments);
        for (let i = 0; i < segments; i++) { rounded(cr, i * (sw + gap), 0, sw, h, radius); set(cr, i < lit ? fill : track); cr.fill(); }
        return;
    }
    rounded(cr, 0, 0, w, h, radius); set(cr, track); cr.fill();
    if (v > 0) { rounded(cr, 0, 0, Math.max(Math.min(h, w), w * v), h, radius); set(cr, fill); cr.fill(); }
}

export function paintRing(cr, w, h, value, fill, track, lineWidth = 2, gap = 0) {
    const r = Math.min(w, h) / 2 - lineWidth / 2, g = gap * Math.PI / 180, start = gap ? Math.PI / 2 + g / 2 : -Math.PI / 2, sweep = 2 * Math.PI - g;
    cr.setLineWidth(lineWidth); cr.setLineCap(gap ? 1 : 0);
    cr.arc(w / 2, h / 2, r, start, start + sweep); set(cr, track); cr.stroke();
    if (value > 0) { cr.setLineCap(1); cr.arc(w / 2, h / 2, r, start, start + sweep * Math.min(1, value)); set(cr, fill); cr.stroke(); }
}

const RED = {r: 255, g: 69, b: 58, a: 1}, ORANGE = {r: 255, g: 159, b: 10, a: 1};
export function paintBattery(cr, w, h, value, color, {charging = false, plugged = false, service = false} = {}) {
    const bw = w - 3, r = h * 0.3; cr.setLineWidth(1);
    rounded(cr, 0.5, 0.5, bw - 1, h - 1, r); set(cr, color, 0.45); cr.stroke();
    cr.arc(bw + 0.4, h / 2, h * 0.17, -Math.PI / 2, Math.PI / 2); set(cr, color, 0.5); cr.fill();
    const low = value <= 0.1 && !charging && !plugged, iw = Math.max(2, (bw - 5) * Math.max(0, Math.min(1, value)));
    rounded(cr, 2.5, 2.5, iw, h - 5, Math.max(1, r - 2)); set(cr, low ? RED : color); cr.fill();
    if (charging || plugged) {
        const x = bw / 2, y = h / 2, k = h / 12, bolt = () => { [[1, -5.5], [-3.6, 0.9], [-0.4, 0.9], [-1, 5.5], [3.6, -0.9], [0.4, -0.9]].forEach(([a, b], i) => i ? cr.lineTo(x + a * k, y + b * k) : cr.moveTo(x + a * k, y + b * k)); cr.closePath(); };
        const plug = () => { cr.rectangle(x - 2.6 * k, y - 2 * k, 5.2 * k, 3.4 * k); cr.rectangle(x - 1.8 * k, y - 4 * k, 1.1 * k, 2 * k); cr.rectangle(x + 0.7 * k, y - 4 * k, 1.1 * k, 2 * k); cr.rectangle(x - 0.5 * k, y + 1.4 * k, k, 2.6 * k); };
        const shape = h < 20 || charging ? bolt : plug;
        // A clean cut-out on a mostly full battery, a drawn bolt on an emptier one.
        const cut = value > 0.7; cr.setOperator(0); shape(); cr.setLineWidth(cut ? 0.6 : 2); cr.strokePreserve(); cr.fill(); cr.setOperator(2); if (!cut) { shape(); set(cr, color); cr.fill(); }
    }
    if (service) { cr.arc(w - 3, 3, 2.6, 0, 7); set(cr, ORANGE); cr.fill(); }
}

export function paintHalo(cr, w, h, {cpu = 0, memory = 0, disk = 0}, color) {
    const tone = v => v >= 0.96 ? RED : v >= 0.85 ? ORANGE : color, r = Math.min(w, h) / 2 - 1.5, cx = w / 2, cy = h / 2; cr.setLineWidth(2.2); cr.setLineCap(1);
    const wing = (from, to, v) => { cr.newPath(); if (from < to) cr.arc(cx, cy, r, from, to); else cr.arcNegative(cx, cy, r, from, to); set(cr, color, 0.22); cr.stroke(); if (v > 0.01) { const t = from + (to - from) * Math.min(1, v); cr.newPath(); if (from < to) cr.arc(cx, cy, r, from, t); else cr.arcNegative(cx, cy, r, from, t); set(cr, tone(v)); cr.stroke(); } };
    wing(Math.PI * 0.78, Math.PI * 1.36, disk); wing(Math.PI * 0.22, -Math.PI * 0.36, memory);
    for (let i = 0; i < 4; i++) { const a = Math.PI * (0.65 - i * 0.1); cr.newPath(); cr.arc(cx + r * Math.cos(a), cy + r * Math.sin(a), 1.2, 0, 7); set(cr, cpu * 4 > i ? tone(cpu) : color, cpu * 4 > i ? 1 : 0.25); cr.fill(); }
}

/** A slider in either look: a thin track with a knob, or a filled bar. Values are 0–1; `onChange(value, done)`. */
export const Slider = GObject.registerClass(class SbSlider extends St.DrawingArea {
    _init({value = 0, filled = false, height = null, onChange}) {
        super._init({reactive: true, track_hover: true, can_focus: true, x_expand: true, accessible_role: 13});
        this._v = value; this._filled = filled; this._h = height ?? (filled ? 28 : 18); this._cb = onChange;
        this.colors = {fill: {r: 10, g: 132, b: 255, a: 1}, track: {r: 128, g: 128, b: 128, a: 0.3}, knob: {r: 255, g: 255, b: 255, a: 1}};
        this.set_style(`height: ${this._h}px; min-width: 40px;`);
        this.connect('destroy', () => this._end());
    }
    get dragging() { return !!this._grab; }
    setValue(v) { if (this._grab || Math.abs(v - this._v) < 1e-4) return; this._v = v; this.queue_repaint(); }
    vfunc_repaint() {
        const cr = this.get_context(), s = scaleFactor(), [W, H] = this.get_surface_size(), w = W / s, h = H / s, v = Math.max(0, Math.min(1, this._v)); cr.scale(s, s);
        if (this._filled) paintProgress(cr, w, h, v, this.colors.fill, this.colors.track, {radius: this.radius ?? h / 2});
        else { const r = 7; cr.save(); cr.translate(0, h / 2 - 2); paintProgress(cr, w, 4, v, this.colors.fill, this.colors.track); cr.restore(); cr.arc(r + (w - 2 * r) * v, h / 2, r, 0, 7); set(cr, this.colors.knob); cr.fillPreserve(); cr.setSourceRGBA(0, 0, 0, 0.18); cr.setLineWidth(0.6); cr.stroke(); }
        cr.$dispose();
    }
    _at(event) { const [x] = event.get_coords(), [ax] = this.get_transformed_position(), [aw] = this.get_transformed_size(), in_ = this._filled ? 0 : 7 * scaleFactor(); this._set((x - ax - in_) / Math.max(1, aw - 2 * in_), false); }
    _set(v, done) { this._v = Math.max(0, Math.min(1, v)); this.queue_repaint(); this._cb?.(this._v, done); }
    _end() { this._grab?.dismiss(); this._grab = null; }
    vfunc_button_press_event(event) { if (event.get_button() !== 1) return Clutter.EVENT_PROPAGATE; this._grab = global.stage.grab(this); this._at(event); return Clutter.EVENT_STOP; }
    vfunc_motion_event(event) { if (!this._grab) return Clutter.EVENT_PROPAGATE; this._at(event); return Clutter.EVENT_STOP; }
    vfunc_button_release_event() { if (!this._grab) return Clutter.EVENT_PROPAGATE; this._end(); this._cb?.(this._v, true); return Clutter.EVENT_STOP; }
    vfunc_scroll_event(event) { const d = scrollDelta(event); if (d) this._set(this._v + d * 0.05, true); return Clutter.EVENT_STOP; }
    vfunc_key_press_event(event) { const k = event.get_key_symbol(), d = k === Clutter.KEY_Right || k === Clutter.KEY_Up ? 0.05 : k === Clutter.KEY_Left || k === Clutter.KEY_Down ? -0.05 : 0; if (!d) return Clutter.EVENT_PROPAGATE; this._set(this._v + d, true); return Clutter.EVENT_STOP; }
});
/** +1 up, -1 down; fractions for touchpads. GNOME also sends each turn in a second form, marked as emulated: that copy doesn't count. */
export function scrollDelta(event) {
    if (event.get_flags() & Clutter.EventFlags.FLAG_POINTER_EMULATED) return 0;
    switch (event.get_scroll_direction()) {
    case Clutter.ScrollDirection.UP: return 1; case Clutter.ScrollDirection.DOWN: return -1;
    case Clutter.ScrollDirection.SMOOTH: return -event.get_scroll_delta()[1]; default: return 0;
    }
}

export function makeSwitch(on, colors, onChange) {
    const c = new Canvas((cr, w, h) => { rounded(cr, 0, 0, w, h, h / 2); set(cr, c.on ? colors.accent : colors.track); cr.fill(); cr.arc(c.on ? w - h / 2 : h / 2, h / 2, h / 2 - 2, 0, 7); cr.setSourceRGBA(1, 1, 1, 1); cr.fill(); }, {reactive: true, can_focus: true, y_align: Clutter.ActorAlign.CENTER, accessible_role: 62});
    c.on = on; c.size(34, 20); c.setOn = v => { if (c.on !== v) { c.on = v; c.queue_repaint(); } };
    const flip = () => { c.setOn(!c.on); onChange(c.on); return Clutter.EVENT_STOP; };
    c.connect('button-release-event', flip); c.connect('key-press-event', (_a, e) => [Clutter.KEY_space, Clutter.KEY_Return].includes(e.get_key_symbol()) ? flip() : Clutter.EVENT_PROPAGATE);
    return c;
}
export {rounded, set as setColor};
void GLib;
