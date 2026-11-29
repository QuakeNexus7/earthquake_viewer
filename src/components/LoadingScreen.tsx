import { useEffect, useState } from 'react';
export type LoadStatus = 'loading' | 'done' | 'failed';
interface Props {
  items: {
    label: string;
    status: LoadStatus;
  }[];
  done: boolean;
}
const STATUS_TEXT: Record<LoadStatus, string> = { loading: '読込中', done: '完了', failed: '取得失敗' };
export function LoadingScreen({ items, done }: Props) {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!done)
      return;
    const id = window.setTimeout(() => setGone(true), 400);
    return () => window.clearTimeout(id);
  }, [done]);
  if (gone)
    return null;
  const finished = items.filter((it) => it.status !== 'loading').length;
  const percent = items.length === 0 ? 0 : Math.round((finished / items.length) * 100);
  return (<div className={`loading-screen${done ? ' fade' : ''}`} role="status" aria-live="polite">
   <div className="loading-body">
    <div className="loading-brand">地震情報</div>
    <div className="loading-bar" aria-hidden="true"><span style={{ width: `${percent}%` }}/></div>
    <ul className="loading-list">
     {items.map((it) => (<li key={it.label} className={`st-${it.status}`}>
       <span className="loading-label">{it.label}</span>
       <span className="loading-status">{STATUS_TEXT[it.status]}</span>
     </li>))}
    </ul>
   </div>
  </div>);
}
