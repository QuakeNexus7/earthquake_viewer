import { useEffect, useRef, useState } from 'react';
import { playSound } from '../voice/sounds';
import type { SoundId } from '../voice/sounds';
import { runConnectionTests } from '../data/testSim';
import type { CheckResult, EewKind, ShakeKind, TsunamiKind } from '../data/testSim';

const SOUNDS: [SoundId, string][] = [
  ['eew-warn', 'EEW警報'], ['eew-f3', 'EEW f3'], ['eew-f0', 'EEW f0'], ['eew-update', 'EEW続報'], ['eew-final', 'EEW最終'],
  ['tsunami-signal', '津波(警報)'], ['tsunami-major', '大津波警報'], ['tsunami-advisory', '津波注意報'], ['tsunami-clear', '津波解除'],
  ['quake-info', '地震情報'], ['quake-detail', '詳細情報'], ['area-scale', '震度速報'], ['hypocenter', '震源情報'],
  ['detect-weak', '検知(弱)'], ['detect-strong', '検知(強)'], ['cancel', '取消'], ['test-start', '開始音'],
];
const EEW: EewKind[] = ['予報', '警報', '続報', '最終報', '取消'];
const TSUNAMI: TsunamiKind[] = ['津波注意報', '津波警報', '大津波警報', '解除'];
const SHAKE: ShakeKind[] = ['弱い揺れ', '強い揺れ'];

interface Props {
  onEew: (k: EewKind) => void;
  onTsunami: (k: TsunamiKind) => void;
  onShake: (k: ShakeKind) => (() => void);
  onAudioOn: () => void;
}

export function TestPanel({ onEew, onTsunami, onShake, onAudioOn }: Props) {
  const [results, setResults] = useState<CheckResult[] | null>(null);
  const [running, setRunning] = useState(false);
  const [shaking, setShaking] = useState<ShakeKind | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const stopShake = useRef<(() => void) | null>(null);
  useEffect(() => () => stopShake.current?.(), []);
  const note = (s: string) => setLog((l) => [`${new Date().toLocaleTimeString('ja-JP')} ${s}`, ...l].slice(0, 6));
  const connect = async () => {
    setRunning(true);
    try { setResults(await runConnectionTests()); }
    finally { setRunning(false); }
  };
  const shake = (k: ShakeKind) => {
    stopShake.current?.();
    setShaking(k);
    note(`揺れ検知（${k}）を開始`);
    const stop = onShake(k);
    stopShake.current = () => { stop(); stopShake.current = null; setShaking(null); };
  };
  return (<div className="test-panel">
   <p className="set-note">模擬データを、実際の受信と同じ経路に流します。本物の地震情報ではありません。EEW・津波の模擬は、試した後に「取消」「解除」を押してください。</p>

   <h4>接続テスト</h4>
   <button type="button" className="test-btn" disabled={running} onClick={connect}>{running ? '確認中…' : '気象庁・時計を確認'}</button>
   {results && (<ul className="test-results">{results.map((r) => (<li key={r.name} className={r.ok ? 'ok' : 'ng'}><b>{r.ok ? '✓' : '✗'}</b> {r.name}<span>{r.detail}</span></li>))}</ul>)}

   <h4>緊急地震速報（模擬）</h4>
   <div className="test-grid">{EEW.map((k) => (<button key={k} type="button" className="test-btn" onClick={() => { onAudioOn(); onEew(k); note(`EEW ${k}`); }}>{k}</button>))}</div>

   <h4>津波情報（模擬）</h4>
   <div className="test-grid">{TSUNAMI.map((k) => (<button key={k} type="button" className="test-btn" onClick={() => { onAudioOn(); onTsunami(k); note(`津波 ${k}`); }}>{k}</button>))}</div>

   <h4>揺れ検知（模擬・12秒）</h4>
   <div className="test-grid">
    {SHAKE.map((k) => (<button key={k} type="button" className={`test-btn${shaking === k ? ' on' : ''}`} onClick={() => shake(k)}>{k}</button>))}
    <button type="button" className="test-btn" disabled={!shaking} onClick={() => stopShake.current?.()}>停止</button>
   </div>
   <p className="set-note">検知中は強震モニターの本物のデータより模擬データが優先されます。12秒で自動的に終わります。</p>

   <h4>音</h4>
   <div className="test-grid test-grid--sounds">{SOUNDS.map(([id, label]) => (<button key={id} type="button" className="test-btn" onClick={() => { onAudioOn(); void playSound(id); note(`音 ${label}`); }}>{label}</button>))}</div>

   {log.length > 0 && (<ul className="test-log">{log.map((l, i) => <li key={i}>{l}</li>)}</ul>)}
  </div>);
}
