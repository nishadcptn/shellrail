// What differs between GNOME 46 and 51, in one place.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

/** Boxes have an orientation since GNOME 48; before that they were vertical or not. */
const oriented = !!GObject.Object.find_property.call(St.BoxLayout, 'orientation');
export function Box({orientation, ...props} = {}) { return new St.BoxLayout({...props, ...(orientation === undefined ? {} : oriented ? {orientation} : {vertical: orientation === Clutter.Orientation.VERTICAL})}); }
export function setOrientation(box, v) { if (oriented) box.orientation = v; else box.vertical = v === Clutter.Orientation.VERTICAL; }
/** GNOME 49 dropped the flags for one direction at a time. */
export const isMaximized = w => w.is_maximized ? w.is_maximized() : w.get_maximized() === Meta.MaximizeFlags.BOTH;
export const setMaximized = (w, on) => { const args = w.is_maximized ? [] : [Meta.MaximizeFlags.BOTH]; if (on) w.maximize(...args); else w.unmaximize(...args); };

/** The screen's brightness from 0 to 1: GNOME Shell keeps it since 49, the settings daemon before. */
const NAME = 'org.gnome.SettingsDaemon.Power', FACE = `${NAME}.Screen`;
export const brightness = {
    start() { if (Main.brightnessManager || this.proxy) return; try { this.proxy = new Gio.DBusProxy({g_connection: Gio.DBus.session, g_name: NAME, g_object_path: '/org/gnome/SettingsDaemon/Power', g_interface_name: FACE, g_flags: Gio.DBusProxyFlags.DO_NOT_AUTO_START}); this.proxy.init_async(0, null, (p, r) => { try { p.init_finish(r); } catch { /* no screen to dim */ } }); } catch { this.proxy = null; } },
    stop() { this.proxy = null; },
    get level() { const v = this.proxy?.get_cached_property('Brightness')?.deepUnpack(); return typeof v === 'number' && v >= 0 ? v / 100 : null; },
    get ok() { return Main.brightnessManager ? !!Main.brightnessManager.globalScale : this.level !== null; },
    get value() { return Main.brightnessManager ? Main.brightnessManager.globalScale?.value ?? 0 : this.level ?? 0; },
    set value(v) { if (Main.brightnessManager) { if (Main.brightnessManager.globalScale) Main.brightnessManager.globalScale.value = v; } else if (this.level !== null) this.proxy.call('org.freedesktop.DBus.Properties.Set', new GLib.Variant('(ssv)', [FACE, 'Brightness', new GLib.Variant('i', Math.round(v * 100))]), 0, 2000, null, null); },
};
