#!/bin/bash
# Run the extension in a private headless GNOME Shell and drive it with a script.
# usage: headless.sh OUTDIR DRIVER.sh [CONFIG.json]   The driver gets $OUT and the helpers below.
set -u
export ROOT=$(cd "$(dirname "$0")/.." && pwd) OUT=$(realpath -m "$1") DRIVER=$(realpath "$2") CONFIG=${3:+$(realpath "$3")}
mkdir -p "$OUT"; BOX=$(mktemp -d "${TMPDIR:-/tmp}/sbtest.XXXXXX"); export BOX; chmod 700 "$BOX"
# The private session mounts a document portal in here; let go of it before deleting.
cleanup() { for m in "$BOX/run/doc" "$BOX/run/gvfs"; do mountpoint -q "$m" && fusermount3 -uz "$m"; done; rm -rf --one-file-system "$BOX"; }
trap cleanup EXIT
mkdir -p "$BOX"/{home,run,config/shellrail,data/gnome-shell/extensions,state,cache}; chmod 700 "$BOX/run"
cp -r "$ROOT/extension" "$BOX/data/gnome-shell/extensions/shellrail@nishadcptn.github.io"; glib-compile-schemas "$BOX/data/gnome-shell/extensions/shellrail@nishadcptn.github.io/schemas"
# without a configuration the welcome window opens: WELCOME=1 asks for that
[ -n "$CONFIG" ] || [ -n "${WELCOME:-}" ] || CONFIG=$ROOT/extension/default-config.json
[ -n "$CONFIG" ] && cp "$CONFIG" "$BOX/config/shellrail/config.json"
export HOME=$BOX/home XDG_RUNTIME_DIR=$BOX/run XDG_CONFIG_HOME=$BOX/config XDG_DATA_HOME=$BOX/data XDG_STATE_HOME=$BOX/state XDG_CACHE_HOME=$BOX/cache GSETTINGS_BACKEND=keyfile XDG_CURRENT_DESKTOP=ubuntu:GNOME NO_AT_BRIDGE=1
unset DISPLAY WAYLAND_DISPLAY DBUS_SESSION_BUS_ADDRESS GNOME_SETUP_DISPLAY XAUTHORITY
sh_eval() { gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell --method org.gnome.Shell.Eval "$1" 2>&1; }
shot() { gdbus call --session --dest org.gnome.Shell.Screenshot --object-path /org/gnome/Shell/Screenshot --method org.gnome.Shell.Screenshot.Screenshot false false "$OUT/$1.png" >/dev/null 2>&1 || echo "screenshot $1 failed"; }
bar() { "$BOX/data/gnome-shell/extensions/shellrail@nishadcptn.github.io/bin/shellrail" "$@"; }
export -f sh_eval shot bar
export APP='Main.extensionManager.lookup("shellrail@nishadcptn.github.io").stateObj.app'
# SOUND=1: a private sound server with one pretend speaker, and none of this computer's devices
if [ -n "${SOUND:-}" ]; then
  unset PIPEWIRE_REMOTE PIPEWIRE_RUNTIME_DIR PULSE_SERVER PULSE_RUNTIME_PATH; mkdir -p "$BOX"/config/{pipewire/pipewire.conf.d,wireplumber/wireplumber.conf.d}
  echo 'context.objects = [ { factory = adapter args = { factory.name = support.null-audio-sink node.name = pretend node.description = "Pretend speaker" media.class = Audio/Sink audio.position = [ FL FR ] monitor.channel-volumes = true } } ]' > "$BOX/config/pipewire/pipewire.conf.d/pretend.conf"
  echo 'wireplumber.profiles = { main = { hardware.audio = disabled hardware.bluetooth = disabled hardware.video-capture = disabled } }' > "$BOX/config/wireplumber/wireplumber.conf.d/none.conf"
fi
timeout -k 3 "${LIMIT:-50}" dbus-run-session -- bash -c '
  gsettings set org.gnome.desktop.interface color-scheme "${SCHEME:-prefer-dark}"; gsettings set org.gnome.shell enabled-extensions "[\"shellrail@nishadcptn.github.io\"]"; gsettings set org.gnome.shell welcome-dialog-last-shown-version 99; gsettings set org.gnome.mutter center-new-windows true; gsettings set org.gnome.shell disable-extension-version-validation "${ANYVERSION:-false}"
  gsettings set org.gnome.desktop.background picture-uri-dark "${WALL:-file:///usr/share/backgrounds/warty-final-ubuntu.png}"; [ -n "${ACCENT:-}" ] && gsettings set org.gnome.desktop.interface accent-color "$ACCENT"; [ -n "${ICONS:-}" ] && gsettings set org.gnome.desktop.interface icon-theme "$ICONS"
  [ -z "${SOUND:-}" ] || { pipewire & sleep .5; wireplumber & pipewire-pulse & sleep 1; } >"$OUT/sound.log" 2>&1
  gnome-shell --headless --unsafe-mode --no-x11 --virtual-monitor "${SIZE:-1600x900}" ${SIZE2:+--virtual-monitor "$SIZE2"} >"$OUT/shell.log" 2>&1 & pid=$!
  for i in $(seq 60); do sh_eval "Main.layoutManager._startingUp" 2>/dev/null | grep -q "true, .false" && break; sleep .25; done
  sh_eval "Main.overview.hide()" >/dev/null; sleep 1
  bash "$DRIVER"; kill $pid; wait $pid 2>/dev/null; kill $(jobs -p) 2>/dev/null; true' 2>"$OUT/bus.log"
echo "exit $?"; grep -nE "shellrail|shellrail|JS ERROR" -A4 "$OUT/shell.log" | grep -vE "^--$" | head -"${LINES_MAX:-50}"
