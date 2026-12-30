#!/bin/sh
# Build dist/shellrail.zip and its checksum for a GitHub release.
set -e; cp "$(dirname "$0")/../get.sh" "$(dirname "$0")/../docs/get.sh"  # the website serves its own copy
cd "$(dirname "$0")/.."; rm -rf dist; mkdir -p dist/x; cp -r extension/. dist/x; cp LICENSE dist/x/LICENSE; glib-compile-schemas --strict dist/x/schemas
(cd dist/x && find . -type f | LC_ALL=C sort | zip -qX ../shellrail.zip -@); rm -rf dist/x
cd dist; sha256sum shellrail.zip > shellrail.zip.sha256; cat shellrail.zip.sha256
