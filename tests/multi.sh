F=$BOX/config/capsule-bar/config.json; sleep 1.5
now() { echo "$1 $(sh_eval "JSON.stringify([Main.layoutManager.monitors.length, Main.layoutManager.primaryIndex, $APP.bars.map(b=>b.monitor.index), Main.layoutManager.monitors.map((m,i)=>Main.layoutManager.getWorkAreaForMonitor(i).y-m.y)])")"; }
setall() { python3 -I -c "import json,sys;p=sys.argv[1];j=json.load(open(p));j['gnome']={'allScreens':sys.argv[2]=='1'};json.dump(j,open(p,'w'),indent=1)" $F $1; sleep 1; }
now "default [screens, main, bars on, space reserved]:"; shot multi; setall 1; now "all screens:"; shot multi-all; setall 0; now "main only again:"
sed -n 2p $ROOT/tests/input.sh > $BOX/in.sh; . $BOX/in.sh >/dev/null; gnome-extensions prefs capsule-bar@nishadcptn.github.io & sleep 3; sh_eval "global.display.focus_window.move_resize_frame(false,300,50,1000,840);1" >/dev/null; sleep .6
sh_eval "global.sbClick(800,73)" >/dev/null; sleep 1; shot behavior; sh_eval "global.sbClick(1051,202)" >/dev/null; sleep 1.2; now "after clicking the switch:"
