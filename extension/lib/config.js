// Configuration loading: includes, themes, packages, templates, overrides, tokens and profiles.
// Pure JavaScript: file access is passed in, so the shell, the settings app and the tests share it.

export const WIDGET_TYPES = ['workspaces', 'aerospace', 'activeApp', 'appMenu', 'appleMenu', 'controlCenter', 'stableBar',
    'menuBarItems', 'quickToggles', 'later', 'clock', 'text', 'script', 'provider', 'system', 'network', 'wifi', 'battery',
    'bluetooth', 'audio', 'microphone', 'nowPlaying', 'calendar', 'disk', 'inputSource', 'privacy', 'dockedApp', 'dock', 'dropShelf',
    'agents', 'meet', 'ask', 'update', 'focus', 'spacer'];
export const PROVIDER_TYPES = ['command', 'stream', 'http', 'system', 'network', 'wifi', 'battery', 'bluetooth', 'audio',
    'inputSource', 'microphone', 'nowPlaying', 'privacy', 'calendar', 'disk', 'merge', 'weather', 'countdown', 'clocks'];
export const NATIVE_TYPES = PROVIDER_TYPES.filter(t => !['command', 'stream', 'http', 'merge', 'weather', 'countdown', 'clocks'].includes(t));
export const POSITIONS = ['left', 'notchLeft', 'center', 'notchRight', 'right'];
export const BLOCK_TYPES = ['row', 'column', 'text', 'field', 'graph', 'list', 'button', 'slider', 'toggle', 'segmented', 'chooser',
    'search', 'input', 'menu', 'divider', 'image', 'symbol', 'progress', 'ring', 'equalizer', 'battery', 'systemHalo',
    'networkRates', 'appIcon', 'spacer'];
const words = s => new Set(s.trim().split(/\s+/));
export const TOP_KEYS = words(`$schema includes environment tokens theme packages packageSources profile profiles bar defaults
    popupDefaults groupDefaults roles workspaceDefaults workspaceSource modeAliases templates widgets widgetOverrides widgetOrder
    providers popups groups screens commandPalette dropZone later themeMembers audio autopilot agents contextualHUD gnome`);
export const BAR_KEYS = words(`height displayScale position offset belowMenuBar margin marginHorizontal marginVertical keepWindowsClear
    keepNotificationsClear menuBarRevealDelay hideMenuBar hidden revealOnHover showOnFullScreen hoverDelay glass flow picture inset
    spacing background motion popupTransition morphPopups sounds popupOffset inlineHoverControls animationDuration notchWidth
    notchSpacing fillNotch style divider appearance followsWallpaper textFollowsBackground`);
export const STYLE_KEYS = words(`foreground background hoverBackground borderColor accent accentText shadowColor hoverForeground
    placement show borderEdges borderWidth cornerRadius flare fontSize iconSize symbolVariant appIcons appIconColors
    paddingHorizontal paddingVertical spacing width minWidth maxWidth shadowRadius shadowOffsetX shadowOffsetY shadowFrom height
    paddingLeading paddingTrailing paddingTop paddingBottom offsetX offsetY opacity fontName fontWeight states`);
export const WIDGET_KEYS = words(`apps dock details hideWhenIdle timeZone weekNumbers role id template position type icon tooltip
    background popupBackground tooltipBackground onClick open menu popup popupName style format expandOnHover displayMode click
    openOnHover rightClickInMenuBar itemDisplay shown hidden columns tiles text command interval display layout hoverLayout overlay
    animation transition workspace events environment timeout actions enabled provider group autoGroup priority overflow rules
    packageDir`);

export const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

export function clone(v) {
    if (Array.isArray(v)) return v.map(clone);
    if (isObject(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)]));
    return v;
}

/** Objects merge recursively; later values, arrays and nulls win. */
export function merge(a, b) {
    if (!isObject(a) || !isObject(b)) return clone(b);
    // A light/dark pair or gradient is one value, not a map to merge into.
    if (isAtomic(a) || isAtomic(b)) return clone(b);
    const out = {...a};
    for (const [k, v] of Object.entries(b)) out[k] = k in out ? merge(out[k], v) : clone(v);
    return out;
}
const isAtomic = o => 'gradient' in o || ('light' in o && 'dark' in o);

