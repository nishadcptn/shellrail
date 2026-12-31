// The built-in detail popups. Most are layouts in the same blocks a configuration uses, so every theme styles them.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Volume from 'resource:///org/gnome/shell/ui/status/volume.js';
import * as SystemActions from 'resource:///org/gnome/shell/misc/systemActions.js';
import {createNode, setCss, symbolIcon} from './blocks.js';
import {setVolume, run} from './providers.js';
import {formatDate, isoWeek} from '../lib/dateformat.js';
import {textCss, css, parseColor, inherited} from '../lib/style.js';
import {percent} from '../lib/format.js';
import {Box, brightness} from './compat.js';

const A = Clutter.ActorAlign, V = Clutter.Orientation.VERTICAL;
const T = (text, role, style, more) => ({type: 'text', text, role, style, ...more}), F = (field, role, style, more) => ({type: 'field', field, role, style, ...more});
const S = (name, style) => ({type: 'symbol', name, style}), R = (children, more) => ({type: 'row', children, ...more}), C = (children, more) => ({type: 'column', children, ...more}), D = {type: 'divider'};
const BIG = {fontSize: 28, fontWeight: 'bold'}, END = {alignment: 'trailing'};
const kv = (k, field, more) => R([T(k, 'key', {fontSize: 12}), F(field, 'value', {fontSize: 12}, END)], more);
const link = (icon, text, open) => R([S(icon, {foreground: '@accent'}), T(text, null, {foreground: '@accent', fontWeight: 'medium'}, {fitWidth: true})], {open, alignment: 'leading'});
/** Links use the theme's accent. */
const accent = (b, color) => JSON.parse(JSON.stringify(b, (_k, v) => v === '@accent' ? color : v));

