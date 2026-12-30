// New versions of Shellrail: reading the list of releases, and deciding what to show.
import {parseColor, luminance} from './style.js';
import {newer} from './store.js';

export const UPDATES_URL = 'https://shellrail.space/version.json', DAY = 864e5, WEEK = 7 * DAY;
export const TELLS = [
    {id: 'dot', name: 'Dot on the logo menu'},
    {id: 'button', name: 'Button in the bar'},
    {id: 'notification', name: 'A notification, once'},
];
export const updateOptions = config => { const u = config?.gnome?.updates ?? {}; return {check: u.check !== false, tell: TELLS.some(t => t.id === u.tell) ? u.tell : 'dot', url: typeof u.url === 'string' ? u.url : UPDATES_URL}; };
const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
export const safeUrl = u => typeof u === 'string' && /^(https:\/\/[a-z0-9.-]+|http:\/\/127\.0\.0\.1(:\d+)?)\/[^\s"'\\]*$/i.test(u);

/** The list of releases, newest first. Anything that isn't as expected is left out. */
export function readReleases(text) {
    const j = JSON.parse(text), list = Array.isArray(j?.releases) ? j.releases : null; if (!list) throw new Error('The list of versions can’t be read.');
    return list.filter(r => r && VERSION.test(r.version) && Array.isArray(r.gnome) && r.gnome.every(g => /^\d{1,3}$/.test(g)) && /^[0-9a-f]{64}$/.test(r.sha256) && Number.isInteger(r.size) && r.size > 0 && r.size < 5e7 && safeUrl(r.url))
        .map(r => ({version: r.version, gnome: r.gnome, sha256: r.sha256, size: r.size, url: r.url, notes: (Array.isArray(r.notes) ? r.notes : []).filter(n => typeof n === 'string' && n.trim()).slice(0, 6).map(n => n.trim().slice(0, 160))}))
        .sort((a, b) => newer(a.version, b.version) ? -1 : newer(b.version, a.version) ? 1 : 0);
}
/** The newest release for this GNOME, and a newer one that needs another GNOME. */
export function pick(releases, gnome) { const release = releases.find(r => r.gnome.includes(gnome)) ?? null, top = releases[0]; return {release, blocked: top && top !== release ? {version: top.version, gnome: top.gnome} : null}; }
/** The clock can be set back, so a check in the future doesn't count. */
export const due = (state, now) => !(state.checked <= now && now - state.checked < DAY);
/** The release to install over `installed`, or null. */
export const available = (state, installed) => state.release && newer(state.release.version, installed) ? state.release : null;
/** Whether "Later" still hides a release. */
export const hidden = (state, release, now) => state.later?.version === release.version && now < state.later.until && state.later.until - now <= WEEK;

/** The Update button, before the last thing on the right. It hides itself when there's nothing to install. */
export function withUpdateWidget(config) {
    const o = updateOptions(config); if (!o.check || o.tell !== 'button' || config.widgets.some(w => w.type === 'update')) return config;
    const accent = config.tokens?.accent ?? config.defaults?.accent ?? '#0a84ff', c = parseColor(accent, 'dark'), list = [...config.widgets], shown = list.filter(w => w.position === 'right' && w.enabled !== false), last = shown.at(-1), first = last?.group ? shown.find(w => w.group === last.group) : last;
    list.splice(first ? list.indexOf(first) : list.length, 0, {id: 'update', type: 'update', position: 'right', overflow: 'never', style: {background: accent, foreground: c && luminance(c) > 0.6 ? '#1c1c1f' : '#ffffff', fontWeight: 'bold', cornerRadius: config.groupDefaults?.cornerRadius ?? 10, paddingHorizontal: 11, states: {hover: {background: accent, opacity: 0.88}}}}); config.widgets = list; return config;
}
