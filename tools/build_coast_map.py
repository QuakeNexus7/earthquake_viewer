"""都道府県ごとの海岸線を生成する(v4: ラスタ判定)。
全国結合の外周には区域同士の僅かな隙間(陸に挟まれた線)も含まれる。陸地をラスタ化し、
外周の小片ごとに中点周辺の陸被覆率を見て、両側が陸の線を捨て、海岸だけを残す。
残った小片はラスタ上の区域ラベルから都道府県に割り当てる。投影はアプリと同じ。
使い方: build_coast.py [union.geojson] [areas1.json] [out.json]
"""
import json, math, sys
import numpy as np
import shapely
from shapely.geometry import shape
from shapely.ops import unary_union
from shapely import make_valid
from PIL import Image, ImageDraw

R = 6378137.0
MIN_X = 13684795.142752305
MAX_Y = 5709678.845933114
SCALE = 0.0002834890929689943
OFFSET_X = 10.000000000000057
OFFSET_Y = 19.982095945899232

def to_svg(lat, lon):
    mx = R * math.radians(lon)
    my = R * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))
    return ((mx - MIN_X) * SCALE + OFFSET_X, (MAX_Y - my) * SCALE + OFFSET_Y)

GEOJSON = sys.argv[1] if len(sys.argv) > 1 else '/home/hatch/workspace/area_map/AreaForecastLocalE_union.geojson'
AREAS1 = sys.argv[2] if len(sys.argv) > 2 else '/home/hatch/workspace/gigafile_bugcheck/extracted/earthquake/src/data/map/areas1.json'
OUT = sys.argv[3] if len(sys.argv) > 3 else '/home/hatch/workspace/gigafile_bugcheck/extracted/earthquake/src/data/map/coast.json'

gj = json.load(open(GEOJSON))
app_areas = json.load(open(AREAS1))
code2pref = {it['code']: it['pref'] for it in app_areas}

def poly_only(g):
    polys = []
    def collect(x):
        if x.geom_type == 'Polygon':
            polys.append(x)
        elif x.geom_type == 'MultiPolygon':
            polys.extend(x.geoms)
        elif x.geom_type == 'GeometryCollection':
            for y in x.geoms:
                collect(y)
    collect(g)
    from shapely.geometry import MultiPolygon
    return MultiPolygon(polys) if len(polys) != 1 else polys[0]

geoms = {}
for f in gj['features']:
    g = shape(f['geometry'])
    try:
        g = make_valid(g)
    except Exception:
        g = g.buffer(0)
    geoms[f['properties']['code']] = poly_only(g)

# ---- ラスタ(陸マスク+区域ラベル) ----
LON0, LON1, LAT0, LAT1 = 128.5, 147.0, 30.0, 46.2
RES = 0.0022  # 度/px
W = int((LON1 - LON0) / RES) + 1
H = int((LAT1 - LAT0) / RES) + 1
print(f'grid {W}x{H}')
land_img = Image.new('L', (W, H), 0)
label_img = Image.new('I', (W, H), 0)
ld = ImageDraw.Draw(land_img)
bd = ImageDraw.Draw(label_img)

def px(lon, lat):
    return ((lon - LON0) / RES, (LAT1 - lat) / RES)

def draw_geom(draw, g, value):
    if g.geom_type == 'Polygon':
        polys = [g]
    elif g.geom_type == 'MultiPolygon':
        polys = list(g.geoms)
    else:
        return
    for p in polys:
        draw.polygon([px(x, y) for x, y in p.exterior.coords], fill=value)
        for hole in p.interiors:
            draw.polygon([px(x, y) for x, y in hole.coords], fill=0)

codes = list(geoms.keys())
for i, c in enumerate(codes):
    draw_geom(ld, geoms[c], 1)
for i, c in enumerate(codes):
    draw_geom(bd, geoms[c], i + 1)

land = np.array(land_img) > 0
label = np.array(label_img)
print('land px:', int(land.sum()))

# 中点周辺の円盤オフセット(半径 約0.0016度 = 0.73px → 2pxで近似し重み付き平均)
disk = [(dx, dy) for dy in range(-2, 3) for dx in range(-2, 3) if dx * dx + dy * dy <= 5]

def sample(lon, lat):
    """中点周辺の陸被覆率と、最も近い陸の都道府県を返す。"""
    cx = int((lon - LON0) / RES)
    cy = int((LAT1 - lat) / RES)
    if not (2 <= cx < W - 2 and 2 <= cy < H - 2):
        return None, None
    vals = [land[cy + dy, cx + dx] for dx, dy in disk]
    cover = sum(vals) / len(vals)
    lab = label[cy, cx]
    if lab == 0:
        for dx, dy in disk:
            if label[cy + dy, cx + dx] > 0:
                lab = label[cy + dy, cx + dx]
                break
    return cover, (code2pref[codes[lab - 1]] if lab > 0 else None)

