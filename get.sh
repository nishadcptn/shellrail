#!/bin/sh
# Install, update or remove Shellrail for the current user. No sudo needed.
#   curl -fsSL https://shellrail.space/get.sh | sh
#   curl -fsSL https://shellrail.space/get.sh | sh -s -- --uninstall
set -eu
id=shellrail@nishadcptn.github.io
old=capsule-bar@nishadcptn.github.io  # its name until 0.4.0
base=${SHELLRAIL_URL:-https://github.com/nishadcptn/shellrail/releases/latest/download}
all=${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions
dest=$all/$id
shell=org.gnome.shell
apt=/var/lib/dpkg/info/shellrail.list  # there when it came from apt or a .deb

fail() { echo "Shellrail: $*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || fail "'$1' is missing. On Ubuntu, run: sudo apt install $2"; }

# add an ID to one of GNOME's lists, enabled-extensions or disabled-extensions, or remove it
list_add() {
    now=$(gsettings get $shell "$1")
    case $now in
        *"'$2'"*) return ;;
        '@as []' | '[]') new="['$2']" ;;
        *) new="${now%]}, '$2']" ;;
    esac
    gsettings set $shell "$1" "$new"
}
list_remove() {
    now=$(gsettings get $shell "$1")
    case $now in *"'$2'"*) ;; *) return 0 ;; esac
    gsettings set $shell "$1" "$(printf '%s' "$now" | sed "s/'$2', //; s/, '$2'//; s/'$2'//")"
}

# Turning it off first lets it put GNOME's panel and the original dock settings back.
remove() {
    gnome-extensions disable "$1" 2>/dev/null && sleep 1 || true
    list_remove enabled-extensions "$1"; list_remove disabled-extensions "$1"
    rm -rf "${all:?}/$1"
}

uninstall() {
    need gsettings libglib2.0-bin
    remove "$id"; [ ! -d "$all/$old" ] || remove "$old"
    [ ! -e "$apt" ] || { echo "Shellrail is off. To remove it from this computer, run: sudo apt remove shellrail"; return; }
    echo "Shellrail is removed. Your settings are still in ~/.config/shellrail."
}

install() {
    [ ! -e "$apt" ] || fail "it's already installed with apt. Turn it on with: shellrail --on. To update it, run: sudo apt update && sudo apt install --only-upgrade shellrail"
    need gnome-shell gnome-shell; need gsettings libglib2.0-bin; need curl curl; need sha256sum coreutils; need gnome-extensions gnome-shell
    version=$(gnome-shell --version 2>/dev/null | sed 's/[^0-9]*\([0-9]*\).*/\1/')
    case "$version" in 4[6-9]|5[01]) ;; *) fail "this version needs GNOME 46 to 51, and you have GNOME ${version:-(unknown)}. Nothing was changed." ;; esac
    tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT; trap 'exit 1' INT TERM
    echo "Downloading Shellrail…"
    curl -fsSL --retry 2 -o "$tmp/shellrail.zip" "$base/shellrail.zip" || fail "the download failed. Check your connection and try again."
    curl -fsSL --retry 2 -o "$tmp/shellrail.zip.sha256" "$base/shellrail.zip.sha256" || fail "the download failed. Check your connection and try again."
    (cd "$tmp" && sha256sum -c shellrail.zip.sha256 >/dev/null 2>&1) || fail "the download is damaged. Nothing was changed. Please try again."
    [ -d "$dest" ] && done="updated" || done="installed"
    gnome-extensions install --force "$tmp/shellrail.zip" || fail "GNOME couldn't install the download."
    chmod +x "$dest/bin/shellrail"
    gjs -m "$dest/apps/moved.js" 2>/dev/null || true  # for people who used apt before
    list_remove disabled-extensions "$id"; list_add enabled-extensions "$id"
    [ ! -d "$all/$old" ] || { remove "$old"; echo "Shellrail replaces Capsule Bar and will use its settings."; }
    echo "Shellrail is $done. Log out and back in to start it."
    [ "$(gsettings get $shell disable-user-extensions)" = false ] || echo "Extensions are turned off on this computer. Turn them on in the Extensions app first."
}

# Everything runs from here, so a download that stops halfway does nothing.
[ "$(id -u)" != 0 ] || fail "run this as yourself, without sudo."
case ${1:-} in
    '') install ;;
    --uninstall) uninstall ;;
    *) fail "unknown option '$1'. The only option is --uninstall." ;;
esac
