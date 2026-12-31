ARG V=24.04
FROM ubuntu:${V}
ARG V
ENV DEBIAN_FRONTEND=noninteractive
RUN if ! apt-get update -qq 2>/dev/null || ! apt-cache show gnome-shell >/dev/null 2>&1; then sed -i -E 's#https?://(archive|security)\.ubuntu\.com/ubuntu#http://old-releases.ubuntu.com/ubuntu#g' /etc/apt/sources.list.d/*.sources; apt-get update -qq; fi; \
 apt-get install -y -qq --no-install-recommends gnome-shell gnome-shell-extension-prefs gnome-shell-ubuntu-extensions gjs dbus dbus-daemon dbus-user-session python3 libglib2.0-bin gnome-text-editor adwaita-icon-theme yaru-theme-icon yaru-theme-gnome-shell fonts-ubuntu gir1.2-adw-1 libgl1-mesa-dri mesa-utils xdg-desktop-portal fuse3 procps ubuntu-wallpapers gnome-control-center-data zip unzip curl >/tmp/apt.log 2>&1 \
 || apt-get install -y -qq --no-install-recommends gnome-shell gnome-shell-extension-prefs gnome-shell-extension-ubuntu-dock gjs dbus dbus-user-session python3 libglib2.0-bin gnome-text-editor adwaita-icon-theme yaru-theme-icon yaru-theme-gnome-shell fonts-ubuntu gir1.2-adw-1 libgl1-mesa-dri fuse3 procps zip unzip curl >>/tmp/apt.log 2>&1 || { tail -20 /tmp/apt.log; exit 1; }
RUN useradd -m -u 1000 tester 2>/dev/null || true; gnome-shell --version
RUN apt-get install -y -qq --no-install-recommends librsvg2-common ubuntu-settings yaru-theme-gtk gnome-settings-daemon-common shared-mime-info gnome-calculator nautilus pipewire wireplumber pipewire-pulse >/tmp/apt2.log 2>&1 || { tail -20 /tmp/apt2.log; exit 1; }
RUN useradd -m -u 12345 bar
RUN apt-get install -y -qq --no-install-recommends gstreamer1.0-tools gstreamer1.0-plugins-base gstreamer1.0-plugins-good >/tmp/apt3.log 2>&1 || { tail -20 /tmp/apt3.log; exit 1; }
