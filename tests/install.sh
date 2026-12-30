#!/bin/bash
# Run get.sh in a throwaway home folder, then log in to a private GNOME session to see it start.
# usage: install.sh            tests dist/ through a local server
#        install.sh --live     tests the published release
ROOT=$(cd "$(dirname "$0")/.." && pwd); B=$(mktemp -d "${TMPDIR:-/tmp}/sbinst.XXXXXX"); chmod 700 "$B"
trap 'kill $web 2>/dev/null; for m in "$B/run/doc" "$B/run/gvfs"; do mountpoint -q "$m" && fusermount3 -uz "$m"; done; rm -rf --one-file-system "$B"' EXIT
mkdir -p "$B"/{home,run,config,data,state,cache,bad,fake}; chmod 700 "$B/run"
export HOME=$B/home XDG_RUNTIME_DIR=$B/run XDG_CONFIG_HOME=$B/config XDG_DATA_HOME=$B/data XDG_STATE_HOME=$B/state XDG_CACHE_HOME=$B/cache GSETTINGS_BACKEND=keyfile XDG_CURRENT_DESKTOP=ubuntu:GNOME NO_AT_BRIDGE=1 B ROOT
unset DISPLAY WAYLAND_DISPLAY DBUS_SESSION_BUS_ADDRESS XAUTHORITY
if [ "$1" = --live ]; then get() { curl -fsSL https://raw.githubusercontent.com/nishadcptn/capsule-bar/master/get.sh | sh -s -- "$@"; }
else cp "$ROOT"/dist/* "$B/bad/"; echo x >> "$B/bad/capsule-bar.zip"; port=$((20000 + RANDOM % 20000)); (cd "$B" && ln -s "$ROOT/dist" good && exec python3 -I -m http.server -b 127.0.0.1 $port >/dev/null 2>&1) & web=$!; sleep 1; export U=http://127.0.0.1:$port CAPSULE_BAR_URL=http://127.0.0.1:$port/good; get() { sh "$ROOT/get.sh" "$@"; }; fi
export -f get; printf '#!/bin/sh\necho GNOME Shell 48.2\n' > "$B/fake/gnome-shell"; chmod +x "$B/fake/gnome-shell"
timeout -k 3 50 dbus-run-session -- bash -c '
  id=capsule-bar@nishadcptn.github.io; E=$XDG_DATA_HOME/gnome-shell/extensions/$id; l() { gsettings get org.gnome.shell enabled-extensions; }; gsettings set org.gnome.shell welcome-dialog-last-shown-version 99
  if [ -n "$U" ]; then
    echo "damaged:   $(CAPSULE_BAR_URL=$U/bad get 2>&1 | tail -1)  left behind: $(ls -A $XDG_DATA_HOME | wc -l)"; echo "offline:   $(CAPSULE_BAR_URL=http://127.0.0.1:1 get 2>&1 | tail -1)"
    echo "GNOME 48:  $(PATH=$B/fake:$PATH get 2>&1 | tail -1)  left behind: $(ls -A $XDG_DATA_HOME | wc -l)"; echo "bad option: $(get --nope 2>&1)"; fi
  gsettings set org.gnome.shell enabled-extensions "[\"ding@rastersoft.com\"]"; gsettings set org.gnome.shell disabled-extensions "[\"$id\"]"
  get; echo "list: $(l) disabled: $(gsettings get org.gnome.shell disabled-extensions)"; get | tail -1; echo "list after update: $(l)"
  gnome-shell --headless --unsafe-mode --no-x11 --virtual-monitor 1280x800 > $B/shell.log 2>&1 & p=$!
  for i in $(seq 40); do sleep .3; gnome-extensions info $id 2>/dev/null | grep -q "State: ACTIVE" && break; done; echo "after login: $(gnome-extensions info $id | grep -E "State|Version" | xargs)"; $E/bin/capsule-bar --validate
  mkdir -p $XDG_CONFIG_HOME/capsule-bar; get --uninstall; echo "list: $(l) files left: $(ls $E 2>/dev/null | wc -l) settings kept: $(ls $XDG_CONFIG_HOME/capsule-bar)"; get --uninstall | tail -1; kill $p; wait $p 2>/dev/null' 2>&1 | grep -vE 'calendar-server|SpiReg|dbus-daemon'
grep -E "capsule-bar.*(ERROR|rror:)" "$B/shell.log" | head -5
