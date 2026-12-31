// Widgets that draw themselves: workspaces, menus, docked apps, tray items, Later and the shelf.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as AppFavorites from 'resource:///org/gnome/shell/ui/appFavorites.js';
import {zoomOutActor} from 'resource:///org/gnome/shell/ui/iconGrid.js';
import * as DND from 'resource:///org/gnome/shell/ui/dnd.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {resolveStyle, boxCss, textCss, padding, parseColor, css, inherited, contentShadow} from '../lib/style.js';
import {appName, createNode, setCss, gicon, appTexture} from './blocks.js';
import {QuickTogglesPanel, Custom, card, T, F, S, R, C, D} from './details.js';
import {countdown, parseLater} from '../lib/later.js';
import {formatDate} from '../lib/dateformat.js';
import {scaleFactor} from './draw.js';
import {spinner} from './launching.js';
import {avatar, windowsOf, windowsSpec} from './windows.js';
import {countBadge} from './dock.js';
import {dockOptions} from '../lib/dock.js';
import {askSpec} from './ask.js';
import {focusSpec} from './focus.js';
import {span} from '../lib/focus.js';
import {agentsSpec} from './agents.js';
import {MeetBar} from './meet.js';
import {agentOptions} from '../lib/agents.js';
import {Box, isMaximized, setMaximized} from './compat.js';

const A = Clutter.ActorAlign;
const matches = (map, app) => { for (const k of [app.get_id(), app.get_id().replace(/\.desktop$/, ''), appName(app)]) if (map[k] !== undefined) return map[k]; const star = Object.keys(map).filter(k => k.endsWith('*') && k !== '*' && appName(app).startsWith(k.slice(0, -1))).sort((a, b) => b.length - a.length)[0]; return star ? map[star] : map['*']; };

class Special {
    constructor(view, actor = new St.BoxLayout({y_align: A.CENTER})) { this.view = view; this.app = view.app; this.widget = view.widget; this.actor = actor; this._signals = []; }
    on(o, ...a) { this._signals.push([o, o.connect(...a)]); }
    update() {}
    destroy() { this._signals.forEach(([o, i]) => { if (!(o instanceof GObject.Object) || GObject.signal_handler_is_connected(o, i)) o.disconnect(i); }); this._signals = []; if (this._idle) GLib.source_remove(this._idle); this._idle = 0; }
    /** Coalesce bursts of window signals into one redraw. */
    queue() { if (this._idle) return; this._idle = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 30, () => { this._idle = 0; if (this.style) this.update(this.style); this.view.bar.relayout(); return GLib.SOURCE_REMOVE; }); }
}

