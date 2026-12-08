// 津波パネルの表示ロジック（純粋関数・定数）。コンポーネント本体（TsunamiPanel.tsx）から分離している。
// Fast Refresh の制約（コンポーネント以外を同じファイルから export しない）と、テストのしやすさのため。
import type { TsunamiInfo } from '../types/quake';
import { tsunamiBand } from '../calc/tsunami';
import { tsunamiZonePrefs } from '../data/realSource';

export const pad = (n: number) => String(n).padStart(2, '0');
export const fmtTime = (iso?: string) => {
  if (!iso)
    return '';
  const t = Date.parse(iso);
  if (!Number.isFinite(t))
    return '';
  const d = new Date(t);
  return `${d.getHours()}:${pad(d.getMinutes())}`;
};
export const fmtDateTime = (ms?: number) => {
  if (ms === undefined || !Number.isFinite(ms))
    return null;
  const d = new Date(ms);
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const fmtH = (m?: number) => (m !== undefined && Number.isFinite(m) ? `${m.toFixed(1)}m` : null);

export function tsunamiRank(label: string): number {
  if (label.includes('大津波'))
    return 3;
  if (label.includes('警報'))
    return 2;
  if (label.includes('注意報'))
    return 1;
  return 0;
}

export const LEVEL_NAME: Record<number, string> = { 3: '大津波警報', 2: '津波警報', 1: '津波注意報', 0: '津波予報' };
export const ACTION_GUIDE: Record<number, string> = {
  3: '今すぐ、高台や高い建物の上など安全な高い場所へ避難してください。津波は何度も繰り返し来て、あとから来る波の方が高いことがあります。警報が解除されるまで絶対に戻らないでください。',
  2: '海岸や川のそばから離れ、今すぐ高台など安全な場所へ避難してください。津波は何度も繰り返し来て、あとから来る波の方が高いことがあります。警報が解除されるまで戻らないでください。',
  1: '海の中や海岸付近にいる人は、すぐに海から上がり、海岸から離れてください。注意報が解除されるまで、海水浴や磯釣りはしないでください。',
  0: '被害の心配はありません。今後しばらく海面の変動が続くことがあるので、その間は海に入らないでください。',
};
export const LEVEL_CLASS: Record<number, string> = { 3: '巨大', 2: '高い', 1: '注意', 0: '予報' };

// 地方の区分 (表示のグループ分けだけに使う。データの判定には使わない)
export const REGIONS: [string, string[]][] = [
  ['北海道', ['北海道']],
  ['東北', ['青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県']],
  ['関東', ['茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県']],
  ['中部', ['新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県', '静岡県', '愛知県']],
  ['近畿', ['三重県', '滋賀県', '京都府', '大阪府', '兵庫県', '奈良県', '和歌山県']],
  ['中国', ['鳥取県', '島根県', '岡山県', '広島県', '山口県']],
  ['四国', ['徳島県', '香川県', '愛媛県', '高知県']],
  ['九州・沖縄', ['福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県']],
];
export const REGION_OF: Record<string, string> = Object.fromEntries(
  REGIONS.flatMap(([region, prefs]) => prefs.map((p) => [p, region] as const)),
);
export const REGION_ORDER = [...REGIONS.map(([r]) => r), 'その他'];
export const regionOfZone = (zoneName: string): string => REGION_OF[tsunamiZonePrefs(zoneName)[0] ?? ''] ?? 'その他';

// 地域名は既存と同じ分割ルールで作る
export const splitPrefs = (name: string): string[] => {
  const base = name.replace(/[（(].*$/, '').trim();
  const parts = base
    .split('・')
    .map((p) => p.replace(/(太平洋|日本海|オホーツク海|瀬戸内|東シナ海)?沿岸.*$/, '').trim())
    .filter((p) => p.length > 0);
  return parts.length > 0 ? parts : [name];
};

export const bandLabel = (h: number): string | null => {
  const t = Number.isFinite(h) ? tsunamiBand(h) : null;
  return t ? t.split('（')[0] : null;
};

export type Row = { pref: string; region: string; rank: number; heightM: number; firstTime?: string };
export type Arrival = { label: string; tone: 'expect' | 'arrived' | 'observing' | 'unknown' };

// 到達状況。予想 (firstTime) と観測 (observations) を分けて判定する
export function arrivalOf(info: TsunamiInfo, nowMs: number): Arrival {
  const firstMs = info.firstTime ? Date.parse(info.firstTime) : NaN;
  const obs = info.observations ?? [];
  if (obs.some((o) => o.rising))
    return { label: '観測中', tone: 'observing' };
  if (!Number.isFinite(firstMs))
    return { label: '未確認', tone: 'unknown' };
  if (firstMs > nowMs)
    return { label: '到達予想', tone: 'expect' };
  if (obs.length > 0)
    return { label: '到達済み', tone: 'arrived' };
  return { label: '未確認', tone: 'unknown' };
}

/** 到達予想時刻の経過表示（発表からの経過時間）。 */
export function fmtElapsed(fromMs: number | undefined, nowMs: number): string {
  if (fromMs === undefined || !Number.isFinite(fromMs))
    return '不明';
  const min = Math.max(0, Math.floor((nowMs - fromMs) / 60000));
  if (min < 60)
    return `${min}分`;
  return `${Math.floor(min / 60)}時間${min % 60}分`;
}

/** 区域ごとの行を作る。到達時刻は各区域のもの（同一地域名に畳む場合のみ最も早い時刻）を使う（SEISMO-021）。 */
export function tsunamiRows(info: TsunamiInfo): Row[] {
  const zones = info.zones ?? [];
  const rank = tsunamiRank(info.label);
  const src: { name: string; rank: number; heightM: number; firstTime?: string }[] = zones.length > 0
    ? zones
    : Object.entries(info.coastLevels ?? {}).map(([name, r]) => ({ name, rank: r, heightM: info.heightM }));
  const allRows: Row[] = src.length > 0
    ? src.flatMap((z) => splitPrefs(z.name).map((pref) => ({ pref, region: regionOfZone(z.name), rank: z.rank, heightM: z.heightM, firstTime: z.firstTime })))
    : [{ pref: info.coastName || '沿岸', region: 'その他', rank, heightM: info.heightM }];
  const earlier = (a?: string, b?: string) => {
    const ta = a ? Date.parse(a) : NaN;
    const tb = b ? Date.parse(b) : NaN;
    if (!Number.isFinite(ta)) return b;
    if (!Number.isFinite(tb)) return a;
    return ta <= tb ? a : b;
  };
  const uniq = new Map<string, Row>();
  for (const r of allRows) {
    const prev = uniq.get(r.pref);
    if (!prev) {
      uniq.set(r.pref, r);
      continue;
    }
    const better = r.rank > prev.rank || (r.rank === prev.rank && (r.heightM ?? -1) > (prev.heightM ?? -1));
    uniq.set(r.pref, { ...(better ? r : prev), firstTime: earlier(prev.firstTime, r.firstTime) });
  }
  return [...uniq.values()];
}

/** 行ごとの到達状況。区域別の到達予想時刻で判定し、観測が確認できない場合は「到達済み」と断定しない。 */
export function rowArrival(firstTime: string | undefined, nowMs: number, hasObservation: boolean): Arrival {
  const t = firstTime ? Date.parse(firstTime) : NaN;
  if (!Number.isFinite(t))
    return { label: '未確認', tone: 'unknown' };
  if (t > nowMs)
    return { label: '到達予想', tone: 'expect' };
  return hasObservation ? { label: '到達済み', tone: 'arrived' } : { label: '予想時刻超過', tone: 'unknown' };
}
