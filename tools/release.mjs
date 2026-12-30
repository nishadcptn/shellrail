// Write the size, checksum and address of dist/shellrail.zip into docs/version.json, which installed copies read once a day.
// Add the version and its notes there by hand first. Publish the GitHub release before pushing that file, so nobody is offered a download that isn't there yet.
import fs from 'node:fs'; import path from 'node:path'; import {createHash} from 'node:crypto';
const root = path.resolve(import.meta.dirname, '..'), file = `${root}/docs/version.json`, zip = fs.readFileSync(`${root}/dist/shellrail.zip`), meta = JSON.parse(fs.readFileSync(`${root}/extension/metadata.json`, 'utf8')), j = JSON.parse(fs.readFileSync(file, 'utf8')), version = meta['version-name'], r = j.releases.find(x => x.version === version);
if (!r?.notes?.length) { console.error(`Add ${version} and its notes to docs/version.json first.`); process.exit(1); }
Object.assign(r, {gnome: meta['shell-version'], size: zip.length, sha256: createHash('sha256').update(zip).digest('hex'), url: `https://github.com/nishadcptn/shellrail/releases/download/v${version}/shellrail.zip`});
fs.writeFileSync(file, `${JSON.stringify(j, null, 2)}\n`);