class Workspaces extends Special {
    constructor(view) {
        super(view, new St.Widget({layout_manager: new Clutter.BinLayout(), y_align: A.CENTER})); this.mark = new St.Widget({x_align: A.START, y_align: A.START, visible: false}); this.layer = new St.Widget({x_expand: true, y_expand: true}); this.layer.add_child(this.mark); this.row = new St.BoxLayout(); this.actor.add_child(this.layer); this.actor.add_child(this.row); this.hovered = -1; this.cells = [];
        const wm = global.workspace_manager, q = () => this.queue(); for (const s of ['active-workspace-changed', 'notify::n-workspaces', 'workspaces-reordered', 'workspace-added', 'workspace-removed']) this.on(wm, s, q); this.on(global.display, 'window-entered-monitor', q); this.on(global.display, 'notify::focus-window', q); this.on(Shell.WindowTracker.get_default(), 'tracked-windows-changed', q); this.on(global.display, 'restacked', q); this.on(this.row, 'notify::allocation', () => this._slide());
        this.names = new Gio.Settings({schema_id: 'org.gnome.desktop.wm.preferences'}); this.on(this.names, 'changed::workspace-names', q);
    }
    spaces() {
        const wm = global.workspace_manager, cfg = this.widget.workspace ?? {}, names = this.names.get_strv('workspace-names'), hide = cfg.hideApps ?? [], docked = this.app.dockedIds, tracker = Shell.WindowTracker.get_default(), focus = global.display.focus_window, list = [];
        for (let i = 0; i < wm.n_workspaces; i++) {
            const ws = wm.get_workspace_by_index(i), focused = ws === wm.get_active_workspace(), wins = ws.list_windows().filter(w => !w.skip_taskbar && !w.is_on_all_workspaces()), items = new Map();
            for (const w of wins) { const app = tracker.get_window_app(w); if (!app || docked.has(app.get_id()) || (hide.length && matches(Object.fromEntries(hide.map(h => [h, true])), app))) continue; const k = cfg.windows ? w.get_id() : app.get_id(), it = items.get(k) ?? {app, windows: [], focused: false}; it.windows.push(w); it.focused ||= w === focus; items.set(k, it); }
            const name = names[i] || String(i + 1); if ((cfg.hideWorkspaces?.includes(name) && !focused) || (cfg.showEmpty !== true && !items.size && !focused)) continue; list.push({ws, i, name, focused, items: [...items.values()]});
        }
        if (cfg.order) { const r = n => { const k = cfg.order.indexOf(n); return k < 0 ? 1e6 : k; }; list.sort((a, b) => r(a.name) - r(b.name) || a.i - b.i); } return list;
    }
    update(style) {
        this.style = style; const c = this.app.config, cfg = this.widget.workspace ?? {}, W = resolveStyleKeep(c.workspaceDefaults, cfg), ap = this.view.ctx.appearance, spaces = this.spaces(), key = JSON.stringify([spaces.map(s => [s.i, s.name, s.focused, s.items.map(i => [i.app.get_id(), i.focused, i.windows.length, cfg.titleLength ? i.windows[0].title : ''])]), this.hovered, ap, style.foreground, style.fontSize, this.view.inner]); if (key === this._key) return; this._key = key; this.row.destroy_all_children(); this.cells = []; const kind = W.indicator ?? 'background';
        const states = {...(cfg.focusedStyle ? {focused: cfg.focusedStyle} : {}), ...(cfg.visibleStyle ? {visible: cfg.visibleStyle} : {}), ...(cfg.emptyStyle ? {empty: cfg.emptyStyle} : {})}, vpad = padding(style); setCss(this.row, `spacing: ${W.spacing ?? 0}px;`); const {inner} = this.view;
        for (const s of spaces) {
            const st = [s.focused ? 'focused' : s.items.length ? null : 'empty', this.hovered === s.i ? 'hover' : null].filter(Boolean), base = {...inherited(style), paddingHorizontal: 7, cornerRadius: style.cornerRadius, spacing: 4}; let cs = resolveStyle([base, W.style, {states}, inner ? {cornerRadius: inner.radius, paddingHorizontal: Math.max(10, W.style?.paddingHorizontal ?? 0)} : null], st);
            if (s.focused && kind === 'background' && cs.background == null) cs = {...cs, background: cs.accent ?? c.defaults?.accent ?? '#0a84ff', foreground: resolveStyle([W.style, {states}], st).foreground ?? cs.accentText ?? '#ffffff'};
            const cell = new St.BoxLayout({reactive: true, track_hover: true, y_align: A.CENTER}); cell.space = s; const shape = cs.background != null || cs.borderColor != null, slide = s.focused && kind === 'background', p = padding(cs), h = cs.height ?? (inner ? inner.height : Math.max(20, Math.ceil(cs.fontSize * 1.35) + 6));
            const hoverOnly = !s.focused && this.hovered === s.i; cell.set_style(`${boxCss({...cs, ...(slide ? {background: null, borderColor: null, shadowColor: null} : {}), ...(kind === 'underline' && !hoverOnly ? {background: null} : {}), width: cs.width, height: null}, ap, {pad: {top: 0, bottom: 0, left: p.left, right: p.right}})}; height: ${h}px; spacing: ${cs.spacing}px;`);
            const show = cs.show ?? 'both', shadow = shape || s.focused && kind === 'background' ? null : contentShadow({...style, background: null}, ap);
            if (show === 'both' || show === 'label') { const l = new St.Label({text: s.name, y_align: A.CENTER}); l.set_style(`${textCss(cs, ap)}; ${shadow ? `text-shadow: ${shadow};` : ''}`); cell.add_child(l); }
            if ((show === 'both' || show === 'apps') && cfg.showApps !== false) for (const it of s.items) cell.add_child(this._item(it, s, cs, W, cfg, style, ap));
            cell.connect('notify::hover', () => { this.hovered = cell.hover ? s.i : -1; this.queue(); }); cell.connect('button-release-event', (_a, e) => { if (e.get_button() !== 1) return Clutter.EVENT_PROPAGATE; s.ws.activate(global.get_current_time()); return Clutter.EVENT_STOP; });
            cell._delegate = {handleDragOver: src => src.sbWindows ? DND.DragMotionResult.MOVE_DROP : DND.DragMotionResult.CONTINUE, acceptDrop: src => { if (!src.sbWindows) return false; src.sbWindows.forEach(w => w.change_workspace(s.ws)); return true; }};
            this.row.add_child(cell); if (s.focused) { this.current = cell; this.cellStyle = cs; }
        }
        const under = resolveStyle([{height: 2, background: c.defaults?.accent ?? '#0a84ff'}, W.indicatorStyle]); this.kind = kind; this.under = under; this.mark.visible = !!this.current && ['background', 'underline'].includes(kind); if (kind === 'background' && this.cellStyle) this.mark.set_style(boxCss({...this.cellStyle, width: null, height: null, cornerRadius: this.cellStyle.cornerRadius}, ap, {pad: {top: 0, bottom: 0, left: 0, right: 0}})); else if (kind === 'underline') this.mark.set_style(boxCss({cornerRadius: 0, ...under, width: null, height: null}, ap)); void vpad;
    }
    _item(it, s, cs, W, cfg, style, ap) {
        const as = resolveStyle([{width: 14, height: 14, appIcons: style.appIcons, foreground: cs.foreground, fontSize: cs.fontSize}, W.appStyle, {states: {...(cfg.focusedAppStyle ? {focused: cfg.focusedAppStyle} : {})}}], s.focused ? ['focused'] : []), box = new St.BoxLayout({reactive: true, track_hover: true, y_align: A.CENTER, style: 'spacing: 3px;'}), glyph = matches(cfg.appGlyphs ?? {}, it.app);
        if (glyph) { const l = new St.Label({text: glyph, y_align: A.CENTER}); l.set_style(textCss({...cs, ...as}, ap)); box.add_child(l); } else { const t = appTexture(it.app, as.width, as.appIcons); if (!s.focused && as.appIcons === 'tinted') t.opacity = 170; box.add_child(t); }
        if (cfg.windows && cfg.titleLength) { const l = new St.Label({text: it.windows[0].title?.slice(0, cfg.titleLength) ?? '', y_align: A.CENTER}); l.set_style(textCss(cs, ap)); box.add_child(l); }
        if (it.focused && W.focusedWindowStyle) box.set_style(`spacing: 3px; padding: 2px 3px; border-radius: 5px; background-color: ${css(parseColor(W.focusedWindowStyle.background, ap) ?? {...(parseColor(cs.foreground, ap) ?? {r: 255, g: 255, b: 255}), a: 0.18})};`);
        if (cfg.windows) box.connect('button-release-event', (_a, e) => { if (e.get_button() !== 1) return Clutter.EVENT_PROPAGATE; Main.activateWindow(it.windows[0]); return Clutter.EVENT_STOP; });
        box._delegate = {sbWindows: it.windows, getDragActor: () => it.app.create_icon_texture(24), getDragActorSource: () => box}; DND.makeDraggable(box, {dragActorOpacity: 220}); return box;
    }
    /** The highlight glides to the focused cell. */
    _slide() {
        const c = this.current; if (!c || c.get_parent() !== this.row || !this.mark.visible) return; const b = c.get_allocation_box(), s = scaleFactor(), u = this.under; let to = {x: b.x1, y: b.y1, width: b.get_width(), height: b.get_height()};
        if (this.kind === 'underline') { const w = u.width ? u.width * s : to.width, h = (u.height ?? 2) * s; to = {x: b.x1 + (to.width - w) / 2 + (u.offsetX ?? 0) * s, y: b.y2 - h + (u.offsetY ?? 0) * s, width: w, height: h}; } const k = JSON.stringify(to); if (k === this._to) return; const first = !this._to; this._to = k;
        const go = () => { if (this.view._dead) return GLib.SOURCE_REMOVE; if (first || !this.app.motion) { this.mark.set_position(to.x, to.y); this.mark.set_size(to.width, to.height); } else this.mark.ease({...to, duration: 220, mode: Clutter.AnimationMode.EASE_OUT_CUBIC}); return GLib.SOURCE_REMOVE; }; global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, go);
    }
    /** To the next or previous one, and only one at a time however fast the wheel turns. */
    scroll(up) { const now = GLib.get_monotonic_time(); if (now - (this._scrolled ?? 0) < 150000) return; this._scrolled = now; global.workspace_manager.get_active_workspace().get_neighbor(up ? Meta.MotionDirection.LEFT : Meta.MotionDirection.RIGHT).activate(global.get_current_time()); }
}
const resolveStyleKeep = (a, b) => { const out = {...a, ...b}; for (const k of ['style', 'appStyle', 'indicatorStyle', 'focusedWindowStyle']) if (a?.[k] || b?.[k]) out[k] = {...a?.[k], ...b?.[k], ...(a?.[k]?.states || b?.[k]?.states ? {states: {...a?.[k]?.states, ...b?.[k]?.states}} : {})}; return out; };

