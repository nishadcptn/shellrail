#!/bin/bash
# The part of tests/apt.sh that runs in the container, as root. The desktop belongs to the user "bar".
ID=shellrail@nishadcptn.github.io SYS=/usr/share/gnome-shell/extensions/$ID H=/home/bar; export DEBIAN_FRONTEND=noninteractive
mkdir -p /srv/w /out /etc/apt/off; chown bar /out; mv /etc/apt/sources.list /etc/apt/sources.list.d/* /etc/apt/off/ 2>/dev/null; dpkg --add-architecture i386; ln -sfn /web/apt /srv/w/apt; ln -s /web/version.json /srv/w/; (cd /srv/w && exec python3 -I -m http.server -b 127.0.0.1 8000 >/tmp/web.log 2>&1) & sleep 1
say() { printf '%-22s %s\n' "$1" "$2"; }
E="HOME=$H USER=bar LANG=C.UTF-8 XDG_RUNTIME_DIR=/tmp/run XDG_CURRENT_DESKTOP=ubuntu:GNOME GSETTINGS_BACKEND=keyfile NO_AT_BRIDGE=1 PATH=$PATH"; install -d -o bar -m 700 /tmp/run
cat > /tmp/lib.sh <<'EOF'
sh_eval() { gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell --method org.gnome.Shell.Eval "$1" 2>&1; }
shot() { gdbus call --session --dest org.gnome.Shell.Screenshot --object-path /org/gnome/Shell/Screenshot --method org.gnome.Shell.Screenshot.Screenshot false false "/out/$1.png" >/dev/null 2>&1; }
APP='Main.extensionManager.lookup("shellrail@nishadcptn.github.io").stateObj.app'
see() { sh_eval "const e=Main.extensionManager.lookup('shellrail@nishadcptn.github.io'),u=e?.stateObj?.app?.updates; JSON.stringify({state:e?.state,path:e?.path,version:e?.metadata?.['version-name'],release:u?.release?.version,pending:u?.pending,panel:Main.layoutManager.panelBox.visible})"; }
dock() { gsettings get org.gnome.shell.extensions.dash-to-dock dock-position; gsettings get org.gnome.shell.extensions.dash-to-dock extend-height; }
EOF
u() { local bus=; [ -f /tmp/run/addr ] && bus="DBUS_SESSION_BUS_ADDRESS=$(cat /tmp/run/addr)"; env -i $E $bus setpriv --reuid=bar --regid=bar --init-groups bash -c "cd; . /tmp/lib.sh; $1" 2>&1; }
login() { rm -f /tmp/run/addr; u 'exec dbus-run-session -- bash -c "echo \$DBUS_SESSION_BUS_ADDRESS > /tmp/run/addr; exec gnome-shell --headless --unsafe-mode --no-x11 --virtual-monitor 1600x900"' >> /tmp/shell.log & for i in $(seq 60); do sleep .3; [ -f /tmp/run/addr ] && u 'sh_eval Main.layoutManager._startingUp' | grep -q 'true, .false' && break; done; u 'sh_eval "Main.overview.hide()"' >/dev/null; sleep 2; }
logout() { pkill -u bar -x gnome-shell; sleep 2; }  # its session bus ends with it
export DBUS_SYSTEM_BUS_ADDRESS=$(setpriv --reuid=bar --regid=bar --init-groups dbus-daemon --session --fork --print-address); E="$E DBUS_SYSTEM_BUS_ADDRESS=$DBUS_SYSTEM_BUS_ADDRESS"
u 'gsettings set org.gnome.shell welcome-dialog-last-shown-version 99; gsettings set org.gnome.shell enabled-extensions "[\"ubuntu-dock@ubuntu.com\"]"; gsettings set org.gnome.shell.extensions.dash-to-dock dock-position LEFT; gsettings set org.gnome.shell.extensions.dash-to-dock extend-height true'
# Files saves these at the first login. Settings are one plain file here, not dconf, so it could overwrite what the bar saves at the same moment
u 'gsettings set org.gnome.nautilus.preferences migrated-gtk-settings true; gsettings set org.gtk.gtk4.Settings.FileChooser sort-directories-first true; gsettings set org.gtk.gtk4.Settings.FileChooser show-hidden false'

# as the instructions say; PART says what to look at, so the parts can run at the same time
curl -fsSL http://127.0.0.1:8000/apt/shellrail.sources -o /etc/apt/sources.list.d/shellrail.sources
[ $PART != install ] || for bad in list package; do ln -sfn /web/$bad /srv/w/apt; say "changed $bad:" "$( (apt-get update && apt-get install -y shellrail) 2>&1 | grep -E '^(E|W|Err)' | cut -c1-150 | head -2 | tr '\n' '|'; dpkg -s shellrail >/dev/null 2>&1 && echo ' INSTALLED' || echo ' nothing installed')"; rm -rf /var/lib/apt/lists/* /var/cache/apt/archives/*.deb; done
ln -sfn /web/apt /srv/w/apt; say "update:" "$(apt-get update 2>&1 | grep -E '^(E|W|N|Err)|Reading' | tr '\n' '|')"; say "lists by checksum:" "$(grep -c 'by-hash' /tmp/web.log)"
apt-get install -y shellrail 2>&1 | grep -E '^(E|W|N|Setting|To start)'; say "files:" "$(dpkg -V shellrail && echo intact), $(ls -l $SYS/bin/shellrail | cut -c1-10), $(readlink -f /usr/bin/shellrail)"

if [ $PART = install ]; then
# somebody who had the copy from the website, with hooks and Meet turned on
u "unzip -q -d /tmp/z /src/dist/shellrail.zip 2>/dev/null; mkdir -p ~/.local/share/gnome-shell/extensions ~/.claude ~/.codex ~/.config/google-chrome; mv /tmp/z ~/.local/share/gnome-shell/extensions/$ID; echo '{\"theme\":\"dark\"}' > ~/.claude/settings.json
cat > /tmp/on.mjs <<EOF
const d='file://$H/.local/share/gnome-shell/extensions/$ID', p='$H/.local/share/gnome-shell/extensions/$ID'; const a=await import(d+'/apps/agents.js'), m=await import(d+'/apps/meet.js'); a.setHooks('claude',true,p); a.setHooks('codex',true,p); m.setMeet(true,p);
EOF
gjs -m /tmp/on.mjs"
say "with sudo:" "$(shellrail --on 2>&1; echo $?)"; say "website installer:" "$(u 'sh /src/get.sh')"
u 'shellrail --on'; say "again:" "$(u 'shellrail --on' | tail -1)"
say "saved paths:" "old $(cat $H/.claude/settings.json $H/.codex/hooks.json $H/.local/share/shellrail/meet-host | grep -c "$H/.local/share/gnome-shell"), new $(cat $H/.claude/settings.json $H/.codex/hooks.json $H/.local/share/shellrail/meet-host | grep -c $SYS), theme kept $(grep -c dark $H/.claude/settings.json), first copy clean $(grep -c shellrail@ $H/.claude/settings.json.before-shellrail)"
exit; fi
u 'shellrail --on' | tail -1
u "mkdir -p ~/.config/shellrail; python3 -I -c \"import json;j=json.load(open('/src/looks/capsules.json'));j.setdefault('gnome',{})['updates']={'url':'http://127.0.0.1:8000/version.json'};j['gnome']['dock']={'style':'bottom'};json.dump(j,open('$H/.config/shellrail/config.json','w'))\""
login; say "after login:" "$(u see)"; say "check:" "$(u 'shellrail --validate' | tail -1)"; sleep 2; say "dock:" "$(u dock | xargs)"
if [ $PART = update ]; then
u 'sh_eval "$APP.updates._hour();1"' >/dev/null; sleep 2; say "new version:" "$(u see)"; u 'sh_eval "$APP.updates.open();1"' >/dev/null; sleep 3; u 'shot news'; u 'sh_eval "global.display.focus_window?.delete(0);1"' >/dev/null
mv /etc/apt/sources.list.d/shellrail.sources /tmp/; u 'sh_eval "$APP.updates.open();1"' >/dev/null; sleep 3; u 'shot downloaded; sh_eval "global.display.focus_window?.delete(0);1"' >/dev/null; mv /tmp/shellrail.sources /etc/apt/sources.list.d/
ln -sfn /web/next /srv/w/apt; apt-get update >/dev/null 2>&1; apt-get install -y --only-upgrade shellrail 2>&1 | grep -E '^(E|W|Setting|To start)'; sleep 2; say "updated, same login:" "$(u see)"; sleep 5; say "5 seconds later:" "$(u see)"
logout; login; say "next login:" "$(u see)"
else
say "off:" "$(u 'shellrail --off' | tail -1) $(u 'sleep 1; see; dock' | xargs)"; say "on:" "$(u 'shellrail --on') $(u 'sleep 1; see; dock' | xargs)"
apt-get remove -y shellrail 2>&1 | grep -E '^(E|W|dpkg|Removing)'; sleep 7; say "removed:" "$(u see)"; say "dock:" "$(u dock | xargs)"; say "enabled:" "$(u 'gsettings get org.gnome.shell enabled-extensions')"; say "files left:" "$(find $SYS /usr/bin/shellrail 2>/dev/null | wc -l), settings kept $(ls $H/.config/shellrail)"; u 'shot removed'; fi
logout; grep -E "shellrail|JS ERROR" /tmp/shell.log | grep -v "already disposed" | sort | uniq -c | head; cp /out/*.png /shots/; chown -R "$OWNER" /shots
