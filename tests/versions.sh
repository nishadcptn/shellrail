#!/bin/bash
# Run the main drivers on one version of Ubuntu, a few at a time. Compare the .txt files with another version's.
# usage: versions.sh here|24.04|25.10|… OUTDIR [DRIVER…]
ROOT=$(cd "$(dirname "$0")/.." && pwd) V=$1 O=$(realpath -m "$2"); shift 2; mkdir -p "$O"; cd "$ROOT"
export POPUPS="clock quick-toggles system system-menu battery wifi sound" LIMIT=${LIMIT:-90}
one() { c=looks/capsules.json; [ "$1" = welcome ] && { export WELCOME=1; c=; }; if [ "$V" = here ]; then set -- "$1" tests/headless.sh; else set -- "$1" tests/ubuntu.sh "$V"; fi
  t=$1; shift; timeout $((LIMIT + 25)) "$@" "$O/$t" "tests/$t.sh" $c > "$O/$t.txt" 2>&1; echo "$t: $(tail -1 "$O/$t.txt" | cut -c1-80)"; }
export -f one; export V O
printf '%s\n' ${@:-shortcuts lifecycle arrange input store updates popups welcome setup focus windows banners dock agents prefs-pages} | xargs -P "${JOBS:-3}" -I{} bash -c 'one {}'