/** A symbol that opens something. */
class SymbolWidget extends Special {
    constructor(view, symbol, click) { super(view); this.symbol = view.widget.icon ?? symbol; this.icon = new St.Icon({gicon: gicon(this.symbol), y_align: A.CENTER}); this.actor.add_child(this.icon); if (click) this.click = click; }
    update(style) { this.style = style; const sh = contentShadow(style, this.view.ctx.appearance); setCss(this.icon, `${textCss(style, this.view.ctx.appearance)}; icon-size: ${style.iconSize + 1}px; ${sh ? `icon-shadow: ${sh};` : ''}`); }
}
class AppleMenu extends SymbolWidget {
    constructor(view) { super(view, 'apple.logo'); if (!view.widget.icon && GLib.get_os_info('ID') === 'ubuntu') this.icon.gicon = new Gio.ThemedIcon({name: 'view-app-grid-ubuntu-symbolic'});
        // A new version shows as a dot on the icon.
        this.actor.remove_child(this.icon); const box = new St.Widget({layout_manager: new Clutter.BinLayout(), y_align: A.CENTER}); box.add_child(this.icon); this.dot = new St.Widget({x_expand: true, y_expand: true, x_align: A.END, y_align: A.START, visible: false}); box.add_child(this.dot); this.actor.add_child(box); this._off = view.app.updates.listen(() => this._mark()); this._mark(); }
    _mark() { this.dot.visible = this.app.updates.dot; }
    destroy() { this._off(); super.destroy(); }
    update(style) { super.update({...style, iconSize: (style.iconSize ?? 13) + 2}); const s = scaleFactor(); this.dot.set_style(`width: 8px; height: 8px; border-radius: 4px; background-color: ${this.app._accent() ?? '#ff7a45'};`); this.dot.translation_x = 4 * s; this.dot.translation_y = -3 * s; this._mark(); }
    click() { const {app, widget: w} = this; if (w.click === 'systemSettings') { app.openTarget('settings:'); return; } if (w.click === 'lockScreen') { app.system('activateLockScreen'); return; }
        app.choose(this.view.actor, [...app.updates.rows(), app.focusMode.now ? {title: 'Stop Focusing', icon: 'bundled:timer', run: () => app.focusMode.stop()} : {title: 'Focus…', icon: 'bundled:timer', run: () => app.focusMode.ask(this.view)}, {title: 'About This Computer', icon: 'info.circle', run: () => app.openTarget('settings:about')}, null, {title: 'System Settings…', icon: 'gear', run: () => app.openTarget('settings:')}, {title: 'Bar Settings…', icon: 'menubar.rectangle', run: () => app.openSettings()}, {title: 'Keyboard Shortcuts…', icon: 'keyboard', run: () => app.shortcuts.show()}, {title: 'Widget Store…', icon: 'plus', run: () => app.openStore()}, {title: 'App Store…', icon: 'shippingbox', run: () => app.openTarget('snap-store_snap-store.desktop', 'org.gnome.Software.desktop')}, null, {title: 'All Apps', icon: 'square.grid.3x3', run: () => Main.overview.showApps()}, {title: 'Overview', icon: 'macwindow', run: () => Main.overview.toggle()}, {title: 'Force Quit…', icon: 'xmark.circle', run: () => app.openTarget('org.gnome.SystemMonitor.desktop')}, null, {title: 'Suspend', icon: 'zzz', run: () => app.system('activateSuspend')}, {title: 'Restart…', icon: 'arrow.clockwise', run: () => app.system('activateRestart')}, {title: 'Power Off…', icon: 'power', run: () => app.system('activatePowerOff')}, null, {title: 'Lock Screen', icon: 'lock', run: () => app.system('activateLockScreen')}, {title: 'Log Out…', icon: 'rectangle.portrait.and.arrow.right', run: () => app.system('activateLogout')}]); }
}

