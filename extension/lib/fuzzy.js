// Palette matching: letters in order, best at the start of words. Case and accents don't matter.
export const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function score(query, text) {
    const q = fold(query).replace(/\s+/g, ''), t = fold(text);
    if (!q) return 0;
    const exact = t.indexOf(fold(query));
    let best = -1;
    if (exact >= 0) best = 1000 - exact + (exact === 0 || /\W/.test(t[exact - 1]) ? 500 : 0) - t.length * 0.5;
    let at = -1, total = 0, run = 0;
    for (const c of q) {
        // Prefer the next word start over the next plain match.
        let i = t.indexOf(c, at + 1);
        if (i < 0) return best;
        if (i !== at + 1) {
            for (let j = i; j >= 0; j = t.indexOf(c, j + 1)) if (j === 0 || /\W/.test(t[j - 1])) { if (rest(t, j, q, c)) i = j; break; }
        }
        run = i === at + 1 ? run + 1 : 0;
        total += 10 + run * 8 + (i === 0 || /\W/.test(t[i - 1]) ? 25 : 0) - Math.min(8, i - at - 1);
        at = i;
    }
    return Math.max(best, total - t.length * 0.3);
}
function rest(t, from, q, c) {
    let at = from;
    for (const x of q.slice(q.indexOf(c) + 1)) { at = t.indexOf(x, at + 1); if (at < 0) return false; }
    return true;
}
/** items: [{title, subtitle?, keywords?}]; usage: Map-like {key: {count, last}} */
export function search(query, items, {limit = 60, usage = {}, now = Date.now()} = {}) {
    const boost = i => { const u = usage[i.key]; return u ? Math.min(120, u.count * 12) * Math.exp(-(now - u.last) / (14 * 864e5)) : 0; };
    return items.map((item, n) => {
        const s = Math.max(score(query, item.title), ...(item.keywords ?? []).map(k => score(query, k) - 40), item.subtitle ? score(query, `${item.subtitle} ${item.title}`) - 60 : -1);
        return {item, n, s: s > 0 ? s + boost(item) : -1};
    }).filter(x => x.s > 0).sort((a, b) => b.s - a.s || a.n - b.n).slice(0, limit).map(x => x.item);
}
