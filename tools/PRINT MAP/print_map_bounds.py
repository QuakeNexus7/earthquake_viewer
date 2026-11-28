# merged.svg の元になった座標範囲(EPSG:3857)を表示する。convert_gpkg_to_svg.py と同じ計算。
from pathlib import Path
import geopandas as gpd

SOURCE = Path(r"D:\earthquake\data\geodata\municipalities\by_code")
WIDTH = HEIGHT = 1000
PADDING = 10
minx = miny = float("inf"); maxx = maxy = float("-inf")
for f in sorted(SOURCE.glob("*.gpkg")):
    gdf = gpd.read_file(f)
    if gdf.empty: continue
    b = gdf.to_crs("EPSG:3857").total_bounds
    minx, miny, maxx, maxy = min(minx, b[0]), min(miny, b[1]), max(maxx, b[2]), max(maxy, b[3])
scale = min((WIDTH - PADDING*2)/(maxx-minx), (HEIGHT - PADDING*2)/(maxy-miny))
print("minx", minx); print("miny", miny); print("maxx", maxx); print("maxy", maxy)
print("scale", scale)
print("offset_x", (WIDTH-(maxx-minx)*scale)/2); print("offset_y", (HEIGHT-(maxy-miny)*scale)/2)
