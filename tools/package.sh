#!/bin/sh
# Build dist/capsule-bar.zip and its checksum for a GitHub release.
set -e
cd "$(dirname "$0")/.."; rm -rf dist; mkdir -p dist/x; cp -r extension/. dist/x; cp LICENSE dist/x/LICENSE; glib-compile-schemas --strict dist/x/schemas
(cd dist/x && find . -type f | LC_ALL=C sort | zip -qX ../capsule-bar.zip -@); rm -rf dist/x
cd dist; sha256sum capsule-bar.zip > capsule-bar.zip.sha256; cat capsule-bar.zip.sha256
