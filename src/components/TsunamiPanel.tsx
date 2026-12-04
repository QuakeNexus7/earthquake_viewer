import { useState } from 'react';
import type { TsunamiInfo } from '../types/quake';
import { tsunamiBand } from '../calc/tsunami';
import { TSUNAMI_COLORS } from '../constants/colors';
import { tsunamiZonePrefs } from '../data/realSource';
import { usePage, Pager } from './Pager';

const pad = (n: number) => String(n).padStart(2, '0');
const fmtTime = (iso?: string) => {
  if (!iso)
    return '';
  const t = Date.parse(iso);
  if (!Number.isFinite(t))
    return '';
  const d = new Date(t);
  return `${d.getHours()}:${pad(d.getMinutes())}`;
};
const fmtDateTime = (ms?: number) => {
  if (ms === undefined || !Number.isFinite(ms))
    return null;
  const d = new Date(ms);
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fmtH = (m?: number) => (m !== undefined && Number.isFinite(m) ? `${m.toFixed(1)}m` : null);

export function tsunamiRank(label: string): number {
  if (label.includes('大津波'))
    return 3;
  if (label.includes('警報'))
    return 2;
  if (label.includes('注意報'))
    return 1;
  return 0;
}

const LEVEL_NAME: Record<number, string> = { 3: '大津波警報', 2: '津波警報', 1: '津波注意報', 0: '津波予報' };
const ACTION_GUIDE: Record<number, string> = {
  3: '今すぐ、高台や高い建物の上など安全な高い場所へ避難してください。津波は何度も繰り返し来て、あとから来る波の方が高いことがあります。警報が解除されるまで絶対に戻らないでください。',
  2: '海岸や川のそばから離れ、今すぐ高台など安全な場所へ避難してください。津波は何度も繰り返し来て、あとから来る波の方が高いことがあります。警報が解除されるまで戻らないでください。',
  1: '海の中や海岸付近にいる人は、すぐに海から上がり、海岸から離れてください。注意報が解除されるまで、海水浴や磯釣りはしないでください。',
  0: '被害の心配はありません。今後しばらく海面の変動が続くことがあるので、その間は海に入らないでください。',
};
const LEVEL_CLASS: Record<number, string> = { 3: '巨大', 2: '高い', 1: '注意', 0: '予報' };

// 地方の区分 (表示のグループ分けだけに使う。データの判定には使わない)
const REGIONS: [string, string[]][] = [
  ['北海道', ['北海道']],
  ['東北', ['青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県']],
  ['関東', ['茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県']],
  ['中部', ['新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県', '静岡県', '愛知県']],
  ['近畿', ['三重県', '滋賀県', '京都府', '大阪府', '兵庫県', '奈良県', '和歌山県']],
  ['中国', ['鳥取県', '島根県', '岡山県', '広島県', '山口県']],
  ['四国', ['徳島県', '香川県', '愛媛県', '高知県']],
  ['九州・沖縄', ['福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県']],
];
const REGION_OF: Record<string, string> = Object.fromEntries(
  REGIONS.flatMap(([region, prefs]) => prefs.map((p) => [p, region] as const)),
);
const REGION_ORDER = [...REGIONS.map(([r]) => r), 'その他'];
const regionOfZone = (zoneName: string): string => REGION_OF[tsunamiZonePrefs(zoneName)[0] ?? ''] ?? 'その他';

// 地域名は既存と同じ分割ルールで作る
const splitPrefs = (name: string): string[] => {
  const base = name.replace(/[（(].*$/, '').trim();
  const parts = base
    .split('・')
    .map((p) => p.replace(/(太平洋|日本海|オホーツク海|瀬戸内|東シナ海)?沿岸.*$/, '').trim())
    .filter((p) => p.length > 0);
  return parts.length > 0 ? parts : [name];
};

const bandLabel = (h: number): string | null => {
  const t = Number.isFinite(h) ? tsunamiBand(h) : null;
  return t ? t.split('（')[0] : null;
};

type Row = { pref: string; region: string; rank: number; heightM: number };
type Arrival = { label: string; tone: 'expect' | 'arrived' | 'observing' | 'unknown' };

// 到達状況。予想 (firstTime) と観測 (observations) を分けて判定する
function arrivalOf(info: TsunamiInfo, nowMs: number): Arrival {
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

export function TsunamiPanel({ info, nowMs }: {
  info: TsunamiInfo;
  nowMs: number;
}) {
  const rank = tsunamiRank(info.label);
  const color = TSUNAMI_COLORS[info.label];
  const zones = info.zones ?? [];
  const obs = info.observations ?? [];
  const arrival = arrivalOf(info, nowMs);
  const arrivalTime = info.firstTime ? fmtTime(info.firstTime) : '—';
  const issued = fmtDateTime(info.issuedAtMs);

  const src = zones.length > 0
    ? zones
    : Object.entries(info.coastLevels ?? {}).map(([name, r]) => ({ name, rank: r, heightM: info.heightM }));
  const allRows: Row[] = src.length > 0
    ? src.flatMap((z) => splitPrefs(z.name).map((pref) => ({ pref, region: regionOfZone(z.name), rank: z.rank, heightM: z.heightM })))
    : [{ pref: info.coastName || '沿岸', region: 'その他', rank, heightM: info.heightM }];

  // 同じ地域名は一度だけ表示する (高い方の情報を残す)
  const uniq = new Map<string, Row>();
  for (const r of allRows) {
    const prev = uniq.get(r.pref);
    if (!prev || r.rank > prev.rank || (r.rank === prev.rank && (r.heightM ?? -1) > (prev.heightM ?? -1)))
      uniq.set(r.pref, r);
  }
  const rows = [...uniq.values()];
  const topHeight = rows.reduce((m, r) => (Number.isFinite(r.heightM) ? Math.max(m, r.heightM) : m), -Infinity);
  const observedMax = obs.reduce((a, o) => Math.max(a, o.maxHeightM ?? -1), -1);

  const byRegion = REGION_ORDER
    .map((region) => ({ region, items: rows.filter((r) => r.region === region).sort((a, b) => b.rank - a.rank) }))
    .filter((g) => g.items.length > 0);

  const OBS_PER_PAGE = 4;
  const obsPageCount = Math.ceil(obs.length / OBS_PER_PAGE);
  const obsPage = usePage(obsPageCount, 10000);
  const [closed, setClosed] = useState<Record<string, boolean>>({});

  return (
    <section className="tq-panel" aria-label="津波情報" data-rank={rank}>
      <header className="tq-head" style={color ? { borderLeftColor: color.bg } : undefined}>
        <div className="tq-head-row">
          <span className="tq-type" style={color ? { background: color.bg, color: color.fg } : undefined}>{LEVEL_NAME[rank]}</span>
          <span className={`tq-arrival tq-arrival-${arrival.tone}`}>{arrival.label}</span>
        </div>
        <h2 className="tq-title">{info.label}</h2>
        {issued && <p className="tq-issued">発表 {issued}</p>}
      </header>

      <div className="tq-summary">
        {info.commentWarning && <p className="tq-statement">{info.commentWarning}</p>}
        <details className="tq-fold">
          <summary>注意事項</summary>
          <p>{ACTION_GUIDE[rank]}</p>
        </details>
        {info.officialText && (
          <details className="tq-fold">
            <summary>気象庁の解説</summary>
            <p className="tq-long">{info.officialText}</p>
          </details>
        )}
      </div>

      <dl className="tq-metrics">
        <div className="tq-metric"><dt>対象地域</dt><dd>{rows.length > 0 ? rows.length : '—'}<small>地域</small></dd></div>
        <div className="tq-metric tq-metric-main"><dt>最大予想津波高</dt><dd>{Number.isFinite(topHeight) ? fmtH(topHeight) : fmtH(info.heightM) ?? '—'}</dd></div>
        <div className="tq-metric"><dt>到達状況</dt><dd>{arrival.label}</dd></div>
      </dl>

      <div className="tq-regions">
        {byRegion.map((g) => {
          const isClosed = closed[g.region] === true;
          return (
            <details key={g.region} className="tq-region" open={!isClosed} onToggle={(e) => {
              const open = (e.currentTarget as HTMLDetailsElement).open;
              setClosed((c) => ({ ...c, [g.region]: !open }));
            }}>
              <summary>
                <span>{g.region}</span>
                <span className="tq-count">{g.items.length}</span>
              </summary>
              <ul className="tq-list">
                {g.items.map((x) => (
                  <li key={x.pref} className="tq-row">
                    <span className="tq-pref">{x.pref}</span>
                    <span className="tq-time">{arrivalTime}</span>
                    <span className="tq-height" data-rank={x.rank}>{bandLabel(x.heightM) ?? LEVEL_CLASS[x.rank]}</span>
                  </li>
                ))}
              </ul>
            </details>
          );
        })}
      </div>

      <div className="tq-observed">
        <h3 className="tq-sub">観測状況</h3>
        {obs.length === 0 ? (
          <p className="tq-empty">観測された津波はまだありません（未確認）</p>
        ) : (
          <>
            <ul className="tq-obs-list">
              {obs.slice(obsPage * OBS_PER_PAGE, obsPage * OBS_PER_PAGE + OBS_PER_PAGE).map((o) => (
                <li key={o.station} className="tq-obs-row">
                  <div className="tq-obs-name">
                    {o.station}
                    {o.areaName ? <span className="tq-area">（{o.areaName}）</span> : null}
                    {o.rising ? <span className="tq-rising">観測中</span> : null}
                  </div>
                  <div className="tq-obs-vals">
                    <span>第1波 {o.firstWaveTime ? fmtTime(o.firstWaveTime) : '—'}{fmtH(o.firstWaveHeightM) ? ` ${fmtH(o.firstWaveHeightM)}` : o.firstWaveText ? ` ${o.firstWaveText}` : ''}</span>
                    <span>最大 {fmtH(o.maxHeightM) ?? o.maxText ?? '—'}{o.maxTime ? ` (${fmtTime(o.maxTime)})` : ''}</span>
                  </div>
                </li>
              ))}
            </ul>
            {observedMax >= 0 && <p className="tq-obs-max">観測された最大の高さ <strong>{fmtH(observedMax)}</strong></p>}
            <Pager index={obsPage} count={obsPageCount}/>
          </>
        )}
      </div>

      <details className="tq-glossary">
        <summary>言葉の意味</summary>
        <dl>
          <dt>予想</dt><dd>地震の規模と場所から計算した「これから来る津波」の見込み。到達時刻と高さは目安です。</dd>
          <dt>観測</dt><dd>各地の検潮所などで実際に測った津波。予想とは別のものとして表示しています。</dd>
          <dt>第1波</dt><dd>最初に届く津波。最大の波とは限りません。</dd>
          <dt>10m超・巨大・高い</dt><dd>規模が大きく、高さをすぐ数値で出せないときの表現。「10m超」は上限ではありません。</dd>
        </dl>
      </details>
    </section>
  );
}