/** The focused app's name with its menus: its own menu bar when it exports one, else its actions and window controls. */
class AppMenuWidget extends Special {
    get visible() { return !!this.app.focusApp || this.widget.showDesktop === true; }
    constructor(view) { super(view); this.actor.set_style('spacing: 2px;'); this._off = this.app.onFocus(() => this.rebuild()); this.on(global.display, 'notify::focus-window', () => this.rebuild()); }
    rebuild() { this._key = null; if (this.view._dead) return; this.view.update(); this.view.bar.relayout(); }
    update(style) {
        this.style = style; const app = this.app.focusApp, win = global.display.focus_window, open = this.widget.expandOnHover && !this.view.hovered, key = `${app?.get_id()}${win?.get_id()}${open}${JSON.stringify(style)}${this.view.ctx.appearance}`; if (key === this._key) return; this._key = key; this.actor.destroy_all_children(); this._model = null;
        const title = (text, bold, run) => { const b = new St.Button({label: text, can_focus: true, y_align: A.CENTER}), sh = contentShadow(style, this.view.ctx.appearance), paint = h => b.set_style(`${textCss({...style, fontWeight: bold ? 'bold' : style.fontWeight}, this.view.ctx.appearance)}; padding: 0 7px; border-radius: ${this.view.inner ? Math.max(4, this.view.inner.radius - 5) : 6}px; ${sh ? `text-shadow: ${sh};` : ''} background-color: ${h ? 'rgba(128,128,128,0.25)' : 'transparent'};`); paint(false); b.connect('notify::hover', () => paint(b.hover)); b.connect('clicked', () => run(b)); this.actor.add_child(b); };
        title(appName(app) ?? 'Desktop', true, b => this._appMenu(b, app)); if (!app || open) return; const path = win?.get_gtk_menubar_object_path(), bus = win?.get_gtk_unique_bus_name();
        if (path && bus) { const model = this._model = Gio.DBusMenuModel.get(Gio.DBus.session, bus, path), fill = () => { if (this._model !== model || this.view._dead) return; this.actor.get_children().slice(1).forEach(c => c.destroy()); for (let i = 0; i < model.get_n_items(); i++) { const label = model.get_item_attribute_value(i, 'label', null)?.unpack(), sub = model.get_item_link(i, 'submenu'); if (label && sub) title(label.replace(/_/g, ''), false, b => this._model_(b, sub, win, bus)); } this.view.bar.relayout(); }; this.on(model, 'items-changed', fill); fill(); if (model.get_n_items()) return; }
        const info = app.get_app_info(), acts = info?.list_actions() ?? []; if (acts.length) title('File', false, b => this.app.choose(b, acts.map(a => ({title: info.get_action_name(a), run: () => app.launch_action(a, global.get_current_time(), -1)})))); if (win) title('Window', false, b => this._window(b, win, app));
    }
    _appMenu(b, app) { if (!app) return; this.app.choose(b, [{title: `New ${appName(app)} Window`, run: () => app.open_new_window(-1), off: !app.can_open_new_window()}, null, {title: `Hide ${appName(app)}`, run: () => app.get_windows().forEach(w => w.minimize())}, {title: 'App Details', run: () => this.app.openTarget('settings:applications')}, null, {title: `Quit ${appName(app)}`, run: () => app.request_quit()}]); }
    _window(b, w, app) { const max = isMaximized(w), n = global.workspace_manager.n_workspaces; this.app.choose(b, [{title: 'Minimize', run: () => w.minimize(), off: !w.can_minimize()}, {title: max ? 'Restore' : 'Maximize', run: () => setMaximized(w, !max), off: !w.can_maximize()}, {title: w.is_above() ? 'Not Always on Top' : 'Always on Top', run: () => w.is_above() ? w.unmake_above() : w.make_above()}, null, ...Array.from({length: n}, (_, i) => ({title: `Move to Workspace ${i + 1}`, checked: w.get_workspace().index() === i, run: () => w.change_workspace_by_index(i, false)})), null, ...app.get_windows().slice(0, 12).map(x => ({title: x.title ?? '', checked: x === w, run: () => Main.activateWindow(x)})), null, {title: 'Close', run: () => w.delete(global.get_current_time())}]); }
    /** An exported GMenu, with its actions sent back to the app. */
    _model_(b, model, win, bus) {
        const group = p => p ? Gio.DBusActionGroup.get(Gio.DBus.session, bus, p) : null, groups = {app: group(win.get_gtk_application_object_path()), win: group(win.get_gtk_window_object_path()), unity: group(win.get_gtk_menubar_object_path())}; Object.values(groups).forEach(g => g?.list_actions());
        const items = m => { const out = []; for (let i = 0; i < m.get_n_items(); i++) { const at = k => m.get_item_attribute_value(i, k, null), sec = m.get_item_link(i, 'section'), sub = m.get_item_link(i, 'submenu'), label = at('label')?.unpack()?.replace(/_/g, ''); if (sec) out.push(null, ...items(sec)); else if (label) { const [ns, ...rest] = (at('action')?.unpack() ?? '').split('.'), name = rest.join('.'), target = at('target'); out.push({title: label, submenu: sub ? () => items(sub) : null, run: () => groups[ns]?.activate_action(name, target)}); } } return out; };
        // Submenus arrive over D-Bus after they're first read.
        items(model); GLib.timeout_add(GLib.PRIORITY_DEFAULT, 90, () => { if (!this.view._dead) this.app.choose(b, items(model)); return GLib.SOURCE_REMOVE; });
    }
    click() {}
    destroy() { super.destroy(); this._off?.(); }
}

/** Status icons from GNOME's own panel, which this bar replaces. */
class MenuBarItems extends SymbolWidget {
    constructor(view) { super(view, 'chevron.down'); const q = () => this.view.changed(); Main.panel._rightBox.connectObject('child-added', q, 'child-removed', q, this.view.actor); }
    get visible() { return this.widget.hideWhenIdle === false || this.items().length > 0; }
    items() { const hide = new Set(['activities', 'dateMenu', 'quickSettings', 'appMenu', 'screenRecording', 'screenSharing', 'dwellClick', 'a11y', 'keyboard', ...(this.widget.hidden ?? [])]); return Object.entries(Main.panel.statusArea).filter(([k, v]) => !hide.has(k) && v?.container && v.visible !== false && v.menu); }
    popup() {
        return {pin: false, style: {width: 230}, dismissOnAction: false, build: ctx => { const box = new Box({orientation: Clutter.Orientation.VERTICAL, x_expand: true, style: 'spacing: 2px;'}), items = this.items(), nodes = []; const add = (icon, text, run) => { const r = new St.Button({x_expand: true, can_focus: true, x_align: A.FILL}), row = new St.BoxLayout({style: 'spacing: 10px; padding: 6px 8px;'}); if (icon) row.add_child(icon); row.add_child(new St.Label({text, y_align: A.CENTER})); r.set_child(row); r.connect('clicked', run); r.connect('notify::hover', () => r.set_style(`border-radius: 8px; background-color: ${r.hover ? 'rgba(128,128,128,0.22)' : 'transparent'};`)); box.add_child(r); nodes.push(r); };
            for (const [k, v] of items) { const src = find(v, a => a instanceof St.Icon), icon = src ? new St.Icon({gicon: src.gicon, icon_name: src.gicon ? null : src.icon_name, icon_size: 16}) : null; add(icon, v.accessible_name || v._indicator?.title || k.replace(/^appindicator-/, '').replace(/@.*/, ''), () => { ctx.close(); this.app.openNative(k, this.view.actor); }); } if (!items.length) box.add_child(new St.Label({text: 'No status icons are running.'})); return {actor: box, update: s => setCss(box, `spacing: 2px; ${textCss(s, ctx.appearance)};`)}; }};
    }
}
const find = (a, ok) => { if (ok(a) && a.visible) return a; for (const c of a.get_children()) { const r = find(c, ok); if (r) return r; } return null; };

