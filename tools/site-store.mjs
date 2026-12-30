// Turn the store's items into data for the website: node tools/site-store.mjs [FOLDER]
import fs from 'node:fs'; import path from 'node:path';
import {readItem, access} from '../extension/lib/store.js'; import {iconName} from '../extension/lib/icons.js';
const root = new URL('../extension/store/', import.meta.url).pathname, out = path.resolve(process.argv[2] ?? new URL('../docs', import.meta.url).pathname), io = {list: d => fs.readdirSync(d).sort(), read: p => fs.readFileSync(p, 'utf8')};
// The website's name for each icon it draws, and the pack's file for it.
const ICONS = {cpu: 'sb-cpu', mem: 'sb-memory', wifi: 'network-wireless-signal-excellent', sound: 'audio-volume-high', set: 'sb-sliders', music: 'folder-music', spark: 'sb-spark', bell: 'preferences-system-notifications', search: 'system-search', play: 'media-playback-start', prev: 'media-skip-backward', next: 'media-skip-forward', pause: 'media-playback-pause', sun: 'weather-clear', part: 'weather-few-clouds', rain: 'weather-showers', cloud: 'weather-overcast', globe: 'globe', flag: 'flag-outline-thin', coin: 'sb-coin', grid: 'view-app-grid'};
const back = Object.fromEntries(Object.entries(ICONS).map(([k, v]) => [`${v}-symbolic`, k])), items = [], packs = {};
for (const id of fs.readdirSync(root).filter(d => fs.statSync(root + d).isDirectory()).sort()) {
    const i = readItem(io, root + id), m = i.manifest; if (i.problems.length) throw new Error(`${id}: ${i.problems[0]}`);
    const icon = m.sample?.icon && back[(iconName(m.sample.icon) ?? m.sample.icon).replace(/^bundled:(.+)$/, 'sb-$1-symbolic')]; if (m.kind === 'widget' && !icon) throw new Error(`${id}: the website has no drawing for ${m.sample?.icon}`);
    items.push({id, name: m.name, kind: m.kind, about: m.description, access: access(i), commands: i.commands, sites: i.sites, ...(m.kind === 'widget' ? {icon, text: m.sample.text} : {count: i.icons.length})});
    if (m.kind === 'icons') packs[id] = Object.fromEntries(Object.entries(ICONS).map(([k, f]) => [k, /<path[^>]* d="([^"]+)"/.exec(fs.readFileSync(`${root}${id}/${f}-symbolic.svg`, 'utf8'))[1]]));
}
items.sort((a, b) => b.kind.localeCompare(a.kind) || a.name.localeCompare(b.name));
fs.writeFileSync(`${out}/store.js`, `// Made by tools/site-store.mjs from extension/store. Don't edit.\nexport const ITEMS = ${JSON.stringify(items)};\nexport const PACKS = ${JSON.stringify(packs)};\n`);
console.log(items.map(i => `${i.id}:${i.access}`).join(' '), fs.statSync(`${out}/store.js`).size, 'bytes');