function mergeNamed(a, b, key) {
    const out = (a ?? []).map(clone);
    for (const item of b ?? []) {
        const i = out.findIndex(x => x[key] === item[key]);
        if (i < 0) out.push(clone(item)); else out[i] = merge(out[i], item);
    }
    return out;
}

/** Merge whole configuration files: lists that join across files are handled here. */
export function mergeConfig(a, b) {
    const out = merge(a, b);
    if (a.widgets || b.widgets) out.widgets = [...(a.widgets ?? []), ...(b.widgets ?? [])].map(clone);
    if (a.profiles || b.profiles) out.profiles = mergeNamed(a.profiles, b.profiles, 'name');
    if (a.packages || b.packages) out.packages = mergeNamed(a.packages, b.packages, 'id');
    for (const list of ['commands', 'snippets']) {
        const x = a.commandPalette?.[list], y = b.commandPalette?.[list];
        if (x || y) out.commandPalette[list] = [...(x ?? []), ...(y ?? [])].map(clone);
    }
    return out;
}

export class ConfigError extends Error {}

export function normalizePath(path) {
    const out = [];
    for (const part of path.split('/')) {
        if (part === '..') out.pop();
        else if (part !== '.' && part !== '') out.push(part);
    }
    return `/${out.join('/')}`;
}
const dirname = p => p.replace(/\/[^/]*$/, '') || '/';
export function resolvePath(path, base, home) {
    if (path === '~' || path.startsWith('~/')) path = home + path.slice(1);
    return normalizePath(path.startsWith('/') ? path : `${base}/${path}`);
}

function parse(io, path) {
    let text;
    try { text = io.read(path); } catch { throw new ConfigError(`${path}: File can't be read.`); }
    let json;
    try { json = JSON.parse(text); } catch (e) { throw new ConfigError(`${path}: ${e.message}`); }
    if (!isObject(json)) throw new ConfigError(`${path}: The file must hold a JSON object.`);
    return json;
}

function readWithIncludes(io, path, files, stack = []) {
    if (stack.includes(path)) throw new ConfigError(`Include cycle: ${[...stack, path].join(' → ')}`);
    files.add(path);
    const json = parse(io, path);
    checkKeys(json, path);
    // Image paths are relative to the file that names them.
    absolutizeImages(json, dirname(path), io.home);
    let out = {};
    for (const inc of json.includes ?? [])
        out = mergeConfig(out, readWithIncludes(io, resolvePath(inc, dirname(path), io.home), files, [...stack, path]));
    const {includes: _i, $schema: _s, ...rest} = json;
    return mergeConfig(out, rest);
}

function absolutizeImages(o, base, home) {
    if (Array.isArray(o)) { o.forEach(x => absolutizeImages(x, base, home)); return; }
    if (!isObject(o)) return;
    if (o.type === 'image' && typeof o.path === 'string' && !/^(https?|file):/.test(o.path)) o.path = resolvePath(o.path, base, home);
    if (isObject(o.picture))
        for (const [k, v] of Object.entries(o.picture)) if (typeof v === 'string') o.picture[k] = resolvePath(v, base, home);
    Object.values(o).forEach(x => absolutizeImages(x, base, home));
}

