import Gtk from 'gi://Gtk?version=4.0';
const a = new Gtk.Application({application_id: 'org.example.Window'}); a.connect('activate', () => new Gtk.ApplicationWindow({application: a, title: 'Test window', default_width: 600, default_height: 400}).present()); a.run([]);
