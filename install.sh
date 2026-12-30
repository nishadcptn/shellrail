#!/bin/sh
# Copy the extension into your home folder. Nothing is turned on until you enable it.
set -e
cd "$(dirname "$0")"; id=shellrail@nishadcptn.github.io; dest="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$id"
if [ "$1" = --uninstall ]; then gnome-extensions disable "$id" 2>/dev/null || true; rm -rf "$dest"; echo "Removed. Your configuration is still in ~/.config/shellrail."; exit; fi
command -v glib-compile-schemas >/dev/null || { echo "Install libglib2.0-bin first." >&2; exit 1; }
rm -rf "$dest"; mkdir -p "$dest"; cp -r extension/. "$dest"; glib-compile-schemas "$dest/schemas"
[ ! -d "$(dirname "$dest")/capsule-bar@nishadcptn.github.io" ] || echo "Turn off Capsule Bar, its old name, first: gnome-extensions disable capsule-bar@nishadcptn.github.io"
echo "Installed. Log out and back in, then run: gnome-extensions enable $id"
