#!/bin/bash
# Run a driver inside another Ubuntu version, with its own GNOME, in Docker. Nothing on this computer is shared but the code, read-only.
# usage: ubuntu.sh VERSION OUTDIR DRIVER.sh [CONFIG.json]    the image is made by: docker build --build-arg V=24.04 -t shellrail-test:24.04 tests/ubuntu
ROOT=$(cd "$(dirname "$0")/.." && pwd) OUT=$(realpath -m "$2"); mkdir -p "$OUT"; chmod 777 "$OUT"; D=$(realpath "$3") C=${4:+$(realpath "$4")}
exec docker run --rm --init --network none --memory 3g --cpus 3 --device /dev/fuse --cap-drop ALL --cap-add SETUID --cap-add SETGID --security-opt no-new-privileges -u 12345:$(id -g) -v "$ROOT:/src:ro" -v "$OUT:/out" -v "$D:/driver.sh:ro" ${C:+-v "$C:/config.json:ro"} \
  -e HOME=/tmp -e TMPDIR=/tmp -e LANG=C.UTF-8 $(for v in NOWATCH ANYVERSION POPUPS OPTS NAME STEPS ICONS SIZE SIZE2 SCHEME WALL ACCENT LIMIT LINES_MAX SOUND WELCOME SHOT TELL; do [ -n "${!v:-}" ] && echo "-e $v"; done) "shellrail-test:$1" bash -c '
  # GNOME wants a system bus: this one is empty
  # its own user, for its own share of file watchers; NOWATCH=1 uses them all up, as other apps can
  [ -z "$NOWATCH" ] || { python3 -I -c "import ctypes,time; l=ctypes.CDLL(None); n=0
while l.inotify_init() >= 0: n+=1
print(n, flush=True); time.sleep(999)" & sleep 1; }
  export DBUS_SYSTEM_BUS_ADDRESS=$(dbus-daemon --session --fork --print-address); exec bash /src/tests/headless.sh /out /driver.sh "$@"' - ${C:+/config.json}
