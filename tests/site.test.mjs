import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const read = p => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
test('the website serves the same installer as the repository', () => assert.equal(read('docs/get.sh'), read('get.sh')));
