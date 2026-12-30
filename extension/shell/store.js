// Things the bar remembers: Later's items, agent sessions, keep-awake and downloaded images.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {parseLater, nextRepeat, countdown} from '../lib/later.js';
import {run, readFile} from './providers.js';

export const writeFile = (path, text) => { GLib.mkdir_with_parents(GLib.path_get_dirname(path), 0o700); GLib.file_set_contents_full(path, text, GLib.FileSetContentsFlags.CONSISTENT, 0o600); };
export class Emitter { constructor() { this._l = new Set(); } listen(f) { this._l.add(f); return () => this._l.delete(f); } emit() { for (const f of [...this._l]) f(); } }

export class LaterStore extends Emitter {
    constructor(app) { super(); this.app = app; this.path = `${app.stateDir}/later.json`; this.items = []; this.history = []; try { const d = JSON.parse(readFile(this.path) || '{}'); this.items = Array.isArray(d.items) ? d.items : []; this.history = Array.isArray(d.history) ? d.history : []; } catch (e) { console.error(`[capsule-bar] later.json: ${e.message}`); } this._arm(); }
    get due() { return this.items.filter(i => i.due); }
    next(shows) { return shows === 'icon' ? null : this.items.filter(i => !i.due && i.at && (shows === 'next' || i.kind === 'timer')).sort((a, b) => a.at - b.at)[0] ?? null; }
    _save() { writeFile(this.path, JSON.stringify({items: this.items, history: this.history})); this._arm(); this.emit(); }
    add(text) { const p = parseLater(text, new Date(), this.app.config?.later), i = {id: GLib.uuid_string_random(), ...p}; if (p.kind === 'timer') i.at = Date.now() + p.seconds * 1000; if (!i.title && i.kind !== 'timer') return null; this.items.push(i); this.items.sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity)); this._save(); return i; }
    done(id) { const i = this.items.find(x => x.id === id); if (!i) return; if (i.repeat) { do i.at = nextRepeat(i.at, i.repeat); while (i.at <= Date.now()); i.due = false; } else { this.items = this.items.filter(x => x !== i); const days = this.app.config?.later?.historyDays ?? 30; this.history = [{title: i.title || 'Timer', done: Date.now()}, ...this.history].filter(h => h.done > Date.now() - days * 864e5).slice(0, 200); } this._save(); }
    snooze(id) { const i = this.items.find(x => x.id === id); if (i) { i.at = Date.now() + (this.app.config?.later?.snooze ?? 15) * 60e3; i.due = false; this._save(); } }
    pause(id) { const i = this.items.find(x => x.id === id); if (!i) return; if (i.paused != null) { i.at = Date.now() + i.paused; delete i.paused; } else i.paused = Math.max(0, i.at - Date.now()); this._save(); }
    clear() { this.history = []; this._save(); }
    /** One timer: every second while a countdown shows, else at the next due time. */
    _arm() {
        if (this._t) GLib.source_remove(this._t); this._t = 0; const live = this.items.filter(i => i.at && !i.due && i.paused == null); if (!live.length) return; const next = Math.min(...live.map(i => i.at)) - Date.now(), secs = live.some(i => i.kind === 'timer') && next < 36e5 ? 1 : Math.max(1, Math.min(30, Math.ceil(next / 1000)));
        this._t = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, secs, () => { this._t = 0; const fire = this.items.filter(i => i.at && !i.due && i.paused == null && i.at <= Date.now()); for (const i of fire) { i.due = true; this.app.notify(i.title || 'Timer', i.kind === 'timer' ? 'Time’s up' : 'Reminder'); if (this.app.config?.later?.sounds !== false) global.display.get_sound_player().play_from_theme('complete', 'Later', null); } if (fire.length) this._save(); else { this._arm(); this.emit(); } return GLib.SOURCE_REMOVE; });
    }
    destroy() { if (this._t) GLib.source_remove(this._t); this._t = 0; this._l.clear(); }
}

/** Coding-agent sessions, reported by `capsule-bar --agent ID STATE [TITLE]`, such as from an agent's hooks. */
export class AgentStore extends Emitter {
    constructor(app) { super(); this.app = app; this._m = new Map(); }
    set(id, state, title) { if (!['working', 'waiting', 'done', 'ended'].includes(state)) return false; const was = this._m.get(id); if (state === 'ended') this._m.delete(id); else this._m.set(id, {id, state, title: title || was?.title || id}); if (state === 'waiting' && was?.state !== 'waiting') this.app.notify(title || was?.title || id, 'Waiting for you'); this.emit(); return true; }
    list() { return [...this._m.values()]; }
}

export class KeepAwake {
    constructor(app) { this.app = app; }
    get on() { return !!this._proc; }
    get text() { return !this.on ? 'Off' : this.until ? `${countdown(this.until - Date.now())} left` : 'On'; }
    set(minutes) {
        this._stop(); if (minutes) { try { this._proc = Gio.Subprocess.new(['gnome-session-inhibit', '--inhibit', 'idle:suspend', '--reason', 'Keep Awake', 'sleep', minutes > 0 ? String(minutes * 60) : 'infinity'], Gio.SubprocessFlags.NONE); } catch (e) { this.app.notify('Keep Awake', e.message); return; } this.until = minutes > 0 ? Date.now() + minutes * 60e3 : 0; const p = this._proc; p.wait_async(null, () => { if (this._proc === p) { this._proc = null; this.app.refreshAll(); } }); } this.app.refreshAll();
    }
    _stop() { const p = this._proc; this._proc = null; p?.send_signal(15); }
    destroy() { this._stop(); }
}

/** Local paths and URLs to files the toolkit can draw. */
export class ImageCache {
    constructor(dir) { this.dir = dir; this._busy = new Map(); }
    fetch(src, done) {
        if (src.startsWith('file://')) { try { done(GLib.filename_from_uri(src)[0]); } catch { done(null); } return; } if (src.startsWith('/')) { done(src); return; } if (!/^https?:\/\//.test(src)) { done(null); return; }
        const path = `${this.dir}/${GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256, src, -1)}`; if (GLib.file_test(path, GLib.FileTest.EXISTS)) { done(path); return; } if (this._busy.has(path)) { this._busy.get(path).push(done); return; } this._busy.set(path, [done]); GLib.mkdir_with_parents(this.dir, 0o700);
        run(null, {}, {argv: ['curl', '-fsSL', '--max-time', '15', '--max-filesize', '8000000', '-o', `${path}.part`, '--', src]}).then(r => { if (r.ok) GLib.rename(`${path}.part`, path); const l = this._busy.get(path); this._busy.delete(path); l.forEach(f => f(r.ok ? path : null)); });
    }
}
