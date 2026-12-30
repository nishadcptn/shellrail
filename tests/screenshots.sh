# Pictures for the README, without anything personal in them. SHOT is a dock choice.
F=$BOX/config/capsule-bar/config.json; . <(sed -n 2p $ROOT/tests/input.sh) >/dev/null
gsettings set org.gnome.shell favorite-apps "['org.gnome.Nautilus.desktop','org.gnome.TextEditor.desktop','org.gnome.Calculator.desktop','org.gnome.Settings.desktop','org.gnome.clocks.desktop']"; gnome-extensions enable ubuntu-dock@ubuntu.com
python3 -I -c "import json,sys;p=sys.argv[1];j=json.load(open(p));j['gnome']={'dock':{'style':sys.argv[2]}};json.dump(j,open(p,'w'))" $F $SHOT; sleep 2
gnome-text-editor >/dev/null 2>&1 & sleep 9; shot desktop
[ $SHOT = bottom ] && { gnome-extensions prefs capsule-bar@nishadcptn.github.io & sleep 3; sh_eval "global.display.focus_window.move_resize_frame(false,460,90,1000,820);1" >/dev/null; sleep .6; sh_eval "global.sbClick(742,115)" >/dev/null; sleep 1.5; shot settings; }; true