national = unary_union(list(geoms.values()))
nat_b = national.boundary

def iter_lines(g):
    if g.is_empty:
        return
    if g.geom_type == 'LineString':
        yield g
    elif g.geom_type in ('MultiLineString', 'GeometryCollection'):
        for part in g.geoms:
            yield from iter_lines(part)

runs = {}
for line in iter_lines(nat_b):
    seg = shapely.segmentize(line, 0.004)
    coords = list(seg.coords)
    n = len(coords) - 1
    if n < 1:
        continue
    covers = []
    prefs = []
    for i in range(n):
        c, p = sample((coords[i][0] + coords[i + 1][0]) / 2, (coords[i][1] + coords[i + 1][1]) / 2)
        covers.append(1.0 if c is None else c)
        prefs.append(p)
    # 被覆率を前後2片で平滑化してから判定する(細かい入江でのチラつきを防ぐ)
    sm = []
    for i in range(n):
        w = covers[max(0, i - 2):i + 3]
        sm.append(sum(w) / len(w))
    keep = [sm[i] < 0.85 and prefs[i] is not None for i in range(n)]
    # 短い欠落(<=5片)は両側が海岸なら埋める。区域間の隙間は長く続くので埋まらない。
    i = 0
    while i < n:
        if keep[i]:
            i += 1
            continue
        j = i
        while j < n and not keep[j]:
            j += 1
        if i > 0 and j < n and j - i <= 5:
            for k in range(i, j):
                keep[k] = True
                if prefs[k] is None:
                    prefs[k] = prefs[i - 1]
        i = j
    cur_pref = None
    cur = []
    def flush():
        global cur
        if cur_pref is not None and len(cur) >= 2:
            runs.setdefault(cur_pref, []).append(cur)
        cur = []
    for i in range(n):
        pref = prefs[i] if keep[i] else None
        if pref != cur_pref:
            flush()
            cur_pref = pref
            cur = [coords[i]] if pref is not None else []
        if pref is not None:
            cur.append(coords[i + 1])
    flush()


def dp_smooth(pts, tol=0.22, chaikin_iter=2):
    """Douglas-Peuckerで間引いてからChaikinで角を丸め、滑らかな線にする(SVG座標)。"""
    import numpy as np
    if len(pts) < 3:
        return pts
    P = np.array(pts, dtype=float)
    keep = np.zeros(len(P), dtype=bool)
    keep[0] = keep[-1] = True
    stack = [(0, len(P) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        pa, pb = P[a], P[b]
        ab = pb - pa
        L = np.hypot(*ab)
        seg = P[a + 1:b]
        if L == 0:
            d = np.hypot(*(seg - pa).T)
        else:
            d = np.abs(ab[0] * (pa[1] - seg[:, 1]) - (pa[0] - seg[:, 0]) * ab[1]) / L
        i = int(np.argmax(d))
        if d[i] > tol:
            m = a + 1 + i
            keep[m] = True
            stack.append((a, m)); stack.append((m, b))
    pts2 = [tuple(p) for p in P[keep]]
    for _ in range(chaikin_iter):
        if len(pts2) < 3:
            break
        nxt = [pts2[0]]
        for i in range(len(pts2) - 1):
            x0, y0 = pts2[i]
            x1, y1 = pts2[i + 1]
            nxt.append((0.75 * x0 + 0.25 * x1, 0.75 * y0 + 0.25 * y1))
            nxt.append((0.25 * x0 + 0.75 * x1, 0.25 * y0 + 0.75 * y1))
        nxt.append(pts2[-1])
        pts2 = nxt
    return pts2

out = {}
for pref, lines in runs.items():
    segs = []
    for coords in lines:
        if len(coords) < 2:
            continue
        pts = [to_svg(lat, lon) for lon, lat in coords]
        length = sum(math.hypot(pts[i+1][0]-pts[i][0], pts[i+1][1]-pts[i][1]) for i in range(len(pts)-1))
        if length < 1.2:
            continue
        pts = dp_smooth(pts)
        segs.append('M' + 'L'.join(f"{x:.1f} {y:.1f}" for x, y in pts))
    if segs:
        out[pref] = ''.join(segs)
        print(f'{pref}: {len(segs)} segments')

json.dump(out, open(OUT, 'w'), ensure_ascii=False)
import os
print('written', OUT, os.path.getsize(OUT), 'bytes,', len(out), 'prefs')
