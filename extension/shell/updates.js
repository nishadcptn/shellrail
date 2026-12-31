// Tells people about a new version: a dot on the logo menu, a button in the bar, or one notification.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Config from 'resource:///org/gnome/shell/misc/config.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {available, due, hidden, updateOptions, WEEK} from '../lib/updates.js';
import {canUpdate, check, fromApt, installedVersion, readState, saveState, statePath} from '../apps/updater.js';
import {Emitter} from './store.js';
import {watch} from '../watch.js';

export class Updates extends Emitter {
    constructor(app) {
        super(); this.app = app; this.path = app.extension.path; this.running = app.extension.metadata['version-name'] ?? '0.0.0'; this.gnome = Config.PACKAGE_VERSION.split('.')[0]; this._timers = new Set(); this._apt = fromApt(this.path); this._offers = this._apt || canUpdate(this.path);
        const s = readState(); if (s.running !== this.running || s.gnome !== this.gnome) try { saveState({running: this.running, gnome: this.gnome}); } catch (e) { console.warn(`[shellrail] update.json: ${e.message}`); }
        this._watch = [statePath(), `${this.path}/metadata.json`].map(p => { return watch(p, () => this._soon()); }); this._read();
        // Not while the desktop is still starting, then every hour to see whether a day has passed.
        this._after(60, () => this._hour());
    }
    _after(seconds, f) { const id = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, seconds, () => { this._timers.delete(id); f(); return GLib.SOURCE_REMOVE; }); this._timers.add(id); }
    _soon() { if (this._wait) return; this._wait = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => { this._wait = 0; this.sync(); return GLib.SOURCE_REMOVE; }); }
    async _hour() { this._after(3600, () => this._hour()); this.sync(); const o = updateOptions(this.app.config); if (!o.check || !this._offers || !due(this.state, Date.now())) return; try { await check(o.url, this.gnome); } catch (e) { console.debug(`[shellrail] updates: ${e.message}`); } }
    _read() {
        this.state = readState(); const have = installedVersion(this.path); this.pending = have !== '0.0.0' && have !== this.running ? have : null; const r = !this.pending && this._offers && updateOptions(this.app.config).check ? available(this.state, have) : null; this.release = r && !hidden(this.state, r, Date.now()) ? r : null;
    }
    /** Read what's known again, and show it. */
    sync() { if (this._gone) return; this._removed(); const was = `${this.release?.version} ${this.pending}`; this._read(); if (was !== `${this.release?.version} ${this.pending}`) this.emit(); this._tell(); }
    /** apt can delete the files, but only the bar can put GNOME's panel and the original dock back. An update never leaves them missing, so wait and look again. */
    _removed() {
        const gone = () => installedVersion(this.path) === '0.0.0'; if (!this._apt || this._leaving || !gone()) return; this._leaving = true;
        this._after(4, () => { this._leaving = false; if (gone()) Main.extensionManager.disableExtension(this.app.extension.uuid); });
    }
    get tell() { return updateOptions(this.app.config).tell; }
    get dot() { return !!this.release && this.tell !== 'button'; }
    get button() { return !!this.release && this.tell === 'button'; }
    /** One notification for each version, when that's the choice or when there's no logo menu to put a dot on. */
    _tell() {
        const r = this.release; if (!r || this.state.told === r.version || this.tell === 'button') return; const views = this.app.bars.flatMap(b => b.views); if (this.tell === 'dot' && (!views.length || views.some(v => v.widget.type === 'appleMenu' && !v.widget.click))) return;
        this.state = saveState({told: r.version}); this.app.notify(`Shellrail ${r.version} is ready`, 'See what’s new and update', {run: () => this.open(), actions: [['Later', () => this.later()], ['See what’s new', () => this.open()]]});
    }
    later() { if (this.release) { saveState({later: {version: this.release.version, until: Date.now() + WEEK}}); this.sync(); } }
    /** The row for menus, or nothing. */
    rows() { return this.pending ? [{title: 'Log Out to Finish Updating…', icon: 'arrow.down.circle', run: () => this.open()}, null] : this.release ? [{title: `Update to ${this.release.version}…`, icon: 'arrow.down.circle', hot: true, run: () => this.open()}, null] : []; }
    open(page = '') { try { Gio.Subprocess.new(['gjs', '-m', `${this.path}/apps/update.js`, this.app.configPath, page], 0); } catch (e) { this.app.notify('Update', e.message); } }
    destroy() { this._gone = true; this._watch.forEach(m => m.cancel()); this._timers.forEach(t => GLib.source_remove(t)); this._timers.clear(); if (this._wait) GLib.source_remove(this._wait); this._wait = 0; }
}
