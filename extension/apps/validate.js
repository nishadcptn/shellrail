import GLib from 'gi://GLib';
import {loadConfig} from '../lib/config.js';
import {exit} from 'system';
const here = GLib.path_get_dirname(GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0])), path = GLib.canonicalize_filename(ARGV[0], null), dir = d => GLib.file_test(d, GLib.FileTest.IS_DIR);
const io = {home: GLib.get_home_dir(), read: p => new TextDecoder().decode(GLib.file_get_contents(p)[1]), findTheme: (id, r) => [`${r}/themes/${id}`, `${here}/themes/${id}`].find(dir), findPackage: (id, v, r) => v && dir(`${r}/packages/${id}/${v}`) ? `${r}/packages/${id}/${v}` : null};
let code = 0;
try { const r = loadConfig(io, path); print(`Valid: ${r.config.widgets.length} widgets, theme ${r.theme}`); } catch (e) { printerr(e.message); code = 1; }
exit(code);
