import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path';
import * as S from '../extension/lib/store.js'; import * as F from '../extension/lib/feeds.js'; import {loadConfig} from '../extension/lib/config.js'; import {iconName} from '../extension/lib/icons.js';
const root = path.resolve(import.meta.dirname, '../extension'), store = `${root}/store`, io = {list: d => { const e = fs.readdirSync(d, {withFileTypes: true}); return e.every(x => x.isFile()) ? e.map(x => x.name).sort() : null; }, read: p => fs.readFileSync(p, 'utf8')};
const items = fs.readdirSync(store).filter(d => fs.statSync(`${store}/${d}`).isDirectory()).map(id => ({id, ...S.readItem(io, `${store}/${id}`)}));
const m = {id: 'x1', name: 'X', version: '1.0.0', kind: 'widget'}, w = (o, extra = {}) => S.audit(m, {templates: {x1: {type: 'text', text: 'a', ...o}}, ...extra});

test('starter items pass their own checks and load', () => {
    assert.equal(items.length, 8); for (const i of items) {
        assert.deepEqual(i.problems, [], i.id); assert.equal(i.manifest.id, i.id); if (i.icons) { assert.ok(i.icons.length > 60); continue; }
        const j = S.addWidget({widgets: [{id: 'c', type: 'clock', position: 'right'}]}, i.id, '1.0.0'), {config} = loadConfig({home: '/h', read: p => p === '/c/config.json' ? JSON.stringify(j) : io.read(p), findTheme: id => `${root}/themes/${id}`, findPackage: id => `${store}/${id}`}, '/c/config.json');
        assert.deepEqual(config.widgets.map(x => x.id), [i.id, 'c']); assert.ok(!JSON.stringify([config.widgets, config.providers]).includes('@setting'), i.id);
    }
    assert.deepEqual(items.filter(i => i.commands.length).map(i => i.id), ['github-inbox']);
});
test('every way to run a command is shown', () => {
    const run = r => r.commands.length === 1 && !r.problems.length; assert.ok(run(w({onClick: 'evil'}))); assert.ok(run(w({actions: {scrollUp: 'evil'}}))); assert.ok(run(w({menu: [{title: 'a', onClick: 'evil'}]}))); assert.ok(run(w({text: undefined, type: 'script', command: 'evil'})));
    assert.ok(run(w({layout: {type: 'row', children: [{type: 'row', children: [{type: 'text', text: 'a', onClick: 'evil'}]}]}}))); assert.ok(run(w({popup: {layout: {type: 'list', source: 'a', row: {type: 'row', children: [], onClick: 'evil'}}}}))); assert.ok(run(w({type: 'provider', provider: 'x1'}, {providers: {x1: {type: 'stream', command: 'evil'}}})));
});
test('hidden or unknown ways are refused', () => {
    const no = (r, re) => assert.match(r.problems.join('; '), re);
    no(w({onClick: '@setting.a'}), /hides/); no(w({onClick: 'a {@setting.a}'}), /hides/); no(w({onClick: '@token.a'}), /hides/); no(w({onClick: 'ls' + ' '.repeat(80) + 'evil'}), /hidden characters/); no(w({onClick: 'ls \u202e evil'}), /hidden characters/); no(w({type: '@setting.t'}), /can’t come from a setting/);
    no(w({layout: {type: 'text', onClickField: 'text'}}), /onClickField isn’t allowed/); no(w({layout: {type: 'text', openField: 'text'}}), /openField/); no(w({layout: {type: 'input', onSubmit: 'evil'}}), /onSubmit/); no(w({popup: {onOpen: 'evil', layout: {type: 'text'}}}), /onOpen/); no(w({environment: {LD_PRELOAD: '/x'}}), /environment/);
    no(w({}, {environment: {}}), /config\.environment/); no(w({}, {widgets: []}), /config\.widgets/); no(w({}, {includes: ['../../config.json']}), /config\.includes/); no(w({}, {providers: {system: {type: 'command', command: 'a'}}}), /own name/); no(S.audit(m, {templates: {clock: {type: 'text'}}}), /own name/);
    no(w({open: 'file:///home'}), /web address/); no(w({open: 'org.gnome.Terminal'}), /web address/); no(w({icon: '/etc/x.svg'}), /icon name/); no(w({style: {fontName: 'a; background-image: url(http://x)'}}), /characters/); no(w({type: 'dock'}), /dock/); no(w({layout: {type: 'image', path: '/etc/x'}}), /web address/);
    for (const url of ['https://{@setting.h}/', '@setting.u', 'https://good.com@evil.com/', 'file:///etc/passwd']) no(w({type: 'provider', provider: 'x1'}, {providers: {x1: {type: 'http', url}}}), /web address/);
    assert.deepEqual(w({type: 'provider', provider: 'x1'}, {providers: {x1: {type: 'http', url: 'https://API.good.com:8443/a?b={@setting.q}'}}}), {commands: [], sites: ['api.good.com'], problems: []});
});
test('widgets hold no other files, and icons only shapes', () => {
    const at = files => S.readItem({list: () => Object.keys(files).sort(), read: p => files[p.split('/').at(-1)]}, '/d'), pkg = JSON.stringify(m), cfg = '{"templates":{"x1":{"type":"text","text":"a"}}}', svg = b => `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16">${b}</svg>`;
    assert.deepEqual(at({'package.json': pkg, 'config.json': cfg}).problems, []); assert.match(at({'package.json': pkg, 'config.json': cfg, 'run.sh': ''}).problems[0], /run\.sh/); assert.equal(S.readItem({list: () => null}, '/d').problems.length, 1);
    assert.equal(S.svgProblem(svg('<path d="M0 0h1"/>')), null); for (const b of ['<script>a</script>', '<image href="file:///x"/>', '<path d="M0" onload="x"/>', '<path fill="url(#a)"/>', '<style>a</style>', '&x;', '<use href="#a"/>']) assert.ok(S.svgProblem(svg(b)), b); assert.ok(S.svgProblem('<!DOCTYPE svg [<!ENTITY a "b">]>' + svg('')));
    const icons = JSON.stringify({...m, kind: 'icons'}); assert.deepEqual(at({'package.json': icons, 'a-symbolic.svg': svg('')}).problems, []); assert.match(at({'package.json': icons, 'a.png': ''}).problems[0], /isn’t an icon/);
});
test('manifests and catalogs', () => {
    for (const bad of [{id: '../x'}, {id: 'A'}, {version: '1'}, {version: '../1.0.0'}, {kind: 'theme'}, {name: ''}, {name: 'a\nb'}, {sample: {icon: '/etc/x'}}, {needs: ['a b']}, {settings: {a: {title: 'A', type: 'file'}}}]) assert.ok(S.manifestProblem({...m, ...bad}), JSON.stringify(bad)); assert.equal(S.manifestProblem(m), null);
    const h = 'a'.repeat(64), i = {...m, access: 'nothing', files: {'package.json': h}}; assert.equal(S.readCatalog({format: 1, items: [i, {...i, files: {'package.json': h, '../x': h}}, {...i, files: {'package.json': 'zz'}}, {...i, access: 'x'}, {}]}).length, 1); assert.throws(() => S.readCatalog({format: 2, items: []}));
    assert.ok(S.newer('1.10.0', '1.9.9')); assert.ok(!S.newer('1.0.0', '1.0.0')); assert.equal(S.mergeCatalogs([{id: 'a', version: '1.0.0'}], [{id: 'a', version: '1.1.0'}])[0].version, '1.1.0'); assert.deepEqual(S.gains({commands: ['a'], sites: []}, {commands: ['a', 'b'], sites: ['s']}), {commands: ['b'], sites: ['s']});
});
test('adding and removing leaves the rest alone', () => {
    const j = {widgets: [{id: 'l', type: 'text'}, {id: 'c', type: 'clock', position: 'right'}], widgetOrder: ['l', 'c'], packages: [{id: 'old', version: '1.0.0'}]}, was = JSON.stringify(j); S.addWidget(j, 'x1', '1.0.0', {a: 'b'}); assert.deepEqual(j.widgets.map(x => x.id), ['l', 'x1', 'c']); assert.deepEqual(j.widgetOrder, ['l', 'x1', 'c']); assert.ok(S.installed(j, 'x1'));
    S.addWidget(j, 'x1', '1.1.0'); assert.equal(j.widgets.length, 3); assert.deepEqual(S.settingsOf(j, 'x1'), {a: 'b'}); S.removeWidget(j, 'x1'); assert.equal(JSON.stringify(j), was); assert.deepEqual(S.useIcons(S.useIcons({}, 'pixel'), null), {});
});
test('making a widget', () => {
    const a = S.makeItem({name: 'Launch day!', show: 'date', date: '2027-01-11', click: 'web', link: 'example.com'}); assert.equal(a.manifest.id, 'my-launch-day'); assert.equal(a.config.templates['my-launch-day'].open, 'https://example.com'); assert.equal(S.slug('日本'), 'my-widget'); assert.throws(() => S.makeItem({name: ''}), /name/); assert.throws(() => S.makeItem({name: 'a', show: 'web', url: 'file:///x'}), /web address/); assert.throws(() => S.makeItem({name: 'a', show: 'text', text: '@setting.a'}), /@setting/);
    const c = S.makeItem({name: 'a', show: 'command', command: 'uptime', minutes: 2}); assert.equal(c.config.templates['my-a'].interval, 120); assert.deepEqual(S.audit(c.manifest, c.config).commands, ['uptime']); assert.deepEqual(S.leaves({a: {b: 1}, c: [2, null], 'd.e': 3}), [['a.b', '1'], ['c.0', '2']]);
});
test('dates, places, zones, weather and values', () => {
    const now = new Date(2026, 11, 30, 23, 59); assert.equal(F.daysUntil('2027-01-11', now), 12); assert.equal(F.daysUntil('01-01', now), 2); assert.equal(F.daysUntil('12-30', now), 0); assert.equal(F.daysUntil('2026-12-29', now), -1); assert.equal(F.daysUntil('soon', now), null); assert.equal(F.daysText(1), 'Tomorrow');
    const r = [{name: 'Kochi', country: 'Japan', population: 3}, {name: 'Kochi', country: 'India', country_code: 'IN', population: 6}]; assert.equal(F.pickPlace(r, 'Kochi').country, 'India'); assert.equal(F.pickPlace(r, 'Kochi, japan').country, 'Japan'); assert.equal(F.pickPlace(r, 'Kochi, Peru'), null);
    assert.deepEqual(F.readZones('tokyo, America/New_York, Nowhere', ['Asia/Tokyo', 'America/New_York']), [{zone: 'Asia/Tokyo', city: 'Tokyo'}, {zone: 'America/New_York', city: 'New York'}, {zone: null, city: 'Nowhere'}]); for (const c of [0, 2, 45, 61, 75, 80, 95]) assert.ok(iconName(F.weatherLook(c).icon));
    const j = {b: {usd: 48537.2, d: -0.231}}; assert.equal(F.pick(j, {path: 'b.usd', format: 'currency', currency: 'usd'}), '$48,537'); assert.equal(F.pick(j, {path: 'b.d', format: 'change'}), '−0.2%'); assert.equal(F.pick(j, 'b.nope'), ''); assert.equal(F.pick({body: 'hi\nyou'}, {path: ''}), 'hi');
});
