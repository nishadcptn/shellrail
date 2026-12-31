# The keyboard shortcuts, pressed on a pretend keyboard.
source <(sed -n 2,3p $ROOT/tests/input.sh)
key() { sh_eval "global.sbKey($1);1" >/dev/null; sleep "${2:-.9}"; }
s() { key "'Super_L','Shift_L','$1'" "${2:-}"; }
cur() { sh_eval "String($APP.popups.current?.view?.widget.id ?? 'none')"; }
esc() { key "'Escape'" .5; }
echo "taken: $(sh_eval "JSON.stringify([...$APP.shortcuts.taken])") held: $(sh_eval "String($APP.shortcuts.held.size)")"
s k; echo "K sheet: $(cur)"; shot keys; s k; echo "K again closes: $(cur)"
s s; echo "S search: $(sh_eval "String(!!$APP.palette.panel)")"; s s; echo "S again closes: $(sh_eval "String(!$APP.palette.panel)")"
s a; echo "A ask: $(sh_eval "String(!!$APP.palette.box)")"; shot ask; esc; esc; sh_eval "$APP.palette.close();1" >/dev/null
s v; echo "V clips: $(sh_eval "String($APP.palette.mode)")"; esc; echo "closed: $(sh_eval "String(!$APP.palette.panel)")"
s m; echo "M without music: $(sh_eval "Main.messageTray.getSources().flatMap(s=>s.notifications).map(n=>n.title).join('|')")"
s u; s c; echo "U and C with nothing: $(sh_eval "Main.messageTray.getSources().flatMap(s=>s.notifications).map(n=>n.title).join('|')")"
s f 1.6; echo "F focus: $(sh_eval "String(!!$APP.focusMode.now)")"; shot focus; s f 1.6; echo "F again: $(sh_eval "String(!!$APP.focusMode.now)")"
s e; echo "E arrange: $(sh_eval "String(!!$APP.arrange.cover)")"; s e; echo "E again: $(sh_eval "String(!!$APP.arrange.cover)")"
key "'Super_L','s'"; echo "Super+S: $(cur)"; shot quick; key "'Super_L','s'"; echo "Super+S again: $(cur)"
key "'Super_L','v'"; echo "Super+V: $(cur)"; esc; esc
C=$XDG_CONFIG_HOME/shellrail/config.json
python3 - "$C" <<'P'
import json,sys
p=sys.argv[1]; d=json.load(open(p)); d.setdefault('gnome',{})['shortcuts']={'keys':{'keys':'ctrl+alt+j','ask':'','music':'super+shift+Down'}}; json.dump(d,open(p,'w'))
P
sleep 1.5; echo "taken after change: $(sh_eval "JSON.stringify([...$APP.shortcuts.taken])")"; key "'Control_L','Alt_L','j'"; echo "own keys: $(cur)"; esc; s k; echo "old keys: $(cur)"; s a; echo "turned off: $(sh_eval "String(!!$APP.palette.panel)")"
sh_eval "Main.extensionManager.disableExtension('shellrail@nishadcptn.github.io');1" >/dev/null; sleep 1.5; key "'Control_L','Alt_L','j'"; echo "after turning the extension off, GNOME's quick settings: $(sh_eval "{Main.panel.toggleQuickSettings();String(Main.panel.statusArea.quickSettings.menu.isOpen)}")"
