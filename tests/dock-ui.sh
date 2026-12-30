D=org.gnome.shell.extensions.dash-to-dock; F=$BOX/config/capsule-bar/config.json; gsettings set org.gnome.shell favorite-apps "$FAVS"; gsettings set $D dash-max-icon-size 40; gsettings set $D extend-height true; gsettings set $D dock-fixed true
snap() { for k in dock-position extend-height dash-max-icon-size dock-fixed autohide intellihide show-show-apps-button show-mounts show-trash custom-theme-customize-running-dots custom-theme-running-dots-color; do gsettings get $D $k; done | tr '\n' ' '; }
gnome-extensions enable ubuntu-dock@ubuntu.com; sleep 1.2; gnome-text-editor >/dev/null 2>&1 & nautilus >/dev/null 2>&1 & sleep 2.5; A0=$(snap); echo "original: $A0"
dock() { python3 -I -c "import json,sys;p=sys.argv[1];j=json.load(open(p));j['gnome']={'dock':json.loads(sys.argv[2])};json.dump(j,open(p,'w'),indent=1)" $F "$1"; sleep 2.2; }
info() { sh_eval "{const w=Main.layoutManager.getWorkAreaForMonitor(0);JSON.stringify([Main.uiGroup.get_children().filter(a=>a.name==='dashtodockContainer').map(a=>a.visible),[w.x,w.y,w.width,w.height],$APP.bars[0].groups.map(g=>g.panel.actor.height)])}"; }
sh_eval "Main.messageTray.getSources().forEach(x=>x.destroy());1" >/dev/null
sed -n 2p $ROOT/tests/input.sh > $BOX/in.sh; . $BOX/in.sh >/dev/null; sh_eval "global.get_window_actors().forEach(a=>a.meta_window.minimize());1" >/dev/null
pick() { python3 -I -c "import json,sys;print(json.load(open(sys.argv[1])).get('gnome'))" $F; }
gnome-extensions prefs capsule-bar@nishadcptn.github.io & sleep 3; sh_eval "global.display.focus_window.move_resize_frame(false,300,60,1000,860);1" >/dev/null; sleep .6; C() { sh_eval "global.sbClick($1,$2)" >/dev/null; sleep 1.6; }
C 582 85; shot page0; C 730 240; echo "2nd card: $(pick)"; C 870 240; echo "3rd card: $(pick) $(gsettings get $D dock-position)"; shot page1; C 1010 240; echo "4th card: $(pick)"; shot page2; C 590 240; echo "1st card: $(pick)"; [ "$(snap)" = "$A0" ] && echo "restored exactly"
