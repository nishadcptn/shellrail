// Style resolution: layers, states, colors and the CSS subset GNOME Shell's toolkit understands.
import {isObject, merge} from './config.js';

export function parseColor(v, appearance = 'dark') {
    if (v == null) return null;
    if (isObject(v)) return 'gradient' in v ? parseColor(v.gradient.colors[0], appearance) : parseColor(v[appearance] ?? v.dark ?? v.light, appearance);
    const m = /^#([0-9a-f]{3,8})$/i.exec(v);
    if (!m) return null;
    let h = m[1];
    if (h.length <= 4) h = [...h].map(c => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    const n = i => parseInt(h.slice(i, i + 2), 16);
    return {r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1};
}
export const css = c => c ? `rgba(${c.r},${c.g},${c.b},${Math.round(c.a * 1000) / 1000})` : 'transparent';
export const luminance = c => (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255;

/** {colors: [{r,g,b,a}], stops: [0..1], angle} for a gradient, else null. */
export function parseGradient(v, appearance) {
    if (!isObject(v) || !v.gradient) return null;
    const {colors, locations, angle = 90} = v.gradient;
    const parsed = colors.map(c => parseColor(c, appearance)).filter(Boolean);
    if (parsed.length < 2) return null;
    const stops = locations?.length === parsed.length ? locations : parsed.map((_, i) => i / (parsed.length - 1));
    return {colors: parsed, stops, angle};
}

/** hoverBackground and hoverForeground are shorthand for states.hover; an explicit state wins. */
function expandShorthand(s) {
    if (s.hoverBackground == null && s.hoverForeground == null) return s;
    const hover = {...(s.states?.hover ?? {})};
    if (s.hoverBackground != null && hover.background === undefined) hover.background = s.hoverBackground;
    if (s.hoverForeground != null && hover.foreground === undefined) hover.foreground = s.hoverForeground;
    return {...s, states: {...s.states, hover}};
}

const STATE_ORDER = s => s === 'open' ? 5 : s === 'hover' ? 4 : s.startsWith('mode.') ? 3 : s === 'mode' ? 2
    : ['focused', 'visible', 'empty'].includes(s) ? 1 : 0;

/** Merge layers low to high, then apply active states in their fixed order. */
export function resolveStyle(layers, active = []) {
    let base = {};
    for (const l of layers) if (isObject(l)) base = merge(base, l);
    base = expandShorthand(base);
    return applyStates(base, [...active].sort((a, b) => STATE_ORDER(a) - STATE_ORDER(b)));
}
function applyStates(style, order) {
    const {states, ...out} = style;
    let result = out, all = states ?? {};
    for (const name of order) {
        const s = all[name];
        if (!isObject(s)) continue;
        const {states: nested, ...own} = expandShorthand(s);
        result = {...result, ...own};
        if (nested) all = merge(all, nested);
    }
    return result;
}

export function padding(style, fallback = {}) {
    const h = style.paddingHorizontal ?? fallback.h ?? 0, v = style.paddingVertical ?? fallback.v ?? 0;
    return {
        top: style.paddingTop ?? v, bottom: style.paddingBottom ?? v,
        left: style.paddingLeading ?? h, right: style.paddingTrailing ?? h,
    };
}

const WEIGHTS = {ultralight: 200, thin: 100, light: 300, regular: 400, medium: 500, semibold: 600, bold: 700};
const n = v => Math.round(v * 100) / 100;

// Mac fonts the bundled themes name, and what to use for them here.
const FONTS = {
    'SF Mono': 'monospace', 'Menlo': 'monospace', 'Monaco': 'monospace', 'Courier New': 'Liberation Mono, monospace',
    'Futura': 'Jost, Ubuntu Sans, sans-serif', 'Helvetica Neue': 'Liberation Sans, sans-serif', 'Avenir Next': 'Lato, sans-serif',
    'Avenir': 'Lato, sans-serif', 'New York': 'Noto Serif, serif', 'Georgia': 'Noto Serif, DejaVu Serif, serif',
    'Lucida Grande': 'DejaVu Sans, sans-serif', 'Didot': 'Noto Serif Display, Noto Serif, serif', 'Geneva': 'DejaVu Sans, sans-serif',
};
export const fontFamily = name => !name || name === 'system' ? null : FONTS[name] ? `"${name}", ${FONTS[name]}` : `"${name}", sans-serif`;

export function textCss(style, appearance) {
    const out = [];
    const fg = parseColor(style.foreground, appearance);
    if (fg) out.push(`color: ${css(fg)}`);
    out.push(`font-size: ${n(style.fontSize ?? 13)}px`, `font-weight: ${WEIGHTS[style.fontWeight] ?? 400}`);
    const family = fontFamily(style.fontName);
    if (family) out.push(`font-family: ${family}`);
    return out.join('; ');
}

function shadow(style, appearance) {
    const c = parseColor(style.shadowColor, appearance);
    if (!c || c.a === 0) return null;
    return `${n(style.shadowOffsetX ?? 0)}px ${n(style.shadowOffsetY ?? 1)}px ${n((style.shadowRadius ?? 2) * 1)}px ${css(c)}`;
}
/** The shadow text casts itself, for widgets whose background doesn't. */
export function contentShadow(style, appearance) {
    if (style.shadowFrom === 'shape' || style.background != null) return null;
    return shadow(style, appearance);
}

/** CSS for the box of a widget, group, popup or block. `shape`: always cast a box shadow. */
export function boxCss(style, appearance, {pad = null, shape = false, borders = true} = {}) {
    const out = [];
    const g = parseGradient(style.background, appearance);
    if (g) {
        const horizontal = Math.abs(Math.sin(g.angle * Math.PI / 180)) >= Math.SQRT1_2;
        const flip = horizontal ? Math.sin(g.angle * Math.PI / 180) < 0 : Math.cos(g.angle * Math.PI / 180) > 0;
        const [a, b] = flip ? [g.colors.at(-1), g.colors[0]] : [g.colors[0], g.colors.at(-1)];
        out.push(`background-gradient-direction: ${horizontal ? 'horizontal' : 'vertical'}`, `background-gradient-start: ${css(a)}`, `background-gradient-end: ${css(b)}`);
    } else {
        out.push(`background-color: ${css(parseColor(style.background, appearance))}`);
    }
    out.push(`border-radius: ${n(style.cornerRadius ?? 8)}px`);
    const bc = borders ? parseColor(style.borderColor, appearance) : null;
    const bw = bc ? Math.max(1, Math.round(style.borderWidth ?? 1)) : 0;
    out.push(bc && bw ? `border: ${bw}px solid ${css(bc)}` : 'border: none');
    const p = pad ?? padding(style);
    out.push(`padding: ${n(Math.max(0, p.top - bw))}px ${n(Math.max(0, p.right - bw))}px ${n(Math.max(0, p.bottom - bw))}px ${n(Math.max(0, p.left - bw))}px`);
    const sh = (shape || style.background != null) ? shadow(style, appearance) : null;
    out.push(`box-shadow: ${sh ?? 'none'}`);
    if (style.width != null) out.push(`width: ${n(Math.max(0, style.width - p.left - p.right))}px`);
    if (style.minWidth != null) out.push(`min-width: ${n(style.minWidth)}px`);
    if (style.maxWidth != null) out.push(`max-width: ${n(style.maxWidth)}px`);
    if (style.height != null) out.push(`height: ${n(Math.max(0, style.height - p.top - p.bottom))}px`);
    return out.join('; ');
}

/** What blocks inside a container inherit from it. */
export function inherited(style) {
    const out = {};
    for (const k of ['foreground', 'accent', 'accentText', 'fontName', 'fontSize', 'fontWeight', 'iconSize', 'spacing', 'symbolVariant',
        'appIcons', 'shadowColor', 'shadowRadius', 'shadowOffsetX', 'shadowOffsetY', 'shadowFrom'])
        if (style[k] !== undefined) out[k] = style[k];
    return out;
}

/** The data state a widget's rules give its output. */
export function ruleState(rules, output) {
    for (const r of rules ?? []) if (conditionMatches(r.when, output)) return r.state;
    return null;
}
export function conditionMatches(when, output, row = null) {
    if (!when) return false;
    if (when.value !== undefined) {
        const v = Number(output.values?.[when.value]);
        if (output.values?.[when.value] == null || Number.isNaN(v)) return false;
        return (when.below == null || v <= when.below) && (when.above == null || v >= when.above);
    }
    const f = row?.[when.field] ?? output.fields?.[when.field];
    return f != null && String(f) === when.equals;
}
export function blockVisible(block, output, row = null) {
    const list = c => Array.isArray(c) ? c : [c];
    const field = f => row?.[f] ?? output.fields?.[f];
    if (block.hideWhenEmpty) { const v = field(block.hideWhenEmpty); if (v == null || v === '') return false; }
    if (block.showWhen && !list(block.showWhen).some(c => conditionMatches(c, output, row))) return false;
    if (block.hideWhen && list(block.hideWhen).some(c => conditionMatches(c, output, row))) return false;
    return true;
}
