import { useEffect, useRef, useState } from 'react';
import { useDialogFocus } from './useDialogFocus';
import { UPDATE_SNOOZE_MS, shouldShowUpdatePrompt } from '../calc/updatePolicy';
// 公開版 (GitHub Pages) で新しいバージョンが出たら案内する。再読み込みは利用者の操作（今すぐ／後で）で行い、
// EEW・津波などの警報系表示中は案内を保留する（自動リロードはしない）。方針は calc/updatePolicy.ts。
const CHECK_INTERVAL_MS = 60000;
// ブラウザの公開版のみ。開発版 (npm run dev) と Electron 版は対象外
const isWebBuild = import.meta.env.PROD && typeof window !== 'undefined' && !(window as unknown as { kmoni?: unknown }).kmoni;
// 読み込んでいるアプリ本体のファイル名 (assets/index-xxxx.js) の一覧
function appScripts(doc: Document): string[] {
  return Array.from(doc.querySelectorAll<HTMLScriptElement>('script[src]'))
    .map((el) => el.getAttribute('src') ?? '')
    .filter((src) => src.includes('assets/'))
    .sort();
}
export function UpdateWatcher({ alertActive = false }: {
  /** EEW・津波など警報系の表示中。true の間は案内を出さず、リロードもしない */
  alertActive?: boolean;
}) {
  const [available, setAvailable] = useState(false);
  const [snoozedUntil, setSnoozedUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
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
          setAvailable(true);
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
  // 「後で」の期限が切れたら再び案内できるよう、スヌーズ中だけ時刻を進める
  useEffect(() => {
    if (!available || snoozedUntil <= Date.now())
      return;
    const t = window.setTimeout(() => setNow(Date.now()), snoozedUntil - Date.now() + 50);
    return () => window.clearTimeout(t);
  }, [available, snoozedUntil]);
  if (!shouldShowUpdatePrompt({ available, alertActive, snoozedUntilMs: snoozedUntil, nowMs: now }))
    return null;
  return <UpdateDialog onLater={() => { const t = Date.now() + UPDATE_SNOOZE_MS; setSnoozedUntil(t); setNow(Date.now()); }}/>;
}
// 表示されている間だけマウントされ、初期フォーカス・フォーカストラップ・閉じたあとのフォーカス復帰を行う（UI-003）
export function UpdateDialog({ onLater }: { onLater: () => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  useDialogFocus(boxRef, '.update-ok');
  return (<div className="update-overlay" role="dialog" aria-modal="true" aria-labelledby="update-title">
   <div className="update-box" ref={boxRef}>
    <div className="update-title" id="update-title">新しいバージョンがあります</div>
    <div className="update-text">再読み込みすると最新版になります。実行するタイミングを選んでください。</div>
    <div className="update-actions">
     <button type="button" onClick={onLater}>後で</button>
     <button type="button" className="update-ok" onClick={() => window.location.reload()}>今すぐ</button>
    </div>
   </div>
  </div>);
}
