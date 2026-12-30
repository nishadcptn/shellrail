#!/usr/bin/env python3
"""Draw the store's icon packs from one set of line drawings.
usage: uv run --with shapely --with svgelements tools/icon-packs.py [SHEET.svg]
Each icon is a line drawing on an 18 by 18 grid. A pack is the same drawing with a different pen, saved as filled
outlines because GNOME only recolors fills."""
import json, math, os, sys
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union
from shapely import affinity
from svgelements import Path, Move, Close

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'extension', 'store')
SUN = 'M9 5.6a3.4 3.4 0 1 0 0 6.800a3.4 3.4 0 0 0 0-6.800zM9 1.300v1.500M9 15.200v1.500M1.300 9h1.500M15.200 9h1.500M3.550 3.550l1.100 1.100M13.350 13.350l1.100 1.100M3.550 14.450l1.100-1.100M13.350 4.650l1.100-1.100'
CLOUD = 'M5 %s a3.200 3.200 0 0 1 .3-6.400a4.200 4.200 0 0 1 8-.5a3 3 0 0 1 .4 6.900z'
SPEAKER = 'M2 7v4h2.800l4 3.200V3.800L4.800 7z'
DOC = 'M4 2h6.500L14 5.500V16H4zM10.300 2v3.700H14'
BELL = 'M4.200 12.800V8.200a4.800 4.800 0 0 1 9.600 0v4.600l1.200 1.400H3zM7.600 16.300h2.800'
MIC = 'M9 2a2.300 2.300 0 0 0-2.300 2.300v4a2.300 2.300 0 0 0 4.600 0v-4A2.300 2.300 0 0 0 9 2zM4 8.300a5 5 0 0 0 10 0M9 13.300v2.700'
WIFI = ['M9 14v.1', 'M6.700 11.300c1.300-1.200 3.300-1.200 4.600 0', 'M4.300 8.500c2.700-2.400 6.700-2.400 9.400 0', 'M1.900 5.600c4.100-3.700 10.100-3.700 14.200 0']
BT = 'M5 5.500l8 7-4 3.500V2l4 3.500-8 7'
I = {
    'network-wireless-signal-excellent': ' '.join(WIFI), 'network-wireless-signal-good': ' '.join(WIFI[:3]), 'network-wireless-signal-ok': ' '.join(WIFI[:3]), 'network-wireless-signal-weak': ' '.join(WIFI[:2]), 'network-wireless-signal-none': WIFI[0],
    'network-wireless-offline': ' '.join(WIFI) + 'M3 2.500l12 13', 'network-wired': 'M6.500 2.500h5v4h-5zM2 11.500h5v4H2zM11 11.500h5v4h-5zM9 6.500V9M4.500 11.500V9h9v2.500',
    'audio-volume-high': SPEAKER + 'M11.300 6.600c1.300 1.300 1.300 3.500 0 4.800M13.600 4.300c2.600 2.600 2.600 6.800 0 9.400', 'audio-volume-medium': SPEAKER + 'M11.300 6.600c1.300 1.300 1.300 3.500 0 4.800', 'audio-volume-low': SPEAKER, 'audio-volume-muted': SPEAKER + 'M11.800 7l4 4M15.800 7l-4 4',
    'audio-input-microphone': MIC, 'microphone-sensitivity-muted': MIC + 'M3 2.500l12 13', 'audio-headphones': 'M3 13V9a6 6 0 0 1 12 0v4M3 10h2.500v5H3zM12.500 10H15v5h-2.500z',
    'bluetooth-active': BT, 'bluetooth-disabled': BT + 'M2.500 2.500l2 1.800M13.500 13.800l2 1.800',
    'x-office-calendar': 'M2.500 4h13v11.500h-13zM2.500 7.500h13M6 2v3M12 2v3', 'preferences-system-time': 'M9 2a7 7 0 1 0 0 14A7 7 0 0 0 9 2zM9 5v4.200l2.800 1.800', 'sb-timer': 'M9 4a6 6 0 1 0 0 12A6 6 0 0 0 9 4zM9 7v3.200M7 1.800h4', 'preferences-system-notifications': BELL, 'notifications-disabled': BELL + 'M2.500 2.500l13 13',
    'display-brightness': SUN, 'weather-clear': SUN, 'weather-clear-night': 'M14.800 11.200A6.500 6.500 0 1 1 6.800 3.200a5.300 5.300 0 0 0 8 8z', 'weather-overcast': CLOUD % '14', 'weather-few-clouds': 'M4.600 7.800a3 3 0 0 1 4.900-3.300M6.500 1v.6M1.600 6h.6M2.900 2.400l.5.5' + CLOUD % '15', 'weather-few-clouds-night': 'M4.300 8.200a3.600 3.600 0 0 1 2.600-6a3 3 0 0 0 2.300 2.400' + CLOUD % '15',
    'weather-showers': CLOUD % '11' + 'M6 13.500l-.8 2M9.300 13.500l-.8 2M12.600 13.500l-.8 2', 'weather-showers-scattered': CLOUD % '11' + 'M7 13.500l-.8 2M11.300 13.500l-.8 2', 'weather-snow': CLOUD % '11' + 'M6 14v.1M9.200 14v.1M12.400 14v.1M7.600 16.200v.1M10.800 16.200v.1', 'weather-storm': CLOUD % '11' + 'M9.800 12l-2 2.300h2.400l-1.800 2.300', 'weather-fog': CLOUD % '10.5' + 'M3 13h12M5 15.700h8',
    'media-playback-start': 'M5.500 3.500v11l9-5.500z', 'media-playback-pause': 'M6 3.500v11M12 3.500v11', 'media-skip-forward': 'M4 4v10l7.500-5zM14 4v10', 'media-skip-backward': 'M14 4v10L6.500 9zM4 4v10', 'folder-music': 'M7 13.500V4l7.500-1.500V12M7 13.500a2.200 1.900 0 1 1-4.400 0a2.200 1.900 0 0 1 4.400 0M14.500 12a2.200 1.900 0 1 1-4.400 0a2.200 1.900 0 0 1 4.400 0',
    'media-playlist-shuffle': 'M2 5h3l6 8h4.500M2 13h3l1.500-2M9.500 7L11 5h4.500M13.500 3l2 2-2 2M13.500 11l2 2-2 2', 'media-playlist-repeat': 'M3 8.500V7a2 2 0 0 1 2-2h9.500M12.500 3l2 2-2 2M15 9.500V11a2 2 0 0 1-2 2H3.500M5.500 11l-2 2 2 2',
    'sb-cpu': 'M5 5h8v8H5zM7.500 2v3M10.500 2v3M7.500 13v3M10.500 13v3M2 7.500h3M2 10.500h3M13 7.500h3M13 10.500h3', 'sb-memory': 'M2 5h14v7.500H2zM5.500 7.500v2.500M9 7.500v2.500M12.500 7.500v2.500M5 12.500V15M9 12.500V15M13 12.500V15', 'drive-harddisk': 'M3 3h12v12H3zM3 10.500h12M12.300 12.800v.1', 'sb-thermometer': 'M7.200 10.500V4a1.800 1.800 0 0 1 3.600 0v6.500a3.200 3.200 0 1 1-3.600 0zM9 8v5',
    'view-app-grid': 'M3 3h4v4H3zM11 3h4v4h-4zM3 11h4v4H3zM11 11h4v4h-4z', 'sb-sliders': 'M2.500 5h13M2.500 9h13M2.500 13h13M6 3.500v3M12 7.500v3M7.500 11.500v3', 'preferences-system': 'M9 6.300a2.700 2.700 0 1 0 0 5.400a2.700 2.700 0 0 0 0-5.400zM9 1.800v2M9 14.200v2M1.800 9h2M14.200 9h2M3.900 3.900l1.400 1.400M12.700 12.700l1.400 1.400M3.900 14.100l1.400-1.400M12.700 5.300l1.400-1.400', 'system-search': 'M7.800 2.500a5.300 5.300 0 1 0 0 10.600a5.300 5.300 0 0 0 0-10.600zM11.600 11.600l4 4', 'sb-spark': 'M9 1.800c.6 4.200 3 6.600 7.200 7.200c-4.200.6-6.600 3-7.200 7.200c-.6-4.200-3-6.600-7.200-7.200c4.200-.6 6.600-3 7.200-7.200z',
    'sb-tray': 'M2.500 10l2.500-6.500h8l2.500 6.500v5h-13zM2.500 10h4l1 2h3l1-2h4', 'globe': 'M9 2a7 7 0 1 0 0 14A7 7 0 0 0 9 2zM2 9h14M9 2c-4.500 4-4.500 10 0 14M9 2c4.500 4 4.500 10 0 14', 'flag-outline-thin': 'M4 16V2.800h10L12 6l2 3.200H4', 'sb-cup': 'M3 6h10v5a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4zM13 7.300h1.200a1.900 1.900 0 0 1 0 3.800H13M6.300 1.800v1.700M9.700 1.800v1.700', 'sb-coin': 'M9 2a7 7 0 1 0 0 14A7 7 0 0 0 9 2zM11.300 6.800C9.500 5.200 6.700 6 6.900 7.500c.3 2 4.300 1 4.300 3.200c0 1.700-3 2-4.600.4M9 4.500v1.300M9 12.200v1.300',
    'go-up': 'M4 11l5-5 5 5', 'go-down': 'M4 7l5 5 5-5', 'go-next': 'M7 4l5 5-5 5', 'go-previous': 'M11 4L6 9l5 5', 'window-close': 'M4.500 4.500l9 9M13.500 4.500l-9 9', 'list-add': 'M9 3v12M3 9h12', 'object-select': 'M3.500 9.500l3.500 3.500 7.500-8', 'view-refresh': 'M15 9a6 6 0 1 1-1.800-4.300M13.500 1.800v3.200h-3.200', 'folder': 'M2 4h5l1.500 2H16v9H2z', 'text-x-generic': DOC, 'mail-unread': 'M2 4h14v10.500H2zM2 4.500l7 5.500 7-5.500', 'user-home': 'M2.500 9L9 3l6.500 6M4.300 7.800V15h9.400V7.800M7.500 15v-4h3v4', 'system-lock-screen': 'M4 8h10v7.500H4zM6 8V5.500a3 3 0 0 1 6 0V8', 'utilities-terminal': 'M2 3h14v12H2zM5 6.800l2.300 2.200L5 11.200M9.500 11.500h3.500', 'ac-adapter': 'M6.500 2v4M11.500 2v4M4.500 6h9v3a4.500 4.500 0 0 1-9 0zM9 13.500V16', 'camera-web': 'M2 5h9.500v8H2zM11.500 8L16 5.500v7L11.500 10', 'network-workgroup': 'M2 3.500h8v6H2zM8 9.500v2h8v-6h-6M4 12.500h4M10 14.500h5', 'emote-love': 'M9 15S2.500 11 2.500 6.700A3.400 3.400 0 0 1 9 5.400a3.400 3.400 0 0 1 6.500 1.300C15.500 11 9 15 9 15z', 'starred': 'M9 2l2.200 4.700 5 .6-3.700 3.500 1 5L9 13.300l-4.500 2.500 1-5L1.800 7.300l5-.6z',
}
I['weather-windy'] = 'M2 7h8.500a2.200 2.200 0 1 0-2-3M2 10h11.500a2.200 2.200 0 1 1-2 3M2 13h5'

