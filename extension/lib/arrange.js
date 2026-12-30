// Moving widgets by editing the settings file's own list. Widgets from elsewhere, such as the dock in the bar, stay put.

/** Whether the order of the bar comes from the widget list alone. */
export const canArrange = json => Array.isArray(json?.widgets) && !Array.isArray(json.widgetOrder) && !Object.values(json.screens ?? {}).some(s => s?.layout);
/** `to`: {position} for an empty place, or {before: id} / {after: id}, and the group to join, if any. Returns whether anything changed. */
export function moveWidget(json, id, {position, before, after, group}) {
    const from = json.widgets.findIndex(w => w.id === id); if (from < 0) return false; const was = JSON.stringify(json.widgets), [w] = json.widgets.splice(from, 1), ref = json.widgets.findIndex(x => x.id === (before ?? after));
    // A widget can show somewhere else than its position says, so the place next to it is its own position.
    w.position = ref >= 0 ? json.widgets[ref].position ?? 'left' : position ?? w.position ?? 'left'; if (group) w.group = group; else delete w.group;
    if (ref >= 0) json.widgets.splice(before != null ? ref : ref + 1, 0, w); else { const last = json.widgets.findLastIndex(x => (x.position ?? 'left') === w.position); json.widgets.splice(last < 0 ? json.widgets.length : last + 1, 0, w); }
    return JSON.stringify(json.widgets) !== was;
}
export function hideWidget(json, id) { const w = json.widgets.find(x => x.id === id); if (!w || w.enabled === false) return false; w.enabled = false; return true; }

const SECTION = {left: 0, notchLeft: 1, center: 1, notchRight: 1, right: 2};
/** Where a widget dropped at `x` goes. `items`: what shows on the bar, [{id, position, own, x, width, run, group: {name, x, width}}], without the dragged one; `own` ones are in the settings file. Returns {to, mark}, with `mark` where to draw the line. */
export function dropAt(items, x, width, near = 60) {
    const gap = i => Math.max(i.x - x, x - i.x - i.width, 0), zone = x < width / 3 ? 0 : x > width * 2 / 3 ? 2 : 1, close = [...items].sort((a, b) => gap(a) - gap(b))[0], pool = close && gap(close) <= near ? [close] : items.filter(i => SECTION[i.position] === zone), ref = pool.sort((a, b) => gap(a) - gap(b))[0];
    if (!ref) return {to: {position: ['left', 'center', 'right'][zone]}, mark: [12, width / 2, width - 12][zone]};
    const first = x < ref.x + ref.width / 2, inside = ref.group && x >= ref.group.x && x <= ref.group.x + ref.group.width ? ref.group.name : undefined, mark = first ? ref.x : ref.x + ref.width, same = items.filter(i => i.position === ref.position), at = same.indexOf(ref);
    if (ref.own) return {to: {[first ? 'before' : 'after']: ref.id, group: inside}, mark};
    const next = same.slice(first ? at : at + 1).find(i => i.own), prev = same.slice(0, first ? at : at + 1).findLast(i => i.own); return {to: next ? {before: next.id} : prev ? {after: prev.id} : {position: ref.position}, mark};
}
