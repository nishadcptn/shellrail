// Music: the bar's player, its panel, pinned playlists and recent songs.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';
import {parseLink, songLink, addRecent, musicOptions, clock} from '../lib/music.js';
import {textCss, css, parseColor, luminance} from '../lib/style.js';
import {gicon, setCss} from './blocks.js';
import {Canvas, Slider, paintRing, paintProgress} from './draw.js';
import {Emitter, writeFile} from './store.js';
import {readFile, run} from './providers.js';
import {Box} from './compat.js';

const A = Clutter.ActorAlign, V = Clutter.Orientation.VERTICAL, HEARD = 8;
const box = (vertical, css_, more = {}) => { const b = new Box({...(vertical ? {orientation: V} : {}), ...more}); if (css_) b.set_style(css_); return b; };
const label = (text, style, ap, more = {}) => { const l = new St.Label({text: text ?? '', y_align: A.CENTER, ...more}); l.clutter_text.ellipsize = Pango.EllipsizeMode.END; l.set_style(textCss(style, ap)); return l; };
/** A cover picture, or a note while there is none. */
function cover(app, src, size, radius, wrap = {}) {
    const a = new St.Widget({layout_manager: new Clutter.BinLayout(), y_align: A.CENTER, x_align: A.START, ...wrap}), base = `width: ${size}px; height: ${size}px; border-radius: ${radius}px; background-color: rgba(128,128,128,0.3);`, note = new St.Icon({gicon: gicon('music.note'), icon_size: Math.round(size * 0.5), x_expand: true, y_expand: true, x_align: A.CENTER, y_align: A.CENTER}); let dead = false; a.connect('destroy', () => { dead = true; });
    a.set_style(base); a.add_child(note); if (src) app.images.fetch(src, f => { if (dead || !f) return; note.hide(); a.set_style(`${base} background-image: url("${f.replace(/["\\\n]/g, '')}"); background-size: cover; background-position: center;`); }); return a;
}

