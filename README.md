本リポジトリには、以下の第三者の素材・データが含まれ、また開発時に参照する外部資料があります。
各素材・サービスの利用条件に従ってください。
 
> 注意: `[要確認]` の項目は、公開前に一次資料（各提供元の利用規約）で確認して確定してください。
> 本プロジェクトは独立した個人開発であり、気象庁その他のデータ提供機関とは関係ありません。
> 防災情報は気象庁・自治体などの公式発表を必ず確認してください。
 
---
 
## 1. 同梱している素材
 
### 1-1. フォント
 
| 名称 | 所在 | ライセンス |
|---|---|---|
| Noto Sans JP | `assets/fonts/Noto_Sans_JP/` | SIL Open Font License 1.1（`OFL.txt` 同梱） |
| Zen Kaku Gothic Antique | `assets/fonts/Zen_Kaku_Gothic_Antique/` | SIL Open Font License 1.1（`OFL.txt` 同梱） |
 
### 1-2. 地図・行政区域・地理データ
 
- **国土数値情報（国土交通省）**
  - 規約の要点: 出典を明記すれば無償で利用できます。加工・編集した場合はその旨も併記してください。
  - 出典表記例: `国土数値情報（行政区域データ）国土交通省（○○年度版）を加工して作成`
  - 対象: `src/data/muniAreas.ts`、`src/data/map/`（lod0〜lod3、areas0〜areas2、coast）
  - 元データの年度・ファイル名・加工内容: `[要確認]`
- **国土地理院**（使用している場合）
  - 対象: `assets/images/tiles/`、`src/data/stations.json` など、由来が未確認のもの → `[要確認]`
  - 出典表示に加え、編集・加工した旨を記載してください。
### 1-3. 音声・効果音
 
- `src/voice/sounds.ts`、`src/voice/voice.ts` の音源・音声: 出典とライセンス `[要確認]`（自作の場合は「自作」と明記）
### 1-4. 画像・ロゴ
 
- `src/assets/hero.png`、`src/assets/react.svg`、`src/assets/vite.svg`、`public/favicon.svg`、`public/icons.svg`
  - React・Vite のロゴは各プロジェクトのロゴ規定に従ってください。
  - `hero.png`、`favicon.svg`、`icons.svg` の作者・ライセンス: `[要確認]`
---
 
## 2. 外部データ・外部サービス（アプリが接続するもの）
 
| 提供元 | 用途 | 状態 |
|---|---|---|
| 防災科研 強震モニタ（`www.kmoni.bosai.go.jp`） | 揺れ情報の画像・観測値 | 利用規約の確認 `[要確認]`。画像は端末にキャッシュしない実装（`electron/main.cjs`） |
| P2P地震情報（`api.p2pquake.net`） | 地震情報・EEW | 利用規約・利用条件の確認 `[要確認]` |
| Wolfx（`ws-api.wolfx.jp`） | 地震情報 | 利用規約の確認 `[要確認]`。非公式サービスのため仕様変更・停止の可能性あり |
| 津波・震度の基準データ（`src/data/tohoku311*.ts` など） | テスト・再現用の過去データ | 出典 `[要確認]` |
 
外部サービスは提供元の仕様変更・停止により動作しなくなる場合があります。再配布は行わない前提です。
 
---
 
## 3. 参考資料（開発時に参照するもの）
 
以下は開発時の参照先です。コードに組み込んでいるものと、参照のみのものが混在しています。
**「使用中」欄は `package.json` と `src/` で確認できたものだけ**に付けています。それ以外は参照のみです。
 
### 3-1. 地図・地理空間データ
 
