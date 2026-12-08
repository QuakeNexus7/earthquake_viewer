import { memo, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import { useWallClock } from './data/useClock';
import { mapAriaLabel } from './calc/mapSummary';
import { usePrefersReducedMotion } from './components/usePrefersReducedMotion';
import type { ReactElement } from 'react';
import type { CSSProperties } from 'react';
import { MapView } from './components/MapView';
import type { QuakeOverlay } from './components/MapView';
import { SettingsPanel } from './components/SettingsPanel';
import { TsunamiPanel } from './components/TsunamiPanel';
import { LoadingScreen } from './components/LoadingScreen';
import { UpdateWatcher } from './components/UpdateWatcher';
import { StartupNotice } from './components/StartupNotice';
import type { LoadStatus } from './components/LoadingScreen';
import { Icon } from './components/Icon';
import fitIcon from './assets/images/ui/fullscreen_exit.svg';
import settingsIcon from './assets/images/ui/settings.svg';
import { DEFAULT_ZOOM, JAPAN_CENTER, MAX_ZOOM, MIN_ZOOM, latLonToSvg, svgToLatLon } from './map/projection';
import { findPrefecture, loadAreaLevel } from './map/areaMap';
import type { Point } from './map/projection';
import { FORECAST_SYNTH_LABEL, LOCAL_ESTIMATE_LABEL, localDetectHeading } from './calc/localDetect';
import { isTsunamiStale, type TsunamiKeepState } from './calc/tsunamiStale';
import { emitEEW, subscribeEEW } from './data/eewBus';
import { connectRealtime, dedupeByOrigin, fetchRealHistory, isEarthquakeInfo, mergeHistory } from './data/realSource';
import { sweepTombstones } from './calc/eewTombstone';
import type { ConnStatus, SourceKey } from './data/realSource';
import { handleEEW } from './calc/eew';
import { VP_KMPS, VS_KMPS, WAVE_END_KM, waveRadiusKm } from './calc/psWave';
import { estimateHypocenter } from './calc/hypocenter';
import { OCEAN_STATIONS } from './data/oceanStations';
import { calcQuakeModel } from './calc/quakeModel';
import { DOMESTIC_TSUNAMI_TEXT, ISSUE_TYPE_TITLE, damageThresholdScale, expectsDamage, findMatchingEvent, forecastScaleOf, isSameEvent, observedScaleOf, tsunamiThreat, wavesEndSec } from './calc/quakeInfo';
import { minDistanceKmToPolyline } from './geo';
import { startKyoshin } from './data/kyoshinSource';
import { ShakeDetector } from './calc/shakeDetection';
import { prefectureOfStation } from './data/prefCodes';
import { Pager } from './components/Pager';
import { usePage } from './components/usePage';
import type { ShakeDetectionSnapshot } from './calc/shakeDetection';
import { evaluateLevelMethod } from './calc/levelMethod';
import type { LevelMethodResult } from './calc/levelMethod';
import { nowMs } from './data/clock';
import { useWeather } from './data/useWeather';
import { PaneMap } from './components/PaneMap';
import { TestPanel } from './components/TestPanel';
import { makeEew, makeTsunami, runShake } from './data/testSim';
import type { PaneLayers } from './components/PaneMap';
import type { RiskKind } from './data/weather';
import { calculatePlumForBoxes } from './calc/plum';
const SHAKE_BOX_MIN_VALUE = 0.5; // 表示する最低の数値震度(震度1の下限)
import { buildShakeBoxes, hasNewBox } from './calc/shakeGrid';
import type { ShakeBox } from './calc/shakeGrid';
import { KyoshinLegend } from './components/KyoshinLegend';
import type { KyoshinReading } from './calc/kyoshin';
import { INTENSITY_COLORS, TSUNAMI_COLORS, badgeStyle, intensityLabel } from './constants/colors';
import { clampSetting, loadSettings, saveSettings } from './settings/settings';
import type { SettingKey, Settings } from './settings/settings';
import { playSound, stopAllSounds, type SoundId } from './voice/sounds';
import { scaleOfLabel } from './constants/colors';
import { getMetricsSnapshot, recordApiError, recordDataEvent, recordKyoshinFrame, recordProcessing, startMetrics } from './dev/metrics';
import type { MetricsSnapshot } from './dev/metrics';
import type { Quake, Station, TsunamiInfo } from './types/quake';
import './App.css';
type AppState = 1 | 2 | 3 | 4;
const EEW_PHASE_SEC = 60;
// これより古い発生時刻の地震情報は、自動では画面に出さない
const INFO_MAX_AGE_MS = 30 * 60 * 1000;
type Banner = {
    text: string;
    facts: string[][];
    bg?: string;
    fg?: string;
    cardBg?: string;
    cardFg?: string;
    pager?: {
        index: number;
        count: number;
    };
};
const hasEpicenter = (q: Quake) => Number.isFinite(q.latitudeDeg) && Number.isFinite(q.longitudeDeg);
const RETURN_TO_A_SEC = 120;
const f1 = (n: number) => (Number.isFinite(n) ? n.toFixed(1) : '-');
const fmtKm = (n: number) => (Number.isFinite(n) ? `${Math.round(n)}km` : '-');
const fmtHeight = (n: number) => (Number.isFinite(n) ? `${n.toFixed(1)}m` : '不明');
const pad = (n: number) => String(n).padStart(2, '0');
// 履歴リスト。時刻や無関係な state の更新で再レンダリングされないよう memo 化する（PERF-003）
const HistoryList = memo(function HistoryList({ history, selectedId, onSelect }: {
    history: Quake[];
    selectedId: string | undefined;
    onSelect: (q: Quake) => void;
}) {
    return (<>
    {history.map((q) => {
            const hc = q.maxIntensityLabel ? INTENSITY_COLORS[q.maxIntensityLabel] : undefined;
            return (<button key={q.id} type="button" className={`history-row${selectedId === q.id ? ' selected' : ''}`} style={hc ? { background: `color-mix(in srgb, ${hc.bg} 60%, #fff)` } : undefined} onClick={() => onSelect(q)}>
                    <span className="hrow-badge" style={hc ? { background: hc.bg, color: hc.fg } : undefined}>{q.maxIntensityLabel ?? '-'}</span>
                    <span className="hrow-info">
                      <span className="h-place">{q.epicenterName}</span>
                      <span className="h-time">{fmtJst(Date.parse(q.originTime), true)}</span>
                    </span>
                    <span className="hrow-meta">深さ:{fmtKm(q.depthKm)}<br />Mj :{f1(q.mj)}</span>
                  </button>);
        })}
    </>);
});
const TSU_LABEL_RANK: Record<string, number> = {
    '大津波警報 発表': 3, '津波警報 発表': 2, '津波注意報 発表': 1, '津波予報': 0, '津波の心配なし': 0,
};
// 時刻表示・波面アニメーションだけが時刻を購読する（PERF-003）。App ルートは時刻では再レンダリングされない
function ClockText() {
    const wall = useWallClock(500);
    return <>{fmtJst(wall, true)}</>;
}
function TsunamiPanelLive(props: Omit<ComponentProps<typeof TsunamiPanel>, 'nowMs'>) {
    const wall = useWallClock(500);
    return <TsunamiPanel {...props} nowMs={wall}/>;
}
type MapViewProps = ComponentProps<typeof MapView>;
function LiveMapView({ buildOverlays, fast, ...rest }: Omit<MapViewProps, 'quakes'> & {
    buildOverlays: (wallMs: number) => QuakeOverlay[];
    /** EEW・独自検知中など、波面を滑らかに動かす間は 100ms 間隔にする */
    fast: boolean;
}) {
    const wall = useWallClock(fast ? 100 : 500);
    return <MapView {...rest} quakes={buildOverlays(wall)}/>;
}
function fmtJst(ms: number, withDate: boolean) {
    const d = new Date(ms + 9 * 3600 * 1000);
    const t = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
    return withDate ? `${d.getUTCFullYear()}/${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())} ${t}` : t;
}
const PANE_DEFAULTS: PaneLayers[] = [
    { radar: true, risk: 'なし', amedas: 'なし' },
    { radar: false, risk: 'なし', amedas: '気温' },
    { radar: false, risk: '土砂', amedas: 'なし' },
    { radar: true, risk: 'なし', amedas: '降水量' },
];
function App() {
    const [state, setState] = useState<AppState>(1);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [leftTab, setLeftTab] = useState<'info' | 'shake' | 'tsunami'>('info');
    const [settings, setSettings] = useState<Settings>(() => loadSettings());
    const weather = useWeather(settings.layerRadar, settings.layerRisk === 'なし' ? null : (settings.layerRisk as RiskKind), settings.layerAmedas !== 'なし');
    const [layerMenuOpen, setLayerMenuOpen] = useState(false);
    const paneCount = Math.min(Math.max(parseInt(settings.paneLayout, 10) || 1, 1), 5);
    const [dev, setDev] = useState<Record<string, boolean>>({});
    const [metrics, setMetrics] = useState<MetricsSnapshot | null>(null);
    const [audioOn, setAudioOn] = useState(false);
    const [zoom, setZoom] = useState(DEFAULT_ZOOM);
    const [center, setCenter] = useState<Point>(JAPAN_CENTER);
    const [fitToken, setFitToken] = useState(0);
    const [shakeFitToken, setShakeFitToken] = useState(0);
    const [homeToken, setHomeToken] = useState(0);
    const [flyTo, setFlyTo] = useState<{ lat: number; lon: number } | null>(null);
    const selectHistory = (q: Quake) => {
        setSelected(q);
        setState(4);
        if (Number.isFinite(q.latitudeDeg) && Number.isFinite(q.longitudeDeg))
            setFlyTo({ lat: q.latitudeDeg, lon: q.longitudeDeg });
    };
    const selectHistoryRef = useRef(selectHistory);
    useEffect(() => { selectHistoryRef.current = selectHistory; });
    const onSelectHistory = useCallback((q: Quake) => selectHistoryRef.current(q), []);
    const [liveQuake, setLiveQuake] = useState<Quake | null>(null);
    const [selected, setSelected] = useState<Quake | null>(null);
    const [tsunami, setTsunami] = useState<TsunamiInfo | null>(null);
    const [tsunamiKeep, setTsunamiKeep] = useState<TsunamiKeepState | null>(null);
    const tsunamiRef = useRef<TsunamiInfo | null>(null);
    tsunamiRef.current = tsunami;
    const tsuSuppressReleaseRef = useRef(false);
    const [conn, setConn] = useState<Partial<Record<SourceKey, {
        status: ConnStatus;
        at: number | null;
    }>>>({});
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
    const [showAllPoints] = useState<boolean>(() => {
        try {
            return localStorage.getItem('quake-app-show-all-points') !== 'off';
        }
        catch {
            return true;
        }
    });
    const [history, setHistory] = useState<Quake[]>([]);
    const [eewAt, setEewAt] = useState<number | null>(null);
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
        const levelCodes = new Set([...levelMethod.exactStations, ...levelMethod.proxyStations].map((r) => r.code));
        return buildShakeBoxes(shakeDetection.activeStations, levelCodes);
    }, [shakeDetection, levelMethod]);
    const cameraPoints = useMemo(() => shakeDetection.activeStations.map((st) => ({ lat: st.lat, lon: st.lon, value: st.value })), [shakeDetection]);
    const plumBoxes = useMemo(() => (rawBoxes.length > 0 ? calculatePlumForBoxes(kyoshin.readings, rawBoxes) : []), [kyoshin.readings, rawBoxes]);
    const prevBoxesRef = useRef<ShakeBox[]>([]);
    useEffect(() => {
        const prev = prevBoxesRef.current;
        prevBoxesRef.current = rawBoxes;
        if (rawBoxes.length === 0 || !hasNewBox(prev, rawBoxes))
            return;
        if (settingsRef.current.autoZoomMode !== '自動' || state === 2 || state === 3)
            return;
        setShakeFitToken((t) => t + 1);
    }, [rawBoxes]);
    const shakeBoxes = useMemo(() => {
        const byId = new Map(plumBoxes.map((p) => [p.boxId, p.intensityValue]));
        return rawBoxes.map((b) => ({ ...b, plumValue: byId.get(b.id) }));
    }, [rawBoxes, plumBoxes]);
    const plumMax = plumBoxes.reduce((m, p) => Math.max(m, p.intensityValue), -Infinity);
    const localDetectedQuake = useMemo<Quake | null>(() => {
        if (!shakeDetection.detected || shakeDetection.activeStations.length === 0)
            return null;
        const first = shakeDetection.activeStations[0];
        const method = levelMethod.triggered ? 'level' : plumBoxes.length > 0 ? 'plum' : 'unknown';
        const value = Number.isFinite(plumMax) ? plumMax : NaN;
        return {
            id: `local-${shakeDetection.startedAtMs ?? first.triggeredAtMs}`,
            eventId: `local-${shakeDetection.startedAtMs ?? first.triggeredAtMs}`,
            originTime: new Date(shakeDetection.startedAtMs ?? first.triggeredAtMs).toISOString(),
            epicenterName: '強震モニターで揺れを検知',
            latitudeDeg: NaN, longitudeDeg: NaN, depthKm: NaN, mj: NaN, mw: NaN,
            maxIntensityLabel: Number.isFinite(value) ? intensityLabel(value) : '-',
            maxIntensityValue: Number.isFinite(value) ? value : undefined,
            tsunamiLabel: '', tsunamiHeightM: NaN, tsunamiCoastName: '',
            source: 'local', hasHypocenter: false, method,
        };
    }, [shakeDetection, levelMethod.triggered, plumBoxes.length, plumMax]);
    const localHypo = useMemo(() => {
        if (!shakeDetection.detected)
            return null;
        return estimateHypocenter(shakeDetection.activeStations.map((s) => ({ code: s.code, lat: s.lat, lon: s.lon, tMs: s.triggeredAtMs })));
    }, [shakeDetection]);
    const [focusEventId, setFocusEventId] = useState<string | null>(null);
    const focusedQuake = focusEventId ? eewEvents.find((e) => e.eventId === focusEventId) ?? null : null;
    const stateRef = useRef(state);
    stateRef.current = state;
    const selectedRef = useRef(selected);
    selectedRef.current = selected;
    // 公式の震度・地震情報の受信状況 (イベントIDごとの最新の電文) と、情報表示に切り替え済みの地震
    const officialRef = useRef(new Map<string, Quake>());
    const infoHoldRef = useRef(new Set<string>());
    const recentInfoRef = useRef<Quake[]>([]);
    const [, setOfficialTick] = useState(0);
    const handleQuakeInfoRef = useRef<(q: Quake) => void>(() => { });
    const localRef = useRef(localDetectedQuake);
    localRef.current = localDetectedQuake;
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
    // 被害が出そうな地震か (観測された震度があればそれを、なければ緊急地震速報の予測震度を見る)
    const eventDamage = (ev: Quake): boolean => {
        const info = officialRef.current.get(ev.eventId ?? ev.id);
        return expectsDamage({
            observed: info ? observedScaleOf(info) : undefined,
            forecast: forecastScaleOf(ev),
            tsunami: info ? tsunamiThreat(info) : false,
            threshold: damageThresholdScale(settingsRef.current.damageIntensity),
        });
    };
    const showInfo = (q: Quake) => {
        const shown = selectedRef.current;
        const sameShown = stateRef.current === 4 && shown !== null && isSameEvent(q, shown);
        setSelected(q);
        setState(4);
        // 同じ地震の続報では視点を動かさない (震源が初めて分かったときだけ移動する)
        if (hasEpicenter(q) && (!sameShown || shown === null || !hasEpicenter(shown)))
            setFlyTo({ lat: q.latitudeDeg, lon: q.longitudeDeg });
    };
    const resumeWaves = (ev: Quake) => {
        liveRef.current = ev;
        setLiveQuake(ev);
        setSelected(null);
        setState((nowMs() - Date.parse(ev.originTime)) / 1000 < EEW_PHASE_SEC ? 2 : 3);
    };
    // 公式の震度速報・地震情報を受け取ったときの表示の切り替え
    handleQuakeInfoRef.current = (q: Quake) => {
        const age = nowMs() - Date.parse(q.originTime);
        if (!(age >= -120000 && age <= INFO_MAX_AGE_MS))
            return;
        const isFollowUp = recentInfoRef.current.some((x) => isSameEvent(x, q));
        recentInfoRef.current = [q, ...recentInfoRef.current].slice(0, 20);
        const ev = findMatchingEvent(q, eewListRef.current);
        if (ev) {
            // P波・S波を描画している地震の情報: 被害がなさそうなら情報に切り替え、被害が出そうなら描画を続ける
            const id = ev.eventId ?? ev.id;
            officialRef.current.set(id, q);
            setOfficialTick((t) => t + 1);
            const damage = eventDamage(ev);
            const otherDamaging = eewListRef.current.some((e) => e !== ev && !infoHoldRef.current.has(e.eventId ?? e.id) && eventDamage(e));
            if (damage) {
                if (infoHoldRef.current.delete(id) && stateRef.current === 4)
                    resumeWaves(ev);
            }
            else if (!otherDamaging) {
                infoHoldRef.current.add(id);
                showInfo(q);
            }
            return;
        }
        const st = stateRef.current;
        const threshold = damageThresholdScale(settingsRef.current.damageIntensity);
        // 別の地震のP波・S波を描画している間は、被害が出そうな情報のときだけ割り込む
        if ((st === 2 || st === 3) && !expectsDamage({ observed: observedScaleOf(q), tsunami: tsunamiThreat(q), threshold }))
            return;
        // 別の地震を見ている最中に、その続報が来ても画面を奪わない (新しい地震の第一報は表示する)
        const shown = selectedRef.current;
        if (isFollowUp && st === 4 && shown !== null && !isSameEvent(q, shown))
            return;
        showInfo(q);
    };
    const changeSetting = (key: SettingKey, value: number | string | boolean) => {
        if (typeof value === 'number' && !Number.isFinite(value))
            return;
        const next = { ...settingsRef.current, [key]: clampSetting(key, value) } as Settings;
        saveSettings(next);
        setSettings(next);
    };
    const previewSound = (sound: 'eew' | 'tsunami') => {
        setAudioOn(true);
        void playSound(sound === 'eew' ? 'eew-warn' : 'tsunami-major');
    };
    const [noticeOpen, setNoticeOpen] = useState(false);
    useEffect(() => {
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
            onQuake: (q) => {
                recordDataEvent('地震情報', Date.now());
                if (isEarthquakeInfo(q)) {
                    setHistory((prev) => dedupeByOrigin([q, ...prev]).slice(0, settingsRef.current.historyKeepCount));
                }
                // 受信したらすぐに画面へ反映する (震度速報も含む)
                handleQuakeInfoRef.current(q);
                announceQuake(q);
            },
            onTsunami: (t) => {
                if (t)
                    recordDataEvent('津波情報', Date.now());
                // 有効な発表・解除を受信したら、期限切れスナップショットの継続状態をリセットする
                setTsunamiKeep(null);
                setTsunami(t ? { ...t, receivedAtMs: nowMs() } : null);
            },
            onTsunamiKeep: (validUntilMs) => setTsunamiKeep((prev) => prev
                ? { sinceMs: prev.sinceMs, validUntilMs: Number.isFinite(validUntilMs) ? Math.max(validUntilMs, Number.isFinite(prev.validUntilMs) ? prev.validUntilMs : -Infinity) : prev.validUntilMs }
                : { sinceMs: nowMs(), validUntilMs }),
            onStatus: (key, status, at) => setConn((prev) => ({ ...prev, [key]: { status, at: at ?? prev[key]?.at ?? null } })),
        }, () => settingsRef.current.reconnectSec);
    }, []);
    const latestHistory: Quake | undefined = history[0];
    useEffect(() => {
        if (state !== 1 || liveQuake || localDetectedQuake)
            return;
        const last = latestHistory;
        if (!last)
            return;
        setSelected(last);
        setState(4);
        if (Number.isFinite(last.latitudeDeg) && Number.isFinite(last.longitudeDeg))
            setFlyTo({ lat: last.latitudeDeg, lon: last.longitudeDeg });
    }, [state, liveQuake, localDetectedQuake, latestHistory]);
    useEffect(() => {
        let alive = true;
        fetchRealHistory(settings.historyKeepCount).then((h) => {
            if (alive) {
                // 再取得中に WebSocket で届いた新着を上書きで失わない（CODE-003）
                setHistory((prev) => mergeHistory(prev, h, settingsRef.current.historyKeepCount));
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
        const raw = shakeDetector.current.update(readings, at);
        // 変化量だけで拾ったノイズ(震度0未満)は、検知として扱わない(箱・PLUM・震源計算・左のランプすべてに効く)
        const activeStations = raw.activeStations.filter((st) => st.peakValue >= SHAKE_BOX_MIN_VALUE);
        const detected: ShakeDetectionSnapshot = {
            detected: activeStations.length > 0,
            activeStations,
            newlyTriggered: raw.newlyTriggered.filter((st) => st.peakValue >= SHAKE_BOX_MIN_VALUE),
            startedAtMs: activeStations.length ? Math.min(...activeStations.map((x) => x.triggeredAtMs)) : null,
        };
        const level = evaluateLevelMethod(detected.activeStations);
        setKyoshin({ readings, at, ok: true });
        setShakeDetection(detected);
        setLevelMethod(level);
        recordDataEvent('強震モニター', Date.now(), false);
        recordKyoshinFrame(at, nowMs(), gapFrames);
        recordProcessing(performance.now() - t0);
    };
    useEffect(() => {
        return startKyoshin({
            onFrame: (readings, at) => processKyoshinFrame(readings, at),
            onFail: () => { recordApiError('強震モニター取得'); setKyoshin((p) => ({ ...p, ok: false })); },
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
        if (r.action !== '補完')
            recordDataEvent(r.action === '削除' ? 'EEW取消' : 'EEW', Date.now());
        if (r.action === '削除') {
            const cur = liveRef.current;
            const known = cur?.eventId === id || eewListRef.current.some((x) => x.eventId === id);
            if (!known)
                return;
            if (eewSoundIdRef.current === id)
                eewSoundGen.current++;
            if (audioOnRef.current && settingsRef.current.soundEffects)
                void playSound('cancel');
            eewTombstones.current.set(id, { serial: msg.reportNumber, at: nowMs(), cancelled: true });
            eewMemos.current.delete(id);
            const wasHeld = infoHoldRef.current.delete(id);
            officialRef.current.delete(id);
            const rest = eewListRef.current.filter((x) => x.eventId !== id);
            eewListRef.current = rest;
            setEewEvents(rest);
            if (cur && cur.eventId !== id)
                return;
            const next = rest[0] ?? null;
            liveRef.current = next;
            setLiveQuake(next);
            // 震度・地震情報を表示中なら、その表示は変えない
            if (wasHeld && stateRef.current === 4)
                return;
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
        const q = { ...msg.payload, reportNumber: msg.reportNumber, isFinal: msg.isFinal === true };
        const prevQ = eewListRef.current.find((x) => x.eventId === q.eventId);
        eewMemos.current.set(q.eventId ?? '', msg.reportNumber);
        const s = settingsRef.current;
        // 初報の音声。alertKind が 'unknown'（P2P 経由で警報/予報を判定できない）の場合は鳴らさない（SEISMO-001）
        const playInitial = () => {
            if (!audioOnRef.current || q.alertKind === 'unknown')
                return;
            const isFc = q.isForecast === true;
            const toneOn = s.soundEffects && (isFc ? s.eewForecastSound : s.eewWarningSound);
            const toneId: SoundId = isFc
                ? (scaleOfLabel(q.maxIntensityLabel) >= 30 ? 'eew-f3' : 'eew-f0')
                : 'eew-warn';
            const finalOn = s.soundEffects && msg.isFinal === true;
            const gen = ++eewSoundGen.current;
            eewSoundIdRef.current = id;
            const alive = () => eewSoundGen.current === gen;
            // 音声読み上げ（震源地名の読み上げ）は未実装のため、効果音のみ鳴らす（CODE-002）
            if (!toneOn && !finalOn)
                return;
            void (async () => {
                if (toneOn)
                    await playSound(toneId);
                if (!alive())
                    return;
                if (finalOn)
                    await playSound('eew-final');
            })();
        };
        if (r.action === '補完') {
            // 他配信元の情報でマージ済みの同一報: 表示内容を差し替えるだけで、再表示・ズーム・再鳴動はしない（SEISMO-003）
            const list = eewListRef.current.map((x) => (x.eventId === q.eventId ? q : x));
            eewListRef.current = list;
            setEewEvents(list);
            if (liveRef.current?.eventId === q.eventId) {
                liveRef.current = q;
                setLiveQuake(q);
            }
            if (prevQ?.alertKind === 'unknown' && q.alertKind !== 'unknown')
                playInitial(); // 種別が後着の Wolfx で確定した場合のみ、初報の音声を1回鳴らす
            else if (msg.isFinal && !prevQ?.isFinal && audioOnRef.current && s.soundEffects)
                void playSound('eew-final');
            return;
        }
        const list = [q, ...eewListRef.current.filter((x) => x.eventId !== q.eventId)];
        eewListRef.current = list;
        setEewEvents(list);
        liveRef.current = q;
        setLiveQuake(q);
        // 震度・地震情報に切り替え済みの地震は、続報が来ても情報の表示のままにする
        const held = id !== '' && infoHoldRef.current.has(id);
        if (!held) {
            setSelected(null);
            setState(2);
        }
        if (r.action !== '更新' && !held && settingsRef.current.autoZoomMode === '自動')
            setFitToken((t) => t + 1);
        if (r.action === '更新') {
            if (audioOnRef.current && s.soundEffects)
                void playSound(msg.isFinal ? 'eew-final' : 'eew-update');
            return;
        }
        playInitial();
    }), []);
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape')
            setSettingsOpen(false); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);
    // EEW 発生からの経過秒。時刻 state を持たず、必要な時点で現在時刻から計算する（PERF-003）
    const elapsedAt = (wallMs: number, perfMs: number): number | null => (state === 2 || state === 3) && baseQuake
        ? (wallMs - Date.parse(baseQuake.originTime)) / 1000
        : liveQuake
            ? (wallMs - Date.parse(liveQuake.originTime)) / 1000
            : eewAt === null ? null : (perfMs - eewAt) / 1000;
    const elapsedRef = useRef(elapsedAt);
    useEffect(() => { elapsedRef.current = elapsedAt; });
    const tsu: TsunamiInfo | null = tsunami;
    // 津波情報の鮮度。描画時点の時刻で判定し、変化したときだけ再レンダリングする（1 秒ごとに確認）
    const staleNow = () => tsu ? isTsunamiStale(tsu, tsunamiKeep, nowMs()) : false;
    const tsunamiStale = staleNow();
    const [, bumpStale] = useReducer((x: number) => x + 1, 0);
    useEffect(() => {
        const id = window.setInterval(() => { if (staleNow() !== tsunamiStale) bumpStale(); }, 1000);
        return () => window.clearInterval(id);
    });
    const hasTsunami = tsu !== null && tsu.label !== '津波の心配なし';
    useEffect(() => {
        if (hasTsunami)
            setLeftTab('tsunami');
    }, [hasTsunami]);
    useEffect(() => {
        if (state !== 2)
            return;
        const check = () => {
            const e = elapsedRef.current(nowMs(), performance.now());
            if (e !== null && e >= EEW_PHASE_SEC)
                setState(3);
        };
        check();
        const id = window.setInterval(check, 100);
        return () => window.clearInterval(id);
    }, [state]);
    useEffect(() => {
        if (state !== 3 || hasTsunami)
            return;
        const check = () => {
        const elapsed = elapsedRef.current(nowMs(), performance.now());
        if (elapsed === null)
            return;
        const cur = liveRef.current;
        // 被害が出そうな地震は、S波が描画の終端に届くまでP波・S波を追い続ける
        const holdSec = cur && cur.hasHypocenter !== false && eventDamage(cur)
            ? Math.max(RETURN_TO_A_SEC, wavesEndSec(cur.depthKm) - EEW_PHASE_SEC)
            : RETURN_TO_A_SEC;
        if (elapsed - EEW_PHASE_SEC >= holdSec) {
            const done = liveRef.current;
            if (done?.eventId) {
                eewTombstones.current.set(done.eventId, { serial: eewMemos.current.get(done.eventId) ?? done.reportNumber ?? 0, at: nowMs(), cancelled: false });
                eewMemos.current.delete(done.eventId);
                infoHoldRef.current.delete(done.eventId);
                officialRef.current.delete(done.eventId);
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
        };
        check();
        const id = window.setInterval(check, 100);
        return () => window.clearInterval(id);
    }, [state, hasTsunami]);
    useEffect(() => {
        const t = window.setInterval(() => {
            const nowMsv = nowMs();
            const keep = eewListRef.current.filter((x) => x.eventId === liveRef.current?.eventId || nowMsv - Date.parse(x.originTime) < 30 * 60 * 1000);
            if (keep.length !== eewListRef.current.length) {
                for (const x of eewListRef.current) {
                    if (!keep.includes(x) && x.eventId) {
                        eewTombstones.current.set(x.eventId, { serial: eewMemos.current.get(x.eventId) ?? x.reportNumber ?? 0, at: nowMsv, cancelled: false });
                        eewMemos.current.delete(x.eventId);
                        infoHoldRef.current.delete(x.eventId);
                        officialRef.current.delete(x.eventId);
                    }
                }
                eewListRef.current = keep;
                setEewEvents(keep);
            }
            // 墓標の掃除は EEW リストの増減に関係なく毎回行う（CODE-009）
            sweepTombstones(eewTombstones.current, nowMsv);
        }, 60000);
        return () => window.clearInterval(t);
    }, []);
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
        if (audioOn && rank === 0 && tsu?.label === '津波予報' && !prevTsuPresentRef.current && settingsRef.current.soundEffects) {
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
        const limit = settings.renderLimitCount > 0 ? settings.renderLimitCount : Infinity;
        const calm = showAllPoints ? kyoshin.readings.filter((r) => r.value < 0.5) : [];
        const active = kyoshin.readings.filter((r) => r.value >= 0.5).sort((a, b) => b.value - a.value).slice(0, limit).reverse();
        return [...calm, ...active].map((r) => ({ id: r.code, latitudeDeg: r.lat, longitudeDeg: r.lon, value: r.value }));
    }, [kyoshin.readings, showAllPoints, settings.renderLimitCount]);
    // 海底地震津波観測網の点 (S-net / DONET / N-net / 相模湾)。強震モニターの「全観測点を表示」と一緒に出し入れする
    const oceanDots = useMemo(() => showAllPoints
        ? OCEAN_STATIONS.map((o) => ({ id: `${o.network}:${o.code}`, latitudeDeg: o.latitudeDeg, longitudeDeg: o.longitudeDeg }))
        : [], [showAllPoints]);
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
    // 地域別予測震度。公式の地域別予測がない場合のみ自前モデルで合成し、synthesized:true として画面に「独自計算による参考値」と明示する（API-009）
    const forecastInfo = useMemo<{ areas: Record<string, number>; synthesized: boolean } | undefined>(() => {
        if (!quake || (state !== 2 && state !== 3) || !quake.hasHypocenter)
            return undefined;
        if (quake.forecastAreas && Object.keys(quake.forecastAreas).length > 0)
            return { areas: quake.forecastAreas, synthesized: false };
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
        return Object.keys(out).length > 0 ? { areas: out, synthesized: true } : undefined;
    }, [quake, state, areaCenters]);
    const forecastAreas = forecastInfo?.areas;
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
    ][], id?: string, maxIntensityValue?: number, estimated?: boolean): QuakeOverlay => {
        const tq = elapsedSec === null ? null : Math.floor(elapsedSec / waveStep) * waveStep;
        const sRaw = tq === null ? null : waveRadiusKm(VS_KMPS, tq, depth);
        return {
            id, maxIntensityValue, estimated,
            latDeg: lat, lonDeg: lon,
            pRadiusKm: tq === null ? null : endWave(waveRadiusKm(VP_KMPS, tq, depth)),
            sRadiusKm: endWave(sRaw),
            stations: stationList, faultLine, elapsedSec: tq,
            wavesEnded: sRaw !== null && sRaw > WAVE_END_KM,
        };
    };
    const reducedMotion = usePrefersReducedMotion();
    const mapLabel = mapAriaLabel({
        mode: (state === 2 || state === 3) && quake ? 'eew' : state === 4 && quake ? 'info' : state === 1 && liveQuake === null && localHypo ? 'local' : 'idle',
        epicenterName: (state === 1 ? localDetectedQuake?.epicenterName : quake?.epicenterName) ?? undefined,
        maxIntensityLabel: quake?.maxIntensityLabel ?? undefined,
        eewCount: eewEvents.length,
        tsunamiLabel: hasTsunami ? tsu?.label : null,
        tsunamiStale,
    });
    const buildOverlays = (wall: number): QuakeOverlay[] => {
    const elapsed = elapsedAt(wall, performance.now());
    const overlays: QuakeOverlay[] = [];
    if (showQuake && quake && quake.hasHypocenter !== false) {
        overlays.push(overlayOf(quake.latitudeDeg, quake.longitudeDeg, quake.depthKm, state === 4 ? null : elapsed, [], quake.faultLine, quake.eventId ?? quake.id, quake.maxIntensityValue));
    }
    if (state === 1 && liveQuake === null && localHypo) {
        overlays.push(overlayOf(localHypo.lat, localHypo.lon, localHypo.depthKm, (wall - localHypo.originMs) / 1000, [], undefined, `local-hypo-${localDetectedQuake?.id ?? ''}`, Number.isFinite(plumMax) ? plumMax : undefined, true));
    }
    if (state !== 4) {
        for (const e of eewEvents) {
            if (e.eventId === quake?.eventId || e.hasHypocenter === false || e.source !== 'real')
                continue;
            overlays.push(overlayOf(e.latitudeDeg, e.longitudeDeg, e.depthKm, (wall - Date.parse(e.originTime)) / 1000, [], e.faultLine, e.eventId, e.maxIntensityValue));
        }
    }
    return overlays;
    };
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
    const banner: Banner = (() => {
        if (state === 1 && localDetectedQuake && liveQuake === null) {
            const facts: string[][] = [
                ['区分', '強震モニタからの独自検知（公式の緊急地震速報ではありません）'],
                ['判定', levelMethod.triggered
                        ? (levelMethod.basis === '100gal' ? 'レベル法相当（100gal観測）' : 'レベル法相当（震度換算）')
                        : plumBoxes.length > 0 ? 'PLUM法相当（簡易）' : '-'],
                ['検知観測点', `${shakeDetection.activeStations.length}点`],
            ];
            if (Number.isFinite(plumMax))
                facts.push(['PLUM予測（最大）', `数値震度 ${f1(plumMax)}`]);
            if (localHypo)
                facts.push(['推定震源', LOCAL_ESTIMATE_LABEL]);
            return { text: localDetectHeading(levelMethod.triggered ? (levelMethod.basis === '100gal' ? 'level100' : 'level') : plumBoxes.length > 0 ? 'plum' : 'unknown'), facts, bg: undefined, fg: undefined };
        }
        if ((state === 2 || state === 3) && quake) {
            const multi = eewEvents.length > 1 && eewSorted.length > 0;
            const idx = multi ? eewPage % eewSorted.length : 0;
            const q = multi ? eewSorted[idx] : quake;
            const facts: string[][] = [];
            if (q.hasHypocenter !== false) {
                facts.push(['震央', q.epicenterName], ['規模', `Mj ${f1(q.mj)}`], ['深さ', fmtKm(q.depthKm)]);
            }
            else {
                facts.push(['方式', q.source === 'local' ? `独自検知（${q.method === 'plum' ? 'PLUM法相当' : q.method === 'level' ? 'レベル法相当' : '方式不明'}）` : '震源要素未確定']);
            }
            if (q.maxIntensityLabel && q.maxIntensityLabel !== '-')
                facts.push(['最大予測震度', q.maxIntensityLabel]);
            if (forecastInfo?.synthesized)
                facts.push(['地域別予測震度', FORECAST_SYNTH_LABEL]);
            const official = officialRef.current.get(q.eventId ?? q.id);
            if (official && (observedScaleOf(official) ?? 0) > 0)
                facts.push(['観測最大震度', official.maxIntensityLabel ?? '-']);
            if (q.alertKind === 'unknown')
                facts.push(['種別', '種別不明（P2P経由）']);
            else if (q.isForecast !== undefined)
                facts.push(['種別', q.isForecast ? '予報' : '警報']);
            if (multi)
                facts.push(['同時発報', `${eewEvents.length}震源`]);
            return {
                text: quake.source === 'local' ? localDetectHeading(quake.method === 'level' ? 'level' : quake.method === 'plum' ? 'plum' : 'unknown') : '緊急地震速報',
                facts, bg: maxColor?.bg ?? 'var(--accent)', fg: maxColor?.fg ?? 'var(--bg)',
                pager: multi ? { index: idx, count: eewSorted.length } : undefined,
            };
        }
        if (state === 4 && selected) {
            const facts: string[][] = [['発生', fmtJst(Date.parse(selected.originTime), true)]];
            if (selected.hasHypocenter !== false)
                facts.push(['震央', selected.epicenterName], ['規模', `Mj ${f1(selected.mj)}`], ['深さ', fmtKm(selected.depthKm)]);
            if (selected.maxIntensityLabel && selected.maxIntensityLabel !== '-')
                facts.push(['最大震度', selected.maxIntensityLabel]);
            const tsuText = selected.domesticTsunami ? DOMESTIC_TSUNAMI_TEXT[selected.domesticTsunami] : undefined;
            if (tsuText)
                facts.push(['津波', tsuText]);
            const tone = selected.maxIntensityLabel ? INTENSITY_COLORS[selected.maxIntensityLabel] : undefined;
            return { text: ISSUE_TYPE_TITLE[selected.issueType ?? ''] ?? '地震情報', facts, cardBg: tone?.bg, cardFg: tone?.fg };
        }
        if (tsunamiShown && tsu && tsunamiColor)
            return { text: tsu.label, facts: [['予想高さ', fmtHeight(tsu.heightM)], ...(tsunamiStale ? [['注意', '情報の更新が停止中。公式情報を確認']] : [])], bg: tsunamiColor.bg, fg: tsunamiColor.fg };
        return { text: '地震情報なし', facts: [], bg: undefined, fg: undefined };
    })();
    const connKeys: SourceKey[] = ['eew', 'tsunami', 'p2p'];
    const openCount = connKeys.filter((k) => conn[k]?.status === 'open').length;
    const lastAt = Math.max(0, ...connKeys.map((k) => conn[k]?.at ?? 0));
    const connText = `配信 ${openCount}/${connKeys.length} 接続${lastAt ? ` ${fmtJst(lastAt, false)}` : ''}`;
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
            return '計測開始中…';
        switch (name) {
            case 'データ遅延の監視': return m.kyoshinLagSec === null ? '受信待ち' : `${m.kyoshinLagSec.toFixed(1)}秒（強震モニター）`;
            case 'データ損失検知': return `欠落 ${m.lostFrames}フレーム`;
            case '更新タイムアウト': {
                if (m.lastUpdateAtMs === null)
                    return '受信待ち';
                const age = Math.max(0, (nowMs() - m.lastUpdateAtMs) / 1000);
                return age <= 15 ? `正常（最終更新 ${age.toFixed(0)}秒前）` : `タイムアウト疑い（${age.toFixed(0)}秒更新なし）`;
            }
            case 'データ優先度設定': return 'EEW > 揺れ検知 > 履歴選択（表示の優先順位）';
            case 'リアルタイム負荷モニター': {
                const load = m.frameAvgMs <= 20 ? '低' : m.frameAvgMs <= 40 ? '中' : '高';
                return `負荷 ${load}（フレーム平均 ${m.frameAvgMs.toFixed(1)}ms / ${m.fps.toFixed(0)}fps）`;
            }
            case 'パフォーマンス統計': return `平均 ${m.avgFps.toFixed(0)}fps / 受信 ${m.totalEvents}件 / エラー ${m.jsErrors + m.apiErrors}件`;
            case 'JavaScriptエラー検知': return m.jsErrors === 0 ? '0件' : `${m.jsErrors}件（最終: ${m.lastJsError ?? ''}）`;
            case 'APIエラー検知': return (m.apiErrors === 0 ? '0件' : `${m.apiErrors}件（最終: ${m.lastApiError ?? ''}）`) + (m.eewDiscarded > 0 ? ` / EEW鮮度破棄 ${m.eewDiscarded}件（最終: ${m.lastEewDiscard ?? ''}）` : '');
            case 'WebSocket接続状態': return connText;
            case 'FPS低下履歴': return m.fpsDrops === 0 ? '低下なし' : `${m.fpsDrops}回（最低 ${m.minFps?.toFixed(0) ?? '-'}fps）`;
            case 'データ受信履歴': return m.history.length === 0 ? 'なし' : m.history.slice(0, 3).map((h) => `${fmtJst(h.atMs, false)} ${h.kind}`).join(' / ');
            case '描画処理時間': return `平均間隔 ${m.frameAvgMs.toFixed(1)}ms / 最大 ${m.frameMaxMs.toFixed(0)}ms`;
            case 'メモリ推移': return m.memMB === null ? '非対応（performance.memoryなし）' : `${m.memMB.toFixed(0)}MB（最小 ${m.memMinMB?.toFixed(0) ?? '-'} / 最大 ${m.memMaxMB?.toFixed(0) ?? '-'}）`;
            case '最終更新時刻': return m.lastUpdateAtMs === null ? '—' : fmtJst(m.lastUpdateAtMs, true);
            case '処理時間計測': return m.procLastMs === null ? '未処理' : `最終 ${m.procLastMs.toFixed(1)}ms / 平均 ${m.procAvgMs.toFixed(1)}ms / 最大 ${m.procMaxMs.toFixed(1)}ms`;
            default: return '—';
        }
    };
    return (<div className={`app${layoutB ? ' eew' : ''}${banner.bg ? ' alert' : ''}${devOn.length > 0 ? ' dev-open' : ''}`} style={banner.bg ? ({ '--level': banner.bg } as CSSProperties) : undefined}>
      {noticeOpen && <StartupNotice onClose={() => setNoticeOpen(false)}/>}


      <div className="main">
        <nav className="side-rail" aria-label="表示切替">
          <button type="button" className={`rail-btn${leftTab === 'info' ? ' active' : ''}`} title="地震情報" aria-label="地震情報" aria-pressed={leftTab === 'info'} onClick={() => setLeftTab('info')}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>
            {(state === 2 || state === 3) && <span className="rail-dot"/>}
          </button>
          <button type="button" className={`rail-btn${leftTab === 'shake' ? ' active' : ''}`} title="強震モニター" aria-label="強震モニター" aria-pressed={leftTab === 'shake'} onClick={() => setLeftTab('shake')}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12h4l2-6 3 12 3-9 2 3h6"/></svg>
            {shakeDetection.detected && <span className="rail-dot"/>}
          </button>
          <button type="button" className={`rail-btn${leftTab === 'tsunami' ? ' active' : ''}`} title="津波情報" aria-label="津波情報" aria-pressed={leftTab === 'tsunami'} onClick={() => setLeftTab('tsunami')}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3L2 20h20L12 3z"/><path d="M12 10v5M12 17.5v.5"/></svg>
            {hasTsunami && <span className="rail-dot ok"/>}
          </button>
          <div className="rail-spacer"/>
          <button type="button" className="rail-btn" title="設定" aria-label="設定" onClick={() => setSettingsOpen(true)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>
          </button>
        </nav>
        <aside className="left-menu">
          <div className="left-title">{({ info: '地震情報', shake: '強震モニター', tsunami: '津波情報' } as const)[leftTab]}</div>
          {leftTab === 'tsunami' && tsunamiShown && tsu && <TsunamiPanelLive info={tsu} stale={tsunamiStale}/>}
          {leftTab === 'tsunami' && !tsunamiShown && <p className="tab-empty">津波の情報はありません</p>}
          {leftTab === 'info' && state !== 4 && banner.text !== '地震情報なし' && !(tsunamiShown && tsu && banner.text === tsu.label) && (<section className="card alert-card pager-host" aria-label="速報">
              <div className="alert-card-inner" style={(banner.cardBg ?? banner.bg) ? { background: banner.cardBg ?? banner.bg, color: banner.cardFg ?? banner.fg } : undefined}>
                <div className="alert-card-title">{banner.text}</div>
                {banner.facts.length > 0 && (<dl className="alert-card-facts">
                    {banner.facts.map(([k, v]) => (<div key={k}><dt>{k}</dt><dd>{v}</dd></div>))}
                  </dl>)}
              </div>
              {banner.pager && <Pager index={banner.pager.index} count={banner.pager.count}/>}
            </section>)}
          {leftTab === 'shake' && !shakeDetection.detected && <p className="tab-empty">揺れは検知されていません</p>}
          {leftTab === 'shake' && liveStations.length > 0 && (() => {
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
                  <div className="shake-group-head" style={c ? badgeStyle(c) : undefined}>震度{g.label}</div>
                  <div className="shake-places">
                    {items.map((st) => {
                        const pref = prefectureOfStation(st.code);
                        return <div key={st.code} className="shake-place">{pref ? `${pref}${st.name}` : st.name}</div>;
                    })}
                  </div>
                </div>);
            }
            const rest = all.length - shown;
            return (<section className="card shake-card" aria-label="揺れ検知" role="status" aria-live="polite">
                <div className="shake-card-title">揺れを検知</div>
                {nodes}
                {rest > 0 && <div className="shake-card-sub">ほか{rest}点</div>}
                <div className="shake-card-sub"><ClockText/> 現在・検知{all.length}点</div>
                <div className="shake-card-note">強震モニターによる参考表示です</div>
              </section>);
        })()}
          {leftTab === 'info' && (state === 2 || state === 3) && eewEvents.length >= 2 && (() => {
            const n = eewSorted.length;
            const idx = eewPage % n;
            const e = eewSorted[idx];
            const c = e.maxIntensityLabel ? INTENSITY_COLORS[e.maxIntensityLabel] : undefined;
            const active = quake?.eventId === e.eventId;
            return (<section className="card pager-host">
                <h2>発生中の地震 <span className="label">{eewEvents.length}件</span></h2>
                <div className="multi-list">
                  <button key={e.eventId ?? e.id} type="button" className={`multi-row${active ? ' active' : ''}`} onClick={() => setFocusEventId(active ? null : (e.eventId ?? null))}>
                    <span className="multi-int" style={c ? badgeStyle(c) : undefined}>{e.maxIntensityLabel ?? '-'}</span>
                    <span className="multi-name">{e.epicenterName}</span>
                    <span className="multi-sub">M{f1(e.mj)}{e.reportNumber !== undefined ? ` 第${e.reportNumber}報` : ''}</span>
                  </button>
                </div>
                <Pager index={idx} count={n}/>
              </section>);
        })()}

          {leftTab === 'info' && <section className="card history">
            <h2 className="history-title">地震履歴</h2>
            <div className="history-list">
              <HistoryList history={history} selectedId={state === 4 ? (selected?.id ?? liveQuake?.id) : undefined} onSelect={onSelectHistory}/>
            </div>
          </section>}
        </aside>

        <div className={`map-area layout-${paneCount}`} id="map-area">
          <div className="pane pane-main">
          <LiveMapView ariaLabel={mapLabel} fast={state === 2 || state === 3 || (state === 1 && liveQuake === null && localHypo !== null)} buildOverlays={buildOverlays} weather={weather} amedasMode={settings.layerAmedas === 'なし' ? null : (settings.layerAmedas as '気温' | '降水量')} weatherOpacity={settings.layerOpacity / 100} flyTo={flyTo} zoom={zoom} center={center} onCenterChange={setCenter} onFit={(z, c) => { setZoom(z); setCenter(c); }} fitToken={fitToken} shakeFitToken={shakeFitToken} cameraPoints={cameraPoints} eewActive={liveQuake !== null} homeToken={homeToken} autoFit={settings.autoZoomMode === '自動'} animateFit={settings.zoomAnim === '滑らか' && !reducedMotion} fitPaddingPx={settings.autoZoomPaddingPx} minFitSpanKm={settings.autoZoomMinSpanKm} kyoshinDots={kyoshinDots} oceanDots={oceanDots} shakeBoxes={shakeBoxes} highlightPrefs={eewPrefs} areaIntensities={state === 4 ? selected?.intensityAreas : undefined} forecastAreas={forecastAreas} forecastSynthesized={forecastInfo?.synthesized === true} focusEventId={focusEventId} idleQuake={state === 4 && selected ? (hasEpicenter(selected) ? selected : null) : (history[0] ?? null)} tsunamiCoasts={hasTsunami ? tsu?.coastLevels : undefined} onMapReady={(ok) => setMapStatus(ok ? 'done' : 'failed')}/>
          <KyoshinLegend />
          <div className={`map-clock${hasTsunami ? ' map-clock--tsunami' : ''}`}><ClockText/></div>
          <div className="map-controls">
            <button type="button" className="fit" aria-label="全国表示" onClick={resetView}><Icon src={fitIcon} size={24}/></button>
            <button type="button" aria-label="拡大" onClick={zoomIn}>＋</button>
            <div className="zoom-label">{Math.round(100 * Math.pow(2, zoom - 7))}%</div>
            <button type="button" aria-label="縮小" onClick={zoomOut}>－</button>
            <button type="button" aria-label="レイヤー" aria-pressed={layerMenuOpen} onClick={() => setLayerMenuOpen((v) => !v)}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="m3 13 9 5 9-5"/></svg>
            </button>
            <button type="button" aria-label="設定" onClick={() => setSettingsOpen(true)}><Icon src={settingsIcon} size={20}/></button>
          </div>
          {layerMenuOpen && (() => {
            const cycle = (key: 'layerRisk' | 'layerAmedas', opts: string[]) => changeSetting(key, opts[(opts.indexOf(settings[key]) + 1) % opts.length]);
            const riskOpts = ['なし', '土砂', '浸水'];
            const amedasOpts = ['なし', '気温', '降水量'];
            return (<div className="layer-menu" role="group" aria-label="地図のレイヤー">
              <div className="layer-menu-title">レイヤー<button type="button" className="layer-menu-close" aria-label="閉じる" onClick={() => setLayerMenuOpen(false)}>×</button></div>
              <button type="button" className={`layer-row${settings.layerRadar ? ' on' : ''}`} aria-pressed={settings.layerRadar} onClick={() => changeSetting('layerRadar', !settings.layerRadar)}><span>雨雲レーダー</span><b>{settings.layerRadar ? 'ON' : 'OFF'}</b></button>
              <button type="button" className={`layer-row${settings.layerRisk !== 'なし' ? ' on' : ''}`} onClick={() => cycle('layerRisk', riskOpts)}><span>キキクル</span><b>{settings.layerRisk}</b></button>
              <button type="button" className={`layer-row${settings.layerAmedas !== 'なし' ? ' on' : ''}`} onClick={() => cycle('layerAmedas', amedasOpts)}><span>アメダス</span><b>{settings.layerAmedas}</b></button>
              <button type="button" className={`layer-row${paneCount > 1 ? ' on' : ''}`} onClick={() => changeSetting('paneLayout', `${(paneCount % 5) + 1}画面`)}><span>画面分割</span><b>{paneCount}画面</b></button>
              <p className="layer-menu-note">重ねて表示できます。濃さは設定から変えられます。</p>
            </div>);
          })()}
          </div>
          {Array.from({ length: paneCount - 1 }, (_, i) => (
            <PaneMap key={i + 1} index={i + 1} slideshow={settings.paneSlideshow} slideSec={settings.paneSlideSec} defaults={PANE_DEFAULTS[i]} render={(a) => (
              <MapView weather={a.weather} amedasMode={a.amedasMode} weatherOpacity={settings.layerOpacity / 100} flyTo={null} zoom={a.zoom} center={a.center} onCenterChange={a.onCenterChange} onFit={a.onFit} fitToken={0} autoFit={false} quakes={[]} kyoshinDots={[]} oceanDots={[]} shakeBoxes={[]} highlightPrefs={[]} idleQuake={null} onMapReady={() => { }}/>
            )}/>
          ))}
        </div>

      </div>

      {settingsOpen && (<SettingsPanel settings={settings} onChange={changeSetting} onPreviewSound={previewSound} dev={dev} onDev={(name, on) => setDev((d) => ({ ...d, [name]: on }))} onClose={() => setSettingsOpen(false)} testTools={!import.meta.env.DEV ? undefined : (<TestPanel
        onAudioOn={() => setAudioOn(true)}
        onEew={(k) => emitEEW(makeEew(k))}
        onTsunami={(k) => { setTsunamiKeep(null); const t = makeTsunami(k); setTsunami(t ? { ...t, receivedAtMs: nowMs(), validUntilMs: nowMs() + 3600_000 } : null); }}
        onShake={(k) => runShake(k, (r, at) => processKyoshinFrame(r, at), () => { })}/>)}/>)}

      {devOn.length > 0 && (<aside className="dev-panel">
          {devOn.map((n) => <div key={n}>{n}: {devValue(n)}</div>)}
        </aside>)}

      <UpdateWatcher alertActive={eewEvents.length > 0 || hasTsunami || state === 2 || state === 3}/>
      <LoadingScreen done={!loading} items={[
            { label: '地震データ', status: quakeStatus },
            { label: '観測点データ', status: stationStatus },
            { label: '地図', status: mapStatus },
        ]}/>
    </div>);
}
export default App;
