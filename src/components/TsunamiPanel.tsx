import { useState } from 'react';
import type { TsunamiInfo } from '../types/quake';
import { TSUNAMI_COLORS, badgeStyle } from '../constants/colors';
import { Pager } from './Pager';
import { usePage } from './usePage';
import { ACTION_GUIDE, LEVEL_CLASS, LEVEL_NAME, REGION_ORDER, arrivalOf, bandLabel, fmtDateTime, fmtElapsed, fmtH, fmtTime, rowArrival, tsunamiRank, tsunamiRows } from './tsunamiPanelLogic';


export function TsunamiPanel({ info, nowMs, stale = false }: {
  info: TsunamiInfo;
  nowMs: number;
  /** 情報の更新が止まっている（SEISMO-020）。警報自体は消さず、警告バナーを重ねる */
  stale?: boolean;
}) {
  const rank = tsunamiRank(info.label);
  const color = TSUNAMI_COLORS[info.label];
  const obs = info.observations ?? [];
  const arrival = arrivalOf(info, nowMs);
  const issued = fmtDateTime(info.issuedAtMs);
  const received = fmtDateTime(info.receivedAtMs);
  const rows = tsunamiRows(info);
  const obsAreas = new Set(obs.map((o) => o.areaName).filter((n): n is string => !!n));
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
          <span className="tq-type" style={color ? badgeStyle(color) : undefined}>{LEVEL_NAME[rank]}</span>
          <span className={`tq-arrival tq-arrival-${arrival.tone}`}>{arrival.label}</span>
        </div>
        <h2 className="tq-title">{info.label}</h2>
        <p className="tq-issued">
          発表 {issued ?? '不明'} ／ 最終受信 {received ?? '不明'} ／ 発表から {fmtElapsed(info.issuedAtMs, nowMs)}経過
        </p>
        {stale && (
          <p className="tq-stale" role="alert">
            情報の更新が止まっています。気象庁など公式情報を確認してください。
          </p>
        )}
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
                {g.items.map((x) => {
                  const ra = rowArrival(x.firstTime, nowMs, obsAreas.has(x.pref) || obs.length > 0 && obs.some((o) => (o.areaName ?? '').startsWith(x.pref)));
                  return (
                  <li key={x.pref} className="tq-row">
                    <span className="tq-pref">{x.pref}</span>
                    <span className={`tq-time tq-arrival-${ra.tone}`} title={ra.label}>{x.firstTime ? fmtTime(x.firstTime) : '—'}</span>
                    <span className="tq-height" data-rank={x.rank}>{bandLabel(x.heightM) ?? LEVEL_CLASS[x.rank]}</span>
                  </li>
                  );
                })}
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
