# 市町村→地震情報/細分区域 の対応表 src/data/muniAreas.ts の生成スクリプト。
# 入力: 気象庁防災情報サイトの地域階層データ area.json
#       (https://www.jma.go.jp/bosai/common/const/area.json、class20=市町村等 → class15 → class10)
#       と、細分区域の正式名称一覧として src/data/map/areas0.json の name。
# 区域名は原則「都道府県名+一次細分区域名」等の合成ルールで作り、合成できない区域は
# 下の上書き表(class15コード単位・市町村単位)で個別に対応する。
# 使い方: python3 build_muni_areas.py [area.jsonのパス]  (省略時は上記URLから取得)
import json, os, re, sys, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')

# class15コード → 細分区域名(合成ルールで作れないもの)
CLASS15_OVERRIDES = {
    '011013': '北海道利尻礼文', '012021': '留萌地方中北部', '012022': '留萌地方中北部',
    '014022': '釧路地方中南部', '014023': '釧路地方中南部', '014024': '釧路地方中南部',
    '015012': '胆振地方中東部', '015013': '胆振地方中東部',
    '016021': '空知地方北部', '016022': '空知地方中部', '016023': '空知地方南部',
    '016032': '後志地方東部',
    '020011': '青森県津軽北部', '020012': '青森県津軽北部', '020013': '青森県津軽北部',
    '020014': '青森県津軽南部',
    '030011': '岩手県内陸北部', '030012': '岩手県内陸北部',
    '030013': '岩手県内陸南部', '030014': '岩手県内陸南部', '030015': '岩手県内陸南部', '030016': '岩手県内陸南部',
    '040011': '宮城県中部', '040012': '宮城県中部', '040013': '宮城県北部', '040014': '宮城県北部',
    '040015': '宮城県南部', '040016': '宮城県北部',
    '040021': '宮城県中部', '040022': '宮城県南部', '040023': '宮城県北部', '040024': '宮城県北部',
    '050011': '秋田県沿岸北部', '050012': '秋田県沿岸北部', '050013': '秋田県沿岸南部',
    '050021': '秋田県内陸北部', '050022': '秋田県内陸南部', '050023': '秋田県内陸南部',
    '130011': '東京都２３区', '130012': '東京都２３区',
    '130013': '東京都多摩東部', '130015': '東京都多摩東部',
    '130021': '伊豆大島', '130040': '小笠原',
    '210011': '岐阜県美濃中西部', '210012': '岐阜県美濃東部', '210013': '岐阜県美濃東部',
    '240013': '三重県中部',
    '270001': '大阪府北部', '270002': '大阪府北部', '270003': '大阪府北部',
    '270004': '大阪府南部', '270005': '大阪府南部',
    '280011': '兵庫県南東部', '280012': '兵庫県北部', '280013': '兵庫県南西部',
    '280014': '兵庫県南東部', '280015': '兵庫県南西部',
    '290011': '奈良県', '290012': '奈良県', '290013': '奈良県', '290021': '奈良県', '290022': '奈良県',
    '310021': '鳥取県中部', '310022': '鳥取県西部', '310023': '鳥取県西部',
    '340011': '広島県南西部', '340012': '広島県南東部', '340013': '広島県南西部',
    '370001': '香川県東部', '370002': '香川県東部', '370003': '香川県東部',
    '370004': '香川県西部', '370005': '香川県西部',
    '420012': '長崎県南西部', '420013': '長崎県南西部', '420014': '長崎県南西部',
    '420032': '長崎県対馬', '420033': '長崎県対馬',
    '460011': '鹿児島県薩摩', '460012': '鹿児島県薩摩', '460013': '鹿児島県薩摩',
    '460014': '鹿児島県甑島', '460015': '鹿児島県薩摩',
    '460021': '鹿児島県大隅', '460022': '鹿児島県大隅',
    '460031': '鹿児島県種子島', '460032': '鹿児島県屋久島',
    '460041': '鹿児島県奄美北部', '460042': '鹿児島県奄美南部', '460043': '鹿児島県十島村',
    '471011': '沖縄県本島中南部', '471012': '沖縄県本島中南部', '471013': '沖縄県本島中南部',
    '471021': '沖縄県本島北部', '471022': '沖縄県本島北部', '471023': '沖縄県本島北部', '471024': '沖縄県本島北部',
    '471030': '沖縄県久米島', '472000': '沖縄県大東島',
    '473001': '沖縄県宮古島', '473002': '沖縄県宮古島',
    '474011': '沖縄県石垣島', '474012': '沖縄県西表島', '474020': '沖縄県与那国島',
}

# 市町村名 → 細分区域名(class15単位では分けられないもの)
MUNI_OVERRIDES = {
    '秋田市': '秋田県沿岸南部',
    '標茶町': '釧路地方北部',
    '関市': '岐阜県美濃中西部', '美濃市': '岐阜県美濃中西部', '郡上市': '岐阜県美濃中西部',
    '綾川町': '香川県東部',
    '三島村': '鹿児島県薩摩',
    '奥尻町': '北海道奥尻島',
    '神津島村': '神津島',
}


