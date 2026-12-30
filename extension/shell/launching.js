// Apps that were clicked but have no window yet, and the spinner that shows it.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import {Spinner} from 'resource:///org/gnome/shell/ui/animation.js';

const GIVE_UP = 15;
export class Launching {
    constructor() {
        this.apps = new Map(); this.listeners = new Set(); this.system = Shell.AppSystem.get_default();
        this.system.connectObject('app-state-changed', (_s, a) => { if (a.state === Shell.AppState.STARTING) this.start(a); else this.stop(a.get_id()); }, this);
    }
    has(a) { return this.apps.has(a.get_id()); }
    /** Folders and the trash aren't apps with a window of their own, so they never count as loading. */
    start(a) { const id = a.get_id(); if (this.apps.has(id) || a.state === Shell.AppState.RUNNING || !this.system.lookup_app(id)) return; this.apps.set(id, GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, GIVE_UP, () => { this.apps.delete(id); this._changed(); return GLib.SOURCE_REMOVE; })); this._changed(); }
    stop(id) { const t = this.apps.get(id); if (!t) return; GLib.source_remove(t); this.apps.delete(id); this._changed(); }
    _changed() { for (const f of [...this.listeners]) f(); }
    listen(f) { this.listeners.add(f); return () => this.listeners.delete(f); }
    destroy() { this.system.disconnectObject(this); for (const t of this.apps.values()) GLib.source_remove(t); this.apps.clear(); this.listeners.clear(); }
}
/** A dark tile over an icon with a spinner in it, readable on any icon. */
export function spinner(size) {
    const mid = Clutter.ActorAlign.CENTER, tile = new St.Bin({x_align: mid, y_align: mid, x_expand: true, y_expand: true}), s = new Spinner(Math.round(size * 0.6), {animate: false}); s.set({x_align: mid, y_align: mid});
    tile.set_style(`width: ${size}px; height: ${size}px; border-radius: ${Math.round(size * 0.24)}px; background-color: rgba(18,18,20,0.72); color: #ffffff;`); tile.set_child(s); s.play(); return tile;
}
