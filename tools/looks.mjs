// Write looks/*.json (used by the previews and tests) from the default configuration.
import fs from 'node:fs'; import {LOOKS, applyLook} from '../extension/lib/looks.js';
const f = new URL('../extension/default-config.json', import.meta.url), base = JSON.parse(fs.readFileSync(f)), out = l => JSON.stringify(applyLook(structuredClone(base), l), null, 2) + '\n';
for (const l of LOOKS) fs.writeFileSync(new URL(`../looks/${l.id}.json`, import.meta.url), out(l));
fs.writeFileSync(f, out(LOOKS[0]));
