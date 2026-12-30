// The store: what an item may contain, what it's able to do, and how it's added to a configuration.
// Pure JavaScript, shared by the shell, the store app, the tests and the catalog builder.
import {NATIVE_TYPES, isObject} from './config.js';

/** The online catalog's folder. gnome.store.url replaces it; empty means only the items that come with the bar. */
export const STORE_URL = 'https://raw.githubusercontent.com/nishadcptn/capsule-bar-store/main/';
export const KINDS = {widget: 'Widget', icons: 'Icon pack', theme: 'Theme'};
const words = s => new Set(s.trim().split(/\s+/));
const ID = /^[a-z0-9][a-z0-9-]{1,47}$/, VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/, SVG_NAME = /^[A-Za-z0-9][\w.+-]*-symbolic\.svg$/;
export const validId = id => typeof id === 'string' && ID.test(id);

// Anything not listed here is refused, so a new feature of the bar can't quietly become a way around the checks.
const WIDGET = words('type text icon tooltip style format timeZone layout popup open onClick actions menu command interval timeout provider rules hideWhenIdle background');
const PROVIDER = words('type command interval timeout url output place units until zones');
const BLOCK = words('type children text field name source style role alignment hideWhenEmpty wrap height lineWidth row title open onClick path fit maxHeight orientation segments gap fitWidth fill');
const POPUP = words('style layout alignment offset height');
const TYPES = new Set(['text', 'clock', 'script', 'provider']), FEEDS = new Set(['command', 'stream', 'http', 'weather', 'countdown', 'clocks']);
const BLOCKS = words('row column text field graph list divider image symbol progress ring spacer');
const SETTABLE = words('text tooltip icon format timeZone url place units until zones path prefix suffix currency open');
export const WEATHER_SITES = ['api.open-meteo.com', 'geocoding-api.open-meteo.com'];

/**
 * What a widget can do: {commands, sites, problems}. `problems` means it can't be installed.
 * Only text the reader can see in full counts as a command, so a command can't come from a setting or a token.
 */