def lines(d):
    out, cur = [], []
    for seg in Path(d):
        if isinstance(seg, Move):
            if len(cur) > 1: out.append(cur)
            cur = [(seg.end.x, seg.end.y)]
        elif isinstance(seg, Close): cur.append((seg.end.x, seg.end.y))
        else:
            n = 1 if type(seg).__name__ == 'Line' else 14
            cur += [(p.x, p.y) for p in (seg.point(k / n) for k in range(1, n + 1))]
    if len(cur) > 1: out.append(cur)
    return out
def pen(d, width, cap): return unary_union([LineString(l).buffer(width / 2, cap_style=cap, join_style=1 if cap == 1 else 2, quad_segs=5) if LineString(l).length > .2 else Point(l[0]).buffer(max(width, 1.1) * .62, quad_segs=6) for l in lines(d)])
def pixels(d, n=13):
    # Walk each line square by square. 13 squares match the bar's 13 pixel icons.
    s, lit = 18 / n, set(); cell = lambda p: (min(n - 1, max(0, round(p[0] / s - .5))), min(n - 1, max(0, round(p[1] / s - .5))))
    for l in lines(d):
        path = [cell(l[0])]
        for (x0, y0), (x1, y1) in zip(l, l[1:]):
            m = max(1, math.ceil(max(abs(x1 - x0), abs(y1 - y0)) / s * 8))
            for k in range(1, m + 1):
                c = cell((x0 + (x1 - x0) * k / m, y0 + (y1 - y0) * k / m))
                if c != path[-1]: path.append(c)
        # Drop the inner corner of a stair step, so slopes stay one square thick.
        k = 1
        while k < len(path) - 1:
            (ax, ay), (bx, by) = path[k - 1], path[k + 1]
            straight = len(l) == 2 or any(abs(p[0] - q[0]) > .01 and abs(p[1] - q[1]) > .01 for p, q in zip(l, l[1:]))
            if abs(ax - bx) == 1 and abs(ay - by) == 1 and straight and path[k] not in corners(l, cell): path.pop(k)
            else: k += 1
        lit.update(path)
    return unary_union([box(x * s - .002, y * s - .002, (x + 1) * s + .002, (y + 1) * s + .002) for x, y in lit])
