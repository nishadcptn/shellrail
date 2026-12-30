// Music: the choices, playlist links and the list of recent songs.
export const MUSICS = [
    {id: 'controls', name: 'Controls in the bar', about: 'Song, previous, pause and next'},
    {id: 'disc', name: 'Small disc', about: 'Round cover with a progress ring'},
    {id: 'wide', name: 'Wide player', about: 'Song and artist, lists side by side'},
    {id: 'simple', name: 'Simple', about: 'Just the song, as before'},
];
export const musicOptions = config => { const m = config.gnome?.music ?? {}; return {style: MUSICS.some(x => x.id === m.style) ? m.style : 'controls', keep: m.keep === true, recent: m.recent !== false}; };
/** Mark the music widget with the chosen design. One with a layout or popup of its own keeps it. */
export function withMusic(config) { const {style} = musicOptions(config); if (style !== 'simple') config.widgets = config.widgets.map(w => w.type === 'nowPlaying' && !w.layout && !w.popup && !w.popupName && !w.onClick ? {...w, music: style} : w); return config; }

const KINDS = {playlist: 'Playlist', album: 'Album', artist: 'Artist', track: 'Song', show: 'Podcast', episode: 'Episode'};
/** A pasted link as {uri, app, kind, page?}, or null. Only Spotify, web pages and files on this computer. */
export function parseLink(text) {
    const t = String(text ?? '').trim(), s = /^(?:https?:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?|spotify:)(playlist|album|artist|track|show|episode)[/:]([A-Za-z0-9]{10,40})(?:[?#].*)?$/.exec(t);
    if (s) return {uri: `spotify:${s[1]}:${s[2]}`, app: 'spotify', kind: KINDS[s[1]], page: `https://open.spotify.com/${s[1]}/${s[2]}`};
    if (/^https?:\/\/[^\s/]+\.[^\s/]+(\/\S*)?$/.test(t)) return {uri: t, app: 'web', kind: 'Web page'}; if (/^file:\/\/\/\S+$/.test(t)) return {uri: t, app: 'file', kind: 'File'}; return null;
}
/** A song that can be played again: from Spotify or a file. Songs from web pages are left out, so browsing isn't recorded. */
export function songLink(url) { const l = parseLink(url); return l && (l.app === 'file' || ['Song', 'Episode'].includes(l.kind)) ? l.uri : null; }
export const addRecent = (list, song, max = 30) => [song, ...list.filter(s => s.uri !== song.uri)].slice(0, max);
export const clock = seconds => { const s = Math.max(0, Math.floor(seconds || 0)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, p = n => String(n).padStart(2, '0'); return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`; };
