# Shellrail

A customizable top bar and dock for GNOME Shell, with looks, widgets, popups and a command palette.

**[See the website](https://shellrail.space/)**, [try all 32 themes](https://shellrail.space/themes.html), or [try the store’s widgets and icons](https://shellrail.space/store.html) in your browser.

![Shellrail with the Capsules look and the bottom dock](docs/desktop.png)

> **Shellrail was called Capsule Bar until version 0.4.0.** The install line below replaces it and keeps your settings.

> **Early version.** Made on Ubuntu 26.04. On other versions of Ubuntu it's been tested in containers, not yet on real computers. Expect rough edges, and please report them.

## Features

- **Three looks:** Clear, Glass and Capsules, plus 32 themes. Colors follow your GNOME accent and dark mode.
- **Widgets:** workspaces, app menus, CPU and memory, Wi-Fi, sound, battery, media, calendar, quick toggles, scripts and more, most with a detail popup.
- **Your dock, four ways:** Ubuntu's own, a side capsule, a bottom dock, or your apps inside the bar.
- **Windows and Chrome profiles:** see an app's open windows as pictures, and open Chrome in the profile you want. Chrome doesn't tell the desktop which profile a window uses, so this works for windows opened from the dock, or once you set it yourself.
- **Store:** widgets such as weather, world clocks and a countdown, icon packs and themes. Try one on your bar for a minute before installing. Each item says whether it runs commands or uses the internet, and shows any commands before you install it.
- **Your own widgets:** fill in a form to show text, days until a date, a value from a web address or a command’s result. Share it as a folder.
- **Music:** control Spotify, Rhythmbox, VLC or your browser from the bar, in three designs. Pin Spotify playlists by pasting their links, and replay recent songs. The recent list stays on your computer and can be turned off.
- **Sound:** choose a device, and set or mute the volume of each app that’s playing.
- **Pinned popups:** press the pin on a popup to keep it open while you work, and drag it where you want it.
- **Focus mode:** a timer in the bar for 25 minutes, 50 minutes or as long as you like. Notifications stay quiet and other widgets step aside until it ends. Start it from the logo menu, the command palette or `shellrail --focus 25`.
- **Arrange by dragging:** right-click the bar, choose **Arrange Widgets**, and drag them where you want them.
- **Share your setup:** save your look and widgets to one file in **Bar Settings → Configuration**. Your commands, web addresses, folders and playlists stay out of it, and opening a file shows what will change first.
- **Notifications:** read, clear and act on them in the calendar popup.
- **Command palette:** press <kbd>Super</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> to open apps, change settings, find files, do sums and convert units.
- **Keyboard shortcuts** for search, music, focus mode, arranging and more. See [the list](#keyboard-shortcuts).
- **Search and ask:** search the web, or ask Claude or Codex and read the answer in the bar. Choose a button, an island that hangs from the top edge, or just the command palette. Claude and Codex appear when their command-line apps are installed. They run without access to your files or commands, and your questions go to Anthropic or OpenAI through your own account.
- **Answer Claude and Codex from the bar:** when Claude Code or Codex needs your permission in a terminal, the bar shows the whole request, and you allow or deny that one. Off until you turn it on in **Bar Settings → Ask**, which first shows the lines it adds to their settings files. Codex also asks you to trust them once, with `/hooks`. If you keep many terminals in one window, as Orca does, also turn on **Ask in the bar even when its window is in use**. Turn it off there before you remove Shellrail; lines left behind do nothing.
- **Google Meet in the bar:** mute, stop your video, raise your hand or leave a call without looking for its tab. The controls are only there during a call, in one of three styles. Turn it on in **Bar Settings → Behavior → Meetings**. It needs a small add-on in Google Chrome, which you add once by hand in each profile you use for meetings. The add-on only runs on `meet.google.com` and sends nothing over the internet. If Google changes Meet's page, it may need an update.
- **Welcome setup:** choose a look, a dock and how search works the first time you start it.
- **Settings window** for everything, or a JSON file that reloads when you save it.
- **Updates from the bar:** a dot on the logo menu, a button or a notification tells you about a new version, and one click installs it. Nothing is downloaded until you press Update.
- **Easy to undo:** turning it off brings back GNOME's panel and your original dock settings.

| Widget Store | Make your own widget |
|---|---|
| ![The store window with widgets and icon packs](docs/store.png) | ![The New widget form, making a countdown](docs/make.png) |

| Settings | Apps in the bar, Glass look |
|---|---|
| ![The Music page in the settings window](docs/settings-window.png) | ![Apps in the bar with the Glass look](docs/in-bar.png) |

## Install

You need GNOME 46 to 51, which Ubuntu 24.04 to 26.10 have. To see yours, run `gnome-shell --version`. Run this, then log out and back in:

    curl -fsSL https://shellrail.space/get.sh | sh

It downloads the latest [release](https://github.com/nishadcptn/shellrail/releases), installs it for your user without `sudo`, and turns it on. You can [read the script](get.sh) first.

To update, choose **Update** in the logo menu when a dot appears on it, or run the same line again. On 0.5.0 or older, run the line once more to get this. Shellrail looks for a new version once a day by downloading [one small file](https://shellrail.space/version.json). It sends nothing about you, and you can turn it off in **Bar Settings → Behavior**.

To remove it and bring back GNOME's panel and your original dock:

    curl -fsSL https://shellrail.space/get.sh | sh -s -- --uninstall

The side and bottom docks restyle Ubuntu Dock, so they need it installed.

### Or install it with apt

Add Shellrail's repository once, and new versions arrive with your other updates:

    sudo curl -fsSL https://shellrail.space/apt/shellrail.sources -o /etc/apt/sources.list.d/shellrail.sources
    sudo apt update
    sudo apt install shellrail

Then turn it on, without `sudo`, and log out and back in:

    shellrail --on

The first file holds the address and the key that `apt` checks every download with. If you already use Shellrail from the line above, `shellrail --on` switches you to the `apt` copy and keeps your settings. The bar still tells you about new versions, and `apt` or Software Updater installs them.

To remove it, run this while you're logged in, so the bar can put GNOME's panel and your original dock back:

    sudo apt remove shellrail

If other people on the computer use it too, each of them should run `shellrail --off` first. To forget the repository as well, delete `/etc/apt/sources.list.d/shellrail.sources`.

Each [release](https://github.com/nishadcptn/shellrail/releases) also has a `shellrail.deb` to download. Installed that way, it doesn't update by itself.

<details>
<summary>Install by hand, or from the source code</summary>

Download `shellrail.zip` from the latest release and run:

    gnome-extensions install --force shellrail.zip

Or, from the source (needs `glib-compile-schemas`, in Ubuntu's `libglib2.0-bin` package):

    git clone https://github.com/nishadcptn/shellrail.git
    cd shellrail
    ./install.sh

Either way, log out and back in, then turn it on:

    gnome-extensions enable shellrail@nishadcptn.github.io

</details>

## Use

- Click the logo at the left end of the bar, then **Bar Settings…**, or right-click the bar.
- The configuration is in `~/.config/shellrail/config.json`. A mistake in the file keeps the last working bar.
- `shellrail --help` lists the commands (`extension/bin/shellrail` if you didn't install it with `apt`): turn the bar on or off, refresh a widget, open a popup, send an event, check a file.
- The format follows [StableBar's](https://github.com/stablebox/StableBar), so its documentation applies to most options. Extra options for GNOME are under `"gnome"`: `"hidePanel": false` keeps GNOME's panel, `"allScreens": true` shows the bar on every screen, and `"banners"` sets where new notifications pop up: `"right"`, `"center"` or `"left"`.

## Keyboard shortcuts

| Keys | What they do |
|---|---|
| <kbd>Super</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> | Search |
| <kbd>Super</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd> | Music player |
| <kbd>Super</kbd>+<kbd>Shift</kbd>+<kbd>A</kbd> | Ask Google, Claude or Codex |
| <kbd>Super</kbd>+<kbd>Shift</kbd>+<kbd>V</kbd> | Clipboard history |
| <kbd>Super</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd> | Start or stop focusing |
| <kbd>Super</kbd>+<kbd>Shift</kbd>+<kbd>C</kbd> | What Claude and Codex ask |
| <kbd>Super</kbd>+<kbd>Shift</kbd>+<kbd>U</kbd> | Mute or unmute your Google Meet call |
| <kbd>Super</kbd>+<kbd>Shift</kbd>+<kbd>E</kbd> | Arrange widgets |
| <kbd>Super</kbd>+<kbd>Shift</kbd>+<kbd>B</kbd> | Bar settings |
| <kbd>Super</kbd>+<kbd>Shift</kbd>+<kbd>K</kbd> | Show all shortcuts |
| <kbd>Super</kbd>+<kbd>S</kbd> | Quick settings |
| <kbd>Super</kbd>+<kbd>V</kbd> | Notifications |

Change them or turn them off in **Bar Settings → Behavior → Keyboard shortcuts**. If something else already uses the same keys, Shellrail leaves them alone and says so there. Clipboard history has to be turned on first, on the same page.

## Limits

- App menus work only for apps that publish theirs over D-Bus. Others get a basic menu.
- The Glass blur doesn't follow rounded corners exactly.
- StableBar features that depend on macOS aren't supported, nor are packages that call macOS commands. Also missing: Autopilot, Contextual HUD, StableBar’s own store and sound boost.

## Development

    npm test
    tests/headless.sh /tmp/out tests/lifecycle.sh tests/all-widgets.json

The second command runs a driver in a private, invisible GNOME session that doesn't touch yours. The other drivers are in `tests/`. `tools/package.sh` builds the release files and fills in `docs/version.json`, which installed copies read to find updates: add the new version and its notes there first, and publish the GitHub release before pushing that file. `tests/install.sh` tests installing them.

`tools/package.sh` also makes `dist/shellrail.deb`. `tools/apt.sh KEYDIR` adds it to the `apt` repository in `docs/apt` and signs it with the key in that GnuPG folder, and `tests/apt.sh 24.04 /tmp/out` installs, updates and removes it in Docker with a throwaway key.

To try another version of Ubuntu with its own GNOME, build its image once and run the drivers in Docker:

    docker build --build-arg V=24.04 -t shellrail-test:24.04 tests/ubuntu
    tests/versions.sh 24.04 /tmp/out

Store items live in `extension/store`: a `package.json`, and either a `config.json` or icons. `node tools/store-index.mjs extension/store --check` applies the store’s rules, and `tools/icon-packs.py` draws the icon packs. The online store is [shellrail-store](https://github.com/nishadcptn/shellrail-store).

## Credits and license

Inspired by [StableBar](https://github.com/stablebox/StableBar) for macOS. This is a separate, unofficial project, not affiliated with StableBar or GNOME. The code is new; the configuration format and the 32 bundled themes come from StableBar.

[MIT](LICENSE). The themes keep [StableBar's MIT license](extension/themes/LICENSE-StableBar).
