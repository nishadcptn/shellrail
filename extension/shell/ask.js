// The search and ask box, used under the bar's button, in the island and in the command palette.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';
import {Spinner} from 'resource:///org/gnome/shell/ui/animation.js';
import {ENGINES, webSearch, askOptions, askArgs, askPrompt, terminalPrompt, readEvent, answerBlocks} from '../lib/ask.js';
import {textCss, css, parseColor, luminance} from '../lib/style.js';
import {gicon, setCss} from './blocks.js';
import {Emitter, writeFile} from './store.js';
import {readFile} from './providers.js';
import {Box} from './compat.js';

const A = Clutter.ActorAlign, V = Clutter.Orientation.VERTICAL, LIMIT = 180;
/** A program on the PATH, or where Claude and Codex are usually installed. */
const find = name => GLib.find_program_in_path(name) ?? ['.local/bin', '.npm-global/bin', '.bun/bin', '.claude/local'].map(d => `${GLib.get_home_dir()}/${d}/${name}`).concat(`/usr/local/bin/${name}`).find(p => GLib.file_test(p, GLib.FileTest.IS_EXECUTABLE)) ?? null;

/** The conversation. It lives here so an answer keeps coming while the box is closed. Nothing is written to disk but the last choice. */
export class Ask extends Emitter {
    constructor(app) { super(); this.app = app; this.turns = []; this.path = `${app.stateDir}/ask.json`; try { this.last = JSON.parse(readFile(this.path) || '{}').engine; } catch { /* start with the default */ } this.look(); }
    /** Which engines this computer has. */
    look() { this.bins = Object.fromEntries(['claude', 'codex'].map(n => [n, find(n)]).filter(([, p]) => p)); this.engines = ['google', ...Object.keys(this.bins)]; const {start} = askOptions(this.app.config), want = start === 'last' ? this.last : start; this.engine = this.engines.includes(want) ? want : 'google'; }
    name(e) { return e === 'google' ? webSearch(this.app.config)[0] : ENGINES[e]; }
    choose(e) { this.engine = e; if (e !== this.last) { this.last = e; writeFile(this.path, JSON.stringify({engine: e})); } this.emit(); }
    get busy() { return !!this.job; }
    clear() { this.stop(); this.turns = []; this.emit(); }
    web(q) { this.app.openTarget(webSearch(this.app.config)[1] + encodeURIComponent(q)); }
    send(q, follow = false) {
        this.stop(); const {engine} = this, turn = {q, engine, a: '', error: null}; this.turns = follow ? [...this.turns, turn] : [turn]; const job = this.job = {turn, err: ''}, done = error => { if (this.job !== job) return; this.job = null; if (job.timer) GLib.source_remove(job.timer); turn.a = turn.a.trim(); if (!turn.a || error) turn.error = error || job.error || job.err.trim().split('\n').at(-1)?.slice(0, 300) || 'No answer came back.'; this.emit(); };
        try {
            // An empty folder: neither has anything to look at, even by mistake.
            const dir = `${GLib.get_user_runtime_dir()}/shellrail-ask`, bin = this.bins[engine]; GLib.mkdir_with_parents(dir, 0o700); const l = new Gio.SubprocessLauncher({flags: Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE}); l.set_cwd(dir); l.setenv('PATH', `${GLib.path_get_dirname(bin)}:${GLib.getenv('PATH') ?? '/usr/bin:/bin'}`, true);
            const proc = job.proc = l.spawnv([bin, ...askArgs(engine, dir)]), stdin = proc.get_stdin_pipe(); stdin.write_all_async(new TextEncoder().encode(askPrompt(engine, this.turns)), 0, null, (s, r) => { try { s.write_all_finish(r); } catch { /* it ended early; its message says why */ } s.close_async(0, null, null); });
            const lines = (pipe, each, end) => { const s = new Gio.DataInputStream({base_stream: pipe}), next = () => s.read_line_async(0, null, (_s, r) => { let t = null; try { [t] = s.read_line_finish_utf8(r); } catch { /* closed */ } if (t === null) { end?.(); return; } each(t); next(); }); next(); };
            lines(proc.get_stderr_pipe(), t => { job.err = `${job.err}${t}\n`.slice(-2000); });
            lines(proc.get_stdout_pipe(), t => { if (this.job !== job) return; const e = readEvent(engine, t); if (e.error) job.error = e.error; if (e.add) { turn.a += e.add; this.emit(); } if (e.done) done(e.error); }, () => proc.wait_async(null, () => done()));
            job.timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, LIMIT, () => { job.timer = 0; this._end(job); done('It took too long, so it was stopped.'); return GLib.SOURCE_REMOVE; });
        } catch (e) { done(e.message); return; } this.emit();
    }
    _end(job) { job.proc?.send_signal(15); }
    stop() { const j = this.job; if (!j) return; this.job = null; if (j.timer) GLib.source_remove(j.timer); this._end(j); j.turn.a = j.turn.a.trim(); if (!j.turn.a) j.turn.error = 'Stopped.'; this.emit(); }
    /** Carry on in a terminal, as a normal session with its usual permissions. */
    terminal() {
        const engine = this.turns.at(-1)?.engine, bin = this.bins[engine]; if (!bin) return; const term = [['xdg-terminal-exec'], ['ptyxis', '--'], ['gnome-terminal', '--'], ['kgx', '--']].find(([t]) => GLib.find_program_in_path(t)); if (!term) { this.app.notify('No terminal found', 'Install one, such as GNOME Terminal.'); return; }
        const failed = this.turns.at(-1).error && !this.turns.at(-1).a, l = new Gio.SubprocessLauncher({flags: 0}); l.set_cwd(GLib.get_home_dir()); l.setenv('PATH', `${GLib.path_get_dirname(bin)}:${GLib.getenv('PATH') ?? '/usr/bin:/bin'}`, true); try { l.spawnv([...term, bin, ...(failed ? [] : ['--', terminalPrompt(this.turns)])]); } catch (e) { this.app.notify('Can’t open the terminal', e.message); }
    }
    destroy() { const j = this.job; this.job = null; if (j) { if (j.timer) GLib.source_remove(j.timer); this._end(j); } this._l.clear(); }
}