function unknown(obj, keys, where) {
    if (!isObject(obj)) return;
    for (const k of Object.keys(obj)) if (!keys.has(k)) throw new ConfigError(`${where}${k}: Unknown property.`);
}
export function checkStyle(style, where) {
    if (!isObject(style)) return;
    unknown(style, STYLE_KEYS, where);
    for (const [name, s] of Object.entries(style.states ?? {})) checkStyle(s, `${where}states.${name}.`);
}
function checkWidget(w, where) {
    unknown(w, WIDGET_KEYS, where);
    checkStyle(w.style, `${where}style.`);
    if (w.type != null && !WIDGET_TYPES.includes(w.type)) throw new ConfigError(`${where}type: Unknown widget type “${w.type}”.`);
    if (w.position != null && !POSITIONS.includes(w.position)) throw new ConfigError(`${where}position: Must be one of ${POSITIONS.join(', ')}.`);
    if (typeof w.interval === 'number' && w.interval <= 0) throw new ConfigError(`${where}interval: Must be greater than zero.`);
    for (const k of ['layout', 'overlay', 'hoverLayout']) checkBlock(w[k], `${where}${k}.`);
    checkBlock(w.popup?.layout, `${where}popup.layout.`);
}
function checkBlock(b, where) {
    if (!isObject(b)) return;
    if (!BLOCK_TYPES.includes(b.type)) throw new ConfigError(`${where}type: Unknown block type “${b.type}”.`);
    checkStyle(b.style, `${where}style.`);
    if (['row', 'column'].includes(b.type) && !Array.isArray(b.children)) throw new ConfigError(`${where}children: Required.`);
    (b.children ?? []).forEach((c, i) => checkBlock(c, `${where}children[${i}].`));
    if (b.row) checkBlock(b.row, `${where}row.`);
}
function checkKeys(json, path) {
    const at = `${path.split('/').pop()}: `;
    unknown(json, TOP_KEYS, at);
    unknown(json.bar, BAR_KEYS, `${at}bar.`);
    for (const k of ['defaults', 'popupDefaults', 'groupDefaults']) checkStyle(json[k], `${at}${k}.`);
    for (const [r, s] of Object.entries(json.roles ?? {})) checkStyle(s, `${at}roles.${r}.`);
    if (json.widgets != null && !Array.isArray(json.widgets)) throw new ConfigError(`${at}widgets: Must be an array.`);
    (json.widgets ?? []).forEach((w, i) => checkWidget(w, `${at}widgets.${w.id ?? i}: `));
    for (const [id, w] of Object.entries(json.templates ?? {})) checkWidget(w, `${at}templates.${id}: `);
    for (const [id, w] of Object.entries(json.widgetOverrides ?? {})) {
        if ('id' in w) throw new ConfigError(`${at}widgetOverrides.${id}: Overrides can't contain an id.`);
        checkWidget(w, `${at}widgetOverrides.${id}: `);
    }
    for (const [id, p] of Object.entries(json.popups ?? {})) checkBlock(p.layout, `${at}popups.${id}.layout.`);
    for (const [id, p] of Object.entries(json.providers ?? {}))
        if (p.type != null && !PROVIDER_TYPES.includes(p.type)) throw new ConfigError(`${at}providers.${id}.type: Unknown provider type “${p.type}”.`);
    (json.profiles ?? []).forEach((p, i) => {
        if (!p.name) throw new ConfigError(`${at}profiles[${i}].name: Required.`);
        if (p.configuration) checkKeys(p.configuration, `${path}`);
    });
}

const TOKEN = '@token.';
/** Replace "@token.name" strings with their values. */
export function resolveTokens(config) {
    const tokens = config.tokens ?? {};
    const cache = new Map();
    const lookup = (name, stack) => {
        if (stack.includes(name)) throw new ConfigError(`Token cycle: ${[...stack, name].join(' → ')}`);
        if (!(name in tokens)) throw new ConfigError(`Unknown token “${name}”.`);
        if (!cache.has(name)) cache.set(name, walk(tokens[name], [...stack, name]));
        return cache.get(name);
    };
    const walk = (v, stack) => {
        if (typeof v === 'string') return v.startsWith(TOKEN) ? lookup(v.slice(TOKEN.length), stack) : v;
        if (Array.isArray(v)) return v.map(x => walk(x, stack));
        if (!isObject(v)) return v;
        const out = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, stack)]));
        // Either side of a pair may name a pair: take its value for the same appearance.
        if ('light' in out && 'dark' in out)
            for (const side of ['light', 'dark']) if (isObject(out[side]) && side in out[side]) out[side] = out[side][side];
        return out;
    };
    const {tokens: _t, ...rest} = config;
    return {...walk(rest, []), tokens: walk(tokens, [])};
}

function minutes(text, sun) {
    const m = /^(sunrise|sunset)(?:([+-])(\d+):(\d\d))?$/.exec(text);
    if (m) return sun[m[1]] + (m[2] ? (m[2] === '-' ? -1 : 1) * (Number(m[3]) * 60 + Number(m[4])) : 0);
    const t = /^(\d{1,2}):(\d\d)$/.exec(text);
    if (!t) throw new ConfigError(`“${text}” isn't a time.`);
    return Number(t[1]) * 60 + Number(t[2]);
}

