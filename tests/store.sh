# The store: try, install, remove. usage: headless.sh OUTDIR tests/store.sh [CONFIG.json]
. <(sed -n 2p $ROOT/tests/input.sh) >/dev/null; T=$XDG_DATA_HOME/gnome-shell/extensions/capsule-bar@nishadcptn.github.io; C=$XDG_CONFIG_HOME/capsule-bar/config.json
start() { gjs -m $T/apps/store.js $C "$1" >$OUT/app.log 2>&1 & sleep 3; sh_eval "global.display.focus_window?.move_resize_frame(false,280,70,1040,800);1" >/dev/null; sleep .8; }
click() { sh_eval "global.sbClick($1,$2)" >/dev/null; sleep ${3:-1}; }
keys() { for k in "$@"; do sh_eval "global.sbKey('$k')" >/dev/null; sleep .06; done; }
typ() { python3 -c "
import sys
for c in sys.argv[1]: print({' ':'space','.':'period','/':'slash',':':'colon','-':'minus','_':'underscore','?':'question','=':'equal','&':'ampersand',',':'comma','%':'percent','+':'plus',\"'\":'apostrophe'}.get(c,c))" "$1" | while read k; do sh_eval "global.sbKey('$k')" >/dev/null; done; }
sum() { python3 -I -c "import json;j=json.load(open('$C'));print(json.dumps({'packages':j.get('packages'),'gnome':{k:v for k,v in j.get('gnome',{}).items() if k=='icons'},'w':[w['id'] for w in j['widgets'] if 'template' in w],'theme':j.get('theme')}))"; }
t() { gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell/Extensions/CapsuleBar --method org.gnome.Shell.Extensions.CapsuleBar.Try "$1"; }
echo "commands refused: $(t $T/store/github-inbox)"; echo "not an item: $(t /etc)"; echo "tried: $(t $T/store/countdown)"; sleep 1; shot tried; t '' >/dev/null
start ''; shot store; click 1210 621; keys Return; sleep 1.5; echo "icons: $(sum)"; click 875 621; click 895 570 1.5; echo "clocks: $(sum)"; shot installed; click 875 621 1.5; echo "clocks removed: $(sum)"; cat $OUT/app.log
