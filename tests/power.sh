. <(sed -n 1,4p $ROOT/tests/input.sh) >/dev/null
sh_eval "$APP.system=n=>{global.sbDid=n};typeof $APP.system"   # a recorder: the test can't suspend or power off the computer
W="const w=(a,t)=>t(a)?a:a.get_children().map(c=>w(c,t)).find(Boolean);const at=t=>w(Main.uiGroup,a=>a.mapped&&a.text===t);const go=(b,dy=0)=>{const [x,y]=b.get_transformed_position(),[a,c]=b.get_transformed_size();global.sbClick(x+a/2,y+c/2+dy);return 'ok'};"
for i in Suspend 'Log Out' Restart 'Power Off'; do
at quick-toggles; [ "$i" = Suspend ] && { echo "closed at first: $(sh_eval "{$W String(!at('Power Off'))}")"; shot popup; }; sh_eval "{$W go(at('Power'))}" >/dev/null; sleep .9; [ "$i" = Suspend ] && shot menu
sh_eval "{$W go(at('$i'),-24)}" >/dev/null; sleep .7; echo "$i icon -> $(sh_eval 'global.sbDid')  popup open: $(open)  quick settings: $(sh_eval 'Main.panel.statusArea.quickSettings.menu.isOpen')"; done
at quick-toggles; sh_eval "{$W go(at('Power'))}" >/dev/null; sleep .8; sh_eval "{$W go(at('Power'))}" >/dev/null; sleep .8; echo "Power again hides them: $(sh_eval "{$W String(!at('Power Off'))}")"
