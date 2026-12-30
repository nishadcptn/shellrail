P=$(pgrep -u $UID -f -- "gnome-shell --headless" | while read p; do tr '\0' '\n' < /proc/$p/environ 2>/dev/null | grep -qx "BOX=$BOX" && [ "$(cat /proc/$p/comm)" = gnome-shell ] && echo $p; done | head -1)
cpu() { local a b; a=$(awk '{print $14+$15}' /proc/$P/stat); sleep 10; b=$(awk '{print $14+$15}' /proc/$P/stat); echo "$1: $(( (b-a) ))/1000 CPU-seconds over 10 s, $(awk '/VmRSS/{print int($2/1024)}' /proc/$P/status) MB"; }
sleep 6; cpu "bar on"; gnome-extensions disable capsule-bar@nishadcptn.github.io; sleep 2; cpu "bar off"
