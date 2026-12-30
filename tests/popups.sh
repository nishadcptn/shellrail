sleep 2
sleep 1; for p in $POPUPS; do bar --popup $p | grep -q true || echo "popup $p did not open"; sleep .9; shot "$p"; sh_eval "$APP.popups.close(true)" | grep -v true; sleep .2; done