/** Apps whose window slides out from under the bar. */
class DockedApps extends Special {
    constructor(view) { super(view); this.on(global.display, 'notify::focus-window', () => this._tuck()); this.on(Shell.AppSystem.get_default(), 'app-state-changed', () => this.queue()); }
    list() { const sys = Shell.AppSystem.get_default(); return (this.widget.apps ?? (this.widget.dock ? [this.widget.dock] : [])).map(d => ({...d, shell: sys.lookup_app(d.app) ?? sys.lookup_app(`${d.app}.desktop`)})).filter(d => d.shell); }
    update(style) { this.style = style; const key = JSON.stringify([this.widget.apps, this.out, style.iconSize]); if (key === this._key) return; this._key = key; this.actor.destroy_all_children(); this.actor.set_style('spacing: 6px;'); const list = this.list(); this.visible = list.length > 0; for (const d of list) { const b = new St.Button({child: appTexture(d.shell, (style.iconSize ?? 13) + 5, style.appIcons), can_focus: true, y_align: A.CENTER}); b.set_style(`border-radius: 6px; padding: 2px; background-color: ${this.out === d.app ? 'rgba(128,128,128,0.35)' : 'transparent'};`); b.connect('clicked', () => this.toggle(d, b)); this.actor.add_child(b); } }
    toggle(d, anchor) {
        const win = d.shell.get_windows()[0]; if (win && this.out === d.app && !win.minimized) { win.minimize(); this.out = null; this.queue(); return; }
        if (win) { this._place(d, win, anchor); return; } d.shell.activate(); let tries = 0; if (this._wait) GLib.source_remove(this._wait); this._wait = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 150, () => { const w = d.shell.get_windows()[0]; if (!w && ++tries < 60 && !this.view._dead) return GLib.SOURCE_CONTINUE; this._wait = 0; if (w && !this.view._dead) this._place(d, w, anchor); return GLib.SOURCE_REMOVE; });
    }
    _place(d, win, anchor) { const m = this.view.bar.monitor, s = scaleFactor(), h = Math.round((d.height ?? m.height / s * 0.6) * s), w = Math.min(m.width - 16, Math.round((d.width ?? 900) * s)), [ax] = anchor.get_stage() ? anchor.get_transformed_position() : this.view.actor.get_transformed_position(), x = d.placement === 'center' ? m.x + (m.width - w) / 2 : ax - w / 2 + 12, edge = this.view.bar.stripEdge(); this.out = d.app; this._auto = d.autoTuck !== false ? win : null; if (isMaximized(win)) setMaximized(win, false); win.change_workspace(global.workspace_manager.get_active_workspace()); win.move_resize_frame(true, Math.round(Math.max(m.x + 8, Math.min(x, m.x + m.width - w - 8))), Math.round(this.view.bar.bottom ? edge - 6 - h : edge + 6), w, h); Main.activateWindow(win); this._since = GLib.get_monotonic_time(); this.queue(); }
    _tuck() { const w = this._auto, f = global.display.focus_window; if (!w || !f || f === w || f.get_transient_for() === w || GLib.get_monotonic_time() - (this._since ?? 0) < 4e5) return; this._auto = null; this.out = null; if (!w.minimized) w.minimize(); this.queue(); }
    destroy() { super.destroy(); if (this._wait) GLib.source_remove(this._wait); }
}

