// Ready-made looks. Each sets the theme, bar and groups, and leaves the widgets alone.
const members = (...types) => ({members: types.map(type => ({type}))});
const STATUS = members('wifi', 'bluetooth', 'audio', 'microphone', 'battery', 'quickToggles');
export const LOOKS = [
    {id: 'clear', name: 'Clear', about: 'No background, just your widgets', set: {theme: {id: 'clear'}, groups: {status: STATUS}}},
    {id: 'glass', name: 'Glass', about: 'One floating, tinted strip', set: {theme: {id: 'glass'}, groups: {status: STATUS}}},
    {id: 'capsules', name: 'Capsules', about: 'Related items in rounded pills', set: {theme: {id: 'clear'}, bar: {height: 42, inset: 8, spacing: 6},
        groups: {left: members('appleMenu', 'workspaces', 'appMenu', 'activeApp'), center: members('calendar', 'nowPlaying', 'later', 'dock'), system: members('menuBarItems', 'system', 'network', 'disk'), status: STATUS, time: members('clock')},
        groupDefaults: {background: {light: '#ffffffcc', dark: '#26262acc'}, borderColor: {light: '#0000001a', dark: '#ffffff1f'}, borderWidth: 1, cornerRadius: 17, paddingHorizontal: 2, paddingVertical: 2, spacing: 2}}},
];
/** Capsules saved before 0.11 had more room at the sides than above and below, so highlights didn't follow their curve. */
export function evenPills(config) { const g = config.groupDefaults; if (g?.background && g.paddingHorizontal === 4 && g.paddingVertical === 1) config.groupDefaults = {...g, paddingHorizontal: 2, paddingVertical: 2, spacing: g.spacing || 2, cornerRadius: (g.cornerRadius ?? 15) === 15 ? 17 : g.cornerRadius}; return config; }
/** Where the bar sits and how it behaves isn't part of a look. */
const KEEP = ['position', 'offset', 'revealOnHover', 'showOnFullScreen', 'motion', 'appearance', 'hoverDelay', 'keepWindowsClear', 'popupOffset'];
export function applyLook(config, look) {
    const bar = Object.fromEntries(Object.entries(config.bar ?? {}).filter(([k]) => KEEP.includes(k)));
    for (const k of ['theme', 'bar', 'groups', 'groupDefaults', 'defaults', 'popupDefaults']) delete config[k];
    Object.assign(config, structuredCloneish(look.set)); config.bar = {...config.bar, ...bar}; return config;
}
const structuredCloneish = v => JSON.parse(JSON.stringify(v));
export const currentLook = c => LOOKS.find(l => l.set.theme.id === c.theme?.id && !!l.set.groupDefaults?.background === !!c.groupDefaults?.background)?.id ?? null;
