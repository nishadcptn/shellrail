// Data sources. Each provider keeps one `output` that every widget using it shares.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Volume from 'resource:///org/gnome/shell/ui/status/volume.js';
import * as Keyboard from 'resource:///org/gnome/shell/ui/status/keyboard.js';
import * as Calendar from 'resource:///org/gnome/shell/ui/calendar.js';
import {bytes, rate, percent, span} from '../lib/format.js';
import {formatDate} from '../lib/dateformat.js';
import {pick, pickPlace, weatherOutput, daysUntil, daysText, readZones} from '../lib/feeds.js';

const decoder = new TextDecoder();
export function readFile(path) {
    try { return decoder.decode(GLib.file_get_contents(path)[1]); } catch { return ''; }
}
const cap = (list, v) => { list.push(v); if (list.length > 60) list.shift(); return list; };

/** Run a shell command; resolves {ok, stdout, stderr}. Kills it when `cancellable` is cancelled or time runs out. */
export function run(command, env = {}, {timeout = 0, cancellable = null, argv = null, input = null} = {}) {
    return new Promise(resolve => {
        let proc, timer = 0, stop = 0;
        try {
            const flags = Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE | (input !== null ? Gio.SubprocessFlags.STDIN_PIPE : 0);
            const launcher = new Gio.SubprocessLauncher({flags});
            launcher.set_cwd(GLib.get_home_dir());
            for (const [k, v] of Object.entries(env)) launcher.setenv(k, String(v ?? ''), true);
            proc = launcher.spawnv(argv ?? ['/bin/sh', '-c', command]);
        } catch (e) { resolve({ok: false, stdout: '', stderr: e.message}); return; }
        if (timeout > 0) timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, timeout * 1000, () => { timer = 0; proc.force_exit(); return GLib.SOURCE_REMOVE; });
        if (cancellable) stop = cancellable.connect(() => proc.force_exit());
        proc.communicate_utf8_async(input, null, (p, res) => {
            if (timer) GLib.source_remove(timer);
            // Disconnecting inside a cancel handler would deadlock, so leave it once cancelled.
            if (stop && !cancellable.is_cancelled()) cancellable.disconnect(stop);
            try {
                const [, out, err] = p.communicate_utf8_finish(res);
                resolve({ok: p.get_if_exited() && p.get_exit_status() === 0, stdout: out ?? '', stderr: err ?? ''});
            } catch (e) { resolve({ok: false, stdout: '', stderr: e.message}); }
        });
    });
}

/** Script output is JSON or plain text whose first line is the label. */
export function parseOutput(text) {
    const t = text.trim();
    if (t.startsWith('{')) {
        try {
            const o = JSON.parse(t);
            if (o && typeof o === 'object') {
                const fields = Object.fromEntries(Object.entries(o.fields ?? {}).map(([k, v]) => [k, v == null ? '' : String(v)]));
                return {...o, text: o.text == null ? undefined : String(o.text), fields};
            }
        } catch { /* plain text that happens to start with a brace */ }
    }
    return {text: t.split('\n')[0], fields: {output: t}};
}

class Provider {
    constructor(hub, id, config) {
        this.hub = hub; this.id = id; this.config = config; this.output = null; this.error = null;
        this._listeners = new Set(); this._timers = new Set(); this._signals = []; this._alive = true;
        this._cancel = new Gio.Cancellable();
    }
    start() {}
    refresh() {}
    listen(f) { this._listeners.add(f); return () => this._listeners.delete(f); }
    set(output) {
        if (!this._alive) return;
        this.output = {fields: {}, values: {}, lists: {}, series: {}, ...output};
        for (const f of [...this._listeners]) f(this.output);
    }
    every(seconds, f) {
        const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT_IDLE, Math.max(100, seconds * 1000), () => { f(); return GLib.SOURCE_CONTINUE; });
        this._timers.add(id); return id;
    }
    on(object, ...args) { this._signals.push([object, object.connect(...args)]); }
    destroy() {
        this._alive = false; this._cancel.cancel(); this._listeners.clear();
        this._timers.forEach(t => GLib.source_remove(t)); this._timers.clear();
        for (const [o, id] of this._signals) try { o.disconnect(id); } catch { /* already gone */ }
        this._signals = [];
    }
}

class CommandProvider extends Provider {
    start() {
        this._series = {}; this._busy = false; this._next = null;
        const interval = this.config.interval === undefined ? (this.config.fromWidget ? 30 : 5) : this.config.interval;
        this.refresh('startup');
        if (interval) this.every(interval, () => this.refresh('routine'));
        for (const name of this.config.events ?? []) this._signals.push([this.hub, this.hub.connectEvent(name, env => this.refresh(name, env))]);
    }
    async refresh(sender = 'routine', env = {}) {
        if (this._busy) { this._next = [sender, env]; return; }
        this._busy = true;
        const r = await run(this.config.command, {...env, ...this.hub.env(this.config, this.id), SENDER: sender}, {timeout: this.config.timeout ?? 30, cancellable: this._cancel});
        this._busy = false;
        if (!this._alive) return;
        if (r.ok) { this.error = null; this.set(this._history(parseOutput(r.stdout))); } else {
            this.error = r.stderr.trim() || 'The command failed.';
            this.set({...(this.output ?? {}), error: this.error});
        }
        if (this._next) { const n = this._next; this._next = null; this.refresh(...n); }
    }
    _history(o) {
        this._main ??= [];
        if (o.value != null) cap(this._main, Number(o.value));
        return {...o, samples: this._main};
    }
}

