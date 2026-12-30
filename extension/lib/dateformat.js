// The parts of ICU date patterns ("EEE d MMM  HH:mm") that clock widgets use.
const pad = (v, w) => String(v).padStart(w, '0');
export function isoWeek(y, m, d) {
    const t = new Date(Date.UTC(y, m, d)); const day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
}
function parts(date, timeZone) {
    if (!timeZone) return {y: date.getFullYear(), M: date.getMonth(), d: date.getDate(), H: date.getHours(), m: date.getMinutes(), s: date.getSeconds(), w: date.getDay()};
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric'})
        .formatToParts(date).map(x => [x.type, Number(x.value)]));
    return {y: p.year, M: p.month - 1, d: p.day, H: p.hour, m: p.minute, s: p.second, w: new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay()};
}
export function formatDate(date, pattern, {timeZone, locale} = {}) {
    const p = parts(date, timeZone);
    const day = new Date(Date.UTC(p.y, p.M, p.d));
    const name = opt => new Intl.DateTimeFormat(locale, {timeZone: 'UTC', ...opt}).format(day);
    const one = t => {
        const l = t.length;
        switch (t[0]) {
        case 'y': return l === 2 ? pad(p.y % 100, 2) : pad(p.y, l);
        case 'M': case 'L': return l === 1 ? String(p.M + 1) : l === 2 ? pad(p.M + 1, 2) : name({month: l === 3 ? 'short' : l === 4 ? 'long' : 'narrow'});
        case 'd': return pad(p.d, l);
        case 'E': case 'c': case 'e': return name({weekday: l <= 3 ? 'short' : l === 4 ? 'long' : 'narrow'});
        case 'H': return pad(p.H, l);
        case 'h': return pad(p.H % 12 || 12, l);
        case 'k': return pad(p.H || 24, l);
        case 'm': return pad(p.m, l);
        case 's': return pad(p.s, l);
        case 'a': return p.H < 12 ? 'AM' : 'PM';
        case 'w': return pad(isoWeek(p.y, p.M, p.d), l);
        case 'z': case 'Z': return new Intl.DateTimeFormat('en-US', {timeZone, timeZoneName: 'short'}).formatToParts(date).find(x => x.type === 'timeZoneName')?.value ?? '';
        default: return t;
        }
    };
    let out = '';
    for (const m of pattern.matchAll(/'((?:[^']|'')*)'|([A-Za-z])\2*|[^A-Za-z']+/g))
        out += m[1] !== undefined ? (m[1].replaceAll("''", "'") || "'") : m[2] ? one(m[0]) : m[0];
    return out;
}
const DATE = /[yMLdEcew]/, TIME = /[Hhkmsaz]/;
/** The date and time halves of a pattern, for clocks that draw them apart. */
export function splitPattern(pattern) {
    const tokens = [...pattern.matchAll(/'(?:[^']|'')*'|([A-Za-z])\1*|[^A-Za-z']+/g)].map(m => m[0]);
    const pick = re => {
        const idx = tokens.map((t, i) => re.test(t[0]) ? i : -1).filter(i => i >= 0);
        return idx.length ? tokens.slice(idx[0], idx.at(-1) + 1).filter((t, i, a) => /^[A-Za-z]/.test(t) ? re.test(t[0]) : true).join('') : '';
    };
    return {date: pick(DATE), time: pick(TIME)};
}
export const showsSeconds = pattern => /s/.test(pattern.replace(/'[^']*'/g, ''));
