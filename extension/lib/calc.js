// Answers the palette works out as you type: math, units, bases, colors, dates and time zones. No eval.
const FUNCS = {sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, ln: Math.log, log: Math.log10, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil};
export function evaluate(src) {
    const s = src.replace(/×/g, '*').replace(/÷/g, '/').replace(/(\d)[ _](?=\d{3}(?!\d))/g, '$1');
    const toks = s.match(/\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|[a-z]+|\*\*|[-+*/^%()]|\S/gi) ?? [];
    let i = 0;
    const fail = () => { throw new Error('not math'); };
    const sum = () => { let v = product(); while (toks[i] === '+' || toks[i] === '-') v = toks[i++] === '+' ? v + product() : v - product(); return v; };
    const product = () => {
        let v = unary();
        for (;;) {
            const t = toks[i];
            if (t === '*') { i++; v *= unary(); } else if (t === '/') { i++; v /= unary(); } else if (t === '%') { i++; v %= unary(); } else if (t !== undefined && /^(\(|[a-z\d.])/i.test(t)) v *= power(); else return v;
        }
    };
    const unary = () => toks[i] === '-' ? (i++, -unary()) : toks[i] === '+' ? (i++, unary()) : power();
    const power = () => { const b = atom(); if (toks[i] === '^' || toks[i] === '**') { i++; return b ** unary(); } return b; };
    const atom = () => {
        const t = toks[i++];
        if (t === undefined) fail();
        if (t === '(') { const v = sum(); if (toks[i++] !== ')') fail(); return v; }
        if (/^[\d.]/.test(t)) return Number(t);
        const l = t.toLowerCase();
        if (l === 'pi') return Math.PI;
        if (l === 'e') return Math.E;
        if (FUNCS[l] && toks[i] === '(') { i++; const v = sum(); if (toks[i++] !== ')') fail(); return FUNCS[l](v); }
        return fail();
    };
    const v = sum();
    if (i !== toks.length || !Number.isFinite(v)) fail();
    return v;
}
export const formatNumber = v => Number.isInteger(v) && Math.abs(v) < 1e15 ? String(v) : String(Number(v.toPrecision(10)));

const U = {};
const unit = (kind, factor, ...names) => names.forEach(x => (U[x] = {kind, factor}));
unit('length', 1, 'm', 'meter', 'meters', 'metre', 'metres'); unit('length', 1000, 'km', 'kilometers', 'kilometres'); unit('length', 0.01, 'cm'); unit('length', 0.001, 'mm');
unit('length', 1609.344, 'mi', 'mile', 'miles'); unit('length', 0.9144, 'yd', 'yard', 'yards'); unit('length', 0.3048, 'ft', 'foot', 'feet'); unit('length', 0.0254, 'in', 'inch', 'inches');
unit('mass', 1, 'g', 'gram', 'grams'); unit('mass', 1000, 'kg', 'kilo', 'kilos'); unit('mass', 0.001, 'mg'); unit('mass', 453.59237, 'lb', 'lbs', 'pound', 'pounds'); unit('mass', 28.349523125, 'oz', 'ounce', 'ounces'); unit('mass', 1e6, 't', 'tonne', 'tonnes');
unit('volume', 1, 'l', 'liter', 'liters', 'litre', 'litres'); unit('volume', 0.001, 'ml'); unit('volume', 0.01, 'cl'); unit('volume', 0.2365882365, 'cup', 'cups'); unit('volume', 3.785411784, 'gal', 'gallon', 'gallons'); unit('volume', 0.0147867648, 'tbsp'); unit('volume', 0.00492892159, 'tsp'); unit('volume', 0.473176473, 'pint', 'pints');
unit('time', 1, 's', 'sec', 'second', 'seconds'); unit('time', 60, 'min', 'minute', 'minutes'); unit('time', 3600, 'h', 'hr', 'hour', 'hours'); unit('time', 86400, 'day', 'days'); unit('time', 604800, 'week', 'weeks'); unit('time', 0.001, 'ms');
unit('speed', 1, 'm/s'); unit('speed', 1 / 3.6, 'km/h', 'kmh', 'kph'); unit('speed', 0.44704, 'mph'); unit('speed', 0.514444, 'kn', 'knots');
for (const [i, p] of ['k', 'm', 'g', 't', 'p'].entries()) { unit('data', 1000 ** (i + 1), `${p}b`); unit('data', 1024 ** (i + 1), `${p}ib`); }
unit('data', 1, 'b', 'byte', 'bytes');
const TEMP = {c: [v => v, v => v], f: [v => (v - 32) * 5 / 9, v => v * 9 / 5 + 32], k: [v => v - 273.15, v => v + 273.15]};
const temp = u => ({c: 'c', '°c': 'c', celsius: 'c', f: 'f', '°f': 'f', fahrenheit: 'f', k: 'k', kelvin: 'k'})[u];

export function convert(value, from, to) {
    from = from.toLowerCase(); to = to.toLowerCase();
    if (temp(from) && temp(to)) return TEMP[temp(to)][1](TEMP[temp(from)][0](value));
    const a = U[from], b = U[to];
    return a && b && a.kind === b.kind ? value * a.factor / b.factor : null;
}

const CITY = {tokyo: 'Asia/Tokyo', london: 'Europe/London', paris: 'Europe/Paris', zurich: 'Europe/Zurich', berlin: 'Europe/Berlin', 'new york': 'America/New_York', nyc: 'America/New_York', sf: 'America/Los_Angeles', 'san francisco': 'America/Los_Angeles', 'los angeles': 'America/Los_Angeles', chicago: 'America/Chicago', toronto: 'America/Toronto', vancouver: 'America/Vancouver', victoria: 'America/Vancouver', delhi: 'Asia/Kolkata', mumbai: 'Asia/Kolkata', kochi: 'Asia/Kolkata', bangalore: 'Asia/Kolkata', india: 'Asia/Kolkata', ist: 'Asia/Kolkata', dubai: 'Asia/Dubai', singapore: 'Asia/Singapore', sydney: 'Australia/Sydney', 'hong kong': 'Asia/Hong_Kong', pst: 'America/Los_Angeles', pt: 'America/Los_Angeles', est: 'America/New_York', et: 'America/New_York', cet: 'Europe/Paris', utc: 'UTC', gmt: 'UTC'};
const offset = (zone, at) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric'}).formatToParts(at).map(x => [x.type, Number(x.value)]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(at / 1000) * 1000;
};
const clock = (at, zone) => new Intl.DateTimeFormat('en-GB', {timeZone: zone, weekday: 'short', hour: '2-digit', minute: '2-digit'}).format(at);

