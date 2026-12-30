// What each dock choice means, shared by the shell and the settings window.
export const DOCKS = [
    {id: 'ubuntu', name: 'Ubuntu’s own', about: 'Your dock as it was'},
    {id: 'side', name: 'Side capsule', about: 'A floating pill on the left'},
    {id: 'bottom', name: 'Bottom dock', about: 'A floating pill at the bottom'},
    {id: 'bar', name: 'In the bar', about: 'Apps in the bar, no dock'},
];
const ICON = {side: 36, bottom: 44, bar: 20};
export const dockOptions = (config, accent = null) => {
    const d = config.gnome?.dock ?? {}, style = DOCKS.some(x => x.id === d.style) ? d.style : 'ubuntu';
    return {style, iconSize: d.iconSize ?? ICON[style] ?? 48, hide: d.hide ?? 'never', matchBar: d.matchBar !== false, accentDots: d.accentDots !== false, appsButton: d.appsButton !== false, drives: d.drives === true, trash: d.trash !== false, accent};
};
/** Ubuntu Dock's settings for a choice, as [GVariant type, value]. */
export function dockSettings(o) {
    if (o.style === 'ubuntu') return null; const inBar = o.style === 'bar', hides = o.hide !== 'never' || inBar;
    return {'extend-height': ['b', false], 'dock-fixed': ['b', !hides], autohide: ['b', hides], intellihide: ['b', o.hide === 'windows' && !inBar], ...(inBar ? {} : {
        'dock-position': ['s', o.style === 'bottom' ? 'BOTTOM' : 'LEFT'], 'dash-max-icon-size': ['i', o.iconSize], 'show-show-apps-button': ['b', o.appsButton], 'show-mounts': ['b', o.drives], 'show-trash': ['b', o.trash],
        ...(o.accentDots && o.accent ? {'custom-theme-customize-running-dots': ['b', true], 'custom-theme-running-dots-color': ['s', o.accent]} : {})})};
}
/** The dock as a widget: it takes the center, so music and events move left. */
export function withDockWidget(config) {
    if (config.gnome?.dock?.style !== 'bar' || config.widgets.some(w => w.type === 'dock')) return config;
    const group = Object.entries(config.groups ?? {}).find(([, g]) => g?.members?.some(m => m.type === 'nowPlaying' || m.type === 'calendar' || m.id === 'music'))?.[0];
    config.widgets = [...config.widgets.map(w => w.position === 'center' ? {...w, position: 'left'} : w), {id: 'dock', type: 'dock', position: 'center', style: {paddingHorizontal: 4, paddingVertical: 1}, ...(group ? {group} : {})}]; return config;
}