const FIT = {alignment: 'trailing', fitWidth: true};
const LAYOUTS = {
    system: () => C([
        R([C([R([S('cpu'), T('CPU', 'key')]), F('cpu', 'value', BIG), {type: 'graph', source: 'cpu', height: 28}, kv('User', 'user'), kv('System', 'system'), kv('Load', 'load'), kv('Heat', 'thermal')], {style: {width: 156}}),
            C([R([S('memorychip'), T('Memory', 'key')]), F('memory', 'value', BIG), {type: 'graph', source: 'memory', height: 28}, kv('Used', 'usedMemory'), kv('Cached', 'cached'), kv('Swap', 'swap'), kv('Pressure', 'pressure')], {style: {width: 156}})], {style: {spacing: 16}}), D,
        R([T('Apps', 'heading', {fontSize: 12}), T('Memory', 'key', {fontSize: 12, width: 64}, FIT), T('CPU', 'key', {fontSize: 12, width: 46}, FIT), T('', null, {width: 12})]),
        {type: 'list', source: 'processes', row: R([F('name', 'value'), F('memory', 'value', {fontSize: 12, width: 64}, FIT), F('cpu', 'value', {fontSize: 12, width: 46}, FIT), {type: 'symbol', name: 'xmark', quitField: 'pid', style: {opacity: 0.5, iconSize: 12, states: {hover: {opacity: 1}}}}])}, D,
        R([T('Up', 'secondary', {fontSize: 12}, {fitWidth: true}), F('uptime', 'secondary', {fontSize: 12}), {...link('arrow.up.right', 'System Monitor', 'org.gnome.SystemMonitor.desktop'), alignment: 'trailing'}])]),
    network: () => C([
        R([C([R([S('arrow.down'), T('Download', 'key')]), F('download', 'value', {fontSize: 18, fontWeight: 'bold'})]), C([R([S('arrow.up'), T('Upload', 'key')]), F('upload', 'value', {fontSize: 18, fontWeight: 'bold'})])]),
        {type: 'graph', source: 'download', mirrorSource: 'upload', height: 56}, D, T('Interfaces', 'heading', {fontSize: 12}),
        {type: 'list', source: 'interfaces', row: R([{type: 'symbol', source: 'icon'}, F('name', 'value'), F('download', 'secondary', {fontSize: 12}, END), F('upload', 'secondary', {fontSize: 12, width: 84}, {})])}, D, link('network', 'Network settings', 'settings:network')]),
    disk: () => C([R([S('internaldrive'), F('name', 'heading'), F('type', 'secondary', null, END)]), F('percent', 'value', BIG), {type: 'progress', source: 'used', height: 4}, kv('Used', 'used'), kv('Free', 'free'), kv('Capacity', 'total'),
        C([D, T('Other volumes', 'heading', {fontSize: 12}), {type: 'list', source: 'volumes', row: C([R([S('externaldrive'), F('name', 'value'), F('free', 'secondary', {fontSize: 12}, END), {type: 'symbol', name: 'eject', native: {eject: true}, onClickField: 'eject', hideWhenEmpty: 'eject'}]), {type: 'progress', source: 'used', height: 3}])}], {hideWhenEmpty: 'volumes', style: {spacing: 10}}), D, link('gear', 'Disk usage', 'org.gnome.baobab.desktop')]),
    battery: () => C([R([{type: 'battery', style: {iconSize: 26}}, C([F('percent', 'value', BIG), F('source', 'secondary', {fontSize: 12})]), C([F('watts', null, {foreground: '@accent', fontWeight: 'semibold'}, {hideWhenEmpty: 'watts', alignment: 'trailing'}), F('direction', 'secondary', {fontSize: 12}, {hideWhenEmpty: 'watts', alignment: 'trailing'})])], {style: {spacing: 12}}),
        C([T('Charge history · 24h', 'secondary', {fontSize: 12}), {type: 'graph', source: 'history', height: 64, fill: true}], {hideWhenEmpty: 'hasHistory'}),
        R([F('timeLabel', 'key', {fontSize: 12}), F('time', 'value', {fontSize: 12}, END)], {hideWhenEmpty: 'time'}), kv('Battery health', 'capacity', {hideWhenEmpty: 'capacity'}), D, R([link('battery.100', 'Power settings', 'settings:power'), F('cycles', 'secondary', {fontSize: 12}, {alignment: 'trailing', hideWhenEmpty: 'cycles'})])]),
    calendar: () => C([C([R([F('heading', null, {foreground: '@accent', fontSize: 11, fontWeight: 'bold'}, {fitWidth: true}), F('countdown', 'secondary', {fontSize: 12})]), F('title', 'heading', {fontSize: 18, fontWeight: 'bold'}), F('time', 'secondary')], {hideWhen: {field: 'phase', equals: 'none'}}), F('empty', 'secondary', null, {hideWhenEmpty: 'empty'}), {type: 'progress', source: 'remaining', height: 3, showWhen: {field: 'phase', equals: 'live'}},
        T('TODAY', 'secondary', {fontSize: 11, fontWeight: 'bold'}, {hideWhenEmpty: 'hasAgenda'}), {type: 'list', source: 'agenda', row: R([F('time', 'secondary', {width: 60}), F('title', 'value')]), style: {spacing: 9}}, D, link('calendar', 'Open Calendar', 'org.gnome.Calendar.desktop')]),
    nowPlaying: () => C([R([{type: 'image', source: 'artwork', style: {width: 64, height: 64, cornerRadius: 10}}, C([F('title', 'heading', {fontSize: 15}), F('artist', 'secondary', null, {hideWhenEmpty: 'artist'}), F('app', 'secondary', {fontSize: 11})])], {style: {spacing: 12}}),
        R([{type: 'symbol', name: 'backward', nowPlayingCommand: 'previous', style: {iconSize: 18}}, {type: 'symbol', source: 'playIcon', nowPlayingCommand: 'playPause', style: {iconSize: 24}}, {type: 'symbol', name: 'forward', nowPlayingCommand: 'next', style: {iconSize: 18}}], {alignment: 'center', style: {spacing: 26}})]),
    wifi: () => C([R([S('wifi'), F('text', 'heading')]), {type: 'list', source: 'networks', row: networkRow}, D, link('network', 'Network settings', 'settings:wifi')]),
    bluetooth: () => C([R([S('bluetooth'), T('Bluetooth', 'heading'), F('summary', 'secondary', {fontSize: 12}, END)]), {type: 'list', source: 'devices', row: deviceRow}, D, link('gear', 'Bluetooth settings', 'settings:bluetooth')]),
};
const networkRow = R([{type: 'symbol', name: 'checkmark', hideWhenEmpty: 'current'}, F('name', 'value'), {type: 'symbol', name: 'lock', hideWhenEmpty: 'secured', style: {opacity: 0.6, iconSize: 11}}], {native: {join: true}, onClickField: 'name', style: {paddingVertical: 4, paddingHorizontal: 6, cornerRadius: 6, hoverBackground: '#80808030'}});
const deviceRow = R([{type: 'symbol', source: 'icon'}, F('name', 'value'), F('battery', 'secondary', {fontSize: 12}, {hideWhenEmpty: 'battery', alignment: 'trailing'}), {type: 'symbol', name: 'checkmark', hideWhenEmpty: 'connected'}], {native: {device: true}, onClickField: 'name', style: {paddingVertical: 4, paddingHorizontal: 6, cornerRadius: 6, hoverBackground: '#80808030'}});

/** The popup a widget opens by itself, or null. */
export function detailsFor(view) {
    const w = view.widget, type = view.providerType ?? w.type, {app} = view, cfg = app.config, color = cfg.popupDefaults?.accent ?? cfg.defaults?.accent ?? '#0a84ff';
    if (type === 'clock') return {style: {width: 316}, build: ctx => new CalendarPanel(ctx, w), views: {notifications: ctx => new NotificationsPanel(ctx)}, titles: {notifications: 'Notifications'}};
    if (type === 'audio' || type === 'microphone') return {style: {width: 330}, build: ctx => new SoundPanel(ctx)};
    if (!LAYOUTS[type]) return null;
    const spec = {style: {width: type === 'system' ? 360 : 330}, dismissOnAction: false, layout: accent(LAYOUTS[type](), color)};
    if (type === 'system') { const p = view.provider; p.detailed = true; p._sample?.(); p.config.interval > 3 && p.refresh(); spec.onDestroy = () => { p.detailed = false; }; }
    if (type === 'battery') view.provider.loadHistory?.();
    return spec;
}

