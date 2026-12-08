import { DAMAGE_INTENSITY_OPTIONS, DEFAULT_DAMAGE_INTENSITY } from '../calc/quakeInfo';
export const STORAGE_KEY = 'quake-app-settings-v1';
export const DEFAULTS = {
  historyKeepCount: 40,
  kyoshinUpdateSec: 1, waveDrawUpdateSec: 0.5,
  damageIntensity: DEFAULT_DAMAGE_INTENSITY,
  autoZoomMode: '自動', autoZoomPaddingPx: 40, autoZoomMinSpanKm: 200, zoomAnim: '滑らか',
  eewForecastSound: false, eewWarningSound: true,
  soundEffects: true,
  renderLimitCount: 200,
  reconnectSec: 3,
  layerRadar: false, layerRisk: 'なし', layerAmedas: 'なし', layerOpacity: 70,
  paneLayout: '1画面', paneSlideshow: true, paneSlideSec: 10,
};
export type Settings = typeof DEFAULTS;
export type SettingKey = keyof Settings;
export const RANGES: Partial<Record<SettingKey, {
  min: number;
  max: number;
  zero?: boolean;
}>> = {
  autoZoomPaddingPx: { min: 0, max: 120 },
  autoZoomMinSpanKm: { min: 50, max: 500 },
  kyoshinUpdateSec: { min: 1, max: 60 },
  waveDrawUpdateSec: { min: 0.1, max: 60, zero: true },
  renderLimitCount: { min: 10, max: 10000, zero: true },
  reconnectSec: { min: 1, max: 60, zero: true },
  historyKeepCount: { min: 1, max: 1000 },
  layerOpacity: { min: 10, max: 100 },
  paneSlideSec: { min: 3, max: 300 },
};
export function clampSetting(key: SettingKey, value: unknown): unknown {
  const r = RANGES[key];
  if (r && typeof value === 'number') {
    if (!Number.isFinite(value))
      return r.min;
    if (r.zero && value === 0)
      return 0;
    return Math.min(Math.max(value, r.min), r.max);
  }
  return value;
}
export function loadSettings(): Settings {
  let raw: string | null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  }
  catch {
    console.error('設定の読込に失敗しました。初期値で起動します。');
    return { ...DEFAULTS };
  }
  if (raw === null)
    return { ...DEFAULTS };
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw);
  }
  catch {
    console.error('設定の読込に失敗しました。初期値で起動します。');
    return { ...DEFAULTS };
  }
  if (parsed && typeof parsed === 'object' && ('homeLatitudeDeg' in parsed || 'homeLongitudeDeg' in parsed)) {
    delete parsed.homeLatitudeDeg;
    delete parsed.homeLongitudeDeg;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
    }
    catch { }
  }
  const out: Record<string, unknown> = { ...DEFAULTS };
  const optionLists = new Map<string, (number | string)[]>();
  for (const sec of SECTIONS)
    for (const it of sec.items)
      if (it.options)
        optionLists.set(it.key, it.options);
  optionLists.set(RECONNECT_ITEM.key, RECONNECT_ITEM.options ?? []);
  for (const key of Object.keys(DEFAULTS) as SettingKey[]) {
    if (typeof parsed?.[key] !== typeof DEFAULTS[key])
      continue;
    const opts = optionLists.get(key);
    if (opts && typeof parsed[key] === 'string' && !opts.includes(parsed[key] as string))
      continue;
    out[key] = clampSetting(key, parsed[key]);
  }
  return out as Settings;
}
export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  }
  catch {
    console.error('設定の保存に失敗しました。');
  }
}
export interface Item {
  key: SettingKey;
  label: string;
  kind: 'select' | 'toggle' | 'number' | 'range';
  options?: (number | string)[];
  unit?: string;
  zeroLabel?: string;
  hint?: string;
  custom?: {
    min: number;
    max: number;
    step: number;
  };
  num?: {
    min: number;
    max: number;
    step: number;
  };
}
const SEC = { min: 0.1, max: 60, step: 0.1 };
export const SECTIONS: {
  title: string;
  items: Item[];
}[] = [
  { title: '基本設定', items: [
      { key: 'historyKeepCount', label: '地震履歴データの保持', hint: '左の一覧に残す地震の件数です。', kind: 'select', options: [10, 25, 40, 80, 100], unit: '件' },
      { key: 'kyoshinUpdateSec', label: '強震モニターの更新頻度', hint: '小さいほど新しい情報になりますが、通信量と負荷が増えます。', kind: 'select', options: [1, 2, 3, 4, 5, 10], unit: 's', custom: { min: 1, max: 60, step: 1 } },
      { key: 'waveDrawUpdateSec', label: '地震波の描画更新頻度', hint: 'P波・S波の円を描き直す間隔です。「無制限」は最も滑らかですが負荷が高くなります。', kind: 'select', options: [0.1, 0.5, 1, 2, 3, 4, 5, 10, 0], unit: 's', zeroLabel: '無制限', custom: SEC },
      { key: 'damageIntensity', label: '被害が出ると判断する震度', hint: 'これ以上はP波・S波の描画を続け、未満は震度・地震情報の表示に切り替えます。', kind: 'select', options: DAMAGE_INTENSITY_OPTIONS },
      { key: 'autoZoomMode', label: '自動ズームのモード', hint: '「自動」では、新しい地震や検知に合わせて地図の表示範囲を自動で動かします。', kind: 'select', options: ['自動', '手動'] },
      { key: 'autoZoomPaddingPx', label: '自動ズーム時の余白', kind: 'range', num: { min: 0, max: 120, step: 10 }, unit: 'px' },
      { key: 'autoZoomMinSpanKm', label: '自動ズームの最小表示範囲', kind: 'range', num: { min: 50, max: 500, step: 50 }, unit: 'km' },
      { key: 'zoomAnim', label: '自動ズームの動き', kind: 'select', options: ['滑らか', '即時'] },
      { key: 'eewForecastSound', label: '緊急地震速報(予報)も警報音を鳴らす', kind: 'toggle' },
      { key: 'eewWarningSound', label: '緊急地震速報(警報)の警報音を鳴らす', kind: 'toggle' },
      { key: 'soundEffects', label: '効果音を鳴らす（EEW・津波・震度速報・検知・取消）', kind: 'toggle' },
      { key: 'renderLimitCount', label: '描画対象数制限', hint: '地図に同時に描く対象の上限です。動作が重いときは減らしてください。', kind: 'select', options: [50, 100, 150, 200, 500, 0], unit: '件', zeroLabel: '無制限', custom: { min: 10, max: 10000, step: 10 } },
    ] },
  { title: 'マップレイヤー', items: [
      { key: 'paneLayout', label: '画面分割', hint: '地図を最大5画面に分けます。2画面目以降は、位置とレイヤーを画面ごとに変えられます（雨雲・アメダス・キキクルを並べて見る用）。', kind: 'select', options: ['1画面', '2画面', '3画面', '4画面', '5画面'] },
      { key: 'paneSlideshow', label: 'サブ画面を自動で切り替える', hint: '2画面目以降を、雨雲→キキクル→アメダスの順に、時間が経つたびに切り替えます。画面のボタンを触ると、その画面だけ止まります。', kind: 'toggle' },
      { key: 'paneSlideSec', label: '自動切替の間隔', kind: 'select', options: [5, 10, 15, 30, 60], unit: 's', custom: { min: 3, max: 300, step: 1 } },
      { key: 'layerRadar', label: '雨雲レーダー', hint: '気象庁の高解像度降水ナウキャスト。1分ごとに最新を確認します。', kind: 'toggle' },
      { key: 'layerRisk', label: 'キキクル（危険度分布）', hint: '土砂災害・浸水害の危険度を色で重ねます。', kind: 'select', options: ['なし', '土砂', '浸水'] },
      { key: 'layerAmedas', label: 'アメダス', hint: '観測点の最新値を数字で表示します。', kind: 'select', options: ['なし', '気温', '降水量'] },
      { key: 'layerOpacity', label: 'レイヤーの濃さ', hint: '雨雲・キキクルの不透明度です。', kind: 'range', num: { min: 10, max: 100, step: 10 }, unit: '%' },
    ] },
];
export const RECONNECT_ITEM: Item = {
  key: 'reconnectSec', label: '通信再接続設定', kind: 'select',
  options: [0, 1, 2, 3, 4, 5, 10, 15], unit: 's', zeroLabel: '再実行', custom: { min: 1, max: 60, step: 1 },
};
export const DEV_TOGGLES = [
  'データ遅延の監視', 'データ損失検知', '更新タイムアウト', 'データ優先度設定', 'リアルタイム負荷モニター',
  'パフォーマンス統計', 'JavaScriptエラー検知', 'APIエラー検知', 'WebSocket接続状態', 'FPS低下履歴',
  'データ受信履歴', '描画処理時間', 'メモリ推移', '最終更新時刻', '処理時間計測',
];
