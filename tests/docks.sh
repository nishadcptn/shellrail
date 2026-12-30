D=org.gnome.shell.extensions.dash-to-dock; F=$BOX/config/gnome-stable-bar/config.json; gsettings set org.gnome.shell favorite-apps "$FAVS"; gsettings set $D dash-max-icon-size 40; gsettings set $D extend-height true; gsettings set $D dock-fixed true
snap() { for k in dock-position extend-height dash-max-icon-size dock-fixed autohide intellihide show-show-apps-button show-mounts show-trash custom-theme-customize-running-dots custom-theme-running-dots-color; do gsettings get $D $k; done | tr '\n' ' '; }
gnome-extensions enable ubuntu-dock@ubuntu.com; sleep 1.2; gnome-text-editor >/dev/null 2>&1 & nautilus >/dev/null 2>&1 & sleep 2.5; A0=$(snap); echo "original: $A0"
dock() { python3 -I -c "import json,sys;p=sys.argv[1];j=json.load(open(p));j['gnome']={'dock':json.loads(sys.argv[2])};json.dump(j,open(p,'w'),indent=1)" $F "$1"; sleep 2.2; }
info() { sh_eval "{const w=Main.layoutManager.getWorkAreaForMonitor(0);JSON.stringify([Main.uiGroup.get_children().filter(a=>a.name==='dashtodockContainer').map(a=>a.visible),[w.x,w.y,w.width,w.height],$APP.bars[0].groups.map(g=>g.panel.actor.height)])}"; }
sh_eval "Main.messageTray.getSources().forEach(x=>x.destroy());1" >/dev/null
for d in side bottom bar; do dock "{\"style\":\"$d\"}"; echo "$d: $(info)"; shot dock-$d; done
dock '{"style":"ubuntu"}'; [ "$(snap)" = "$A0" ] && echo "ubuntu: restored exactly" || echo "NOT RESTORED: $(snap)"; info; shot dock-ubuntu
dock '{"style":"bottom"}'; sh_eval "$APP.launching.start(Shell.AppSystem.get_default().lookup_app('org.gnome.Calculator.desktop'));1" >/dev/null; gnome-extensions disable gnome-stable-bar@local; sleep 1; [ "$(snap)" = "$A0" ] && echo "turned off: restored exactly" || echo "NOT RESTORED: $(snap)"; ls $BOX/state/gnome-stable-bar
