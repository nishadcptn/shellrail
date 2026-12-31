// Letting Chrome start Shellrail's helper for Google Meet: one small file in Chrome's folder, and one that starts it.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const HOST = 'space.shellrail.meet', ID = 'eeblfkibgacdbhegohbcghcmpafpennn';
const chrome = () => `${GLib.get_user_config_dir()}/google-chrome`, file = () => `${chrome()}/NativeMessagingHosts/${HOST}.json`, starter = () => `${GLib.get_user_data_dir()}/shellrail/meet-host`, quote = s => `'${s.replaceAll("'", "'\\''")}'`;
export const hasChrome = () => GLib.file_test(chrome(), GLib.FileTest.IS_DIR);
export const meetReady = () => GLib.file_test(file(), GLib.FileTest.EXISTS) && GLib.file_test(starter(), GLib.FileTest.IS_EXECUTABLE);
export function setMeet(on, ext) {
    if (!on) { for (const p of [file(), starter()]) if (GLib.file_test(p, GLib.FileTest.EXISTS)) Gio.File.new_for_path(p).delete(null); return; }
    const put = (p, text, mode) => { GLib.mkdir_with_parents(GLib.path_get_dirname(p), 0o700); GLib.file_set_contents_full(p, text, GLib.FileSetContentsFlags.CONSISTENT, mode); Gio.File.new_for_path(p).set_attribute_uint32('unix::mode', mode, 0, null); }, js = quote(`${ext}/apps/meet-host.js`);
    put(starter(), `#!/bin/sh\n# Started by Chrome for Google Meet controls in the Shellrail bar. Does nothing once Shellrail is gone.\n[ -f ${js} ] && exec gjs -m ${js}\n`, 0o755);
    put(file(), `${JSON.stringify({name: HOST, description: 'Google Meet controls in the Shellrail bar', path: starter(), type: 'stdio', allowed_origins: [`chrome-extension://${ID}/`]}, null, 2)}\n`, 0o644);
}
/** Shellrail moved to another folder: start the helper from there. */
export function moveMeet(ext) { if (!meetReady() || new TextDecoder().decode(GLib.file_get_contents(starter())[1]).includes(quote(`${ext}/apps/meet-host.js`))) return false; setMeet(true, ext); return true; }
