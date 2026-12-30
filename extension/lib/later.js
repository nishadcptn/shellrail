// Later: timers, reminders and ideas from one sentence.
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DEFAULTS = {morning: '09:00', afternoon: '14:00', evening: '19:00'};
const hm = s => s.split(':').map(Number);
const midnight = (d, add = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + add);
const tidy = s => s.replace(/\s+/g, ' ').replace(/^[\s,:-]+|[\s,:-]+$/g, '');

function duration(text) {
    const m = /(?:^|\s)(?:(\d+)\s*(?:h|hr|hrs|hours?)\s*(\d{1,2})?(?:\s*(?:m|min|mins|minutes?))?|(\d+)\s*(?:m|min|mins|minutes?)|(\d+)\s*(?:s|sec|secs|seconds?))(?=\s|$)/i.exec(text);
    if (!m) return null;
    const seconds = m[1] ? m[1] * 3600 + Number(m[2] ?? 0) * 60 : m[3] ? m[3] * 60 : Number(m[4]);
    return seconds ? {seconds, rest: tidy(text.replace(m[0], ' '))} : null;
}

/** → {kind: 'timer', seconds, title} | {kind: 'reminder', at: ms, title, repeat?} | {kind: 'idea', title}; plus project. */
export function parseLater(input, now = new Date(), settings = {}) {
    const cfg = {...DEFAULTS, ...settings};
    let text = tidy(input), project;
    text = tidy(text.replace(/(?:^|\s)#([\w-]+)/, (_, p) => { project = p; return ' '; }));
    const done = r => project ? {...r, project} : r;
    const plain = text.replace(/^(remind me|reminder)\s+(to\s+)?/i, '');
    const asked = plain !== text;

    if (/^idea\b/i.test(text)) return done({kind: 'idea', title: tidy(text.replace(/^idea\b/i, ''))});
    const timer = /^(?:start )?(?:an? )?(.*?)\s*timer(?: for)?\s*(.*)$/i.exec(text);
    if (timer) { const d = duration(`${timer[1]} ${timer[2]}`); if (d) return done({kind: 'timer', seconds: d.seconds, title: d.rest}); }
    const lead = /^\d/.test(text) ? duration(text) : null;
    if (lead && /^\d+\s*(h|m|s)/i.test(text)) return done({kind: 'timer', seconds: lead.seconds, title: lead.rest});

    let rest = ` ${plain} `, day = null, time = null, repeat = null;
    const take = (re, f) => { const m = re.exec(rest); if (m && f(m) !== false) { rest = rest.replace(m[0], ' '); return true; } return false; };

    take(/\severy (day|weekday|week|month)(?=\s)|\s(daily|weekdays)(?=\s)/i, m => { const w = (m[1] ?? m[2]).toLowerCase(); repeat = {day: 'day', daily: 'day', weekday: 'weekday', weekdays: 'weekday', week: 'week', month: 'month'}[w]; day = midnight(now); });
    if (!repeat) take(/\severy (sun|mon|tue|wed|thu|fri|sat)[a-z]*(?=\s)/i, m => { repeat = 'week'; day = nextDay(now, DAYS.indexOf(m[1].toLowerCase()), true); });
    const rel = /\sin (\d+)\s*(m|min|mins|minutes?|h|hr|hours?|days?|weeks?)?(?=\s)/i.exec(rest);
    if (rel) {
        const u = (rel[2] ?? 'm').toLowerCase(), n = Number(rel[1]);
        rest = rest.replace(rel[0], ' ');
        if (u.startsWith('d') || u.startsWith('w')) day = midnight(now, u.startsWith('w') ? n * 7 : n);
        else return done({kind: 'reminder', at: now.getTime() + n * (u.startsWith('h') ? 3600e3 : 60e3), title: tidy(rest)});
    }
    if (!day) {
        take(/\s(?:on )?(today|tonight|tomorrow|tom|next week)(?=\s)/i, m => {
            const w = m[1].toLowerCase();
            day = w === 'next week' ? nextDay(now, 1) : midnight(now, w.startsWith('tom') ? 1 : 0);
            if (w === 'tonight') time = hm(cfg.evening);
        }) || take(/\s(?:on )?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* (\d{1,2})(?=\s)/i, m => {
            day = new Date(now.getFullYear(), MONTHS.indexOf(m[1].toLowerCase()), Number(m[2]));
            if (day < midnight(now)) day.setFullYear(day.getFullYear() + 1);
        }) || take(/\s(?:on )?(sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?)(?=\s)/i, m => { day = nextDay(now, DAYS.indexOf(m[1].slice(0, 3).toLowerCase())); });
    }
    take(/\s(?:at )?(\d{1,2})(?::(\d\d))?\s*(am|pm)(?=\s)/i, m => { time = [m[1] % 12 + (m[3].toLowerCase() === 'pm' ? 12 : 0), Number(m[2] ?? 0)]; })
        || take(/\s(?:at )?(\d{1,2})(?::|h)(\d\d)?(?=\s)/i, m => { if (m[1] > 23) return false; time = [Number(m[1]), Number(m[2] ?? 0)]; })
        || take(day ? /\s(?:at )?(\d{1,2})(?=\s)/ : /\sat (\d{1,2})(?=\s)/, m => { if (m[1] > 23) return false; time = [Number(m[1]), 0]; });
    if (day || asked) take(/\s(?:in the |this )?(morning|noon|afternoon|evening)(?=\s)/i, m => { const w = m[1].toLowerCase(); time ??= w === 'noon' ? [12, 0] : hm(cfg[w]); });
    if (!day && !time) return done({kind: 'idea', title: tidy(input.replace(/(?:^|\s)#[\w-]+/, ' ')), needsTime: asked || undefined});
    const [h, m] = time ?? hm(cfg.morning);
    const at = new Date(day ?? midnight(now)); at.setHours(h, m, 0, 0);
    let due = at.getTime();
    if (repeat) while (due <= now.getTime() || (repeat === 'weekday' && [0, 6].includes(new Date(due).getDay()))) due = nextRepeat(due, repeat);
    else if (due <= now.getTime()) { at.setDate(at.getDate() + 1); due = at.getTime(); }
    return done({kind: 'reminder', at: due, title: tidy(rest), ...(repeat ? {repeat} : {})});
}
function nextDay(now, wd, todayOk = false) { const add = (wd - now.getDay() + 7) % 7; return midnight(now, add || (todayOk ? 0 : 7)); }
export function nextRepeat(ms, repeat) {
    const d = new Date(ms);
    if (repeat === 'month') d.setMonth(d.getMonth() + 1);
    else do d.setDate(d.getDate() + (repeat === 'week' ? 7 : 1)); while (repeat === 'weekday' && [0, 6].includes(d.getDay()));
    return d.getTime();
}
export function countdown(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    if (s < 3600) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor(s % 3600 / 60)}m`;
    return `${Math.floor(s / 86400)}d`;
}
