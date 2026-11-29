import { useEffect, useRef, useState } from 'react';
// 公開版 (GitHub Pages) で新しいバージョンが出たら、確認のうえ再読み込みする
const CHECK_INTERVAL_MS = 60000;
const RELOAD_AFTER_SEC = 2;
// ブラウザの公開版のみ。開発版 (npm run dev) と Electron 版は対象外
const isWebBuild = import.meta.env.PROD && typeof window !== 'undefined' && !(window as unknown as { kmoni?: unknown }).kmoni;
// 読み込んでいるアプリ本体のファイル名 (assets/index-xxxx.js) の一覧
function appScripts(doc: Document): string[] {
  return Array.from(doc.querySelectorAll<HTMLScriptElement>('script[src]'))
    .map((el) => el.getAttribute('src') ?? '')
    .filter((src) => src.includes('assets/'))
    .sort();
}
export function UpdateWatcher() {
  const [countdown, setCountdown] = useState<number | null>(null);
  const baseline = useRef<string>('');
  const notified = useRef(false);
  useEffect(() => {
    if (!isWebBuild)
      return;
    baseline.current = appScripts(document).join('|');
    const check = async () => {
      if (notified.current || !baseline.current)
        return;
      try {
        const res = await fetch(`${window.location.pathname}?v=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok)
          return;
        const latest = appScripts(new DOMParser().parseFromString(await res.text(), 'text/html')).join('|');
        if (latest && latest !== baseline.current) {
          notified.current = true;
          setCountdown(RELOAD_AFTER_SEC);
        }
      }
      catch { }
    };
    const id = window.setInterval(() => void check(), CHECK_INTERVAL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible')
      void check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  useEffect(() => {
    if (countdown === null)
      return;
    if (countdown <= 0) {
      window.location.reload();
      return;
    }
    const t = window.setTimeout(() => setCountdown((c) => (c === null ? null : c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [countdown]);
  if (countdown === null)
    return null;
  return (<div className="update-overlay" role="dialog" aria-modal="true" aria-labelledby="update-title">
   <div className="update-box">
    <div className="update-title" id="update-title">新しいバージョンがあります</div>
    <div className="update-text">{countdown} 秒後に再読み込みします。</div>
    <div className="update-actions">
     <button type="button" className="update-ok" onClick={() => window.location.reload()}>今すぐ</button>
    </div>
   </div>
  </div>);
}
