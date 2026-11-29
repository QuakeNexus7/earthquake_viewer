import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import type { CSSProperties } from 'react';
import { MapView } from './components/MapView';
import type { QuakeOverlay } from './components/MapView';
import { SettingsPanel } from './components/SettingsPanel';
import { TsunamiPanel } from './components/TsunamiPanel';
import { LoadingScreen } from './components/LoadingScreen';
import { StartupNotice } from './components/StartupNotice';
import type { LoadStatus } from './components/LoadingScreen';
import { Icon } from './components/Icon';
import fitIcon from '../assets/images/ui/fullscreen_exit.svg';
import settingsIcon from '../assets/images/ui/settings.svg';
import { DEFAULT_ZOOM, JAPAN_CENTER, MAX_ZOOM, MIN_ZOOM, latLonToSvg, svgToLatLon } from './map/projection';
import { findPrefecture, loadAreaLevel } from './map/areaMap';
import type { Point } from './map/projection';
import { emitEEW, subscribeEEW } from './data/eewBus';
import { connectRealtime, dedupeByOrigin, fetchRealHistory } from './data/realSource';
import type { ConnStatus, SourceKey } from './data/realSource';
import { handleEEW } from './calc/eew';
import { VP_KMPS, VS_KMPS, WAVE_END_KM, waveRadiusKm } from './calc/psWave';
import { calcQuakeModel } from './calc/quakeModel';
import { minDistanceKmToPolyline } from './geo';
import { startKyoshin } from './data/kyoshinSource';
import { ShakeDetector } from './calc/shakeDetection';
import { prefectureOfStation } from './data/prefCodes';
import { usePage, Pager } from './components/Pager';
import type { ShakeDetectionSnapshot } from './calc/shakeDetection';
import { evaluateLevelMethod } from './calc/levelMethod';
import type { LevelMethodResult } from './calc/levelMethod';
import { calculatePlumForBoxes } from './calc/plum';
import { buildShakeBoxes, hasNewBox } from './calc/shakeGrid';
import type { ShakeBox } from './calc/shakeGrid';
import { KyoshinLegend } from './components/KyoshinLegend';
import type { KyoshinReading } from './calc/kyoshin';
import { INTENSITY_COLORS, TSUNAMI_COLORS, intensityLabel } from './constants/colors';
import { clampSetting, loadSettings, saveSettings } from './settings/settings';
import type { SettingKey, Settings } from './settings/settings';
import { enableAudio, playEEWSound, stopAllVoiceAudio } from './voice/voice';
import { playSound, stopAllSounds, type SoundId } from './voice/sounds';
import { scaleOfLabel } from './constants/colors';
import { getMetricsSnapshot, recordApiError, recordDataEvent, recordKyoshinFrame, recordProcessing, startMetrics } from './dev/metrics';
import type { MetricsSnapshot } from './dev/metrics';
import type { Quake, Station, TsunamiInfo } from './types/quake';
import './App.css';
type AppState = 1 | 2 | 3 | 4;
const STATE_NAMES: Record<number, string> = { 1: '蟷ｳ蟶ｸ譎・, 2: 'EEW逋ｺ蝣ｱ荳ｭ', 3: '謠ｺ繧後・豢･豕｢邯咏ｶ壻ｸｭ', 4: '隧ｳ邏ｰ繝ｻ螻･豁ｴ' };
const EEW_PHASE_SEC = 60;
const RETURN_TO_A_SEC = 120;
const f1 = (n: number) => (Number.isFinite(n) ? n.toFixed(1) : '-');
const fmtKm = (n: number) => (Number.isFinite(n) ? `${Math.round(n)}km` : '-');
const fmtHeight = (n: number) => (Number.isFinite(n) ? `${n.toFixed(1)}m` : '荳肴・');const pad = (n: number) => String(n).padStart(2, '0');
function fmtJst(ms: number, withDate: boolean) {
    const d = new Date(ms + 9 * 3600 * 1000);
    const t = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
    return withDate ? `${d.getUTCFullYear()}/${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())} ${t}` : t;
}
function App() {
    const [state, setState] = useState<AppState>(1);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [settings, setSettings] = useState<Settings>(() => loadSettings());
    const [dev, setDev] = useState<Record<string, boolean>>({});
    const [metrics, setMetrics] = useState<MetricsSnapshot | null>(null);
    const [audioOn, setAudioOn] = useState(false);
    const [zoom, setZoom] = useState(DEFAULT_ZOOM);
    const [center, setCenter] = useState<Point>(JAPAN_CENTER);
    const [fitToken, setFitToken] = useState(0);
    const [shakeFitToken, setShakeFitToken] = useState(0);
    const [homeToken, setHomeToken] = useState(0);
    const [liveQuake, setLiveQuake] = useState<Quake | null>(null);
    const [selected, setSelected] = useState<Quake | null>(null);
    const [tsunami, setTsunami] = useState<TsunamiInfo | null>(null);
    const tsunamiRef = useRef<TsunamiInfo | null>(null);
    tsunamiRef.current = tsunami;
    const tsuSuppressReleaseRef = useRef(false);
    const kyoshinOn = true;
    const [conn, setConn] = useState<Partial<Record<SourceKey, {
        status: ConnStatus;
        at: number | null;
    }>>>({});
    const [wall, setWall] = useState(() => Date.now());
    const [kyoshin, setKyoshin] = useState<{
        readings: KyoshinReading[];
        at: number | null;
        ok: boolean;
    }>({ readings: [], at: null, ok: true });
    const [shakeDetection, setShakeDetection] = useState<ShakeDetectionSnapshot>({
        detected: false, activeStations: [], newlyTriggered: [], startedAtMs: null,
    });
    const [levelMethod, setLevelMethod] = useState<LevelMethodResult>({
        exactStations: [], proxyStations: [], triggered: false, basis: 'none',
    });
    const [showAllPoints, setShowAllPoints] = useState<boolean>(() => {
        try {
            return localStorage.getItem('quake-app-show-all-points') !== 'off';
        }
        catch {
            return true;
        }
    });
    const [history, setHistory] = useState<Quake[]>([]);
    const [quakeInfoFocus, setQuakeInfoFocus] = useState<{ token: number; lat: number; lon: number; mj: number } | null>(null);
    const [eewAt, setEewAt] = useState<number | null>(null);
    const [now, setNow] = useState(() => performance.now());
    const [quakeStatus, setQuakeStatus] = useState<LoadStatus>('loading');
    const [stationStatus, setStationStatus] = useState<LoadStatus>('loading');
    const [mapStatus, setMapStatus] = useState<LoadStatus>('loading');
    const settingsRef = useRef(settings);
    settingsRef.current = settings;
    const audioOnRef = useRef(audioOn);
    audioOnRef.current = audioOn;
    const eewMemos = useRef(new Map<string, number>());
    const eewListRef = useRef<Quake[]>([]);
    const liveRef = useRef<Quake | null>(null);
    const eewTombstones = useRef(new Map<string, {
        serial: number;
        at: number;
        cancelled: boolean;
    }>());
    const eewSoundGen = useRef(0);
    const eewSoundIdRef = useRef<string | null>(null);
    const [eewEvents, setEewEvents] = useState<Quake[]>([]);
    const eewSorted = [...eewEvents].sort((a, b) => (b.maxIntensityValue ?? 0) - (a.maxIntensityValue ?? 0));
    const eewPage = usePage(eewEvents.length, 10000);
    const shakeDetector = useRef(new ShakeDetector());
    const rawBoxes = useMemo(() => {
        if (!kyoshinOn)
            return [];
        const levelCodes = new Set([...levelMethod.exactStations, ...levelMethod.proxyStations].map((r) => r.code));
        return buildShakeBoxes(shakeDetection.activeStations, levelCodes);
    }, [kyoshinOn, shakeDetection, levelMethod]);
    const plumBoxes = useMemo(() => (shakeDetection.detected ? calculatePlumForBoxes(kyoshin.readings, rawBoxes) : []), [shakeDetection.detected, kyoshin.readings, rawBoxes]);
    const prevBoxesRef = useRef<ShakeBox[]>([]);
    useEffect(() => {
        const prev = prevBoxesRef.current;
        prevBoxesRef.current = rawBoxes;
        if (!kyoshinOn || rawBoxes.length === 0 || !hasNewBox(prev, rawBoxes))
            return;
        if (settingsRef.current.autoZoomMode !== '閾ｪ蜍・ || state === 2 || state === 3)
            return;
        setShakeFitToken((t) => t + 1);
    }, [rawBoxes]);
    const shakeBoxes = useMemo(() => {
        const byId = new Map(plumBoxes.map((p) => [p.boxId, p.intensityValue]));
        return rawBoxes.map((b) => ({ ...b, plumValue: byId.get(b.id) }));
    }, [rawBoxes, plumBoxes]);
    const plumMax = plumBoxes.reduce((m, p) => Math.max(m, p.intensityValue), -Infinity);
    const localDetectedQuake = useMemo<Quake | null>(() => {
        if (!kyoshinOn || !shakeDetection.detected || shakeDetection.activeStations.length === 0)
            return null;
        const first = shakeDetection.activeStations[0];
        const method = levelMethod.triggered ? 'level' : plumBoxes.length > 0 ? 'plum' : 'unknown';
        const value = Number.isFinite(plumMax) ? plumMax : NaN;
        return {
            id: `local-${shakeDetection.startedAtMs ?? first.triggeredAtMs}`,
            eventId: `local-${shakeDetection.startedAtMs ?? first.triggeredAtMs}`,
            originTime: new Date(shakeDetection.startedAtMs ?? first.triggeredAtMs).toISOString(),
            epicenterName: '蠑ｷ髴・Δ繝九ち繝ｼ縺ｧ謠ｺ繧後ｒ讀懃衍',
            latitudeDeg: NaN, longitudeDeg: NaN, depthKm: NaN, mj: NaN, mw: NaN,
            maxIntensityLabel: Number.isFinite(value) ? intensityLabel(value) : '-',
            maxIntensityValue: Number.isFinite(value) ? value : undefined,
            tsunamiLabel: '', tsunamiHeightM: NaN, tsunamiCoastName: '',
            source: 'real', hasHypocenter: false, method,
        };
    }, [kyoshinOn, shakeDetection, levelMethod.triggered, plumBoxes.length, plumMax]);
    const [focusEventId, setFocusEventId] = useState<string | null>(null);
    const focusedQuake = focusEventId ? eewEvents.find((e) => e.eventId === focusEventId) ?? null : null;
    const baseQuake = state === 4 && selected ? selected : (focusedQuake ?? liveQuake ?? localDetectedQuake);
    const quake = baseQuake;
    const quakeAnnRef = useRef(new Map<string, {
        soundTypes: Set<string>;
    }>());
    const lastQuakeInfoRef = useRef(0);
    const announceQuake = (q: Quake) => {
        const s = settingsRef.current;
        lastQuakeInfoRef.current = Date.now();
        const key = `quake:${q.originTime}:${q.epicenterName}`;
        const st = quakeAnnRef.current.get(key) ?? { soundTypes: new Set<string>() };
        if (audioOnRef.current && s.soundEffects && q.issueType && !st.soundTypes.has(q.issueType)) {
            const soundByType: Record<string, SoundId> = {
                ScalePrompt: 'quake-info',
                Destination: 'hypocenter',
                ScaleAndDestination: 'quake-detail',
                DetailScale: 'area-scale',
            };
            const sid = soundByType[q.issueType];
            if (sid) {
                void playSound(sid);
                st.soundTypes.add(q.issueType);
            }
        }
        quakeAnnRef.current.set(key, st);
        if (quakeAnnRef.current.size > 100) {
            const oldest = quakeAnnRef.current.keys().next().value;
            if (oldest)
                quakeAnnRef.current.delete(oldest);
        }
    };
    const changeSetting = (key: SettingKey, value: number | string | boolean) => {
        if (typeof value === 'number' && !Number.isFinite(value))
            return;
        const next = { ...settingsRef.current, [key]: clampSetting(key, value) } as Settings;
        saveSettings(next);
        setSettings(next);
    };
    const [noticeOpen, setNoticeOpen] = useState(false);    useEffect(() => {
        setState(1);
        setEewAt(null);
        setSelected(null);
        setLiveQuake(null);
        setTsunami(null);
        setConn({});
        eewMemos.current.clear();
        eewListRef.current = [];
        liveRef.current = null;
        setEewEvents([]);
        eewTombstones.current.clear();
        eewSoundGen.current++;
        setStationStatus('done');
        return connectRealtime({
            onEEW: emitEEW,
            onQuake: (q) => { recordDataEvent('蝨ｰ髴・ュ蝣ｱ', Date.now()); setHistory((prev) => dedupeByOrigin([q, ...prev]).slice(0, settingsRef.current.historyKeepCount)); announceQuake(q); setQuakeInfoFocus((p) => ({ token: (p?.token ?? 0) + 1, lat: q.latitudeDeg, lon: q.longitudeDeg, mj: q.mj })); },
            onTsunami: (t) => { if (t)
                recordDataEvent('豢･豕｢諠・ｱ', Date.now()); setTsunami(t); },
            onStatus: (key, status, at) => setConn((prev) => ({ ...prev, [key]: { status, at: at ?? prev[key]?.at ?? null } })),
        }, () => settingsRef.current.reconnectSec);
    }, []);
    useEffect(() => {
        if (state !== 1 || liveQuake || localDetectedQuake)
            return;
        const last = history[0];
        if (!last)
            return;
        setSelected(last);
        setState(4);
    }, [state, liveQuake, localDetectedQuake, history[0]?.id]);
    useEffect(() => {
        let alive = true;
        fetchRealHistory(settings.historyKeepCount).then((h) => {
            if (alive) {
                setHistory(h);
                setQuakeStatus(h.length > 0 ? 'done' : 'failed');
            }
        });
        return () => { alive = false; };
    }, [settings.historyKeepCount]);
    const kyoshinLastFrameRef = useRef(-Infinity);
    const processKyoshinFrame = (readings: KyoshinReading[], at: number) => {
        if (at <= kyoshinLastFrameRef.current)
            return;
        const t0 = performance.now();
        const gapFrames = Number.isFinite(kyoshinLastFrameRef.current) ? Math.max(0, Math.round((at - kyoshinLastFrameRef.current) / 1000) - 1) : 0;
        kyoshinLastFrameRef.current = at;
        const detected = shakeDetector.current.update(readings, at);
        const level = evaluateLevelMethod(detected.activeStations);
        setKyoshin({ readings, at, ok: true });
        setShakeDetection(detected);
        setLevelMethod(level);
        recordDataEvent('蠑ｷ髴・Δ繝九ち繝ｼ', Date.now(), false);
        recordKyoshinFrame(at, Date.now(), gapFrames);
        recordProcessing(performance.now() - t0);
    };
    useEffect(() => {
        return startKyoshin({
            onFrame: (readings, at) => processKyoshinFrame(readings, at),
            onFail: () => { recordApiError('蠑ｷ髴・Δ繝九ち繝ｼ蜿門ｾ・); setKyoshin((p) => ({ ...p, ok: false })); },
            getIntervalMs: () => settingsRef.current.kyoshinUpdateSec * 1000,
        });
    }, []);
    useEffect(() => subscribeEEW((msg) => {
        const id = msg.payload?.eventId ?? msg.eventId ?? '';
        const tomb = eewTombstones.current.get(id);
        if (tomb && !msg.isCancel) {
            if (tomb.cancelled)
                return;
            if (msg.reportNumber <= tomb.serial)
                return;
            eewTombstones.current.delete(id);
        }
        const last = eewMemos.current.get(id);
        const r = handleEEW(msg, id && last !== undefined ? { eventId: id, serial: last } : null);
        if (!r)
            return;
        recordDataEvent(r.action === '蜑企勁' ? 'EEW蜿匁ｶ・ : 'EEW', Date.now());
        if (r.action === '蜑企勁') {
            const cur = liveRef.current;
            const known = cur?.eventId === id || eewListRef.current.some((x) => x.eventId === id);
            if (!known)
                return;
            if (eewSoundIdRef.current === id)
                eewSoundGen.current++;
            if (audioOnRef.current && settingsRef.current.soundEffects)
                void playSound('cancel');
            eewTombstones.current.set(id, { serial: msg.reportNumber, at: Date.now(), cancelled: true });
            eewMemos.current.delete(id);
            const rest = eewListRef.current.filter((x) => x.eventId !== id);
            eewListRef.current = rest;
            setEewEvents(rest);
            if (cur && cur.eventId !== id)
                return;
            const next = rest[0] ?? null;
            liveRef.current = next;
            setLiveQuake(next);
            setSelected(null);
            if (next === null) {
                setEewAt(null);
                setState(1);
                setHomeToken((t) => t + 1);
            }
            return;
        }
        if (!msg.payload)
            return;
        const q = { ...msg.payload, reportNumber: msg.reportNumber };
        eewMemos.current.set(q.eventId ?? '', msg.reportNumber);
        const list = [q, ...eewListRef.current.filter((x) => x.eventId !== q.eventId)];
        eewListRef.current = list;
        setEewEvents(list);
        liveRef.current = q;
        setLiveQuake(q);
        setSelected(null);
        setState(2);
        if (r.action !== '譖ｴ譁ｰ' && settingsRef.current.autoZoomMode === '閾ｪ蜍・)
            setFitToken((t) => t + 1);
        const s = settingsRef.current;
        if (r.action === '譖ｴ譁ｰ') {
            if (audioOnRef.current && s.soundEffects)
                void playSound(msg.isFinal ? 'eew-final' : 'eew-update');
            return;
        }
        if (!audioOnRef.current)
            return;
        const sound = !q.isForecast || s.eewForecastSound;
        const toneOn = s.soundEffects && (q.isForecast ? s.eewForecastSound : s.eewWarningSound);
        const toneId: SoundId = q.isForecast
            ? (scaleOfLabel(q.maxIntensityLabel) >= 30 ? 'eew-f3' : 'eew-f0')
            : 'eew-warn';
        const finalOn = s.soundEffects && msg.isFinal === true;
        if (sound && s.eewWarningSound) {
            const gen = ++eewSoundGen.current;
            eewSoundIdRef.current = id;
            const alive = () => eewSoundGen.current === gen;
            void (async () => {
                if (toneOn)
                    await playSound(toneId);
                if (!alive())
                    return;
                if (finalOn)
                    await playSound('eew-final');
                if (!alive())
                    return;
                await playEEWSound(q.epicenterName ?? '', 1);
            })();
        }
        else if (toneOn || finalOn) {
            const gen = ++eewSoundGen.current;
            eewSoundIdRef.current = id;
            const alive = () => eewSoundGen.current === gen;
            void (async () => {
                if (toneOn)
                    await playSound(toneId);
                if (!alive())
                    return;
                if (finalOn)
                    await playSound('eew-final');
            })();
        }
    }), []);
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape')
            setSettingsOpen(false); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);
    const running = state === 2 || state === 3;
    useEffect(() => {
        if (!running)
            return;
        const id = window.setInterval(() => { setNow(performance.now()); setWall(Date.now()); }, 100);
        return () => window.clearInterval(id);
    }, [running]);
    useEffect(() => {
        const id = window.setInterval(() => setWall(Date.now()), 500);
        return () => window.clearInterval(id);
    }, []);
    const elapsed = (state === 2 || state === 3) && baseQuake
        ? (wall - Date.parse(baseQuake.originTime)) / 1000
        : liveQuake
            ? (wall - Date.parse(liveQuake.originTime)) / 1000
            : eewAt === null ? null : (now - eewAt) / 1000;
    const tsu: TsunamiInfo | null = tsunami;
    const hasTsunami = tsu !== null && tsu.label !== '豢･豕｢縺ｮ蠢・・縺ｪ縺・;
    useEffect(() => {
        if (state === 2 && elapsed !== null && elapsed >= EEW_PHASE_SEC)
            setState(3);
    }, [state, elapsed]);
    useEffect(() => {
        if (state === 3 && !hasTsunami && elapsed !== null && elapsed - EEW_PHASE_SEC >= RETURN_TO_A_SEC) {
            const done = liveRef.current;
            if (done?.eventId) {
                eewTombstones.current.set(done.eventId, { serial: eewMemos.current.get(done.eventId) ?? done.reportNumber ?? 0, at: Date.now(), cancelled: false });
                eewMemos.current.delete(done.eventId);
                const rest = eewListRef.current.filter((x) => x.eventId !== done.eventId);
                eewListRef.current = rest;
                setEewEvents(rest);
                const next = rest[0] ?? null;
                liveRef.current = next;
                setLiveQuake(next);
                if (next) {
                    setState(2);
                    return;
                }
            }
            setState(1);
            setEewAt(null);
            setHomeToken((t) => t + 1);
        }
    }, [state, hasTsunami, elapsed]);
    useEffect(() => {
        const t = window.setInterval(() => {
            const nowMs = Date.now();
            const keep = eewListRef.current.filter((x) => x.eventId === liveRef.current?.eventId || nowMs - Date.parse(x.originTime) < 30 * 60 * 1000);
            if (keep.length !== eewListRef.current.length) {
                for (const x of eewListRef.current) {
                    if (!keep.includes(x) && x.eventId) {
                        eewTombstones.current.set(x.eventId, { serial: eewMemos.current.get(x.eventId) ?? x.reportNumber ?? 0, at: nowMs, cancelled: false });
                        eewMemos.current.delete(x.eventId);
                    }
                }
                eewListRef.current = keep;
                setEewEvents(keep);
            }
            for (const [k, v] of eewTombstones.current)
                if (nowMs - v.at > 30 * 60 * 1000)
                    eewTombstones.current.delete(k);
        }, 60000);
        return () => window.clearInterval(t);
    }, []);
    const TSU_LABEL_RANK: Record<string, number> = {
        '螟ｧ豢･豕｢隴ｦ蝣ｱ 逋ｺ陦ｨ': 3, '豢･豕｢隴ｦ蝣ｱ 逋ｺ陦ｨ': 2, '豢･豕｢豕ｨ諢丞ｱ 逋ｺ陦ｨ': 1, '豢･豕｢莠亥ｱ': 0, '豢･豕｢縺ｮ蠢・・縺ｪ縺・: 0,
    };
    const prevTsuRef = useRef<{
        rank: number;
        topName: string;
    } | null>(null);
    const prevTsuPresentRef = useRef(false);
    useEffect(() => {
        const rank = tsu ? (TSU_LABEL_RANK[tsu.label] ?? 0) : 0;
        const topName = tsu?.zones?.[0]?.name ?? tsu?.coastName ?? '';
        const prev = prevTsuRef.current;
        const prevRank = prev?.rank ?? 0;
        const transition = rank >= 1 && prevRank === 0 ? 'announce'
            : rank >= 1 && rank > prevRank ? 'raise'
                : rank >= 1 && rank < prevRank ? 'lower'
                    : prevRank >= 1 && rank === 0 && !tsuSuppressReleaseRef.current ? 'release'
                        : null;
        const isMajorAlert = (transition === 'announce' || transition === 'raise') && rank >= 2;
        if (audioOn && isMajorAlert) {
            stopAllVoiceAudio();
            stopAllSounds();
            if (settingsRef.current.soundEffects) {
                void playSound(rank >= 3 ? 'tsunami-major' : 'tsunami-signal');
            }
        }
        else if (audioOn && transition && settingsRef.current.soundEffects) {
            if (transition === 'announce' || transition === 'raise') {
                void playSound('tsunami-advisory');
            }
            else if (transition === 'release') {
                void playSound('tsunami-clear');
            }
        }
        if (audioOn && rank === 0 && tsu?.label === '豢･豕｢莠亥ｱ' && !prevTsuPresentRef.current && settingsRef.current.soundEffects) {
            void playSound('tsunami-advisory');
        }
        prevTsuPresentRef.current = tsu != null;
        prevTsuRef.current = rank > 0 ? { rank, topName } : null;
        tsuSuppressReleaseRef.current = false;
    }, [tsu, audioOn]);
    const layoutB = state === 2;
    const tsunamiShown = hasTsunami;
    const showQuake = (state !== 1 && quake !== null) || (state === 1 && liveQuake === null && localDetectedQuake !== null);
    const liveStations = kyoshin.readings
        .filter((r) => r.value >= 0.5)
        .map((r) => ({ code: r.code, name: r.name, peakValue: r.value }));
    const kyoshinDots = useMemo(() => {
        if (!kyoshinOn)
            return [];
        const limit = settings.renderLimitCount > 0 ? settings.renderLimitCount : Infinity;
        const calm = showAllPoints ? kyoshin.readings.filter((r) => r.value < 0.5) : [];
        const active = kyoshin.readings.filter((r) => r.value >= 0.5).sort((a, b) => b.value - a.value).slice(0, limit).reverse();
        return [...calm, ...active].map((r) => ({ id: r.code, latitudeDeg: r.lat, longitudeDeg: r.lon, value: r.value }));
    }, [kyoshin.readings, showAllPoints, kyoshinOn, settings.renderLimitCount]);
    const kyoshinMax = kyoshin.readings.reduce((m, r) => Math.max(m, r.value), -Infinity);
    const [areaCenters, setAreaCenters] = useState<{
        name: string;
        lat: number;
        lon: number;
    }[]>([]);
    useEffect(() => {
        let alive = true;
        loadAreaLevel(0).then((fs) => {
            if (!alive)
                return;
            setAreaCenters(fs.map((f) => {
                const ll = svgToLatLon((f.b[0] + f.b[2]) / 2, (f.b[1] + f.b[3]) / 2);
                return { name: f.name, lat: ll.lat, lon: ll.lon };
            }));
        }).catch(() => { });
        return () => { alive = false; };
    }, []);
    const forecastAreas = useMemo(() => {
        if (!quake || (state !== 2 && state !== 3) || !quake.hasHypocenter)
            return undefined;
        if (quake.forecastAreas && Object.keys(quake.forecastAreas).length > 0)
            return quake.forecastAreas;
        if (!Number.isFinite(quake.mj) || !Number.isFinite(quake.depthKm) || areaCenters.length === 0)
            return undefined;
        const announced = Number.isFinite(quake.maxIntensityValue) ? (quake.maxIntensityValue as number) : scaleOfLabel(quake.maxIntensityLabel) / 10;
        if (!(announced > 0))
            return undefined;
        const useLine = quake.faultLine !== undefined && quake.faultLine.length > 1 && quake.modelMj !== undefined;
        const m = useLine ? (quake.modelMj as number) : Math.min(quake.mj, 8.5);
        const raw: {
            name: string;
            v: number;
        }[] = [];
        let peak = 0;
        for (const a of areaCenters) {
            const dist = useLine
                ? minDistanceKmToPolyline(a.lat, a.lon, quake.faultLine as [
                    number,
                    number
                ][])
                : Math.sqrt(((a.lat - quake.latitudeDeg) * 111.19) ** 2 + ((a.lon - quake.longitudeDeg) * 111.19 * Math.cos((quake.latitudeDeg * Math.PI) / 180)) ** 2);
            const lKm = Math.sqrt(dist * dist + quake.depthKm * quake.depthKm);
            const v = calcQuakeModel(m, lKm, 250).intensityValue;
            raw.push({ name: a.name, v });
            if (v > peak)
                peak = v;
        }
        if (peak <= 0)
            return undefined;
        const k = announced / peak;
        const out: Record<string, number> = {};
        for (const r of raw) {
            const v = Math.min(r.v * k, announced);
            const scale = v >= 6.5 ? 70 : v >= 6 ? 60 : v >= 5.5 ? 55 : v >= 5 ? 50 : v >= 4.5 ? 45 : v >= 3.5 ? 40 : v >= 2.5 ? 30 : v >= 1.5 ? 20 : v >= 0.5 ? 10 : 0;
            if (scale > 0)
                out[r.name] = scale;
        }
        return Object.keys(out).length > 0 ? out : undefined;
    }, [quake, state, areaCenters]);
    const detectTierRef = useRef(0);
    useEffect(() => {
        const tier = kyoshinMax >= 5 ? 2 : kyoshinMax >= 2 ? 1 : 0;
        if (tier === 0) {
            if (kyoshinMax < 1)
                detectTierRef.current = 0;
            return;
        }
        if (tier > detectTierRef.current) {
            detectTierRef.current = tier;
            if (audioOnRef.current && settingsRef.current.soundEffects && Date.now() - lastQuakeInfoRef.current > 90000) {
                void playSound(tier >= 2 ? 'detect-strong' : 'detect-weak');
            }
        }
    }, [kyoshinMax]);
    const tsunamiColor = tsu ? TSUNAMI_COLORS[tsu.label] : null;
    const maxColor = quake ? INTENSITY_COLORS[quake.maxIntensityLabel ?? '-'] : null;
    const waveStep = settings.waveDrawUpdateSec > 0 ? settings.waveDrawUpdateSec : 0.016;
    const endWave = (r: number | null) => (r !== null && r > WAVE_END_KM ? null : r);
    const overlayOf = (lat: number, lon: number, depth: number, elapsedSec: number | null, stationList: Station[], faultLine?: [
        number,
        number
    ][], id?: string, maxIntensityValue?: number): QuakeOverlay => {
        const tq = elapsedSec === null ? null : Math.floor(elapsedSec / waveStep) * waveStep;
        const sRaw = tq === null ? null : waveRadiusKm(VS_KMPS, tq, depth);
        return {
            id, maxIntensityValue,
            latDeg: lat, lonDeg: lon,
            pRadiusKm: tq === null ? null : endWave(waveRadiusKm(VP_KMPS, tq, depth)),
            sRadiusKm: endWave(sRaw),
            stations: stationList, faultLine, elapsedSec: tq,
            wavesEnded: sRaw !== null && sRaw > WAVE_END_KM,
        };
    };
    const overlays: QuakeOverlay[] = [];
    if (showQuake && quake && quake.hasHypocenter !== false) {
        overlays.push(overlayOf(quake.latitudeDeg, quake.longitudeDeg, quake.depthKm, state === 4 ? null : elapsed, [], quake.faultLine, quake.eventId ?? quake.id, quake.maxIntensityValue));
    }
    if (state !== 4) {
        for (const e of eewEvents) {
            if (e.eventId === quake?.eventId || e.hasHypocenter === false || e.source !== 'real')
                continue;
            overlays.push(overlayOf(e.latitudeDeg, e.longitudeDeg, e.depthKm, (wall - Date.parse(e.originTime)) / 1000, [], e.faultLine, e.eventId, e.maxIntensityValue));
        }
    }
    const [eewPrefs, setEewPrefs] = useState<string[]>([]);
    useEffect(() => {
        if (state !== 2 && state !== 3) {
            setEewPrefs([]);
            return;
        }
        const targets = eewEvents.filter((e) => e.hasHypocenter !== false && Number.isFinite(e.latitudeDeg) && Number.isFinite(e.longitudeDeg));
        if (targets.length === 0) {
            setEewPrefs([]);
            return;
        }
        let alive = true;
        void Promise.all(targets.map((e) => findPrefecture(e.latitudeDeg, e.longitudeDeg, latLonToSvg).catch(() => null))).then((prefs) => {
            if (alive)
                setEewPrefs([...new Set(prefs.filter((p): p is string => !!p))]);
        });
        return () => { alive = false; };
    }, [eewEvents, state]);

    

    

    useEffect(() => {
        const SEQ = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
        const buf: string[] = [];
        const onKey = (e: KeyboardEvent) => {
            const tag = (e.target as HTMLElement | null)?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT')
                return;
            buf.push(e.key.length === 1 ? e.key.toLowerCase() : e.key);
            if (buf.length > SEQ.length)
                buf.shift();
            if (buf.length === SEQ.length && SEQ.every((k, i) => buf[i] === k)) {
                buf.length = 0;
                void 0;
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    

    

    

    

    

    

    

    

    

    

    

    

    

    

    

    

    

    

    

    

    

    
    
    const zoomIn = () => setZoom((z) => Math.min(z + 0.5, MAX_ZOOM));
    const zoomOut = () => setZoom((z) => Math.max(z - 0.5, MIN_ZOOM));
    const resetView = () => {
        if (state === 2 || state === 3) {
            setFitToken((t) => t + 1);
            return;
        }
        setZoom(DEFAULT_ZOOM);
        setCenter(JAPAN_CENTER);
    };
    const banner = (() => {
        if (state === 1 && localDetectedQuake && liveQuake === null) {
            const facts: string[][] = [
                ['譁ｹ蠑・, '謠ｺ繧梧､懃衍'],
                ['蛻､螳・, levelMethod.triggered
                        ? (levelMethod.basis === '100gal' ? '繝ｬ繝吶Ν豕包ｼ・00gal・・ : '繝ｬ繝吶Ν豕慕嶌蠖難ｼ磯怫蠎ｦ謠帷ｮ暦ｼ・)
                        : plumBoxes.length > 0 ? 'PLUM豕包ｼ育ｰ｡譏難ｼ・ : '-'],
                ['讀懃衍隕ｳ貂ｬ轤ｹ', `${shakeDetection.activeStations.length}轤ｹ`],
            ];
            if (Number.isFinite(plumMax))
                facts.push(['PLUM莠域ｸｬ・域怙螟ｧ・・, `謨ｰ蛟､髴・ｺｦ ${f1(plumMax)}`]);
            return { text: '謠ｺ繧後ｒ讀懃衍', facts, bg: undefined, fg: undefined };
        }
        if ((state === 2 || state === 3) && quake) {
            const multi = eewEvents.length > 1 && eewSorted.length > 0;
            const idx = multi ? eewPage % eewSorted.length : 0;
            const q = multi ? eewSorted[idx] : quake;
            const facts: string[][] = [];
            if (q.hasHypocenter !== false) {
                facts.push(['髴・､ｮ', q.epicenterName], ['隕乗ｨ｡', `Mj ${f1(q.mj)}`], ['豺ｱ縺・, fmtKm(q.depthKm)]);
            }
            else {
                facts.push(['譁ｹ蠑・, q.method === 'plum' ? 'PLUM豕・ : q.method === 'level' ? '繝ｬ繝吶Ν豕・ : '髴・ｺ占ｦ∫ｴ譛ｪ遒ｺ螳・]);
            }
            if (q.maxIntensityLabel && q.maxIntensityLabel !== '-')
                facts.push(['譛螟ｧ莠域ｸｬ髴・ｺｦ', q.maxIntensityLabel]);
            if (q.isForecast !== undefined)
                facts.push(['遞ｮ蛻･', q.isForecast ? '莠亥ｱ' : '隴ｦ蝣ｱ']);
            if (multi)
                facts.push(['蜷梧凾逋ｺ蝣ｱ', `${eewEvents.length}髴・ｺ秦]);
            return {
                text: (quake.method === 'plum' ? '邱頑･蝨ｰ髴・溷ｱ・・LUM豕包ｼ・ : quake.method === 'level' ? '邱頑･蝨ｰ髴・溷ｱ・医Ξ繝吶Ν豕包ｼ・ : '邱頑･蝨ｰ髴・溷ｱ') ,
                facts, bg: maxColor?.bg ?? 'var(--accent)', fg: maxColor?.fg ?? 'var(--bg)',
                pager: multi ? { index: idx, count: eewSorted.length } : undefined,
            };
        }
        if (tsunamiShown && tsu && tsunamiColor)
            return { text: tsu.label, facts: [['莠域Φ鬮倥＆', fmtHeight(tsu.heightM)]], bg: tsunamiColor.bg, fg: tsunamiColor.fg };
        return { text: '蝨ｰ髴・ュ蝣ｱ縺ｪ縺・, facts: [], bg: undefined, fg: undefined };
    })();
    const connKeys: SourceKey[] = ['eew', 'tsunami', 'p2p'];
    const openCount = connKeys.filter((k) => conn[k]?.status === 'open').length;
    const lastAt = Math.max(0, ...connKeys.map((k) => conn[k]?.at ?? 0));
    const connText = `驟堺ｿ｡ ${openCount}/${connKeys.length} 謗･邯・{lastAt ? ` ${fmtJst(lastAt, false)}` : ''}`;
    const loading = [quakeStatus, stationStatus, mapStatus].some((s) => s === 'loading');
    const devOn = Object.entries(dev).filter(([, on]) => on).map(([name]) => name);
    const anyDevOn = devOn.length > 0;
    useEffect(() => {
        if (!anyDevOn) {
            setMetrics(null);
            return;
        }
        const stop = startMetrics();
        setMetrics(getMetricsSnapshot());
        const id = window.setInterval(() => setMetrics(getMetricsSnapshot()), 1000);
        return () => { window.clearInterval(id); stop(); };
    }, [anyDevOn]);
    const devValue = (name: string): string => {
        const m = metrics;
        if (!m)
            return '險域ｸｬ髢句ｧ倶ｸｭ窶ｦ';
        switch (name) {
            case '繝・・繧ｿ驕・ｻｶ縺ｮ逶｣隕・: return m.kyoshinLagSec === null ? '蜿嶺ｿ｡蠕・■' : `${m.kyoshinLagSec.toFixed(1)}遘抵ｼ亥ｼｷ髴・Δ繝九ち繝ｼ・荏;
            case '繝・・繧ｿ謳榊､ｱ讀懃衍': return `谺關ｽ ${m.lostFrames}繝輔Ξ繝ｼ繝`;
            case '譖ｴ譁ｰ繧ｿ繧､繝繧｢繧ｦ繝・: {
                if (m.lastUpdateAtMs === null)
                    return '蜿嶺ｿ｡蠕・■';
                const age = Math.max(0, (Date.now() - m.lastUpdateAtMs) / 1000);
                return age <= 15 ? `豁｣蟶ｸ・域怙邨よ峩譁ｰ ${age.toFixed(0)}遘貞燕・荏 : `繧ｿ繧､繝繧｢繧ｦ繝育桝縺・ｼ・{age.toFixed(0)}遘呈峩譁ｰ縺ｪ縺暦ｼ荏;
            }
            case '繝・・繧ｿ蜆ｪ蜈亥ｺｦ險ｭ螳・: return 'EEW > 謠ｺ繧梧､懃衍 > 螻･豁ｴ驕ｸ謚橸ｼ郁｡ｨ遉ｺ縺ｮ蜆ｪ蜈磯・ｽ搾ｼ・;
            case '繝ｪ繧｢繝ｫ繧ｿ繧､繝雋闕ｷ繝｢繝九ち繝ｼ': {
                const load = m.frameAvgMs <= 20 ? '菴・ : m.frameAvgMs <= 40 ? '荳ｭ' : '鬮・;
                return `雋闕ｷ ${load}・医ヵ繝ｬ繝ｼ繝蟷ｳ蝮・${m.frameAvgMs.toFixed(1)}ms / ${m.fps.toFixed(0)}fps・荏;
            }
            case '繝代ヵ繧ｩ繝ｼ繝槭Φ繧ｹ邨ｱ險・: return `蟷ｳ蝮・${m.avgFps.toFixed(0)}fps / 蜿嶺ｿ｡ ${m.totalEvents}莉ｶ / 繧ｨ繝ｩ繝ｼ ${m.jsErrors + m.apiErrors}莉ｶ`;
            case 'JavaScript繧ｨ繝ｩ繝ｼ讀懃衍': return m.jsErrors === 0 ? '0莉ｶ' : `${m.jsErrors}莉ｶ・域怙邨・ ${m.lastJsError ?? ''}・荏;
            case 'API繧ｨ繝ｩ繝ｼ讀懃衍': return m.apiErrors === 0 ? '0莉ｶ' : `${m.apiErrors}莉ｶ・域怙邨・ ${m.lastApiError ?? ''}・荏;
            case 'WebSocket謗･邯夂憾諷・: return connText;
            case 'FPS菴惹ｸ句ｱ･豁ｴ': return m.fpsDrops === 0 ? '菴惹ｸ九↑縺・ : `${m.fpsDrops}蝗橸ｼ域怙菴・${m.minFps?.toFixed(0) ?? '-'}fps・荏;
            case '繝・・繧ｿ蜿嶺ｿ｡螻･豁ｴ': return m.history.length === 0 ? '縺ｪ縺・ : m.history.slice(0, 3).map((h) => `${fmtJst(h.atMs, false)} ${h.kind}`).join(' / ');
            case '謠冗判蜃ｦ逅・凾髢・: return `蟷ｳ蝮・俣髫・${m.frameAvgMs.toFixed(1)}ms / 譛螟ｧ ${m.frameMaxMs.toFixed(0)}ms`;
            case '繝｡繝｢繝ｪ謗ｨ遘ｻ': return m.memMB === null ? '髱槫ｯｾ蠢懶ｼ・erformance.memory縺ｪ縺暦ｼ・ : `${m.memMB.toFixed(0)}MB・域怙蟆・${m.memMinMB?.toFixed(0) ?? '-'} / 譛螟ｧ ${m.memMaxMB?.toFixed(0) ?? '-'}・荏;
            case '譛邨よ峩譁ｰ譎ょ綾': return m.lastUpdateAtMs === null ? '窶・ : fmtJst(m.lastUpdateAtMs, true);
            case '蜃ｦ逅・凾髢楢ｨ域ｸｬ': return m.procLastMs === null ? '譛ｪ蜃ｦ逅・ : `譛邨・${m.procLastMs.toFixed(1)}ms / 蟷ｳ蝮・${m.procAvgMs.toFixed(1)}ms / 譛螟ｧ ${m.procMaxMs.toFixed(1)}ms`;
            default: return '窶・;
        }
    };
    return (<div className={`app${layoutB ? ' eew' : ''}${banner.bg ? ' alert' : ''}${devOn.length > 0 ? ' dev-open' : ''}`} style={banner.bg ? ({ '--level': banner.bg } as CSSProperties) : undefined}>
      {noticeOpen && <StartupNotice onClose={() => setNoticeOpen(false)}/>}
      <header className="header">
        <div className="app-title">蝨ｰ髴・ュ蝣ｱ</div>
        {state !== 4 && <span className="state-chip">{state === 1 && localDetectedQuake && liveQuake === null ? '謠ｺ繧梧､懃衍荳ｭ' : STATE_NAMES[state]}</span>}
        <div className="spacer"/>
        <button type="button" className={`pill${showAllPoints ? ' on' : ''}`} aria-pressed={showAllPoints} onClick={() => {
            const n = !showAllPoints;
            setShowAllPoints(n);
            try {
                localStorage.setItem('quake-app-show-all-points', n ? 'on' : 'off');
            }
            catch { }
        }}>
          蜈ｨ隕ｳ貂ｬ轤ｹ {showAllPoints ? 'ON' : 'OFF'}
        </button>
      </header>


      <div className="main">
        <aside className="left-menu">
          <div className="left-title">蝨ｰ髴・ュ蝣ｱ</div>
          {tsunamiShown && tsu && <TsunamiPanel info={tsu} nowMs={wall}/>}
          {banner.text !== '蝨ｰ髴・ュ蝣ｱ縺ｪ縺・ && !(tsunamiShown && tsu && banner.text === tsu.label) && (<section className="card alert-card pager-host" aria-label="騾溷ｱ">
              <div className="alert-card-inner" style={banner.bg ? { background: banner.bg, color: banner.fg } : undefined}>
                <div className="alert-card-title">{banner.text}</div>
                {banner.facts.length > 0 && (<dl className="alert-card-facts">
                    {banner.facts.map(([k, v]) => (<div key={k}><dt>{k}</dt><dd>{v}</dd></div>))}
                  </dl>)}
              </div>
              {'pager' in banner && banner.pager && <Pager index={banner.pager.index} count={banner.pager.count}/>}
            </section>)}
          {kyoshinOn && liveStations.length > 0 && (() => {
            const LIMIT = 12;
            const all = [...liveStations].sort((a, b) => b.peakValue - a.peakValue);
            const groups: {
                label: string;
                items: typeof all;
            }[] = [];
            for (const st of all) {
                const label = intensityLabel(st.peakValue);
                let g = groups.find((x) => x.label === label);
                if (!g) {
                    g = { label, items: [] };
                    groups.push(g);
                }
                g.items.push(st);
            }
            const nodes: ReactElement[] = [];
            let shown = 0;
            for (const g of groups) {
                if (shown >= LIMIT)
                    break;
                const items = g.items.slice(0, LIMIT - shown);
                shown += items.length;
                const c = INTENSITY_COLORS[g.label];
                nodes.push(<div key={`g-${g.label}`} className="shake-group">
                  <div className="shake-group-head" style={c ? { background: c.bg, color: c.fg } : undefined}>髴・ｺｦ{g.label}</div>
                  <div className="shake-places">
                    {items.map((st) => {
                        const pref = prefectureOfStation(st.code);
                        return <div key={st.code} className="shake-place">{pref ? `${pref}${st.name}` : st.name}</div>;
                    })}
                  </div>
                </div>);
            }
            const rest = all.length - shown;
            return (<section className="card shake-card" aria-label="謠ｺ繧梧､懃衍" role="status" aria-live="polite">
                <div className="shake-card-title">謠ｺ繧後ｒ讀懃衍</div>
                {nodes}
                {rest > 0 && <div className="shake-card-sub">縺ｻ縺宮rest}轤ｹ</div>}
                <div className="shake-card-sub">{fmtJst(wall, true)} 迴ｾ蝨ｨ繝ｻ讀懃衍{all.length}轤ｹ</div>
                <div className="shake-card-note">蠑ｷ髴・Δ繝九ち繝ｼ縺ｫ繧医ｋ蜿り・｡ｨ遉ｺ縺ｧ縺・/div>
              </section>);
        })()}
          {(state === 2 || state === 3) && eewEvents.length >= 2 && (() => {
            const n = eewSorted.length;
            const idx = eewPage % n;
            const e = eewSorted[idx];
            const c = e.maxIntensityLabel ? INTENSITY_COLORS[e.maxIntensityLabel] : undefined;
            const active = quake?.eventId === e.eventId;
            return (<section className="card pager-host">
                <h2>逋ｺ逕滉ｸｭ縺ｮ蝨ｰ髴・<span className="label">{eewEvents.length}莉ｶ</span></h2>
                <div className="multi-list">
                  <button key={e.eventId ?? e.id} type="button" className={`multi-row${active ? ' active' : ''}`} onClick={() => setFocusEventId(active ? null : (e.eventId ?? null))}>
                    <span className="multi-int" style={c ? { background: c.bg, color: c.fg } : undefined}>{e.maxIntensityLabel ?? '-'}</span>
                    <span className="multi-name">{e.epicenterName}</span>
                    <span className="multi-sub">M{f1(e.mj)}{e.reportNumber !== undefined ? ` 隨ｬ${e.reportNumber}蝣ｱ` : ''}</span>
                  </button>
                </div>
                <Pager index={idx} count={n}/>
              </section>);
        })()}

          <section className="card history">
            <h2 className="history-title">蝨ｰ髴・ｱ･豁ｴ</h2>
            <div className="history-list">
              {history.map((q) => {
            const hc = q.maxIntensityLabel ? INTENSITY_COLORS[q.maxIntensityLabel] : undefined;
            return (<button key={q.id} type="button" className={`history-row${state === 4 && (selected?.id ?? liveQuake?.id) === q.id ? ' selected' : ''}`} style={hc ? { background: `color-mix(in srgb, ${hc.bg} 60%, #fff)` } : undefined} onClick={() => { setSelected(q); setState(4); }}>
                    <span className="hrow-badge" style={hc ? { background: hc.bg, color: hc.fg } : undefined}>{q.maxIntensityLabel ?? '-'}</span>
                    <span className="hrow-info">
                      <span className="h-place">{q.epicenterName}</span>
                      <span className="h-time">{fmtJst(Date.parse(q.originTime), true)}</span>
                    </span>
                    <span className="hrow-meta">豺ｱ縺・{fmtKm(q.depthKm)}<br />Mj :{f1(q.mj)}</span>
                  </button>);
        })}
            </div>
          </section>
        </aside>

        <div className="map-area" id="map-area">
          <MapView zoom={zoom} center={center} onCenterChange={setCenter} onFit={(z, c) => { setZoom(z); setCenter(c); }} fitToken={fitToken} shakeFitToken={shakeFitToken} homeToken={homeToken} autoFit={settings.autoZoomMode === '閾ｪ蜍・} animateFit={settings.zoomAnim === '貊代ｉ縺・} fitPaddingPx={settings.autoZoomPaddingPx} minFitSpanKm={settings.autoZoomMinSpanKm} quakes={overlays} kyoshinDots={kyoshinDots} shakeBoxes={shakeBoxes} highlightPrefs={eewPrefs} areaIntensities={state === 4 ? selected?.intensityAreas : undefined} forecastAreas={forecastAreas} focusEventId={focusEventId} idleQuake={history[0] ?? null} newQuakeInfo={quakeInfoFocus} tsunamiCoasts={hasTsunami ? tsu?.coastLevels : undefined} onMapReady={(ok) => setMapStatus(ok ? 'done' : 'failed')}/>
          {kyoshinOn && <KyoshinLegend />}
          <div className="map-clock">{fmtJst(wall, true)}</div>
        </div>

        <div className="map-controls">
          <button type="button" className="fit" aria-label="蜈ｨ蝗ｽ陦ｨ遉ｺ" onClick={resetView}><Icon src={fitIcon} size={24}/></button>
          <button type="button" aria-label="諡｡螟ｧ" onClick={zoomIn}>・・/button>
          <div className="zoom-label">{Math.round(100 * Math.pow(2, zoom - 7))}%</div>
          <button type="button" aria-label="邵ｮ蟆・ onClick={zoomOut}>・・/button>
          <button type="button" aria-label="險ｭ螳・ onClick={() => setSettingsOpen(true)}><Icon src={settingsIcon} size={20}/></button>
        </div>
      </div>

      {settingsOpen && (<SettingsPanel settings={settings} onChange={changeSetting} dev={dev} onDev={(name, on) => setDev((d) => ({ ...d, [name]: on }))} onClose={() => setSettingsOpen(false)}/>)}

      {devOn.length > 0 && (<aside className="dev-panel">
          {devOn.map((n) => <div key={n}>{n}: {devValue(n)}</div>)}
        </aside>)}

      {!audioOn && !loading && (<div className="voice-dialog" role="dialog">
          <p>隴ｦ蝣ｱ髻ｳ繝ｻ蜉ｹ譫憺浹繧剃ｽｿ縺・↓縺ｯ縲・浹螢ｰ繧丹N縺ｫ縺励※縺上□縺輔＞</p>
          <button type="button" onClick={() => { void enableAudio().then(() => setAudioOn(true)); }}>髻ｳ螢ｰ繧丹N縺ｫ縺吶ｋ</button>
        </div>)}
      <LoadingScreen done={!loading} items={[
            { label: '蝨ｰ髴・ョ繝ｼ繧ｿ', status: quakeStatus },
            { label: '隕ｳ貂ｬ轤ｹ繝・・繧ｿ', status: stationStatus },
            { label: '蝨ｰ蝗ｳ', status: mapStatus },
        ]}/>
    </div>);
}
export default App;

