// Check a folder of store items and write its catalog.json. usage: node tools/store-index.mjs FOLDER
import fs from 'node:fs'; import path from 'node:path'; import {createHash} from 'node:crypto';
import {readItem, access} from '../extension/lib/store.js';
const root = path.resolve(process.argv[2] ?? 'extension/store'), items = []; let bad = 0;
const io = {list: d => { const e = fs.readdirSync(d, {withFileTypes: true}); return e.every(x => x.isFile()) ? e.map(x => x.name).sort() : null; }, read: p => fs.readFileSync(p, 'utf8')};
for (const id of fs.readdirSync(root, {withFileTypes: true}).filter(d => d.isDirectory() && !d.name.startsWith('.')).map(d => d.name).sort()) {
    const dir = path.join(root, id), i = readItem(io, dir), problem = i.problems[0] ?? (i.manifest.id !== id ? 'The folder must have the item’s id' : null); if (problem) { bad++; console.error(`${id}: ${problem}`); continue; }
    console.log(`${id}: ${access(i)}${i.commands.map(c => `\n    ${c}`).join('')}${i.sites.length ? `\n    ${i.sites.join(', ')}` : ''}`);
    items.push({...i.manifest, access: access(i), files: Object.fromEntries(i.files.map(f => [f, createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex')]))});
}
if (bad) process.exit(1); if (process.argv[3] !== '--check') fs.writeFileSync(path.join(root, 'catalog.json'), `${JSON.stringify({format: 1, items})}\n`);