export function audit(manifest, config) {
    const commands = new Set(), sites = new Set(), problems = [], {id} = manifest, bad = t => { if (!problems.includes(t)) problems.push(t); };
    const keys = (o, allowed, where) => { for (const k of Object.keys(o)) if (!allowed.has(k)) bad(`${where}.${k} isn’t allowed in a store item`); };
    const command = (v, where) => { if (v == null) return; if (typeof v !== 'string' || !v.trim()) bad(`${where} must be text`); else if (/@(setting|token)\b/.test(v)) bad(`${where} hides part of its command`); else if (v.length > 600 || /\s{6}|[^\S \n\t]|[\u0000-\u0008\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/.test(v)) bad(`${where} is too long or has hidden characters`); else commands.add(v); };
    const web = (v, where, counts) => { const m = /^https?:\/\/([a-z0-9.-]+)(?::\d+)?(?:[/?#]|$)/i.exec(typeof v === 'string' ? v : ''); if (!m) bad(`${where} must be a web address`); else if (counts) sites.add(m[1].toLowerCase()); };
    // Settings may fill in text and addresses, but never what kind of thing this is.
    const strings = (v, where, key) => {
        if (typeof v === 'string') { if (v.includes('@setting') && !SETTABLE.has(key)) bad(`${where} can’t come from a setting`); if (v.startsWith('@token.') && !where.includes('.style')) bad(`${where} can’t come from a token`); return; }
        if (Array.isArray(v)) v.forEach((x, i) => strings(x, `${where}[${i}]`, key)); else if (isObject(v)) for (const [k, x] of Object.entries(v)) strings(x, `${where}.${k}`, k);
    };
    const plain = (v, where) => { if (typeof v === 'string') { if (!/^[#\w@.,\s-]*$/.test(v)) bad(`${where} has characters a style can’t use`); } else if (Array.isArray(v)) v.forEach(x => plain(x, where)); else if (isObject(v)) Object.entries(v).forEach(([k, x]) => plain(x, `${where}.${k}`)); };
    const symbol = (v, where) => { if (v != null && !(typeof v === 'string' && /^(@setting\.\w+|[A-Za-z0-9][\w.-]*)?$/.test(v))) bad(`${where} must be an icon name`); };
    const block = (b, where) => {
        if (!isObject(b)) { bad(`${where} must be a block`); return; } keys(b, BLOCK, where); if (!BLOCKS.has(b.type)) bad(`${where} uses a “${b.type}” block`); plain(b.style, `${where}.style`);
        command(b.onClick, `${where}.onClick`); if (b.open != null) web(b.open, `${where}.open`, false); if (b.path != null) web(b.path, `${where}.path`, true); if (b.type === 'symbol') symbol(b.name, `${where}.name`);
        if (b.children != null && !Array.isArray(b.children)) bad(`${where}.children must be a list`); else (b.children ?? []).forEach((c, i) => block(c, `${where}.children[${i}]`)); if (b.row) block(b.row, `${where}.row`);
    };
    if (!isObject(config)) return {commands: [], sites: [], problems: ['The widget file isn’t valid']};
    keys(config, new Set(['templates', 'providers', '$schema']), 'config'); strings(config.templates, 'templates', ''); strings(config.providers, 'providers', '');
    const names = Object.keys(config.templates ?? {}); if (names.length !== 1 || names[0] !== id) bad('It must hold one widget with the item’s own name');
    for (const [name, p] of Object.entries(config.providers ?? {})) {
        const at = `providers.${name}`; if (name !== id && !name.startsWith(`${id}-`)) bad(`${at} must start with the item’s own name`); if (!isObject(p)) { bad(`${at} isn’t valid`); continue; }
        keys(p, PROVIDER, at); if (!FEEDS.has(p.type)) bad(`${at} uses “${p.type}”`); if (['command', 'stream'].includes(p.type)) command(p.command ?? '', `${at}.command`); else if (p.command != null) bad(`${at}.command isn’t used`);
        if (p.type === 'http') web(p.url, `${at}.url`, true); if (p.type === 'weather') WEATHER_SITES.forEach(s => sites.add(s));
    }
    for (const [name, w] of Object.entries(config.templates ?? {})) {
        const at = `templates.${name}`; if (!isObject(w)) { bad(`${at} isn’t valid`); continue; }
        keys(w, WIDGET, at); if (!TYPES.has(w.type)) bad(`${at} uses a “${w.type}” widget`); plain(w.style, `${at}.style`); plain(w.background, `${at}.background`); symbol(w.icon, `${at}.icon`);
        if (w.type === 'script') command(w.command ?? '', `${at}.command`); else if (w.command != null) bad(`${at}.command isn’t used`);
        if (w.type === 'provider' && !(config.providers && Object.hasOwn(config.providers, w.provider)) && !NATIVE_TYPES.includes(w.provider)) bad(`${at} uses an unknown source`);
        command(w.onClick, `${at}.onClick`); if (w.open != null) web(w.open, `${at}.open`, false); for (const [k, v] of Object.entries(w.actions ?? {})) command(v, `${at}.actions.${k}`);
        for (const [i, m] of (Array.isArray(w.menu) ? w.menu : []).entries()) { keys(m ?? {}, new Set(['title', 'detail', 'onClick']), `${at}.menu[${i}]`); command(m?.onClick, `${at}.menu[${i}].onClick`); }
        if (w.layout) block(w.layout, `${at}.layout`); if (w.popup) { keys(w.popup, POPUP, `${at}.popup`); plain(w.popup.style, `${at}.popup.style`); if (w.popup.layout) block(w.popup.layout, `${at}.popup.layout`); }
    }
    return {commands: [...commands], sites: [...sites].sort(), problems};
}

/** Icons are drawn inside the desktop itself, so only plain shapes are allowed. */
export function svgProblem(text) {
    if (text.length > 48000) return 'is too big';
    const body = text.replace(/^\s*<\?xml [^<>]*\?>/, ''), tag = /<(\/?)(svg|g|path|rect|circle|ellipse|line|polyline|polygon)((?:\s+[a-zA-Z-]+\s*=\s*"[^"<>&]*")*)\s*(\/?)>/g, ok = words('xmlns width height viewBox d fill fill-rule clip-rule x y rx ry r cx cy x1 y1 x2 y2 points opacity transform');
    if (!/^\s*<svg\b/.test(body)) return 'isn’t an SVG picture'; if (body.replace(tag, '').trim()) return 'holds more than plain shapes';
    for (const m of body.matchAll(tag)) for (const a of m[3].matchAll(/([a-zA-Z-]+)\s*=\s*"([^"]*)"/g)) if (!ok.has(a[1]) || /url\(|javascript|data:/i.test(a[2]) || (a[1] === 'xmlns' && a[2] !== 'http://www.w3.org/2000/svg')) return `uses “${a[1]}”`;
    return null;
}

const text = (v, max) => typeof v === 'string' && v.trim() !== '' && v.length <= max && !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(v);
export function manifestProblem(m) {
    if (!isObject(m)) return 'package.json isn’t valid'; if (!validId(m.id)) return 'The id may only use a–z, 0–9 and -'; if (!VERSION.test(m.version ?? '')) return 'The version must look like 1.0.0'; if (!['widget', 'icons'].includes(m.kind)) return 'The kind must be “widget” or “icons”';
    if (!text(m.name, 40)) return 'It needs a short name'; for (const k of ['description', 'author']) if (m[k] != null && m[k] !== '' && !text(m[k], 160)) return `The ${k} is too long or has odd characters`;
    if (m.needs != null && !(Array.isArray(m.needs) && m.needs.every(n => /^[\w.+-]{1,40}$/.test(n)))) return 'The programs it needs aren’t valid';
    if (m.sample != null && !(isObject(m.sample) && /^([A-Za-z0-9][\w.-]*)?$/.test(m.sample.icon ?? '') && String(m.sample.text ?? '').length <= 30)) return 'The sample isn’t valid';
    for (const [k, s] of Object.entries(m.settings ?? {})) if (!/^\w{1,30}$/.test(k) || !isObject(s) || !text(s.title, 60) || !['text', 'date', 'choice'].includes(s.type) || typeof (s.default ?? '') !== 'string' || (s.type === 'choice' && !(Array.isArray(s.options) && s.options.length && s.options.every(o => typeof o?.value === 'string' && text(o.title, 60))))) return `The setting “${k}” isn’t valid`;
    return null;
}

/** Read and check an item's folder. io: {list(dir) → regular file names or null, read(path)}. */
export function readItem(io, dir) {
    const fail = problem => ({manifest: null, config: null, files: [], commands: [], sites: [], problems: [problem]});
    const files = io.list(dir); if (!files) return fail('It holds folders or links, which store items can’t'); if (!files.includes('package.json')) return fail('It has no package.json'); if (files.length > 400) return fail('It has too many files');
    let manifest; try { manifest = JSON.parse(io.read(`${dir}/package.json`)); } catch { return fail('package.json can’t be read'); } const wrong = manifestProblem(manifest); if (wrong) return fail(wrong);
    if (manifest.kind === 'icons') {
        const icons = files.filter(f => f !== 'package.json' && f !== 'LICENSE'), odd = icons.find(f => !SVG_NAME.test(f)); if (odd) return {...fail(`${odd} isn’t an icon`), manifest}; if (!icons.length) return {...fail('It has no icons'), manifest};
        for (const f of icons) { const p = svgProblem(io.read(`${dir}/${f}`)); if (p) return {...fail(`${f} ${p}`), manifest}; } return {manifest, config: null, files, icons, commands: [], sites: [], problems: []};
    }
    // Widgets are only these two files, so everything they run can be read before installing.
    const extra = files.find(f => !['package.json', 'config.json', 'LICENSE'].includes(f)); if (extra) return {...fail(`${extra} isn’t allowed in a store widget`), manifest};
    let config; try { config = JSON.parse(io.read(`${dir}/config.json`)); } catch { return {...fail('config.json can’t be read'), manifest}; } return {manifest, config, files, ...audit(manifest, config)};
}
export const access = i => i.commands?.length ? 'commands' : i.sites?.length ? 'internet' : 'nothing';
export const ACCESS = {nothing: 'Runs no commands', internet: 'Uses the internet', commands: 'Runs commands'};
/** Ask again when an update can do something the installed version couldn't. */
export const gains = (old, now) => ({commands: now.commands.filter(c => !old.commands.includes(c)), sites: now.sites.filter(s => !old.sites.includes(s))});

export const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return (x[i] || 0) > (y[i] || 0); return false; };
/** A catalog from the internet: drop entries that aren't well formed. */
export function readCatalog(json) {
    if (!isObject(json) || json.format !== 1 || !Array.isArray(json.items)) throw new Error('The store’s list can’t be read.');
    return json.items.filter(i => !manifestProblem(i) && isObject(i.files) && Object.hasOwn(i.files, 'package.json') && Object.keys(i.files).length <= 400 && Object.entries(i.files).every(([n, h]) => /^[A-Za-z0-9][\w.+-]*$/.test(n) && /^[0-9a-f]{64}$/.test(h)) && ACCESS[i.access]);
}
export function mergeCatalogs(...lists) { const out = new Map(); for (const i of lists.flat()) { const o = out.get(i.id); if (!o || newer(i.version, o.version)) out.set(i.id, i); } return [...out.values()]; }
export function find(items, query, kind = null) { const q = query.trim().toLowerCase().split(/\s+/).filter(Boolean); return items.filter(i => (!kind || i.kind === kind) && q.every(w => `${i.name} ${i.description ?? ''} ${KINDS[i.kind]} ${i.author ?? ''}`.toLowerCase().includes(w))); }

// Configuration edits. A widget goes in as a template plus one entry the user can move, restyle or switch off.
const used = (j, id) => (j.widgets ?? []).some(w => w.template === id);
export function installed(j, id) { return (j.packages ?? []).some(p => p.id === id && p.enabled !== false) && used(j, id); }
export const settingsOf = (j, id) => (j.packages ?? []).find(p => p.id === id)?.settings ?? {};
export function putPackage(j, id, version, settings) { const old = settingsOf(j, id); j.packages = (j.packages ?? []).filter(p => p.id !== id); const s = settings ?? old; j.packages.push({id, version, ...(Object.keys(s).length ? {settings: s} : {})}); }
export function addWidget(j, id, version, settings) {
    putPackage(j, id, version, settings); if (used(j, id)) return j; j.widgets ??= []; let name = id, n = 2; while (j.widgets.some(w => w.id === name)) name = `${id}-${n++}`;
    const at = j.widgets.findIndex(w => w.position === 'right'); j.widgets.splice(at < 0 ? j.widgets.length : at, 0, {id: name, template: id, position: 'right'}); if (Array.isArray(j.widgetOrder)) { const k = j.widgetOrder.indexOf(j.widgets[at + 1]?.id); j.widgetOrder.splice(at < 0 || k < 0 ? j.widgetOrder.length : k, 0, name); } return j;
}
export function removeWidget(j, id) {
    const gone = (j.widgets ?? []).filter(w => w.template === id).map(w => w.id); j.widgets = (j.widgets ?? []).filter(w => w.template !== id); j.packages = (j.packages ?? []).filter(p => p.id !== id); if (!j.packages.length) delete j.packages;
    if (j.widgetOrder) j.widgetOrder = j.widgetOrder.filter(x => !gone.includes(x)); for (const g of gone) if (j.widgetOverrides) delete j.widgetOverrides[g]; return j;
}
export function useIcons(j, id) { j.gnome ??= {}; if (id) j.gnome.icons = id; else delete j.gnome.icons; if (!Object.keys(j.gnome).length) delete j.gnome; return j; }
export const iconsOf = c => validId(c?.gnome?.icons) ? c.gnome.icons : null;
/** Text widgets from the store or made by hand get a capsule of their own in the Capsules look. */
export function withExtras(config) { if (config.groupDefaults?.background != null && !Object.values(config.groups ?? {}).some(g => g?.members?.some(m => m.others))) config.groups = {...config.groups, extras: {members: [{type: 'text'}, {type: 'script'}, {type: 'provider'}], ...config.groups?.extras}}; return config; }

// "Create your own": the form is kept in the package, so the widget can be edited later.
export const SHOWS = [{id: 'text', name: 'Text'}, {id: 'date', name: 'Days until a date'}, {id: 'web', name: 'A value from a web address'}, {id: 'command', name: 'The result of a command'}];
export const CLICKS = [{id: 'none', name: 'Nothing'}, {id: 'web', name: 'Open a web page'}, {id: 'command', name: 'Run a command'}];
export const slug = name => `my-${name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'widget'}`;
const address = v => /^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `https://${v}`;
export function makeItem(form, id = slug(form.name ?? ''), version = '1.0.0') {
    const f = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, typeof v === 'string' && !['before', 'after'].includes(k) ? v.trim() : v])), need = (v, t) => { if (!v) throw new Error(t); return v; }; need(f.name, 'Give the widget a name.');
    const w = {type: 'provider', provider: id, ...(f.icon ? {icon: f.icon} : {}), tooltip: f.name}, config = {templates: {[id]: w}, providers: {}}; for (const v of [f.text, f.name, f.url, f.link]) if (v?.includes('@setting') || v?.startsWith('@token.')) throw new Error('Text can’t contain @setting or start with @token.');
    if (f.show === 'date') config.providers[id] = {type: 'countdown', until: need(f.date, 'Choose a date.')};
    else if (f.show === 'web') config.providers[id] = {type: 'http', url: address(need(f.url, 'Enter a web address.')), interval: Math.max(1, f.minutes || 5) * 60, output: {text: {path: f.path ?? '', ...(f.before ? {prefix: f.before} : {}), ...(f.after ? {suffix: f.after} : {})}}};
    else { delete w.provider; delete config.providers; if (f.show === 'command') { w.type = 'script'; w.command = need(f.command, 'Enter a command.'); w.interval = Math.max(1, f.minutes || 5) * 60; } else { w.type = 'text'; w.text = need(f.text, 'Enter the text to show.'); } }
    if (f.click === 'web') w.open = address(need(f.link, 'Enter the page to open.')); else if (f.click === 'command') w.onClick = need(f.run, 'Enter the command to run on click.');
    const manifest = {id, name: f.name.slice(0, 40), kind: 'widget', version, description: SHOWS.find(s => s.id === f.show)?.name ?? 'Text', sample: {icon: f.icon || '', text: f.sample || f.name.slice(0, 16)}, made: f}, wrong = manifestProblem(manifest) ?? audit(manifest, config).problems[0]; if (wrong) throw new Error(wrong); return {manifest, config};
}
/** The values in a JSON answer, as [path, value], for picking one without knowing JSON. */
export function leaves(json, max = 60) { const out = [], walk = (v, path, depth) => { if (out.length >= max || depth > 6) return; if (v !== null && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (!k.includes('.')) walk(x, path ? `${path}.${k}` : k, depth + 1); } else if (v !== null && v !== '') out.push([path, String(v)]); }; walk(json, '', 0); return out; }
