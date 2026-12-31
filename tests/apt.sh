#!/bin/bash
# Install, use, update and remove the .deb with apt inside another Ubuntu version, in Docker without a network. Needs dist/ (tools/package.sh).
# usage: apt.sh VERSION OUTDIR
ROOT=$(cd "$(dirname "$0")/.." && pwd) OUT=$(realpath -m "$2"); mkdir -p "$OUT"; W=$(mktemp -d "${TMPDIR:-/tmp}/sbapt.XXXXXX"); trap 'gpgconf --homedir "$W/key" --kill all 2>/dev/null; rm -rf "$W"' EXIT
mkdir -m 700 "$W/key"; mkdir -p "$W/repo/tools" "$W/repo/dist" "$W/web/apt"; cp "$ROOT/tools/apt.sh" "$W/repo/tools"
gpg --homedir "$W/key" --batch --quiet --passphrase '' --quick-gen-key 'Test key' ed25519 sign never 2>/dev/null
publish() { cp "$1" "$W/repo/dist/shellrail.deb"; bash "$W/repo/tools/apt.sh" "$W/key" "$W/web/$2" http://127.0.0.1:8000/apt/; }
publish "$ROOT/dist/shellrail.deb" apt >/dev/null 2>&1; dpkg-deb -R "$ROOT/dist/shellrail.deb" "$W/x"; sed -i 's/^Version: .*/Version: 9.9.0/' "$W/x/DEBIAN/control"; sed -i 's/"version-name": "[^"]*"/"version-name": "9.9.0"/' "$W/x"/usr/share/gnome-shell/extensions/*/metadata.json; dpkg-deb --root-owner-group -b "$W/x" "$W/new.deb" >/dev/null
cp -r "$W/web/apt" "$W/web/next"; publish "$W/new.deb" next >/dev/null 2>&1
# somebody changed the list without the key, and somebody changed the package
cp -r "$W/web/apt" "$W/web/list"; echo '# changed' >> "$W/web/list/Packages"; sed -i 's/Label: Shellrail/Label: Changed/' "$W/web/list/InRelease"; cp -r "$W/web/apt" "$W/web/package"; for f in "$W"/web/package/*.deb; do printf x | dd of="$f" bs=1 seek=9000 conv=notrunc 2>/dev/null; done
printf '{"releases":[{"version":"9.9.0","gnome":["46","47","48","49","50","51"],"sha256":"%064d","size":1000,"url":"http://127.0.0.1:8000/none.zip","notes":["A test version"]}]}' 0 > "$W/web/version.json"
touch -d "+5 seconds" "$W/web/next/InRelease"  # in the same second, the server would say nothing changed
chmod -R a+rX "$W/web"; chmod 755 "$W"
export LANG=C.UTF-8; part() { timeout -k 5 100 docker run --rm --init --network none --memory 3g --cpus 3 --device /dev/fuse -v "$ROOT:/src:ro" -v "$W/web:/web:ro" -v "$OUT:/shots" -e LANG=C.UTF-8 -e PART=$2 -e OWNER="$(id -u)" "shellrail-test:$1" bash /src/tests/ubuntu/apt-inside.sh > "$OUT/$2.txt" 2>&1; }
for p in install update remove; do part "$1" $p & done; wait; for p in install update remove; do echo "== $1 $p"; cat "$OUT/$p.txt"; done