def main():
    if len(sys.argv) > 1:
        area = json.load(open(sys.argv[1], encoding='utf-8'))
    else:
        with urllib.request.urlopen('https://www.jma.go.jp/bosai/common/const/area.json') as r:
            area = json.loads(r.read().decode('utf-8'))
    areas0 = json.load(open(os.path.join(ROOT, 'src', 'data', 'map', 'areas0.json'), encoding='utf-8'))
    gis_names = {it['name'] for it in areas0}
    c10, c15, c20, offices = area['class10s'], area['class15s'], area['class20s'], area['offices']

    def office_name(c10code):
        p = c10[c10code]['parent']
        return offices[p]['name'] if p in offices else ''

    def rule_region(code15):
        v = c15[code15]
        p10 = c10[v['parent']]
        off = office_name(v['parent'])
        n10, n15 = p10['name'], v['name']
        short10 = n10[:-2] if n10.endswith('地方') else n10
        suffix = n15[len(short10):] if n15.startswith(short10) else ''
        cands = [off + n10, off + short10]
        if suffix:
            cands.append(n10 + suffix)
        cands += [off + n15, n15, n10]
        return next((c for c in cands if c in gis_names), None)

    # --- 2026-11-28 fix: key by JMA class20 code first, then emit name keys safely ---
    # Bare municipality names collide across prefectures (e.g. Shimizu-cho in Hokkaido
    # vs Shizuoka). The old code keyed the dict by name only, so colliding entries
    # silently overwrote each other. Now: record per-code, emit a bare name only when
    # it is unambiguous, otherwise emit prefecture-qualified keys, and also emit a
    # code-keyed table (MUNI_AREAS_BY_CODE) as the canonical lookup.
    PREFS = ['北海道','青森県','岩手県','宮城県','秋田県','山形県','福島県','茨城県','栃木県','群馬県','埼玉県','千葉県','東京都','神奈川県','新潟県','富山県','石川県','福井県','山梨県','長野県','岐阜県','静岡県','愛知県','三重県','滋賀県','京都府','大阪府','兵庫県','奈良県','和歌山県','鳥取県','島根県','岡山県','広島県','山口県','徳島県','香川県','愛媛県','高知県','福岡県','佐賀県','長崎県','熊本県','大分県','宮崎県','鹿児島県','沖縄県']
    by_code = {}
    for code15, v in c15.items():
        region = CLASS15_OVERRIDES.get(code15) or rule_region(code15)
        assert region and region in gis_names, (code15, v['name'], region)
        for k in v['children']:
            by_code[k] = (c20[k]['name'], region)
    name_regions = {}
    for code, (nm, rg) in by_code.items():
        name_regions.setdefault(nm, set()).add(rg)
    result = {}
    for code, (nm, rg) in by_code.items():
        if len(name_regions[nm]) == 1:
            result[nm] = rg
        else:
            pref = PREFS[int(code[:2]) - 1]
            result[pref + nm] = rg
    for name, region in MUNI_OVERRIDES.items():
        assert region in gis_names, (name, region)
        # overrides are name-based in the source data; apply only when unambiguous
        if len(name_regions.get(name, {region})) == 1:
            result[name] = region
    result_by_code = {code: rg for code, (nm, rg) in by_code.items()}

    # 「札幌市中央区」のような市の内部区分の観測点に備え、基底の市名でも引けるようにする。
    # 同じ市の区分が複数区域に分かれる場合は基底名を出さない(誤判定防止)。
    subdiv = {}
    for name, region in list(result.items()):
        m = re.match(r'^(.+?市)(.+)$', name)
        if m and len(m.group(2)) >= 1:
            subdiv.setdefault(m.group(1), set()).add(region)
    for base, regions in subdiv.items():
        if len(regions) == 1 and base not in result:
            result[base] = next(iter(regions))
    # 「西海市（江島・平島を除く）」のような注記つき名称は注記なしでも引けるようにする
    for name, region in list(result.items()):
        plain = re.sub(r'（.*?）', '', name)
        if plain != name and plain not in result:
            result[plain] = region
    # 政令市の区は、観測点名で「熊本南区」のように市を省いて書かれることがある
    for name, region in list(result.items()):
        m = re.match(r'^(.+)市(.+区)$', name)
        if m:
            alias = m.group(1) + m.group(2)
            if alias not in result:
                result[alias] = region
    # 市名の「市」を省いた形(熊本市→熊本)でも引けるようにする。他の市町村と
    # 区域が食い違う場合は出さない(最長一致で本来の市町村名が優先される)。
    for name, region in list(result.items()):
        if name.endswith('市') and len(name) >= 3:
            alias = name[:-1]
            if alias not in result:
                result[alias] = region
    # 地名だけでは引けない観測点の別名
    result.setdefault('鹿児島空港', result.get('霧島市', '鹿児島県薩摩'))
    result.setdefault('福岡空港', result.get('福岡市', '福岡県福岡'))

    out = os.path.join(ROOT, 'src', 'data', 'muniAreas.ts')
    with open(out, 'w', encoding='utf-8') as f:
        f.write('// 市町村名→地震情報/細分区域名の対応表。tools/build_muni_areas.py が気象庁の\n')
        f.write('// 地域階層データ(area.json)から生成する。手で編集しないこと。\n')
        f.write('// 同名市町村が複数県にある場合は裸の名前では出さず、都道府県名を前置したキーで出す。\n')
        f.write('// 正準の対応はコード基準の MUNI_AREAS_BY_CODE (気象庁 class20 コード)。\n')
        f.write('export const MUNI_AREAS: Record<string, string> = ')
        json.dump(result, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')
        f.write('export const MUNI_AREAS_BY_CODE: Record<string, string> = ')
        json.dump(result_by_code, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')
    used = set(result.values())
    print('municipalities:', len(result), 'regions covered:', len(used), '/', len(gis_names))
    print('uncovered GIS regions:', sorted(gis_names - used))
    print('written:', out, os.path.getsize(out), 'bytes')


if __name__ == '__main__':
    main()
