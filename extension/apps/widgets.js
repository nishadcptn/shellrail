// Parts that Ubuntu 24.04's libadwaita doesn't have yet, made from ones it has.
import Adw from 'gi://Adw?version=1';
import Gtk from 'gi://Gtk?version=4.0';

/** A row that's a button. Listen for "activated". */
export function buttonRow({title, css_classes = []}) { if (Adw.ButtonRow) return new Adw.ButtonRow({title, css_classes}); const r = new Adw.ActionRow({title, activatable: true, css_classes}); r.title_lines = 1; return r; }
const wide = 'prefer_wide_layout' in Adw.AlertDialog.prototype;
export function alertDialog({prefer_wide_layout, ...props}) { return new Adw.AlertDialog(wide && prefer_wide_layout ? {...props, prefer_wide_layout} : props); }
export function wrapBox(props) { if (Adw.WrapBox) return new Adw.WrapBox(props); const {child_spacing, line_spacing, ...rest} = props; return new Gtk.FlowBox({column_spacing: child_spacing, row_spacing: line_spacing, selection_mode: Gtk.SelectionMode.NONE, max_children_per_line: 30, ...rest}); }
export function spinner(size) { return Adw.Spinner ? new Adw.Spinner({height_request: size}) : new Gtk.Spinner({height_request: size, spinning: true}); }
/** A few choices side by side: `list` holds [id, text], and `run` gets the one that's picked. */
export function tabs(list, run) {
    if (Adw.ToggleGroup) { const t = new Adw.ToggleGroup({css_classes: ['round']}); for (const [name, label] of list) t.add(new Adw.Toggle({name, label})); t.active_name = list[0][0]; t.connect('notify::active-name', () => run(t.active_name)); return t; }
    const b = new Gtk.Box({css_classes: ['linked']}); let first = null; for (const [name, label] of list) { const x = new Gtk.ToggleButton({label, active: !first, ...(first ? {group: first} : {})}); first ??= x; x._name = name; x.connect('toggled', () => { if (x.active) run(name); }); b.append(x); } return b;
}