class Later extends Special {
    constructor(view) { super(view); this.node = createNode({...view.ctx, output: () => this.output()}, R([S('timer'), F('text', null, null, {hideWhenEmpty: 'text'})])); this.actor.add_child(this.node.actor); this._off = this.app.later.listen(() => { this.view.changed(); this.view.bar.relayout(); }); }
    output() { const l = this.app.later, due = l.due[0], next = l.next(this.app.config.later?.shows ?? 'timer'); const text = due ? due.title || 'Time’s up' : next ? next.kind === 'timer' ? next.paused != null ? '⏸' : countdown(next.at - Date.now()) : `${next.title} · ${countdown(next.at - Date.now())}` : ''; return {text, fields: {text}, values: {}, state: due ? 'warning' : undefined}; }
    update(style) { this.style = style; this.node.update(style); }
    popup() { return {style: {width: 340}, dismissOnAction: false, build: ctx => new LaterPanel(ctx)}; }
    destroy() { super.destroy(); this._off(); }
}
class LaterPanel extends Custom {
    constructor(ctx) {
        super(ctx); this.later = ctx.app.later; this.entry = new St.Entry({hint_text: 'tom 9 invoice, 25m tea, or an idea', can_focus: true, x_expand: true}); this.actor.add_child(this.entry); ctx.focus = this.entry; this.entry.clutter_text.connect('text-changed', () => this.update(this.style)); this.entry.clutter_text.connect('activate', () => { const t = this.entry.text; if (t.trim()) { this.entry.text = ''; this.later.add(t); } });
        this.block(F('hint', 'secondary', {fontSize: 12}, {hideWhenEmpty: 'hint'})); const act = (name, icon) => ({type: 'symbol', name: icon, native: {later: name}, onClick: name, style: {opacity: 0.6, states: {hover: {opacity: 1}}}});
        this.block({type: 'list', source: 'items', maxHeight: 360, style: {spacing: 8}, row: R([act('done', 'circle'), C([F('title', 'value'), F('when', 'secondary', {fontSize: 11}, {hideWhenEmpty: 'when'})], {style: {spacing: 0}}), {...act('pause', 'pause'), hideWhenEmpty: 'timer'}, {...act('snooze', 'arrow.clockwise'), hideWhenEmpty: 'due'}])}); this.block(F('empty', 'secondary', null, {hideWhenEmpty: 'empty'})); this.block(C([D, R([T('History', 'heading', {fontSize: 12}), T('Clear', 'secondary', {fontSize: 12}, {native: {later: 'clear'}, onClick: 'c', fitWidth: true, alignment: 'trailing'})]), {type: 'list', source: 'history', maxHeight: 120, row: F('title', 'secondary', {fontSize: 12})}], {hideWhenEmpty: 'hasHistory'})); this._off = this.later.listen(() => { if (this.style) this.update(this.style); });
    }
    act(a) { if (!a.native?.later) return false; this.later[a.native.later](a.row?.id); return true; }
    refresh() {
        const c = this.ctx, p = this.entry.text.trim() ? parseLater(this.entry.text, new Date(), c.config.later) : null, when = i => i.at ? i.kind === 'timer' ? i.paused != null ? 'Paused' : countdown(i.at - Date.now()) : formatDate(new Date(i.at), 'EEE d MMM HH:mm') : ''; setCss(this.entry, `${textCss(this.style, c.appearance)}; padding: 8px 10px; border-radius: 9px; border: none; background-color: ${css(parseColor(c.config.tokens?.track, c.appearance))};`);
        const all = this.later.items, h = this.later.history.slice(0, 12); this.data = {values: {}, fields: {hint: p ? p.kind === 'idea' ? '↵ Keep as an idea' : p.kind === 'timer' ? `↵ Start a timer for ${countdown(p.seconds * 1000)}` : `↵ Remind on ${formatDate(new Date(p.at), 'EEE d MMM')} at ${formatDate(new Date(p.at), 'HH:mm')}${p.repeat ? `, every ${p.repeat}` : ''}` : '', empty: all.length || p ? '' : 'Nothing kept for later.', hasHistory: h.length ? '1' : ''}, lists: {items: all.map(i => ({id: i.id, title: `${i.title || (i.kind === 'timer' ? 'Timer' : 'Reminder')}${i.project ? `  #${i.project}` : ''}`, when: when(i), timer: i.kind === 'timer' && !i.due ? '1' : '', due: i.due ? '1' : ''})), history: h}};
    }
    destroy() { super.destroy(); this._off(); }
}
class Agents extends Special {
    constructor(view) { super(view); view.actor.accessible_name = 'Claude and Codex'; this.node = createNode({...view.ctx, output: () => this.output()}, R([S('terminal'), F('text')])); this.actor.add_child(this.node.actor); const sync = () => { this.view.changed(); this.view.bar.relayout(); }; this._offs = [this.app.agents.listen(sync), this.app.onClock(sync)]; }
    output() { const d = this.app.agents, l = d.list(), wait = d.requests.length + l.filter(a => a.state === 'waiting').length, work = d.working().length + l.filter(a => a.state === 'working').length, text = wait ? `${wait} waiting` : work ? `${work} working` : 'Done'; return {text, fields: {text}, values: {}, state: wait ? 'waiting' : undefined, busy: work, tooltip: ''}; }
    update(style) { this.style = style; const o = this.output(); this.visible = o.state === 'waiting' || this.view.opened || this.app.agents.list().length > 0 || (o.busy > 0 && agentOptions(this.app.config).working); this.node.update(style); }
    popup() { return agentsSpec(this.app); }
    destroy() { super.destroy(); this._offs.forEach(f => f()); }
}
class QuickToggles extends SymbolWidget { constructor(v) { super(v, 'switch.2'); } popup() { return {style: {width: 330}, dismissOnAction: true, build: ctx => new QuickTogglesPanel(ctx, this.widget)}; } }
class Shelf extends SymbolWidget { constructor(v) { super(v, 'tray', () => this.app.shelf.toggle()); } }
class ControlCenter extends SymbolWidget { constructor(v) { super(v, 'slider.horizontal.3', () => this.app.openNative('quickSettings', v.actor)); } }
class StableBarIcon extends SymbolWidget { constructor(v) { super(v, 'menubar.rectangle', () => this.app.openSettings()); } }

/** Pinned and running apps, for people who want the dock in the bar. */
class Dock extends Special {
    constructor(view) {
        super(view); const q = () => { this._key = null; this.queue(); }; this._off = this.app.launching.listen(q); this.on(AppFavorites.getAppFavorites(), 'changed', q); this.on(Shell.AppSystem.get_default(), 'app-state-changed', q); this.on(global.display, 'notify::focus-window', q); this._offChrome = this.app.chrome.listen(q); this.on(Shell.WindowTracker.get_default(), 'tracked-windows-changed', q); this.actor.set_style('spacing: 2px;');
    }
    list() { const fav = AppFavorites.getAppFavorites().getFavorites(), ids = new Set(fav.map(a => a.get_id())); return [...fav, ...Shell.AppSystem.get_default().get_running().filter(a => !ids.has(a.get_id()) && windowsOf(a).length)].slice(0, 20); }
    /** One icon per app, or one per Chrome profile plus one for windows whose profile isn't known. */
    entries(o) {
        const {chrome} = this.app; return this.list().flatMap(app => {
            const id = app.get_id(); if (o.profiles !== 'icons' || !chrome.handles(app)) return [{key: id, app, name: appName(app), windows: () => windowsOf(app)}];
            const rest = () => windowsOf(app).filter(w => !chrome.of(w)); return [...chrome.list.map(profile => ({key: `${id}#${profile.dir}`, app, profile, name: `${appName(app)}: ${profile.name}`, windows: () => windowsOf(app).filter(w => chrome.of(w)?.dir === profile.dir)})), ...(rest().length ? [{key: id, app, name: appName(app), windows: rest}] : [])];
        });
    }
    update(style) {
        this.style = style; const o = dockOptions(this.app.config), size = Math.min(this.app.config.gnome?.dock?.iconSize ?? 20, this.view.bar.height - 14), ap = this.view.ctx.appearance, dot = css(parseColor(style.accent ?? this.app.config.tokens?.accent, ap) ?? {r: 255, g: 255, b: 255, a: 1}), focus = global.display.focus_window, {chrome, launching} = this.app;
        const list = this.entries(o).map(e => { const wins = e.windows(); return {...e, count: wins.length, on: e.profile ? wins.length > 0 : wins.length > 0 || e.app.state !== Shell.AppState.STOPPED, focused: e.profile || o.profiles === 'icons' ? wins.includes(focus) : e.app.get_id() === this.app.focusApp?.get_id(), wait: launching.has(e.app) && (!e.profile || chrome.waiting(e.profile))}; }), key = JSON.stringify([size, dot, ap, style.foreground, o, list.map(e => [e.key, e.count, e.on, e.focused, e.wait, e.profile])]);
        if (key === this._key) return; this._key = key; this._hideName(); this.actor.destroy_all_children(); this.o = o; this.buttons = [];
        for (const e of list) {
            const box = new St.Widget({layout_manager: new Clutter.BinLayout()}), b = new St.Button({child: box, can_focus: true, track_hover: true, y_align: A.CENTER, accessible_name: e.name, button_mask: St.ButtonMask.ONE | St.ButtonMask.TWO | St.ButtonMask.THREE}), paint = () => b.set_style(`padding: 2px 5px 4px 5px; border-radius: 8px; background-color: ${b.hover ? 'rgba(128,128,128,0.35)' : e.focused ? 'rgba(128,128,128,0.2)' : 'transparent'};`), s = scaleFactor(), t = appTexture(e.app, size, 'color'); box.add_child(t); if (e.wait) box.add_child(spinner(size));
            if (e.on && !e.wait) { const row = new St.BoxLayout({x_align: A.CENTER, y_align: A.END, x_expand: true, y_expand: true, translation_y: 4 * s, style: 'spacing: 2px;'}), n = o.marks === 'dots' ? Math.max(1, Math.min(4, e.count)) : 1; for (let i = 0; i < n; i++) row.add_child(new St.Widget({style: `width: ${i || !e.focused ? n > 1 ? 3 : 4 : 8}px; height: 3px; border-radius: 2px; background-color: ${dot};`})); box.add_child(row); }
            if (e.profile) { const face = avatar(e.profile, Math.max(11, Math.round(size * 0.55))); face.set({x_align: A.END, y_align: A.END, x_expand: true, y_expand: true, translation_x: 4 * s, translation_y: s}); box.add_child(face); }
            if (o.marks === 'number' && e.count > 1) { const c = countBadge(String(e.count), Math.max(12, Math.round(size * 0.6))); c.translation_x = 5 * s; c.translation_y = -2 * s; box.add_child(c); }
            paint(); b.connect('notify::hover', () => { paint(); if (b.hover) this._name({get_name: () => e.name}, b); else this._hideName(); }); b.connect('clicked', (_b, n) => this._press(e, b, t, n)); this.actor.add_child(b); this.buttons.push([b, e, t]);
        }
        if (o.appsButton !== false) this.actor.add_child(this._appsButton(size, style, ap));
    }
    _press(e, b, icon, n) { this._hideName(); if (n === 3) this._menu(e, b); else if (!e.windows().length) this._open(e, icon); else if (n === 2) { if (e.profile) this.app.chrome.launch(e.app, e.profile); else e.app.open_new_window(-1); } else this._go(e, b); }
    _open(e, icon) { if (!e.profile) { this._launch(e.app, icon); return; } if (this.app.motion) zoomOutActor(icon); this.app.chrome.launch(e.app, e.profile); }
    /** A click that closed a popup and landed on an icon. The icon whose panel was open only closes it. */
    clickAt(x, y, button, openKey) { const hit = this.buttons?.find(([b]) => { const [ax, ay] = b.get_transformed_position(), [w, h] = b.get_transformed_size(); return x >= ax && x < ax + w && y >= ay && y < ay + h; }); if (hit && (button !== 1 || hit[1].key !== openKey)) this._press(hit[1], hit[0], hit[2], button); }
    _launch(a, icon) { if (this.app.motion) zoomOutActor(icon); a.activate(); this.app.launching.start(a); }
    _appsButton(size, style, ap) {
        const icon = new St.Icon({gicon: gicon('view-app-grid-symbolic'), icon_size: Math.round(size * 0.8)}), b = new St.Button({child: icon, can_focus: true, track_hover: true, y_align: A.CENTER, accessible_name: 'All Apps'}), paint = () => b.set_style(`${textCss(style, ap)}; padding: 2px 6px; border-radius: 8px; background-color: ${b.hover ? 'rgba(128,128,128,0.35)' : 'transparent'};`); paint();
        b.connect('notify::hover', () => { paint(); if (b.hover) this._name({get_name: () => 'All Apps'}, b); else this._hideName(); }); b.connect('clicked', () => { this._hideName(); const {overview} = Main; if (overview.visible && overview.dash.showAppsButton.checked) overview.hide(); else overview.showApps(); }); return b;
    }
    /** Show an app's windows, or bring it forward, step through its windows, or minimize its only one. */
    _go(e, b) {
        const w = e.windows(), focus = global.display.focus_window; if (w.length > 1 && this.o.click === 'show') { const {app} = this, [x] = b.get_transformed_position(), [width] = b.get_transformed_size(); app.readProfiles(); app.popups.open(this.view, windowsSpec(e, [x, width], {profiles: this.o.profilePictures && this.o.profiles !== 'off' && app.chrome.handles(e.app)})); return; }
        if (focus && w.includes(focus)) { if (w.length === 1) w[0].minimize(); else Main.activateWindow(w.at(-1)); } else Main.activateWindow(w[0]);
    }
    _menu(e, b) {
        const {app: a} = e, {chrome} = this.app, fav = AppFavorites.getAppFavorites(), id = a.get_id(), wins = e.windows(), info = a.get_app_info(), acts = info?.list_actions() ?? [], has = this.o.profiles !== 'off' && chrome.handles(a), face = p => () => avatar(p, 20); this.app.readProfiles();
        const open = !has ? [{title: e.name, run: () => {}, off: true}] : e.profile ? [{title: e.profile.name, off: true, run: () => {}, actor: face(e.profile)}, {title: 'New Window', run: () => chrome.launch(a, e.profile)}] : [{title: 'Open a new window as', off: true, run: () => {}}, ...chrome.list.map(p => ({title: p.name, actor: face(p), run: () => chrome.launch(a, p)}))];
        // The panel lists several windows by picture; one window, or stepping through them, needs the titles here.
        const titles = wins.length && (wins.length === 1 || this.o.click === 'next') ? [...(has ? [null] : []), ...wins.map(w => ({title: (w.title ?? '').slice(0, 50), run: () => Main.activateWindow(w)}))] : [], whose = has && wins.length === 1 ? [{title: 'This window’s profile', submenu: () => chrome.list.map(p => ({title: p.name, checked: chrome.of(wins[0])?.dir === p.dir, run: () => chrome.set(wins[0], p)}))}] : [];
        this.app.choose(b, [...open, ...titles, ...whose, null, ...(a.can_open_new_window() && !has && !acts.includes('new-window') ? [{title: 'New Window', run: () => a.open_new_window(-1)}] : []), ...acts.filter(x => !has || x !== 'new-window').map(x => ({title: info.get_action_name(x), run: () => a.launch_action(x, global.get_current_time(), -1)})), null, {title: fav.isFavorite(id) ? 'Unpin' : 'Pin', run: () => fav.isFavorite(id) ? fav.removeFavorite(id) : fav.addFavorite(id)}, ...(wins.length ? [{title: 'Quit', run: () => a.request_quit()}] : [])]);
    }
    _name(a, b) { this._hideName(); const l = this._label = new St.Label({text: appName(a), style_class: 'dash-label'}); Main.layoutManager.addTopChrome(l); const [x, y] = b.get_transformed_position(), [w, h] = b.get_transformed_size(), bar = this.view.bar; l.set_position(Math.round(Math.max(bar.monitor.x + 4, x + (w - l.width) / 2)), Math.round(bar.bottom ? y - l.height - 8 : y + h + 8)); }
    _hideName() { this._label?.destroy(); this._label = null; }
    click() {}
    destroy() { this._off(); this._offChrome(); this._hideName(); super.destroy(); }
}
/** Search and ask: a button, or an island hanging from the edge with the time and any running timer. */
class AskWidget extends Special {
    constructor(view) {
        super(view); const {island} = this.widget; view.actor.accessible_name = 'Search and ask'; this.icon = new St.Icon({gicon: gicon('bundled:spark'), y_align: A.CENTER}); this.actor.add_child(this.icon); if (!island) return;
        view.actor.y_align = view.bar.bottom ? A.END : A.START; this.timer = new St.Label({y_align: A.CENTER}); this.time = new St.Label({y_align: A.CENTER}); this.actor.add_child(this.timer); this.actor.add_child(this.time); this.clock = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'}); const q = () => this.queue(); this.on(this.clock, 'changed::clock-format', q); this._offs = [this.app.onClock(q), this.app.later.listen(q)];
    }
    output() { return {text: 'Search and ask', tooltip: 'Search and ask', fields: {}, values: {}}; }
    update(style) {
        this.style = style; if (!this.widget.island) { this.icon.icon_size = (style.iconSize ?? 13) + 2; this.icon.set_style(textCss(style, this.view.ctx.appearance)); return; }
        const {bar} = this.view, r = Math.min(18, bar.height / 2), next = this.app.later.next('timer'); this.icon.icon_size = 15; this.timer.text = next ? next.paused != null ? '⏸' : countdown(next.at - Date.now()) : ''; this.timer.visible = !!next; this.time.text = formatDate(new Date(), this.clock.get_string('clock-format') === '12h' ? 'h:mm a' : 'HH:mm', {});
        setCss(this.actor, `spacing: 16px; padding: 0 18px; height: ${bar.height - 4}px; color: #f5f3f7; font-weight: bold; font-size: ${Math.max(13, style.fontSize ?? 13)}px; background-color: ${this.view.hovered ? '#242428' : '#101012'}; border-radius: ${bar.bottom ? `${r}px ${r}px 0 0` : `0 0 ${r}px ${r}px`};`);
    }
    popup() { return askSpec(this.app, !!this.widget.island); }
    destroy() { this._offs?.forEach(f => f()); super.destroy(); }
}
/** Update, while a new version waits. */
class UpdateButton extends Special {
    constructor(view) { super(view); view.actor.accessible_name = 'Update Shellrail'; this.icon = new St.Icon({gicon: gicon('arrow.down.circle'), y_align: A.CENTER}); this.label = new St.Label({text: 'Update', y_align: A.CENTER}); this.actor.add_child(this.icon); this.actor.add_child(this.label); this._off = this.app.updates.listen(() => view.changed()); }
    get visible() { return this.app.updates.button; }
    output() { return {text: 'Update', tooltip: `Shellrail ${this.app.updates.release?.version ?? ''} is ready`, fields: {}, values: {}}; }
    update(style) { setCss(this.actor, 'spacing: 6px;'); this.icon.icon_size = style.iconSize ?? 13; const css = textCss(style, this.view.ctx.appearance); this.icon.set_style(css); this.label.set_style(css); }
    click() { this.app.updates.open(); }
    destroy() { this._off(); super.destroy(); }
}
/** Focus: the time left while focusing, else a button to start. */
class FocusWidget extends Special {
    constructor(view) { super(view); view.actor.accessible_name = 'Focus'; this.mode = this.app.focusMode; this.icon = new St.Icon({y_align: A.CENTER}); this.label = new St.Label({y_align: A.CENTER}); this.actor.add_child(this.icon); this.actor.add_child(this.label); this._offs = [this.mode.listen(() => view.changed()), ...(this.mode.now ? [this.app.onClock(() => view.changed(), true)] : [])]; }
    get text() { const f = this.mode.now; return f ? countdown(span(f, Date.now())) : ''; }
    output() { const f = this.mode.now; return {text: this.text || 'Focus', tooltip: f ? '' : 'Focus', fields: {}, values: {}}; }
    update(style) { const f = this.mode.now, css = textCss(style, this.view.ctx.appearance); setCss(this.actor, 'spacing: 6px;'); this.icon.gicon = gicon(f?.paused != null ? 'pause' : 'bundled:timer'); this.icon.icon_size = (style.iconSize ?? 13) + 1; this.icon.set_style(css); this.label.set_style(`${css}; font-feature-settings: "tnum";`); this.label.text = this.text; this.label.visible = !!f; }
    popup() { return focusSpec(this.app); }
    destroy() { this._offs.forEach(f => f()); super.destroy(); }
}
export const SPECIAL = {meet: MeetBar, focus: FocusWidget, ask: AskWidget, update: UpdateButton, dock: Dock, workspaces: Workspaces, appleMenu: AppleMenu, appMenu: AppMenuWidget, menuBarItems: MenuBarItems, dockedApp: DockedApps, later: Later, agents: Agents, quickToggles: QuickToggles, dropShelf: Shelf, controlCenter: ControlCenter, stableBar: StableBarIcon};
void card; void PopupMenu;
