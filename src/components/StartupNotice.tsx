import { useState, type ReactNode } from 'react';
interface Block {
  icon?: 'danger' | 'warn' | 'info';
  head?: string;
  body: string[];
  hl?: string;
}
interface Page {
  title: string;
  titleColor?: string;
  blocks: Block[];
}
const PAGES: Page[] = [
  {
    title: '警告', titleColor: '#B91C1C',
    blocks: [
      { icon: 'danger', body: ['開発段階であり正常の動作は保証できません'] },
      { icon: 'warn', body: ['システムの情報は外部APIから取得しています。', '自治体や気象庁の最新情報と併用してご確認ください'] },
      { icon: 'info', body: ['不具合が発生した場合"quakenexus7@gmail.com"にご連絡をお願いいたします'] },
    ],
  },
  {
    title: 'バージョン別変更点',
    blocks: [
      { head: 'v1.1.0', body: ['web版での強震モニターの受信ができないものを修正し描画の軽量化と緊急地震速報取り消し時にクラッシュするバグ,群発地震時に優先的に最初に受信したものを表示させるバグを修正'] },
      { head: 'v1.0.0', body: ['強震モニター,地震情報,津波情報'] },
    ],
  },
  {
    title: '主な機能一覧',
    blocks: [
      { body: ['強震モニター:1秒単位のリアルタイムな揺れを色で表現します'] },
      { body: ['緊急地震速報(予報/警報/特別警報):高度利用者向けの緊急地震速報予報も受信できます。震源情報や予想震度を速報でお知らせします'] },
      { body: ['地震情報:震度速報やM(マグニチュード)、深さ、市町村ごとの震度、震源地などを見ることができます'] },
    ],
  },
  {
    title: '主な機能一覧',
    blocks: [
      { body: ['津波情報:若干の海面変動/津波注意報/津波警報/大津波警報/各地の観測情報を受信することができます'] },
      { body: ['その他:南海トラフ臨時情報/北海道・三陸沖後発地震注意報/気象庁からの地震関連の情報を受信できます'] },
    ],
  },
  {
    title: '緊急地震速報(予報/警報/特別警報)の違いとは？',
    blocks: [
      { head: 'EEW予報', body: ['最大震度が3以上/M3.5以上/長周期地震動1以上/100galを観測した時'] },
      { head: 'EEW警報', body: ['最大震度5弱以上、または長周期地震動階級3以上が予想されるとき'] },
      { head: 'EEW特別警報', body: ['最大震度6弱以上長周期地震動4が予想された時'] },
    ],
  },
  {
    title: '若干の海面変動/津波注意報/津波警報/大津波警報とは',
    blocks: [
      { head: '若干の海面変動', body: ['海岸/河口/河川付近には近づかずに安全な所にいてください'] },
      { head: '津波注意報', body: ['海岸/河口/河川付近には近づかず安全に急いで高台へ避難'] },
      { head: '津波警報/大津波警報', body: ['海岸/河口/河川付近には近づかず安全に急いで高台に避難'] },
    ],
  },
  {
    title: '南海トラフ臨時情報/後発地震注意報とは',
    blocks: [
      {
        head: '南海地震臨時情報/北海道・三陸沖後発地震注意情報',
        body: ['この情報が発表された時は、強い地震が起きる可能性が高まっています。', '確実に起きる訳ではありませんが、念の為防災グッズなどを見直しましょう。'],
        hl: '強い地震が起きる可能性',
      },
    ],
  },
  {
    title: 'ご利用にあたって',
    blocks: [
      { body: ['通信状況や外部APIの影響により、情報の遅延や欠損が生じる場合があります。必ず公式発表とあわせてご利用ください。'] },
      { body: ['バグ等にお気づきの点は「quakenexus7@gmail.com」までご連絡ください。配信や情報のSNS等への投稿・共有はご自由に行っていただけます'] },
      { body: ['(ご利用に伴い生じたトラブルや損害について、当方は一切の責任を負いかねます)'] },
    ],
  },
];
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
  const [idx, setIdx] = useState(0);
  const page = PAGES[idx];
  const last = idx === PAGES.length - 1;
  return (<div className="notice-overlay" role="dialog" aria-modal="true" aria-label="注意事項">
   <div className="notice-panel">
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
