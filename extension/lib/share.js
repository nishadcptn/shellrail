// A setup as one file to keep or give away. The same rules clean it when it's saved and again when it's opened,
// so a file from someone else can't bring commands, addresses or files with it.
import {BAR_KEYS, POSITIONS, STYLE_KEYS, WIDGET_TYPES, clone, isObject} from './config.js';
import {DOCKS} from './dock.js';
import {ASKS} from './ask.js';
import {MUSICS} from './music.js';
import {LOOKS} from './looks.js';

/** Widgets that hold somebody's own text, commands, addresses or apps. */
const PRIVATE = new Set(['script', 'provider', 'text', 'dockedApp', 'agents', 'meet', 'dock', 'ask', 'update', 'focus', 'aerospace']);
const WIDGET = ['details', 'hideWhenIdle', 'weekNumbers', 'expandOnHover', 'display', 'priority', 'overflow', 'autoGroup'], ID = /^[\w-]{1,40}$/, FORMAT = /^[\w\s.,:'’·|-]{1,40}$/;
const DISPLAYS = ['all', 'main', 'builtIn', 'external', 'monitor', 'vertical'];
/** Colors, sizes and plain words. No slashes, braces or semicolons, so no paths, addresses or CSS. */
const word = v => typeof v === 'string' && v.length <= 80 && /^[@#\w][\w .,()%-]*$/.test(v) && !/url\s*\(/i.test(v);
function plain(v, depth = 0) {
    if (typeof v === 'number' ? Number.isFinite(v) : typeof v === 'boolean' || v === null || word(v)) return v; if (depth > 6) return undefined;
    if (Array.isArray(v)) return v.length <= 40 ? v.map(x => plain(x, depth + 1)).filter(x => x !== undefined) : undefined; if (!isObject(v)) return undefined;
    const out = {}; for (const [k, x] of Object.entries(v)) { if (!ID.test(k) || k === '__proto__') continue; const c = plain(x, depth + 1); if (c !== undefined) out[k] = c; } return out;
}
const only = (o, keys) => isObject(o) ? Object.fromEntries(Object.entries(o).filter(([k]) => keys.has(k))) : undefined;
const style = s => { const o = only(s, STYLE_KEYS); if (!o) return undefined; const {states, ...rest} = o, out = plain(rest); if (isObject(states)) out.states = Object.fromEntries(Object.entries(states).filter(([k]) => ID.test(k) && k !== '__proto__').map(([k, v]) => [k, style(v) ?? {}])); return out; };
const pick = (list, id) => list.some(x => x.id === id) ? id : undefined, some = o => { for (const k of Object.keys(o)) if (o[k] === undefined || (isObject(o[k]) && !Object.keys(o[k]).length)) delete o[k]; return Object.keys(o).length ? o : undefined; };

function cleanLook(j) {
    const bar = only(j.bar, new Set([...BAR_KEYS].filter(k => !['picture', 'style', 'hidden'].includes(k)))), groups = {}; for (const [name, g] of Object.entries(isObject(j.groups) ? j.groups : {})) if (ID.test(name) && name !== '__proto__' && isObject(g)) groups[name] = some({style: style(g.style), members: (Array.isArray(g.members) ? g.members : []).filter(isObject).map(m => WIDGET_TYPES.includes(m.type) ? {type: m.type} : ID.test(m.id ?? '') ? {id: m.id} : m.others === true ? {others: true} : null).filter(Boolean)}) ?? {members: []};
    const g = j.gnome ?? {}, theme = ID.test(j.theme?.id ?? '') ? {id: j.theme.id} : undefined;
    return some({theme, bar: some({...plain(bar ?? {}), style: style(j.bar?.style)}), groups, groupDefaults: style(j.groupDefaults), defaults: style(j.defaults), popupDefaults: style(j.popupDefaults), tokens: plain(j.tokens ?? {}),
        gnome: some({dock: some({style: pick(DOCKS, g.dock?.style)}), ask: some({style: pick(ASKS, g.ask?.style)}), music: some({style: pick(MUSICS, g.music?.style)}), banners: ['left', 'center', 'right'].includes(g.banners) ? g.banners : undefined})}) ?? {};
}
function cleanWidget(w) {
    if (!isObject(w) || !ID.test(w.id ?? '') || w.template || PRIVATE.has(w.type) || !WIDGET_TYPES.includes(w.type) || ['layout', 'popup', 'popupName', 'onClick', 'open', 'command', 'provider'].some(k => w[k] != null)) return null;
    const out = {id: w.id, type: w.type, position: POSITIONS.includes(w.position) ? w.position : 'left'}; for (const k of WIDGET) if (typeof w[k] === 'boolean' || Number.isFinite(w[k]) || (k === 'display' && DISPLAYS.includes(w[k])) || (k === 'overflow' && w[k] === 'never')) out[k] = w[k];
    if (w.enabled === false) out.enabled = false; if (typeof w.format === 'string' && FORMAT.test(w.format)) out.format = w.format; if (ID.test(w.group ?? '')) out.group = w.group; const s = some(style(w.style) ?? {}); if (s) out.style = s; return out;
}
const KIND = 'shellrail-setup';
/** What goes in the file, and which widgets were left out. */
export function saveSetup(json, {look = true, widgets = true} = {}) {
    const all = json.widgets ?? [], kept = all.map(cleanWidget); return {file: {kind: KIND, version: 1, ...(look ? {look: cleanLook(json)} : {}), ...(widgets ? {widgets: kept.filter(Boolean)} : {})}, left: widgets ? all.filter((_w, i) => !kept[i]).map(w => w.id) : []};
}
/** Read a file from anywhere. Throws a message to show. */
export function readSetup(text) {
    let j; try { j = JSON.parse(text); } catch { throw new Error('This isn’t a Shellrail setup file.'); } if (j?.kind !== KIND) throw new Error('This isn’t a Shellrail setup file.'); if (j.version !== 1) throw new Error('This file needs a newer version of Shellrail.');
    const look = isObject(j.look) ? cleanLook(j.look) : null, ids = new Set(), widgets = Array.isArray(j.widgets) ? j.widgets.slice(0, 60).map(cleanWidget).filter(w => w && !ids.has(w.id) && ids.add(w.id)) : null; if (!look && !widgets?.length) throw new Error('There’s nothing in this file to use.'); return {look, widgets};
}
const LOOK = ['theme', 'bar', 'groups', 'groupDefaults', 'defaults', 'popupDefaults', 'tokens'];
/** Use a setup. Widgets of your own that can't be in a file stay, next to the same neighbors as far as possible. */
export function useSetup(json, {look, widgets}) {
    if (look) { const hidden = json.bar?.hidden; for (const k of LOOK) { delete json[k]; if (look[k] !== undefined) json[k] = clone(look[k]); } if (hidden) json.bar = {...json.bar, hidden}; for (const k of ['dock', 'ask', 'music']) { const id = look.gnome?.[k]?.style; if (id) { json.gnome ??= {}; json.gnome[k] = {...json.gnome[k], style: id}; } } if (look.gnome?.banners) json.gnome = {...json.gnome, banners: look.gnome.banners}; }
    if (widgets) {
        const old = json.widgets ?? [], out = widgets.map(w => { const mine = old.find(x => x.id === w.id && x.type === w.type); if (!mine) return clone(w); const {style: _s, group: _g, enabled: _e, ...rest} = mine; return {...rest, ...clone(w)}; });
        old.forEach((w, i) => { if (cleanWidget(w)) return; const same = out.findIndex(x => x.id === w.id); if (same >= 0) out.splice(same, 1); const prev = old.slice(0, i).reverse().find(x => (x.position ?? 'left') === (w.position ?? 'left') && out.some(y => y.id === x.id)); out.splice(prev ? out.findIndex(y => y.id === prev.id) + 1 : out.length, 0, w); }); json.widgets = out;
        if (json.widgetOverrides) for (const id of Object.keys(json.widgetOverrides)) if (!out.some(w => w.id === id)) delete json.widgetOverrides[id]; delete json.widgetOrder;
    }
    return json;
}
const sorted = v => Array.isArray(v) ? v.map(sorted) : isObject(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v;
/** What opening a setup changes, as short lines. None: it's the setup you have. */
export function describeSetup(json, setup, name = w => w.id) {
    const out = [], next = useSetup(clone(json), setup), on = j => (j.widgets ?? []).filter(w => w.enabled !== false), ids = l => new Set(l.map(w => w.id)), was = on(json), now = on(next), list = l => l.map(name).join(', '), same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
    if (setup.look) {
        if (LOOK.some(k => !same(json[k] ?? {}, next[k] ?? {}))) { const l = LOOKS.find(x => x.set.theme.id === setup.look.theme?.id && !!x.set.groupDefaults?.background === !!setup.look.groupDefaults?.background); out.push(`Look: ${l?.name ?? setup.look.theme?.id ?? 'its own'}, with its colors and sizes`); }
        for (const [k, all, title] of [['dock', DOCKS, 'Dock'], ['ask', ASKS, 'Search and ask'], ['music', MUSICS, 'Music']]) { const id = setup.look.gnome?.[k]?.style; if (id && id !== json.gnome?.[k]?.style) out.push(`${title}: ${all.find(x => x.id === id).name}`); }
        const side = setup.look.gnome?.banners; if (side && side !== (json.gnome?.banners ?? 'right')) out.push(`Notifications: ${side}`);
    }
    if (setup.widgets) {
        const add = now.filter(w => !ids(was).has(w.id)), gone = was.filter(w => !ids(now).has(w.id)), place = (l, o) => l.filter(w => ids(o).has(w.id)).map(w => [w.id, w.position ?? 'left']); const pair = add.filter(w => { const i = gone.findIndex(x => name(x) === name(w)); if (i >= 0) gone.splice(i, 1); return i >= 0; }); pair.forEach(w => add.splice(add.indexOf(w), 1));
        if (add.length) out.push(`Adds: ${list(add)}`); if (gone.length) out.push(`Removes: ${list(gone)}`);
        if (!same(place(was, now), place(now, was))) out.push('Your widgets in a new order'); else if (pair.length || (!add.length && !gone.length && !same(json.widgets, next.widgets))) out.push('Different options for some widgets');
    }
    return out;
}
