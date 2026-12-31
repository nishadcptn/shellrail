#!/bin/sh
# Add dist/shellrail.deb to the apt repository the website serves, and sign it.
# usage: apt.sh KEYDIR [FOLDER] [ADDRESS]    KEYDIR is a GnuPG folder that holds only the signing key. Keep it private and backed up.
set -eu; cd "$(dirname "$0")/.."; umask 022
export GNUPGHOME=$(realpath "$1"); out=${2:-docs/apt} url=${3:-https://shellrail.space/apt/} new=$PWD/dist/shellrail.deb
key=$(gpg --batch --with-colons -K | awk -F: '$1=="fpr"{print $10; exit}'); [ -n "$key" ] || { echo "No signing key in $1." >&2; exit 1; }
mkdir -p "$out"; cd "$out"; file=shellrail_$(dpkg-deb -f "$new" Version)_all.deb
# a published version never changes: apt would call it damaged for people who have the old list
if [ -e "$file" ] && ! cmp -s "$new" "$file"; then echo "$file is already published with other contents. Raise the version instead." >&2; exit 1; fi
cp "$new" "$file"; ls shellrail_*_all.deb | sort -V | head -n -2 | xargs -r rm
apt-ftparchive packages . > Packages; gzip -9nkf Packages
# The website can serve an old list next to a new one for some minutes. Fetching lists by their checksum avoids mixing them, so the ones before stay too.
mkdir -p by-hash/SHA256; for f in Packages Packages.gz; do cp $f "by-hash/SHA256/$(sha256sum $f | cut -d' ' -f1)"; done; ls -t by-hash/SHA256 | tail -n +7 | sed 's#^#by-hash/SHA256/#' | xargs -r rm
{ printf 'Origin: Shellrail\nLabel: Shellrail\nSuite: stable\nArchitectures: all amd64 arm64\nAcquire-By-Hash: yes\nDescription: Shellrail, a bar for GNOME\nDate: %s\nSHA256:\n' "$(LC_ALL=C date -Ru)"; for f in Packages Packages.gz; do printf ' %s %s %s\n' "$(sha256sum $f | cut -d' ' -f1)" "$(stat -c %s $f)" $f; done; } > Release
gpg --batch --yes -u "$key" --clearsign -o InRelease Release; gpg --batch --yes -u "$key" -abo Release.gpg Release
{ printf 'X-Repolib-Name: Shellrail\nTypes: deb\nURIs: %s\nSuites: ./\nSigned-By:\n' "$url"; gpg --batch --armor --export "$key" | sed 's/^$/./; s/^/ /'; } > shellrail.sources
gpg --batch --verify Release.gpg Release 2>/dev/null; echo "$out has $(ls shellrail_*_all.deb | xargs), signed by $key"
