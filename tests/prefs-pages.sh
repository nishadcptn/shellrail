sed -n 2p $ROOT/tests/input.sh > $BOX/in.sh; . $BOX/in.sh >/dev/null; sleep 1; gnome-extensions prefs capsule-bar@nishadcptn.github.io & sleep 3
sh_eval "global.display.focus_window.move_resize_frame(false,300,40,1000,840);1" >/dev/null; sleep .6; shot p0
for i in 1 2 3 4; do sh_eval "global.sbClick(300+500+($i-2)*100,68)" >/dev/null; sleep 1.2; shot p$i; done
