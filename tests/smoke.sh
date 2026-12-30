sleep 2.5; sh_eval 'let e=Main.extensionManager.lookup("gnome-stable-bar@local"); JSON.stringify([e.state,e.error])'
bar --status | head -c 1800; echo; shot bar
