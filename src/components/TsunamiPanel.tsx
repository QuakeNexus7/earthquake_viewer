import type { TsunamiInfo } from '../types/quake';
import { tsunamiBand } from '../calc/tsunami';
import { TSUNAMI_COLORS } from '../constants/colors';
import { usePage, Pager } from './Pager';
const fmtTime = (iso?: string) => {
  if (!iso)
    return '';
  const t = Date.parse(iso);
  if (!Number.isFinite(t))
    return '';
  const d = new Date(t);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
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
const ACTION_GUIDE: Record<number, string> = {
  3: '今すぐ、高台や高い建物の上など安全な高い場所へ避難してください。津波は何度も繰り返し来て、あとから来る波の方が高いことがあります。警報が解除されるまで絶対に戻らないでください。',
  2: '海岸や川のそばから離れ、今すぐ高台など安全な場所へ避難してください。津波は何度も繰り返し来て、あとから来る波の方が高いことがあります。警報が解除されるまで戻らないでください。',
  1: '海の中や海岸付近にいる人は、すぐに海から上がり、海岸から離れてください。注意報が解除されるまで、海水浴や磯釣りはしないでください。',
  0: '被害の心配はありません。今後しばらく海面の変動が続くことがあるので、その間は海に入らないでください。',
};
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
const LEVEL_NAME: Record<number, string> = { 3: '大津波警報', 2: '津波警報', 1: '津波注意報', 0: '津波予報' };
const LEVEL_CLASS: Record<number, string> = { 3: '巨大', 2: '高い', 1: '注意', 0: '予報' };
export function TsunamiPanel({ info, nowMs }: {
  info: TsunamiInfo;
  nowMs: number;
}) {
  const rank = tsunamiRank(info.label);
  const color = TSUNAMI_COLORS[info.label];
  const zones = info.zones ?? [];
  const obs = info.observations ?? [];
  const firstMs = info.firstTime ? Date.parse(info.firstTime) : NaN;
  const maxObs = obs.reduce((a, o) => Math.max(a, o.maxHeightM ?? -1), -1);
  const OBS_PER_PAGE = 4;
  const obsPageCount = Math.ceil(obs.length / OBS_PER_PAGE);
  const obsPage = usePage(obsPageCount, 10000);
  return (<section className="card tsunami-panel" aria-label="津波情報">
   <h2 className="tsunami-panel-title" style={color ? { background: color.bg, color: color.fg } : undefined}>
    {info.label}
   </h2>

   <p className="tsunami-action">{ACTION_GUIDE[rank]}</p>
   
   <div className="tsu-boards">
    {(() => {
      const src = zones.length > 0
        ? zones
        : Object.entries(info.coastLevels ?? {}).map(([name, r]) => ({ name, rank: r, heightM: info.heightM }));
      const rows = src.length > 0
        ? src.flatMap((z) => splitPrefs(z.name).map((pref) => ({ pref, rank: z.rank, heightM: z.heightM })))
        : [{ pref: info.coastName || '沿岸', rank, heightM: info.heightM }];
      const arrived = Number.isFinite(firstMs) && firstMs <= nowMs;
      const arrival = !info.firstTime ? '―' : arrived ? '到達中と推測' : fmtTime(info.firstTime);
      const groups = [3, 2, 1, 0]
        .map((r) => {
        const seen = new Set<string>();
        const items = rows.filter((x) => x.rank === r && !seen.has(x.pref) && (seen.add(x.pref), true));
        return { rank: r, items };
      })
        .filter((g) => g.items.length > 0);
      return groups.map((g) => (<div key={g.rank} className="tsu-board" data-rank={g.rank}>
       {groups.length > 1 && <div className="tsu-board-head">{LEVEL_NAME[g.rank]}</div>}
       <table className="tsu-board-table">
        <thead>
         <tr><th>地域</th><th>到達</th><th>予想高さ</th></tr>
        </thead>
        <tbody>
         {g.items.map((x) => (<tr key={x.pref}>
           <td>{x.pref}</td>
           <td>{arrival}</td>
           <td className="tsu-cls">{bandLabel(x.heightM) ?? LEVEL_CLASS[g.rank]}</td>
          </tr>))}
        </tbody>
       </table>
      </div>));
    })()}
   </div>

   
   {obs.length > 0 && (<div className="tsu-board tsu-obs pager-host">
     <div className="tsu-board-head tsu-obs-head">観測状況</div>
     <table className="tsu-board-table tsu-obs-table">
      <thead>
       <tr><th>観測点</th><th>第1波</th><th>これまでの最大</th><th>状態</th></tr>
      </thead>
      <tbody>
       {obs.slice(obsPage * OBS_PER_PAGE, obsPage * OBS_PER_PAGE + OBS_PER_PAGE).map((o) => (<tr key={o.station}>
         <td>{o.station}{o.areaName ? <span className="to-area">（{o.areaName}）</span> : null}</td>
         <td>{o.firstWaveTime ? fmtTime(o.firstWaveTime) : '―'}{fmtH(o.firstWaveHeightM) ? ` ${fmtH(o.firstWaveHeightM)}` : o.firstWaveText ? ` ${o.firstWaveText}` : ''}</td>
         <td>{fmtH(o.maxHeightM) ?? o.maxText ?? '―'}{o.maxTime ? ` (${fmtTime(o.maxTime)})` : ''}</td>
         <td>{o.rising ? <span className="to-rising">上昇中</span> : ''}</td>
        </tr>))}
      </tbody>
     </table>
     {maxObs >= 0 && <p className="tsu-obs-max">これまでで一番高い観測: <strong>{fmtH(maxObs)}</strong></p>}
     <Pager index={obsPage} count={obsPageCount}/>
    </div>)}

   {info.commentWarning && (<>
     <h3>気象庁の説明</h3>
     <p className="tsunami-official">{info.commentWarning}</p>
    </>)}

   <details className="tsunami-glossary">
    <summary>言葉の意味（予想と観測のちがい など）</summary>
    <dl>
     <dt>予想</dt><dd>地震の規模と場所から計算した「これから来る津波」の見込み。到達時刻と高さは目安で、実際と違うことがあります。</dd>
     <dt>観測情報</dt><dd>各地の検潮所などで実際に測った津波の高さ。第1波の観測と、その時点までの最大値が発表されます。</dd>
     <dt>第1波</dt><dd>最初に届く津波。最大の波とは限りません。最大の波は第2波・第3波以降に来ることがよくあります。</dd>
     <dt>上昇中</dt><dd>その観測点で津波がまだ高くなっている途中。これまでの最大値はさらに更新される可能性があります。</dd>
     <dt>10m超・巨大・高い</dt><dd>規模が大きすぎて高さをすぐ数値で出せないときの表現。「10m超」は10mより高いという意味で、上限ではありません。</dd>
     <dt>満潮時刻</dt><dd>満潮と重なると津波がより高く陸に上がります。観測情報では観測点ごとの満潮時刻が併せて発表されることがあります。</dd>
    </dl>
   </details>
  </section>);
}
