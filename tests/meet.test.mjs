import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import {createHash} from 'node:crypto';
import {lasted, meetOptions, readMeetings, withMeet} from '../extension/lib/meet.js';
const read = p => fs.readFileSync(new URL(`../extension/${p}`, import.meta.url), 'utf8');
test('what the add-on says is checked before it is shown', () => {
    assert.deepEqual(readMeetings({meetings: 'no'}), []); const [m, ...more] = readMeetings({meetings: [{id: 3, title: 'A\u202eB', page: 'Meet', since: 5, mic: true, cam: 'yes', hand: false}, {id: 'x'}, null]});
    assert.equal(more.length, 0); assert.equal(m.title, 'A‹U+202E›B'); assert.deepEqual([m.mic, m.cam, m.hand, m.since], [true, null, false, 5]); assert.equal(readMeetings({meetings: [{id: 1}]})[0].title, 'Google Meet');
});
test('the widget is added only when turned on, before the clock', () => {
    const c = () => ({widgets: [{id: 'a', type: 'wifi', position: 'right'}, {id: 'c', type: 'clock', position: 'right'}]}); assert.equal(withMeet(c()).widgets.length, 2);
    assert.deepEqual(withMeet({...c(), gnome: {meet: {on: true}}}).widgets.map(w => w.type), ['wifi', 'meet', 'clock']); assert.equal(meetOptions({gnome: {meet: {style: 'odd'}}}).style, 'both');
});
test('time in a call', () => { assert.equal(lasted(0, 59e3), '0 min'); assert.equal(lasted(0, 24.5 * 6e4), '24 min'); assert.equal(lasted(0, 65 * 6e4), '1 h 5 min'); assert.equal(lasted(9e9, 0), '0 min'); });
test('the add-on asks for no more than it needs, and its id is the one that may start the helper', () => {
    const m = JSON.parse(read('chrome/manifest.json')); assert.deepEqual(m.permissions, ['nativeMessaging']); assert.equal(m.host_permissions, undefined); assert.deepEqual(m.content_scripts.flatMap(s => s.matches), ['https://meet.google.com/*']);
    const id = [...createHash('sha256').update(Buffer.from(m.key, 'base64')).digest('hex').slice(0, 32)].map(c => String.fromCharCode(97 + parseInt(c, 16))).join(''); assert.ok(read('apps/meet.js').includes(`ID = '${id}'`));
    for (const f of ['chrome/meet.js', 'chrome/worker.js']) assert.doesNotMatch(read(f), /fetch\(|XMLHttpRequest|WebSocket|https?:\/\//);
});