class StreamProvider extends CommandProvider {
    start() { this._delay = this.config.interval ?? 5; this._spawn(); }
    refresh() { /* streams push */ }
    _spawn() {
        if (!this._alive) return;
        try {
            const l = new Gio.SubprocessLauncher({flags: Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE});
            l.set_cwd(GLib.get_home_dir());
            for (const [k, v] of Object.entries({...this.hub.env(this.config, this.id), SENDER: 'startup'})) l.setenv(k, String(v ?? ''), true);
            this._proc = l.spawnv(['/bin/sh', '-c', `exec 2>/dev/null; ${this.config.command}`]);
            const input = new Gio.DataInputStream({base_stream: this._proc.get_stdout_pipe(), close_base_stream: true});
            const read = () => input.read_line_async(GLib.PRIORITY_DEFAULT, this._cancel, (s, res) => {
                let line = null;
                try { [line] = s.read_line_finish_utf8(res); } catch { /* cancelled */ }
                if (!this._alive) return;
                if (line === null) { this._retry(); return; }
                if (line.trim()) this.set(this._history(parseOutput(line)));
                read();
            });
            read();
        } catch (e) { this.error = e.message; this._retry(); }
    }
    _retry() {
        const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, this._delay * 1000, () => { this._timers.delete(id); this._spawn(); return GLib.SOURCE_REMOVE; });
        this._timers.add(id); this._delay = Math.min(300, this._delay * 2);
    }
    destroy() { super.destroy(); this._proc?.force_exit(); }
}

/** `output` maps names to dotted paths in the JSON response: {text: "current.temp", fields: {wind: "current.wind"}}. */
class HttpProvider extends Provider {
    start() { this.refresh(); this.every(this.config.interval ?? 60, () => this.refresh()); }
    /** Right after logging in there may be no connection yet. */
    _again() { if (this._got || this._soon) return; this._soon = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 20, () => { this._timers.delete(this._soon); this._soon = 0; this.refresh(); return GLib.SOURCE_REMOVE; }); this._timers.add(this._soon); }
    async refresh() {
        const headers = Object.entries(this.config.headers ?? {}).flatMap(([k, v]) => ['-H', `${k}: ${v}`]);
        if (!/^https?:\/\//.test(this.config.url ?? '')) { this.set({text: '', error: 'http providers need an http(s) url.'}); return; }
        const r = await run(null, {}, {argv: ['curl', '-fsSL', '--max-time', String(this.config.timeout ?? 15), ...headers, '--', this.config.url], cancellable: this._cancel});
        if (!this._alive) return;
        if (!r.ok) { this.error = r.stderr.trim() || 'Request failed.'; this.set({text: '–', ...(this.output ?? {}), error: this.error}); this._again(); return; } this._got = true; this.error = null;
        let json; try { json = JSON.parse(r.stdout); } catch { json = {body: r.stdout}; }
        const at = p => String(p).split('.').reduce((o, k) => o?.[k], json);
        const map = (o, f) => Object.fromEntries(Object.entries(o ?? {}).map(([k, p]) => [k, f(at(p))]));
        const out = this.config.output ?? {};
        const field = p => typeof p === 'object' && p ? pick(json, p) : String(at(p) ?? '');
        this.set({text: out.text ? field(out.text) : undefined, icon: out.icon, fields: Object.fromEntries(Object.entries(out.fields ?? {}).map(([k, p]) => [k, field(p)])), values: map(out.values, Number)});
    }
}

