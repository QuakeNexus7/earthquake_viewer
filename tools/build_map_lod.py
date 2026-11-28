"""merged.svg(巨大) → ズーム段階別の軽量地図データ(JSON)に変換する。
使い方: gcc -O2 -o dp dp.c -lm && python3 build_map_lod.py merged.svg ../src/data/map
各JSONは [{b:[minx,miny,maxx,maxy], d:"M..Z"}, ...] で、Canvasの Path2D(d) にそのまま渡せる。"""
import json, os, re, subprocess, sys
import numpy as np

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
# (名前, 許容誤差[SVG単位], 小数桁)。ホーム表示の1単位≒1.5pxなので 0.3px相当 = 0.2単位
LEVELS = [('lod0', 0.60, 1), ('lod1', 0.15, 2), ('lod2', 0.04, 2), ('lod3', 0.010, 3)]

text = open(src, encoding='utf-8', errors='replace').read()
feats = []  # 各地物 = リング(np.array Nx2)のリスト
for m in re.finditer(r'<path d="([^"]*)"', text):
    rings = []
    for part in m.group(1).split('Z'):
        part = part.replace('M', ' ').replace('L', ' ').split()
        if len(part) < 6: continue
        a = np.array(part, dtype=np.float64).reshape(-1, 2)
        # 連続する同一点(0.001未満)を除く
        a = np.round(a, 3)
        keep = np.ones(len(a), bool); keep[1:] = np.any(a[1:] != a[:-1], axis=1)
        a = a[keep]
        if len(a) >= 3: rings.append(a)
    if rings: feats.append(rings)
del text
print('features', len(feats), 'rings', sum(len(r) for r in feats), 'points', sum(len(a) for r in feats for a in r))

def simplify(rings, tol):
    """全リングをまとめて C の DP に渡す"""
    inp = []
    for a in rings:
        b = np.vstack([a, a[:1]])  # 閉じる
        inp.append(f"{len(b)} {tol}\n" + "\n".join(f"{x:.4f} {y:.4f}" for x, y in b) + "\n")
    res = subprocess.run(['./dp'], input="".join(inp), capture_output=True, text=True).stdout.split('\n')
    outr, k = [], 0
    for a in rings:
        idx = np.array(res[k + 1].split(), dtype=int); k += 2
        b = np.vstack([a, a[:1]])[idx][:-1]
        outr.append(b)
    return outr

for name, tol, dec in LEVELS:
    items = []
    for rings in feats:
        flat = [a for a in rings if max(np.ptp(a[:, 0]), np.ptp(a[:, 1])) >= tol]  # 小さすぎる島は省く
        if not flat: continue
        sr = [a for a in simplify(flat, tol) if len(a) >= 3]
        if not sr: continue
        allp = np.vstack(sr)
        d = "".join("M" + "L".join(f"{x:.{dec}f} {y:.{dec}f}" for x, y in a) + "Z" for a in sr)
        items.append({'b': [round(float(allp[:, 0].min()), 2), round(float(allp[:, 1].min()), 2),
                            round(float(allp[:, 0].max()), 2), round(float(allp[:, 1].max()), 2)], 'd': d})
    p = os.path.join(out, name + '.json')
    json.dump(items, open(p, 'w'), separators=(',', ':'))
    print(name, 'tol', tol, 'features', len(items), 'size MB', round(os.path.getsize(p) / 1e6, 2), flush=True)