/** `context`: {appearance, onBattery, displayCount, externalDisplay, displays, wifi, camera, microphone, app, theme, now} */
export function profileMatches(when, context) {
    for (const [k, v] of Object.entries(when ?? {})) {
        if (v == null || k === 'apps') continue;
        if (k === 'time') {
            const sun = context.sun ?? {sunrise: 6 * 60, sunset: 18 * 60};
            const now = context.now ?? 0, from = minutes(v.from, sun), to = minutes(v.to, sun);
            if (!(from <= to ? now >= from && now < to : now >= from || now < to)) return false;
        } else if (k === 'app') {
            if (context.app !== v && !(when.apps ?? []).includes(context.app)) return false;
        } else if (k === 'display') {
            if (!(context.displays ?? []).includes(v)) return false;
        } else if (context[k] !== v) return false;
    }
    if (when?.apps && !when.app && !when.apps.includes(context.app)) return false;
    return true;
}

function expandTemplate(widget, templates, stack = []) {
    const name = widget.template;
    if (!name) return widget;
    if (stack.includes(name)) throw new ConfigError(`Template cycle: ${[...stack, name].join(' → ')}`);
    if (!templates[name]) throw new ConfigError(`widgets.${widget.id}: Unknown template “${name}”.`);
    const {template: _t, ...own} = widget;
    return merge(expandTemplate(templates[name], templates, [...stack, name]), own);
}

/** "@setting.name" alone, or {@setting.name} inside a longer text; in web addresses the value is escaped. */
const substituteSettings = (v, settings, key = '') => {
    if (typeof v === 'string' && v.startsWith('@setting.')) return settings[v.slice(9)] ?? '';
    if (typeof v === 'string') return v.includes('{@setting.') ? v.replace(/\{@setting\.(\w+)\}/g, (_m, k) => ['url', 'open'].includes(key) ? encodeURIComponent(settings[k] ?? '') : settings[k] ?? '') : v;
    if (Array.isArray(v)) return v.map(x => substituteSettings(x, settings, key));
    return isObject(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, substituteSettings(x, settings, k)])) : v;
};

function loadPackage(io, sel, root, files) {
    const dir = io.findPackage?.(sel.id, sel.version, root);
    if (!dir) throw new ConfigError(`Package “${sel.id}” isn't installed.`);
    const manifest = parse(io, `${dir}/package.json`);
    files.add(`${dir}/package.json`);
    const settings = Object.fromEntries(Object.entries(manifest.settings ?? {}).map(([k, s]) => [k, s.default ?? '']));
    Object.assign(settings, sel.settings ?? {});
    const config = substituteSettings(readWithIncludes(io, `${dir}/${manifest.entry ?? 'config.json'}`, files), settings);
    for (const w of [...(config.widgets ?? []), ...Object.values(config.templates ?? {}), ...Object.values(config.providers ?? {})]) w.packageDir = dir;
    return {manifest, config};
}

/**
 * io: {home, read(path) → string, findTheme(id, root) → directory or null, findPackage(id, version, root) → directory or null}
 * `tweak(main)` may change the main file's contents first. Returns {config, files, profiles, theme}. Throws ConfigError with a message naming the property.
 */
