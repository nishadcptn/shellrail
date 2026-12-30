export function bytes(v, binary = false) {
    const k = binary ? 1024 : 1000, u = binary ? ['B', 'KiB', 'MiB', 'GiB', 'TiB'] : ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0; while (v >= k && i < u.length - 1) { v /= k; i++; }
    return `${i && v < 100 ? v.toFixed(1) : Math.round(v)} ${u[i]}`;
}
export function rate(bps, bits = false) {
    let v = bits ? bps * 8 : bps; const k = bits ? 1000 : 1024, u = bits ? ['kbit/s', 'Mbit/s', 'Gbit/s'] : ['KiB/s', 'MiB/s', 'GiB/s'];
    v /= k; let i = 0; while (v >= k && i < 2) { v /= k; i++; }
    const value = v < 10 && (i || v >= 0.05) ? v.toFixed(1) : String(Math.round(v));
    return {value, unit: u[i], short: u[i][0].toUpperCase(), text: `${value} ${u[i]}`};
}
export const percent = v => `${Math.round(v * 100)}%`;
export function span(seconds) {
    const m = Math.max(0, Math.round(seconds / 60)), h = Math.floor(m / 60), d = Math.floor(h / 24);
    return d ? `${d}d ${h % 24}h` : h ? `${h}h ${m % 60}m` : `${m}m`;
}
