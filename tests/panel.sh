F=$BOX/config/capsule-bar/config.json; sed -n 2p $ROOT/tests/input.sh > $BOX/in.sh; . $BOX/in.sh >/dev/null; sleep 1.5
set_() { python3 -I -c "import json,sys;p=sys.argv[1];j=json.load(open(p));g=j.setdefault('gnome',{});g['hidePanel']=sys.argv[2]=='on';j.setdefault('bar',{})['position']=sys.argv[3];json.dump(j,open(p,'w'))" $F $1 ${2:-top}; sleep 1.5; }
s() { sh_eval "{const w=Main.layoutManager.getWorkAreaForMonitor(0),b=$APP.bars[0],p=b.views.find(v=>v.widget.type==='clock')??b.views[0];JSON.stringify({gnomePanel:Main.layoutManager.panelBox.visible,panelH:Main.layoutManager.panelBox.height,widgetY:Math.round(p.actor.get_transformed_position()[1]),work:[w.y,w.height]})}"; }
echo "start:       $(s)"; shot start; set_ on; echo "switch on:   $(s)"; shot on; set_ off; echo "switch off:  $(s)"
sh_eval "global.sbClick(800,12)" >/dev/null; sleep 1; echo "GNOME clock still clickable: $(sh_eval 'Main.panel.statusArea.dateMenu.menu.isOpen')"; sh_eval "Main.panel.statusArea.dateMenu.menu.close()" >/dev/null
set_ off bottom; echo "bottom bar:  $(s)"; set_ on; sh_eval "Main.overview.show()" >/dev/null; sleep 1; sh_eval "Main.overview.hide()" >/dev/null; sleep 1; echo "after overview: $(s)"
gnome-extensions disable capsule-bar@nishadcptn.github.io; sleep 1; echo "bar off: $(sh_eval 'JSON.stringify([Main.layoutManager.panelBox.visible,Main.layoutManager.getWorkAreaForMonitor(0).y])')"
