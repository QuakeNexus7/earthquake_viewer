
import os
import xml.etree.ElementTree as ET

# 入力・出力パスの設定
INPUT_DIR = r"D:\earthquake\data\geodata\municipalities\by_code\svg"
OUTPUT_FILE = r"D:\earthquake\public\merged.svg"

def merge_svg_files(input_dir, output_file):
    if not os.path.exists(input_dir):
        print(f"Error: フォルダが存在しません -> {input_dir}")
        return

    svg_files = [f for f in os.listdir(input_dir) if f.lower().endswith(".svg")]
    if not svg_files:
        print(f"Error: {input_dir} にSVGファイルが見つかりません。")
        return

    # XML要素のプレフィックス維持対策（ns0:の付与を防ぐ）
    ET.register_namespace("", "http://www.w3.org/2000/svg")

    # 1つ目のファイルからルート属性（viewBoxやwidth/heightなど）を取得
    first_tree = ET.parse(os.path.join(input_dir, svg_files[0]))
    root = first_tree.getroot()

    # 合成用のルート要素を作成
    merged_root = ET.Element(root.tag, root.attrib)

    print(f"合計 {len(svg_files)} 個のSVGファイルを合成中...")

    for index, filename in enumerate(sorted(svg_files), 1):
        file_path = os.path.join(input_dir, filename)
        tree = ET.parse(file_path)
        svg_elem = tree.getroot()

        # ファイル名（市区町村コード等）をIDにしたグループタグを作成
        layer_id = os.path.splitext(filename)[0]
        group = ET.Element("g", {"id": f"geo-{layer_id}"})

        # 子要素（pathなど）をグループに追加
        for child in list(svg_elem):
            group.append(child)

        merged_root.append(group)

        if index % 100 == 0 or index == len(svg_files):
            print(f"進捗: {index}/{len(svg_files)} 件処理完了")

    # 出力先フォルダを作成（存在しない場合）
    os.makedirs(os.path.dirname(output_file), exist_ok=True)

    # 1つのファイルに書き出し
    new_tree = ET.ElementTree(merged_root)
    new_tree.write(output_file, encoding="utf-8", xml_declaration=True)
    print(f"\n完了: {output_file} にすべてのSVGを合成しました。")

if __name__ == "__main__":
    merge_svg_files(INPUT_DIR, OUTPUT_FILE)