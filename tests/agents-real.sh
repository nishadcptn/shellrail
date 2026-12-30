# The real Claude Code and Codex against a pretend AI server, answered with clicks in the bar. Needs both programs; uses no account. usage: headless.sh OUTDIR tests/agents-real.sh looks/capsules.json
FAKE=$ROOT/tests/agents-server.py TERMPY=$ROOT/tests/agents-term.py REAL_CLAUDE=${REAL_CLAUDE:-$(which claude)} REAL_CODEX=${REAL_CODEX:-$(which codex)}; . <(sed -n 2,3p $ROOT/tests/input.sh) >/dev/null; E=$XDG_DATA_HOME/gnome-shell/extensions/shellrail@nishadcptn.github.io; C=$XDG_CONFIG_HOME/shellrail/config.json; PORT=18770
cd $BOX; python3 $FAKE $PORT & sleep .4; mkdir -p $HOME/.claude $HOME/.codex $HOME/{a,b,c}
python3 -I - $HOME $PORT <<'P'
import json,sys
h,p=sys.argv[1:]; json.dump({'theme':'dark','hooks':{'Stop':[{'hooks':[{'type':'command','command':'true'}]}]}},open(h+'/.claude/settings.json','w'))
json.dump({'hasCompletedOnboarding':True,'theme':'dark','lastOnboardingVersion':'9','customApiKeyResponses':{'approved':['sk-ant-fake-key-000000000000'[-20:]],'rejected':[]},'projects':{h+'/'+d:{'hasTrustDialogAccepted':True,'hasCompletedProjectOnboarding':True} for d in 'abc'}},open(h+'/.claude.json','w'))
open(h+'/.codex/config.toml','w').write(f'model="fake"\nmodel_provider="fake"\napproval_policy="on-request"\nsandbox_mode="read-only"\ncheck_for_update_on_startup=false\n[model_providers.fake]\nname="fake"\nbase_url="http://127.0.0.1:{p}/v1"\nwire_api="responses"\nrequires_openai_auth=false\n'+''.join(f'[projects."{h}/{d}"]\ntrust_level="trusted"\n' for d in 'abc'))
P
cat > $E/on.js <<'J'
import {setHooks,isOn} from './apps/agents.js'; const p=ARGV[0]; for (const a of ['claude','codex']) print(a, setHooks(a,true,p).split('/').pop(), isOn(a));
J
gjs -m $E/on.js $E; rm $E/on.js; python3 -I -c "import json;j=json.load(open('$C'));j.setdefault('gnome',{})['agents']={'on':True};json.dump(j,open('$C','w'))"; sleep 1.2
see() { sh_eval "JSON.stringify([$APP.agents.requests.map(r=>r.agent+': '+r.parts[0].text),$APP.agents.working().length])"; }
say() { sh_eval "{const c=$APP.popups.current?.custom;const f=a=>{for(const c of a.get_children()){if(c.accessible_name==='$1')return c;const r=f(c);if(r)return r}};const b=f($APP.popups.current.actor),[x,y]=b.get_transformed_position(),[w,h]=b.get_transformed_size();global.sbClick(x+w/2,y+h/2);1}" >/dev/null; sleep 2; }
CL="env -u CLAUDECODE -u CLAUDE_CODE_ENTRYPOINT ANTHROPIC_BASE_URL=http://127.0.0.1:$PORT ANTHROPIC_API_KEY=sk-ant-fake-key-000000000000 CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 DISABLE_AUTOUPDATER=1 TERM=xterm-256color $REAL_CLAUDE --permission-mode default --model claude-sonnet-5-6"; T="python3 $TERMPY"
(cd $HOME/a; $T a 12 '4:make a file;5:\r' -- $CL > $OUT/a.txt 2>&1) & sleep 6.5; echo "claude asks: $(see)"; at agents-asking; sleep 1; shot claude; say 'Allow once'; echo "allowed: $(ls $HOME/a) $(see)"; sleep 4
(cd $HOME/b; $T b 11 '4:make a file;5:\r' -- env TERM=xterm-256color $REAL_CODEX --dangerously-bypass-hook-trust > $OUT/b.txt 2>&1) & sleep 6.5; echo "codex asks: $(see)"; at agents-asking; sleep 1; shot codex; say Deny; echo "denied: [$(ls $HOME/b)] $(see)"; sleep 3
(cd $HOME/c; $T c 11 '4:make a file;5:\r;8:\r' -- $CL > $OUT/c.txt 2>&1) & sleep 6.5; echo "asks: $(see)"; sleep 3.5; echo "yes in the terminal: $(ls $HOME/c) $(see)"; sleep 2; echo "closed: $(see)"
grep -c "Allowed by" $OUT/a.txt; grep -c "from the" $OUT/b.txt; kill %1
