// Run after Shellrail was installed in another folder: what other apps start has to be found there.
import GLib from 'gi://GLib';
import {moveHooks} from './agents.js';
import {moveMeet} from './meet.js';

const HERE = GLib.path_get_dirname(GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]));
const move = (name, f, then = '') => { try { if (f()) print(`${name} now uses this copy of Shellrail.${then}`); } catch (e) { printerr(`${name}: ${e.message}`); } };
move('Claude Code', () => moveHooks('claude', HERE)); move('Codex', () => moveHooks('codex', HERE), ' It will ask you to trust the hooks again.');
move('Google Meet', () => moveMeet(HERE), ` Add the Chrome add-on again, from ${HERE}/chrome`);
