#!/bin/bash
# Move from Capsule Bar 0.4.0 to Shellrail in a throwaway home folder. usage: rename.sh OLD.zip CONFIG.json   Build dist/ first.
ROOT=$(cd "$(dirname "$0")/.." && pwd); OLD=$(realpath "$1"); CONF=$(realpath "$2"); B=$(mktemp -d "${TMPDIR:-/tmp}/sbname.XXXXXX"); chmod 700 "$B"
trap 'for m in "$B/run/doc" "$B/run/gvfs"; do mountpoint -q "$m" && fusermount3 -uz "$m"; done; rm -rf --one-file-system "$B"' EXIT
mkdir -p "$B"/{home,run,config/capsule-bar/packages/weather,data,state/capsule-bar,cache}; chmod 700 "$B/run"
export HOME=$B/home XDG_RUNTIME_DIR=$B/run XDG_CONFIG_HOME=$B/config XDG_DATA_HOME=$B/data XDG_STATE_HOME=$B/state XDG_CACHE_HOME=$B/cache GSETTINGS_BACKEND=keyfile XDG_CURRENT_DESKTOP=ubuntu:GNOME NO_AT_BRIDGE=1 ROOT B OLD CONF LIVE="$3"
unset DISPLAY WAYLAND_DISPLAY DBUS_SESSION_BUS_ADDRESS XAUTHORITY
cp -r "$ROOT/extension/store/weather" "$B/config/capsule-bar/packages/weather/1.0.0"; echo '{"recent":[],"marker":"kept"}' > "$B/state/capsule-bar/music.json"
python3 -I - "$CONF" "$B/config/capsule-bar/config.json" <<'P'
import json,sys
j=json.load(open(sys.argv[1])); j['packages']=[{'id':'weather','version':'1.0.0','settings':{'place':'Paris'}}]; j['widgets'].insert(0,{'id':'weather','template':'weather','position':'right'}); j.setdefault('gnome',{})['dock']={'style':'bottom'}; json.dump(j,open(sys.argv[2],'w'))
P
cat > "$B/go.sh" <<'E2'
O=capsule-bar@nishadcptn.github.io N=shellrail@nishadcptn.github.io; D=org.gnome.shell.extensions.dash-to-dock
ev() { gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell --method org.gnome.Shell.Eval "$1" 2>&1; }
login() { gnome-shell --headless --unsafe-mode --no-x11 --virtual-monitor 1280x800 > "$B/shell$1.log" 2>&1 & p=$!; for i in $(seq 60); do ev "Main.layoutManager._startingUp" | grep -q "true, .false" && break; sleep .25; done; ev "Main.overview.hide()" >/dev/null; sleep 2.5; }
logout() { kill $p; wait $p 2>/dev/null; sleep .5; }
look() { ev "['$O','$N'].map(i=>{const e=Main.extensionManager.lookup(i);return i.split('@')[0]+' state '+e?.state+' bars '+(e?.stateObj?.app?.bars?.length??0)+' widgets '+(e?.stateObj?.app?.config?.widgets?.length??0)}).join(' | ')"; }
dock() { echo "dock position $(gsettings get $D dock-position) backup old:$(ls $XDG_STATE_HOME/capsule-bar/dock-backup.json 2>/dev/null | wc -l) new:$(ls $XDG_STATE_HOME/shellrail/dock-backup.json 2>/dev/null | wc -l)"; }
gsettings set org.gnome.shell welcome-dialog-last-shown-version 99; gsettings set $D dock-position LEFT; gnome-extensions install --force "$OLD"; gsettings set org.gnome.shell enabled-extensions "['ubuntu-dock@ubuntu.com', '$O']"
login 1; echo "before:    $(look)"; dock; [ "$LIVE" = offline ] && logout
echo "installer: $(SHELLRAIL_URL=file://$ROOT/dist sh "$ROOT/get.sh" 2>&1 | tail -2 | tr '\n' ' ')"; [ "$LIVE" = offline ] || { echo "same login: $(look)"; dock; logout; }
echo "list: $(gsettings get org.gnome.shell enabled-extensions)  folders: $(ls $XDG_DATA_HOME/gnome-shell/extensions | tr '\n' ' ')"
login 2; echo "after:     $(look)"; dock; cmp -s "$XDG_CONFIG_HOME/capsule-bar/config.json" "$XDG_CONFIG_HOME/shellrail/config.json" && echo "settings identical"; grep -o kept "$XDG_STATE_HOME/shellrail/music.json"; ls "$XDG_CONFIG_HOME/shellrail/packages/weather/1.0.0" | tr '\n' ' '; echo
E=$XDG_DATA_HOME/gnome-shell/extensions/$N; "$E/bin/shellrail" --status | head -c 160; echo
sh "$ROOT/get.sh" --uninstall; sleep .5; dock; logout; grep -h "shellrail\|JS ERROR" $B/shell2.log | head -5
E2
timeout -k 3 58 dbus-run-session -- bash "$B/go.sh" 2>/dev/null
