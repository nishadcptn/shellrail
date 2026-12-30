// Started by Chrome for the Shellrail add-on, and only during a Google Meet call. Passes messages between the two.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GioUnix from 'gi://GioUnix';
import {exit} from 'system';

const NAME = 'org.gnome.Shell', PATH = '/org/gnome/Shell/Extensions/Shellrail', IFACE = 'org.gnome.Shell.Extensions.Shellrail', LIMIT = 65536;
const bus = Gio.bus_get_sync(Gio.BusType.SESSION, null), input = new GioUnix.InputStream({fd: 0, close_fd: false}), output = new GioUnix.OutputStream({fd: 1, close_fd: false});
let last = null; const say = (m, done) => bus.call(NAME, PATH, IFACE, 'MeetSays', new GLib.Variant('(s)', [JSON.stringify(m)]), null, Gio.DBusCallFlags.NO_AUTO_START, 3000, null, (_b, r) => { try { bus.call_finish(r); } catch { /* the bar is off */ } done?.(); });
const reply = m => { const b = new TextEncoder().encode(JSON.stringify(m)), all = new Uint8Array(4 + b.length); new DataView(all.buffer).setUint32(0, b.length, true); all.set(b, 4); try { output.write_all(all, null); } catch { exit(0); } };
const owner = () => { try { return bus.call_sync('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus', 'GetNameOwner', new GLib.Variant('(s)', [NAME]), null, 0, 1000, null).deepUnpack()[0]; } catch { return null; } };
/** Only the bar may press buttons. Kept in a variable that stays, or it would be cleaned up during the call. */
const door = globalThis.door = Gio.DBusExportedObject.wrapJSObject('<node><interface name="space.shellrail.Meet"><method name="Press"><arg type="s" direction="in"/></method></interface></node>', {PressAsync: ([m], call) => { if (call.get_sender() === owner()) try { reply(JSON.parse(m)); } catch { /* not for us */ } call.return_value(null); }}); door.export(bus, '/space/shellrail/Meet');
bus.signal_subscribe(NAME, IFACE, 'MeetHello', PATH, null, 0, () => { if (last) say(last); });
const read = (n, then) => { const parts = []; const more = left => input.read_bytes_async(left, GLib.PRIORITY_DEFAULT, null, (_s, r) => { let b; try { b = input.read_bytes_finish(r).toArray(); } catch { exit(0); } if (!b.length) exit(0); parts.push(b); if (b.length < left) { more(left - b.length); return; } const all = new Uint8Array(n); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; } then(all); }); more(n); };
const next = () => read(4, h => { const n = new DataView(h.buffer).getUint32(0, true); if (!n || n > LIMIT) exit(0); read(n, b => { let m; try { m = JSON.parse(new TextDecoder().decode(b)); } catch { exit(0); } if (m.meetings) last = m; say(m, m.hello ? () => reply({ok: true}) : null); next(); }); });
next(); new GLib.MainLoop(null, false).run();
