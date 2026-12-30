sleep 1; gjs -m $ROOT/tests/window.js & sleep 1.5; sh_eval "global.display.focus_window?.maximize();1" >/dev/null; sleep .8; bar --popup system >/dev/null; sleep 1.5; shot shadow