/** Playlists and recent songs, kept in a file only this user can read. */
export class Music extends Emitter {
    constructor(app) { super(); this.app = app; this.path = `${app.stateDir}/music.json`; let d = {}; try { d = JSON.parse(readFile(this.path) || '{}'); } catch (e) { console.warn(`[shellrail] music.json: ${e.message}`); } const ok = l => (Array.isArray(l) ? l : []).filter(x => typeof x?.uri === 'string' && parseLink(x.uri)); this.playlists = ok(d.playlists); this.recent = ok(d.recent); }
    get player() { return this.app.hub.get('nowPlaying'); }
    /** Listen for songs only while a music widget and the recent list are on. */
    sync() { this._off?.(); this._off = null; const {config} = this.app; if (musicOptions(config).recent && config.widgets.some(w => w.music)) this._off = this.player.listen(() => this._heard()); else this._forget(); if (!musicOptions(config).recent && this.recent.length) { this.recent = []; this._save(); } }
    _forget() { if (this._timer) GLib.source_remove(this._timer); this._timer = 0; this._hearing = null; }
    /** A song counts once it has played for a few seconds, so skipping through songs doesn't fill the list. */
    _heard() {
        const f = this.player.output.fields, uri = f.playing ? songLink(f.url) : null; if (uri === this._hearing) return; this._forget(); this._hearing = uri; if (!uri) return;
        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, HEARD, () => { this._timer = 0; const n = this.player.output.fields; if (songLink(n.url) === uri) { this.recent = addRecent(this.recent, {uri, title: n.title, artist: n.artist, art: /^(https:|file:)/.test(n.artwork) ? n.artwork : '', app: n.player, entry: n.entry}); this._save(); } return GLib.SOURCE_REMOVE; });
    }
    _save() { writeFile(this.path, JSON.stringify({playlists: this.playlists, recent: this.recent})); this.emit(); }
    clearRecent() { this.recent = []; this._save(); }
    remove(item) { this.playlists = this.playlists.filter(p => p !== item); this._save(); }
    /** Pin a link. Spotify gives a link's name and cover without signing in. Resolves to 'name' when a name is needed. */
    async add(text, name = '') {
        const l = parseLink(text); if (!l) throw new Error('That isn’t a link this can play. In Spotify, choose Share, then Copy link.'); let title = name.trim(), art = '';
        if (l.page) { const r = await run(null, {}, {argv: ['curl', '-fsS', '--max-time', '10', '--max-filesize', '200000', '--proto', '=https', '--', `https://open.spotify.com/oembed?url=${encodeURIComponent(l.page)}`]}); try { const j = JSON.parse(r.stdout); title ||= String(j.title ?? '').slice(0, 120); if (/^https:\/\/[\w.-]+\.(scdn\.co|spotifycdn\.com)\//.test(j.thumbnail_url)) art = j.thumbnail_url; } catch { /* ask for a name */ } }
        if (!title) return 'name'; this.playlists = [...this.playlists.filter(p => p.uri !== l.uri), {uri: l.uri, title, kind: l.kind, art, app: l.app}]; this._save(); return 'added';
    }
    async play(item) {
        const l = parseLink(item.uri); if (!l) return; if (l.app === 'web') { this.app.openTarget(l.uri); return; } const player = l.app === 'spotify' ? 'spotify' : item.app; if (player && player !== 'file' && await this.player.openUri(player, l.uri)) return;
        if (l.app !== 'spotify') { const app = item.entry && Shell.AppSystem.get_default().lookup_app(`${item.entry}.desktop`); try { if (app) { app.get_app_info().launch_uris([l.uri], null); return; } } catch (e) { console.debug(`[shellrail] ${e.message}`); } this.app.openTarget(l.uri); return; }
        // Opening a link starts Spotify but may only show the page, so ask it to play once it's ready.
        this.app.openTarget(l.uri); let tries = 0; if (this._wait) GLib.source_remove(this._wait); this._wait = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, () => { if (this.player.song?.playing || ++tries > 12) { this._wait = 0; return GLib.SOURCE_REMOVE; } if (tries > 1) this.player.openUri('spotify', l.uri).then(ok => { if (ok && this._wait) { GLib.source_remove(this._wait); this._wait = 0; } }); return GLib.SOURCE_CONTINUE; });
    }
    /** Installed music apps, to start one from the panel. */
    apps() { return Shell.AppSystem.get_default().get_installed().filter(i => { const c = (i.get_categories?.() ?? '').split(';'); return i.should_show() && (c.includes('Music') || (c.includes('Audio') && c.includes('Player'))); }).slice(0, 3); }
    destroy() { this._off?.(); this._forget(); if (this._wait) GLib.source_remove(this._wait); this._wait = 0; this._l.clear(); }
}

/** Redraws once a second, only while something that moves is on screen. */
class Ticker { constructor(f) { this.f = f; this.id = 0; } set(on) { if (on === !!this.id) return; if (on) this.id = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => { this.f(); return GLib.SOURCE_CONTINUE; }); else { GLib.source_remove(this.id); this.id = 0; } } }

