# CPU and memory of the private shell with the bar on, then off. ORDER=on|off picks which comes first.
D=$(pgrep -n -f "gnome-shell --headless.*$SIZE" ); for q in $(pgrep -f "gnome-shell --headless"); do tr '\0' '\n' < /proc/$q/environ 2>/dev/null | grep -q "^BOX=$BOX$" && [ "$(cat /proc/$q/comm)" = gnome-shell ] && D=$q; done
U=capsule-bar@nishadcptn.github.io; hz=$(getconf CLK_TCK); cpu() { awk '{print $14+$15+$16+$17}' /proc/$D/stat; }; pss() { awk '/^Pss:/{print int($2/1024)}' /proc/$D/smaps_rollup; }
[ "$DOCK" = 1 ] && gnome-extensions enable ubuntu-dock@ubuntu.com
m() { sh_eval "imports.system.gc();1" >/dev/null; sleep 4; local a=$(cpu) t=$(date +%s%N); sleep 17; local b=$(cpu) u=$(date +%s%N); echo "$1: cpu $(python3 -I -c "print(round(($b-$a)/$hz/(($u-$t)/1e9)*100,2))")% of one core, memory $(pss) MB, helpers $(pgrep -P $D | wc -l)"; }
if [ "$ORDER" = off ]; then gnome-extensions disable $U; sleep 1; m off; gnome-extensions enable $U; sleep 1; m on; else m on; gnome-extensions disable $U; sleep 1; m off; fi