/** Small helpers shared by the hand-built panels. */
class Custom {
    constructor(ctx) { this.ctx = ctx; this.nodes = []; this.timers = []; this.signals = []; this.actor = new Box({orientation: V, x_expand: true, style: 'spacing: 12px;'}); this.data = {fields: {}, values: {}, lists: {}}; this.inner = {...ctx, output: () => this.data, perform: a => this.act(a) || ctx.perform(a)}; }
    act() { return false; }
    block(b, row = null, parent = this.actor) { const n = createNode(this.inner, b, row); this.nodes.push(n); parent.add_child(n.actor); return n; }
    update(style) { this.style = style; this.refresh?.(); this.nodes = this.nodes.filter(n => !n._gone); this.nodes.forEach(n => n.update(style)); }
    on(o, ...a) { this.signals.push([o, o.connect(...a)]); }
    destroy() { this.timers.forEach(t => GLib.source_remove(t)); this.signals.forEach(([o, i]) => { try { o.disconnect(i); } catch { /* gone */ } }); }
}

class CalendarPanel extends Custom {
    constructor(ctx, widget) {
        super(ctx); this.widget = widget; this.month = 0; const row = (...b) => R(b);
        this.block(C([F('time', 'time', {fontSize: 30, fontWeight: 'bold'}), F('date', 'secondary')], {style: {spacing: 0}})); this.block(D);
        this.block(row(F('month', 'heading'), {type: 'symbol', name: 'chevron.left', native: {month: -1}, onClick: '-', alignment: 'trailing'}, {type: 'symbol', name: 'chevron.right', native: {month: 1}, onClick: '+', style: {paddingLeading: 14}}));
        this.grid = new St.Widget({layout_manager: new Clutter.GridLayout({column_homogeneous: true, row_spacing: 2}), x_expand: true}); this.actor.add_child(this.grid); this.block(D);
        this.block(row(T('Today', null, null, {native: {month: 0}, onClick: '0', fitWidth: true}), {...R([S('bell'), F('notes', null, null, {fitWidth: true})], {native: {notifications: true}, onClick: 'n'}), alignment: 'trailing'}, {...R([S('arrow.up.right'), T('Calendar', null, null, {fitWidth: true})], {open: 'org.gnome.Calendar.desktop'}), alignment: 'trailing'}));
        this.timers.push(GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => { if (this.style) this.update(this.style); return GLib.SOURCE_CONTINUE; }));
        this.actor.reactive = true; this.actor.connect('scroll-event', (_a, e) => { const d = e.get_scroll_direction(); if (d === Clutter.ScrollDirection.UP || d === Clutter.ScrollDirection.DOWN) this.go(d === Clutter.ScrollDirection.UP ? -1 : 1); return Clutter.EVENT_STOP; });
    }
    act(a) { if (!a.native) return false; if (a.native.notifications) this.ctx.openView('notifications'); else this.go(a.native.month); return true; }
    go(d) { this.month = d === 0 ? 0 : this.month + d; this.update(this.style); }
    refresh() {
        const now = new Date(), timeZone = this.widget.timeZone, first = new Date(now.getFullYear(), now.getMonth() + this.month, 1); this.data.fields = {time: formatDate(now, /h|a/.test((this.widget.format ?? '').replace(/'[^']*'/g, '').replace(/[^ha]/g, '')) ? 'h:mm a' : 'HH:mm', {timeZone}), date: formatDate(now, 'EEEE, d MMMM yyyy', {timeZone}), month: formatDate(first, 'MMMM yyyy'), notes: `Notifications${notifications().length ? ` (${notifications().length})` : ''}`};
        const key = `${first}${now.getDate()}${JSON.stringify(this.style.foreground)}`; if (this._key === key) return; this._key = key; this.grid.destroy_all_children();
        const ap = this.ctx.appearance, base = {...inherited(this.style), fontSize: 13, fontWeight: 'medium'}, dim = {...base, ...(this.ctx.config.roles?.secondary ?? {}), fontSize: 11, foreground: this.ctx.config.tokens?.textMuted ?? base.foreground}, wk = this.widget.weekNumbers ? 1 : 0, start = Shell.util_get_week_start();
        const cell = (text, style, x, y, extra = '') => { const l = new St.Label({text, x_align: A.CENTER, y_align: A.CENTER, x_expand: true}); l.set_style(`${textCss(style, ap)}; width: 28px; height: 22px; padding-top: 6px; text-align: center; border-radius: 14px; ${extra}`); this.grid.layout_manager.attach(l, x, y, 1, 1); };
        for (let i = 0; i < 7; i++) cell(formatDate(new Date(2026, 1, 1 + (i + start) % 7), 'EEEEE'), dim, i + wk, 0);
        const lead = (first.getDay() - start + 7) % 7, days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(), ac = parseColor(this.style.accent, ap) ?? {r: 10, g: 132, b: 255, a: 1};
        for (let d = 1; d <= days; d++) { const i = lead + d - 1, today = this.month === 0 && d === now.getDate(); cell(String(d), today ? {...base, fontWeight: 'bold', foreground: this.style.accentText ?? '#ffffff'} : base, i % 7 + wk, 1 + Math.floor(i / 7), today ? `background-color: ${css(ac)};` : ''); if (wk && (i % 7 === 0 || d === 1)) cell(String(isoWeek(first.getFullYear(), first.getMonth(), d + (start === 0 ? 1 : 0))), dim, 0, 1 + Math.floor(i / 7)); }
        for (let i = Math.floor((lead + days - 1) / 7) + 2; i <= 6; i++) cell('', base, wk, i);
    }
}

/** Everything in GNOME's message tray, newest first. */
export const notifications = () => Main.messageTray.getSources().flatMap(s => s.notifications).sort((a, b) => b.datetime.compare(a.datetime));
const ago = t => { const m = Math.floor(GLib.DateTime.new_now_local().difference(t) / 60e6); return m < 1 ? 'Just now' : m < 60 ? `${m} min ago` : t.to_local().format(m < 720 ? '%H:%M' : '%-d %b, %H:%M'); };
const plain = n => { const t = n.body ?? ''; return (n.useBodyMarkup ? t.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&amp;/g, '&') : t).trim(); };
class NotificationsPanel extends Custom {
    constructor(ctx) {
        super(ctx); this.list = new Box({orientation: V, x_expand: true, style: 'spacing: 8px;'}); this.actor.add_child(this.list); this.block(D);
        this.block({type: 'toggle', title: 'Do Not Disturb', source: 'dnd', set: 'dnd'}); this.block(R([T('Clear All', null, null, {native: {clear: true}, onClick: 'c', fitWidth: true, alignment: 'trailing'})], {hideWhenEmpty: 'any'}));
        const tray = Main.messageTray; tray.connectObject('source-added', (_t, s) => { this._follow(s); this._queue(); }, 'source-removed', () => this._queue(), this); tray.getSources().forEach(s => this._follow(s));
    }
    _follow(s) { s.connectObject('notification-added', () => this._queue(), 'notification-removed', () => this._queue(), this); }
    _queue() { this._idle ||= GLib.idle_add(GLib.PRIORITY_DEFAULT, () => { this._idle = 0; this._drawn = false; this.update(this.style); this.ctx.app.popups.place(); return GLib.SOURCE_REMOVE; }); }
    act(a) { if (a.set === 'dnd') { TILES.doNotDisturb.set(a.value); this.update(this.style); return true; } if (!a.native?.clear) return false; notifications().forEach(n => n.destroy()); return true; }
    refresh() {
        const all = notifications(); this.data = {fields: {any: all.length ? '1' : ''}, values: {dnd: TILES.doNotDisturb.get() ? 1 : 0}, lists: {}}; if (this._drawn) return; this._drawn = true; this.list.destroy_all_children();
        const ap = this.ctx.appearance, base = {...inherited(this.style), fontSize: 13}, dim = {...base, ...(this.ctx.config.roles?.secondary ?? {}), fontSize: 11}, label = (text, style, more = {}) => { const l = new St.Label({text, y_align: A.CENTER, ...more}); l.clutter_text.ellipsize = Pango.EllipsizeMode.END; l.set_style(`${textCss(style, ap)};`); return l; };
        if (!all.length) { this.list.add_child(label('No notifications', {...dim, fontSize: 13}, {x_align: A.CENTER, x_expand: true})); return; }
        const surface = css(parseColor(this.ctx.config.tokens?.surfaceRaised ?? '#80808026', ap) ?? {r: 128, g: 128, b: 128, a: 0.15});
        for (const n of all.slice(0, 30)) {
            const box = new Box({orientation: V, x_expand: true, style: 'spacing: 3px;'}), top = new St.BoxLayout({style: 'spacing: 7px;'}), b = new St.Button({child: box, can_focus: true, track_hover: true, x_expand: true, accessible_name: `${n.source.title}: ${n.title}`}), paint = () => b.set_style(`padding: 10px 12px; border-radius: 12px; text-align: left; background-color: ${surface}; ${b.hover || b.has_key_focus() ? 'box-shadow: inset 0 0 0 100px rgba(128,128,128,0.18);' : ''}`); paint(); for (const e of ['notify::hover', 'key-focus-in', 'key-focus-out']) b.connect(e, paint);
            const icon = n.source.icon ?? n.gicon; if (icon) top.add_child(new St.Icon({gicon: icon, icon_size: 16, y_align: A.CENTER, style: textCss(base, ap)})); top.add_child(label(n.source.title ?? '', dim)); top.add_child(label(ago(n.datetime), dim, {x_expand: true}));
            const x = new St.Button({child: symbolIcon('xmark', 11), can_focus: true, track_hover: true, accessible_name: 'Dismiss', y_align: A.CENTER}), px = () => x.set_style(`padding: 4px; border-radius: 10px; ${textCss(base, ap)}; background-color: ${x.hover || x.has_key_focus() ? 'rgba(128,128,128,0.4)' : 'transparent'};`); px(); for (const e of ['notify::hover', 'key-focus-in', 'key-focus-out']) x.connect(e, px); x.connect('clicked', () => n.destroy()); top.add_child(x);
            box.add_child(top); box.add_child(label(n.title ?? '', {...base, fontWeight: 'bold'}, {x_align: A.START})); const text = plain(n); if (text) { const l = label(text, {...base, fontSize: 12}, {x_align: A.START}); l.clutter_text.line_wrap = true; l.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR; l.set_style(`${l.style} max-height: 52px;`); box.add_child(l); }
            const acts = n.actions ?? []; if (acts.length) { const row = new St.BoxLayout({style: 'spacing: 8px; padding-top: 6px;'}); for (const a of acts.slice(0, 3)) { const c = new St.Button({label: a.label, can_focus: true, track_hover: true, x_expand: true}), pc = () => c.set_style(`padding: 5px 10px; border-radius: 9px; ${textCss({...base, fontSize: 12, fontWeight: 'medium'}, ap)}; background-color: rgba(128,128,128,${c.hover || c.has_key_focus() ? 0.45 : 0.25});`); pc(); for (const e of ['notify::hover', 'key-focus-in', 'key-focus-out']) c.connect(e, pc); c.connect('clicked', () => { this.ctx.close(); a.activate(); }); row.add_child(c); } box.add_child(row); }
            b.connect('clicked', () => { this.ctx.close(); n.activate(); }); this.list.add_child(b); n.acknowledged = true;
        }
    }
    destroy() { super.destroy(); if (this._idle) GLib.source_remove(this._idle); this._idle = 0; Main.messageTray.disconnectObject(this); Main.messageTray.getSources().forEach(s => s.disconnectObject(this)); }
}

const card = (ctx, children, more) => C(children, {style: {background: ctx.config.tokens?.surfaceRaised ?? '#80808026', cornerRadius: 12, paddingHorizontal: 12, paddingVertical: 10, spacing: 8}, ...more});
const extra = new Gio.Settings({schema_id: 'org.gnome.desktop.sound'});
class SoundPanel extends Custom {
    constructor(ctx) {
        super(ctx); this.mixer = Volume.getMixerControl(); this.inner.popupSpacing = 8; this.open = {};
        const dev = (kind, title, icon) => card(ctx, [R([{type: 'symbol', source: `${kind}Icon`, native: {mute: kind}, onClick: 'm'}, T(title, 'heading', {fontSize: 12}), F(`${kind}Name`, 'secondary', {fontSize: 11, maxWidth: 150}, END), {type: 'symbol', name: 'chevron.down', native: {expand: kind}, onClick: 'e'}]), {type: 'slider', title: title, hideTitle: true, source: kind, set: kind, icon},
            {type: 'list', source: `${kind}Devices`, row: R([{type: 'symbol', name: 'checkmark', hideWhenEmpty: 'current'}, F('name', null, {fontSize: 12})], {native: {device: kind}, onClickField: 'name', style: {paddingVertical: 3}})}], {hideWhenEmpty: `${kind}Name`});
        this.block(dev('output', 'Sound', 'speaker.wave.2')); this.block(dev('input', 'Microphone', 'mic'));
        this.block(F('none', 'secondary', null, {hideWhenEmpty: 'none'})); this.media = ctx.app.hub.get('nowPlaying'); this._offMedia = this.media.listen(() => this.style && this.update(this.style));
        this.block(card(ctx, [R([{type: 'image', source: 'artwork', style: {width: 40, height: 40, cornerRadius: 6}}, C([F('title', 'value', {fontSize: 12}), F('artist', 'secondary', {fontSize: 11})]), {type: 'symbol', name: 'backward', nowPlayingCommand: 'previous'}, {type: 'symbol', source: 'playIcon', nowPlayingCommand: 'playPause', style: {iconSize: 18}}, {type: 'symbol', name: 'forward', nowPlayingCommand: 'next'}], {style: {spacing: 10}})], {hideWhenEmpty: 'title'}));
        this.block(card(ctx, [T('Apps', 'heading', {fontSize: 12})], {hideWhenEmpty: 'apps'})); this.appsBox = this.nodes.at(-1); this.apps = new Map(); this.heard = new Map();
        for (const s of ['stream-added', 'stream-removed', 'default-sink-changed', 'default-source-changed', 'active-output-update', 'active-input-update']) this.on(this.mixer, s, () => this.style && this.update(this.style));
        this.outs = ['audio', 'microphone'].map(id => ctx.app.hub.get(id)); this._offs = this.outs.map(p => p.listen(() => this.style && this.update(this.style)));
    }
    _stream(kind) { return kind === 'output' ? this.mixer.get_default_sink() : this.mixer.get_default_source(); }
    act(a) {
        if (a.set) { setVolume(this._stream(a.set), a.value); return true; }
        const n = a.native; if (!n) return false; const s = this._stream(n.mute ?? 'output');
        if (n.mute) s?.change_is_muted(!s.is_muted); else if (n.expand) { this.open[n.expand] = !this.open[n.expand]; this.update(this.style); this.ctx.app.popups.place(); }
        else if (n.device) { const d = this.mixer[n.device === 'output' ? 'lookup_output_id' : 'lookup_input_id'](Number(a.row.id)); if (d) this.mixer[n.device === 'output' ? 'change_output' : 'change_input'](d); } return true;
    }
    _devices(kind) {
        if (!this.open[kind]) return []; const active = this._stream(kind), all = this.mixer[kind === 'output' ? 'get_sinks' : 'get_sources']().filter(s => !/monitor/i.test(s.name ?? '')).map(s => this.mixer.lookup_device_from_stream(s)).filter(Boolean), cur = active && this.mixer.lookup_device_from_stream(active)?.get_id();
        return [...new Map(all.map(d => [d.get_id(), d])).values()].map(d => ({name: [d.get_description(), d.get_origin()].filter(Boolean).join(' – '), id: String(d.get_id()), current: d.get_id() === cur ? 'true' : ''}));
    }
    refresh() {
        const max = this.mixer.get_vol_max_norm(), f = {...this.media.output?.fields}, v = {}, l = {};
        for (const k of ['output', 'input']) { const s = this._stream(k); f[`${k}Name`] = s?.description ?? ''; v[k] = s && !s.is_muted ? s.volume / max : 0; f[`${k}Icon`] = k === 'output' ? !s || s.is_muted ? 'speaker.slash' : 'speaker.wave.2' : !s || s.is_muted ? 'mic.slash' : 'mic'; l[`${k}Devices`] = this._devices(k); }
        f.none = f.outputName || f.inputName ? '' : 'No sound devices'; const inputs = this.mixer.get_sink_inputs().filter(s => !s.is_event_stream); f.apps = inputs.length ? 'true' : ''; this.data = {fields: f, values: v, lists: l};
        // A browser has a stream for each tab, so an app's streams share a row.
        const groups = new Map(); for (const s of inputs) { const k = s.application_id || s.name || String(s.id); groups.set(k, [...(groups.get(k) ?? []), s]); } for (const [key, a] of this.apps) if (!groups.has(key)) { a.node._gone = true; a.row.destroy(); this.apps.delete(key); }
        for (const [s, id] of this.heard) if (!inputs.includes(s)) { s.disconnect(id); this.heard.delete(s); } for (const s of inputs) if (!this.heard.has(s)) this.heard.set(s, s.connect('notify', () => this.style && this.update(this.style)));
        for (const [key, list] of groups) { const had = this.apps.get(key); if (had) had.streams = list; else this._app(key, list, max); }
    }
    /** One app: its icon, which mutes it, its name and its volume. */
    _app(key, streams, max) {
        const s = streams[0], name = s.name || 'App', sys = Shell.AppSystem.get_default(), app = [s.application_id, s.name, s.name?.toLowerCase().replace(/ /g, '-')].filter(Boolean).map(i => sys.lookup_app(`${i}.desktop`) ?? sys.lookup_startup_wmclass(i)).find(Boolean), a = {streams}, top = extra.get_boolean('allow-volume-above-100-percent') ? 1.5 : 1;
        const icon = app?.create_icon_texture(22) ?? new St.Icon({icon_name: s.icon_name || 'audio-x-generic-symbolic', fallback_icon_name: 'audio-x-generic-symbolic', icon_size: 22}), b = new St.Button({child: icon, can_focus: true, track_hover: true, y_align: A.CENTER}), muted = () => a.streams.every(x => x.is_muted), loud = () => Math.max(...a.streams.map(x => x.volume)) / max;
        b.paint = () => { icon.opacity = muted() ? 90 : 255; b.accessible_name = `${muted() ? 'Unmute' : 'Mute'} ${name}`; b.set_style(`padding: 3px; border-radius: 8px; background-color: ${b.hover || b.has_key_focus() ? 'rgba(128,128,128,0.35)' : 'transparent'};`); };
        for (const e of ['notify::hover', 'key-focus-in', 'key-focus-out']) b.connect(e, b.paint); b.connect('clicked', () => { const m = !muted(); a.streams.forEach(x => x.change_is_muted(m)); });
        const ctx = {...this.inner, output: () => ({fields: {name, pct: muted() ? 'Muted' : percent(loud())}, values: {v: muted() ? 0 : loud()}}), perform: x => { if (x.set) a.streams.forEach(y => setVolume(y, x.value)); this.update(this.style); }};
        const node = createNode(ctx, R([F('name', 'value', {fontSize: 12, width: 78}, {fitWidth: true}), {type: 'slider', title: name, hideTitle: true, source: 'v', max: top, set: 'app'}, F('pct', 'secondary', {fontSize: 11, width: 40}, FIT)], {style: {spacing: 8}})), update = node.update.bind(node); node.update = st => { b.paint(); update(st); };
        node.actor.x_expand = true; a.row = new St.BoxLayout({x_expand: true, style: 'spacing: 6px;'}); a.row.add_child(b); a.row.add_child(node.actor); a.node = node; this.appsBox.actor.add_child(a.row); this.apps.set(key, a); this.nodes.push(node);
    }
    destroy() { super.destroy(); for (const [s, id] of this.heard) s.disconnect(id); this.heard.clear(); this._offMedia(); this._offs.forEach(f => f()); }
}

// Quick toggles
const iface = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'}), night = new Gio.Settings({schema_id: 'org.gnome.settings-daemon.plugins.color'}), notes = new Gio.Settings({schema_id: 'org.gnome.desktop.notifications'});
const optional = (id, key) => { const s = Gio.SettingsSchemaSource.get_default().lookup(id, true); return s?.has_key(key) ? new Gio.Settings({schema_id: id}) : null; };
const dock = optional('org.gnome.shell.extensions.dash-to-dock', 'dock-fixed'), files = optional('org.gtk.gtk4.Settings.FileChooser', 'show-hidden');
export const TILES = {
    darkMode: {title: 'Dark Mode', icon: 'circle.lefthalf', group: 'display', get: () => iface.get_string('color-scheme') === 'prefer-dark', set: v => iface.set_string('color-scheme', v ? 'prefer-dark' : 'default')},
    nightShift: {title: 'Night Light', icon: 'moon', group: 'display', get: () => night.get_boolean('night-light-enabled'), set: v => night.set_boolean('night-light-enabled', v)},
    dockAutohide: {title: 'Hide Dock', icon: 'macwindow', group: 'display', ok: () => !!dock, get: () => dock && !dock.get_boolean('dock-fixed'), set: v => dock.set_boolean('dock-fixed', !v)},
    hiddenFiles: {title: 'Hidden Files', icon: 'eye', group: 'display', ok: () => !!files, get: () => files?.get_boolean('show-hidden'), set: v => files.set_boolean('show-hidden', v)},
    doNotDisturb: {title: 'Do Not Disturb', icon: 'bell.slash', group: 'tools', get: () => !notes.get_boolean('show-banners'), set: v => notes.set_boolean('show-banners', !v)},
    microphone: {title: 'Mute Mic', icon: 'mic.slash', group: 'tools', get: () => !!Volume.getMixerControl().get_default_source()?.is_muted, set: v => Volume.getMixerControl().get_default_source()?.change_is_muted(v)},
    lockScreen: {title: 'Lock Screen', icon: 'lock', group: 'tools', close: true, run: () => SystemActions.getDefault().activateLockScreen()},
    screenshot: {title: 'Screenshot', icon: 'camera.viewfinder', group: 'tools', close: true, run: () => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => { Main.screenshotUI.open().catch(console.error); return GLib.SOURCE_REMOVE; })},
    colorPicker: {title: 'Color Picker', icon: 'eyedropper', group: 'tools', close: true, run: app => app.pickColor()},
    clearClipboard: {title: 'Clear Clipboard', icon: 'doc.on.clipboard', group: 'tools', run: () => St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, '')},
    hideApps: {title: 'Show Desktop', icon: 'macwindow', group: 'tools', close: true, run: () => global.workspace_manager.get_active_workspace().list_windows().forEach(w => w.can_minimize() && w.minimize())},
    emptyTrash: {title: 'Empty Trash', icon: 'trash', group: 'tools', close: true, run: app => app.confirm('Empty Trash?', 'Everything in the trash is deleted for good.', 'Empty Trash', () => run(null, {}, {argv: ['gio', 'trash', '--empty']}))},
    sleepDisplay: {title: 'Suspend', icon: 'zzz', group: 'tools', close: true, run: () => SystemActions.getDefault().activateSuspend()},
};
const POWER = [['Suspend', 'zzz', 'activateSuspend'], ['Log Out', 'rectangle.portrait.and.arrow.right', 'activateLogout'], ['Restart', 'arrow.clockwise', 'activateRestart'], ['Power Off', 'power', 'activatePowerOff']];
const STANDARD = ['wifi', 'bluetooth', 'keepAwake', 'brightness', 'darkMode', 'nightShift', 'dockAutohide', 'doNotDisturb', 'microphone', 'lockScreen', 'screenshot', 'colorPicker', 'emptyTrash'];

