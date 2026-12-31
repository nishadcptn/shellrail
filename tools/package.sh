#!/bin/sh
# Build dist/shellrail.zip and its checksum for a GitHub release.
set -e; cp "$(dirname "$0")/../get.sh" "$(dirname "$0")/../docs/get.sh"  # the website serves its own copy
cd "$(dirname "$0")/.."; rm -rf dist; mkdir -p dist/x; cp -r extension/. dist/x; cp LICENSE dist/x/LICENSE; glib-compile-schemas --strict dist/x/schemas
# the same files always give the same zip, so its checksum can be checked by building it again
find dist/x -exec touch -d '2026-01-01T00:00:00Z' {} +; find dist/x -type f -exec chmod 644 {} +; chmod 755 dist/x/bin/shellrail
(cd dist/x && find . -type f | LC_ALL=C sort | TZ=UTC zip -qX ../shellrail.zip -@); rm -rf dist/x
cd dist; sha256sum shellrail.zip > shellrail.zip.sha256; cat shellrail.zip.sha256; cd ..; node tools/release.mjs; sh tools/deb.sh
