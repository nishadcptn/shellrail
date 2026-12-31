F=$BOX/config/shellrail/config.json; sed -n 2p $ROOT/tests/input.sh > $BOX/in.sh; . $BOX/in.sh >/dev/null; sleep 1
gnome-extensions prefs shellrail@nishadcptn.github.io & sleep 3.5; sh_eval "global.display.focus_window.move_resize_frame(false,300,50,1000,840);1" >/dev/null; sleep .8; shot s0
look() { python3 -I -c "import json,sys;j=json.load(open(sys.argv[1]));print(sys.argv[2],j['theme']['id'],'capsules' if (j.get('groupDefaults') or {}).get('background') else 'plain',len(j['widgets']),'widgets',j.get('bar'),j.get('defaults'))" $F "$1"; }
C() { sh_eval "global.sbClick($1,$2)" >/dev/null; sleep 1.3; }
look start; C 800 230; look "Glass card:"; shot s1; C 990 230; look "Capsules card:"; shot s2; C 1065 130; look "undo:"; C 990 230
sh_eval "global.sbKey('End')" >/dev/null
for i in 1 2 3 4 5 6 7; do sh_eval "{const C=imports.gi.Clutter,d=(global.sbw??=(C.get_default_backend?.() ?? global.stage.context.get_backend()).get_default_seat().create_virtual_device(C.InputDeviceType.POINTER_DEVICE));d.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(),800,700);d.notify_discrete_scroll(imports.gi.GLib.get_monotonic_time(),C.ScrollDirection.DOWN,C.ScrollSource.WHEEL);1}" >/dev/null; sleep .15; done; sleep .6; shot s3
