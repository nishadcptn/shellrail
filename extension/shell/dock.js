// Restyles Ubuntu Dock, or hides it when the apps are in the bar. The dock's own settings are saved
// first and put back when the choice is "Ubuntu's own" or the extension is turned off.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {dockOptions, dockSettings} from '../lib/dock.js';
import {boxCss, resolveStyle} from '../lib/style.js';
import {readFile} from './providers.js';
import {writeFile} from './store.js';
import {spinner} from './launching.js';

const ID = 'org.gnome.shell.extensions.dash-to-dock';
const find = (a, test, out = []) => { if (test(a)) out.push(a); for (const c of a.get_children()) find(c, test, out); return out; };
export class DockStyler {
    constructor(app) {
        this.app = app; this.path = `${app.stateDir}/dock-backup.json`; const schema = Gio.SettingsSchemaSource.get_default().lookup(ID, true); this.settings = schema ? new Gio.Settings({settings_schema: schema}) : null; this.schema = schema;
        Main.uiGroup.connectObject('child-added', (_g, a) => { if (a.name === 'dashtodockContainer') this._queue(); }, this);
        Shell.AppSystem.get_default().connectObject('app-state-changed', () => this._queue(), 'installed-changed', () => this._queue(), this); Main.uiGroup.connectObject('destroy', () => { this._gone = true; if (this._t) GLib.source_remove(this._t); this._t = 0; }, this); this._off = app.launching.listen(() => this._loading());
    }
    get docks() { return Main.uiGroup.get_children().filter(a => a.name === 'dashtodockContainer'); }
    sync() {
        if (!this.settings) return; const c = this.app.config, o = this.options = dockOptions(c, c.tokens?.accent && typeof c.tokens.accent === 'object' ? c.tokens.accent[this.app.systemAppearance] : c.tokens?.accent), want = dockSettings(o), key = JSON.stringify(want);
        if (key !== this._applied) { this._applied = key; if (want) { this._backup(); this._set(want); } else this._restore(); } this._queue();
    }
    /** Only values the user had set are kept; the rest go back to Ubuntu's defaults. */
    _backup() { if (GLib.file_test(this.path, GLib.FileTest.EXISTS)) return; const all = {}; for (const k of KEYS) if (this.schema.has_key(k)) all[k] = this.settings.get_user_value(k)?.print(true) ?? null; writeFile(this.path, JSON.stringify(all)); }
    _set(want) { for (const [k, [t, v]] of Object.entries(want)) if (this.schema.has_key(k)) { const next = new GLib.Variant(t, v); if (!this.settings.get_value(k).equal(next)) this.settings.set_value(k, next); } }
    _restore() {
        const text = readFile(this.path); if (!text) return; let all; try { all = JSON.parse(text); } catch (e) { console.error(`[capsule-bar] dock backup: ${e.message}`); return; }
        for (const [k, v] of Object.entries(all)) if (this.schema.has_key(k)) { if (v === null) this.settings.reset(k); else this.settings.set_value(k, GLib.Variant.parse(null, v, null, null)); } Gio.Settings.sync(); GLib.unlink(this.path);
    }
    _queue() { if (this._t || this._gone) return; this._t = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 60, () => { this._t = 0; this._style(); this._loading(); return GLib.SOURCE_REMOVE; }); }
    _style() {
        const o = this.options; if (!o) return; for (const d of this.docks) {
            const off = o.style === 'bar'; d.disconnectObject(this); if (off) { d.hide(); d.connectObject('notify::visible', () => { if (d.visible) d.hide(); }, this); } else if (d._sbHidden) d.show(); d._sbHidden = off;
            for (const i of this._icons(d)) { i.disconnectObject(this); if (!off && o.style !== 'ubuntu') i.connectObject('clicked', () => { if (!i.app.get_n_windows()) this.app.launching.start(i.app); }, this); }
            for (const b of find(d, a => a.has_style_class_name?.('dash-background'))) { b.disconnectObject(this); if (off || o.style === 'ubuntu' || !o.matchBar) { if (b._sbStyle) { b._sbStyle = null; b.set_style(null); } continue; } const css = this._material(); b._sbStyle = css; if (b.style !== css) b.set_style(css); b.connectObject('notify::style', () => { if (b.style !== b._sbStyle) this._queue(); }, this); }
        }
    }
    _icons(d) { return find(d, a => a.app instanceof Shell.App && a._iconContainer && a.icon); }
    /** A spinner over each icon whose app is still opening. */
    _loading(clear = false) {
        const on = !clear && this.options && !['ubuntu', 'bar'].includes(this.options.style);
        for (const d of this.docks) for (const i of this._icons(d)) { const want = on && this.app.launching.has(i.app); if (want && !i._sbSpin) { i._sbSpin = spinner(i.icon.iconSize ?? this.options.iconSize); i._iconContainer.add_child(i._sbSpin); } else if (!want && i._sbSpin) { i._sbSpin.destroy(); i._sbSpin = null; } }
    }
    /** The bar's own surface: its capsules, its background, or else the popups'. */
    _material() { const c = this.app.config, g = resolveStyle([c.groupDefaults]), ap = this.app.systemAppearance, s = c.groupDefaults?.background && !c.bar?.style?.background ? g : {background: c.bar?.style?.background ?? c.bar?.background ?? c.popupDefaults?.background, borderColor: c.bar?.style?.borderColor ?? c.popupDefaults?.borderColor}; return `${boxCss({background: s.background ?? '#26262add', borderColor: s.borderColor ?? '#ffffff1f', borderWidth: 1, cornerRadius: 18, shadowColor: null}, ap, {pad: {top: 0, bottom: 0, left: 0, right: 0}})};`; }
    /** Locking the screen also turns extensions off: keep the dock as it is then, so windows don't move. */
    destroy(locking) {
        if (this._t) GLib.source_remove(this._t); this._t = 0; Main.uiGroup.disconnectObject(this); Shell.AppSystem.get_default().disconnectObject(this); this._off(); this._loading(true); for (const d of this.docks) { for (const i of this._icons(d)) i.disconnectObject(this); d.disconnectObject(this); for (const b of find(d, a => a._sbStyle)) { b.disconnectObject(this); if (!locking) b.set_style(null); b._sbStyle = null; } if (d._sbHidden && !locking) { d._sbHidden = false; d.show(); } }
        if (!locking && this.settings) this._restore();
    }
}
const KEYS = ['extend-height', 'dock-fixed', 'autohide', 'intellihide', 'dock-position', 'dash-max-icon-size', 'show-show-apps-button', 'show-mounts', 'show-trash', 'custom-theme-customize-running-dots', 'custom-theme-running-dots-color'];
