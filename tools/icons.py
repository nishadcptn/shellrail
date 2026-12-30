#!/usr/bin/env python3
"""Turn the stroked drawings in tools/icons.txt into filled symbolic icons: GNOME recolors only fills."""
import math, re, sys, pathlib
W = 1.4
def flat(d):
    t = re.findall(r'[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)', d); i = 0; x = y = sx = sy = 0; out = []; cur = []; cmd = ''
    def n():
        nonlocal i; i += 1; return float(t[i - 1])
    while i < len(t):
        if t[i].isalpha(): cmd = t[i]; i += 1
        r = cmd.islower(); c = cmd.upper(); ox, oy = (x, y) if r else (0, 0)
        if c == 'M': x, y = ox + n(), oy + n(); sx, sy = x, y; cur = [(x, y)]; out.append(cur); cmd = 'l' if r else 'L'
        elif c == 'L': x, y = ox + n(), oy + n(); cur.append((x, y))
        elif c == 'H': x = ox + n(); cur.append((x, y))
        elif c == 'V': y = oy + n(); cur.append((x, y))
        elif c == 'Z': cur.append((sx, sy)); x, y = sx, sy; cur = [(x, y)]; out.append(cur)
        elif c == 'C':
            p = [(x, y)] + [(ox + n(), oy + n()) for _ in range(3)]
            for k in range(1, 13):
                u = k / 12; v = 1 - u; cur.append(tuple(v**3*p[0][j] + 3*v*v*u*p[1][j] + 3*v*u*u*p[2][j] + u**3*p[3][j] for j in (0, 1)))
            x, y = p[3]
        elif c == 'A':
            r0 = n(); n(); n(); large = n(); sweep = n(); ex, ey = ox + n(), oy + n(); dx, dy = (ex - x) / 2, (ey - y) / 2; h = math.hypot(dx, dy); r0 = max(r0, h); k = math.sqrt(max(0, r0*r0 - h*h)) / (h or 1); s = 1 if large == sweep else -1
            cx, cy = x + dx + s*k*dy, y + dy - s*k*dx; a = math.atan2(y - cy, x - cx); b = math.atan2(ey - cy, ex - cx)
            if sweep and b <= a: b += 2*math.pi
            if not sweep and b >= a: b -= 2*math.pi
            for q in range(1, 17): u = a + (b - a)*q/16; cur.append((cx + r0*math.cos(u), cy + r0*math.sin(u)))
            x, y = ex, ey
    return [p for p in out if len(p) > 1]
f = lambda v: f'{v:.2f}'.rstrip('0').rstrip('.')
def dot(x, y, r): return f'M{f(x-r)} {f(y)}a{f(r)} {f(r)} 0 1 1 {f(2*r)} 0a{f(r)} {f(r)} 0 1 1 {f(-2*r)} 0z'
def stroke(pts):
    o = ''
    for (a, b), (c, d) in zip(pts, pts[1:]):
        l = math.hypot(c - a, d - b)
        if l < 1e-6: continue
        nx, ny = -(d - b)/l*W/2, (c - a)/l*W/2; o += f'M{f(a-nx)} {f(b-ny)}L{f(c-nx)} {f(d-ny)}L{f(c+nx)} {f(d+ny)}L{f(a+nx)} {f(b+ny)}z'
    return o + ''.join(dot(x, y, W/2) for x, y in pts)
def circle(cx, cy, r): return [(cx + r*math.cos(k*math.pi/16), cy + r*math.sin(k*math.pi/16)) for k in range(33)]
def attr(s, k, z=0): m = re.search(rf"\b{k}='([^']*)'", s); return float(m[1]) if m else z
root = pathlib.Path(__file__).resolve().parent; dest = root.parent / 'extension/icons'
for line in (root / 'icons.txt').read_text().splitlines():
    if '|' not in line: continue
    name, body = line.split('|', 1); d = ''
    for tag, a in re.findall(r'<(\w+) ([^>]*)/>', body):
        fill = 'fill=' in a
        if tag == 'circle': c = [attr(a, k) for k in ('cx', 'cy', 'r')]; d += dot(*c) if fill else stroke(circle(*c)); continue
        if tag == 'rect':
            x, y, w, h, r = (attr(a, k) for k in ('x', 'y', 'width', 'height', 'rx')); p = f'M{x+r} {y}H{x+w-r}A{r} {r} 0 0 1 {x+w} {y+r}V{y+h-r}A{r} {r} 0 0 1 {x+w-r} {y+h}H{x+r}A{r} {r} 0 0 1 {x} {y+h-r}V{y+r}A{r} {r} 0 0 1 {x+r} {y}' if r else f'M{x} {y}H{x+w}V{y+h}H{x}Z'
        else: p = re.search(r"\bd='([^']*)'", a)[1]
        for pts in flat(p): d += 'M' + 'L'.join(f'{f(x)} {f(y)}' for x, y in pts) + 'z' if fill else stroke(pts)
    (dest / f'sb-{name}-symbolic.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><path d="{d}" fill="#222"/></svg>\n')
