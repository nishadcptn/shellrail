. <(sed -n 1,4p $ROOT/tests/input.sh) >/dev/null
sh_eval "$APP.system=n=>{global.sbDid=n};1" >/dev/null   # a recorder: nothing really suspends or powers off
at system-menu; echo "items without an icon: $(sh_eval "JSON.stringify($APP._menu._getMenuItems().filter(i=>i.label?.text&&!(i._icon?.gicon||i._icon?.icon_name)).map(i=>i.label.text))")"
echo "icons missing from the theme: $(sh_eval "{const t=new imports.gi.St.IconTheme();JSON.stringify($APP._menu._getMenuItems().filter(i=>i._icon?.gicon?.get_names&&!i._icon.gicon.get_names().some(n=>t.has_icon(n))).map(i=>i.label.text))}")"; shot menu
sh_eval "{const i=$APP._menu._getMenuItems().find(i=>i.label?.text==='Lock Screen'),[x,y]=i.get_transformed_position();global.sbClick(x+60,y+12)}" >/dev/null; sleep .7; echo "Lock Screen -> $(sh_eval global.sbDid)"
