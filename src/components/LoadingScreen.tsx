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
    const id = window.setTimeout(() => setGone(true), 300);
    return () => window.clearTimeout(id);
  }, [done]);
  if (gone)
    return null;
  return (<div className={`loading-screen${done ? ' fade' : ''}`} role="status" aria-live="polite">
   <div className="loading-title">地震情報</div>
   <div className="loading-text">データを読み込んでいます</div>
   <ul className="loading-list">
    {items.map((it) => (<li key={it.label}><span>{it.label}</span><span>{STATUS_TEXT[it.status]}</span></li>))}
   </ul>
  </div>);
}
