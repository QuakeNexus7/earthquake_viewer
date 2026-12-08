import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { DEFAULTS, DEV_TOGGLES, RECONNECT_ITEM, SECTIONS } from '../settings/settings';
import type { Item, SettingKey, Settings } from '../settings/settings';
import { CHECKING_LABEL, SOURCES } from '../data/sources';
import { useDialogFocus } from './useDialogFocus';
import fontLicense from '../assets/fonts/OFL.txt?raw';
type Value = number | string | boolean;
interface Props {
  settings: Settings;
  onChange: (key: SettingKey, value: Value) => void;
  onPreviewSound: (sound: 'eew' | 'tsunami') => void;
  dev: Record<string, boolean>;
  onDev: (name: string, on: boolean) => void;
  onClose: () => void;
  testTools?: ReactNode;
}
function label(o: number | string, item: Item) {
  if (o === 0 && item.zeroLabel)
    return item.zeroLabel;
  return typeof o === 'number' && item.unit ? `${o}${item.unit}` : String(o);
}
function Label({ item, settings, onChange }: {
  item: Item;
  settings: Settings;
  onChange: (key: SettingKey, value: Value) => void;
}) {
  const def = DEFAULTS[item.key] as Value;
  const changed = settings[item.key] !== def;
  return (<span className="set-label">
   {item.label}
   {changed && (<button type="button" className="set-reset" title={`初期値（${typeof def === 'boolean' ? (def ? 'ON' : 'OFF') : label(def, item)}）に戻す`} onClick={() => onChange(item.key, def)}>変更済み・戻す</button>)}
   {item.hint && <span className="set-hint">{item.hint}</span>}
  </span>);
}
function Switch({ on, onChange, name }: {
  on: boolean;
  onChange: (v: boolean) => void;
  name: string;
}) {
  return (<button type="button" role="switch" aria-checked={on} aria-label={name} className={`switch${on ? ' on' : ''}`} onClick={() => onChange(!on)}>
   <span className="switch-track" aria-hidden="true"/>
   <span className="switch-text">{on ? 'ON' : 'OFF'}</span>
  </button>);
}
function Slider({ name, min, max, step, value, format, onChange }: {
  name: string;
  min: number;
  max: number;
  step: number;
  value: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return (<div className="slider">
   <input type="range" aria-label={name} min={min} max={max} step={step} value={value} style={{ ['--pct' as string]: `${pct}%` }} onChange={(e) => onChange(parseFloat(e.target.value))}/>
   <span className="slider-val">{format(value)}</span>
  </div>);
}
function Row({ item, settings, onChange }: {
  item: Item;
  settings: Settings;
  onChange: Props['onChange'];
}) {
  const value = settings[item.key] as Value;
  if (item.kind === 'toggle') {
    return (<div className="set-row">
    <Label item={item} settings={settings} onChange={onChange}/>
    <Switch on={value as boolean} name={item.label} onChange={(v) => onChange(item.key, v)}/>
   </div>);
  }
  if (item.kind === 'range' && item.num) {
    const { min, max, step } = item.num;
    return (<div className="set-row set-col">
    <Label item={item} settings={settings} onChange={onChange}/>
    <Slider name={item.label} min={min} max={max} step={step} value={value as number} format={(v) => `${v}${item.unit ?? ''}`} onChange={(v) => onChange(item.key, v)}/>
   </div>);
  }
  if (item.kind === 'number' && item.num) {
    return (<label className="set-row">
    <Label item={item} settings={settings} onChange={onChange}/>
    <input type="number" min={item.num.min} max={item.num.max} step={item.num.step} value={value as number} onChange={(e) => onChange(item.key, parseFloat(e.target.value))}/>
   </label>);
  }
  const options = item.options ?? [];
  const isCustom = !options.includes(value as number | string);
  const customAt = options.length;
  const slots = item.custom ? options.length + 1 : options.length;
  const index = isCustom ? customAt : options.indexOf(value as number | string);
  const pickSlot = (i: number) => {
    if (i === customAt && item.custom) {
      const cur = typeof value === 'number' && value > 0 ? value : (item.custom.min ?? 1);
      onChange(item.key, cur);
      return;
    }
    onChange(item.key, options[i]);
  };
  return (<div className="set-row set-col">
   <Label item={item} settings={settings} onChange={onChange}/>
   <Slider name={item.label} min={0} max={Math.max(slots - 1, 0)} step={1} value={index} format={(i) => (i === customAt && item.custom ? 'カスタム' : label(options[i], item))} onChange={(i) => pickSlot(i)}/>
   {isCustom && item.custom && (<div className="set-custom">
     <input type="number" min={item.custom.min} max={item.custom.max} step={item.custom.step} value={value as number} onChange={(e) => onChange(item.key, parseFloat(e.target.value))}/>
     <span>{item.unit ?? ''}（{item.custom.min}〜{item.custom.max}）</span>
    </div>)}
  </div>);
}
// データ出典・ライセンス（LEGAL-001）。出典が確認できないものは「出典確認中」と表示する
function SourcesSection() {
  return (<section className="set-section" aria-label="データ出典・ライセンス">
   <h3>データ出典・ライセンス</h3>
   <p className="set-note">本アプリは二次配信と独自推定を含む参考表示です。避難などの判断は、気象庁・自治体の公式情報によってください。</p>
   <ul className="src-list">
    {SOURCES.map((s) => (<li key={s.id} className="src-item">
      <div className="src-name">{s.name}</div>
      <div className="src-line">用途：{s.usage}</div>
      <div className="src-line">提供元：{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.provider}</a> : s.provider}</div>
      <div className="src-line">ライセンス・利用条件：{s.licenseKnown ? s.license : <strong className="src-checking">{CHECKING_LABEL}</strong>}</div>
      {s.credit && <div className="src-line">表示：{s.credit}</div>}
      {s.note && <div className="src-line src-note">{s.note}</div>}
     </li>))}
   </ul>
   <details>
    <summary>ライセンス全文（BIZ UDPGothic / SIL Open Font License 1.1）</summary>
    <pre className="src-license">{fontLicense}</pre>
   </details>
  </section>);
}
export function SettingsPanel({ settings, onChange, onPreviewSound, dev, onDev, onClose, testTools }: Props) {
  const [confirmReset, setConfirmReset] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  useDialogFocus(panelRef, '.close');
  const changedCount = (Object.keys(DEFAULTS) as SettingKey[]).filter((k) => settings[k] !== DEFAULTS[k]).length;
  const resetAll = () => {
    for (const k of Object.keys(DEFAULTS) as SettingKey[])
      if (settings[k] !== DEFAULTS[k])
        onChange(k, DEFAULTS[k] as Value);
    setConfirmReset(false);
  };
  return (<aside className="settings-panel" role="dialog" aria-modal="true" aria-label="設定" ref={panelRef}>
   <button type="button" className="close" aria-label="閉じる" onClick={onClose}>×</button>
   <header className="set-header">
    <h2>設定</h2>
    <div className="set-header-actions">
     <span className="set-note">{changedCount > 0 ? `初期値から変更：${changedCount}件` : 'すべて初期値です'}</span>
     {!confirmReset
       ? <button type="button" disabled={changedCount === 0} onClick={() => setConfirmReset(true)}>すべて初期値に戻す</button>
       : (<span className="set-confirm">本当に戻しますか？ <button type="button" onClick={resetAll}>戻す</button> <button type="button" onClick={() => setConfirmReset(false)}>やめる</button></span>)}
    </div>
   </header>
   {SECTIONS.map((sec) => (<section key={sec.title} className="set-section">
     <h3>{sec.title}</h3>
     {sec.title === '基本設定' && <div className="set-row"><span className="set-label">警報音を試聴して有効化</span><span><button type="button" onClick={() => onPreviewSound('eew')}>EEW音</button> <button type="button" onClick={() => onPreviewSound('tsunami')}>津波音</button></span></div>}
     {sec.title === '基本設定' && <p className="set-note">音声読み上げ（震源地名などの読み上げ）は未実装です。通知は効果音のみです。</p>}
     {sec.title === '基本設定' && <p className="set-note">警報音：<a href="https://soundeffect-lab.info/sound/button/" target="_blank" rel="noreferrer">効果音ラボ（警告音1・2）</a>。通知音：<a href="https://otologic.jp/free/se/news-alert01.html" target="_blank" rel="noreferrer">OtoLogic（CC BY 4.0）</a>。</p>}
     {sec.items.map((it) => <Row key={it.key} item={it} settings={settings} onChange={onChange}/>)}
    </section>))}
   <SourcesSection/>
   <details className="set-section set-dev">
    <summary>開発者向けモード</summary>
    <p className="set-note">開発者向けオプションをONにするとメモリ消費が上昇する可能性があります</p>
    <Row item={RECONNECT_ITEM} settings={settings} onChange={onChange}/>
    {DEV_TOGGLES.map((name) => (<div key={name} className="set-row">
      <span className="set-label">{name}</span>
      <Switch on={!!dev[name]} name={name} onChange={(v) => onDev(name, v)}/>
     </div>))}
   </details>
   {testTools && (<details className="set-section set-dev">
    <summary>テスト機能</summary>
    {testTools}
   </details>)}
  </aside>);
}
