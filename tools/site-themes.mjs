// Turn the real theme files into CSS values for the website: node tools/site-themes.mjs
import fs from 'node:fs';
import {loadConfig} from '../extension/lib/config.js';
import {applyLook, LOOKS} from '../extension/lib/looks.js';
import {parseColor, parseGradient, css, resolveStyle, padding, fontFamily, inherited} from '../extension/lib/style.js';

const root = new URL('../extension/', import.meta.url).pathname, base = JSON.parse(fs.readFileSync(`${root}default-config.json`, 'utf8')), W = {regular: 400, medium: 500, semibold: 600, bold: 700, heavy: 800, light: 300};
const paint = (v, ap) => { const g = parseGradient(v, ap); if (!g) return v == null ? null : css(parseColor(v, ap)); return `linear-gradient(${g.angle}deg,${g.colors.map((c, i) => `${css(c)} ${Math.round(g.stops[i] * 100)}%`).join(',')})`; };
const box = (s, ap, edges) => {
    const out = [], bg = paint(s.background, ap), line = paint(s.borderColor, ap), sh = s.background != null && s.shadowColor && parseColor(s.shadowColor, ap);
    if (bg) out.push(`background:${bg}`); out.push(`border-radius:${s.cornerRadius ?? 8}px`); if (line) out.push(`border${edges ? '-bottom' : ''}:${Math.max(1, Math.round(s.borderWidth ?? 1))}px solid ${line}`);
    if (sh) out.push(`box-shadow:${s.shadowOffsetX ?? 0}px ${s.shadowOffsetY ?? 2}px ${s.shadowRadius ?? 6}px ${css(sh)}`); return out.join(';');
};
function look(config, ap, accent = '#e95420') {
    const text = JSON.stringify(config), io = {home: '/', read: p => p === '/site/config.json' ? text : fs.readFileSync(p, 'utf8'), findTheme: id => `${root}themes/${id}`, findPackage: () => null};
    const c = loadConfig(io, '/site/config.json', {accent, appearance: ap}, 'laptop').config, d = resolveStyle([c.defaults]), b = c.bar ?? {}, bs = {cornerRadius: 0, ...(b.background !== undefined ? {background: b.background} : {}), ...b.style}, edge = bs.borderColor && bs.borderEdges !== 'all', tok = k => paint(c.tokens?.[k], ap);
    const w = c.workspaceDefaults ?? {}, kind = w.indicator ?? 'background', cell = {...inherited(d), paddingHorizontal: 7, cornerRadius: d.cornerRadius}, on = resolveStyle([cell, w.style], ['focused']), off = resolveStyle([cell, w.style], []);
    if (kind === 'background' && on.background == null) Object.assign(on, {background: on.accent ?? c.defaults?.accent, foreground: w.style?.states?.focused?.foreground ?? on.accentText ?? '#ffffff'});
    const p = padding(d), mark = w.indicatorStyle ?? {}, glow = d.background == null && d.shadowColor && css(parseColor(d.shadowColor, ap)), pop = resolveStyle([{cornerRadius: 16}, c.popupDefaults]);
    const groups = {}; for (const [n, g] of Object.entries(c.groups ?? {})) { const s = resolveStyle([c.groupDefaults, g.style]); if (s.background != null || s.borderColor != null) { const q = padding(s), edge = s.borderColor ? Math.max(1, Math.round(s.borderWidth ?? 1)) : 0, gap = Math.min(q.top, q.left) + edge, tall = Math.min(b.height ?? 40, Math.ceil((d.fontSize ?? 13) * 1.35) + 2 * p.top + 2 * gap); groups[n] = `${box(s, ap)};--tall:${tall}px;--pad:${gap - edge}px;--in:${tall - 2 * gap}px${s.background != null ? `;--round:${Math.max(2, (s.cornerRadius ?? 0) - gap)}px` : ''}`; } }
    return {
        bar: `${box(bs, ap, edge)};height:${(b.height ?? 40) - 2 * (b.marginVertical ?? b.margin ?? 0)}px;margin:${b.marginVertical ?? b.margin ?? 0}px ${b.marginHorizontal ?? b.margin ?? 0}px;padding:0 ${b.inset ?? 12}px${b.glass && b.glass.enabled !== false ? ';backdrop-filter:blur(18px)' : ''}`,
        text: `color:${paint(d.foreground, ap)};font-size:${d.fontSize ?? 13}px;font-weight:${W[d.fontWeight] ?? 400}${d.fontName && d.fontName !== 'system' ? `;font-family:${fontFamily(d.fontName).replace(/"/g, "'")}` : ''}${glow ? `;text-shadow:${d.shadowOffsetX ?? 0}px ${d.shadowOffsetY ?? 0}px ${d.shadowRadius ?? 4}px ${glow}` : ''}`,
        item: d.background != null || d.borderColor != null ? `${box(d, ap)};height:${d.height ?? 26}px;padding:0 ${Math.max(6, p.left)}px` : '',
        on: `${box({...on, ...(['underline', 'dot', 'none'].includes(kind) ? {background: null} : {})}, ap)};color:${paint(on.foreground, ap)}`, off: `color:${paint(off.foreground, ap)}`,
        line: kind === 'underline' || kind === 'dot' ? `background:${paint(mark.background ?? on.accent ?? d.accent, ap)};height:${mark.height ?? 2}px${kind === 'dot' ? `;width:${mark.width ?? 5}px;border-radius:9px` : ''}` : '',
        groups, pop: `${box({...pop, background: pop.background ?? '#222226'}, ap)};color:${paint(pop.foreground, ap) ?? tok('text')};--card:${tok('surfaceRaised')};--dim:${tok('textMuted')};--track:${tok('track')};--acc:${tok('accent')}`, dark: ap === 'dark',
    };
}
const both = (config, accent) => ({dark: look(config, 'dark', accent), light: look(config, 'light', accent)});
const themes = fs.readdirSync(`${root}themes`).filter(d => fs.existsSync(`${root}themes/${d}/config.json`)).map(id => { const m = JSON.parse(fs.readFileSync(`${root}themes/${id}/package.json`, 'utf8')); return {id, name: m.name, about: m.description, by: m.author, ...both({...base, theme: {id}})}; }).sort((a, b) => a.name.localeCompare(b.name));
const looks = Object.fromEntries(LOOKS.map(l => { const c = structuredClone(base); return [l.id, both(applyLook(c, l))]; }));
fs.writeFileSync(new URL('../docs/themes.js', import.meta.url), `// Made by tools/site-themes.mjs from extension/themes. Don't edit.\nexport const LOOKS = ${JSON.stringify(looks)};\nexport const THEMES = ${JSON.stringify(themes)};\n`);
console.log(themes.length, 'themes,', Object.keys(looks).join(' '), fs.statSync(new URL('../docs/themes.js', import.meta.url)).size, 'bytes');
// The same list as plain HTML, for search engines and browsers without JavaScript; the page replaces it with live previews.
const page = new URL('../docs/themes.html', import.meta.url), esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
fs.writeFileSync(page, fs.readFileSync(page, 'utf8').replace(/<!-- themes -->[\s\S]*<!-- \/themes -->/, () => `<!-- themes -->\n${themes.map(t => `<article id="${t.id}"><h3>${esc(t.name)}</h3><p>${esc(t.about)}</p></article>`).join('\n')}\n<!-- /themes -->`));
