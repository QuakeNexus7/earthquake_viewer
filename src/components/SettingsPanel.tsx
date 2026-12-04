import { DEV_TOGGLES, RECONNECT_ITEM, SECTIONS } from '../settings/settings';
import type { Item, SettingKey, Settings } from '../settings/settings';
type Value = number | string | boolean;
interface Props {
  settings: Settings;
  onChange: (key: SettingKey, value: Value) => void;
  onPreviewSound: (sound: 'eew' | 'tsunami') => void;
  dev: Record<string, boolean>;
  onDev: (name: string, on: boolean) => void;
  onClose: () => void;
}
function label(o: number | string, item: Item) {
  if (o === 0 && item.zeroLabel)
    return item.zeroLabel;
  return typeof o === 'number' && item.unit ? `${o}${item.unit}` : String(o);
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
    <span className="set-label">{item.label}</span>
    <Switch on={value as boolean} name={item.label} onChange={(v) => onChange(item.key, v)}/>
   </div>);
  }
  if (item.kind === 'range' && item.num) {
    const { min, max, step } = item.num;
    return (<div className="set-row set-col">
    <span className="set-label">{item.label}</span>
    <Slider name={item.label} min={min} max={max} step={step} value={value as number} format={(v) => `${v}${item.unit ?? ''}`} onChange={(v) => onChange(item.key, v)}/>
   </div>);
  }
  if (item.kind === 'number' && item.num) {
    return (<label className="set-row">
    <span className="set-label">{item.label}</span>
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
   <span className="set-label">{item.label}</span>
   <Slider name={item.label} min={0} max={Math.max(slots - 1, 0)} step={1} value={index} format={(i) => (i === customAt && item.custom ? 'カスタム' : label(options[i], item))} onChange={(i) => pickSlot(i)}/>
   {isCustom && item.custom && (<div className="set-custom">
     <input type="number" min={item.custom.min} max={item.custom.max} step={item.custom.step} value={value as number} onChange={(e) => onChange(item.key, parseFloat(e.target.value))}/>
     <span>{item.unit ?? ''}（{item.custom.min}〜{item.custom.max}）</span>
    </div>)}
  </div>);
}
export function SettingsPanel({ settings, onChange, onPreviewSound, dev, onDev, onClose }: Props) {
  return (<aside className="settings-panel">
   <button type="button" className="close" aria-label="閉じる" onClick={onClose}>×</button>
   {SECTIONS.map((sec) => (<section key={sec.title} className="set-section">
     <h3>{sec.title}</h3>
     {sec.title === '基本設定' && <div className="set-row"><span className="set-label">警報音を試聴して有効化</span><span><button type="button" onClick={() => onPreviewSound('eew')}>EEW音</button> <button type="button" onClick={() => onPreviewSound('tsunami')}>津波音</button></span></div>}
     {sec.title === '基本設定' && <p className="set-note">警報音：<a href="https://soundeffect-lab.info/sound/button/" target="_blank" rel="noreferrer">効果音ラボ（警告音1・2）</a>。通知音：<a href="https://otologic.jp/free/se/news-alert01.html" target="_blank" rel="noreferrer">OtoLogic（CC BY 4.0）</a>。</p>}
     {sec.items.map((it) => <Row key={it.key} item={it} settings={settings} onChange={onChange}/>)}
    </section>))}
   <section className="set-section">
    <h3>開発者向けモード</h3>
    <p className="set-note">開発者向けオプションをONにするとメモリ消費が上昇する可能性があります</p>
    <Row item={RECONNECT_ITEM} settings={settings} onChange={onChange}/>
    {DEV_TOGGLES.map((name) => (<div key={name} className="set-row">
      <span className="set-label">{name}</span>
      <Switch on={!!dev[name]} name={name} onChange={(v) => onDev(name, v)}/>
     </div>))}
   </section>
  </aside>);
}
