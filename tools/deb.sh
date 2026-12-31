#!/bin/sh
# Build dist/shellrail.deb from dist/shellrail.zip, so both hold the same files. package.sh runs this.
set -e; cd "$(dirname "$0")/.."; umask 022
export SOURCE_DATE_EPOCH=1767225600  # the same files always give the same package
id=shellrail@nishadcptn.github.io v=$(sed -n 's/.*"version-name": "\(.*\)".*/\1/p' extension/metadata.json) d=dist/deb; rm -rf dist/deb; ext=$d/usr/share/gnome-shell/extensions/$id doc=$d/usr/share/doc/shellrail
mkdir -p "$ext" "$doc" $d/usr/bin $d/DEBIAN; unzip -q dist/shellrail.zip -d "$ext"; rm "$ext/LICENSE"; ln -s "../share/gnome-shell/extensions/$id/bin/shellrail" $d/usr/bin/shellrail
{ printf 'Format: https://www.debian.org/doc/packaging-manuals/copyright-format/1.0/\nUpstream-Name: Shellrail\nSource: https://github.com/nishadcptn/shellrail\n\nFiles: *\n%s\nLicense: Expat\n' "$(grep -i '^copyright' LICENSE | sed 's/^Copyright (c)/Copyright:/I')"; sed '1,/^Copyright/d' LICENSE | sed '1{/^$/d}; s/^$/./; s/^/ /'; } > "$doc/copyright"
python3 -I - "$v" <<'PY' | gzip -9n > "$doc/changelog.gz"
import json, sys
r = next(r for r in json.load(open('docs/version.json'))['releases'] if r['version'] == sys.argv[1])
print(f"shellrail ({r['version']}) stable; urgency=medium\n\n" + '\n'.join(f'  * {n}' for n in r['notes']) + '\n\n -- Nishad CP <cpnishadtn@gmail.com>  Thu, 01 Jan 2026 00:00:00 +0000')
PY
cat > $d/DEBIAN/control <<EOF
Package: shellrail
Version: $v
Architecture: all
Maintainer: Nishad CP <cpnishadtn@gmail.com>
Installed-Size: $(du -sk --apparent-size $d/usr | cut -f1)
Depends: gnome-shell (>= 46~), gjs, gir1.2-gtk-4.0, gir1.2-adw-1, libglib2.0-bin, curl
Suggests: gnome-shell-ubuntu-extensions, tesseract-ocr
Section: gnome
Priority: optional
Homepage: https://shellrail.space
Description: configurable bar for GNOME
 Shellrail replaces GNOME's top panel with a bar you can arrange and restyle,
 with themes, widgets, popups, a command palette, dock styles and a store.
 .
 After installing it, each person turns it on with "shellrail --on" and then
 logs out and back in.
EOF
cat > $d/DEBIAN/postinst <<'EOF'
#!/bin/sh
set -e
if [ "$1" = configure ] && [ -z "$2" ]; then echo "To start Shellrail, run 'shellrail --on' without sudo, then log out and back in."; fi
EOF
chmod 755 $d/DEBIAN/postinst
(cd $d && find usr -type f | LC_ALL=C sort | xargs -d '\n' md5sum > DEBIAN/md5sums); find $d -type d -exec chmod 755 {} +; find $d -exec touch -hd @$SOURCE_DATE_EPOCH {} +
dpkg-deb --root-owner-group -Zxz -b $d dist/shellrail.deb >/dev/null; rm -rf dist/deb; (cd dist; sha256sum shellrail.deb > shellrail.deb.sha256; cat shellrail.deb.sha256)
