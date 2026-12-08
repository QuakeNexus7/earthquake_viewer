import { useRef, useState, type ReactNode } from 'react';
import { PAGES } from './startupNoticePages';
import { useDialogFocus } from './useDialogFocus';
import type { Block } from './startupNoticePages';
const ICON: Record<NonNullable<Block['icon']>, {
  mark: string;
  color: string;
}> = {
  danger: { mark: '重要', color: '#B91C1C' },
  warn: { mark: '確認', color: '#B45309' },
  info: { mark: '連絡', color: '#1D4ED8' },
};
const withHighlight = (text: string, hl?: string): ReactNode => {
  if (!hl || !text.includes(hl))
    return text;
  const [a, b] = text.split(hl);
  return <>{a}<span className="notice-hl">{hl}</span>{b}</>;
};
interface Props {
  onClose: () => void;
}
export function StartupNotice({ onClose }: Props) {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(panelRef, '.notice-ok');
  const [idx, setIdx] = useState(0);
  const page = PAGES[idx];
  const last = idx === PAGES.length - 1;
  return (<div className="notice-overlay" role="dialog" aria-modal="true" aria-label="注意事項">
   <div className="notice-panel" ref={panelRef}>
    <div className="notice-header">
     <div className="notice-app">地震情報</div>
     <div className="notice-ver">V1.1.0β</div>
    </div>
    <div className="notice-body">
     <h2 className="notice-title" style={page.titleColor ? { color: page.titleColor } : undefined}>{page.title}</h2>
     {page.blocks.map((b, i) => (<div className="notice-block" key={i}>
       {b.icon && (<span className="notice-icon" style={{ color: ICON[b.icon].color }}>
         {ICON[b.icon].mark}
        </span>)}
       <div className="notice-text">
        {b.head && <div className="notice-head">{b.head}</div>}
        {b.body.map((t, j) => <p key={j}>{withHighlight(t, b.hl)}</p>)}
       </div>
      </div>))}
    </div>
    <div className="notice-footer">
     <div className="notice-nav">
      <button type="button" onClick={() => setIdx((i) => Math.max(0, i - 1))} disabled={idx === 0}>前へ</button>
      <button type="button" onClick={() => setIdx((i) => Math.min(PAGES.length - 1, i + 1))} disabled={last}>次へ</button>
     </div>
     <button type="button" className="notice-ok" onClick={onClose}>OK</button>
     <div className="notice-count">{idx + 1}/{PAGES.length}</div>
    </div>
   </div>
  </div>);
}
