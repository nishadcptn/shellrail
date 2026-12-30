import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path';
import * as U from '../extension/lib/updates.js';
const root = path.resolve(import.meta.dirname, '..'), rel = (version, gnome = ['50'], extra = {}) => ({version, gnome, sha256: 'a'.repeat(64), size: 1000, url: 'https://x.y/z.zip', notes: ['One'], ...extra}), list = (...r) => U.readReleases(JSON.stringify({releases: r}));

test('releases are sorted, and wrong ones are left out', () => {
    assert.deepEqual(list(rel('0.9.0'), rel('0.10.0'), rel('0.6.1')).map(r => r.version), ['0.10.0', '0.9.0', '0.6.1']);
    for (const bad of [rel('1.0'), rel('1.0.0-beta'), rel('1.0.0', '50'), rel('1.0.0', ['50'], {sha256: 'x'}), rel('1.0.0', ['50'], {size: 9e9}), rel('1.0.0', ['50'], {url: 'http://x.y/z.zip'}), rel('1.0.0', ['50'], {url: 'file:///etc/passwd'}), rel('1.0.0', ['50'], {url: 'https://a@b/z'}), null]) assert.equal(list(bad).length, 0);
    assert.deepEqual(list(rel('1.0.0', ['50'], {notes: ['a', 5, '', ...'bcdefgh']}))[0].notes, ['a', 'b', 'c', 'd', 'e', 'f']); assert.throws(() => U.readReleases('{}')); assert.throws(() => U.readReleases('<html>'));
});
test('only a version for this GNOME is offered', () => {
    const r = list(rel('0.7.0', ['51']), rel('0.6.0', ['50', '51']), rel('0.5.0')); assert.equal(U.pick(r, '50').release.version, '0.6.0'); assert.equal(U.pick(r, '50').blocked.version, '0.7.0'); assert.equal(U.pick(r, '51').release.version, '0.7.0'); assert.equal(U.pick(r, '51').blocked, null); assert.deepEqual(U.pick([], '50'), {release: null, blocked: null});
    const s = U.pick(r, '50'); assert.equal(U.available(s, '0.5.0').version, '0.6.0'); assert.equal(U.available(s, '0.6.0'), null); assert.equal(U.available(s, '0.6.1'), null); assert.equal(U.available({}, '0.5.0'), null);
});
test('checks are a day apart, and Later lasts a week for one version', () => {
    const now = 1e12; assert.ok(U.due({}, now)); assert.ok(!U.due({checked: now - 1000}, now)); assert.ok(U.due({checked: now - U.DAY}, now)); assert.ok(U.due({checked: now + 5 * U.DAY}, now));
    const s = {later: {version: '0.6.0', until: now + U.WEEK}}; assert.ok(U.hidden(s, rel('0.6.0'), now)); assert.ok(!U.hidden(s, rel('0.6.1'), now)); assert.ok(!U.hidden(s, rel('0.6.0'), now + U.WEEK)); assert.ok(!U.hidden({}, rel('0.6.0'), now));
});
test('the button goes before the last group, and only when chosen', () => {
    const c = (updates, w = [['a', 'x'], ['b', 'y'], ['c', 'y']]) => U.withUpdateWidget({gnome: {updates}, widgets: w.map(([id, group]) => ({id, group, type: 'text', position: 'right'}))}).widgets.map(x => x.id).join('');
    assert.equal(c({}), 'abc'); assert.equal(c({tell: 'button'}), 'aupdatebc'); assert.equal(c({tell: 'button', check: false}), 'abc'); assert.equal(c({tell: 'button'}, []), 'update'); assert.equal(U.updateOptions({gnome: {updates: {tell: 'nope'}}}).tell, 'dot');
});
test('the published list names this version', () => {
    const [r] = U.readReleases(fs.readFileSync(`${root}/docs/version.json`, 'utf8')), meta = JSON.parse(fs.readFileSync(`${root}/extension/metadata.json`, 'utf8')); assert.equal(r.version, meta['version-name']); assert.deepEqual(r.gnome, meta['shell-version']); assert.ok(r.notes.length); assert.ok(r.url.includes(`/v${r.version}/`));
});
