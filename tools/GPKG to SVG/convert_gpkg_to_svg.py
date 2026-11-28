
from pathlib import Path
import geopandas as gpd

# 入出力フォルダ
SOURCE = Path(
    r"D:\earthquake\data\geodata\municipalities\by_code"
)
OUTPUT = SOURCE / "svg"
OUTPUT.mkdir(parents=True, exist_ok=True)

WIDTH = 1000
HEIGHT = 1000
CRS = "EPSG:3857"

files = sorted(SOURCE.glob("*.gpkg"))

if not files:
    raise SystemExit("GPKGファイルが見つかりません。")

print(f"GPKGファイル数: {len(files)}")

# --------------------------------
# 1. 全国の共通範囲を計算
# --------------------------------
minx = miny = float("inf")
maxx = maxy = float("-inf")

valid_files = []

for i, file in enumerate(files, 1):
    try:
        gdf = gpd.read_file(file)

        if gdf.empty:
            continue

        gdf = gdf.to_crs(CRS)
        bounds = gdf.total_bounds

        minx = min(minx, bounds[0])
        miny = min(miny, bounds[1])
        maxx = max(maxx, bounds[2])
        maxy = max(maxy, bounds[3])

        valid_files.append(file)

        if i % 100 == 0:
            print(f"範囲確認: {i}/{len(files)}")

    except Exception as e:
        print(f"範囲確認エラー: {file.name}: {e}")

if not valid_files:
    raise SystemExit("変換可能なGPKGがありません。")

# 全国共通の縮尺・位置を決定
padding = 10
scale = min(
    (WIDTH - padding * 2) / (maxx - minx),
    (HEIGHT - padding * 2) / (maxy - miny)
)

offset_x = (WIDTH - (maxx - minx) * scale) / 2
offset_y = (HEIGHT - (maxy - miny) * scale) / 2

def convert_point(x, y):
    sx = (x - minx) * scale + offset_x
    sy = (maxy - y) * scale + offset_y
    return sx, sy

# --------------------------------
# 2. PolygonをSVGパスに変換
# --------------------------------
def polygon_to_path(poly):
    parts = []

    rings = [poly.exterior, *poly.interiors]

    for ring in rings:
        coords = list(ring.coords)

        if not coords:
            continue

        x, y = convert_point(coords[0][0], coords[0][1])
        parts.append(f"M {x:.3f} {y:.3f}")

        for px, py in coords[1:]:
            x, y = convert_point(px, py)
            parts.append(f"L {x:.3f} {y:.3f}")

        parts.append("Z")

    return " ".join(parts)


def geometry_to_path(geom):
    if geom is None or geom.is_empty:
        return ""

    if geom.geom_type == "Polygon":
        return polygon_to_path(geom)

    if geom.geom_type == "MultiPolygon":
        return " ".join(
            polygon_to_path(poly)
            for poly in geom.geoms
        )

    if geom.geom_type == "GeometryCollection":
        return " ".join(
            geometry_to_path(g)
            for g in geom.geoms
        )

    return ""

# --------------------------------
# 3. 各市区町村をSVGに変換
# --------------------------------
success = 0
failed = 0

for i, file in enumerate(valid_files, 1):
    try:
        gdf = gpd.read_file(file).to_crs(CRS)

        paths = []

        for geom in gdf.geometry:
            d = geometry_to_path(geom)
            if d:
                paths.append(d)

        svg = f'''<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg"
     width="{WIDTH}"
     height="{HEIGHT}"
     viewBox="0 0 {WIDTH} {HEIGHT}">
  <path d="{' '.join(paths)}"
        fill="#808080"
        stroke="#ffffff"
        stroke-width="0.5"
        fill-rule="evenodd"/>
</svg>
'''

        output_file = OUTPUT / f"{file.stem}.svg"
        output_file.write_text(svg, encoding="utf-8")

        success += 1

    except Exception as e:
        print(f"変換エラー: {file.name}: {e}")
        failed += 1

    if i % 25 == 0 or i == len(valid_files):
        print(f"変換中: {i}/{len(valid_files)}")

print("\n===== 完了 =====")
print(f"成功: {success}")
print(f"失敗: {failed}")
print(f"保存先: {OUTPUT}")
