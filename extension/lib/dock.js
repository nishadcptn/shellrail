// What each dock choice means, shared by the shell and the settings window.
export const DOCKS = [
    {id: 'ubuntu', name: 'Ubuntu’s own', about: 'Your dock as it was'},
    {id: 'side', name: 'Side capsule', about: 'A floating pill on the left'},
    {id: 'bottom', name: 'Bottom dock', about: 'A floating pill at the bottom'},
    {id: 'bar', name: 'In the bar', about: 'Apps in the bar, no dock'},
];
export const MARKS = ['dots', 'number', 'one'], PROFILES = ['menu', 'icons', 'off'];
const ICON = {side: 36, bottom: 44, bar: 20};
export const dockOptions = (config, accent = null) => {
    const d = config.gnome?.dock ?? {}, style = DOCKS.some(x => x.id === d.style) ? d.style : 'ubuntu';
    return {style, iconSize: d.iconSize ?? ICON[style] ?? 48, hide: d.hide ?? 'never', matchBar: d.matchBar !== false, accentDots: d.accentDots !== false, appsButton: d.appsButton !== false, drives: d.drives === true, trash: d.trash !== false, accent,
        marks: MARKS.includes(d.windowMarks) ? d.windowMarks : 'dots', click: d.windowClick === 'next' ? 'next' : 'show', profiles: PROFILES.includes(d.chromeProfiles) && (style === 'bar' || d.chromeProfiles !== 'icons') ? d.chromeProfiles : 'menu', profilePictures: d.profilePictures !== false};
};
/** Ubuntu Dock's settings for a choice, as [GVariant type, value]. */
export function dockSettings(o) {
    if (o.style === 'ubuntu') return null; const inBar = o.style === 'bar', hides = o.hide !== 'never' || inBar;
    return {'extend-height': ['b', false], 'dock-fixed': ['b', !hides], autohide: ['b', hides], intellihide: ['b', o.hide === 'windows' && !inBar], ...(inBar ? {} : {
        'dock-position': ['s', o.style === 'bottom' ? 'BOTTOM' : 'LEFT'], 'dash-max-icon-size': ['i', o.iconSize], 'show-show-apps-button': ['b', o.appsButton], 'show-mounts': ['b', o.drives], 'show-trash': ['b', o.trash],
        'running-indicator-style': ['s', o.marks === 'dots' ? 'DOTS' : 'DOT'], 'click-action': ['s', o.click === 'next' ? 'cycle-windows' : 'previews'],
        ...(o.accentDots && o.accent ? {'custom-theme-customize-running-dots': ['b', true], 'custom-theme-running-dots-color': ['s', o.accent]} : {})})};
}
/** The dock as a widget: it takes the center, so music and events move left. */
export function withDockWidget(config) {
    if (config.gnome?.dock?.style !== 'bar' || config.widgets.some(w => w.type === 'dock')) return config;
    const group = Object.entries(config.groups ?? {}).find(([, g]) => g?.members?.some(m => m.type === 'nowPlaying' || m.type === 'calendar' || m.id === 'music'))?.[0];
    config.widgets = [...config.widgets.map(w => w.position === 'center' ? {...w, position: 'left'} : w), {id: 'dock', type: 'dock', position: 'center', style: {paddingHorizontal: 4, paddingVertical: 1}, ...(group ? {group} : {})}]; return config;
}

const COLORS = ['#2468b4', '#8a3fa0', '#1f7a4d', '#b3541e', '#a8325a', '#4d5a68'];
/** Chrome's own list of profiles, from its "Local State" file. */
export function parseProfiles(text) {
    const p = JSON.parse(text).profile ?? {}, all = p.info_cache ?? {}, order = p.profiles_order ?? [], at = d => { const i = order.indexOf(d); return i < 0 ? order.length : i; };
    return Object.keys(all).filter(d => /^[\w][\w .-]*$/.test(d)).sort((a, b) => at(a) - at(b)).map((dir, i) => ({dir, name: String(all[dir].name || dir), color: COLORS[i % COLORS.length]}));
}
/** Give new windows the profiles that were asked for, oldest request first. A request that ran out of time is dropped. */
export function matchWindows(ids, seen, pending, now) { const left = pending.filter(p => p.until > now), found = []; for (const id of ids) if (!seen.has(id) && left.length) found.push([id, left.shift().dir]); return {found, pending: left}; }