export function loadConfig(io, path, context = {}, screen = null, tweak = null) {
    const files = new Set();
    const root = dirname(path);
    const main = readWithIncludes(io, path, files); tweak?.(main);
    const screenConfig = screen ? main.screens?.[screen] : null;
    const selected = screenConfig?.theme ?? main.theme;
    const themeId = selected && selected.enabled !== false ? selected.id : 'built-in';

    const readTheme = id => {
        const dir = io.findTheme(id, root);
        if (!dir) throw new ConfigError(`theme.id: Theme “${id}” isn't installed.`);
        return readWithIncludes(io, `${dir}/config.json`, files);
    };
    let config = readTheme('built-in');
    if (themeId !== 'built-in') config = mergeConfig(config, readTheme(themeId));
    for (const sel of main.packages ?? []) if (sel.enabled !== false) config = mergeConfig(config, loadPackage(io, sel, root, files).config);
    config = mergeConfig(config, main);
    if (screenConfig) {
        const {layout: _l, theme: _t, ...look} = screenConfig;
        config = mergeConfig(config, look);
    }

    const active = [];
    const ctx = {...context, theme: themeId};
    if (config.bar?.appearance === 'light' || config.bar?.appearance === 'dark') ctx.appearance = config.bar.appearance;
    for (const p of config.profiles ?? []) {
        const pinned = config.profile != null;
        const themeOnly = p.when && Object.keys(p.when).length === 1 && 'theme' in p.when;
        if (p.enabled === false) continue;
        if (pinned && p.name !== config.profile && !(themeOnly && profileMatches(p.when, ctx))) continue;
        if (!pinned && !profileMatches(p.when, ctx)) continue;
        active.push(p.name);
        if (p.configuration) config = mergeConfig(config, p.configuration);
    }

    const templates = config.templates ?? {};
    let widgets = (config.widgets ?? []).map(w => expandTemplate(w, templates));
    const ids = new Set();
    for (const w of widgets) {
        if (!w.id) throw new ConfigError('widgets: Every widget needs an id.');
        if (ids.has(w.id)) throw new ConfigError(`widgets.${w.id}: Duplicate id.`);
        ids.add(w.id);
    }
    for (const id of Object.keys(config.widgetOverrides ?? {}))
        if (!ids.has(id)) throw new ConfigError(`widgetOverrides.${id}: No widget has this id.`);
    widgets = widgets.map(w => merge(w, config.widgetOverrides?.[w.id] ?? {}));
    for (const w of widgets) {
        if (!w.type) throw new ConfigError(`widgets.${w.id}: type: Required.`);
        if (w.type === 'aerospace') w.type = 'workspaces';
        w.position ??= 'left';
        if (w.background !== undefined) w.style = {...w.style, background: w.background};
        if (w.type === 'provider' && !config.providers?.[w.provider] && !NATIVE_TYPES.includes(w.provider))
            throw new ConfigError(`widgets.${w.id}: provider: Unknown provider “${w.provider}”.`);
        if (w.popupName && !config.popups?.[w.popupName]) throw new ConfigError(`widgets.${w.id}: popupName: Unknown popup “${w.popupName}”.`);
    }
    const order = config.widgetOrder;
    if (Array.isArray(order)) {
        const rank = id => { const i = order.indexOf(id); return i < 0 ? Infinity : i; };
        widgets = widgets.map((w, i) => [w, i]).sort((a, b) => (rank(a[0].id) - rank(b[0].id)) || a[1] - b[1]).map(x => x[0]);
    }
    if (screenConfig?.layout) {
        const placed = [];
        for (const pos of POSITIONS)
            for (const id of screenConfig.layout[pos] ?? []) {
                const w = widgets.find(x => x.id === id);
                if (w) placed.push({...w, position: pos});
            }
        widgets = placed;
    }
    config.widgets = widgets.filter(w => w.enabled !== false);
    // These themes use the system's accent, so follow GNOME's unless the user picked one.
    if (context.accent && !main.tokens?.accent && config.gnome?.systemAccent !== false && ['built-in', 'clear', 'glass', 'menu-bar', 'minimal'].includes(themeId)) config.tokens = {...config.tokens, accent: context.accent};
    return {config: resolveTokens(config), files: [...files], profiles: active, theme: themeId};
}

/** The group a widget belongs to: its own, else the first theme group whose members match. */
export function groupFor(widget, groups, allWidgetIds = []) {
    if (widget.group) return groups?.[widget.group] ? widget.group : null;
    if (widget.autoGroup === false || widget.type === 'spacer') return null;
    let others = null;
    for (const [name, g] of Object.entries(groups ?? {})) {
        for (const m of g?.members ?? []) {
            if (m.id && m.id === widget.id) return name;
            if (m.type && m.type === widget.type) return name;
            if (m.others) others ??= name;
        }
    }
    return others;
}

/** GNOME's accent colors by name. Ubuntu's orange is its own. */
export const ACCENTS = ubuntu => ({blue: '#3584e4', teal: '#2190a4', green: '#3a944a', yellow: '#c88800', orange: ubuntu ? '#e95420' : '#ed5b00', red: '#e62d42', pink: '#d56199', purple: '#9141ac', slate: '#6f8396'});
/** Ubuntu's accent before GNOME had one: it was in the theme's name, such as Yaru-blue-dark. */
export const yaruAccent = theme => { const m = /^Yaru(?:-([a-z]+))?/.exec(theme ?? ''); return m ? {bark: '#787859', sage: '#657b69', olive: '#4b8501', viridian: '#03875b', prussiangreen: '#308280', blue: '#0073e5', purple: '#7764d8', magenta: '#b34cb3', red: '#da3450'}[m[1]] ?? '#e95420' : null; };
