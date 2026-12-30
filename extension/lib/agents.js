// Permission requests from Claude Code and Codex: what they ask, shown in full, and the hooks that bring them here.
import {isObject} from './config.js';
import {parseColor, luminance} from './style.js';

export const AGENTS = {claude: 'Claude', codex: 'Codex'};
/** More than this can't be read in a popup, so the terminal has to do. */
export const LONGEST = 20000;
/** Characters that hide, reorder or fake text are written out, such as ‹U+202E›. */
export const visible = t => String(t).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u2028-\u202f\u205f-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufffb]|[\u{e0000}-\u{e0fff}]|[\ud800-\udfff]/gu, c => `‹U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}›`);
const text = v => visible(typeof v === 'string' ? v : JSON.stringify(v, null, 2) ?? '');
const WANTS = {Bash: 'run a command', Monitor: 'run a command', apply_patch: 'change files', Edit: 'change a file', MultiEdit: 'change a file', Write: 'write a file', NotebookEdit: 'change a notebook', Read: 'read a file', WebFetch: 'open a web page', WebSearch: 'search the web', AskUserQuestion: 'ask you something', ExitPlanMode: 'show you a plan'};
/** These need more than yes or no. */
const TERMINAL = new Set(['AskUserQuestion', 'ExitPlanMode']);

/** What a hook sent, as {agent, session, cwd, wants, parts: [{label?, text, code?, tone?}], answerable, why}. Nothing that would be allowed is left out. Null when it can't be read. */
export function readRequest(agent, j) {
    if (!AGENTS[agent] || !isObject(j) || typeof j.tool_name !== 'string' || !j.tool_name) return null; const tool = j.tool_name, input = isObject(j.tool_input) ? {...j.tool_input} : {input: j.tool_input}, parts = [], take = (k, label, more) => { if (typeof input[k] !== 'string') return; parts.push({label, text: text(input[k]), code: true, ...more}); delete input[k]; };
    const says = typeof input.description === 'string' ? input.description : ''; if (says) delete input.description;
    if (['Bash', 'Monitor', 'apply_patch'].includes(tool)) take('command'); if (['Edit', 'Write', 'NotebookEdit', 'Read', 'MultiEdit'].includes(tool)) take('file_path', 'File'); if (tool === 'Edit') { take('old_string', 'Takes out', {tone: 'out'}); take('new_string', 'Puts in', {tone: 'in'}); } if (tool === 'Write') take('content', 'Writes', {tone: 'in'}); if (tool === 'WebFetch') take('url', 'Address');
    if (input.sandbox_permissions === 'require_escalated') { parts.push({label: 'Access', text: 'Outside Codex’s sandbox'}); delete input.sandbox_permissions; }
    for (const [k, v] of Object.entries(input)) if (v !== undefined && v !== null) parts.push({label: visible(k), text: text(v), code: true}); if (says) parts.push({label: 'Its reason', text: text(says)});
    const long = parts.reduce((n, p) => n + p.text.length, 0) > LONGEST, ask = TERMINAL.has(tool), s = v => typeof v === 'string' ? v : '';
    return {agent, session: s(j.session_id), cwd: visible(s(j.cwd)), tool, wants: WANTS[tool] ?? `use ${visible(tool).slice(0, 80)}`, parts: long ? [] : parts, answerable: !long && !ask, why: ask ? 'This needs more than yes or no.' : long ? 'This is too long to show here.' : ''};
}
/** The answer both programs read. */
export const decision = (yes, event = 'PermissionRequest') => JSON.stringify({hookSpecificOutput: {hookEventName: event, decision: yes ? {behavior: 'allow'} : {behavior: 'deny', message: 'The user said no, from the bar on their desktop.'}}});

/** In Claude's session file: has the call that asked been answered? `s` = {id} is kept between calls. */
export function answeredIn(lines, tool, input, s) {
    const key = v => Array.isArray(v) ? v.map(key) : isObject(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, key(v[k])])) : v, want = JSON.stringify(key(input));
    for (const l of lines) { if (!l.includes('tool_use') && !l.includes('tool_result')) continue; let c; try { c = JSON.parse(l).message?.content; } catch { continue; } if (!Array.isArray(c)) continue; for (const x of c) { if (x?.type === 'tool_use' && x.name === tool && JSON.stringify(key(x.input)) === want) { s.id = x.id; s.done = false; } else if (x?.type === 'tool_result' && s.id && x.tool_use_id === s.id) s.done = true; } } return !!s.done;
}

