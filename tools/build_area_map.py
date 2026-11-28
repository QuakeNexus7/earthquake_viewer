"""細分区域データを TopoJSON 方式(共有境界を一度だけ簡略化)で再生成する。
区域ごとにバラバラに simplify すると共有境界がずれて、拡大時に隙間・重なりが出る。
生シェープファイルを区域ごとに結合(簡略化なし)し、topojson で共有アーク化してから
アーク単位で簡略化すれば、全レベルで境界が完全に一致する。
出力: areas0/1/2.json (アプリ形式 {b, d, code, name, pref})
"""
import json, math, os, sys
import shapefile
from shapely.geometry import Polygon, MultiPolygon, mapping, shape
from shapely.ops import unary_union
from shapely.validation import make_valid
import topojson

sys.path.insert(0, '/home/hatch/workspace/area_map')
from make_app_areas import pref_of, project_geom, path_of

SRC = '/home/hatch/workspace/area_map/raw/AreaForecastLocalE.shp'
OUT_DIR = '/home/hatch/workspace/gigafile_bugcheck/extracted/earthquake/src/data/map'
APP_CODES = {it['code'] for it in json.load(open(os.path.join(OUT_DIR, 'areas1.json')))}

def shape_to_polys(shp):
    pts = shp.points
    parts = list(shp.parts) + [len(pts)]
    polys = []
    for i in range(len(parts) - 1):
        ring = [tuple(p) for p in pts[parts[i]:parts[i + 1]]]
        if len(ring) < 4:
            continue
        try:
            p = Polygon(ring)
            if not p.is_valid:
                p = make_valid(p)
            if p.area > 0:
                polys.append(p)
        except Exception:
            pass
    return polys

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
    return MultiPolygon(polys) if len(polys) != 1 else polys[0]

def main():
    r = shapefile.Reader(SRC, encoding='utf-8')
    merged = {}
    order = []
    for sr in r.iterShapeRecords():
        code = str(sr.record['code'])
        if code not in APP_CODES:
            continue  # コード無し等の stray feature はアプリに無いので除外
        if code not in merged:
            merged[code] = {'name': sr.record['name'], 'polys': []}
            order.append(code)
        merged[code]['polys'].extend(shape_to_polys(sr.shape))
    print('codes:', len(order))
    features = []
    for code in order:
        u = poly_only(unary_union(merged[code]['polys']))
        geom = mapping(u)
        def rnd(c):
            if isinstance(c[0], (int, float)):
                return [round(c[0], 6), round(c[1], 6)]
            return [rnd(x) for x in c]
        geom = {'type': geom['type'], 'coordinates': rnd(geom['coordinates'])}
        features.append({'type': 'Feature', 'properties': {'code': code, 'name': merged[code]['name']}, 'geometry': geom})
    fc = {'type': 'FeatureCollection', 'features': features}
    npts = json.dumps(fc).count('],')
    print('input points approx:', npts)
    tp = topojson.Topology(fc, object_name='areas', prequantize=1e6)
    print('topology built')
    levels = [
        ('areas0.json', 0.005, 2.2, 1),
        ('areas1.json', 0.0012, 0.4, 2),
        ('areas2.json', 0.00022, 0.05, 2),
    ]
    for fname, eps, min_diag, nd in levels:
        simp = tp.toposimplify(eps)
        gj = json.loads(simp.to_geojson())
        items = []
        for ft in gj['features']:
            p = ft['properties']
            g = project_geom(ft['geometry'])
            g = poly_only(g)
            polys = [g] if g.geom_type == 'Polygon' else list(g.geoms)
            kept = []
            for q in polys:
                minx, miny, maxx, maxy = q.bounds
                if math.hypot(maxx - minx, maxy - miny) >= min_diag:
                    kept.append(q)
            if not kept:
                kept = [max(polys, key=lambda q: q.area)]
            g2 = kept[0] if len(kept) == 1 else MultiPolygon(kept)
            d = path_of(g2, nd)
            if not d:
                continue
            minx, miny, maxx, maxy = g2.bounds
            items.append({'b': [round(minx, 2), round(miny, 2), round(maxx, 2), round(maxy, 2)],
                          'd': d, 'code': p['code'], 'name': p['name'], 'pref': pref_of(p['code'], p['name'])})
        path = os.path.join(OUT_DIR, fname)
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(items, f, ensure_ascii=False, separators=(',', ':'))
        pts = sum(it['d'].count('L') + 1 for it in items)
        print(fname, 'items:', len(items), 'points:', pts, 'size:', os.path.getsize(path))

if __name__ == '__main__':
    main()
