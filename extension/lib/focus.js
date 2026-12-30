// Focus mode: what stays on the bar, and the time that's left.
import {parseColor, luminance} from './style.js';

export const LENGTHS = [25, 50, 0];
/** Getting around, the time and music stay. */
const STAY = new Set(['appleMenu', 'workspaces', 'dock', 'dockedApp', 'clock', 'nowPlaying', 'meet', 'focus', 'spacer']);
export const readFocus = d => { const n = (v, or) => Number.isFinite(v) ? v : or, l = d?.last ?? {}, last = {minutes: LENGTHS.includes(l.minutes) ? l.minutes : 25, silence: l.silence !== false, minimal: l.minimal !== false}; return {last, now: d?.now && Number.isFinite(d.now.start) ? {start: d.now.start, end: n(d.now.end, null), paused: n(d.now.paused, null), minutes: n(d.now.minutes, 0), silence: d.now.silence === true, minimal: d.now.minimal === true, banners: d.now.banners !== false} : null}; };
/** Milliseconds left, or since the start when there's no end. */
export const span = (f, now) => f.paused ?? Math.max(0, f.end === null ? now - f.start : f.end - now);
export const over = (f, now) => f.end !== null && f.paused === null && now >= f.end;
export function pauseFocus(f, now) { if (f.paused === null) return {...f, paused: span(f, now)}; return f.end === null ? {...f, paused: null, start: now - f.paused} : {...f, paused: null, end: now + f.paused}; }

/** While focusing: the timer goes before the clock, and other widgets step aside. The settings file isn't touched. */
export function withFocus(config, f) {
    if (!f) return config; if (f.minimal) config.widgets = config.widgets.filter(w => STAY.has(w.type));
    const accent = config.tokens?.accent ?? config.defaults?.accent ?? '#0a84ff', c = parseColor(accent, 'dark'), style = {background: accent, foreground: c && luminance(c) > 0.6 ? '#1c1c1f' : '#ffffff', fontWeight: 'bold', cornerRadius: config.groupDefaults?.cornerRadius ?? 10, paddingHorizontal: 11, states: {hover: {background: accent, opacity: 0.88}}};
    if (config.widgets.some(w => w.type === 'focus')) { config.widgets = config.widgets.map(w => w.type === 'focus' ? {...w, style: {...w.style, ...style}} : w); return config; }
    const list = [...config.widgets], at = list.findIndex(w => w.type === 'clock' && w.position === 'right'); list.splice(at < 0 ? list.length : at, 0, {id: 'focus-now', type: 'focus', position: 'right', overflow: 'never', autoGroup: false, style}); config.widgets = list; return config;
}
