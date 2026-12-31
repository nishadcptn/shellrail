sleep 2
sh_eval "{const C=imports.gi.Clutter,G=imports.gi.GLib,seat=(C.get_default_backend?.() ?? global.stage.context.get_backend()).get_default_seat(),d=seat.create_virtual_device(C.InputDeviceType.POINTER_DEVICE),k=seat.create_virtual_device(C.InputDeviceType.KEYBOARD_DEVICE),t=()=>G.get_monotonic_time(); global.sbClick=(x,y,b=C.BUTTON_PRIMARY)=>{d.notify_absolute_motion(t(),x,y);setTimeout(()=>{d.notify_button(t(),b,C.ButtonState.PRESSED);setTimeout(()=>d.notify_button(t(),b,C.ButtonState.RELEASED),40)},80)}; global.sbKey=(...n)=>{const ks=n.map(x=>C['KEY_'+x]);ks.forEach(x=>k.notify_keyval(t(),x,C.KeyState.PRESSED));ks.reverse().forEach(x=>k.notify_keyval(t(),x,C.KeyState.RELEASED))}; 1}"
at() { sh_eval "{const v=$APP.bars[0].views.find(v=>v.widget.id==='$1');const [x,y]=v.actor.get_transformed_position(),[w,h]=v.actor.get_transformed_size();global.sbClick(x+w/2,y+h/2,${2:-1});1}" >/dev/null; sleep .8; }
open() { sh_eval "String(!!$APP.popups.current)"; }
at system; echo "click opens: $(open)"; at clock; echo "click another switches: $(open) $(sh_eval "$APP.popups.current?.view?.widget.id")"; at clock; echo "click again closes: $(open)"
at system; sh_eval "global.sbKey('Escape')" >/dev/null; sleep .5; echo "escape closes: $(open)"
at toggles; sh_eval "global.sbClick(300,600)" >/dev/null; sleep .6; echo "click outside closes: $(open)"
at apple; sleep .3; shot applemenu; sh_eval "global.sbKey('Escape')" >/dev/null; sleep .4
at clock 3; shot context; sh_eval "global.sbKey('Escape')" >/dev/null; sleep .4
sh_eval "global.sbKey('Super_L','Shift_L','space')" >/dev/null; sleep .8; echo "hotkey opens palette: $(sh_eval "String(!!$APP.palette.panel)")"; shot palette
sh_eval "global.sbKey('Escape')" >/dev/null; sleep .3; echo "escape closes palette: $(sh_eval "String(!$APP.palette.panel)")"
gjs -m $ROOT/tests/window.js & sleep 3; sh_eval "{const w=global.display.focus_window; w.is_maximized ? w.maximize() : w.maximize(3); 1}" >/dev/null; sleep 2; echo "maximized window: $(sh_eval "{const r=global.display.focus_window.get_frame_rect(); JSON.stringify([r.y,r.height])}")"; shot maximized
sh_eval "global.display.focus_window.make_fullscreen(); 1" >/dev/null; sleep 1; echo "bar shows in fullscreen: $(sh_eval "String($APP.bars[0].actor.visible && $APP.bars[0].actor.mapped)")"; shot fullscreen