/** What the bar shows, in the chosen design. */
export class MusicBar {
    constructor(view) {
        this.view = view; this.app = view.app; this.style_ = view.widget.music; this.media = this.app.hub.get('nowPlaying'); this.actor = box(false, null, {y_align: A.CENTER}); this.tick = new Ticker(() => { if (this.move?.mapped) this.move.queue_repaint(); }); this.keep = musicOptions(this.app.config).keep; this.visible = this.keep; view.actor.accessible_name = 'Music';
    }
    _button(icon, name, run_) { const b = new St.Button({child: new St.Icon({gicon: gicon(icon), icon_size: this.size}), can_focus: true, track_hover: true, y_align: A.CENTER, accessible_name: name}), paint = () => b.set_style(`padding: 4px; border-radius: 12px; background-color: ${b.hover ? 'rgba(128,128,128,0.35)' : 'transparent'};`); paint(); b.connect('notify::hover', paint); b.connect('clicked', run_); return b; }
    update(style) {
        const {media, view} = this, f = media.output?.fields ?? {}, on = !!f.title, song = media.song, ap = view.ctx.appearance, accent = parseColor(style.accent ?? this.app.config.tokens?.accent ?? '#0a84ff', ap), track = {r: 128, g: 128, b: 128, a: 0.45}; this.visible = on || this.keep; this.size = (style.iconSize ?? 13) + 1;
        const key = JSON.stringify([on, f.title, f.artist, f.artwork, f.playing, song?.canNext, song?.canPrevious, textCss(style, ap), this.size, accent]); this.tick.set(on && !!f.playing && this.style_ !== 'controls'); if (key === this._key) { this.move?.queue_repaint(); return; } this._key = key; this.actor.destroy_all_children(); this.line?.destroy(); this.line = this.move = null; setCss(this.actor, `${textCss(style, ap)}; spacing: 7px;`);
        const add = a => this.actor.add_child(a), command = c => () => media.command(c), part = () => { const s = media.song; return s?.length ? s.at / s.length : 0; }, toggle = () => this._button(f.playing ? 'pause' : 'play', f.playing ? 'Pause' : 'Play', command('playPause')), text = (t, width, dim) => { const l = label(t, style, ap); l.style += `max-width: ${width}px;`; if (dim) l.opacity = 180; return l; };
        if (!on) { add(new St.Icon({gicon: gicon('music.note'), icon_size: this.size + 1, y_align: A.CENTER})); return; }
        if (this.style_ === 'disc') { const d = Math.min(24, view.bar.height - 20), disc = new St.Widget({layout_manager: new Clutter.BinLayout(), y_align: A.CENTER}); this.move = new Canvas((cr, w, h) => paintRing(cr, w, h, part(), accent, track, 2.5)).size(d, d); disc.add_child(this.move); disc.add_child(cover(this.app, f.artwork, d - 8, d / 2, {x_align: A.CENTER, x_expand: true, y_expand: true})); add(disc); add(toggle()); return; }
        add(cover(this.app, f.artwork, 20, 5)); add(text(f.title, 150)); if (this.style_ === 'controls') { const row = box(false, 'spacing: 1px;', {y_align: A.CENTER}); if (song?.canPrevious) row.add_child(this._button('backward', 'Previous', command('previous'))); row.add_child(toggle()); if (song?.canNext) row.add_child(this._button('forward', 'Next', command('next'))); add(row); return; }
        if (f.artist) add(text(f.artist, 110, true)); add(toggle()); this.line = this.move = new Canvas((cr, w, h) => paintProgress(cr, w, h, part(), accent, track), {x_expand: true, y_expand: true, y_align: A.END}).size(null, 2); view.actor.add_child(this.line); this.line.set_style('height: 2px; margin: 0 12px 1px 12px;');
    }
    popup() { const s = this.style_; return {style: {width: s === 'wide' ? 610 : s === 'disc' ? 420 : 360, cornerRadius: 20}, dismissOnAction: false, build: ctx => new MusicPanel(this.app, ctx, s)}; }
    destroy() { this.tick.set(false); }
}

