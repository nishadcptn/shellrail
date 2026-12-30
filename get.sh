#!/bin/sh
# Install, update or remove Capsule Bar for the current user. No sudo needed.
#   curl -fsSL https://raw.githubusercontent.com/nishadcptn/capsule-bar/master/get.sh | sh
#   curl -fsSL https://raw.githubusercontent.com/nishadcptn/capsule-bar/master/get.sh | sh -s -- --uninstall
set -eu
id=capsule-bar@nishadcptn.github.io
base=${CAPSULE_BAR_URL:-https://github.com/nishadcptn/capsule-bar/releases/latest/download}
dest=${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$id
shell=org.gnome.shell

fail() { echo "Capsule Bar: $*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || fail "'$1' is missing. On Ubuntu, run: sudo apt install $2"; }

# add or remove our ID in one of GNOME's lists: enabled-extensions or disabled-extensions
list_add() {
    now=$(gsettings get $shell "$1")
    case $now in
        *"'$id'"*) return ;;
        '@as []' | '[]') new="['$id']" ;;
        *) new="${now%]}, '$id']" ;;
    esac
    gsettings set $shell "$1" "$new"
}
list_remove() {
    now=$(gsettings get $shell "$1")
    case $now in *"'$id'"*) ;; *) return 0 ;; esac
    gsettings set $shell "$1" "$(printf '%s' "$now" | sed "s/'$id', //; s/, '$id'//; s/'$id'//")"
}

uninstall() {
    need gsettings libglib2.0-bin
    # Turning it off first lets it put GNOME's panel and the original dock settings back.
    gnome-extensions disable "$id" 2>/dev/null && sleep 1 || true
    list_remove enabled-extensions; list_remove disabled-extensions
    rm -rf "$dest"
    echo "Capsule Bar is removed. Your settings are still in ~/.config/capsule-bar."
}

install() {
    need gnome-shell gnome-shell; need gsettings libglib2.0-bin; need curl curl; need sha256sum coreutils; need gnome-extensions gnome-shell
    version=$(gnome-shell --version 2>/dev/null | sed 's/[^0-9]*\([0-9]*\).*/\1/')
    [ "$version" = 50 ] || fail "this version needs GNOME 50, and you have GNOME ${version:-(unknown)}. Nothing was changed."
    tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT; trap 'exit 1' INT TERM
    echo "Downloading Capsule Bar…"
    curl -fsSL --retry 2 -o "$tmp/capsule-bar.zip" "$base/capsule-bar.zip" || fail "the download failed. Check your connection and try again."
    curl -fsSL --retry 2 -o "$tmp/capsule-bar.zip.sha256" "$base/capsule-bar.zip.sha256" || fail "the download failed. Check your connection and try again."
    (cd "$tmp" && sha256sum -c capsule-bar.zip.sha256 >/dev/null 2>&1) || fail "the download is damaged. Nothing was changed. Please try again."
    [ -d "$dest" ] && done="updated" || done="installed"
    gnome-extensions install --force "$tmp/capsule-bar.zip" || fail "GNOME couldn't install the download."
    chmod +x "$dest/bin/capsule-bar"
    list_remove disabled-extensions; list_add enabled-extensions
    echo "Capsule Bar is $done. Log out and back in to start it."
    [ "$(gsettings get $shell disable-user-extensions)" = false ] || echo "Extensions are turned off on this computer. Turn them on in the Extensions app first."
}

# Everything runs from here, so a download that stops halfway does nothing.
[ "$(id -u)" != 0 ] || fail "run this as yourself, without sudo."
case ${1:-} in
    '') install ;;
    --uninstall) uninstall ;;
    *) fail "unknown option '$1'. The only option is --uninstall." ;;
esac