def corners(l, cell):
    out = set()
    for a, b, c in zip(l, l[1:], l[2:]):
        t = abs(math.atan2(c[1] - b[1], c[0] - b[0]) - math.atan2(b[1] - a[1], b[0] - a[0])) % math.pi
        if .8 < t < 2.4: out.add(cell(b))
    return out
def svg(g, prec=2):
    g = affinity.scale(g, 16 / 18, 16 / 18, origin=(0, 0)); f = lambda v: f'{v:.{prec}f}'.rstrip('0').rstrip('.')
    ring = lambda r: 'M' + 'L'.join(f'{f(x)} {f(y)}' for x, y in list(r.simplify(.012).coords)[:-1]) + 'z'
    d = ''.join(ring(p.exterior) + ''.join(ring(h) for h in p.interiors) for p in (g.geoms if hasattr(g, 'geoms') else [g]) if p.area > .02)
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><path fill="#222" fill-rule="evenodd" d="{d}"/></svg>\n'
PACKS = {'thin-lines': ('Thin lines', 'Light, fine outlines', lambda d: pen(d, .95, 1)), 'bold-lines': ('Bold lines', 'Thick, rounded outlines', lambda d: pen(d, 2.35, 1)), 'pixel': ('Pixel', 'Chunky squares from an old screen', pixels)}
sheet = []
for row, (pid, (name, about, draw)) in enumerate(PACKS.items()):
    out = os.path.join(ROOT, pid); os.makedirs(out, exist_ok=True)
    for f in os.listdir(out):
        if f.endswith('.svg'): os.remove(os.path.join(out, f))
    json.dump({'id': pid, 'name': name, 'kind': 'icons', 'version': '1.0.0', 'description': about, 'author': 'Capsule Bar'}, open(os.path.join(out, 'package.json'), 'w'), indent=2)
    for k, (n, d) in enumerate(I.items()):
        s = svg(draw(d)); open(os.path.join(out, f'{n}-symbolic.svg'), 'w').write(s)
        sheet.append(f'<g transform="translate({k % 24 * 40 + 10} {row * 170 + k // 24 * 40 + 10}) scale(1.6)">{s[s.index("<path"):s.index("</svg>")]}</g>')
open(os.path.join(ROOT, '..', 'icons', 'sb-coin-symbolic.svg'), 'w').write(svg(pen(I['sb-coin'], 1.5, 1)))
if len(sys.argv) > 1: open(sys.argv[1], 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" width="980" height="520"><rect width="980" height="520" fill="#ddd"/>{"".join(sheet)}</svg>')
print(len(I), 'icons in', len(PACKS), 'packs')
