sleep 2.5; F=$BOX/config/gnome-stable-bar/config.json
for t in $THEMES; do sed -i -E "s/\"theme\": *\{ *\"id\": *\"[a-z-]+\" *\}/\"theme\": {\"id\": \"$t\"}/" $F; sleep 1.1; bar --status | grep -q "\"theme\":\"$t\"" || echo "theme $t not applied"; shot "theme-$t"; done
