#!/bin/sh
# Copy the extension into your home folder. Nothing is turned on until you enable it.
set -e
cd "$(dirname "$0")"; id=capsule-bar@nishadcptn.github.io; dest="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$id"
if [ "$1" = --uninstall ]; then gnome-extensions disable "$id" 2>/dev/null || true; rm -rf "$dest"; echo "Removed. Your configuration is still in ~/.config/capsule-bar."; exit; fi
command -v glib-compile-schemas >/dev/null || { echo "Install libglib2.0-bin first." >&2; exit 1; }
rm -rf "$dest"; mkdir -p "$dest"; cp -r extension/. "$dest"; glib-compile-schemas "$dest/schemas"
echo "Installed. Log out and back in, then run: gnome-extensions enable $id"
