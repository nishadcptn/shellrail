import test from 'node:test'; import assert from 'node:assert/strict';
import {SHORTCUTS, accelerator, keyNames, parseKeys, sameKeys, shortcutOptions} from '../extension/lib/shortcuts.js';
import {LOOKS, evenPills} from '../extension/lib/looks.js';
test('shortcuts are read, written and shown', () => {
    assert.equal(accelerator('super+shift+m'), '<Super><Shift>m'); assert.equal(accelerator('Shift + CMD + Page_Up'), '<Super><Shift>page_up'); assert.deepEqual(keyNames('ctrl+alt+k'), ['Ctrl', 'Alt', 'K']); assert.equal(accelerator('f9'), 'f9');
    for (const bad of ['', 'm', 'shift+m', 'super', 'super+a+b', 'super+<x>', null, 5]) assert.equal(parseKeys(bad), null, String(bad));
    assert.ok(sameKeys('<Shift><Super>M', '<Super><Shift>m')); assert.ok(sameKeys('<Primary>k', '<Control>k')); assert.ok(!sameKeys('<Super>m', '<Super><Shift>m'));
});
test('every shortcut starts with keys of its own, and can be changed or turned off', () => {
    assert.equal(new Set(SHORTCUTS.map(s => accelerator(s.keys))).size, SHORTCUTS.length); assert.ok(SHORTCUTS.every(s => accelerator(s.keys)));
    const o = shortcutOptions({gnome: {shortcuts: {keys: {music: 'ctrl+alt+m', ask: '', focus: 'x'}}}}), at = id => o.list.find(x => x.id === id).chosen; assert.ok(o.on); assert.equal(at('music'), 'ctrl+alt+m'); assert.equal(at('ask'), ''); assert.equal(at('focus'), ''); assert.equal(at('mic'), 'super+shift+u'); assert.equal(shortcutOptions({gnome: {shortcuts: {on: false}}}).on, false);
});
test('older capsules get even room, and chosen sizes stay', () => {
    const old = r => ({groupDefaults: {background: '#222222', cornerRadius: r, paddingHorizontal: 4, paddingVertical: 1}}), g = c => evenPills(c).groupDefaults;
    assert.equal(g(old(15)).cornerRadius, 17); assert.equal(g(old(15)).paddingHorizontal, 2); assert.equal(g(old(6)).cornerRadius, 6); const mine = {groupDefaults: {background: '#222222', cornerRadius: 15, paddingHorizontal: 9, paddingVertical: 1}}; assert.deepEqual(evenPills(structuredClone(mine)), mine); assert.deepEqual(evenPills({}), {});
    const now = LOOKS.find(l => l.id === 'capsules').set.groupDefaults; assert.equal(now.paddingHorizontal, now.paddingVertical);
});
