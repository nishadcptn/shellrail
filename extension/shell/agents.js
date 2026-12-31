// Claude Code and Codex in the bar: who is working, and what they ask permission for. Only a click here can answer.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';
import {AGENTS, agentOptions, decision, readRequest} from '../lib/agents.js';
import {AgentStore} from './store.js';
import {Panel} from './focus.js';
import {scaleFactor} from './draw.js';
import {Box} from './compat.js';

const A = Clutter.ActorAlign, home = p => { const h = GLib.get_home_dir(); return p === h || p.startsWith(`${h}/`) ? `~${p.slice(h.length)}` : p; };
/** Codex shows nothing in its terminal while it waits for the bar, so it doesn't wait long. */
const CODEX_WAIT = 120;
export class AgentDesk extends AgentStore {
    constructor(app) { super(app); this.requests = []; this.sessions = new Map(); this._n = 0; }
    emit() { this._rev = (this._rev ?? 0) + 1; super.emit(); }
    /** From the hook, with the D-Bus call it waits on. An empty answer means: ask in the terminal. */
    asks(agent, raw, meta, call) {
        const no = () => call.return_value(new GLib.Variant('(s)', [''])); let r = null, j, m = {}; try { j = JSON.parse(raw); r = readRequest(agent, j); m = JSON.parse(meta); } catch { /* not for us */ }
        const {app} = this; if (!r || this.requests.length >= 20 || !agentOptions(app.config).on || !app.bars.some(b => b.actor.visible && b.views.some(v => v.widget.type === 'agents'))) { no(); return; }
        const here = !agentOptions(app.config).always && Array.isArray(m.pids) && m.pids.includes(global.display.focus_window?.get_pid()); if (agent === 'codex' && (here || !r.answerable)) { no(); return; }
        const q = {...r, id: ++this._n, at: Date.now(), call}; this.requests.push(q); this._session(agent, r.session, r.cwd, m.pid, true, j.transcript_path);
        q.watch = Gio.bus_watch_name(Gio.BusType.SESSION, call.get_sender(), 0, null, () => this._drop(q)); if (agent === 'codex') q.timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, CODEX_WAIT, () => { q.timer = 0; this.answer(q, null); return GLib.SOURCE_REMOVE; });
        this.emit(); if (!here) q.note = app.notify(`${AGENTS[agent]} wants to ${r.wants}`, r.cwd ? `In ${home(r.cwd)}` : '', {run: () => this.open(q.id)}); q.note?.connect('destroy', () => { q.note = null; });
    }
    /** A turn started or ended. */
    says(agent, raw, meta) { let j, m; try { j = JSON.parse(raw); m = JSON.parse(meta); } catch { return; } if (!AGENTS[agent] || typeof j?.session_id !== 'string') return; if (j.hook_event_name === 'UserPromptSubmit') this._session(agent, j.session_id, String(j.cwd ?? ''), m.pid, false, j.transcript_path); else this.sessions.delete(`${agent}:${j.session_id}`); this.emit(); }
    _session(agent, id, cwd, pid, keep, file) { const k = `${agent}:${id}`, was = this.sessions.get(k); if (keep && was) return; if (this.sessions.size > 50) this.sessions.clear(); this.sessions.set(k, {agent, id, cwd, pid: Number(pid) || 0, since: Date.now(), file: typeof file === 'string' ? file : ''}); }
    /** Sessions that still run. One that was closed or stopped with Esc doesn't always say so. */
    working() {
        if (this._seen && Date.now() - this._seen.at < 2000 && this._seen.n === this._rev) return this._seen.list;
        for (const [k, s] of this.sessions) { let gone = s.pid && !GLib.file_test(`/proc/${s.pid}`, GLib.FileTest.EXISTS); if (!gone && s.file && s.agent === 'claude') try { const f = Gio.File.new_for_path(s.file), i = f.query_info('standard::size,time::modified', 0, null); if (i.get_modification_date_time().to_unix() * 1000 >= s.since - 1000) { const r = f.read(null), n = i.get_size(); r.seek(Math.max(0, n - 6000), GLib.SeekType.SET, null); const t = new TextDecoder().decode(r.read_bytes(6000, null).toArray()); r.close(null); gone = t.trimEnd().split('\n').slice(-4).some(l => l.includes('[Request interrupted by user')); } } catch { /* moved */ } if (gone) this.sessions.delete(k); }
        const asks = new Set(this.requests.map(r => `${r.agent}:${r.session}`)); const list = [...this.sessions.entries()].filter(([k]) => !asks.has(k)).map(([, s]) => s); this._seen = {at: Date.now(), n: this._rev, list}; return list;
    }
    _drop(q) { const i = this.requests.indexOf(q); if (i < 0) return false; this.requests.splice(i, 1); Gio.bus_unwatch_name(q.watch); if (q.timer) GLib.source_remove(q.timer); q.timer = 0; q.note?.destroy(); this.emit(); return true; }
    /** `yes`: allow once, no, or null to leave it to the terminal. */
    answer(q, yes) { if (yes !== null && !q.answerable) return; if (this._drop(q)) q.call.return_value(new GLib.Variant('(s)', [yes === null ? '' : decision(yes)])); }
    open(id) { const v = this.app.bars.flatMap(b => b.views).find(x => x.widget.type === 'agents' && x.actor.mapped); if (v) this.app.popups.open(v, agentsSpec(this.app, id)); }
    destroy() { [...this.requests].forEach(q => this.answer(q, null)); this.sessions.clear(); this._l.clear(); }
}

