sleep 1.5; bar --palette; sleep .7; shot palette-empty; type() { sh_eval "$APP.palette.entry.text='$1'" >/dev/null; sleep .4; shot "palette-$2"; }; type 'term' search; type '5 km in mi' answer; type 'tom 9 invoice' web
sh_eval "$APP.palette.close()" >/dev/null; bar --later '25m tea'; bar --later 'tom 9 invoice #acme'; bar --later 'idea rewrite it'; bar --popup later >/dev/null; sleep .8; shot later
gnome-extensions prefs capsule-bar@nishadcptn.github.io & sleep 3.5; shot prefs1; sh_eval 'JSON.stringify(global.get_window_actors().map(a=>a.meta_window.title))'
