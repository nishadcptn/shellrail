U=capsule-bar@nishadcptn.github.io; F=$BOX/config/capsule-bar/config.json; sleep 2
work() { sh_eval 'let w=Main.layoutManager.getWorkAreaForMonitor(0); JSON.stringify([w.y,w.height,Main.panel.visible,Main.layoutManager.panelBox.visible,Main.layoutManager.panelBox.height])'; }
echo "on:  $(work)"; COUNT='JSON.stringify([Main.layoutManager._trackedActors.length, Main.uiGroup.get_n_children(), Main.layoutManager.uiGroup.get_children().length])'
gnome-extensions disable $U; sleep .7; echo "off: $(work) $(sh_eval "$COUNT")"; shot off
for i in 1 2 3 4 5; do gnome-extensions enable $U; sleep .5; gnome-extensions disable $U; sleep .4; done; echo "off after 5 more cycles: $(work) $(sh_eval "$COUNT")"
gnome-extensions enable $U; sleep 1; echo "on:  $(work)"
cp $F $F.good; echo '{ broken' > $F; sleep .8; echo "broken file: $(bar --status | grep -o '"error":"[^"]*"' | head -1) bars=$(sh_eval "$APP.bars.length")"
cp $F.good $F; sleep .8; echo "repaired: $(bar --status | grep -o '"error":[^,]*' | head -1)"
echo "refresh: $(bar --refresh script)  unknown: $(bar --refresh nope)"; bar --agent a1 waiting 'Fix tests'; bar --trigger custom A=1 "B=it's"; echo "trigger $?"
sh_eval "$APP.openNative('dateMenu')" >/dev/null; sleep .8; shot native
