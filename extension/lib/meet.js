// Google Meet in the bar: its options, its place, and what the Chrome add-on says.
import {isObject} from './config.js';
import {visible} from './agents.js';
import {luminance} from './style.js';

export const MEETS = [{id: 'both', name: 'Microphone and camera'}, {id: 'all', name: 'Everything'}, {id: 'one', name: 'One small button'}];
export const meetOptions = config => { const m = config.gnome?.meet ?? {}; return {on: m.on === true, style: MEETS.some(s => s.id === m.style) ? m.style : 'both'}; };
/** The calls in one Chrome profile. Anything odd is left out. */
export function readMeetings(m) {
    if (!Array.isArray(m?.meetings)) return []; const flag = v => typeof v === 'boolean' ? v : null, text = (v, n) => typeof v === 'string' ? visible(v).slice(0, n) : '';
    return m.meetings.slice(0, 20).filter(x => isObject(x) && Number.isInteger(x.id)).map(x => ({id: x.id, title: text(x.title, 120) || 'Google Meet', page: typeof x.page === 'string' ? x.page.slice(0, 200) : '', since: Number.isFinite(x.since) ? x.since : 0, mic: flag(x.mic), cam: flag(x.cam), hand: flag(x.hand)}));
}
export const lasted = (since, now) => { const m = Math.max(0, Math.floor((now - since) / 6e4)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
/** Before the clock, and only there during a call. */
export function withMeet(config) {
    const o = meetOptions(config); if (!o.on || config.widgets.some(w => w.type === 'meet')) return config; const g = config.groupDefaults ?? {}, pill = g.background ? {background: g.background, borderColor: g.borderColor, cornerRadius: g.cornerRadius} : {};
    const list = [...config.widgets], at = list.findIndex(w => w.type === 'clock' && w.position === 'right'); list.splice(at < 0 ? list.length : at, 0, {id: 'meeting', type: 'meet', position: 'right', overflow: 'never', autoGroup: false, style: {...pill, paddingLeading: 5, paddingTrailing: 12}}); config.widgets = list; return config;
}
/** Black or white, whichever can be read on it. */
export const onColor = c => c && luminance(c) > 0.6 ? '#1c1c1f' : '#ffffff';
