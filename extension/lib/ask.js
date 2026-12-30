// Search and ask: the choices, how Claude and Codex are run, and how their answers are read.
import {parseColor, luminance} from './style.js';

export const ASKS = [
    {id: 'button', name: 'Button in the bar', about: 'Opens a panel underneath'},
    {id: 'island', name: 'Island', about: 'Hangs from the edge and grows'},
    {id: 'search', name: 'In search only', about: 'Nothing new in the bar'},
    {id: 'off', name: 'Off', about: 'Search stays as it was'},
];
export const ENGINES = {google: 'Google', claude: 'Claude', codex: 'Codex'};
export const WEB = {google: ['Google', 'https://www.google.com/search?q='], duckduckgo: ['DuckDuckGo', 'https://duckduckgo.com/?q='], bing: ['Bing', 'https://www.bing.com/search?q='], brave: ['Brave', 'https://search.brave.com/search?q='], kagi: ['Kagi', 'https://kagi.com/search?q='], ecosia: ['Ecosia', 'https://www.ecosia.org/search?q=']};
/** The web search chosen for the command palette, as [name, address]. */
export const webSearch = config => WEB[config.commandPalette?.webSearch] ?? WEB.google;
export const askOptions = config => { const a = config.gnome?.ask ?? {}; return {style: ASKS.some(x => x.id === a.style) ? a.style : 'button', start: a.start in ENGINES ? a.start : 'last'}; };

/** The button or island as a widget. The island needs the center, so whatever is there moves left. */
export function withAskWidget(config) {
    const {style} = askOptions(config), bar = config.bar ?? {}; if (!['button', 'island'].includes(style) || config.widgets.some(w => w.type === 'ask')) return config;
    if (style === 'island') { config.widgets = [...config.widgets.map(w => ['notchLeft', 'center', 'notchRight'].includes(w.position) ? {...w, position: 'left'} : w), {id: 'ask', type: 'ask', island: true, position: 'center', overflow: 'never', style: {paddingHorizontal: 0, paddingVertical: 0, offsetY: (bar.position === 'bottom' ? 1 : -1) * ((bar.marginVertical ?? bar.margin ?? 0) + (bar.offset ?? 0))}}]; return config; }
    const accent = config.tokens?.accent ?? config.defaults?.accent ?? '#0a84ff', pill = !!config.groupDefaults?.background, c = parseColor(accent, 'dark');
    config.widgets = [...config.widgets, {id: 'ask', type: 'ask', position: 'center', overflow: 'never', style: pill ? {background: accent, foreground: c && luminance(c) > 0.6 ? '#1c1c1f' : '#ffffff', cornerRadius: config.groupDefaults.cornerRadius ?? 15, paddingHorizontal: 9} : {paddingHorizontal: 8}}]; return config;
}

const RULES = 'You answer questions in a small panel on a Linux desktop. Be brief and plain: a few sentences or a short list. Put commands and code in fenced code blocks. You have no tools and no internet, and you can’t see the user’s files or screen. When a question needs those, say so and suggest what to do instead.';
/** Both are started so that they can only answer: no tools, no commands, no extensions, and nothing saved. */
export const askArgs = (engine, folder) => engine === 'claude'
    ? ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--tools', '', '--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands', '--no-chrome', '--no-session-persistence', '--system-prompt', RULES]
    : ['exec', '--json', '--sandbox', 'read-only', '--ephemeral', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules', '--no-subagents', ...['shell_tool', 'unified_exec', 'code_mode_host', 'apps', 'plugins', 'hooks', 'browser_use', 'browser_use_external', 'in_app_browser', 'computer_use', 'view_image', 'image_generation', 'multi_agent', 'tool_suggest', 'shell_snapshot'].flatMap(f => ['--disable', f]), '-C', folder, '-'];
const talk = turns => turns.filter(t => t.a).map(t => `Question: ${t.q}\n\nAnswer: ${t.a.trim()}`).join('\n\n');
/** What is sent: the question, with the conversation before it when it's a follow-up. */
export function askPrompt(engine, turns, now = new Date()) { const past = talk(turns.slice(0, -1)); return [engine === 'codex' ? RULES : '', `Today is ${now.toDateString()}.`, past && `The conversation so far:\n\n${past}`, `${past ? 'Follow-up question' : 'Question'}: ${turns.at(-1).q}`].filter(Boolean).join('\n\n'); }
/** The first message for a normal session in a terminal. */
export function terminalPrompt(turns) { const past = talk(turns); return past ? `Here is a conversation we had in another window. Read it, then wait for my next message.\n\n${past}` : turns.at(-1)?.q ?? ''; }

/** One line of output as {add?, done?, error?}. */
export function readEvent(engine, line) {
    let j; try { j = JSON.parse(line); } catch { return {}; } if (!j || typeof j !== 'object') return {};
    if (engine === 'claude') { if (j.type === 'stream_event' && j.event?.delta?.type === 'text_delta') return {add: j.event.delta.text ?? ''}; if (j.type === 'result') return {done: true, ...(j.is_error ? {error: String(j.result || j.subtype || 'Claude couldn’t answer.')} : {})}; return {}; }
    if (j.type === 'item.completed' && j.item?.type === 'agent_message') return {add: `${j.item.text ?? ''}\n\n`}; if (j.type === 'turn.completed') return {done: true}; if (j.type === 'turn.failed' || j.type === 'error') return {error: String(j.error?.message ?? j.message ?? 'Codex couldn’t answer.')}; return {};
}

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = s => s.split(/(`[^`\n]+`)/).map((p, i) => i % 2 ? `<tt>${esc(p.slice(1, -1))}</tt>` : esc(p).replace(/\[([^\]\n]+)\]\((https?:[^)\s]+)\)/g, '$1 ($2)').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')).join('');
/** An answer as text and code blocks. Text is Pango markup with everything from the answer escaped. */
export function answerBlocks(text) {
    const out = []; let code = null, lines = []; const flush = () => { const t = lines.join('\n').trim(); if (t) out.push({type: 'text', markup: t.split('\n').map(l => { const h = /^#{1,6}\s+(.*)/.exec(l), b = /^(\s*)[-*]\s+(.*)/.exec(l); return h ? `<b>${inline(h[1].replace(/\*\*/g, ''))}</b>` : b ? `${b[1]}•  ${inline(b[2])}` : inline(l); }).join('\n')}); lines = []; };
    for (const l of text.split('\n')) { if (/^\s*```/.test(l)) { if (code) { out.push({type: 'code', text: code.join('\n')}); code = null; } else { flush(); code = []; } } else (code ?? lines).push(l); }
    if (code) out.push({type: 'code', text: code.join('\n')}); else flush(); return out;
}
