import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path';
import * as C from '../extension/lib/config.js'; import * as S from '../extension/lib/style.js';
import {formatDate, splitPattern, isoWeek} from '../extension/lib/dateformat.js'; import {score, search} from '../extension/lib/fuzzy.js';
import {answer, evaluate, convert} from '../extension/lib/calc.js'; import {parseLater, nextRepeat, countdown} from '../extension/lib/later.js'; import {iconName} from '../extension/lib/icons.js';
const themes = path.resolve(import.meta.dirname, '../extension/themes');
const io = files => ({home: '/h', read: p => { if (p in files) return typeof files[p] === 'string' ? files[p] : JSON.stringify(files[p]); return fs.readFileSync(p, 'utf8'); },
    findTheme: id => fs.existsSync(`${themes}/${id}`) ? `${themes}/${id}` : null, findPackage: id => files[`/p/${id}/package.json`] ? `/p/${id}` : null});
const load = (main, extra = {}, ctx, screen) => C.loadConfig(io({'/c/config.json': main, ...extra}), '/c/config.json', ctx, screen);
const clock = {id: 'clock', type: 'clock', position: 'right'};

test('every bundled theme loads and resolves in both appearances', () => {
    const ids = fs.readdirSync(themes).filter(d => fs.existsSync(`${themes}/${d}/config.json`));
    assert.equal(ids.length, 32);
    for (const id of ids) {
        const {config, theme} = load({theme: {id}, widgets: [clock]});
        assert.equal(theme, id); assert.ok(!JSON.stringify(config).includes('@token.'), id);
        for (const a of ['light', 'dark']) assert.doesNotThrow(() => S.boxCss(S.resolveStyle([config.defaults, config.popupDefaults], ['hover', 'open']), a));
    }
});
test('includes, templates, overrides and order', () => {
    const {config} = load({includes: ['a.json'], widgets: [{id: 'b', template: 't2'}], widgetOverrides: {a: {style: {fontSize: 20}}}, widgetOrder: ['b', 'a']},
        {'/c/a.json': {templates: {t: {type: 'text', text: 'x', interval: 5}, t2: {template: 't', interval: null}}, widgets: [{id: 'a', type: 'text', style: {fontSize: 1, spacing: 2}}]}});
    assert.deepEqual(config.widgets.map(w => w.id), ['b', 'a']); assert.equal(config.widgets[0].interval, null); assert.deepEqual(config.widgets[1].style, {fontSize: 20, spacing: 2});
});
test('errors name the property', () => {
    const bad = (c, re, x) => assert.throws(() => load(c, x), re);
    bad({widgets: [{...clock, style: {fontsize: 1}}]}, /widgets\.clock: style\.fontsize: Unknown property/);
    bad({widgets: [clock, clock]}, /Duplicate id/); bad({widgets: [{id: 'x', type: 'nope'}]}, /Unknown widget type/); bad({widgetOverrides: {q: {}}}, /No widget has this id/);
    bad({tokens: {a: '@token.b', b: '@token.a'}, bar: {height: '@token.a'}}, /Token cycle/); bad({bar: {height: '@token.zz'}}, /Unknown token/);
    bad({includes: ['a.json']}, /Include cycle/, {'/c/a.json': {includes: ['config.json']}}); bad({theme: {id: 'zz'}}, /isn't installed/); bad('{', /config\.json/);
    bad({widgets: [{...clock, layout: {type: 'row'}}]}, /children: Required/);
});
test('tokens keep types and light/dark sides', () => {
    const {config} = load({tokens: {a: {light: '#111111', dark: '#222222'}, n: 9}, defaults: {accent: {light: '@token.a', dark: '#333333'}, fontSize: '@token.n'}});
    assert.deepEqual(config.defaults.accent, {light: '#111111', dark: '#333333'}); assert.equal(config.defaults.fontSize, 9);
});
test('profiles match, pin and merge', () => {
    const c = {widgets: [clock], profiles: [{name: 'p', when: {onBattery: true, displayCount: 1}, configuration: {bar: {height: 50}}}, {name: 'n', when: {time: {from: '22:00', to: '6:30'}}, configuration: {bar: {height: 60}}}]};
    assert.equal(load(c, {}, {onBattery: true, displayCount: 1, now: 720}).config.bar.height, 50);
    assert.deepEqual(load(c, {}, {now: 23 * 60}).profiles, ['n']); assert.deepEqual(load({...c, profile: 'p'}, {}, {now: 23 * 60}).profiles, ['p']);
    assert.ok(C.profileMatches({apps: ['a', 'b']}, {app: 'b'})); assert.ok(!C.profileMatches({apps: ['a']}, {app: 'b'}));
});
test('packages substitute settings; screens relayout', () => {
    const pkg = {'/p/k/package.json': {id: 'k', settings: {f: {type: 'string', default: 'HH'}}}, '/p/k/config.json': {widgets: [{id: 'pk', type: 'clock', format: '@setting.f'}]}};
    assert.equal(load({packages: [{id: 'k', settings: {f: 'mm'}}]}, pkg).config.widgets[0].format, 'mm');
    const {config} = load({widgets: [clock, {id: 't', type: 'text'}], screens: {laptop: {bar: {height: 20}, layout: {left: ['clock']}}}}, {}, {}, 'laptop');
    assert.equal(config.bar.height, 20); assert.deepEqual(config.widgets.map(w => [w.id, w.position]), [['clock', 'left']]);
});
test('theme groups collect widgets', () => {
    const g = {a: {members: [{type: 'clock'}]}, o: {members: [{others: true}]}};
    assert.equal(C.groupFor(clock, g), 'a'); assert.equal(C.groupFor({id: 'x', type: 'text'}, g), 'o'); assert.equal(C.groupFor({...clock, autoGroup: false}, g), null);
});
test('states apply in order and hover shorthand yields to explicit states', () => {
    const s = {foreground: '#000000', hoverBackground: '#111111', states: {warning: {foreground: '#aa0000', states: {hover: {foreground: '#bb0000'}}}, open: {foreground: '#cccccc'}}};
    assert.equal(S.resolveStyle([s], ['hover']).background, '#111111'); assert.equal(S.resolveStyle([s], ['hover', 'warning']).foreground, '#bb0000');
    assert.equal(S.resolveStyle([s], ['open', 'hover', 'warning']).foreground, '#cccccc');
    assert.equal(S.resolveStyle([s, {states: {hover: {background: '#222222'}}}], ['hover']).background, '#222222');
});
test('colors, conditions and rules', () => {
    assert.deepEqual(S.parseColor('#ff000080'), {r: 255, g: 0, b: 0, a: 128 / 255}); assert.equal(S.parseColor({light: '#ffffff', dark: '#000000'}, 'light').r, 255); assert.equal(S.parseColor(null), null);
    const o = {values: {percent: .1}, fields: {phase: 'live'}};
    assert.equal(S.ruleState([{when: {value: 'percent', below: .05}, state: 'critical'}, {when: {value: 'percent', below: .2}, state: 'warning'}], o), 'warning');
    assert.ok(S.blockVisible({showWhen: [{field: 'phase', equals: 'live'}]}, o)); assert.ok(!S.blockVisible({hideWhenEmpty: 'zz'}, o));
});
test('date patterns', () => {
    const d = new Date(2026, 9, 22, 9, 41, 5);
    assert.equal(formatDate(d, 'EEE d MMM  HH:mm', {locale: 'en-GB'}), 'Thu 22 Oct  09:41'); assert.equal(formatDate(d, "h:mm a 'o''clock' ss", {locale: 'en'}), "9:41 AM o'clock 05");
    assert.deepEqual(splitPattern('EEE d MMM  HH:mm'), {date: 'EEE d MMM', time: 'HH:mm'}); assert.equal(isoWeek(2026, 0, 1), 1); assert.equal(isoWeek(2027, 0, 1), 53);
    assert.equal(formatDate(new Date(Date.UTC(2026, 0, 1, 0, 0)), 'HH:mm', {timeZone: 'Asia/Kolkata'}), '05:30');
});
test('fuzzy search', () => {
    assert.ok(score('exp pdf', 'File Export PDF') > 0); assert.equal(score('zzz', 'File'), -1); assert.ok(score('reglages', 'Réglages') > 0);
    const items = [{key: 1, title: 'Xfire Fox'}, {key: 2, title: 'Firefox'}, {key: 3, title: 'Files'}];
    assert.equal(search('firefox', items)[0].key, 2); assert.equal(search('fi', items, {usage: {3: {count: 9, last: Date.now()}}})[0].key, 3);
});
test('answers', () => {
    const now = new Date(2026, 11, 20, 12), a = q => answer(q, now)?.title;
    assert.equal(evaluate('2(3 + 4)^2'), 98); assert.equal(evaluate('-2^2'), -4); assert.equal(evaluate('10 % 4'), 2); assert.equal(a('0.1+0.2'), '0.3');
    assert.equal(a('5 km in mi'), '3.10686 mi'); assert.equal(a('72f to c'), '22.2222 c'); assert.equal(a('0xff'), '255'); assert.equal(a('255 in hex'), '0xff'); assert.equal(a('#f80'), '#ff8800');
    assert.equal(a('days until dec 25'), '5 days'); assert.equal(a('firefox'), undefined); assert.equal(a('2+'), undefined); assert.equal(convert(1, 'kg', 'm'), null); assert.match(a('9am utc in ist'), /14:30/);
});
test('later sentences', () => {
    const now = new Date(2026, 11, 30, 10, 0), p = t => parseLater(t, now), at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime();
    assert.deepEqual(p('25m'), {kind: 'timer', seconds: 1500, title: ''}); assert.deepEqual(p('1h30 pasta'), {kind: 'timer', seconds: 5400, title: 'pasta'}); assert.equal(p('start a 2 hour timer').seconds, 7200);
    assert.deepEqual(p('tom 9 invoice'), {kind: 'reminder', at: at(31, 9), title: 'invoice'}); assert.equal(p('remind me at 4pm to call Alex').at, at(30, 16)); assert.equal(p('fri 10 standup').at, at(32, 10));
    assert.equal(p('in 20 call Alex').at, now.getTime() + 12e5); assert.equal(p('jan 15 dentist').at, new Date(2027, 0, 15, 9).getTime()); assert.equal(p('every friday 16h timesheet').repeat, 'week');
    assert.deepEqual(p('rewrite it in Rust #acme'), {kind: 'idea', title: 'rewrite it in Rust', needsTime: undefined, project: 'acme'}); assert.equal(p('buy 2 monitors').kind, 'idea');
    assert.equal(new Date(nextRepeat(new Date(2027, 0, 1, 9).getTime(), 'weekday')).getDay(), 1); assert.equal(countdown(61e3), '1:01');
});
test('symbols map to icons', () => { assert.equal(iconName('bell.fill'), iconName('bell')); assert.equal(iconName('speaker.wave.2.fill'), 'audio-volume-medium-symbolic'); assert.equal(iconName('firefox'), 'firefox'); });

test('dock choices for windows and profiles', async () => {
    const D = await import('../extension/lib/dock.js'), o = d => D.dockOptions({gnome: {dock: d}});
    assert.deepEqual([o({style: 'bar'}).marks, o({style: 'bar'}).click, o({style: 'bar'}).profiles], ['dots', 'show', 'menu']); assert.equal(o({style: 'bar', chromeProfiles: 'icons'}).profiles, 'icons'); assert.equal(o({style: 'bottom', chromeProfiles: 'icons'}).profiles, 'menu'); assert.equal(o({style: 'bar', windowMarks: 'x'}).marks, 'dots');
    assert.equal(D.dockSettings(o({style: 'bottom', windowClick: 'next'}))['click-action'][1], 'cycle-windows'); assert.equal(D.dockSettings(o({style: 'bar'}))['click-action'], undefined); assert.equal(D.dockSettings(o({style: 'ubuntu'})), null);
    const list = D.parseProfiles(JSON.stringify({profile: {profiles_order: ['Profile 2', 'Default'], info_cache: {Default: {name: 'Work'}, 'Profile 2': {name: 'Home'}, '../x': {name: 'bad'}, '--flag': {name: 'bad'}}}})); assert.deepEqual(list.map(p => [p.dir, p.name]), [['Profile 2', 'Home'], ['Default', 'Work']]); assert.deepEqual(D.parseProfiles('{}'), []);
    const m = D.matchWindows([1, 2, 3], new Set([1]), [{dir: 'old', until: 5}, {dir: 'a', until: 50}], 10); assert.deepEqual(m, {found: [[2, 'a']], pending: []}); assert.deepEqual(D.matchWindows([1], new Set([1]), [{dir: 'a', until: 50}], 10).pending.length, 1);
});

test('search and ask', async () => {
    const K = await import('../extension/lib/ask.js'), cfg = (ask, more = {}) => ({widgets: [{id: 'm', type: 'nowPlaying', position: 'center'}, {id: 'c', type: 'clock', position: 'right'}], gnome: {ask}, ...more});
    assert.equal(K.askOptions({}).style, 'button'); assert.equal(K.askOptions(cfg({style: 'x', start: 'y'})).start, 'last'); assert.deepEqual(K.withAskWidget(cfg({style: 'island'}, {bar: {margin: 6}})).widgets.map(w => [w.id, w.position, w.style?.offsetY]), [['m', 'left', undefined], ['c', 'right', undefined], ['ask', 'center', -6]]); assert.equal(K.withAskWidget(cfg({style: 'search'})).widgets.length, 2); assert.equal(K.withAskWidget(cfg({})).widgets.at(-1).type, 'ask');
    const c = K.askArgs('claude', '/d'), x = K.askArgs('codex', '/d'); assert.equal(c[c.indexOf('--tools') + 1], ''); assert.ok(c.includes('--strict-mcp-config') && c.includes('--no-session-persistence')); assert.equal(x[x.indexOf('--sandbox') + 1], 'read-only'); for (const f of ['shell_tool', 'unified_exec', 'code_mode_host', 'apps', 'plugins', 'hooks']) assert.equal(x[x.indexOf(f) - 1], '--disable'); assert.ok(x.includes('--no-subagents') && x.includes('--ephemeral'));
    const p = K.askPrompt('claude', [{q: 'one', a: 'first'}, {q: 'two', a: ''}]); assert.match(p, /Question: one\n\nAnswer: first/); assert.match(p, /Follow-up question: two$/); assert.match(K.askPrompt('claude', [{q: 'one', a: ''}]), /\n\nQuestion: one$/);
    const r = (e, o) => K.readEvent(e, JSON.stringify(o)); assert.deepEqual(r('claude', {type: 'stream_event', event: {delta: {type: 'text_delta', text: 'hi'}}}), {add: 'hi'}); assert.deepEqual(r('claude', {type: 'result', is_error: true, result: 'Not logged in'}), {done: true, error: 'Not logged in'}); assert.deepEqual(r('codex', {type: 'item.completed', item: {type: 'agent_message', text: 'hi'}}), {add: 'hi\n\n'}); assert.deepEqual(r('codex', {type: 'item.completed', item: {type: 'error', message: 'warning'}}), {}); assert.deepEqual(r('codex', {type: 'turn.failed', error: {message: 'no'}}), {error: 'no'}); assert.deepEqual(K.readEvent('claude', 'noise'), {});
    assert.deepEqual(K.answerBlocks('# Hi\n- **a** <b> `x<y`\n```sh\nls & rm\n```\nend'), [{type: 'text', markup: '<b>Hi</b>\n•  <b>a</b> &lt;b&gt; <tt>x&lt;y</tt>'}, {type: 'code', text: 'ls & rm'}, {type: 'text', markup: 'end'}]); assert.deepEqual(K.answerBlocks('```\nhalf'), [{type: 'code', text: 'half'}]);
});

test('music links and recent songs', async () => {
    const M = await import('../extension/lib/music.js'), id = '37i9dQZF1DXcBWIGoYBM5M', l = t => M.parseLink(t)?.uri; assert.equal(l(` https://open.spotify.com/intl-de/playlist/${id}?si=abc `), `spotify:playlist:${id}`); assert.equal(l(`spotify:album:${id}`), `spotify:album:${id}`); assert.equal(l('https://example.com/mix'), 'https://example.com/mix'); assert.equal(l('file:///home/a/x.mp3'), 'file:///home/a/x.mp3'); for (const bad of ['', 'hello', 'javascript:alert(1)', 'spotify:playlist:../x', `spotify:playlist:${id} --flag`, 'https://localhost', 'ssh://a.b/c']) assert.equal(l(bad), undefined, bad);
    assert.equal(M.songLink(`https://open.spotify.com/track/${id}`), `spotify:track:${id}`); for (const no of ['https://www.youtube.com/watch?v=1', `spotify:playlist:${id}`, 'spotify:ad:000000000000000000000a', '']) assert.equal(M.songLink(no), null);
    assert.deepEqual(M.addRecent([{uri: 'a'}, {uri: 'b'}], {uri: 'b', title: 'new'}, 2), [{uri: 'b', title: 'new'}, {uri: 'a'}]); assert.equal(M.clock(221), '3:41'); assert.equal(M.clock(3725), '1:02:05');
    const w = (music, more) => M.withMusic({gnome: {music}, widgets: [{id: 'm', type: 'nowPlaying', ...more}, {id: 'c', type: 'clock'}]}).widgets.map(x => x.music); assert.deepEqual(w(undefined), ['controls', undefined]); assert.deepEqual(w({style: 'simple'}), [undefined, undefined]); assert.deepEqual(w({style: 'disc'}, {layout: {type: 'text'}}), [undefined, undefined]);
});