| リソース | 用途 | 状態 |
|---|---|---|
| [地理院タイル](https://maps.gsi.go.jp/development/ichiran.html) | 標準地図・標高タイルなど | 参照のみ `[要確認]`（利用時は国土地理院の出典表示が必要） |
| [気象庁 予報区等GISデータ](https://www.data.jma.go.jp/developer/gis.html) | 震度・津波予報区の区域データ | 参照のみ |
| [国土数値情報](https://nlftp.mlit.go.jp/ksj/) | 行政区域・道路・鉄道など | 使用中（1-2 参照） |
| [Natural Earth](https://www.naturalearthdata.com/) | 世界地図の境界線 | 参照のみ |
| [GEBCO](https://www.gebco.net/) | 海底地形 | 参照のみ |
| [OpenStreetMap](https://www.openstreetmap.org/) | 道路・建物・地名 | 参照のみ（利用時は ODbL の表示義務を確認） |
| [地理空間情報ライブラリー](https://geolib.gsi.go.jp/) | 地理空間情報の検索 | 参照のみ |
 
### 3-2. 地震情報・防災関連
 
| リソース | 用途 | 状態 |
|---|---|---|
| [気象庁 防災情報XML](https://xml.kishou.go.jp/) | 防災情報の電文 | 参照のみ |
| [気象庁 地震月報（カタログ編）](https://www.data.jma.go.jp/eqev/data/bulletin/catalog/appendix/trtime/trt_j.html) | 地震カタログ・走時表資料 | 参照のみ |
| [防災科研 K-NET・KiK-net](https://www.kyoshin.bosai.go.jp/ja/https_download/) | 強震観測データ | 参照のみ |
| [J-SHIS](https://www.j-shis.bosai.go.jp/) とそのAPI群 | 地震ハザード・地盤・地下構造 | 参照のみ |
| [Wolfx Open API](https://wolfx.jp/docs/open-api) | 地震情報・EEW | 使用中（2 参照）`[要確認]` |
| [YDITS 緊急地震速報API](https://www.ydits.net/api/vxse43/) | 緊急地震速報関連 | 参照のみ `[要確認]` |
| [P2P地震情報 JSON API v2](https://www.p2pquake.net/develop/json_api_v2/) | 地震・津波情報 | 使用中（2 参照）`[要確認]` |
| [USGS Earthquake API](https://earthquake.usgs.gov/fdsnws/event/1/) / [ComCat](https://earthquake.usgs.gov/data/comcat/) / [ShakeMap](https://earthquake.usgs.gov/data/shakemap/) | 世界の地震情報・地震動分布 | 参照のみ（利用時は USGS のデータ利用方針を確認） |
| [気象庁 地震情報](https://www.jma.go.jp/bosai/map.html#contents=earthquake_map) / [長周期地震動に関する観測情報](https://www.jma.go.jp/bosai/map.html#contents=ltpgm) | 地震・長周期地震動の情報 | 参照のみ |
| [防災科研 強震モニタ](https://www.kyoshin.bosai.go.jp/kyoshin/) | 強震観測データ | 使用中（2 参照）`[要確認]` |
 
### 3-3. 走時表・科学計算・座標変換
 
| リソース | 用途 | 状態 |
|---|---|---|
| [AK135](https://rses.anu.edu.au/seismology/ak135/intro.html) / [AK135-F](https://rses.anu.edu.au/seismology/ak135/ak135f.html) | 地球内部の速度構造・走時モデル | 参照のみ |
| [ObsPy](https://docs.obspy.org/) / [ObsPy TauP](https://taup.readthedocs.io/en/latest/) / [TauP Toolkit](https://www.seis.sc.edu/taup/) | 波形処理・走時計算 | 参照のみ（Python） |
| [GDAL](https://gdal.org/en/stable/) / [QGIS](https://qgis.org/ja/) / [GeoPandas](https://geopandas.org/en/stable/) / [Shapely](https://shapely.readthedocs.io/en/stable/) / [pyproj](https://pyproj4.github.io/pyproj/stable/) / [PROJ](https://proj.org/) | 地理データの変換・座標変換 | 参照のみ |
| [Proj4js](https://github.com/proj4js/proj4js) | JavaScriptでの座標変換 | 参照のみ |
| [NumPy](https://numpy.org/) / [SciPy](https://scipy.org/) | 数値計算 | 参照のみ |
 
### 3-4. デザイン・配色・UI
 
| リソース | 用途 | 状態 |
|---|---|---|
| [気象庁 配色ガイドライン](https://www.jma.go.jp/jma/kishou/info/colorguide/HPColorGuide_202007.pdf) | 防災情報の配色 | 参照のみ |
| [カラーユニバーサルデザイン機構](https://cudo.jp/?page_id=1565) | 色覚に配慮した配色 | 参照のみ |
| [Noto Sans JP](https://fonts.google.com/noto/specimen/Noto+Sans+JP) / [Zen Kaku Gothic Antique](https://fonts.google.com/specimen/Zen+Kaku+Gothic+Antique) | 日本語フォント | 使用中（1-1 参照） |
| [Google Fonts Icons](https://fonts.google.com/icons) | UIアイコン | 参照のみ `[要確認]` |
| [Loading.io](https://loading.io/) | ローディングアニメーション | 参照のみ `[要確認]`（利用時は素材ごとの条件を確認） |
| [WCAG 2.2](https://www.w3.org/TR/WCAG22/) | アクセシビリティ基準 | 参照のみ |
| [Material Design 3](https://m3.material.io/) | UI指針 | 参照のみ |
| [Apache ECharts](https://echarts.apache.org/) / [Motion](https://motion.dev/) | グラフ・アニメーション | 参照のみ |
 
### 3-5. フロントエンド・通信
 
| 技術 | 用途 | 状態 |
|---|---|---|
| [React](https://react.dev/) / [TypeScript](https://www.typescriptlang.org/) / [Vite](https://vite.dev/) | 画面構築・ビルド | 使用中（`package.json`） |
| [Electron](https://www.electronjs.org/) | デスクトップアプリ化 | 使用中（`package.json`） |
| [Zod](https://zod.dev/) | データ検証 | 参照のみ（未導入） |
| [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/) / [Turf.js](https://turfjs.org/) / [deck.gl](https://deck.gl/) | 地図描画・地理解析 | 参照のみ（未導入） |
| [GeoJSON（RFC 7946）](https://www.rfc-editor.org/info/rfc7946/) | 地理データ形式 | 参照のみ |
| WebSocket API / Server-Sent Events / Web Push API / Service Worker / Firebase Cloud Messaging | 通信・通知 | 参照のみ（WebSocket は Wolfx 接続で使用の可能性あり `[要確認]`） |
| [Web Audio API](https://developer.mozilla.org/ja/docs/Web/API/Web_Audio_API) / [SpeechSynthesis API](https://developer.mozilla.org/ja/docs/Web/API/SpeechSynthesis) | 警報音・読み上げ | 参照のみ `[要確認]`（`src/voice/` で使用の可能性） |
 
### 3-6. バックエンド・データ管理（参照のみ）
 
SQLite、SQLAlchemy、Flask、Redis、PostGIS、Pydantic、DuckDB、Drizzle ORM、Prometheus、Grafana。現時点でこのリポジトリでは使用していません。
 
### 3-7. 音声合成
 
| 技術 | 用途 | 状態 |
|---|---|---|
| [VOICEVOX](https://voicevox.hiroshiba.jp/) / [VOICEVOX ENGINE](https://github.com/VOICEVOX/voicevox_engine) | 音声合成 | 参照のみ `[要確認]`。使用する場合は、エンジン本体だけでなく音声・キャラクターごとの利用条件も確認が必要 |
| [FFmpeg](https://ffmpeg.org/documentation.html) | 音声・動画の変換 | 参照のみ（LGPL/GPL のため、同梱時はライセンス条件を確認） |
 
### 3-8. テスト・開発支援
 
| ツール | 状態 |
|---|---|
| [Vitest](https://vitest.dev/) | 使用中（`package.json`） |
| [Playwright](https://playwright.dev/) / [Jest](https://jestjs.io/) / [pytest](https://docs.pytest.org/) / [Postman](https://www.postman.com/) / [ESLint](https://eslint.org/) / [Prettier](https://prettier.io/) / [GitHub Actions](https://docs.github.com/actions) | 参照のみ（`.oxlintrc.json` あり。lint ツールは要確認） |
| [Prometheus](https://prometheus.io/) / [Grafana](https://grafana.com/) | 参照のみ |
 
---
 
## 4. 依存パッケージ
 
npm の依存パッケージ（`package.json` と `package-lock.json` に記載のもの）は、それぞれのライセンスに従います。
配布時は次のコマンドで一覧を生成し、同梱することを推奨します。
 
```
npx license-checker --production --summary
```
 
---
 
## 5. 本リポジトリのライセンスの適用範囲
 
- ソースコード（`src/`、`electron/`、`tests/` など）は、リポジトリ直下の `LICENSE`（MIT License）に従います。
- 本 LICENSE は、上記 1・2 の第三者の素材・データ、および 3 の参考資料には適用されません。それぞれの提供元・権利者の条件に従ってください。
---
 
## 6. 免責
 
本ソフトウェアは情報閲覧・開発目的のものであり、気象庁などの公式な防災情報提供サービスの代替ではありません。避難や安全に関する判断には、気象庁・自治体・報道機関などの公式情報を確認してください。
 
