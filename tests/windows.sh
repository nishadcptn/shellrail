# Several windows, Chrome profiles and notifications, with real clicks. Env: OPTS (dock options as JSON), NAME, STEPS.
F=$BOX/config/capsule-bar/config.json; sed -n 2p $ROOT/tests/input.sh > $BOX/in.sh; . $BOX/in.sh >/dev/null
mkdir -p $BOX/data/applications "$BOX/config/google-chrome"; export WAYLAND_DISPLAY=$(ls $XDG_RUNTIME_DIR | grep -E '^wayland-[0-9]+$' | head -1)
printf '#!/bin/sh\nexec google-chrome-stable --user-data-dir=%s --no-first-run --no-default-browser-check --ozone-platform=wayland --password-store=basic --disable-gpu --disable-sync "$@" >/dev/null 2>&1\n' $BOX/config/google-chrome > $BOX/chr; chmod +x $BOX/chr
printf '[Desktop Entry]\nType=Application\nName=Google Chrome\nExec=%s %%U\nIcon=google-chrome\nStartupWMClass=google-chrome\nActions=new-window;new-private-window;\n[Desktop Action new-window]\nName=New Window\nExec=%s\n[Desktop Action new-private-window]\nName=New Incognito Window\nExec=%s --incognito\n' $BOX/chr $BOX/chr $BOX/chr > $BOX/data/applications/google-chrome.desktop
python3 -I -c "import json,sys;p=sys.argv[1];j=json.load(open(p));j['gnome']={'dock':{'style':'bar','iconSize':22,**json.loads(sys.argv[2])}};json.dump(j,open(p,'w'),indent=1)" $F "${OPTS:-{\}}"
gsettings set org.gnome.shell favorite-apps "['org.gnome.Nautilus.desktop','google-chrome.desktop','org.gnome.TextEditor.desktop']"; sleep 2.5
J="const dk=$APP.bars[0].views.find(v=>v.widget.type==='dock')?.special,P=$APP.popups,Ch=$APP.chrome,find=(a,t)=>t(a)?a:a.get_children().map(c=>find(c,t)).find(Boolean),mid=a=>{const [x,y]=a.get_transformed_position(),[w,h]=a.get_transformed_size();return [x+w/2,y+h/2]};"
js() { sh_eval "{$J $1}"; }
icon() { js "const b=dk.buttons.find(([,e])=>e.key==='$1')[0];global.sbClick(...mid(b)${2:+,$2});1" >/dev/null; sleep ${3:-.8}; }
named() { js "const b=find(${2:-P.current.actor},a=>a.accessible_name==='$1'||a.text==='$1');if(b)global.sbClick(...mid(b));!!b"; }
state() { js "JSON.stringify(dk.buttons.map(([b,e])=>[e.name,e.count,e.focused]))"; }
prof() { js "JSON.stringify(Ch._windows().map(w=>Ch.of(w)?.name??null))"; }
open() { js "const a=dk.list().find(a=>a.get_id()==='google-chrome.desktop');Ch.launch(a,Ch.list[$1]);Ch.list.length"; sleep ${2:-1.6}; }
boot() { $BOX/chr --profile-directory=Default about:blank & sleep 3.5; $BOX/chr --profile-directory="Profile 1" --new-window about:blank & sleep 2; for i in 1 2 3 4 5 6 7 8 9 10 11 12; do js "Ch.refresh(true);1" >/dev/null; sleep .8; js "Ch.list.length" | grep -q "'2'" && break; done; echo "profiles $(js "Ch.list.length")"; }
eval "$STEPS"; pkill -f "$BOX/config/google-chrome" ; pkill -f "opt/google/chrome.*$BOX"; true
