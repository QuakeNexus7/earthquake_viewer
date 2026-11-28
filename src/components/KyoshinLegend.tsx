import { useMemo } from 'react';
import { KYOSHIN_TABLE } from '../data/kyoshinSource';
const TICKS = [7, 6, 5, 4, 3, 2, 1, 0, -1, -2, -3];
const BAR_H = 200;
export function KyoshinLegend() {
  const gradient = useMemo(() => {
    const stops = [...KYOSHIN_TABLE].reverse().map(([, r, g, b], i, a) => `rgb(${r},${g},${b}) ${((i / (a.length - 1)) * 100).toFixed(1)}%`);
    return `linear-gradient(to bottom, ${stops.join(',')})`;
  }, []);
  return (<div className="kmoni-legend" role="img" aria-label="リアルタイム震度の色見本(-3から7)">
   <div className="kmoni-legend-title">リアルタイム震度</div>
   <div className="kmoni-legend-body" style={{ height: BAR_H }}>
    <div className="kmoni-legend-bar" style={{ background: gradient }}/>
    {TICKS.map((t) => (<div key={t} className="kmoni-legend-tick" style={{ top: `${((7 - t) / 10) * 100}%` }}>
      <i />
      <span>{t}</span>
     </div>))}
   </div>
   <div className="kmoni-legend-note">強震モニター(防災科研)</div>
  </div>);
}