export const agentsSpec = (app, id = null) => ({style: {width: 430}, pin: false, build: ctx => new AgentsPanel(ctx, id)});
class AgentsPanel extends Panel {
    constructor(ctx, id) { super(ctx); this.desk = ctx.app.agents; this.id = id ?? (this.desk.requests.length === 1 ? this.desk.requests[0].id : null); this.desk.requests.forEach(r => r.note?.destroy()); this._off = this.desk.listen(() => this._sync()); this.timers.push(GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 20, () => { if (this.id === null) this._draw(); return GLib.SOURCE_CONTINUE; })); this._build(); }
    /** A request that's being read is never swapped for another one: at most it says that it's over. */
    _sync() { if (this._gone) return; if (this.id === null || !this.desk.requests.some(r => r.id === this.id)) this._draw(); }
    _show(id) { this.id = id; this._draw(); }
    _draw() { if (this._wait) GLib.source_remove(this._wait); this._wait = 0; this.paint = []; this.actor.destroy_all_children(); this._build(); if (this.style) this.refresh(); this.ctx.app.popups.current?.actor.grab_key_focus(); this.ctx.app.popups.place(); }
    _build() { const q = this.id === null ? null : this.desk.requests.find(r => r.id === this.id); if (q) this._one(q); else if (this.id !== null) { this.actor.add_child(this.label('Already answered', 'font-weight: bold; font-size: 15px;')); this.actor.add_child(this.label('This request is over. Nothing more to do here.', '')); this.row(this.button('OK', () => this._next())); } else this._all(); }
    _next() { if (this.desk.requests.length) this._show(null); else this.ctx.close(); }
    text(t, more, code) { const l = this.label(t, code ? `${more} font-family: monospace;` : more, {x_expand: true}), c = l.clutter_text; c.set({line_wrap: true, line_wrap_mode: Pango.WrapMode.WORD_CHAR, ellipsize: Pango.EllipsizeMode.NONE}); return l; }
    _one(q) {
        const who = AGENTS[q.agent], bold = 'font-weight: bold; font-size: 15px;'; if (this.desk.requests.length > 1) { const back = new St.Button({label: `‹ All ${this.desk.requests.length} waiting`, can_focus: true, track_hover: true, x_align: A.START}); this.paint.push(() => back.set_style(`${this.c.text}; font-size: 12px;`)); back.connect('clicked', () => this._show(null)); this.actor.add_child(back); }
        this.actor.add_child(this.text(`${who} wants to ${q.wants}`, bold)); if (q.cwd) { const l = this.text(`In ${home(q.cwd)}`, 'font-size: 12px;'); l.opacity = 170; this.actor.add_child(l); }
        const body = new Box({orientation: Clutter.Orientation.VERTICAL, x_expand: true, style: 'spacing: 8px;'}), scroll = new St.ScrollView({hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC, x_expand: true, child: body, style: 'max-height: 300px;'});
        for (const p of q.parts) { if (p.label) { const l = this.label(p.label, 'font-size: 11px;'); l.opacity = 170; body.add_child(l); } const tone = {in: 'rgba(48,160,90,0.24)', out: 'rgba(214,60,60,0.24)'}[p.tone] ?? 'rgba(128,128,128,0.2)', t = this.text(p.text || '(empty)', '', p.code), box = new St.Bin({child: t, x_expand: true, x_align: A.FILL, style: `background-color: ${tone}; border-radius: 8px; padding: 9px 11px;`}); body.add_child(box); }
        if (q.parts.length) this.actor.add_child(scroll); const note = this.text('', 'font-size: 12px;'); note.opacity = 170; this.actor.add_child(note);
        const last = q.agent === 'claude' ? 'You can also answer in the terminal, and an answer there counts first.' : `Codex asks in the terminal if you don’t answer within ${CODEX_WAIT / 60} minutes.`;
        if (!q.answerable) { note.text = `${q.why} Answer it in the terminal.`; this.row(this.button('OK', () => this._next())); return; }
        // Not at once, so that a click or key meant for something else can't allow anything, and not before all of it was on screen.
        const say = yes => { this.id = null; this.desk.answer(q, yes); this._next(); }, allow = this.button('Allow once', () => { if (allow.reactive) say(true); }, () => ({main: true})), deny = this.button('Deny', () => say(false)); this.row(deny, allow); let ready = false, seen = false, dead = false; const adj = scroll.vadjustment;
        const check = () => { if (dead) return; seen ||= adj.page_size > 0 && adj.value + adj.page_size >= adj.upper - 2; const on = ready && seen; allow.reactive = allow.can_focus = on; if (!on) allow.opacity = 110; else if (allow.opacity === 110) allow.opacity = 255; note.text = seen ? `This allows it once. ${last}` : 'Scroll down to read all of it first.'; }; this.paint.push(check); adj.connect('changed', check); adj.connect('notify::value', check); allow.connect('destroy', () => { dead = true; }); this._wait = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 800, () => { this._wait = 0; ready = true; check(); return GLib.SOURCE_REMOVE; });
        if (q.agent === 'codex') { const t = new St.Button({label: 'Answer in the terminal instead', can_focus: true, track_hover: true, x_align: A.CENTER}); this.paint.push(() => t.set_style(`${this.c.text}; font-size: 12px; text-decoration: underline;`)); t.connect('clicked', () => say(null)); this.actor.add_child(t); }
    }
    _all() {
        const {desk} = this, ask = desk.requests, work = desk.working(), more = desk.list(), item = (who, does, sub, end, run) => { const b = new St.Button({can_focus: !!run, reactive: !!run, track_hover: true, x_expand: true}), box = new St.BoxLayout({x_expand: true, style: 'spacing: 10px;'}), col = new Box({orientation: Clutter.Orientation.VERTICAL, x_expand: true}); b.set_child(box); box.add_child(col); col.add_child(this.label(`${who} ${does}`, 'font-weight: bold;')); if (sub) { const l = this.label(sub, 'font-size: 12px;'); l.opacity = 170; l.clutter_text.ellipsize = Pango.EllipsizeMode.MIDDLE; col.add_child(l); } const e = this.label(end, run ? 'font-weight: bold;' : 'font-size: 12px;'); if (!run) e.opacity = 170; box.add_child(e); const paint = () => b.set_style(`padding: 9px 12px; border-radius: 9px; background-color: ${b.hover || b.has_key_focus() ? this.c.over : this.c.card};`); this.paint.push(paint); for (const s of ['notify::hover', 'key-focus-in', 'key-focus-out']) b.connect(s, () => this.c && paint()); if (run) b.connect('clicked', run); this.actor.add_child(b); }, head = t => this.actor.add_child(this.label(t, 'font-weight: bold; font-size: 15px;'));
        if (ask.length) { head(`${ask.length} waiting`); for (const q of ask) item(AGENTS[q.agent], `wants to ${q.wants}`, home(q.cwd), q.answerable ? 'Review' : 'In the terminal', () => this._show(q.id)); }
        if (work.length || more.length) { head('Working'); for (const s of work) { const m = Math.floor((Date.now() - s.since) / 6e4); item(AGENTS[s.agent], '', home(s.cwd), m < 1 ? 'Just started' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`); } for (const a of more) item(a.title, '', '', {working: 'Working', waiting: 'Waiting', done: 'Done'}[a.state]); } if (!ask.length && !work.length && !more.length) { head('Agents'); this.actor.add_child(this.label('Nothing is running.', '')); }
    }
    refresh() { super.refresh(); }
    destroy() { this._gone = true; this._off(); if (this._wait) GLib.source_remove(this._wait); this._wait = 0; super.destroy(); }
}
