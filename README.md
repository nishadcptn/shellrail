# Stable Bar for GNOME

A customizable bar for GNOME Shell 48–50, inspired by [StableBar](https://github.com/stablebox/StableBar) for macOS. It's a separate, unofficial project: the code is new, while the configuration format and the 32 bundled themes come from StableBar (MIT, see `extension/themes/LICENSE-StableBar`).

## Install

    ./install.sh
    # log out and back in
    gnome-extensions enable gnome-stable-bar@local

Turn it off with `gnome-extensions disable gnome-stable-bar@local`, which brings GNOME's own panel back at once. Remove it with `./install.sh --uninstall`.

## Use

- Right-click the bar for settings. Everything lives in `~/.config/gnome-stable-bar/config.json`, reloaded when saved. A mistake in the file keeps the last working bar.
- **Bar Settings → Dock** restyles Ubuntu Dock as a side capsule or bottom dock, or moves your apps into the bar. Your own dock settings are saved first, and come back with “Ubuntu’s own” or when the extension is turned off.
- **Super+Shift+Space** opens the command palette.
- `extension/bin/stable-bar --help` lists the command line: refresh a widget, open a popup, send an event, check a file.
- StableBar's documentation describes the configuration. `"gnome": {"hidePanel": false}` keeps GNOME’s panel with the bar below it, and `"gnome": {"allScreens": true}` shows the bar on every screen instead of only the main one.

## Different from StableBar

- App menus work only for apps that publish theirs over D-Bus. Others get a basic app menu.
- Glass is a background blur, not Liquid Glass. It doesn't follow rounded corners exactly.
- Workspaces are GNOME's. AeroSpace, yabai and other macOS services aren't supported, and packages that call macOS commands won't work.
- Not included: Autopilot, Contextual HUD, answering agents' permission requests, the online store, per-app volume, sound boost, ducking and rewind, `bar.flow`, `bar.picture`, pinned popups.
- The shelf is a small window of its own.

## Test

    node --test tests/*.test.mjs
    tests/headless.sh OUTPUT_FOLDER tests/lifecycle.sh tests/all-widgets.json

The second runs a private, invisible GNOME session. It doesn't touch yours.
