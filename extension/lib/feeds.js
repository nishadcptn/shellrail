// The parts of the weather, countdown, world clock and web value sources that need no desktop.
const DAY = 864e5;
/** "2027-01-11", or "01-11" for every year. */
export function daysUntil(until, now = new Date()) {
    const m = /^(?:(\d{4})-)?(\d{1,2})-(\d{1,2})$/.exec(String(until ?? '').trim()); if (!m) return null; const [, y, mo, d] = m.map(Number), today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()), at = year => Date.UTC(year, mo - 1, d); if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    let t = at(m[1] ? y : now.getFullYear()); if (!m[1] && t < today) t = at(now.getFullYear() + 1); return Math.round((t - today) / DAY);
}
export const daysText = n => n === null ? 'No date' : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : n > 0 ? `${n} days` : `${-n} days ago`;

/** WMO weather codes, as Open-Meteo reports them: [words, icon by day, icon by night]. */
const W = [[0, 'Clear', 'weather-clear-symbolic', 'moon'], [1, 'Mostly clear', 'cloud.sun', 'weather-few-clouds-night-symbolic'], [2, 'Partly cloudy', 'cloud.sun', 'weather-few-clouds-night-symbolic'], [3, 'Cloudy', 'cloud'], [48, 'Fog', 'cloud.fog'], [57, 'Drizzle', 'drop'], [67, 'Rain', 'cloud.rain'], [77, 'Snow', 'cloud.snow'], [82, 'Showers', 'cloud.rain'], [86, 'Snow showers', 'cloud.snow'], [99, 'Thunderstorm', 'cloud.bolt']];
export function weatherLook(code, day = true) { const [, words, sun, night] = W.find(([max]) => code <= max) ?? W[3]; return {words, icon: day ? sun : night ?? sun}; }
/** The place meant by "Kochi" or "Kochi, India": the named region's, else the biggest. */
export function pickPlace(results, wanted) {
    const f = s => String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(), area = wanted.split(',').slice(1).map(f).filter(Boolean), list = (results ?? []).filter(r => area.every(a => [r.country, r.country_code, r.admin1, r.admin2].some(x => f(x) === a))); return [...list].sort((a, b) => (b.population ?? 0) - (a.population ?? 0))[0] ?? null;
}
export function weatherOutput(json, place, dayName) {
    const c = json.current, d = json.daily, deg = v => `${Math.round(v)}°`, look = weatherLook(c.weather_code, c.is_day !== 0);
    return {text: deg(c.temperature_2m), icon: look.icon, fields: {now: deg(c.temperature_2m), words: look.words, place}, lists: {days: d.time.map((t, i) => ({day: i ? dayName(t) : 'Today', icon: weatherLook(d.weather_code[i]).icon, words: weatherLook(d.weather_code[i]).words, high: deg(d.temperature_2m_max[i]), low: deg(d.temperature_2m_min[i])}))}};
}
/** "Tokyo, Asia/Kolkata, new york" → [{zone, city}]. `known`: every time zone name. */
export function readZones(value, known) {
    const f = s => s.toLowerCase().replaceAll('_', ' ').trim(); return String(value ?? '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 8).map(s => { const zone = known.find(z => f(z) === f(s)) ?? known.find(z => f(z.split('/').at(-1)) === f(s)); return zone ? {zone, city: s.includes('/') ? zone.split('/').at(-1).replaceAll('_', ' ') : s.replace(/(^|\s)\S/g, x => x.toUpperCase())} : {zone: null, city: s}; });
}
/** One value of a web answer. `spec` is a path, or {path, format, currency, prefix, suffix}. */
export function pick(json, spec) {
    const o = typeof spec === 'object' && spec ? spec : {path: spec}, v = o.path ? String(o.path).split('.').reduce((x, k) => x?.[k], json) : json?.body ?? json; if (v == null || typeof v === 'object') return ''; let t = String(v); const n = Number(v);
    if (o.format && Number.isFinite(n)) { const digits = Math.abs(n) >= 1000 ? 0 : 2; if (o.format === 'number') t = new Intl.NumberFormat('en-US', {maximumFractionDigits: digits}).format(n); else if (o.format === 'change') t = `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(1)}%`; else if (o.format === 'currency') { try { t = new Intl.NumberFormat('en-US', {style: 'currency', currency: String(o.currency ?? 'usd').toUpperCase(), currencyDisplay: 'narrowSymbol', minimumFractionDigits: 0, maximumFractionDigits: digits}).format(n); } catch { /* not a currency */ } } }
    return `${o.prefix ?? ''}${t.split('\n')[0].slice(0, 200)}${o.suffix ?? ''}`;
}