class MusicPanel {
    constructor(app, ctx, kind) {
        this.app = app; this.ctx = ctx; this.kind = kind; this.music = app.music; this.media = app.hub.get('nowPlaying'); this.tab = app.music.playlists.length || !musicOptions(app.config).recent || !app.music.recent.length ? 'playlists' : 'recent'; this.actor = box(false, kind === 'wide' ? 'spacing: 22px;' : null, {x_expand: true, ...(kind === 'wide' ? {} : {orientation: V})});
        this.now = box(true, null, {x_expand: kind !== 'wide'}); this.lists = box(true, null, {x_expand: true}); this.actor.add_child(this.now); this.actor.add_child(this.lists); this.tick = new Ticker(() => this._time()); this._off = this.music.listen(() => { this._listKey = null; this.draw(); }); this.media.syncPosition(); let n = 0; this.resync = () => { if (++n % 5 === 0) this.media.syncPosition(); };
    }
    update(style) { this.style = style; this.ap = this.ctx.appearance; this.accent = parseColor(style.accent ?? '#0a84ff', this.ap); this.onAccent = this.accent && luminance(this.accent) > 0.6 ? '#1c1c1f' : '#ffffff'; this.draw(); }
    _text(t, size, more = {}, props = {}) { return label(t, {...this.style, fontSize: size, ...more}, this.ap, props); }
    _dim(t, size, props) { const l = this._text(t, size, {}, props); l.opacity = 180; return l; }
    _chip(t, on, run_) { const b = new St.Button({label: t, can_focus: true, track_hover: true, y_align: A.CENTER}), paint = () => b.set_style(`${textCss({...this.style, fontSize: 13, fontWeight: on ? 'bold' : 'medium'}, this.ap)}; padding: 5px 13px; border-radius: 14px; ${on ? `background-color: ${css(this.accent)}; color: ${this.onAccent};` : `background-color: rgba(128,128,128,${b.hover || b.has_key_focus() ? 0.45 : 0.24});`}`); paint(); for (const s of ['notify::hover', 'key-focus-in', 'key-focus-out']) b.connect(s, paint); b.connect('clicked', run_); return b; }
    _icon(name, title, size, run_, {round = 0, lit = false, dim = false} = {}) { const b = new St.Button({child: new St.Icon({gicon: gicon(name), icon_size: size}), can_focus: true, track_hover: true, y_align: A.CENTER, accessible_name: title}), paint = () => { b.set_style(round ? `width: ${round}px; height: ${round}px; border-radius: ${round / 2}px; background-color: ${css(this.accent)}; color: ${this.onAccent};` : `padding: 7px; border-radius: 16px; color: ${css(lit ? this.accent : parseColor(this.style.foreground, this.ap) ?? {r: 255, g: 255, b: 255, a: 1})}; background-color: ${b.hover || b.has_key_focus() ? 'rgba(128,128,128,0.3)' : 'transparent'};`); b.child.opacity = dim && !b.hover ? 170 : 255; }; paint(); for (const s of ['notify::hover', 'key-focus-in', 'key-focus-out']) b.connect(s, paint); b.connect('clicked', run_); return b; }
    draw() {
        if (this._dead || !this.style) return; const {media, music} = this, f = media.output?.fields ?? {}, song = media.song, players = media.players, key = JSON.stringify([f.title, f.artist, f.app, f.artwork, f.playing, song && {...song, at: 0}, players, this.style.foreground, this.ap]);
        if (key !== this._nowKey) { this._nowKey = key; if (!this.slider?.dragging) this._now(f, song, players); else this._nowKey = null; } this._time(); this.tick.set(!!song?.playing);
        const list = JSON.stringify([this.tab, this.adding, this.message, music.playlists, music.recent, songLink(f.url), f.playing, this.ap]); if (list !== this._listKey) { this._listKey = list; this._lists(songLink(f.url), !!f.playing); } this.app.popups.place();
    }
    _now(f, song, players) {
        const {now, media, kind} = this; now.destroy_all_children(); this.slider = this.left = null; setCss(now, `spacing: 12px; ${kind === 'wide' ? 'width: 240px;' : ''} ${textCss(this.style, this.ap)}; margin-bottom: ${kind === 'wide' ? 0 : 14}px;`);
        if (players.length > 1) { const row = box(false, 'spacing: 7px;'); for (const p of players.slice(0, 3)) row.add_child(this._chip(p.title.slice(0, 16), p.current, () => media.pick(p.name))); now.add_child(row); }
        if (!song || !f.title) { const row = box(true, 'spacing: 10px;'); row.add_child(this._text('Nothing is playing', 15, {fontWeight: 'bold'})); const apps = box(kind === 'wide', 'spacing: 7px;'); for (const i of this.music.apps()) apps.add_child(this._chip(`Open ${i.get_name()}`.slice(0, 26), false, () => { this.ctx.close(); this.app.openTarget(i.get_id()); })); row.add_child(apps); now.add_child(row); return; }
        const names = box(true, 'spacing: 2px;', {y_align: A.CENTER, x_expand: true}); names.add_child(this._text(f.title, kind === 'controls' ? 16 : 17, {fontWeight: 'bold'})); if (f.artist) names.add_child(this._dim(f.artist, 13)); if (kind === 'controls' && players.length < 2 && f.app) names.add_child(this._dim(f.app, 12));
        const time = this._timeRow(song), buttons = this._buttons(f, song); if (kind === 'wide') { now.add_child(cover(this.app, f.artwork, 150, 24)); now.add_child(names); if (time) now.add_child(time); now.add_child(buttons); return; }
        const head = box(false, `spacing: ${kind === 'disc' ? 16 : 12}px;`); head.add_child(cover(this.app, f.artwork, kind === 'disc' ? 130 : 76, kind === 'disc' ? 22 : 13)); now.add_child(head); if (kind === 'disc') { const side = box(true, 'spacing: 9px;', {x_expand: true, y_align: A.CENTER}); side.add_child(names); if (time) side.add_child(time); side.add_child(buttons); head.add_child(side); } else { head.add_child(names); if (time) now.add_child(time); now.add_child(buttons); }
    }
    _timeRow(song) {
        if (!song.length) return null; const row = box(false, 'spacing: 9px;', {x_expand: true}); this.left = this._dim('', 12); row.add_child(this.left); this.slider = new Slider({value: 0, onChange: (v, done) => { this.left.text = clock(v * song.length); if (done) this.media.seek(v * song.length); }}); this.slider.colors = {...this.slider.colors, fill: this.accent}; this.slider.reactive = this.slider.can_focus = song.canSeek; this.slider.accessible_name = 'Position'; this.slider.y_align = A.CENTER; row.add_child(this.slider); row.add_child(this._dim(clock(song.length), 12)); return row;
    }
    _buttons(f, song) {
        const {media} = this, row = box(false, `spacing: ${this.kind === 'controls' ? 14 : 6}px;`, {x_align: A.CENTER}), add = (...a) => row.add_child(this._icon(...a)); if (song.shuffle !== null) add('shuffle', `Shuffle ${song.shuffle ? 'on' : 'off'}`, 16, () => media.toggleShuffle(), {lit: song.shuffle, dim: !song.shuffle}); if (song.canPrevious) add('backward', 'Previous', 18, () => media.command('previous')); add(f.playing ? 'pause' : 'play', f.playing ? 'Pause' : 'Play', 18, () => media.command('playPause'), {round: 40}); if (song.canNext) add('forward', 'Next', 18, () => media.command('next'));
        if (song.loop !== null) add(song.loop === 'Track' ? 'repeat.1' : 'repeat', `Repeat ${{None: 'off', Playlist: 'all', Track: 'this song'}[song.loop] ?? ''}`, 16, () => media.nextLoop(), {lit: song.loop !== 'None', dim: song.loop === 'None'}); return row;
    }
    _time() { this.resync(); const s = this.media.song; if (!s || !this.slider || this.slider.dragging) return; this.slider.setValue(s.length ? s.at / s.length : 0); this.left.text = clock(s.at); }
    _row(item, small, {playing = false, remove = null} = {}) {
        const row = box(false, null, {track_hover: true, reactive: true, x_expand: true}), b = new St.Button({can_focus: true, x_expand: true, accessible_name: item.title}), inner = box(false, 'spacing: 11px;', {x_expand: true}), names = box(true, null, {y_align: A.CENTER, x_expand: true}); inner.add_child(cover(this.app, item.art, 32, 6)); names.add_child(this._text(item.title, 14, {fontWeight: 'medium'})); if (small) names.add_child(this._dim(small, 12)); inner.add_child(names); const icon = new St.Icon({gicon: gicon(playing ? 'pause' : 'play'), icon_size: 15, y_align: A.CENTER, opacity: 190}); inner.add_child(icon); b.set_child(inner);
        b.connect('clicked', () => playing ? this.media.command('playPause') : this.music.play(item)); row.add_child(b); const x = remove && this._icon('xmark', `Remove ${item.title}`, 13, remove); if (x) { x.opacity = 0; row.add_child(x); } const paint = () => { const on = row.hover || b.has_key_focus() || x?.has_key_focus(); row.set_style(`padding: 5px 7px; border-radius: 10px; background-color: ${on ? 'rgba(128,128,128,0.32)' : playing ? 'rgba(128,128,128,0.2)' : 'transparent'};`); if (x) x.opacity = on ? 255 : 0; }; paint(); row.connect('notify::hover', paint); for (const a of [b, x].filter(Boolean)) for (const s of ['key-focus-in', 'key-focus-out']) a.connect(s, paint); return row;
    }
    /** Playlists as pictures, four to a row. */
    _tiles(items) {
        const all = box(true, 'spacing: 10px;'); let row = null; items.forEach((p, i) => { if (i % 4 === 0) { row = box(false, 'spacing: 12px;'); all.add_child(row); } const cell = new St.Widget({layout_manager: new Clutter.BinLayout(), reactive: true, track_hover: true}), b = new St.Button({can_focus: true, accessible_name: p.title}), inner = box(true, 'spacing: 5px; width: 88px;'), name = this._text(p.title, 12, {fontWeight: 'medium'}); inner.add_child(cover(this.app, p.art, 88, 14)); inner.add_child(name); b.set_child(inner); b.connect('clicked', () => this.music.play(p)); cell.add_child(b);
            const x = new St.Button({child: new St.Icon({gicon: gicon('xmark'), icon_size: 11}), can_focus: true, x_align: A.END, y_align: A.START, x_expand: true, y_expand: true, accessible_name: `Remove ${p.title}`, opacity: 0}); x.set_style('padding: 5px; margin: 4px; border-radius: 11px; background-color: rgba(0,0,0,0.75); color: #ffffff;'); x.connect('clicked', () => this.music.remove(p)); const paint = () => { x.opacity = cell.hover || x.has_key_focus() ? 255 : 0; b.opacity = cell.hover || b.has_key_focus() ? 215 : 255; }; cell.connect('notify::hover', paint); for (const a of [b, x]) for (const s of ['key-focus-in', 'key-focus-out']) a.connect(s, paint); cell.add_child(x); row.add_child(cell); }); return all;
    }
    _scroll(child, height) { const s = new St.ScrollView({child, hscrollbar_policy: St.PolicyType.NEVER, x_expand: true}); s.set_style(`max-height: ${height}px;`); return s; }
    _lists(current, playing) {
        const {lists, music, kind} = this, text = this.entry?.text ?? '', typing = this.entry?.clutter_text.has_key_focus(); lists.destroy_all_children(); this.entry = null; setCss(lists, `spacing: 8px; ${textCss(this.style, this.ap)};`); const recentOn = musicOptions(this.app.config).recent, wide = kind === 'wide';
        const add = () => this._chip(this.adding ? 'Cancel' : '+ Add', false, () => { this.adding = !this.adding; this.message = ''; this.named = null; if (this.adding) this._paste(); this.draw(); this.entry?.grab_key_focus(); }), clear = () => this._chip('Clear', false, () => music.clearRecent()), gap = () => new St.Widget({x_expand: true});
        const pins = () => { const out = []; if (this.adding) out.push(this._adder(text)); if (!music.playlists.length && !this.adding) out.push(this._note('Add a playlist: in Spotify, choose Share, then Copy link.')); else if (kind === 'disc') out.push(this._scroll(this._tiles(music.playlists), 250)); else { const b = box(true, 'spacing: 1px;', {x_expand: true}); music.playlists.forEach(p => b.add_child(this._row(p, p.kind, {remove: () => music.remove(p)}))); out.push(this._scroll(b, wide ? 144 : 240)); } return out; };
        const songs = () => { if (!music.recent.length) return [this._note('Songs show up here as you listen.')]; const b = box(true, 'spacing: 1px;', {x_expand: true}); music.recent.forEach(s => b.add_child(this._row(s, s.artist, {playing: playing && s.uri === current}))); return [this._scroll(b, wide ? 144 : 240)]; };
        const head = (...a) => { const r = box(false, 'spacing: 7px;', {x_expand: true}); a.forEach(x => r.add_child(x)); lists.add_child(r); };
        if (wide) { head(this._text('Playlists', 14, {fontWeight: 'bold'}), gap(), add()); pins().forEach(x => lists.add_child(x)); if (recentOn) { head(this._text('Recent', 14, {fontWeight: 'bold'}), gap(), ...(music.recent.length ? [clear()] : [])); songs().forEach(x => lists.add_child(x)); } }
        else { const tab = (id, t) => this._chip(t, this.tab === id, () => { this.tab = id; this.adding = false; this.message = ''; this.draw(); }), pinned = this.tab === 'playlists' || !recentOn; head(tab('playlists', 'Playlists'), ...(recentOn ? [tab('recent', 'Recent')] : []), gap(), ...(pinned ? [add()] : music.recent.length ? [clear()] : [])); (pinned ? pins() : songs()).forEach(x => lists.add_child(x)); }
        if (typing) this.entry?.grab_key_focus();
    }
    _note(t) { const l = this._dim(t, 13, {x_expand: true}); l.clutter_text.line_wrap = true; l.clutter_text.ellipsize = Pango.EllipsizeMode.NONE; return l; }
    /** If a link was just copied, it's filled in. */
    _paste() { St.Clipboard.get_default().get_text(St.ClipboardType.CLIPBOARD, (_c, t) => { if (!this._dead && this.entry && !this.entry.text && parseLink(t)?.app === 'spotify') { this.entry.text = t.trim(); this.entry.clutter_text.set_selection(0, -1); } }); }
    _adder(text) {
        const b = box(true, 'spacing: 6px;', {x_expand: true}), e = this.entry = new St.Entry({hint_text: this.named ? 'Give it a name' : 'Paste a link, then press Enter', can_focus: true, x_expand: true}); e.text = text; e.set_style(`${textCss({...this.style, fontSize: 14}, this.ap)}; padding: 8px 12px; border-radius: 12px; border: none; background-color: rgba(128,128,128,0.2); caret-color: ${css(this.accent)};`); e.clutter_text.connect('activate', () => this._add(e.text)); b.add_child(e); if (this.message) b.add_child(this._note(this.message)); return b;
    }
    async _add(text) {
        if (!text.trim() || this._saving) return; this._saving = true; let message = '', done = false; try { const r = this.named ? await this.music.add(this.named, text) : await this.music.add(text); if (r === 'name') { this.named = text; message = 'Its name couldn’t be looked up, so type one.'; } else done = true; } catch (e) { message = e.message; } this._saving = false; if (this._dead) return;
        this.message = message; if (done) { this.adding = false; this.named = null; } if ((done || this.named) && this.entry) this.entry.text = ''; this._listKey = null; this.draw(); if (!done) this.entry?.grab_key_focus();
    }
    destroy() { this._dead = true; this._off(); this.tick.set(false); }
}
