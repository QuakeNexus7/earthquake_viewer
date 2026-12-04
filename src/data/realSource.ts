import type { EEWMessage, Quake, TsunamiInfo, TsunamiObservation } from '../types/quake';
import { recordApiError } from '../dev/metrics';
import { MUNI_AREAS } from './muniAreas';
import { mjToMw } from '../calc/magnitude';
const URL_WOLFX_EEW = 'wss://ws-api.wolfx.jp/jma_eew';
const URL_WOLFX_TSUNAMI = 'wss://ws-api.wolfx.jp/jma_tsunami';
const URL_P2P_WS = 'wss://api.p2pquake.net/v2/ws';
const URL_P2P_HISTORY = 'https://api.p2pquake.net/v2/history';
export const MAX_EEW_AGE_SEC = 300;
export type SourceKey = 'p2p' | 'eew' | 'tsunami';
export type ConnStatus = 'connecting' | 'open' | 'closed';
export const SOURCE_NAMES: Record<SourceKey, string> = { p2p: 'P2P地震情報', eew: 'Wolfx 緊急地震速報', tsunami: 'Wolfx 津波情報' };
export interface RealHandlers {
  onEEW: (m: EEWMessage) => void;
  onQuake: (q: Quake) => void;
  onTsunami: (t: TsunamiInfo | null) => void;
  onStatus: (key: SourceKey, s: ConnStatus, lastReceivedAt?: number) => void;
}
const toIso = (s: string) => s.replace(/\//g, '-').replace(' ', 'T') + '+09:00';
function parseJstMs(s: unknown): number {
  const t = String(s ?? '');
  return /^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}/.test(t) ? Date.parse(toIso(t)) : Date.parse(t);
}
function issuedMs(...candidates: unknown[]): number | undefined {
  for (const c of candidates) {
    const t = parseJstMs(c);
    if (Number.isFinite(t))
      return t;
  }
  return undefined;
}
const SCALE_LABEL: Record<number, string> = { 10: '1', 20: '2', 30: '3', 40: '4', 45: '5弱', 50: '5強', 55: '6弱', 60: '6強', 70: '7' };
const LABEL_TO_SCALE: Record<string, number> = Object.fromEntries(Object.entries(SCALE_LABEL).map(([k, v]) => [v, Number(k)]));
export const normShindo = (s: unknown): string => {
  const v = String(s ?? '').trim();
  if (!v || v === '-' || v === '不明')
    return '-';
  return v.replace('-', '弱').replace('+', '強');
};
function parseWarnAreas(warn: any): Record<string, number> | undefined {
  if (!Array.isArray(warn) || warn.length === 0)
    return undefined;
  const out: Record<string, number> = {};
  for (const a of warn) {
    const name = a?.Region ?? a?.Name ?? a?.name;
    const raw = a?.Shindo2 ?? a?.Shindo1 ?? a?.ScaleTo ?? a?.scaleTo;
    const scale = typeof raw === 'number' ? raw : LABEL_TO_SCALE[normShindo(raw)];
    if (typeof name === 'string' && name && typeof scale === 'number' && scale > 0)
      out[name] = scale;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
function parseP2PAreas(areas: any): Record<string, number> | undefined {
  if (!Array.isArray(areas) || areas.length === 0)
    return undefined;
  const out: Record<string, number> = {};
  for (const a of areas) {
    const scale = typeof a?.scaleTo === 'number' ? a.scaleTo : typeof a?.scaleFrom === 'number' ? a.scaleFrom : 0;
    if (typeof a?.name === 'string' && a.name && scale > 0)
      out[a.name] = scale;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
const known = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > -100;
function baseQuake(p: Partial<Quake> & Pick<Quake, 'id' | 'originTime' | 'epicenterName' | 'latitudeDeg' | 'longitudeDeg' | 'depthKm' | 'mj'>): Quake {
  return {
    mw: mjToMw(p.mj, { faultType: p.faultType, depthKm: p.depthKm }),
    tsunamiLabel: '', tsunamiHeightM: NaN, tsunamiCoastName: '',
    source: 'real',
    ...p,
  };
}
const MUNI_KEYS = Object.keys(MUNI_AREAS).sort((a, b) => b.length - a.length);
function areaOfAddr(addr: string): string | null {
  for (let off = 0; off <= 4 && off < addr.length; off++) {
    const sub = off === 0 ? addr : addr.slice(off);
    for (const k of MUNI_KEYS) {
      if (sub.startsWith(k))
        return MUNI_AREAS[k];
    }
  }
  return null;
}
function aggregateIntensityAreas(d: any): Record<string, number> | undefined {
  const pts = d?.points;
  if (!Array.isArray(pts))
    return undefined;
  const out: Record<string, number> = {};
  for (const p of pts) {
    const scale = p?.scale;
    if (typeof scale !== 'number' || !Number.isFinite(scale) || scale <= 0)
      continue;
    const addr = String(p?.addr ?? '');
    if (!addr)
      continue;
    const name = p.isArea ? addr : areaOfAddr(addr);
    if (name && (out[name] === undefined || scale > out[name]))
      out[name] = scale;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
export function parseQuake551(d: any): Quake | null {
  const e = d?.earthquake;
  if (!e?.time)
    return null;
  const t = parseJstMs(e.time);
  if (!Number.isFinite(t))
    return null;
  const h = e.hypocenter ?? {};
  const has = known(h.latitude) && known(h.longitude);
  return baseQuake({
    id: String(d.id), originTime: new Date(t).toISOString(), epicenterName: h.name || '震源不明',
    latitudeDeg: has ? h.latitude : NaN, longitudeDeg: has ? h.longitude : NaN,
    depthKm: known(h.depth) && h.depth >= 0 ? h.depth : NaN,
    mj: known(h.magnitude) && h.magnitude >= 0 ? h.magnitude : NaN,
    hasHypocenter: has,
    maxIntensityLabel: SCALE_LABEL[e.maxScale as number] ?? '-',
    intensityAreas: aggregateIntensityAreas(d),
    issueType: typeof d?.issue?.type === 'string' ? d.issue.type : undefined,
    domesticTsunami: typeof e.domesticTsunami === 'string' ? e.domesticTsunami : undefined,
  });
}
export function parseP2PEEW(d: any): EEWMessage | null {
  if (d?.test)
    return null;
  const serial = Number(d?.issue?.serial);
  const eventId = String(d?.issue?.eventId ?? '');
  if (!Number.isFinite(serial) || !eventId)
    return null;
  const issuedAtMs = issuedMs(d?.issue?.time, d?.time);
  if (d.cancelled)
    return { reportNumber: serial, isCancel: true, payload: null, eventId, issuedAtMs };
  const e = d.earthquake;
  const h = e?.hypocenter ?? {};
  const t = parseJstMs(e?.originTime || e?.arrivalTime);
  if (!Number.isFinite(t))
    return null;
  const hasHypocenter = known(h.latitude) && known(h.longitude) && !(h.latitude === 0 && h.longitude === 0);
  const forecastAreas = parseP2PAreas(d.areas);
  const areaMax = forecastAreas ? Math.max(...Object.values(forecastAreas)) : NaN;
  const maxScale = typeof e?.maxScale === 'number' && SCALE_LABEL[e.maxScale] ? e.maxScale : areaMax;
  return {
    reportNumber: serial,
    isCancel: false,
    issuedAtMs,
    payload: baseQuake({
      id: eventId, eventId, originTime: new Date(t).toISOString(), epicenterName: h.reduceName || h.name || '震源要素なし',
      latitudeDeg: hasHypocenter ? h.latitude : NaN, longitudeDeg: hasHypocenter ? h.longitude : NaN,
      depthKm: hasHypocenter && known(h.depth) && h.depth >= 0 ? Math.floor(h.depth) : NaN,
      mj: hasHypocenter && known(h.magnitude) && h.magnitude > 0 ? h.magnitude : NaN,
      hasHypocenter, method: hasHypocenter ? 'eew' : 'unknown', isForecast: false,
      maxIntensityLabel: Number.isFinite(maxScale) ? SCALE_LABEL[maxScale] : undefined,
      maxIntensityValue: Number.isFinite(maxScale) ? maxScale / 10 : undefined,
      forecastAreas,
    }),
  };
}
export function parseWolfxEEW(d: any): EEWMessage | null {
  if (d?.type !== 'jma_eew' || d.isTraining)
    return null;
  const eventId = String(d.EventID ?? '');
  const serial = Number(d.Serial);
  if (!eventId || !Number.isFinite(serial))
    return null;
  const issuedAtMs = issuedMs(d.AnnouncedTime);
  if (d.isCancel)
    return { reportNumber: serial, isCancel: true, payload: null, eventId, issuedAtMs };
  const lat = Number(d.Latitude);
  const lon = Number(d.Longitude);
  const t = parseJstMs(d.OriginTime);
  if (!Number.isFinite(t))
    return null;
  const hasHypocenter = !d.isAssumption && Number.isFinite(lat) && Number.isFinite(lon) && !(lat === 0 && lon === 0);
  const m = Number(d.Magnitude);
  const depth = Number(d.Depth);
  return {
    reportNumber: serial,
    isCancel: false,
    isFinal: d.isFinal === true,
    issuedAtMs,
    payload: baseQuake({
      id: eventId, eventId, originTime: new Date(t).toISOString(), epicenterName: String(d.Hypocenter || '震源要素なし'),
      latitudeDeg: hasHypocenter ? lat : NaN, longitudeDeg: hasHypocenter ? lon : NaN,
      depthKm: hasHypocenter && Number.isFinite(depth) && depth >= 0 ? Math.floor(depth) : NaN,
      mj: m > 0 && !d.isAssumption ? m : NaN,
      hasHypocenter, method: hasHypocenter ? 'eew' : 'unknown',
      isForecast: !d.isWarn, maxIntensityLabel: normShindo(d.MaxIntensity),
      forecastAreas: parseWarnAreas(d.WarnArea),
    }),
  };
}
const LEVEL: Record<string, {
  rank: number;
  label: string;
}> = {
  major_warning: { rank: 3, label: '大津波警報 発表' },
  warning: { rank: 2, label: '津波警報 発表' },
  advisory: { rank: 1, label: '津波注意報 発表' },
  forecast: { rank: 0, label: '津波予報' },
};
const PREFS47 = ['北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県', '茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県', '新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県', '静岡県', '愛知県', '三重県', '滋賀県', '京都府', '大阪府', '兵庫県', '奈良県', '和歌山県', '鳥取県', '島根県', '岡山県', '広島県', '山口県', '徳島県', '香川県', '愛媛県', '高知県', '福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県'];
const TSUNAMI_ZONE_PREFS: Record<string, string[]> = {
  '東京湾内湾': ['東京都', '千葉県', '神奈川県'],
  '伊豆諸島': ['東京都'],
  '小笠原諸島': ['東京都'],
  '相模湾・三浦半島': ['神奈川県', '千葉県'],
  '沖縄本島地方': ['沖縄県'],
  '宮古島・八重山地方': ['沖縄県'],
  '大東島地方': ['沖縄県'],
  '奄美群島・トカラ列島': ['鹿児島県'],
  '種子島・屋久島地方': ['鹿児島県'],
  '隠岐': ['島根県'],
  '佐渡': ['新潟県'],
  '対馬・壱岐': ['長崎県'],
  '天草灘': ['熊本県', '長崎県'],
  '有明・八代海': ['熊本県', '佐賀県', '長崎県', '福岡県'],
  '瀬戸内海': ['大阪府', '兵庫県', '岡山県', '広島県', '山口県', '香川県', '愛媛県'],
};
export function tsunamiZonePrefs(zoneName: string): string[] {
  const exact = TSUNAMI_ZONE_PREFS[zoneName];
  if (exact)
    return exact;
  const hit = PREFS47.find((p) => zoneName.startsWith(p));
  return hit ? [hit] : [];
}
export type TsunamiUpdate = {
  kind: 'set';
  info: TsunamiInfo;
} | {
  kind: 'clear';
} | {
  kind: 'keep';
};
interface WaveLike {
  time?: unknown;
  height?: unknown;
  text?: unknown;
  condition?: unknown;
  status?: unknown;
}
function waveParts(w: any): {
  time?: string;
  heightM?: number;
  text?: string;
} {
  if (!w || typeof w !== 'object')
    return {};
  const v = w as WaveLike;
  const t = typeof v.time === 'string' && Number.isFinite(Date.parse(v.time)) ? new Date(Date.parse(v.time)).toISOString() : undefined;
  const heightM = typeof v.height === 'number' && Number.isFinite(v.height) ? v.height : undefined;
  const text = [v.text, v.condition, v.status].find((s): s is string => typeof s === 'string' && s.length > 0);
  return { time: t, heightM, text };
}
export function parseTsunamiObservations(d: any): TsunamiObservation[] {
  const reports: unknown[] = Array.isArray(d?.observations) ? d.observations : [];
  const byStation = new Map<string, TsunamiObservation>();
  const addStation = (s: any, areaName?: string) => {
    if (!s || typeof s !== 'object' || typeof s.name !== 'string' || !s.name)
      return;
    const fw = waveParts(s.firstWave);
    const mw = waveParts(s.maxWave);
    if (!fw.time && fw.heightM === undefined && !fw.text && mw.heightM === undefined && !mw.text)
      return;
    const text = [fw.text, mw.text].filter(Boolean).join(' ');
    const obs: TsunamiObservation = {
      station: s.name,
      areaName,
      firstWaveTime: fw.time,
      firstWaveHeightM: fw.heightM,
      firstWaveText: fw.heightM === undefined ? fw.text : undefined,
      maxHeightM: mw.heightM,
      maxTime: mw.time,
      maxText: mw.text,
      rising: text.includes('上昇中') || undefined,
    };
    const key = typeof s.code === 'string' && s.code ? `code:${s.code}` : `${areaName ?? ''}|${obs.station}`;
    const prev = byStation.get(key);
    if (!prev || (obs.maxHeightM ?? -1) >= (prev.maxHeightM ?? -1))
      byStation.set(key, obs);
  };
  for (const rep of reports) {
    const r = rep as any;
    if (!r || typeof r !== 'object' || r.status === 'cancelled' || r.cancelled)
      continue;
    // Estimated values are forecasts, not measured tsunami heights. Keep this
    // panel strictly limited to observations supplied by the source.
    for (const group of [r.observed]) {
      if (!Array.isArray(group))
        continue;
      for (const entry of group) {
        const e = entry as any;
        if (!e || typeof e !== 'object')
          continue;
        if (Array.isArray(e.stations))
          for (const s of e.stations)
            addStation(s, typeof e.name === 'string' ? e.name : undefined);
        else
          addStation(e, undefined);
      }
    }
  }
  return [...byStation.values()].sort((a, b) => (b.maxHeightM ?? -1) - (a.maxHeightM ?? -1));
}
export function parseWolfxTsunami(d: any): TsunamiUpdate {
  const st = d?.status;
  if (st === 'cleared' || st === 'none_reported')
    return { kind: 'clear' };
  // Wolfx only considers the current JMA snapshot trustworthy while its
  // explicit trust flag and trust deadline are both valid. Never turn an
  // expired/unknown snapshot into an active warning or silently keep it alive.
  const validUntil = typeof d?.validUntil === 'string' ? Date.parse(d.validUntil) : NaN;
  if (d?.trusted !== true || !Number.isFinite(validUntil) || validUntil <= Date.now())
    return { kind: 'keep' };
  if (st === 'expired' || st === 'unknown' || st === 'uninitialized')
    return { kind: 'clear' };
  if (st !== 'active' && st !== 'forecast_only')
    return { kind: 'keep' };
  const rawAreas: any[] = Array.isArray(d.areas) ? d.areas : [];
  if (rawAreas.length > 0 && rawAreas.every((a: any) => a?.level === 'cleared' || a?.level === 'none'))
    return { kind: 'clear' };
  const areas: any[] = rawAreas.filter((a: any) => LEVEL[a?.level]);
  if (areas.length === 0)
    return { kind: 'keep' };
  const topRank = Math.max(...areas.map((a) => LEVEL[a.level].rank));
  const tops = areas.filter((a) => LEVEL[a.level].rank === topRank);
  const heights = tops.map((a) => a?.maxWave?.height).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const firsts = areas.map((a) => Date.parse(a?.firstWave?.time)).filter((v) => Number.isFinite(v));
  const coastLevels: Record<string, number> = {};
  for (const a of areas) {
    const rank = LEVEL[a.level].rank;
    for (const pref of tsunamiZonePrefs(String(a?.name ?? ''))) {
      if (coastLevels[pref] === undefined || rank > coastLevels[pref])
        coastLevels[pref] = rank;
    }
  }
  const zones = areas
    .map((a) => ({
    name: String(a?.name ?? ''),
    rank: LEVEL[a.level].rank,
    heightM: typeof a?.maxWave?.height === 'number' && Number.isFinite(a.maxWave.height) ? a.maxWave.height : NaN,
  }))
    .filter((z) => z.name)
    .sort((x, y) => y.rank - x.rank || (Number.isFinite(y.heightM) ? y.heightM : 0) - (Number.isFinite(x.heightM) ? x.heightM : 0));
  const issuedAtMs = issuedMs(d?.report?.issuedAt, d?.report?.time, d?.time, d?.announcedTime, d?.issueTime, d?.createdAt);
  return {
    kind: 'set',
    info: {
      issuedAtMs,
      label: LEVEL[tops[0].level].label,
      heightM: heights.length ? Math.max(...heights) : NaN,
      coastName: `${tops[0].name ?? ''}${areas.length > 1 ? ` ほか${areas.length - 1}区域` : ''}`,
      firstTime: firsts.length ? new Date(Math.min(...firsts)).toISOString() : undefined,
      coastLevels: Object.keys(coastLevels).length > 0 ? coastLevels : undefined,
      zones: zones.length > 0 ? zones : undefined,
      observations: (() => { const o = parseTsunamiObservations(d); return o.length > 0 ? o : undefined; })(),
      commentWarning: typeof d?.comments?.warning === 'string' && d.comments.warning ? d.comments.warning : undefined,
      officialText: (typeof d?.text === 'string' && d.text ? d.text : undefined) ?? (typeof d?.comments?.text === 'string' && d.comments.text ? d.comments.text : undefined),
    },
  };
}
export async function fetchJson(url: string, timeoutMs = 10000): Promise<unknown> {
  const ac = new AbortController();
  const timer = window.setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ac.signal });
    if (!res.ok)
      throw new Error(`HTTP ${res.status}`);
    return await res.json();
  }
  finally {
    window.clearTimeout(timer);
  }
}
function openSocket(url: string, key: SourceKey, h: RealHandlers, getRetrySec: () => number, onJson: (d: any) => void, onOpenSend?: string): () => void {
  let ws: WebSocket | null = null;
  let stopped = false;
  let retryTimer: number | undefined;
  let pingTimer: number | undefined;
  let watchdogTimer: number | undefined;
  let lastMsgAt = 0;
  let parseErrorRecorded = false;
  let fails = 0;
  const open = () => {
    h.onStatus(key, 'connecting');
    ws = new WebSocket(url);
    ws.onopen = () => {
      fails = 0;
      lastMsgAt = Date.now();
      h.onStatus(key, 'open', Date.now());
      if (onOpenSend)
        ws?.send(onOpenSend);
      if (key !== 'p2p')
        pingTimer = window.setInterval(() => { if (ws?.readyState === 1)
          ws.send('ping'); }, 45000);
      watchdogTimer = window.setInterval(() => {
        if (Date.now() - lastMsgAt > 90000)
          ws?.close();
      }, 20000);
    };
    ws.onmessage = (ev) => {
      const raw = String(ev.data);
      if (raw.length > 1000000)
        return;
      try {
        const d = JSON.parse(raw);
        lastMsgAt = Date.now();
        h.onStatus(key, 'open', Date.now());
        if (d?.type === 'heartbeat' || d?.type === 'pong')
          return;
        onJson(d);
      }
      catch {
        if (!parseErrorRecorded) {
          parseErrorRecorded = true;
          recordApiError(`${SOURCE_NAMES[key]} 電文パース失敗`);
        }
      }
    };
    ws.onerror = () => ws?.close();
    ws.onclose = () => {
      window.clearInterval(pingTimer);
      window.clearInterval(watchdogTimer);
      if (stopped)
        return;
      recordApiError(`${SOURCE_NAMES[key]} 切断`);
      h.onStatus(key, 'closed');
      fails += 1;
      const base = Math.max(getRetrySec(), 1);
      const capMs = Math.min(base * 2 ** (fails - 1), 60) * 1000;
      retryTimer = window.setTimeout(open, Math.random() * capMs);
    };
  };
  open();
  return () => {
    stopped = true;
    window.clearTimeout(retryTimer);
    window.clearInterval(pingTimer);
    window.clearInterval(watchdogTimer);
    const cur = ws;
    if (!cur)
      return;
    if (cur.readyState === WebSocket.CONNECTING) {
      cur.onopen = () => cur.close();
    }
    else {
      cur.close();
    }
  };
}
export async function fetchRecentP2PEEW(): Promise<EEWMessage[]> {
  try {
    const arr = await fetchJson('https://api.p2pquake.net/v2/history?codes=556&limit=20');
    return (Array.isArray(arr) ? arr : [])
      .map(parseP2PEEW)
      .filter((m): m is EEWMessage => m !== null)
      .reverse();
  }
  catch {
    recordApiError('P2P EEW履歴 取得失敗');
    return [];
  }
}
export function connectRealtime(h: RealHandlers, getRetrySec: () => number): () => void {
  const seen = new Set<string>();
  const fresh = (m: EEWMessage) => {
    if (typeof m.issuedAtMs !== 'number' || !Number.isFinite(m.issuedAtMs))
      return false;
    const ageSec = (Date.now() - m.issuedAtMs) / 1000;
    return ageSec <= MAX_EEW_AGE_SEC && ageSec >= -120;
  };
  const stops = [
    openSocket(URL_WOLFX_EEW, 'eew', h, getRetrySec, (d) => { const m = parseWolfxEEW(d); if (m && fresh(m))
      h.onEEW(m); }),
    openSocket(URL_WOLFX_TSUNAMI, 'tsunami', h, getRetrySec, (d) => {
      const u = parseWolfxTsunami(d);
      if (u.kind === 'set') {
        h.onTsunami(u.info);
      }
      else if (u.kind === 'clear')
        h.onTsunami(null);
    }, 'query_jmatsunami'),
    openSocket(URL_P2P_WS, 'p2p', h, getRetrySec, (d) => {
      const id = String(d?.id ?? '');
      if (id) {
        if (seen.has(id))
          return;
        seen.add(id);
        if (seen.size > 500)
          seen.delete(seen.values().next().value as string);
      }
      if (d.code === 556) {
        const m = parseP2PEEW(d);
        if (m && fresh(m))
          h.onEEW(m);
      }
      else if (d.code === 551) {
        const q = parseQuake551(d);
        if (q)
          h.onQuake(q);
      }
    }),
  ];
  let closed = false;
  void fetchRecentP2PEEW().then((list) => {
    if (closed)
      return;
    for (const m of list)
      if (fresh(m))
        h.onEEW(m);
  });
  return () => { closed = true; stops.forEach((s) => s()); };
}
// 震度速報 (ScalePrompt) は震源情報を含まない速報のため、地震履歴には載せない
export const isEarthquakeInfo = (q: Quake): boolean => q.issueType !== 'ScalePrompt';
export async function fetchRealHistory(limit: number): Promise<Quake[]> {
  try {
    const arr = await fetchJson(`${URL_P2P_HISTORY}?codes=551&limit=${Math.min(Math.max(limit, 1), 100)}`);
    return dedupeByOrigin((Array.isArray(arr) ? arr : []).map(parseQuake551).filter((q): q is Quake => q !== null).filter(isEarthquakeInfo)).slice(0, limit);
  }
  catch {
    recordApiError('P2P 地震履歴 取得失敗');
    return [];
  }
}
export function dedupeByOrigin(list: Quake[]): Quake[] {
  const out: Quake[] = [];
  for (const q of list) {
    const i = out.findIndex((o) => isSameQuake(o, q));
    if (i < 0)
      out.push(q);
    else
      out[i] = richerQuake(out[i], q);
  }
  return out;
}
const SAME_QUAKE_TIME_MS = 90000;
const SAME_QUAKE_DIST_KM = 50;
function isSameQuake(a: Quake, b: Quake): boolean {
  const ta = Date.parse(String(a.originTime).replace(/\//g, '-'));
  const tb = Date.parse(String(b.originTime).replace(/\//g, '-'));
  if (!Number.isFinite(ta) || !Number.isFinite(tb))
    return false;
  if (Math.abs(ta - tb) > SAME_QUAKE_TIME_MS)
    return false;
  if (hasEpicenter(a) && hasEpicenter(b)) {
    if (distanceKm(a.latitudeDeg, a.longitudeDeg, b.latitudeDeg, b.longitudeDeg) > SAME_QUAKE_DIST_KM)
      return false;
    if (Number.isFinite(a.mj) && Number.isFinite(b.mj) && Math.abs(a.mj - b.mj) > 0.3)
      return false;
    return true;
  }
  // 片方だけ震源が分かる場合 (震度速報=震源不明 と 地震情報=震源あり) は同じ地震とみなす
  if (hasEpicenter(a) !== hasEpicenter(b))
    return Math.abs(ta - tb) <= 30000;
  return a.epicenterName === b.epicenterName && Math.abs(ta - tb) <= 30000;
}
function hasEpicenter(q: Quake): boolean {
  return Number.isFinite(q.latitudeDeg) && Number.isFinite(q.longitudeDeg) && (q.latitudeDeg !== 0 || q.longitudeDeg !== 0);
}
function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}
function richerQuake(a: Quake, b: Quake): Quake {
  const score = (q: Quake) => (hasEpicenter(q) ? 1 : 0) + (Number.isFinite(q.mj) ? 1 : 0) + (Number.isFinite(q.depthKm) ? 1 : 0) + (q.maxIntensityLabel ? 1 : 0);
  return score(b) > score(a) ? b : a;
}