export class AskBox {
    /** `on`: {close, grow, back}. */
    constructor(app, on, {question = null, send = false} = {}) {
        this.app = app; this.ask = app.ask; this.on = on; this.ask.look(); this.actor = new Box({orientation: V, x_expand: true}); this.top = new St.BoxLayout({x_expand: true}); this.icon = new St.Icon({icon_size: 18, y_align: A.CENTER}); this.entry = new St.Entry({can_focus: true, x_expand: true, y_align: A.CENTER}); this.top.add_child(this.icon); this.top.add_child(this.entry); this.actor.add_child(this.top);
        this.chips = new St.BoxLayout({x_expand: true}); this.actor.add_child(this.chips); this.hint = new St.Label({x_expand: true, x_align: A.END, y_align: A.CENTER});
        this.talk = new Box({orientation: V, x_expand: true}); this.scroll = new St.ScrollView({child: this.talk, hscrollbar_policy: St.PolicyType.NEVER, x_expand: true}); this.actor.add_child(this.scroll); this.buttons = new St.BoxLayout({x_expand: true}); this.actor.add_child(this.buttons);
        const text = this.entry.clutter_text; text.connect('activate', () => this.go()); text.connect('key-press-event', (_a, e) => this._key(e)); text.connect('text-changed', () => this._hint());
        const last = this.ask.turns.at(-1); this.entry.text = question ?? last?.q ?? ''; if (question === null && last) text.set_selection(0, -1); this._off = this.ask.listen(() => this._soon()); this.sendNow = send;
    }
    /** Colors come from the popup the box sits in. */
    update(style) { this.style = style; this.ap = this.on.appearance ?? this.app.systemAppearance; const c = parseColor(style.accent ?? '#0a84ff', this.ap); this.accent = css(c); this.onAccent = c && luminance(c) > 0.6 ? '#1c1c1f' : '#ffffff'; setCss(this.actor, `spacing: 12px; ${textCss(style, this.ap)};`); setCss(this.top, 'spacing: 11px; padding: 2px 4px;'); setCss(this.entry, `${textCss({...style, fontSize: 18}, this.ap)}; background-color: transparent; border: none; box-shadow: none; padding: 4px 0; caret-color: ${this.accent};`); this.draw(); if (this.sendNow) { this.sendNow = false; this.go(); } }
    focus() { this.entry.grab_key_focus(); }
    go() { const q = this.entry.text.trim(), {ask} = this; if (!q) return; if (ask.engine === 'google') { this.on.close(); ask.web(q); return; } const follow = this.follow && ask.turns.some(t => t.a); this.follow = false; ask.send(q, follow); }
    _key(e) {
        const k = e.get_key_symbol(); if (k === Clutter.KEY_Tab || k === Clutter.KEY_ISO_Left_Tab) { const {engines, engine} = this.ask, d = k === Clutter.KEY_Tab ? 1 : -1; this.ask.choose(engines[(engines.indexOf(engine) + d + engines.length) % engines.length]); return Clutter.EVENT_STOP; }
        if (k === Clutter.KEY_Escape && this.on.back) { this.on.back(); return Clutter.EVENT_STOP; } if (k === Clutter.KEY_Down) { const b = this.buttons.get_first_child(); if (b?.mapped) { b.grab_key_focus(); return Clutter.EVENT_STOP; } } return Clutter.EVENT_PROPAGATE;
    }
    /** Answers arrive in small pieces; redraw a few times a second. */
    _soon() { if (this._idle) return; this._idle = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 70, () => { this._idle = 0; this.draw(); return GLib.SOURCE_REMOVE; }); }
    _button(label, run, on = false) { const b = new St.Button({label, can_focus: true, track_hover: true, y_align: A.CENTER}), paint = () => b.set_style(`${textCss({...this.style, fontSize: 13, fontWeight: on ? 'bold' : 'medium'}, this.ap)}; padding: 5px 13px; border-radius: 14px; ${on ? `background-color: ${this.accent}; color: ${this.onAccent};` : `background-color: rgba(128,128,128,${b.hover || b.has_key_focus() ? 0.45 : 0.24});`}`); paint(); b.connect('notify::hover', paint); b.connect('key-focus-in', paint); b.connect('key-focus-out', paint); b.connect('clicked', run); return b; }
    _hint() { if (this._dead || !this.style) return; const {ask} = this, web = ask.engine === 'google'; this.hint.text = this.entry.text.trim() ? web ? 'Enter to search' : 'Enter to ask' : ask.engines.length > 1 ? 'Tab to switch' : ''; }
    draw() {
        if (this._dead || !this.style) return; const {ask} = this, web = ask.engine === 'google', key = JSON.stringify([ask.engines, ask.engine, this.accent, ask.busy, ask.turns.length, ask.turns.at(-1)?.error]), small = {...this.style, fontSize: 12};
        this.icon.gicon = gicon(web ? 'magnifyingglass' : 'bundled:spark'); this.entry.hint_text = web ? `Search ${ask.name('google')}` : this.follow ? 'Ask a follow-up' : `Ask ${ask.name(ask.engine)}`; this.entry.get_hint_actor()?.set_style(`${textCss({...this.style, fontSize: 18}, this.ap)};`); if (this.entry.get_hint_actor()) this.entry.get_hint_actor().opacity = 170; setCss(this.hint, textCss(small, this.ap)); this.hint.opacity = 190; this._hint();
        if (key !== this._drawn) { this._drawn = key; const held = this.buttons.get_children().some(b => b.has_key_focus()) || this.chips.get_children().some(b => b.has_key_focus()); if (this.hint.get_parent()) this.chips.remove_child(this.hint); this.chips.destroy_all_children(); setCss(this.chips, 'spacing: 7px;'); for (const e of ask.engines) this.chips.add_child(this._button(ask.name(e), () => { ask.choose(e); this.focus(); }, e === ask.engine)); this.chips.add_child(this.hint); this._actions(); if (held) this.focus(); }
        this._answers(); this.on.grow?.();
    }
    _actions() {
        const {ask} = this, last = ask.turns.at(-1); this.buttons.destroy_all_children(); setCss(this.buttons, 'spacing: 7px;'); this.buttons.visible = !!last; if (!last) return; const add = (t, f) => this.buttons.add_child(this._button(t, f));
        if (ask.busy) { add('Stop', () => ask.stop()); return; } if (last.a) { add('Copy', () => { this.app.copy(last.a); this.on.close(); }); add('Ask a follow-up', () => { this.follow = true; if (ask.engine === 'google') ask.choose(last.engine); this.entry.text = ''; this.draw(); this.focus(); }); } add('Open in terminal', () => { this.on.close(); ask.terminal(); }); add('Clear', () => { this.follow = false; this.entry.text = ''; ask.clear(); this.focus(); });
    }
    _label(parent, i, kind) { let l = parent.get_child_at_index(i); if (l && l._kind !== kind) { while (parent.get_child_at_index(i)) parent.get_child_at_index(i).destroy(); l = null; } if (l) return l; if (kind === 'code') { l = new St.BoxLayout({x_expand: true}); l._text = new St.Label({x_expand: true, y_align: A.CENTER}); l.add_child(l._text); const b = new St.Button({child: new St.Icon({gicon: gicon('doc.on.doc'), icon_size: 14}), can_focus: true, track_hover: true, y_align: A.START, accessible_name: 'Copy this code'}); b.set_style('padding: 3px;'); b.connect('clicked', () => { this.app.copy(l._text.text); b.child.gicon = gicon('checkmark'); }); l.add_child(b); } else { l = new St.Label({x_expand: true}); l._text = l; } l._kind = kind; const t = l._text.clutter_text; t.line_wrap = true; t.line_wrap_mode = Pango.WrapMode.WORD_CHAR; t.ellipsize = Pango.EllipsizeMode.NONE; if (kind === 'text') { t.reactive = true; t.selectable = true; } parent.add_child(l); return l; }
    _answers() {
        const {ask, talk} = this, turns = ask.turns, s = {...this.style, fontSize: 14}; this.scroll.visible = turns.length > 0; setCss(this.scroll, 'max-height: 380px;'); setCss(talk, 'spacing: 10px;'); while (talk.get_n_children() > turns.length) talk.get_last_child().destroy();
        turns.forEach((t, n) => {
            let card = talk.get_child_at_index(n); if (card && card._turn !== t) { card.destroy(); card = null; } if (!card) { card = new Box({orientation: V, x_expand: true}); card._turn = t; talk.insert_child_at_index(card, n); if (n) this._down = card; } const key = `${t.a.length}|${t.error}|${turns.length > 1}|${ask.busy}`; if (card._key === key) return; card._key = key; setCss(card, 'spacing: 9px; padding: 12px 14px; border-radius: 13px; background-color: rgba(128,128,128,0.17);');
            const parts = [...(turns.length > 1 ? [{type: 'q', text: t.q}] : []), ...answerBlocks(t.a), ...(t.error ? [{type: 'error', text: t.error}] : [])]; if (ask.busy && t === turns.at(-1) && !t.a) parts.push({type: 'wait'}); while (card.get_n_children() > parts.length) card.get_last_child().destroy();
            parts.forEach((p, i) => { if (p.type === 'wait') { const at = card.get_child_at_index(i); if (at?._kind === 'wait') return; at?.destroy(); const row = new St.BoxLayout(), spin = new Spinner(16); row._kind = 'wait'; row.set_style('spacing: 9px;'); row.add_child(spin); row.add_child(new St.Label({text: `${ask.name(t.engine)} is thinking…`, y_align: A.CENTER})); card.add_child(row); spin.play(); return; }
                const l = this._label(card, i, p.type), x = l._text; if (p.type === 'text') { x.clutter_text.set_markup(p.markup); if (!x.text) x.text = t.a; } else x.text = p.text; if (p.type === 'code') { setCss(l, `spacing: 8px; padding: 8px 10px; border-radius: 8px; background-color: ${this.ap === 'light' ? '#2b2b30' : 'rgba(0,0,0,0.32)'}; color: #f2f2f2;`); setCss(x, 'font-family: monospace; font-size: 13px; color: #f2f2f2;'); } else setCss(l, `${textCss(p.type === 'q' ? {...s, fontWeight: 'bold'} : s, this.ap)};`); });
        });
        if (this._down) { const c = this._down; this._down = null; GLib.idle_add(GLib.PRIORITY_DEFAULT, () => { if (!this._dead && c.get_parent() === talk && c.has_allocation()) this.scroll.vadjustment.value = c.get_allocation_box().y1; return GLib.SOURCE_REMOVE; }); }
    }
    destroy() { this._dead = true; this._off(); if (this._idle) GLib.source_remove(this._idle); this._idle = 0; }
}

/** The popup under the button, or the island grown from its resting shape. */
export const askSpec = (app, island = false) => ({pin: false, style: {width: island ? 540 : 500, paddingHorizontal: 14, paddingVertical: 14, ...(island ? {background: '#101012', foreground: '#f5f3f7', cornerRadius: 28, borderColor: null} : {cornerRadius: 20})}, ...(island ? {flush: true, appearance: 'dark'} : {}), dismissOnAction: false,
    build: ctx => { const box = new AskBox(app, {close: () => ctx.close(), grow: () => app.popups.place(), appearance: ctx.appearance}); ctx.focus = box.entry; return box; }});