const curl = (url, cancellable) => run(null, {}, {argv: ['curl', '-fsSL', '--max-time', '15', '--proto', '=https', '--', url], cancellable});
/** The weather at a place, from Open-Meteo, which needs no account. */
class WeatherProvider extends HttpProvider {
    start() { this.refresh(); this.every(Math.max(600, this.config.interval ?? 1800), () => this.refresh()); }
    async refresh() {
        const wanted = String(this.config.place ?? '').trim(), fail = t => { if (!this._alive) return; this.error = t; this.set({text: '–', icon: 'cloud', ...(this.output ?? {}), error: t}); }; if (!wanted) { fail('Choose a city in the store’s settings for Weather.'); return; }
        try {
            if (!this._place) { const r = await curl(`https://geocoding-api.open-meteo.com/v1/search?count=20&name=${encodeURIComponent(wanted.split(',')[0].trim())}`, this._cancel); if (!r.ok) throw new Error('No connection to the weather service.'); this._place = pickPlace(JSON.parse(r.stdout).results, wanted); if (!this._place) { fail(`No place called “${wanted}” was found.`); return; } }
            const p = this._place, r = await curl(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&current=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=5${this.config.units === 'fahrenheit' ? '&temperature_unit=fahrenheit' : ''}`, this._cancel); if (!r.ok) throw new Error('No connection to the weather service.');
            const out = weatherOutput(JSON.parse(r.stdout), [p.name, p.country].filter(Boolean).join(', '), t => new Date(`${t}T12:00:00`).toLocaleDateString('en-US', {weekday: 'short'})); if (!this._alive) return; this._got = true; this.error = null; this.set({...out, tooltip: `${out.fields.words} in ${p.name}`});
        } catch (e) { if (this._alive) { fail(e.message); this._again(); } }
    }
}
class CountdownProvider extends Provider {
    start() { this._off = this.hub.app.onClock(() => this.refresh()); this.refresh(); }
    refresh() { const n = daysUntil(this.config.until), text = daysText(n); if (text !== this.output?.text) this.set({text, fields: {days: String(n ?? '')}}); }
    destroy() { super.destroy(); this._off?.(); }
}
let zoneNames = null;
class ClocksProvider extends Provider {
    start() { zoneNames ??= Intl.supportedValuesOf('timeZone'); this._zones = readZones(this.config.zones, zoneNames); this._off = this.hub.app.onClock(() => this.refresh()); this.on(this.hub.app.iface, 'changed::clock-format', () => this.refresh()); this.refresh(); }
    refresh() {
        const now = new Date(), half = this.hub.app.iface.get_string('clock-format') === '12h', rows = this._zones.map(z => z.zone ? {city: z.city, time: formatDate(now, half ? 'h:mm a' : 'HH:mm', {timeZone: z.zone}), day: formatDate(now, 'EEEE', {timeZone: z.zone})} : {city: z.city, time: '–', day: 'Not found. Try a big city nearby.'}), [first] = rows;
        const key = JSON.stringify(rows); if (key === this._key) return; this._key = key; this.set({text: first ? `${first.city} ${first.time}` : 'No cities', fields: first ?? {}, lists: {zones: rows}});
    }
    destroy() { super.destroy(); this._off?.(); }
}

class SystemProvider extends Provider {
    start() {
        this._cpu = []; this._mem = []; this.refresh();
        this.every(this.config.interval ?? 5, () => this.refresh());
    }
    refresh() {
        const cpu = readFile('/proc/stat').split('\n')[0].trim().split(/\s+/).slice(1).map(Number);
        const idle = cpu[3] + cpu[4], total = cpu.slice(0, 8).reduce((a, b) => a + b, 0), user = cpu[0] + cpu[1], sys = cpu[2] + cpu[5] + cpu[6];
        const p = this._last ?? {idle: 0, total: 0, user: 0, sys: 0}, dt = Math.max(1, total - p.total);
        const use = Math.min(1, Math.max(0, 1 - (idle - p.idle) / dt)), du = (user - p.user) / dt, ds = (sys - p.sys) / dt;
        this._last = {idle, total, user, sys}; this._ticks = dt;
        const mem = Object.fromEntries(readFile('/proc/meminfo').split('\n').map(l => { const m = /^(\S+):\s+(\d+)/.exec(l); return m ? [m[1], m[2] * 1024] : ['', 0]; }));
        const used = mem.MemTotal - mem.MemAvailable, memory = mem.MemTotal ? used / mem.MemTotal : 0;
        const load = readFile('/proc/loadavg').split(' ').slice(0, 3).join(' '), up = parseFloat(readFile('/proc/uptime')) || 0;
        const pressure = Number(/some avg10=([\d.]+)/.exec(readFile('/proc/pressure/memory'))?.[1] ?? 0);
        cap(this._cpu, use); cap(this._mem, memory);
        const warnC = this.config.cpuWarning ?? 0.9, warnM = this.config.memoryWarning ?? 0.9, temp = this._temperature();
        this._base = {
            text: percent(use), icon: 'cpu', value: use, samples: this._cpu,
            state: memory >= 0.97 ? 'critical' : use >= warnC || memory >= warnM ? 'warning' : undefined,
            tooltip: `CPU ${percent(use)} · Memory ${percent(memory)}`,
            fields: {cpu: percent(use), memory: percent(memory), user: percent(du), system: percent(ds), load, uptime: span(up), usedMemory: bytes(used), totalMemory: bytes(mem.MemTotal), cached: bytes(mem.Cached ?? 0),
                swap: bytes(Math.max(0, (mem.SwapTotal ?? 0) - (mem.SwapFree ?? 0))), pressure: pressure > 10 ? 'High' : pressure > 1 ? 'Elevated' : 'Normal', thermal: temp ? `${Math.round(temp)} °C` : '—'},
            values: {cpu: use, memory, temperature: temp ?? 0, disk: diskUse('/')?.used ?? 0}, series: {cpu: this._cpu, memory: this._mem},
        };
        this.set({...this._base, lists: {processes: this._processes ?? []}});
        if (this.detailed) this._sample();
    }
    _temperature() {
        if (this._zone === undefined) {
            this._zone = null;
            for (let i = 0; i < 20 && !this._zone; i++) if (/x86_pkg_temp|cpu|soc|k10temp/i.test(readFile(`/sys/class/thermal/thermal_zone${i}/type`))) this._zone = `/sys/class/thermal/thermal_zone${i}/temp`;
        }
        return this._zone ? Number(readFile(this._zone)) / 1000 || null : null;
    }
    /** Processes are only read while a details popup shows them. */
    async _sample() {
        if (this._sampling) return;
        this._sampling = true;
        const r = await run(null, {}, {argv: ['ps', '-eo', 'pid=,rss=,cputimes=,comm='], timeout: 5, cancellable: this._cancel});
        this._sampling = false;
        if (!r.ok || !this._alive) return;
        const now = GLib.get_monotonic_time() / 1e6, dt = this._sampled ? now - this._sampled : 0, groups = new Map(), times = new Map();
        for (const line of r.stdout.split('\n')) {
            const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.+)$/.exec(line);
            if (!m) continue;
            const g = groups.get(m[4]) ?? {name: m[4], pid: m[1], rss: 0, top: 0, cpu: 0};
            const rss = m[2] * 1024, prev = this._times?.get(m[1]);
            g.rss += rss; if (rss > g.top) { g.top = rss; g.pid = m[1]; }
            if (dt && prev != null) g.cpu += Math.max(0, m[3] - prev) / dt;
            times.set(m[1], Number(m[3])); groups.set(m[4], g);
        }
        this._times = times; this._sampled = now;
        const key = this.config.sortBy === 'cpu' ? 'cpu' : 'rss';
        this._processes = [...groups.values()].sort((a, b) => b[key] - a[key]).slice(0, this.config.processes ?? 5)
            .map(g => ({name: g.name, pid: g.pid, memory: bytes(g.rss), cpu: percent(g.cpu)}));
        this.set({...this._base, lists: {processes: this._processes}});
    }
}

export function diskUse(path) {
    try {
        const i = Gio.File.new_for_path(path).query_filesystem_info('filesystem::size,filesystem::free,filesystem::used,filesystem::type', null);
        const size = i.get_attribute_uint64('filesystem::size'), free = i.get_attribute_uint64('filesystem::free');
        return size ? {size, free, usedBytes: size - free, used: (size - free) / size, type: i.get_attribute_string('filesystem::type') ?? ''} : null;
    } catch { return null; }
}

class DiskProvider extends Provider {
    start() {
        this._monitor = Gio.VolumeMonitor.get(); this.refresh();
        this.every(this.config.interval ?? 60, () => this.refresh());
        for (const s of ['mount-added', 'mount-removed', 'mount-changed']) this.on(this._monitor, s, () => this.refresh());
    }
    refresh() {
        const d = diskUse('/');
        if (!d) return;
        const volumes = this._monitor.get_mounts().filter(m => !m.is_shadowed() && m.get_root().is_native()).map(m => {
            const u = diskUse(m.get_root().get_path());
            return u && {name: m.get_name(), path: m.get_root().get_path(), free: `${bytes(u.free)} free`, used: String(u.used), eject: m.can_eject() || m.can_unmount() ? 'true' : ''};
        }).filter(Boolean);
        this.set({
            text: percent(d.used), icon: 'internaldrive', values: {used: d.used, disk: d.used}, tooltip: `${bytes(d.free)} free`,
            state: d.used >= (this.config.diskCritical ?? 0.95) ? 'critical' : d.used >= (this.config.diskWarning ?? 0.85) ? 'warning' : undefined,
            fields: {name: GLib.get_os_info('NAME') ?? 'System', percent: percent(d.used), used: bytes(d.usedBytes), free: bytes(d.free), total: bytes(d.size), type: d.type, volumes: volumes.length ? 'true' : ''}, lists: {volumes},
        });
    }
}

class NetworkProvider extends Provider {
    start() { this._up = []; this._down = []; this.refresh(); this.every(this.config.interval ?? 5, () => this.refresh()); }
    refresh() {
        const now = GLib.get_monotonic_time() / 1e6, cur = {};
        for (const line of readFile('/proc/net/dev').split('\n').slice(2)) {
            const m = /^\s*([^:]+):\s*(.+)$/.exec(line);
            if (!m || !GLib.file_test(`/sys/class/net/${m[1]}/device`, GLib.FileTest.EXISTS)) continue;
            const v = m[2].trim().split(/\s+/).map(Number); cur[m[1]] = {down: v[0], up: v[8]};
        }
        const online = readFile('/proc/net/route').split('\n').slice(1).some(l => l.split('\t')[1] === '00000000');
        const dt = this._at ? now - this._at : 0, bits = this.config.units === 'bits', interfaces = [];
        let down = 0, up = 0;
        for (const [name, c] of Object.entries(cur)) {
            const p = this._prev?.[name]; if (!p || !dt) continue;
            const d = Math.max(0, c.down - p.down) / dt, u = Math.max(0, c.up - p.up) / dt; down += d; up += u;
            if (readFile(`/sys/class/net/${name}/operstate`).trim() === 'up') interfaces.push({name, download: `↓ ${rate(d, bits).text}`, upload: `↑ ${rate(u, bits).text}`, icon: GLib.file_test(`/sys/class/net/${name}/wireless`, GLib.FileTest.EXISTS) ? 'wifi' : 'cable.connector'});
        }
        this._prev = cur; this._at = now; cap(this._down, down); cap(this._up, up);
        const top = Math.max(1024, ...this._down, ...this._up), D = rate(down, bits), U = rate(up, bits);
        this.set({
            text: `↓${D.text} ↑${U.text}`, icon: 'network', tooltip: online ? `↓ ${D.text}  ↑ ${U.text}` : 'Offline',
            fields: {download: D.text, upload: U.text, downloadValue: D.value, downloadUnit: D.short, uploadValue: U.value, uploadUnit: U.short, connection: online ? 'online' : 'offline', downIdle: down < 1024 ? 'true' : '', upIdle: up < 1024 ? 'true' : ''},
            values: {download: down, upload: up}, series: {download: this._down.map(v => v / top), upload: this._up.map(v => v / top)}, lists: {interfaces},
        });
    }
}

const busProxy = (bus, name, path, iface, cancel) => new Promise((ok, fail) => Gio.DBusProxy.new(bus, Gio.DBusProxyFlags.NONE, null, name, path, iface, cancel, (_s, r) => { try { ok(Gio.DBusProxy.new_finish(r)); } catch (e) { fail(e); } }));
export const busCall = (bus, name, path, iface, method, args = null, cancel = null) => new Promise((ok, fail) => bus.call(name, path, iface, method, args, null, Gio.DBusCallFlags.NONE, 5000, cancel, (c, r) => { try { ok(c.call_finish(r)); } catch (e) { fail(e); } }));
const prop = (p, k) => p?.get_cached_property(k)?.recursiveUnpack();

class BatteryProvider extends Provider {
    async start() {
        try {
            this._proxy = await busProxy(Gio.DBus.system, 'org.freedesktop.UPower', '/org/freedesktop/UPower/devices/DisplayDevice', 'org.freedesktop.UPower.Device', this._cancel);
            const list = (await busCall(Gio.DBus.system, 'org.freedesktop.UPower', '/org/freedesktop/UPower', 'org.freedesktop.UPower', 'EnumerateDevices')).recursiveUnpack()[0];
            const path = list.find(p => /battery_BAT/i.test(p));
            if (path) this._device = await busProxy(Gio.DBus.system, 'org.freedesktop.UPower', path, 'org.freedesktop.UPower.Device', this._cancel);
        } catch { if (this._alive) this.set({text: 'AC', icon: 'powerplug', fields: {present: 'false'}}); return; }
        if (!this._alive) return;
        this.on(this._proxy, 'g-properties-changed', () => this.refresh()); this.refresh();
    }
    refresh() {
        const p = this._proxy; if (!p) return;
        if (!prop(p, 'IsPresent')) { this.set({text: 'AC', icon: 'powerplug', tooltip: 'On AC power', fields: {present: 'false', source: 'Power adapter'}}); return; }
        const pct = (prop(p, 'Percentage') ?? 0) / 100, st = prop(p, 'State'), charging = st === 1, full = st === 4 || st === 5, battery = st === 2 || st === 3;
        const watts = prop(p, 'EnergyRate') ?? 0, left = battery ? prop(p, 'TimeToEmpty') : prop(p, 'TimeToFull'), health = prop(this._device, 'Capacity') ?? 0, cycles = prop(this._device, 'ChargeCycles') ?? 0;
        if (this._onBattery !== undefined && this._onBattery !== battery) this.hub.emitEvent('powerSourceChange', {INFO: battery ? 'battery' : 'ac'});
        this._onBattery = battery;
        const source = battery ? 'On battery power' : charging ? 'Charging' : 'Power adapter';
        this.set({
            text: percent(pct), icon: 'battery.100', tooltip: `${percent(pct)} · ${source}`,
            fields: {present: 'true', percent: percent(pct), state: charging ? 'charging' : full || !battery ? 'charged' : 'discharging', source, watts: watts >= 0.05 ? `${battery ? '−' : '+'}${watts.toFixed(1)} W` : '', direction: battery ? 'Discharge' : 'Charge',
                time: left ? span(left) : '', timeLabel: battery ? 'Time remaining' : 'Until full', capacity: health ? `${health >= 80 ? 'Normal' : 'Service'} · ${Math.round(health)}%` : '', hasHistory: this._history?.length > 1 ? 'true' : '', cycles: cycles > 0 ? `${cycles} cycles` : '', health: health && health < 60 ? 'service' : ''},
            values: {percent: pct}, series: {history: this._history ?? []},
        });
    }
    async loadHistory() {
        if (!this._device) return;
        try {
            const v = (await busCall(Gio.DBus.system, 'org.freedesktop.UPower', this._device.g_object_path, 'org.freedesktop.UPower.Device', 'GetHistory', new GLib.Variant('(suu)', ['charge', 86400, 60]))).recursiveUnpack()[0];
            this._history = v.filter(x => x[2] !== 0).sort((a, b) => a[0] - b[0]).map(x => x[1] / 100);
            if (this._alive) this.refresh();
        } catch { /* no history */ }
    }
}

const loudness = s => { const c = Volume.getMixerControl(); return s ? s.volume / c.get_vol_max_norm() : 0; };
export function setVolume(stream, v) {
    if (!stream) return;
    stream.volume = Math.round(Math.max(0, Math.min(1.5, v)) * Volume.getMixerControl().get_vol_max_norm()); stream.push_volume();
    if (v > 0 && stream.is_muted) stream.change_is_muted(false);
}
class AudioProvider extends Provider {
    get input() { return this.config.type === 'microphone'; }
    start() {
        const c = this._control = Volume.getMixerControl();
        for (const s of ['state-changed', 'default-sink-changed', 'default-source-changed', 'stream-added', 'stream-removed', 'active-output-update', 'active-input-update', 'output-added', 'output-removed', 'input-added', 'input-removed']) this.on(c, s, () => this._bind());
        this._bind();
    }
    get stream() { return this.input ? this._control.get_default_source() : this._control.get_default_sink(); }
    _bind() {
        const s = this.stream;
        if (s !== this._stream) {
            this._signals = this._signals.filter(([o, id]) => { if (o !== this._stream) return true; try { o.disconnect(id); } catch { /* gone */ } return false; });
            this._stream = s;
            if (s) for (const p of ['notify::volume', 'notify::is-muted']) this.on(s, p, () => this.refresh());
        }
        this.refresh();
    }
    refresh() {
        const s = this._stream, v = loudness(s), muted = !s || s.is_muted, ports = this.input ? 'input' : 'output';
        const recording = this._control.get_source_outputs().filter(o => !/pavucontrol|GNOME Settings|gnome-shell/i.test(`${o.application_id} ${o.name}`)).length > 0;
        const icon = this.input ? muted ? 'mic.slash' : 'mic' : muted ? 'speaker.slash' : v < 0.01 ? 'speaker' : v < 0.34 ? 'speaker.wave.1' : v < 0.67 ? 'speaker.wave.2' : 'speaker.wave.3';
        const key = `${percent(v)}${muted}`;
        if (this._key !== undefined && this._key !== key) {
            this.hub.emitEvent(this.input ? 'microphoneChange' : 'volumeChange', {INFO: Math.round(v * 100), MUTED: muted, IN_USE: recording});
            this._show();
        }
        this._key = key;
        this.set({text: muted ? 'Muted' : percent(v), icon, state: muted ? 'muted' : this.input && recording ? 'active' : undefined, tooltip: `${s?.description ?? 'No device'} · ${muted ? 'Muted' : percent(v)}`,
            fields: {volume: percent(v), muted: String(muted), device: s?.description ?? '', changed: this._changed ? percent(v) : '', inUse: String(recording), kind: ports}, values: {volume: v}});
    }
    _show() {
        if (this._hide) { GLib.source_remove(this._hide); this._timers.delete(this._hide); }
        this._changed = true;
        this._hide = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => { this._timers.delete(this._hide); this._hide = 0; this._changed = false; this.refresh(); return GLib.SOURCE_REMOVE; });
        this._timers.add(this._hide);
    }
    step(d) { setVolume(this._stream, Math.min(1, loudness(this._stream) + d)); }
    setValue(v) { setVolume(this._stream, v); }
    toggleMute() { this._stream?.change_is_muted(!this._stream.is_muted); }
}

class PrivacyProvider extends Provider {
    start() {
        this._camera = new Shell.CameraMonitor(); this._mic = this.hub.get('microphone', {type: 'microphone'}); this._off = this._mic.listen(() => this.refresh());
        this.on(this._camera, 'notify::cameras-in-use', () => this.refresh()); this.refresh();
    }
    refresh() {
        const mic = this._mic.output?.fields.inUse === 'true', camera = this._camera.cameras_in_use, muted = this._mic.output?.fields.muted ?? 'false';
        this.set({text: '', fields: {microphone: String(mic), camera: String(camera), muted}, tooltip: [mic && 'Microphone in use', camera && 'Camera in use'].filter(Boolean).join(' · ') || 'Nothing is recording'});
    }
    destroy() { super.destroy(); this._off?.(); }
}

const MPRIS = 'org.mpris.MediaPlayer2.';
class NowPlayingProvider extends Provider {
    async start() {
        this._players = new Map();
        this._sub = Gio.DBus.session.signal_subscribe('org.freedesktop.DBus', 'org.freedesktop.DBus', 'NameOwnerChanged', '/org/freedesktop/DBus', 'org.mpris.MediaPlayer2', Gio.DBusSignalFlags.MATCH_ARG0_NAMESPACE, (_c, _s, _p, _i, _n, a) => {
            const [name, , owner] = a.deepUnpack(); if (owner) this._add(name); else { this._players.delete(name); this.refresh(); }
        });
        this.set({text: '', fields: {state: 'none'}});
        try { for (const n of (await busCall(Gio.DBus.session, 'org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus', 'ListNames')).deepUnpack()[0]) if (n.startsWith(MPRIS)) this._add(n); } catch { /* no bus */ }
    }
    async _add(name) {
        try {
            const p = await busProxy(Gio.DBus.session, name, '/org/mpris/MediaPlayer2', 'org.mpris.MediaPlayer2.Player', this._cancel);
            const root = await busProxy(Gio.DBus.session, name, '/org/mpris/MediaPlayer2', 'org.mpris.MediaPlayer2', this._cancel);
            if (!this._alive) return;
            const e = {name, p, root, seen: 0, at: 0, time: 0}; this._players.set(name, e); this.on(p, 'g-properties-changed', (_p, changed) => {
                e.seen = GLib.get_monotonic_time(); const c = changed.deepUnpack(); if ('PlaybackStatus' in c || 'Metadata' in c || 'Rate' in c) this._where(e);
                // Another player starting takes over from the one that was picked.
                if ('PlaybackStatus' in c && prop(p, 'PlaybackStatus') === 'Playing' && this._picked !== name) this._picked = null; this.refresh();
            }); this.on(p, 'g-signal', (_p, _s, signal) => { if (signal === 'Seeked') this._where(e); }); this._where(e); this.refresh();
        } catch { /* the player quit */ }
    }
    refresh() {
        const all = [...this._players.values()].filter(e => prop(e.p, 'PlaybackStatus') !== 'Stopped' && prop(e.p, 'Metadata')?.['xesam:title']);
        all.sort((a, b) => (b.name === this._picked) - (a.name === this._picked) || (prop(b.p, 'PlaybackStatus') === 'Playing') - (prop(a.p, 'PlaybackStatus') === 'Playing') || b.seen - a.seen);
        const e = this._current = all[0]; if (!e) { this.set({text: '', fields: {state: 'none'}}); return; }
        const m = prop(e.p, 'Metadata'), title = m['xesam:title'], artist = [m['xesam:artist']].flat().filter(Boolean).join(', '), playing = prop(e.p, 'PlaybackStatus') === 'Playing';
        this.set({text: artist ? `${title} · ${artist}` : title, icon: 'music.note', tooltip: prop(e.root, 'Identity'),
            fields: {title, artist, album: m['xesam:album'] ?? '', artwork: m['mpris:artUrl'] ?? '', app: prop(e.root, 'Identity') ?? '', state: playing ? 'playing' : 'paused', playing: playing ? 'true' : '', playIcon: playing ? 'pause' : 'play', url: m['xesam:url'] ?? '', player: e.name.slice(MPRIS.length).replace(/\..*/, ''), entry: prop(e.root, 'DesktopEntry') ?? ''}, values: {}});
    }
    /** Players don't announce their position, so ask for it and count from there. */
    async _where(e) { try { const [v] = (await busCall(Gio.DBus.session, e.name, '/org/mpris/MediaPlayer2', 'org.freedesktop.DBus.Properties', 'Get', new GLib.Variant('(ss)', ['org.mpris.MediaPlayer2.Player', 'Position']))).recursiveUnpack(); e.at = Number(v) / 1e6; e.time = GLib.get_monotonic_time(); } catch { e.at = 0; e.time = 0; } }
    syncPosition() { return this._current ? this._where(this._current) : null; }
    /** The current song's length and position in seconds, and what its player allows. */
    get song() {
        const e = this._current; if (!e) return null; const m = prop(e.p, 'Metadata') ?? {}, length = Number(m['mpris:length'] ?? 0) / 1e6, playing = prop(e.p, 'PlaybackStatus') === 'Playing', at = e.time ? e.at + (playing ? (GLib.get_monotonic_time() - e.time) / 1e6 * (prop(e.p, 'Rate') || 1) : 0) : 0;
        return {length, at: Math.max(0, length ? Math.min(at, length) : at), playing, canSeek: prop(e.p, 'CanSeek') === true && length > 0, canNext: prop(e.p, 'CanGoNext') !== false, canPrevious: prop(e.p, 'CanGoPrevious') !== false, shuffle: prop(e.p, 'Shuffle') ?? null, loop: prop(e.p, 'LoopStatus') ?? null};
    }
    /** Players with a song, for switching between them. */
    get players() { return [...this._players.values()].filter(e => prop(e.p, 'PlaybackStatus') !== 'Stopped' && prop(e.p, 'Metadata')?.['xesam:title']).map(e => ({name: e.name, title: prop(e.root, 'Identity') || e.name.slice(MPRIS.length), current: e === this._current})).sort((a, b) => a.name.localeCompare(b.name)); }
    pick(name) { this._picked = name; this.refresh(); this.syncPosition(); }
    seek(seconds) {
        const e = this._current; if (!e) return; const id = prop(e.p, 'Metadata')?.['mpris:trackid'], us = Math.round(seconds * 1e6), was = this.song.at, call = (method, args) => busCall(Gio.DBus.session, e.name, '/org/mpris/MediaPlayer2', 'org.mpris.MediaPlayer2.Player', method, args).catch(() => {}).then(() => this._where(e));
        if (id && GLib.Variant.is_object_path(id)) call('SetPosition', new GLib.Variant('(ox)', [id, us])); else call('Seek', new GLib.Variant('(x)', [Math.round((seconds - was) * 1e6)])); e.at = seconds; e.time = GLib.get_monotonic_time();
    }
    _write(key, value) { const e = this._current; if (e) busCall(Gio.DBus.session, e.name, '/org/mpris/MediaPlayer2', 'org.freedesktop.DBus.Properties', 'Set', new GLib.Variant('(ssv)', ['org.mpris.MediaPlayer2.Player', key, value])).catch(() => {}); }
    toggleShuffle() { this._write('Shuffle', GLib.Variant.new_boolean(!this.song?.shuffle)); }
    nextLoop() { const l = ['None', 'Playlist', 'Track']; this._write('LoopStatus', GLib.Variant.new_string(l[(l.indexOf(this.song?.loop) + 1) % 3])); }
    /** Ask a running player to open a link. False when it isn't running or refuses. */
    async openUri(player, uri) { const name = [...this._players.keys()].find(n => n === `${MPRIS}${player}` || n.startsWith(`${MPRIS}${player}.`)); if (!name) return false; try { await busCall(Gio.DBus.session, name, '/org/mpris/MediaPlayer2', 'org.mpris.MediaPlayer2.Player', 'OpenUri', new GLib.Variant('(s)', [uri])); this._picked = name; return true; } catch { return false; } }
    command(c) {
        const method = {playPause: 'PlayPause', togglePlayPause: 'PlayPause', play: 'Play', pause: 'Pause', next: 'Next', nextTrack: 'Next', previous: 'Previous', previousTrack: 'Previous'}[c];
        if (this._current && method) busCall(Gio.DBus.session, this._current.p.g_name, '/org/mpris/MediaPlayer2', 'org.mpris.MediaPlayer2.Player', method).catch(() => {});
    }
    destroy() { super.destroy(); if (this._sub) Gio.DBus.session.signal_unsubscribe(this._sub); }
}

class InputSourceProvider extends Provider {
    start() { this._m = Keyboard.getInputSourceManager(); this.on(this._m, 'current-source-changed', () => { this.refresh(); this.hub.emitEvent('inputSourceChange', {INFO: this._m.currentSource?.id ?? ''}); }); this.on(this._m, 'sources-changed', () => this.refresh()); this.refresh(); }
    refresh() { const s = this._m.currentSource; this.set({text: (s?.shortName ?? '').toUpperCase(), tooltip: s?.displayName ?? '', fields: {name: s?.displayName ?? '', id: s?.id ?? ''}, lists: {sources: Object.values(this._m.inputSources).map(x => ({name: x.displayName, short: x.shortName, index: String(x.index)}))}}); }
    next() { const l = Object.values(this._m.inputSources), i = l.indexOf(this._m.currentSource); l[(i + 1) % l.length]?.activate(true); }
}

/** Wi-Fi through the network service, so nothing has to be polled. */
class WifiProvider extends Provider {
    async start() {
        try {
            const {default: NM} = await import('gi://NM');
            this._nm = NM; this._client = await new Promise((ok, no) => NM.Client.new_async(this._cancel, (_o, r) => { try { ok(NM.Client.new_finish(r)); } catch (e) { no(e); } }));
        } catch { if (this._alive) this.set({text: '', icon: 'wifi.slash', fields: {power: 'off', present: 'false'}}); return; }
        if (!this._alive) return;
        for (const s of ['notify::wireless-enabled', 'notify::primary-connection', 'device-added', 'device-removed']) this.on(this._client, s, () => this._bind());
        this._bind();
    }
    _bind() {
        const dev = this._client.get_devices().find(d => d.device_type === this._nm.DeviceType.WIFI) ?? null;
        if (dev && dev !== this._dev) { for (const s of ['notify::active-access-point', 'access-point-added', 'access-point-removed']) this.on(dev, s, () => this.refresh()); }
        this._dev = dev; this.refresh();
    }
    _ssid(ap) { const b = ap?.get_ssid(); return b ? this._nm.utils_ssid_to_utf8(b.get_data()) : ''; }
    refresh() {
        if (!this._client) return;
        const on = this._client.wireless_enabled, ap = this._dev?.active_access_point, name = this._ssid(ap), known = new Set(this._client.get_connections().map(c => c.get_id()));
        if (this._name !== undefined && this._name !== `${on}${name}`) this.hub.emitEvent('wifiChange', {INFO: name, POWER: on ? 'on' : 'off'});
        this._name = `${on}${name}`;
        const seen = new Map(); for (const a of this._dev?.get_access_points() ?? []) { const n = this._ssid(a); if (n && (seen.get(n)?.strength ?? -1) < a.strength) seen.set(n, a); }
        const networks = [...seen].sort((a, b) => b[1].strength - a[1].strength).slice(0, 12).map(([n, a]) => ({name: n, strength: String(a.strength), secured: a.wpa_flags || a.rsn_flags ? 'true' : '', known: known.has(n) ? 'true' : '', current: n === name ? 'true' : ''}));
        this.set({text: name || (on ? 'Not connected' : 'Off'), icon: on ? 'wifi' : 'wifi.slash', tooltip: name || 'Wi-Fi', fields: {name, network: name, power: on ? 'on' : 'off', present: String(!!this._dev), address: this._dev?.get_ip4_config()?.get_addresses()[0]?.get_address() ?? ''}, values: {signal: (ap?.strength ?? 0) / 100}, lists: {networks}});
    }
    setPower(on) { this._client?.dbus_set_property('/org/freedesktop/NetworkManager', 'org.freedesktop.NetworkManager', 'WirelessEnabled', new GLib.Variant('b', on), -1, null, null); }
    scan() { this._dev?.request_scan_async(null, null); }
    async join(name) { return run(null, {}, {argv: ['nmcli', '--wait', '20', 'connection', 'up', 'id', name], timeout: 25}); }
}

class BluetoothProvider extends Provider {
    start() {
        Gio.DBusObjectManagerClient.new_for_bus(Gio.BusType.SYSTEM, Gio.DBusObjectManagerClientFlags.DO_NOT_AUTO_START, 'org.bluez', '/', null, this._cancel, (_o, r) => {
            try { this._om = Gio.DBusObjectManagerClient.new_for_bus_finish(r); } catch { if (this._alive) this.set({text: '', icon: 'bluetooth.slash', fields: {power: 'off', present: 'false'}}); return; }
            if (!this._alive) return;
            for (const s of ['object-added', 'object-removed', 'interface-proxy-properties-changed', 'notify::name-owner']) this.on(this._om, s, () => this.refresh());
            this.refresh();
        });
    }
    refresh() {
        const objs = this._om?.get_objects() ?? []; this._adapter = objs.map(o => o.get_interface('org.bluez.Adapter1')).find(Boolean) ?? null;
        const on = !!prop(this._adapter, 'Powered'), devices = objs.map(o => ({d: o.get_interface('org.bluez.Device1'), b: o.get_interface('org.bluez.Battery1')})).filter(x => x.d && prop(x.d, 'Paired'))
            .map(({d, b}) => ({name: prop(d, 'Alias') ?? '', path: d.g_object_path, connected: prop(d, 'Connected') ? 'true' : '', battery: b ? `${prop(b, 'Percentage')}%` : '', icon: /head|audio/.test(prop(d, 'Icon') ?? '') ? 'headphones' : /key/.test(prop(d, 'Icon') ?? '') ? 'keyboard' : /mouse/.test(prop(d, 'Icon') ?? '') ? 'magicmouse' : 'bluetooth'}))
            .sort((a, b) => (b.connected > a.connected) - (a.connected > b.connected) || a.name.localeCompare(b.name));
        const connected = devices.filter(d => d.connected);
        this.set({text: connected.length ? connected[0].name : '', icon: on ? 'bluetooth' : 'bluetooth.slash', state: on ? undefined : 'muted', tooltip: connected.map(d => [d.name, d.battery].filter(Boolean).join(' ')).join(', ') || (on ? 'Bluetooth on' : 'Bluetooth off'), fields: {power: on ? 'on' : 'off', present: String(!!this._adapter), summary: connected.map(d => d.name).join(', ') || (on ? 'On' : 'Off')}, lists: {devices}});
    }
    setPower(on) { if (this._adapter) busCall(Gio.DBus.system, 'org.bluez', this._adapter.g_object_path, 'org.freedesktop.DBus.Properties', 'Set', new GLib.Variant('(ssv)', ['org.bluez.Adapter1', 'Powered', new GLib.Variant('b', on)])).catch(e => this.hub.app.notify('Bluetooth', e.message)); }
    toggle(device) { busCall(Gio.DBus.system, 'org.bluez', device.path, 'org.bluez.Device1', device.connected ? 'Disconnect' : 'Connect').catch(e => this.hub.app.notify(device.name, e.message)); }
}

class CalendarProvider extends Provider {
    start() { this._source = new Calendar.DBusEventSource(); this.on(this._source, 'changed', () => this.refresh()); this._range(); this.every(30, () => { this._range(); this.refresh(); }); this.refresh(); }
    _range() { const n = new Date(), b = new Date(n.getFullYear(), n.getMonth(), n.getDate()); this._begin = b; this._end = new Date(b.getFullYear(), b.getMonth(), b.getDate() + 1); this._source.requestRange(b, this._end); }
    refresh() {
        const now = new Date(), time = d => formatDate(d, 'HH:mm'), allDay = e => e.end - e.date >= 864e5 - 1000, events = this._source.getEvents(this._begin, this._end), timed = events.filter(e => !allDay(e));
        const next = timed.find(e => e.end > now), live = next && next.date <= now, mins = next ? Math.ceil(((live ? next.end : next.date) - now) / 60000) : 0, soon = next && !live && mins <= (this.config.warning ?? 15);
        const countdown = next ? live ? `${span(mins * 60)} left` : `in ${span(mins * 60)}` : '';
        this.set({text: next?.summary ?? '', icon: 'calendar', state: soon ? 'warning' : undefined, tooltip: next ? `${next.summary} · ${countdown}` : 'Nothing else today',
            fields: {phase: !next ? 'none' : live ? 'live' : soon ? 'soon' : 'later', title: next?.summary ?? '', countdown, heading: live ? 'NOW' : 'COMING UP', time: next ? `${time(next.date)} – ${time(next.end)}` : '', hasAgenda: events.length ? 'true' : '', empty: next ? '' : 'Nothing else today'},
            values: live ? {remaining: (next.end - now) / (next.end - next.date)} : {}, lists: {agenda: events.slice(0, 8).map(e => ({time: allDay(e) ? 'All day' : time(e.date), title: e.summary}))}});
    }
    destroy() { super.destroy(); this._source?.destroy?.(); }
}

class MergeProvider extends Provider {
    start() { this._parts = (this.config.providers ?? []).map(id => this.hub.get(id)); this._offs = this._parts.map(p => p.listen(() => this.refresh())); this.refresh(); }
    refresh() { const out = {fields: {}, values: {}, lists: {}, series: {}}; for (const p of this._parts) { if (!p.output) continue; const {fields, values, lists, series, ...rest} = p.output; Object.assign(out, Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined))); Object.assign(out.fields, fields); Object.assign(out.values, values); Object.assign(out.lists, lists); Object.assign(out.series, series); } this.set(out); }
    destroy() { super.destroy(); this._offs?.forEach(f => f()); }
}

const TYPES = {command: CommandProvider, stream: StreamProvider, http: HttpProvider, system: SystemProvider, disk: DiskProvider, network: NetworkProvider, battery: BatteryProvider, audio: AudioProvider, microphone: AudioProvider,
    privacy: PrivacyProvider, nowPlaying: NowPlayingProvider, inputSource: InputSourceProvider, wifi: WifiProvider, bluetooth: BluetoothProvider, calendar: CalendarProvider, merge: MergeProvider, weather: WeatherProvider, countdown: CountdownProvider, clocks: ClocksProvider};

export class ProviderHub {
    constructor(app) { this.app = app; this._items = new Map(); this._events = new Map(); this._next = 1; }
    /** Keep providers whose settings didn't change, so scripts and graph history survive style edits. */
    configure(config) {
        this._config = config; const keep = new Set();
        for (const [key, p] of this._items) { const wanted = this._lookup(key); if (wanted && JSON.stringify(wanted) === p.signature) keep.add(key); }
        for (const [key, p] of [...this._items]) if (!keep.has(key)) { p.destroy(); this._items.delete(key); }
    }
    _lookup(id) {
        if (id.startsWith('widget:')) { const w = this._config.widgets.find(x => `widget:${x.id}` === id); return w ? widgetCommand(w) : null; }
        const c = this._config.providers?.[id]; if (c) return {type: id, ...c};
        return TYPES[id] ? {type: id, ...(id === 'system' ? {interval: 2, processes: 5} : {})} : null;
    }
    get(id) {
        let p = this._items.get(id);
        if (!p) {
            const c = this._lookup(id); if (!c) throw new Error(`Unknown provider ${id}`);
            p = new TYPES[c.type](this, id, c); p.signature = JSON.stringify(c); this._items.set(id, p);
            Promise.resolve().then(() => p._alive && p.start()).catch(e => { p.error = e.message; console.error(`[capsule-bar] provider ${id}: ${e.message}\n${e.stack}`); });
        }
        return p;
    }
    forWidget(w) {
        if (w.type === 'script') return this.get(`widget:${w.id}`);
        if (w.type === 'provider') return this.get(w.provider);
        return TYPES[w.type] ? this.get(w.provider ?? w.type) : null;
    }
    env(config, id) { return {...(this._config.environment ?? {}), ...(config.environment ?? {}), ...this.app.commandEnv(), NAME: id.replace(/^widget:/, ''), ...(config.packageDir ? {PACKAGE_DIR: config.packageDir} : {})}; }
    connectEvent(name, f) { const id = this._next++; this._events.set(id, [name, f]); return id; }
    disconnect(id) { this._events.delete(id); }
    emitEvent(name, env = {}) { for (const [n, f] of [...this._events.values()]) if (n === name) f(env); }
    destroy() { this._items.forEach(p => p.destroy()); this._items.clear(); this._events.clear(); }
}
const widgetCommand = w => ({type: 'command', fromWidget: true, command: w.command ?? 'true', interval: w.interval, timeout: w.timeout, events: w.events, environment: w.environment, packageDir: w.packageDir});
void Main;
