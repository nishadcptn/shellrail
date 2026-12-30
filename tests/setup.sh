# The setup window: save, open one with trouble in it, undo. usage: headless.sh OUTDIR tests/setup.sh looks/capsules.json
. <(sed -n 2,3p $ROOT/tests/input.sh) >/dev/null; C=$XDG_CONFIG_HOME/shellrail/config.json; E=$XDG_DATA_HOME/gnome-shell/extensions/shellrail@nishadcptn.github.io
key() { for k in "$@"; do sh_eval "global.sbKey('$k')" >/dev/null; sleep .25; done; }
sum() { python3 -I -c "import json;j=json.load(open('$C'));print(j.get('theme'),bool(j.get('groupDefaults')),[w['id'] for w in j['widgets']])"; }
python3 -I - "$C" "$HOME" <<'P'
import json,sys
p,h=sys.argv[1:]; j=json.load(open(p)); j['widgets'].append({'id':'mail','type':'script','command':'echo 3','position':'right'}); json.dump(j,open(p,'w'),indent=2)
json.dump({'kind':'shellrail-setup','version':1,'look':{'theme':{'id':'glass'},'gnome':{'dock':{'style':'bar'}}},'widgets':[{'id':'apple','type':'appleMenu','position':'left'},{'id':'disk','type':'disk','position':'right'},{'id':'clock','type':'clock','position':'right'},{'id':'bad','type':'script','command':'touch /tmp/no','position':'right'}]},open(h+'/theirs.json','w'))
open(h+'/junk.json','w').write('{"hello":1}')
P
sleep 1; win() { gjs -m $E/apps/setup.js $C "$1" & sleep 2.2; }
echo "start: $(sum)"; win save; shot save; key Escape; sleep .5; win $HOME/junk.json; shot junk; key Escape; sleep .5
win $HOME/theirs.json; shot theirs; key Return; sleep 1.5; echo "used: $(sum)"; shot used; key shift_L; key Left Return; sleep 1; echo "undone: $(sum)"
gjs -m $E/apps/setup.js $C open & sleep 1.8; shot open; key Escape