function times(q, now) {
    let m = /^(?:time in |now in )(.+)$/.exec(q) ?? /^(.+) time$/.exec(q);
    if (m && CITY[m[1]]) return {title: clock(now, CITY[m[1]]), detail: `Now in ${m[1]}`};
    m = /^(\d{1,2})(?::(\d\d))?\s*(am|pm)?\s+(?:in )?(.+?)(?:\s+(?:in|to)\s+(.+))?$/.exec(q);
    if (!m || (!m[2] && !m[3]) || !CITY[m[4]] || (m[5] && !CITY[m[5]])) return null;
    let h = Number(m[1]); if (m[3]) h = h % 12 + (m[3] === 'pm' ? 12 : 0);
    if (h > 23) return null;
    const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const from = m[5] ? CITY[m[4]] : local, to = m[5] ? CITY[m[5]] : CITY[m[4]];
    const day = new Date(now.getTime() + offset(from, now));
    const wall = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), h, Number(m[2] ?? 0));
    return {title: clock(new Date(wall - offset(from, new Date(wall))), to), detail: `In ${m[5] ?? m[4]}`};
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function date(text, now) {
    if (text === 'today' || text === 'now') return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (text === 'tomorrow') return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    let m = /^(\d{4})-(\d\d?)-(\d\d?)$/.exec(text);
    if (m) return new Date(Number(m[1]), m[2] - 1, Number(m[3]));
    m = /^([a-z]{3})[a-z]* (\d{1,2})(?:,? (\d{4}))?$/.exec(text);
    if (!m || !MONTHS.includes(m[1])) return null;
    const d = new Date(Number(m[3] ?? now.getFullYear()), MONTHS.indexOf(m[1]), Number(m[2]));
    if (!m[3] && d < new Date(now.getFullYear(), now.getMonth(), now.getDate())) d.setFullYear(d.getFullYear() + 1);
    return d;
}
function shift(d, count, u) {
    const r = new Date(d);
    if (u.startsWith('day')) r.setDate(r.getDate() + count); else if (u.startsWith('week')) r.setDate(r.getDate() + 7 * count);
    else if (u.startsWith('month')) r.setMonth(r.getMonth() + count); else r.setFullYear(r.getFullYear() + count);
    return r;
}
function dates(q, now) {
    const show = d => ({title: new Intl.DateTimeFormat(undefined, {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'}).format(d), detail: 'Date'});
    let m = /^in (\d+) (days?|weeks?|months?|years?)$/.exec(q);
    if (m) return show(shift(date('today', now), Number(m[1]), m[2]));
    m = /^(\d+) (days?|weeks?|months?|years?) ago$/.exec(q);
    if (m) return show(shift(date('today', now), -m[1], m[2]));
    m = /^(.+?) ([+-]) (\d+) (days?|weeks?|months?|years?)$/.exec(q);
    if (m && date(m[1], now)) return show(shift(date(m[1], now), (m[2] === '-' ? -1 : 1) * m[3], m[4]));
    m = /^(days|weeks) until (.+)$/.exec(q);
    const to = m && date(m[2], now);
    if (!to) return null;
    const days = Math.round((to - date('today', now)) / 864e5);
    return m[1] === 'days' ? {title: `${days} days`, detail: `Until ${m[2]}`} : {title: `${formatNumber(Math.round(days / 7 * 10) / 10)} weeks`, detail: `Until ${m[2]}`};
}

function color(q) {
    let rgb;
    let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(q);
    if (m) { const h = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1]; rgb = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); }
    m = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(q);
    if (m) rgb = m.slice(1).map(Number);
    if (!rgb || rgb.some(v => v > 255)) return null;
    const [r, g, b] = rgb.map(v => v / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
    const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    const hex = `#${rgb.map(v => v.toString(16).padStart(2, '0')).join('')}`;
    return {title: hex, detail: `rgb(${rgb.join(', ')}) · hsl(${Math.round(h * 60)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`, color: hex};
}

/** {title, detail, color?} or null when the text isn't a question this can answer. */
export function answer(text, now = new Date()) {
    const q = text.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!q) return null;
    const c = color(q); if (c) return c;
    let m = /^(-?0x[0-9a-f]+|0b[01]+|0o[0-7]+)$/.exec(q);
    if (m) { const v = Number(q); return {title: String(v), detail: `0x${v.toString(16)} · 0b${v.toString(2)} · 0o${v.toString(8)}`}; }
    m = /^(\d+) (?:in|to) (hex|bin|oct)$/.exec(q);
    if (m) { const v = Number(m[1]); return {title: {hex: `0x${v.toString(16)}`, bin: `0b${v.toString(2)}`, oct: `0o${v.toString(8)}`}[m[2]], detail: `${v} in ${m[2]}`}; }
    m = /^(-?[\d.]+)\s*([°a-z/]+) (?:in|to|->) ([°a-z/]+)$/.exec(q);
    if (m) { const v = convert(Number(m[1]), m[2], m[3]); if (v !== null && Number.isFinite(v)) return {title: `${formatNumber(Number(v.toPrecision(6)))} ${m[3]}`, detail: `${m[1]} ${m[2]}`}; }
    const t = times(q, now) ?? dates(q, now); if (t) return t;
    if (/\d/.test(q) && /[-+*/^%×÷(]|pi/.test(q)) { try { return {title: formatNumber(evaluate(q)), detail: text.trim()}; } catch { /* not math */ } }
    return null;
}