export class QuickTogglesPanel extends Custom {
    constructor(ctx, widget) {
        super(ctx); const tiles = this.tiles = (widget.tiles ?? STANDARD).filter(t => TILES[t] ? TILES[t].ok?.() ?? true : ['wifi', 'bluetooth', 'keepAwake', 'brightness'].includes(t)); this.wifi = ctx.app.hub.get('wifi'); this.bt = ctx.app.hub.get('bluetooth'); this.open = null;
        this._offs = [this.wifi, this.bt].map(p => p.listen(() => this.style && this.update(this.style)));
        const wide = (key, icon, title, list, row) => C([R([this._round(key, icon), C([T(title, 'value'), F(`${key}Text`, 'secondary', {fontSize: 11})], {style: {spacing: 0}, native: {expand: key}, onClick: 'e'}), {type: 'symbol', name: 'chevron.right', native: {expand: key}, onClick: 'e'}], {style: {spacing: 10}}), {type: 'list', source: list, row, maxHeight: 220}], {hideWhenEmpty: `${key}Ok`});
        const conn = []; if (tiles.includes('wifi')) conn.push(wide('wifi', 'wifi', 'Wi-Fi', 'networks', networkRow)); if (tiles.includes('bluetooth')) conn.push(wide('bluetooth', 'bluetooth', 'Bluetooth', 'devices', deviceRow));
        if (tiles.includes('keepAwake')) conn.push(wide('keepAwake', 'cup.and.saucer', 'Keep Awake', 'awake', R([F('name', null, {fontSize: 12})], {native: {awake: true}, onClickField: 'name', style: {paddingVertical: 3, paddingHorizontal: 6, cornerRadius: 6, hoverBackground: '#80808030'}})));
        if (conn.length) this.block(card(ctx, conn));
        const switches = tiles.filter(t => TILES[t]?.group === 'display'), shown = [...(tiles.includes('brightness') && brightness.ok ? [R([S('sun.max'), {type: 'slider', title: 'Brightness', hideTitle: true, source: 'brightness', set: 'brightness'}])] : []), ...switches.map(t => ({type: 'toggle', title: TILES[t].title, source: t, set: t}))]; if (shown.length) this.block(card(ctx, shown));
        const tools = tiles.filter(t => TILES[t]?.group === 'tools'); if (tools.length) { const rows = []; for (let i = 0; i < tools.length; i += 4) rows.push(R(tools.slice(i, i + 4).map(t => C([{...this._round(t, TILES[t].icon), alignment: 'center'}, T(TILES[t].title, 'secondary', {fontSize: 10}, {alignment: 'center'})], {style: {width: 62, spacing: 4}})), {alignment: 'leading'})); this.block(card(ctx, rows)); }
        this.block(R([link('gear', 'Settings', 'settings:'), {...R([S('power'), T('Power', null, null, {fitWidth: true})], {native: {expand: 'power'}, onClick: 'p'}), alignment: 'trailing'}]));
        const shape = {width: 34, height: 34, cornerRadius: 17, paddingHorizontal: 9, paddingVertical: 9, iconSize: 16, background: ctx.config.tokens?.track ?? '#80808040', hoverBackground: '#80808070'};
        this.block(card(ctx, [R(POWER.map(([title, icon, run]) => C([{type: 'symbol', name: icon, native: {system: run}, onClick: 's', alignment: 'center', style: {...shape, ...(run === 'activatePowerOff' ? {background: '#d93a3a', foreground: '#ffffff', hoverBackground: '#ef5350'} : {})}}, T(title, 'secondary', {fontSize: 10}, {alignment: 'center'})], {native: {system: run}, onClick: 's', style: {width: 62, spacing: 4}})), {alignment: 'leading'})], {hideWhenEmpty: 'powerOpen'})); if (this.wifi.scan) this.wifi.scan();
    }
    _round(key, icon) { const shape = {width: 34, height: 34, cornerRadius: 17, paddingHorizontal: 9, paddingVertical: 9, iconSize: 16}, tok = this.ctx.config.tokens ?? {}; const button = (on, st) => ({type: 'symbol', name: icon, native: {flip: key}, onClick: 'f', style: {...shape, ...st}, ...(on ? {showWhen: {value: key, above: 0.5}} : {hideWhen: {value: key, above: 0.5}})}); return R([button(true, {background: tok.accent ?? '#0a84ff', foreground: this.ctx.config.defaults?.accentText ?? '#ffffff'}), button(false, {background: tok.track ?? '#80808040'})], {fitWidth: true, style: {spacing: 0}}); }
    act(a) {
        const {app} = this.ctx, n = a.native;
        if (a.set) { if (a.set === 'brightness') brightness.value = a.value; else { TILES[a.set].set(a.value); this.update(this.style); } return true; }
        if (!n) return false;
        if (n.expand) { this.open = this.open === n.expand ? null : n.expand; this.update(this.style); app.popups.place(); }
        else if (n.system) { this.ctx.close(); app.system(n.system); }
        else if (n.join) { if (a.row.current) return true; if (a.row.known) this.wifi.join(a.row.name).then(r => r.ok || app.notify(a.row.name, r.stderr.trim())); else { this.ctx.close(); app.openTarget('settings:wifi'); } }
        else if (n.device) this.bt.toggle(a.row); else if (n.awake) { app.awake.set(Number(a.row.minutes)); this.update(this.style); }
        else if (n.flip) { const k = n.flip; if (k === 'wifi') this.wifi.setPower(this.wifi.output?.fields.power !== 'on'); else if (k === 'bluetooth') this.bt.setPower(this.bt.output?.fields.power !== 'on'); else if (k === 'keepAwake') app.awake.set(app.awake.on ? 0 : -1); else { const t = TILES[k]; if (t.close) this.ctx.close(); if (t.run) t.run(app); else t.set(!t.get()); } if (this.style && !TILES[k]?.close) this.update(this.style); }
        return true;
    }
    refresh() {
        const {awake} = this.ctx.app, w = this.wifi.output, b = this.bt.output, f = {wifiOk: w?.fields.present === 'true' ? '1' : '', wifiText: w?.text ?? '', bluetoothOk: b?.fields.present === 'true' ? '1' : '', bluetoothText: b?.fields.summary ?? '', keepAwakeOk: '1', powerOpen: this.open === 'power' ? '1' : '', keepAwakeText: awake.text}, v = {wifi: w?.fields.power === 'on' ? 1 : 0, bluetooth: b?.fields.power === 'on' ? 1 : 0, keepAwake: awake.on ? 1 : 0, brightness: brightness.value};
        for (const t of this.tiles) if (TILES[t]?.get) v[t] = TILES[t].get() ? 1 : 0;
        this.data = {fields: f, values: v, lists: {networks: this.open === 'wifi' ? w?.lists.networks ?? [] : [], devices: this.open === 'bluetooth' ? b?.lists.devices ?? [] : [], awake: this.open === 'keepAwake' ? [['15 minutes', 15], ['1 hour', 60], ['4 hours', 240], ['Until turned off', -1]].map(([name, m]) => ({name, minutes: String(m)})) : []}};
    }
    destroy() { super.destroy(); this._offs.forEach(o => o()); }
}
export {Custom, card, T, F, S, R, C, D};
void setCss;