export const agentOptions = config => { const a = config.gnome?.agents ?? {}; return {on: a.on === true, working: a.working !== false, always: a.always === true}; };
/** Its place in the bar: before the clock, colored while something waits. */
export function withAgents(config) {
    if (!agentOptions(config).on) return config; const accent = config.tokens?.accent ?? config.defaults?.accent ?? '#0a84ff', c = parseColor(accent, 'dark'), waiting = {background: accent, foreground: c && luminance(c) > 0.6 ? '#1c1c1f' : '#ffffff', fontWeight: 'bold', cornerRadius: config.groupDefaults?.cornerRadius ?? 10};
    const paint = w => ({...w, style: {...w.style, states: {...w.style?.states, waiting}}}); if (config.widgets.some(w => w.type === 'agents')) { config.widgets = config.widgets.map(w => w.type === 'agents' ? paint(w) : w); return config; }
    const pill = config.groupDefaults?.background ? {background: config.groupDefaults.background, borderColor: config.groupDefaults.borderColor, cornerRadius: config.groupDefaults.cornerRadius} : {}, list = [...config.widgets], at = list.findIndex(w => w.type === 'clock' && w.position === 'right'); list.splice(at < 0 ? list.length : at, 0, paint({id: 'agents-asking', type: 'agents', position: 'right', overflow: 'never', autoGroup: false, style: {...pill, paddingHorizontal: 11}})); config.widgets = list; return config;
}

const MARK = 'shellrail@nishadcptn.github.io/apps/agent-hook.js', EVENTS = {claude: ['PermissionRequest', 'UserPromptSubmit', 'Stop', 'SessionEnd'], codex: ['PermissionRequest', 'UserPromptSubmit', 'Stop', 'Interrupt']}, WAIT = {claude: 600, codex: 130}, quote = s => `'${s.replaceAll("'", "'\\''")}'`;
/** What to run. It does nothing once Shellrail is gone. */
export const hookCommand = (agent, path) => `if [ -f ${quote(`${path}/apps/agent-hook.js`)} ]; then exec gjs -m ${quote(`${path}/apps/agent-hook.js`)} ${agent}; fi`;
const ours = h => isObject(h) && typeof h.command === 'string' && h.command.includes(MARK);
/** The settings that get added, one for each event. */
export const hooksFor = (agent, path) => Object.fromEntries(EVENTS[agent].map(e => [e, {...(e === 'PermissionRequest' ? {matcher: '*'} : {}), hooks: [{type: 'command', command: hookCommand(agent, path), timeout: e === 'PermissionRequest' ? WAIT[agent] : 5}]}]));
export const hasHooks = j => Object.values(isObject(j?.hooks) ? j.hooks : {}).some(l => Array.isArray(l) && l.some(g => Array.isArray(g?.hooks) && g.hooks.some(ours)));
export function removeHooks(j) {
    if (!isObject(j.hooks)) return j; for (const [e, l] of Object.entries(j.hooks)) { if (!Array.isArray(l) || !l.some(g => Array.isArray(g?.hooks) && g.hooks.some(ours))) continue; j.hooks[e] = l.map(g => Array.isArray(g?.hooks) && g.hooks.some(ours) ? {...g, hooks: g.hooks.filter(h => !ours(h))} : g).filter(g => !Array.isArray(g?.hooks) || g.hooks.length); if (!j.hooks[e].length) delete j.hooks[e]; } if (!Object.keys(j.hooks).length) delete j.hooks; return j;
}
/** Added after what's there: Codex remembers what you trust by its place in the list. */
export function addHooks(j, agent, path) { if (j.hooks !== undefined && !isObject(j.hooks)) throw new Error('Its hooks aren’t in a form Shellrail knows.'); removeHooks(j); j.hooks ??= {}; for (const [e, g] of Object.entries(hooksFor(agent, path))) { if (j.hooks[e] !== undefined && !Array.isArray(j.hooks[e])) throw new Error('Its hooks aren’t in a form Shellrail knows.'); j.hooks[e] = [...(j.hooks[e] ?? []), g]; } return j; }
