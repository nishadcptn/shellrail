cat > $BOX/p.py <<'P'
P
gnome-extensions prefs capsule-bar@nishadcptn.github.io & sleep 3; shot prefs-widgets
gjs -m $ROOT/extension/apps/shelf.js $BOX/state/s >$OUT/shelf.log 2>&1 & sleep 1.8; shot shelf; sh_eval 'JSON.stringify(global.get_window_actors().map(a=>a.meta_window.title))'; cat $OUT/shelf.log
