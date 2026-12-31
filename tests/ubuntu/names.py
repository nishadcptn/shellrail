"""Every name in this GNOME's libraries and shell code, one a line. Compare two versions to find what one lacks."""
import glob, re, subprocess
out = set(); word = re.compile(rb'[A-Za-z_][A-Za-z0-9_-]{2,}')
LIBS = 'Adw Atk Clutter Cogl Gdk GdkPixbuf Gio GioUnix GLib GLibUnix GObject Gsk Gtk Meta Mtk Pango PangoCairo Shell St Gvc'.split()
for f in glob.glob('/usr/lib/**/*.typelib', recursive=True):
    if f.split('/')[-1].split('-')[0] in LIBS and not f.endswith(('Gtk-3.0.typelib', 'Gdk-3.0.typelib')): out |= set(word.findall(open(f, 'rb').read()))
for lib in glob.glob('/usr/lib/**/gnome-shell/libshell-*.so', recursive=True):
    names = subprocess.run(['gresource', 'list', lib], capture_output=True, text=True).stdout.split()
    for n in names:
        if n.endswith('.js'): out |= set(word.findall(subprocess.run(['gresource', 'extract', lib, n], capture_output=True).stdout))
print('\n'.join(sorted(w.decode().replace('-', '_') for w in out)))
