import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path';
import {LOOKS, applyLook, currentLook} from '../extension/lib/looks.js'; import {loadConfig} from '../extension/lib/config.js';
const ext = path.resolve(import.meta.dirname, '../extension'), base = JSON.parse(fs.readFileSync(`${ext}/default-config.json`, 'utf8'));
test('looks load, are recognized, and keep widgets and placement', () => {
    let c = structuredClone(base); c.bar = {position: 'bottom', height: 60};
    for (const l of [...LOOKS, ...LOOKS]) { c = applyLook(c, l); assert.equal(currentLook(c), l.id); assert.deepEqual(c.widgets, base.widgets); assert.equal(c.bar.position, 'bottom'); assert.equal(c.bar.height, l.set.bar?.height);
        const r = loadConfig({home: '/', read: p => p === '/c.json' ? JSON.stringify(c) : fs.readFileSync(p, 'utf8'), findTheme: id => `${ext}/themes/${id}`, findPackage: () => null}, '/c.json'); assert.equal(r.config.widgets.length, base.widgets.length); }
});
import {DOCKS, dockOptions, dockSettings, withDockWidget} from '../extension/lib/dock.js';
test('dock choices', () => {
    assert.equal(dockSettings(dockOptions({})), null); assert.equal(dockSettings(dockOptions({gnome: {dock: {style: 'nonsense'}}})), null);
    const s = style => dockSettings(dockOptions({gnome: {dock: {style}}}, '#e95420')); assert.equal(s('side')['dock-position'][1], 'LEFT'); assert.equal(s('bottom')['dock-position'][1], 'BOTTOM'); assert.equal(s('bottom')['dock-fixed'][1], true); assert.equal(s('bar')['dock-fixed'][1], false); assert.equal(DOCKS.length, 4);
    const c = withDockWidget({...structuredClone(base), gnome: {dock: {style: 'bar'}}}); assert.equal(c.widgets.filter(w => w.position === 'center').length, 1); assert.equal(withDockWidget(c).widgets.length, base.widgets.length + 1);
});
