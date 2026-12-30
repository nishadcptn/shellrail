F=$BOX/config/capsule-bar/config.json; sleep 1.5; gjs -m $ROOT/tests/mpris.js > $OUT/player.log 2>&1 & M=$!; sleep 2.5
sh_eval "JSON.stringify($APP.hub.get('nowPlaying').output)" | cut -c1-400; bar --popup music; sleep 1; shot media; sh_eval "$APP.hub.get('nowPlaying').command('playPause')" >/dev/null; sleep .6; cat $OUT/player.log; sh_eval "$APP.popups.close(true)" >/dev/null; kill $M
sed -n 2p $ROOT/tests/input.sh > $BOX/in.sh; . $BOX/in.sh > /dev/null
gnome-extensions prefs capsule-bar@nishadcptn.github.io & sleep 3; sh_eval "global.display.focus_window.move_resize_frame(false,300,40,1000,840);1" >/dev/null; sleep .5
sh_eval "global.sbClick(300+728,40+218)" >/dev/null; sleep 1; echo "settings switch wrote: $(grep -c '"enabled": false' $F); widgets on bar: $(sh_eval "$APP.bars[0].views.length")"; sh_eval "global.sbKey('Control_L','z')" >/dev/null; sleep .8; echo "after undo: $(grep -c '"enabled": false' $F)"
sh_eval "global.sbClick(300+790,68)" >/dev/null; sleep 1; shot config; sh_eval "global.display.focus_window.delete(global.get_current_time());1" >/dev/null; sleep .5
python3 -I -c "import json,sys;p=sys.argv[1];j=json.load(open(p));j['bar']={'position':'bottom','revealOnHover':True};json.dump(j,open(p,'w'))" $F; sleep 1.5
Y="JSON.stringify([Math.round($APP.bars[0].actor.get_transformed_position()[1]+$APP.bars[0].actor.translation_y*0),$APP.bars[0].actor.visible])"
sh_eval "global.sbClick(500,400)" >/dev/null; sleep 1.2; shot hidden; sh_eval "global.sbClick(800,899)" >/dev/null; sleep 1.2; shot revealed
