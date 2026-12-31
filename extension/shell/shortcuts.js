// The bar's keyboard shortcuts. Keys that something else already uses are left to it.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {accelerator, keyNames, sameKeys, shortcutOptions} from '../lib/shortcuts.js';
import {Panel} from './focus.js';
import {Box} from './compat.js';

const A = Clutter.ActorAlign, MEDIA = 'org.gnome.settings-daemon.plugins.media-keys';
/** Shortcuts people made in GNOME's settings. Those come up after the bar does, so they can't be found by trying. */
function custom() { try { const schema = Gio.SettingsSchemaSource.get_default().lookup(MEDIA, true); if (!schema) return []; return new Gio.Settings({settings_schema: schema}).get_strv('custom-keybindings').map(path => new Gio.Settings({schema_id: `${MEDIA}.custom-keybinding`, path}).get_string('binding')).filter(Boolean); } catch { return []; } }

export class Shortcuts {
    constructor(app) { this.app = app; this.held = new Map(); this.taken = new Set(); this._id = global.display.connect('accelerator-activated', (_d, action) => { const id = this.held.get(action); if (id) this.run(id); }); }
    sync() {
        this._free(); const o = shortcutOptions(this.app.config); if (!o.on) return; const theirs = custom(), palette = this.app.config.commandPalette ?? {}, search = palette.enabled !== false && palette.hotkey ? accelerator(palette.hotkey) : '';
        for (const {id, chosen} of o.list) {
            const keys = accelerator(chosen); if (!keys) continue; if (theirs.some(t => sameKeys(t, keys)) || (search && sameKeys(search, keys))) { this.taken.add(id); continue; }
            const action = global.display.grab_accelerator(keys, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT); if (action === Meta.KeyBindingAction.NONE) { this.taken.add(id); continue; }
            Main.wm.allowKeybinding(Meta.external_binding_name_for_action(action), Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP); this.held.set(action, id);
        }
    }
    _free() { for (const a of this.held.keys()) { global.display.ungrab_accelerator(a); Main.wm.allowKeybinding(Meta.external_binding_name_for_action(a), Shell.ActionMode.NONE); } this.held.clear(); this.taken.clear(); }
    /** A widget that can be seen, on the screen in use when it's there. */
    _view(test) { const all = this.app.bars.flatMap(b => b.views).filter(v => v.actor.mapped && test(v)); return all.find(v => v.bar.monitor.index === Main.layoutManager.currentMonitor?.index) ?? all[0]; }
    _popup(test, missing) { const v = this._view(test), spec = v?.popupSpec(); if (spec) this.app.popups.toggle(v, spec); else this.app.notify(...missing); }
    run(id) {
        const {app} = this; if (app.arrange.cover) { if (id === 'arrange') app.arrange.stop(); return; }
        switch (id) {
        case 'search': app.popups.close(true); if (app.palette.enabled) app.palette.toggle(); else app.notify('Search is off', 'Turn on the command palette in Bar Settings, on the Behavior page.'); break;
        case 'music': this._popup(v => v.providerType === 'nowPlaying', ['No music in the bar', 'Play a song first.']); break;
        case 'agents': this._popup(v => v.widget.type === 'agents', ['Nothing to answer', 'Claude and Codex aren’t asking anything.']); break;
        case 'ask': app.popups.close(true); app.palette.askNow(); break;
        case 'clips': app.popups.close(true); app.palette.openClips(); break;
        case 'focus': app.focusMode.command(app.focusMode.now ? 'stop' : ''); break;
        case 'mic': if (app.meet.now) app.meet.press('mic'); else app.notify('You’re not in a meeting', 'This mutes Google Meet calls that the bar shows.'); break;
        case 'arrange': app.arrange.start(); break;
        case 'settings': app.openSettings(); break;
        case 'keys': this.show(); break;
        }
    }
    show() { const v = this._view(x => x.widget.type === 'appleMenu') ?? this._view(() => true); if (v) this.app.popups.toggle(v, {key: 'keys', style: {width: 380}, pin: false, build: ctx => new Sheet(ctx)}); }
    /** For the settings window. */
    status() { return [...this.taken]; }
    destroy() { this._free(); global.display.disconnect(this._id); }
}

class Sheet extends Panel {
    constructor(ctx) {
        super(ctx); const {app} = ctx, o = shortcutOptions(app.config), {hotkey} = app.config.commandPalette ?? {}; this.actor.add_child(this.label('Keyboard shortcuts', 'font-weight: bold; font-size: 15px;'));
        const rows = [...(!o.on && hotkey && app.palette.enabled ? [{name: 'Search', chosen: hotkey}] : []), ...(o.on ? o.list : []).filter(x => x.chosen), {name: 'Quick settings', chosen: 'super+s'}, {name: 'Notifications', chosen: 'super+v'}], box = new Box({orientation: Clutter.Orientation.VERTICAL, x_expand: true, style: 'spacing: 7px;'}); this.actor.add_child(box);
        for (const r of rows) {
            const line = new St.BoxLayout({x_expand: true, style: 'spacing: 4px;'}), used = r.id && app.shortcuts.taken.has(r.id); line.add_child(this.label(r.name, '', {x_expand: true})); box.add_child(line);
            if (used) { line.add_child(this.label('Used by something else', 'font-size: 12px;', {opacity: 170})); continue; }
            for (const k of keyNames(r.chosen)) { const l = new St.Label({text: k, y_align: A.CENTER}); this.paint.push(() => l.set_style(`${this.c.text}; font-size: 12px; font-weight: bold; padding: 3px 8px; border-radius: 7px; background-color: ${this.c.card};`)); line.add_child(l); }
        }
        const change = this.button('Change shortcuts…', () => { ctx.close(); app.openSettings(); }); this.actor.add_child(change); ctx.focus = change;
    }
}
