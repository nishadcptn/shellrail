// Keyboard shortcuts for the bar: what there is, the keys chosen for them, and how those are written.
export const SHORTCUTS = [
    {id: 'search', name: 'Search', keys: 'super+shift+s'},
    {id: 'music', name: 'Music player', keys: 'super+shift+m'},
    {id: 'ask', name: 'Ask Google, Claude or Codex', keys: 'super+shift+a'},
    {id: 'clips', name: 'Clipboard history', keys: 'super+shift+v'},
    {id: 'focus', name: 'Start or stop focusing', keys: 'super+shift+f'},
    {id: 'agents', name: 'What Claude and Codex ask', keys: 'super+shift+c'},
    {id: 'mic', name: 'Mute or unmute your meeting', keys: 'super+shift+u'},
    {id: 'arrange', name: 'Arrange widgets', keys: 'super+shift+e'},
    {id: 'settings', name: 'Bar settings', keys: 'super+shift+b'},
    {id: 'keys', name: 'Show these shortcuts', keys: 'super+shift+k'},
];
const MODS = {cmd: 'super', command: 'super', super: 'super', win: 'super', opt: 'alt', option: 'alt', alt: 'alt', ctrl: 'ctrl', control: 'ctrl', shift: 'shift'}, ORDER = ['super', 'ctrl', 'alt', 'shift'];
const GTK = {super: '<Super>', ctrl: '<Control>', alt: '<Alt>', shift: '<Shift>'}, NAMES = {super: 'Super', ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', space: 'Space', return: 'Enter', escape: 'Esc', page_up: 'Page Up', page_down: 'Page Down', comma: ',', period: '.', slash: '/'};
/** {mods, key} of "super+shift+m", or null when it can't be a shortcut. A plain letter can't: it would stop working everywhere. */
export function parseKeys(text) {
    if (typeof text !== 'string') return null; const parts = text.toLowerCase().split('+').map(x => x.trim()).filter(Boolean), mods = ORDER.filter(m => parts.some(p => MODS[p] === m)), keys = parts.filter(p => !Object.hasOwn(MODS, p));
    if (keys.length !== 1 || !/^\w+$/.test(keys[0])) return null; return mods.some(m => m !== 'shift') || /^f\d{1,2}$/.test(keys[0]) ? {mods, key: keys[0]} : null;
}
/** As GNOME writes it: <Super><Shift>m. */
export const accelerator = text => { const k = parseKeys(text); return k ? k.mods.map(m => GTK[m]).join('') + k.key : ''; };
/** As people read it: ["Super", "Shift", "M"]. */
export const keyNames = text => { const k = parseKeys(text); return k ? [...k.mods, k.key].map(x => NAMES[x] ?? (x.length === 1 || /^f\d+$/.test(x) ? x.toUpperCase() : x[0].toUpperCase() + x.slice(1).replace(/_/g, ' '))) : []; };
/** GNOME's own way of writing one, made comparable. */
export const sameKeys = (a, b) => { const norm = t => { const m = [...String(t).matchAll(/<([^>]+)>/g)].map(x => ({primary: 'ctrl', control: 'ctrl', mod4: 'super', mod1: 'alt'})[x[1].toLowerCase()] ?? x[1].toLowerCase()).sort(); return `${[...new Set(m)].join('+')}+${String(t).replace(/<[^>]+>/g, '').toLowerCase()}`; }; return norm(a) === norm(b); };
/** What's chosen. An empty text turns one shortcut off. */
export function shortcutOptions(config) { const s = config.gnome?.shortcuts ?? {}, own = s.keys ?? {}; return {on: s.on !== false, list: SHORTCUTS.map(x => ({...x, own: typeof own[x.id] === 'string', chosen: typeof own[x.id] === 'string' ? parseKeys(own[x.id]) ? own[x.id] : '' : x.keys}))}; }
