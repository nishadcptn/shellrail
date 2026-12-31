# Updates from a local server: a notice, Later, a damaged download, the update itself. TELL=dot|button|notification
# usage: TELL=dot LIMIT=100 headless.sh OUTDIR tests/updates.sh looks/capsules.json
. <(sed -n 2,3p $ROOT/tests/input.sh) >/dev/null; T=$XDG_DATA_HOME/gnome-shell/extensions/shellrail@nishadcptn.github.io; C=$XDG_CONFIG_HOME/shellrail/config.json; W=$BOX/web; mkdir -p $W/x; P=$((20000 + RANDOM % 20000))
keys() { for k in "$@"; do sh_eval "global.sbKey('$k')" >/dev/null; sleep .15; done; }
state() { python3 -I -c "import json;s=json.load(open('$XDG_STATE_HOME/shellrail/update.json'));print({k:(v if not isinstance(v,dict) else v.get('version')) for k,v in s.items() if k!='checked'})"; }
see() { sh_eval "const u=$APP.updates; JSON.stringify({release:u.release?.version,pending:u.pending,dot:u.dot,button:u.button,shown:$APP.bars[0].views.filter(v=>v.widget.type==='update'&&v.actor.visible).length})"; }
disk() { python3 -I -c "import json;print(json.load(open('$T/metadata.json'))['version-name'])"; }
list() { python3 -I - "$@" <<PY
import json,hashlib,sys; G='$(gnome-shell --version | grep -o "[0-9]*" | head -1)'
z=open('$W/new.zip','rb').read(); ok=hashlib.sha256(z).hexdigest(); r=lambda v,g,s: dict(version=v,gnome=[g],sha256=s,size=len(z),url='http://127.0.0.1:$P/new.zip',notes=['Update from the bar, without the terminal','Two new widgets in the store','Fixes for more than one screen'])
json.dump({'releases':{'good':[r('9.9.0',G,ok)],'bad':[r('9.9.0',G,'0'*64)],'old':[r('1.0.0','99',ok)],'none':[]}[sys.argv[1]]},open('$W/version.json','w'))
PY
}
cp -r $T/. $W/x; sed -i 's/"version-name": "[^"]*"/"version-name": "9.9.0"/' $W/x/metadata.json; (cd $W/x && zip -qr ../new.zip .)
cat > $W/s.py <<'PY'
import http.server,time,sys,os
os.chdir(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*a): open('log','a').write(f"{s.path} {s.headers.get('User-Agent')} {len(s.headers)}\n")
    def copyfile(s,f,o):
        if not s.path.endswith('.zip'): return super().copyfile(f,o)
        d=f.read(); n=len(d)//12+1
        for i in range(0,len(d),n): o.write(d[i:i+n]); o.flush(); time.sleep(.2)
http.server.ThreadingHTTPServer(('127.0.0.1',int(sys.argv[1])),H).serve_forever()
PY
python3 -I $W/s.py $P & web=$!; trap 'kill $web' EXIT
python3 -I -c "import json;j=json.load(open('$C'));j.setdefault('gnome',{})['updates']={'url':'http://127.0.0.1:$P/version.json','tell':'${TELL:-dot}'};json.dump(j,open('$C','w'))"; list none; sleep 1.5
go() { sh_eval "$APP.updates._hour();1" >/dev/null; sleep 1.2; }
fresh() { python3 -I -c "import json;p='$XDG_STATE_HOME/shellrail/update.json';s=json.load(open(p));s['checked']=0;s.pop('later',None);json.dump(s,open(p,'w'))"; sleep .5; go; }
if [ -n "${PAGES:-}" ]; then
  prefs() { sh_eval "global.display.focus_window?.move_resize_frame(false,300,60,1000,820);1" >/dev/null; sleep .8; }
  go; list old; fresh; echo "too new: $(see) $(state)"; sh_eval "$APP.updates.open('blocked');1" >/dev/null; sleep 2.5; shot blocked; keys Escape; sleep .5; list none; sh_eval "$APP.updates.open();1" >/dev/null; sleep 3; shot newest; keys Escape; sleep .5
  kill $web; sh_eval "$APP.updates.open();1" >/dev/null; sleep 3; shot offline; keys Escape; sleep .5; python3 -I $W/s.py $P & web=$!; list good; sleep .7; fresh
  sh_eval "$APP.contextMenu($APP.bars[0]);1" >/dev/null; sleep .8; shot context; keys Escape; sleep .4; gnome-extensions prefs shellrail@nishadcptn.github.io & sleep 3.5; prefs; sh_eval 'global.sbClick(1002,850)' >/dev/null; sleep 1.2; sh_eval "global.display.focus_window.move_resize_frame(false,300,40,1000,840);1" >/dev/null; for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16; do keys Tab; done; shot settings; exit
fi
go; echo "nothing new: $(see) asked $(wc -l < $W/log)"; list bad; go; echo "same day: asked $(wc -l < $W/log)"
fresh; echo "found: $(see) $(state)"; shot found; cat $W/log
if [ "${TELL:-dot}" = notification ]; then sleep .5; shot notified; sh_eval "Main.messageTray.getSources().map(s=>s.notifications.map(n=>n.title+' '+n.actions.map(a=>a.label))).join()"; sh_eval "Main.messageTray.getSources()[0].notifications[0].actions[0].activate();1" >/dev/null; sleep 1; echo "later: $(see) $(state)"; fresh; echo "told once: $(sh_eval "Main.messageTray.getSources().length")"; sh_eval "$APP.updates.open();1" >/dev/null
elif [ "${TELL:-dot}" = button ]; then at update; else sh_eval "$APP.bars[0].views.find(v=>v.widget.type==='appleMenu').click(1);1" >/dev/null; sleep .8; shot menu; keys Down Return; fi
sleep 3; shot news; keys Return; sleep 1.2; shot loading; sleep 2.8; shot damaged; echo "damaged: disk $(disk)"
list good; keys Escape; sleep .6; fresh; sh_eval "$APP.updates.open();1" >/dev/null; sleep 2.5; keys Return; sleep .8; keys Return; sleep 1; shot cancelled; echo "cancelled: disk $(disk)"
sh_eval 'global.sbClick(709,595)' >/dev/null; sleep 1; echo "later: $(see) $(state)"; fresh; sh_eval "$APP.updates.open();1" >/dev/null; sleep 2.5; shot again; keys Return; sleep 5; shot finished; echo "updated: disk $(disk) $(see) $(state)"; ls -l $T/bin/shellrail | cut -c1-10; ls ${TMPDIR:-/tmp} | grep -c '^shellrail-'; keys Escape
