# Notifications must open clear of the bar in every arrangement, and go back to normal when it's turned off.
# usage: headless.sh OUTDIR tests/banners.sh [CONFIG.json]
CFG=$XDG_CONFIG_HOME/capsule-bar/config.json; cp "$CFG" "$BOX/base.json"
note() { sh_eval "(async () => { const MT = await import('resource:///org/gnome/shell/ui/messageTray.js'); const s = MT.getSystemSource(); s.addNotification(new MT.Notification({source: s, title: 'Test message', body: 'Yes, thanks', urgency: MT.Urgency.CRITICAL})); })()" >/dev/null; sleep 1; }
where() { sh_eval "(() => { const t = Main.messageTray, b = t._banner; if (!b) return 'no banner'; const app = $APP, bar = app?.bars[0], y = Math.round(b.get_transformed_position()[1]); return JSON.stringify({left: Math.round(b.get_transformed_position()[0]), right: Math.round(global.stage.width - b.get_transformed_position()[0] - b.get_transformed_size()[0]), banner: y, barEnd: bar ? Math.round(bar.actor.y + bar.actor.height) : null, barShown: bar?.actor.visible ?? false, panel: Main.layoutManager.panelBox.visible, bottom: bar?.bottom ?? null}); })()"; }
clear_() { sh_eval "Main.messageTray.getSources().forEach(s => s.notifications.slice().forEach(n => n.destroy()))" >/dev/null; sleep .5; }
try() { python3 - "$BOX/base.json" "$CFG" "$2" <<'P'
import json,sys
c=json.load(open(sys.argv[1]))
for k,v in json.loads(sys.argv[3]).items(): c.setdefault(k,{}).update(v)
json.dump(c,open(sys.argv[2],'w'))
P
  sleep .8; note; echo "$1: $(where)"; shot "$1"; clear_; }
echo "first after login: $(note; where)"; clear_
try usual '{}'
try windows-behind '{"bar":{"keepWindowsClear":false}}'
try auto-hide '{"bar":{"revealOnHover":true}}'
try bottom '{"bar":{"position":"bottom"}}'
try with-panel '{"gnome":{"hidePanel":false}}'
try with-panel-behind '{"gnome":{"hidePanel":false},"bar":{"keepWindowsClear":false}}'
try center '{"gnome":{"banners":"center"}}'
try left '{"gnome":{"banners":"left"}}'
try usual-again '{}'
sh_eval "Main.extensionManager.disableExtension('capsule-bar@nishadcptn.github.io')" >/dev/null; sleep 1; note; echo "turned-off: $(sh_eval "JSON.stringify({banner: Math.round(Main.messageTray._banner.get_transformed_position()[1]), panelEnd: Main.layoutManager.panelBox.height, margin: Main.messageTray._bannerBin.margin_top, centered: Main.messageTray.bannerAlignment === 2, side: Main.messageTray._bannerBin.margin_right, style: Main.messageTray._bannerBin.style})")"; shot turned-off
