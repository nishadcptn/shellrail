D=org.gnome.shell.extensions.dash-to-dock
s() { gsettings set $D "$1" "$2"; }
s show-mounts-network true; s disable-overview-on-startup true; s dock-fixed true; s icon-size-fixed true; s dash-max-icon-size 48; s show-apps-at-top false
gsettings set org.gnome.shell favorite-apps "$FAVS"
css() { sh_eval "{const f=(a,n)=>a.name===n?a:a.get_children().map(c=>f(c,n)).find(Boolean); const all=(a,t,o=[])=>{if(t(a))o.push(a);a.get_children().forEach(c=>all(c,t,o));return o}; const c=f(Main.uiGroup,'dashtodockContainer'); const bg=all(c,a=>a.has_style_class_name?.('dash-background')); bg.forEach(b=>b.set_style('$1')); JSON.stringify([bg.length,c.get_transformed_position(),c.get_transformed_size(),bg[0]?.get_transformed_position(),bg[0]?.get_transformed_size()])}"; }
MAT='background-color: rgba(38,38,42,0.86); border: 1px solid rgba(255,255,255,0.12); border-radius: 20px;'
s custom-theme-customize-running-dots true; s custom-theme-running-dots-color '#e95420'; s running-indicator-dominant-color false
nudge() { sh_eval "{const f=(a,n)=>a.name===n?a:a.get_children().map(c=>f(c,n)).find(Boolean); const c=f(Main.uiGroup,'dashtodockContainer'); c.translation_x+=$1; c.translation_y+=$2; 1}" >/dev/null; }
case $V in
 now) s extend-height true ;;
 A) s extend-height false; s dock-position LEFT; s dash-max-icon-size 36; s show-show-apps-button false; s show-mounts false ;;
 B) s extend-height false; s dock-position BOTTOM; s dash-max-icon-size 44; s show-show-apps-button false; s show-mounts false ;;
esac
[ $V = C ] || gnome-extensions enable ubuntu-dock@ubuntu.com
sleep 1; gnome-text-editor >/dev/null 2>&1 & nautilus >/dev/null 2>&1 & sleep 3.5; sh_eval "global.get_window_actors().forEach(a=>a.meta_window.minimize());1" >/dev/null; sleep .8
[ $V = A ] && { css "$MAT"; nudge 6 0; }; [ $V = B ] && { css "$MAT"; nudge 0 -6; }
[ $V = now ] || sh_eval "$APP.bars[0].groups.forEach(g=>{g.panel.actor.y_align=imports.gi.Clutter.ActorAlign.CENTER;g.panel.actor.set_height(34)});1" >/dev/null
sh_eval "Main.messageTray.getSources().forEach(x=>x.destroy());1" >/dev/null; sleep 1.2; shot dock
