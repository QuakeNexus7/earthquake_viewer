
from pathlib import Path
from io import BytesIO
import math

import resvg_py
from PIL import Image

# ==================================
# 設定
# ==================================

INPUT = Path(r"F:\earthquake\public\merged.svg")
OUTPUT = Path(r"F:\earthquake\public\tiles")

TILE_SIZE = 256

# ==================================
# SVG確認
# ==================================

if not INPUT.exists():
    raise FileNotFoundError(f"SVGがありません: {INPUT}")

OUTPUT.mkdir(parents=True, exist_ok=True)

print("SVG読み込み・PNG描画開始...")

# SVGを直接PNGに変換
png_data = resvg_py.svg_to_bytes(
    svg_path=str(INPUT),
    width=1000,
    height=1000
)

image = Image.open(BytesIO(png_data)).convert("RGBA")

width, height = image.size

cols = math.ceil(width / TILE_SIZE)
rows = math.ceil(height / TILE_SIZE)

print(f"画像サイズ: {width} x {height}")
print(f"分割数: {cols} x {rows}")
print(f"合計: {cols * rows}枚")

# ==================================
# タイル生成
# ==================================

for y in range(rows):
    for x in range(cols):

        left = x * TILE_SIZE
        top = y * TILE_SIZE

        right = min(left + TILE_SIZE, width)
        bottom = min(top + TILE_SIZE, height)

        tile = Image.new(
            "RGBA",
            (TILE_SIZE, TILE_SIZE),
            (0, 0, 0, 0)
        )

        cropped = image.crop(
            (left, top, right, bottom)
        )

        tile.alpha_composite(cropped)

        output_file = OUTPUT / f"tile_{x}_{y}.png"

        tile.save(output_file, optimize=True)

        print(f"[完成] tile_{x}_{y}.png")

print("==========================")
print("すべてのタイル化が完了しました")
print(f"保存先: {OUTPUT}")
print(f"生成枚数: {cols * rows}")
print("==========================")
