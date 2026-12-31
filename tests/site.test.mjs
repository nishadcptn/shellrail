import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import {createHash} from 'node:crypto';
const read = p => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'); const root = new URL('..', import.meta.url).pathname;
test('the website serves the same installer as the repository', () => assert.equal(read('docs/get.sh'), read('get.sh')));
test('the apt repository offers this version, and its list matches the packages', {skip: !fs.existsSync(`${root}/docs/apt`)}, () => {
    const list = read('docs/apt/Packages').trim().split(/\n\n/).map(p => Object.fromEntries([...p.matchAll(/^([\w-]+): (.*)$/gm)].map(m => [m[1], m[2]]))), version = JSON.parse(read('extension/metadata.json'))['version-name']; assert.ok(list.some(p => p.Version === version));
    const sum = f => createHash('sha256').update(fs.readFileSync(`${root}/docs/apt/${f}`)).digest('hex'); for (const p of list) assert.equal(sum(p.Filename), p.SHA256); assert.ok(read('docs/apt/InRelease').includes(sum('Packages'))); assert.match(read('docs/apt/shellrail.sources'), /^URIs: https:\/\/shellrail\.space\/apt\/$/m); assert.doesNotMatch(read('docs/apt/shellrail.sources'), /PRIVATE/);
});
