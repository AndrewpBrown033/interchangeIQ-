import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  Flag,
  Footprints,
  HeartPulse,
  History,
  MapPin,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Star,
  Timer,
  Trash2,
  TrendingUp,
  Upload,
  User,
  Users,
  X,
  Zap,
  Volume2,
  VolumeX,
  Square,
} from 'lucide-react';
import {
  addLockScreenTimerCommandListener,
  computeRemainingSecondsFromTarget,
  computeTargetEndTimeMs,
  formatCountdownClock,
  formatLockScreenSubtitle,
  isLockScreenTimerSupported,
  startLockScreenTimer,
  stopLockScreenTimer,
  updateLockScreenTimer,
} from '../utils/lockScreenTimer';
import {
  Drill,
  LiveActivityCategory,
  LiveActivityMetricEntry,
  Player,
  TrainingSessionLog,
  TrainingState,
} from '../types';
import {
  type AppleFitnessActivityType,
  type AppleFitnessTodaySummary,
  type AppleFitnessWorkout,
  type GpsTrackPoint,
  buildGpxWorkoutXml,
  estimateCaloriesKcal,
  fetchAppleFitnessTodaySummary,
  fetchAppleFitnessWorkouts,
  formatDurationClock,
  formatPaceMinPerKm,
  haversineDistanceMeters,
  isAppleFitnessAvailable,
  isIOSCapacitorShell,
  parseAppleHealthOrGpxWorkouts,
  requestAppleFitnessPermission,
  saveWorkoutToAppleFitness,
} from '../utils/appleFitness';

interface LiveTrainingModalProps {
  isOpen: boolean;
  onClose: () => void;
  teamId?: string;
  teamName?: string;
  coachName?: string;
  players?: Player[];
  drills: Drill[];
  trainingState: TrainingState;
  logs: TrainingSessionLog[];
  onSaveLogs: (nextLogs: TrainingSessionLog[]) => void;
  onSyncPlayerCombine?: (payload: {
    playerId: string;
    date: string;
    sprint20m?: string;
    agilityTime?: string;
    standingVerticalCm?: number;
    timeTrial2km?: string;
    yoyoLevel?: string;
    note?: string;
  }) => void;
  initialContext?: {
    category?: LiveActivityCategory;
    drillId?: string;
    planId?: string;
  };
  inlineScreen?: boolean;
  containedInline?: boolean;
  onOpenUpdatePlan?: () => void;
  headerRightSlot?: React.ReactNode;
}

interface ActivityPreset {
  key: string;
  label: string;
  unit: string;
  placeholder: string;
  combineField?: 'sprint20m' | 'agilityTime' | 'standingVerticalCm' | 'timeTrial2km' | 'yoyoLevel';
  higherIsBetter: boolean;
}

const RUNNING_PRESETS: ActivityPreset[] = [
  { key: 'sprint_10m', label: '10m Sprint', unit: 's', placeholder: '1.85', higherIsBetter: false },
  {
    key: 'sprint_20m',
    label: '20m Sprint',
    unit: 's',
    placeholder: '3.25',
    combineField: 'sprint20m',
    higherIsBetter: false,
  },
  { key: 'sprint_40m', label: '40m Sprint', unit: 's', placeholder: '5.80', higherIsBetter: false },
  {
    key: 'agility',
    label: 'AFL Agility',
    unit: 's',
    placeholder: '8.70',
    combineField: 'agilityTime',
    higherIsBetter: false,
  },
  {
    key: 'run_2km',
    label: '2km Run',
    unit: 'mm:ss',
    placeholder: '08:30',
    combineField: 'timeTrial2km',
    higherIsBetter: false,
  },
  {
    key: 'yoyo',
    label: 'Yo-Yo Test',
    unit: 'lvl',
    placeholder: '15.2',
    combineField: 'yoyoLevel',
    higherIsBetter: true,
  },
  {
    key: 'beep_test',
    label: 'Beep Test',
    unit: 'lvl.shut',
    placeholder: '8.4',
    combineField: 'yoyoLevel',
    higherIsBetter: true,
  },
  {
    key: 'fitness_workout',
    label: 'Run / Walk (Fitness)',
    unit: 'km',
    placeholder: '3.20',
    higherIsBetter: true,
  },
  { key: 'run_custom', label: 'Custom Run', unit: 's', placeholder: '12.4', higherIsBetter: false },
];

const BEEP_LEVEL_DATA = [
  { level: 1, speed: 8.0, shuttles: 7 },
  { level: 2, speed: 9.0, shuttles: 8 },
  { level: 3, speed: 9.5, shuttles: 8 },
  { level: 4, speed: 10.0, shuttles: 9 },
  { level: 5, speed: 10.5, shuttles: 9 },
  { level: 6, speed: 11.0, shuttles: 10 },
  { level: 7, speed: 11.5, shuttles: 10 },
  { level: 8, speed: 12.0, shuttles: 11 },
  { level: 9, speed: 12.5, shuttles: 11 },
  { level: 10, speed: 13.0, shuttles: 11 },
  { level: 11, speed: 13.5, shuttles: 12 },
  { level: 12, speed: 14.0, shuttles: 12 },
  { level: 13, speed: 14.5, shuttles: 13 },
  { level: 14, speed: 15.0, shuttles: 13 },
  { level: 15, speed: 15.5, shuttles: 13 },
  { level: 16, speed: 16.0, shuttles: 14 },
  { level: 17, speed: 16.5, shuttles: 14 },
  { level: 18, speed: 17.0, shuttles: 15 },
  { level: 19, speed: 17.5, shuttles: 15 },
  { level: 20, speed: 18.0, shuttles: 16 },
  { level: 21, speed: 18.5, shuttles: 16 },
];

const BTA_COUNT_IN_START_SEC = 12.22; // Start beep timestamp in beep-test-academy-preview.mp3
const BTA_INTRO_END_SEC = 15.40; // End of spoken "Level 1, Shuttle 1" in preview clip
const BTA_PREVIEW_URL = '/audio/beep-test-academy-preview.mp3';
const BTA_LEVEL_BEEP_URL = '/audio/bta-level-beep.mp3';
const BTA_SHUTTLE_BEEP_URL = '/audio/bta-shuttle-beep.mp3';

function getShuttleDurationSec(speedKmh: number): number {
  const speedMs = (speedKmh * 1000) / 3600;
  return 20 / speedMs;
}

function getBeepStateAtTestTime(testSec: number): {
  level: number;
  shuttle: number;
  speed: number;
  totalShuttles: number;
  shuttleSecLeft: number;
  shuttleDuration: number;
  finished: boolean;
} {
  let remaining = Math.max(0, testSec);
  for (const lvl of BEEP_LEVEL_DATA) {
    const dur = getShuttleDurationSec(lvl.speed);
    const lvlTotal = dur * lvl.shuttles;
    if (remaining < lvlTotal) {
      const shuttleIdx = Math.min(lvl.shuttles - 1, Math.floor(remaining / dur));
      const inShuttle = remaining - shuttleIdx * dur;
      return {
        level: lvl.level,
        shuttle: shuttleIdx + 1,
        speed: lvl.speed,
        totalShuttles: lvl.shuttles,
        shuttleSecLeft: Math.max(0, dur - inShuttle),
        shuttleDuration: dur,
        finished: false,
      };
    }
    remaining -= lvlTotal;
  }
  const last = BEEP_LEVEL_DATA[BEEP_LEVEL_DATA.length - 1];
  return {
    level: last.level,
    shuttle: last.shuttles,
    speed: last.speed,
    totalShuttles: last.shuttles,
    shuttleSecLeft: 0,
    shuttleDuration: getShuttleDurationSec(last.speed),
    finished: true,
  };
}

const JUMPING_PRESETS: ActivityPreset[] = [
  {
    key: 'vert_standing',
    label: 'Standing Vertical Jump',
    unit: 'cm',
    placeholder: '48',
    combineField: 'standingVerticalCm',
    higherIsBetter: true,
  },
  {
    key: 'vert_running',
    label: 'Running Vertical Leap',
    unit: 'cm',
    placeholder: '58',
    higherIsBetter: true,
  },
  {
    key: 'broad_jump',
    label: 'Standing Broad Jump',
    unit: 'cm',
    placeholder: '195',
    higherIsBetter: true,
  },
  { key: 'pogo_hops', label: 'Pogo Reactive Hops', unit: 'reps', placeholder: '20', higherIsBetter: true },
  { key: 'jump_custom', label: 'Custom Jump', unit: 'cm', placeholder: '45', higherIsBetter: true },
];

const DRILL_COACH_TAGS = [
  'High Tempo',
  'Clean Hands',
  'Good Voice',
  'Sharp Reset',
  'Fatigue Late',
  'Repeat Next Week',
];

const GROUND_CONDITIONS: Array<'Dry' | 'Dewy' | 'Wet' | 'Indoor / Gym'> = [
  'Dry',
  'Dewy',
  'Wet',
  'Indoor / Gym',
];

function formatStopwatchMs(ms: number): string {
  const totalTenths = Math.floor(ms / 10);
  const hundredths = totalTenths % 100;
  const totalSeconds = Math.floor(ms / 1000);
  const secs = totalSeconds % 60;
  const mins = Math.floor(totalSeconds / 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

function formatRunInputFromMs(ms: number, unit: string): string {
  if (unit === 'mm:ss') {
    const totalSeconds = Math.round(ms / 1000);
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return (ms / 1000).toFixed(2);
}

function parseNumericMetric(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':');
    if (parts.length === 2) {
      const m = parseFloat(parts[0]);
      const s = parseFloat(parts[1]);
      if (!Number.isNaN(m) && !Number.isNaN(s)) return m * 60 + s;
    }
  }
  const num = parseFloat(trimmed.replace(/[^0-9.-]/g, ''));
  return Number.isNaN(num) ? undefined : num;
}

export default function LiveTrainingModal({
  isOpen,
  onClose,
  teamId,
  teamName,
  coachName,
  players = [],
  drills,
  trainingState,
  logs,
  onSaveLogs,
  onSyncPlayerCombine,
  initialContext,
  inlineScreen = false,
  containedInline = false,
  onOpenUpdatePlan,
  headerRightSlot,
}: LiveTrainingModalProps) {
  const todayStr = new Date().toISOString().slice(0, 10);

  // Outer modal tab: 'record' (live field entry) | 'session' (today's entries) | 'history' (past sessions)
  const [modalTab, setModalTab] = useState<'record' | 'session' | 'history'>('record');
  const [activeCategory, setActiveCategory] = useState<LiveActivityCategory>('running');

  // Session Metadata & Active Session Draft
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [sessionDate, setSessionDate] = useState<string>(todayStr);
  const [sessionTitle, setSessionTitle] = useState<string>('Field Training Session');
  const [groundCondition, setGroundCondition] = useState<'Dry' | 'Dewy' | 'Wet' | 'Indoor / Gym'>('Dry');
  const [attendanceCount, setAttendanceCount] = useState<number>(() => players.length || 16);
  const [sessionNote, setSessionNote] = useState<string>('');
  const [entries, setEntries] = useState<LiveActivityMetricEntry[]>([]);
  const [syncCombineEnabled, setSyncCombineEnabled] = useState<boolean>(true);
  const [justSavedMsg, setJustSavedMsg] = useState<string | null>(null);

  // Selected athlete ('team' for squad-wide or player.id)
  const availablePlayers = useMemo(
    () => players.filter((p) => p.status !== 'away'),
    [players]
  );
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>('team');
  const [customAthleteName, setCustomAthleteName] = useState<string>('');
  const [playerSearch, setPlayerSearch] = useState<string>('');

  // Live Stopwatch state (works reliably via requestAnimationFrame / interval with start timestamp)
  const [swRunning, setSwRunning] = useState<boolean>(false);
  const [swElapsedMs, setSwElapsedMs] = useState<number>(0);
  const swStartRef = useRef<number | null>(null);
  const swAccumulatedRef = useRef<number>(0);
  const [swLaps, setSwLaps] = useState<number[]>([]);

  // Running input state
  const [runPresetKey, setRunPresetKey] = useState<string>('sprint_20m');
  const [customRunLabel, setCustomRunLabel] = useState<string>('150m Shuttle');
  const [runValue, setRunValue] = useState<string>('');
  const [runNote, setRunNote] = useState<string>('');

  // Jumping input state
  const [jumpPresetKey, setJumpPresetKey] = useState<string>('vert_standing');
  const [customJumpLabel, setCustomJumpLabel] = useState<string>('Single-Leg Hop');
  const [jumpValue, setJumpValue] = useState<string>('');
  const [jumpNote, setJumpNote] = useState<string>('');

  // Beep Test Pacer & Official Audio State
  const [beepRunning, setBeepRunning] = useState<boolean>(false);
  const [beepLevel, setBeepLevel] = useState<number>(1);
  const [beepShuttle, setBeepShuttle] = useState<number>(1);
  const [beepElapsedSec, setBeepElapsedSec] = useState<number>(0);
  const [beepShuttleSecLeft, setBeepShuttleSecLeft] = useState<number>(() =>
    getShuttleDurationSec(BEEP_LEVEL_DATA[0].speed)
  );
  const [beepSoundEnabled, setBeepSoundEnabled] = useState<boolean>(true);
  const [beepWithCountIn, setBeepWithCountIn] = useState<boolean>(true);
  const [beepPhase, setBeepPhase] = useState<'idle' | 'count_in' | 'running' | 'completed'>('idle');
  const [beepCountInLeft, setBeepCountInLeft] = useState<number>(BTA_COUNT_IN_START_SEC);
  const [customBeepAudioUrl, setCustomBeepAudioUrl] = useState<string | null>(null);
  const [customBeepAudioName, setCustomBeepAudioName] = useState<string>('');
  const [beepAudioError, setBeepAudioError] = useState<string | null>(null);

  const beepTimerRef = useRef<number | null>(null);
  const beepIntroAudioRef = useRef<HTMLAudioElement | null>(null);
  const beepCustomAudioRef = useRef<HTMLAudioElement | null>(null);
  const beepLevelAudioRef = useRef<HTMLAudioElement | null>(null);
  const beepShuttleAudioRef = useRef<HTMLAudioElement | null>(null);
  const beepAudioCtxRef = useRef<AudioContext | null>(null);
  const beepLevelBufRef = useRef<AudioBuffer | null>(null);
  const beepShuttleBufRef = useRef<AudioBuffer | null>(null);
  const beepLastTickRef = useRef<number>(0);
  const beepTestElapsedRef = useRef<number>(0);
  const beepPrevLevelRef = useRef<number>(1);
  const beepPrevShuttleRef = useRef<number>(1);
  const beepFileInputRef = useRef<HTMLInputElement | null>(null);

  const currentBeepData = useMemo(() => {
    return BEEP_LEVEL_DATA.find((l) => l.level === beepLevel) || BEEP_LEVEL_DATA[0];
  }, [beepLevel]);

  // Preload official Beep Test Academy audio buffers + clean up object URLs on unmount
  useEffect(() => {
    let cancelled = false;
    const preloadBuffers = async () => {
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = beepAudioCtxRef.current || new AudioCtx();
        beepAudioCtxRef.current = ctx;

        const [lvlRes, shutRes] = await Promise.all([
          fetch(BTA_LEVEL_BEEP_URL),
          fetch(BTA_SHUTTLE_BEEP_URL),
        ]);
        if (cancelled) return;
        if (lvlRes.ok) {
          const arr = await lvlRes.arrayBuffer();
          beepLevelBufRef.current = await ctx.decodeAudioData(arr);
        }
        if (shutRes.ok) {
          const arr = await shutRes.arrayBuffer();
          beepShuttleBufRef.current = await ctx.decodeAudioData(arr);
        }
      } catch {
        // Fallback to <audio> elements / synth if decode fails
      }
    };
    preloadBuffers();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (customBeepAudioUrl) URL.revokeObjectURL(customBeepAudioUrl);
    };
  }, [customBeepAudioUrl]);

  // Keep <audio> mute state synced
  useEffect(() => {
    if (beepIntroAudioRef.current) beepIntroAudioRef.current.muted = !beepSoundEnabled;
    if (beepCustomAudioRef.current) beepCustomAudioRef.current.muted = !beepSoundEnabled;
    if (beepLevelAudioRef.current) beepLevelAudioRef.current.muted = !beepSoundEnabled;
    if (beepShuttleAudioRef.current) beepShuttleAudioRef.current.muted = !beepSoundEnabled;
  }, [beepSoundEnabled]);

  const playBeepTone = (type: 'single' | 'triple' | 'start') => {
    if (!beepSoundEnabled) return;
    const ctx = beepAudioCtxRef.current;
    const buf = type === 'single' ? beepShuttleBufRef.current : beepLevelBufRef.current;

    if (ctx && buf) {
      try {
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        const source = ctx.createBufferSource();
        source.buffer = buf;
        source.connect(ctx.destination);
        source.start(0);
        return;
      } catch {
        // fall through to HTMLAudio / oscillator
      }
    }

    const fallbackEl = type === 'single' ? beepShuttleAudioRef.current : beepLevelAudioRef.current;
    if (fallbackEl) {
      try {
        fallbackEl.currentTime = 0;
        fallbackEl.play().catch(() => {});
        return;
      } catch {
        // fall through
      }
    }

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const fallbackCtx = beepAudioCtxRef.current || new AudioCtx();
      beepAudioCtxRef.current = fallbackCtx;
      const osc = fallbackCtx.createOscillator();
      const gain = fallbackCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(type === 'single' ? 880 : 1046.5, fallbackCtx.currentTime);
      gain.gain.setValueAtTime(0.35, fallbackCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, fallbackCtx.currentTime + (type === 'single' ? 0.22 : 0.65));
      osc.connect(gain);
      gain.connect(fallbackCtx.destination);
      osc.start(fallbackCtx.currentTime);
      osc.stop(fallbackCtx.currentTime + (type === 'single' ? 0.24 : 0.68));
    } catch {}
  };

  const resetBeepTest = () => {
    setBeepRunning(false);
    setBeepPhase('idle');
    setBeepLevel(1);
    setBeepShuttle(1);
    setBeepElapsedSec(0);
    setBeepCountInLeft(BTA_COUNT_IN_START_SEC);
    setBeepShuttleSecLeft(getShuttleDurationSec(BEEP_LEVEL_DATA[0].speed));
    beepTestElapsedRef.current = 0;
    beepPrevLevelRef.current = 1;
    beepPrevShuttleRef.current = 1;
    setBeepAudioError(null);
    if (beepIntroAudioRef.current) {
      beepIntroAudioRef.current.pause();
      beepIntroAudioRef.current.currentTime = 0;
    }
    if (beepCustomAudioRef.current) {
      beepCustomAudioRef.current.pause();
      beepCustomAudioRef.current.currentTime = 0;
    }
  };

  const toggleBeepPlayback = () => {
    setBeepAudioError(null);
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = beepAudioCtxRef.current || new AudioCtx();
        beepAudioCtxRef.current = ctx;
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
      }
    } catch {}

    // If user uploaded a custom full MP3 track from Beep Test Academy
    if (customBeepAudioUrl && beepCustomAudioRef.current) {
      const audioEl = beepCustomAudioRef.current;
      audioEl.muted = !beepSoundEnabled;
      if (beepRunning) {
        audioEl.pause();
        setBeepRunning(false);
      } else {
        audioEl.play().then(() => {
          setBeepRunning(true);
        }).catch(() => {
          setBeepAudioError('Tap Play again or unmute your device to hear the audio track.');
        });
      }
      return;
    }

    if (beepRunning) {
      setBeepRunning(false);
      if (beepIntroAudioRef.current && !beepIntroAudioRef.current.paused) {
        beepIntroAudioRef.current.pause();
      }
      return;
    }

    // Starting fresh from idle
    if (beepPhase === 'idle' || beepPhase === 'completed') {
      beepTestElapsedRef.current = 0;
      beepPrevLevelRef.current = 1;
      beepPrevShuttleRef.current = 1;
      setBeepLevel(1);
      setBeepShuttle(1);
      setBeepElapsedSec(0);
      setBeepShuttleSecLeft(getShuttleDurationSec(BEEP_LEVEL_DATA[0].speed));

      if (beepWithCountIn && beepIntroAudioRef.current) {
        const introEl = beepIntroAudioRef.current;
        introEl.muted = !beepSoundEnabled;
        introEl.currentTime = 0;
        introEl.play().catch(() => {
          setBeepAudioError('Tap again if audio was blocked by browser autoplay rules.');
        });
        setBeepPhase('count_in');
        setBeepCountInLeft(BTA_COUNT_IN_START_SEC);
      } else {
        setBeepPhase('running');
        playBeepTone('start');
      }
      beepLastTickRef.current = performance.now();
      setBeepRunning(true);
      return;
    }

    // Resuming from pause
    if (beepPhase === 'count_in' && beepIntroAudioRef.current) {
      beepIntroAudioRef.current.muted = !beepSoundEnabled;
      beepIntroAudioRef.current.play().catch(() => {});
    }
    beepLastTickRef.current = performance.now();
    setBeepRunning(true);
  };

  useEffect(() => {
    if (!beepRunning || customBeepAudioUrl) {
      if (beepTimerRef.current) window.clearInterval(beepTimerRef.current);
      return;
    }

    beepLastTickRef.current = performance.now();

    beepTimerRef.current = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.25, Math.max(0, (now - beepLastTickRef.current) / 1000));
      beepLastTickRef.current = now;

      if (beepPhase === 'count_in') {
        const introEl = beepIntroAudioRef.current;
        if (introEl && !introEl.paused && !introEl.ended) {
          const cur = introEl.currentTime;
          const remainingCountIn = Math.max(0, BTA_COUNT_IN_START_SEC - cur);
          setBeepCountInLeft(remainingCountIn);
          if (cur >= BTA_COUNT_IN_START_SEC) {
            beepTestElapsedRef.current = cur - BTA_COUNT_IN_START_SEC;
            setBeepPhase('running');
          }
          return;
        }
        // Fallback count-in timer if intro audio finished early or paused
        setBeepCountInLeft((prev) => {
          const next = prev - dt;
          if (next <= 0) {
            beepTestElapsedRef.current = 0;
            setBeepPhase('running');
            playBeepTone('start');
            return 0;
          }
          return next;
        });
        return;
      }

      // Stop intro preview audio cleanly after spoken "Level 1, Shuttle 1" so Shuttle 1 beep (21.2s) triggers cleanly once
      if (beepIntroAudioRef.current && !beepIntroAudioRef.current.paused && beepIntroAudioRef.current.currentTime >= BTA_INTRO_END_SEC) {
        beepIntroAudioRef.current.pause();
      }

      beepTestElapsedRef.current += dt;
      const elapsed = beepTestElapsedRef.current;
      const state = getBeepStateAtTestTime(elapsed);

      setBeepElapsedSec(elapsed);
      setBeepShuttleSecLeft(state.shuttleSecLeft);

      if (state.finished) {
        playBeepTone('triple');
        setBeepRunning(false);
        setBeepPhase('completed');
        return;
      }

      if (state.level !== beepPrevLevelRef.current) {
        beepPrevLevelRef.current = state.level;
        beepPrevShuttleRef.current = state.shuttle;
        setBeepLevel(state.level);
        setBeepShuttle(state.shuttle);
        playBeepTone('triple');
      } else if (state.shuttle !== beepPrevShuttleRef.current) {
        beepPrevShuttleRef.current = state.shuttle;
        setBeepShuttle(state.shuttle);
        playBeepTone('single');
      }
    }, 50);

    return () => {
      if (beepTimerRef.current) window.clearInterval(beepTimerRef.current);
    };
  }, [beepRunning, beepPhase, customBeepAudioUrl, beepSoundEnabled]);

  useEffect(() => {
    if (!isOpen) {
      setBeepRunning(false);
      if (beepIntroAudioRef.current) beepIntroAudioRef.current.pause();
      if (beepCustomAudioRef.current) beepCustomAudioRef.current.pause();
    }
  }, [isOpen]);

  // Apple Fitness & Live Run / Walk Recorder State
  const [fitnessNativeAvailable, setFitnessNativeAvailable] = useState<boolean>(() => isIOSCapacitorShell());
  const [fitnessAuthorized, setFitnessAuthorized] = useState<boolean>(false);
  const [fitnessSyncing, setFitnessSyncing] = useState<boolean>(false);
  const [fitnessStatusMsg, setFitnessStatusMsg] = useState<string | null>(null);
  const [fitnessTodaySummary, setFitnessTodaySummary] = useState<AppleFitnessTodaySummary | null>(null);
  const [fitnessWorkouts, setFitnessWorkouts] = useState<AppleFitnessWorkout[]>([]);
  const [fitnessActivityType, setFitnessActivityType] = useState<AppleFitnessActivityType>('running');
  const [fitnessRecording, setFitnessRecording] = useState<boolean>(false);
  const [fitnessElapsedSec, setFitnessElapsedSec] = useState<number>(0);
  const [fitnessDistanceMeters, setFitnessDistanceMeters] = useState<number>(0);
  const [fitnessManualKm, setFitnessManualKm] = useState<string>('');
  const [fitnessGpsActive, setFitnessGpsActive] = useState<boolean>(false);
  const [fitnessTrackPoints, setFitnessTrackPoints] = useState<GpsTrackPoint[]>([]);
  const [fitnessSaving, setFitnessSaving] = useState<boolean>(false);

  const fitnessStartedAtRef = useRef<number | null>(null);
  const fitnessAccumSecRef = useRef<number>(0);
  const fitnessTickRef = useRef<number | null>(null);
  const fitnessWatchIdRef = useRef<number | null>(null);
  const fitnessLastCoordRef = useRef<GpsTrackPoint | null>(null);
  const fitnessImportInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    isAppleFitnessAvailable().then((avail) => {
      if (active) setFitnessNativeAvailable(avail);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!fitnessRecording) {
      if (fitnessTickRef.current) window.clearInterval(fitnessTickRef.current);
      return;
    }
    fitnessStartedAtRef.current = performance.now();
    fitnessTickRef.current = window.setInterval(() => {
      if (fitnessStartedAtRef.current !== null) {
        const delta = (performance.now() - fitnessStartedAtRef.current) / 1000;
        setFitnessElapsedSec(fitnessAccumSecRef.current + delta);
      }
    }, 500);

    return () => {
      if (fitnessTickRef.current) window.clearInterval(fitnessTickRef.current);
    };
  }, [fitnessRecording]);

  useEffect(() => {
    if (!isOpen) {
      if (fitnessRecording && fitnessStartedAtRef.current !== null) {
        fitnessAccumSecRef.current += (performance.now() - fitnessStartedAtRef.current) / 1000;
        fitnessStartedAtRef.current = null;
      }
      setFitnessRecording(false);
      if (fitnessWatchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(fitnessWatchIdRef.current);
        fitnessWatchIdRef.current = null;
      }
      setFitnessGpsActive(false);
    }
  }, [isOpen, fitnessRecording]);

  useEffect(() => {
    return () => {
      if (fitnessWatchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(fitnessWatchIdRef.current);
      }
    };
  }, []);

  const effectiveFitnessDistanceMeters = useMemo(() => {
    const manualNum = parseFloat(fitnessManualKm);
    if (!Number.isNaN(manualNum) && manualNum > 0) {
      return manualNum * 1000;
    }
    return fitnessDistanceMeters;
  }, [fitnessManualKm, fitnessDistanceMeters]);

  const effectiveFitnessCalories = useMemo(() => {
    return estimateCaloriesKcal(fitnessActivityType, fitnessElapsedSec, effectiveFitnessDistanceMeters);
  }, [fitnessActivityType, fitnessElapsedSec, effectiveFitnessDistanceMeters]);

  const stopGpsWatcher = () => {
    if (fitnessWatchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(fitnessWatchIdRef.current);
      fitnessWatchIdRef.current = null;
    }
    setFitnessGpsActive(false);
  };

  const handleToggleFitnessRecording = () => {
    setFitnessStatusMsg(null);
    if (fitnessRecording) {
      if (fitnessStartedAtRef.current !== null) {
        fitnessAccumSecRef.current += (performance.now() - fitnessStartedAtRef.current) / 1000;
        fitnessStartedAtRef.current = null;
      }
      setFitnessRecording(false);
      stopGpsWatcher();
      return;
    }

    setFitnessRecording(true);
    if ('geolocation' in navigator) {
      try {
        setFitnessGpsActive(true);
        fitnessWatchIdRef.current = navigator.geolocation.watchPosition(
          (pos) => {
            const nextPt: GpsTrackPoint = {
              lat: pos.coords.latitude,
              lon: pos.coords.longitude,
              ele: typeof pos.coords.altitude === 'number' ? pos.coords.altitude : undefined,
              timestampMs: pos.timestamp || Date.now(),
            };
            const prev = fitnessLastCoordRef.current;
            if (prev) {
              const seg = haversineDistanceMeters(prev.lat, prev.lon, nextPt.lat, nextPt.lon);
              if (seg >= 2 && seg < 250) {
                setFitnessDistanceMeters((d) => d + seg);
              }
            }
            fitnessLastCoordRef.current = nextPt;
            setFitnessTrackPoints((pts) => [...pts, nextPt]);
          },
          () => {
            setFitnessGpsActive(false);
          },
          { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
        );
      } catch {
        setFitnessGpsActive(false);
      }
    }
  };

  const handleResetFitnessRecording = () => {
    setFitnessRecording(false);
    stopGpsWatcher();
    fitnessStartedAtRef.current = null;
    fitnessAccumSecRef.current = 0;
    fitnessLastCoordRef.current = null;
    setFitnessElapsedSec(0);
    setFitnessDistanceMeters(0);
    setFitnessManualKm('');
    setFitnessTrackPoints([]);
    setFitnessStatusMsg(null);
  };

  const handleSyncAppleFitness = async () => {
    setFitnessSyncing(true);
    setFitnessStatusMsg(null);
    try {
      const authRes = await requestAppleFitnessPermission();
      setFitnessAuthorized(authRes.authorized);
      if (!authRes.authorized) {
        setFitnessStatusMsg(authRes.reason || 'Apple Health permission was not granted.');
        return;
      }
      const [summary, workouts] = await Promise.all([
        fetchAppleFitnessTodaySummary(),
        fetchAppleFitnessWorkouts(30, 30),
      ]);
      if (summary) setFitnessTodaySummary(summary);
      setFitnessWorkouts(workouts);
      setFitnessStatusMsg(
        workouts.length > 0
          ? `Synced ${workouts.length} Apple Fitness workout${workouts.length === 1 ? '' : 's'}.`
          : 'Connected to Apple Health. No recent workouts found in the past 30 days.'
      );
    } catch (err) {
      setFitnessStatusMsg(err instanceof Error ? err.message : 'Failed to sync Apple Fitness.');
    } finally {
      setFitnessSyncing(false);
    }
  };

  const getFitnessActivityLabel = (type: AppleFitnessActivityType): string => {
    switch (type) {
      case 'running':
        return 'Outdoor Run';
      case 'walking':
        return 'Outdoor Walk';
      case 'hiit':
        return 'HIIT / Conditioning';
      case 'football':
        return 'Field Conditioning';
      case 'strength':
        return 'Strength Session';
      default:
        return 'Workout';
    }
  };

  const handleSaveAndSyncFitnessWorkout = async () => {
    const durationSec = Math.max(1, Math.round(fitnessElapsedSec));
    const distMeters = Math.round(effectiveFitnessDistanceMeters);
    if (durationSec < 5 && distMeters <= 0) {
      setFitnessStatusMsg('Record at least a few seconds or enter a distance in km before saving.');
      return;
    }

    setFitnessRecording(false);
    stopGpsWatcher();
    setFitnessSaving(true);
    setFitnessStatusMsg(null);

    const endIso = new Date().toISOString();
    const startIso = new Date(Date.now() - durationSec * 1000).toISOString();
    const activityLabel = getFitnessActivityLabel(fitnessActivityType);
    const distKm = distMeters / 1000;
    const paceStr = formatPaceMinPerKm(durationSec, distMeters);
    const clockStr = formatDurationClock(durationSec);
    const kcal = estimateCaloriesKcal(fitnessActivityType, durationSec, distMeters);

    const entryValue = distKm > 0 ? distKm.toFixed(2) : clockStr;
    const entryUnit = distKm > 0 ? 'km' : 'mm:ss';

    addEntry({
      id: `entry-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      category: 'running',
      activityKey: `fitness_${fitnessActivityType}`,
      label: activityLabel,
      playerId: resolvedPlayerId,
      playerName: resolvedAthleteName,
      playerNumber: resolvedAthleteNumber,
      value: entryValue,
      numericValue: distKm > 0 ? distKm : durationSec,
      unit: entryUnit,
      note: `${clockStr} · ${paceStr} · ${kcal} kcal${fitnessNativeAvailable ? ' · Apple Fitness' : ''}`,
      recordedAt: Date.now(),
    });

    if (fitnessNativeAvailable) {
      const saveRes = await saveWorkoutToAppleFitness({
        activityType: fitnessActivityType,
        startDate: startIso,
        endDate: endIso,
        durationSec,
        distanceMeters: distMeters,
        caloriesKcal: kcal,
        title: `${activityLabel} (${teamName || 'InterchangeIQ'})`,
      });
      if (saveRes.saved) {
        setJustSavedMsg(`Logged & saved ${activityLabel} to Apple Fitness`);
        setFitnessStatusMsg(`Saved to Apple Health & Apple Fitness (${clockStr}${distKm > 0 ? `, ${distKm.toFixed(2)} km` : ''}).`);
        if (fitnessAuthorized) {
          fetchAppleFitnessWorkouts(30, 30).then(setFitnessWorkouts).catch(() => {});
        }
      } else {
        setJustSavedMsg(`Logged ${activityLabel} to session`);
        setFitnessStatusMsg(saveRes.error || 'Saved to training log. Connect Apple Health above to write to Apple Fitness.');
      }
    } else {
      setJustSavedMsg(`Logged ${activityLabel} to session`);
      setFitnessStatusMsg(
        `Saved ${activityLabel} (${clockStr}${distKm > 0 ? `, ${distKm.toFixed(2)} km` : ''}) to session log.`
      );
    }

    window.setTimeout(() => setJustSavedMsg(null), 2800);
    setFitnessSaving(false);
  };

  const handleImportFitnessFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseAppleHealthOrGpxWorkouts(text, file.name);
      if (parsed.length === 0) {
        setFitnessStatusMsg('No Run, Walk, or Workout entries found in that Apple Health XML or GPX file.');
      } else {
        setFitnessWorkouts(parsed);
        setFitnessStatusMsg(`Imported ${parsed.length} workout${parsed.length === 1 ? '' : 's'} from ${file.name}.`);
      }
    } catch {
      setFitnessStatusMsg('Could not read that file. Export export.xml from Apple Health or select a .gpx file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleDownloadGpx = () => {
    if (fitnessTrackPoints.length === 0) return;
    const endIso = new Date().toISOString();
    const startIso = new Date(fitnessTrackPoints[0].timestampMs).toISOString();
    const xml = buildGpxWorkoutXml({
      title: `${getFitnessActivityLabel(fitnessActivityType)} - InterchangeIQ`,
      activityType: fitnessActivityType,
      startDate: startIso,
      endDate: endIso,
      points: fitnessTrackPoints,
    });
    const blob = new Blob([xml], { type: 'application/gpx+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `interchangeiq-${fitnessActivityType}-${new Date().toISOString().slice(0, 10)}.gpx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLogSyncedWorkout = (w: AppleFitnessWorkout) => {
    const distKm = w.distanceMeters / 1000;
    const clockStr = formatDurationClock(w.durationSec);
    const paceStr = formatPaceMinPerKm(w.durationSec, w.distanceMeters);
    addEntry({
      id: `entry-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      category: 'running',
      activityKey: `fitness_${w.activityType}`,
      label: `${w.activityLabel} (${w.sourceName})`,
      playerId: resolvedPlayerId,
      playerName: resolvedAthleteName,
      playerNumber: resolvedAthleteNumber,
      value: distKm > 0.05 ? distKm.toFixed(2) : clockStr,
      numericValue: distKm > 0.05 ? distKm : w.durationSec,
      unit: distKm > 0.05 ? 'km' : 'mm:ss',
      note: `${clockStr} · ${paceStr}${w.caloriesKcal > 0 ? ` · ${Math.round(w.caloriesKcal)} kcal` : ''} · Apple Fitness`,
      recordedAt: Date.now(),
    });
    setJustSavedMsg(`Logged ${w.activityLabel} from Apple Fitness`);
    window.setTimeout(() => setJustSavedMsg(null), 2400);
  };

  // Drill logging & Drill Countdown Timer state (mirrors to iPhone Lock Screen & Apple Watch)
  const [selectedDrillId, setSelectedDrillId] = useState<string>(
    () => initialContext?.drillId || trainingState.activeId || drills[0]?.id || ''
  );
  const [drillMinsActual, setDrillMinsActual] = useState<string>('10');
  const [drillRating, setDrillRating] = useState<number>(4);
  const [drillTags, setDrillTags] = useState<string[]>([]);
  const [drillNote, setDrillNote] = useState<string>('');
  const [drillCountdownTotalSec, setDrillCountdownTotalSec] = useState<number>(600);
  const [drillCountdownSec, setDrillCountdownSec] = useState<number>(0);
  const [drillCountdownRunning, setDrillCountdownRunning] = useState<boolean>(false);
  const drillCountdownTargetRef = useRef<number | null>(null);
  const lockScreenSupported = useMemo(() => isLockScreenTimerSupported(), []);

  // General field note input
  const [quickNoteTitle, setQuickNoteTitle] = useState<string>('Field Observation');
  const [quickNoteBody, setQuickNoteBody] = useState<string>('');

  // History filter
  const [historyFilter, setHistoryFilter] = useState<string>('');

  // Initialize context whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    setModalTab('record');
    setJustSavedMsg(null);
    if (initialContext?.category) {
      setActiveCategory(initialContext.category);
    }
    if (initialContext?.drillId) {
      setSelectedDrillId(initialContext.drillId);
      const linked = drills.find((d) => d.id === initialContext.drillId);
      if (linked) setDrillMinsActual(String(linked.mins || 10));
    }
    if (initialContext?.planId) {
      const linkedPlan = trainingState.plans.find((p) => p.id === initialContext.planId);
      if (linkedPlan) {
        setSessionTitle(linkedPlan.name);
        if (linkedPlan.drills[0]) setSelectedDrillId(linkedPlan.drills[0]);
      }
    }
  }, [isOpen, initialContext?.category, initialContext?.drillId, initialContext?.planId]);

  // Wall-clock drill countdown tick & Lock Screen / Apple Watch command listener
  useEffect(() => {
    if (!drillCountdownRunning) return;
    if (drillCountdownTargetRef.current === null && drillCountdownSec > 0) {
      drillCountdownTargetRef.current = computeTargetEndTimeMs(drillCountdownSec);
    }

    const tick = () => {
      if (drillCountdownTargetRef.current === null) return;
      const nextRem = computeRemainingSecondsFromTarget(drillCountdownTargetRef.current);
      setDrillCountdownSec(nextRem);
      if (nextRem <= 0) {
        drillCountdownTargetRef.current = null;
        setDrillCountdownRunning(false);
        void stopLockScreenTimer();
      }
    };

    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [drillCountdownRunning]);

  useEffect(() => {
    if (drillCountdownSec <= 0 && !drillCountdownRunning) return;
    const selectedDrillObj = drills.find((d) => d.id === selectedDrillId);
    const drillLabel = selectedDrillObj?.title || 'Field Drill';
    const subLabel = selectedDrillObj?.cat || sessionTitle || 'Live Training';

    return addLockScreenTimerCommandListener((command) => {
      if (command === 'pause') {
        const rem =
          drillCountdownTargetRef.current !== null
            ? computeRemainingSecondsFromTarget(drillCountdownTargetRef.current)
            : drillCountdownSec;
        drillCountdownTargetRef.current = null;
        setDrillCountdownSec(rem);
        setDrillCountdownRunning(false);
        void updateLockScreenTimer({
          title: drillLabel,
          subtitle: formatLockScreenSubtitle(false, subLabel),
          totalSeconds: drillCountdownTotalSec,
          remainingSeconds: rem,
          running: false,
        });
      } else if (command === 'play') {
        const rem = drillCountdownSec > 0 ? drillCountdownSec : drillCountdownTotalSec;
        drillCountdownTargetRef.current = computeTargetEndTimeMs(rem);
        setDrillCountdownSec(rem);
        setDrillCountdownRunning(true);
        void startLockScreenTimer({
          title: drillLabel,
          subtitle: formatLockScreenSubtitle(true, subLabel),
          totalSeconds: drillCountdownTotalSec,
          remainingSeconds: rem,
          running: true,
        });
      } else if (command === 'toggle') {
        if (drillCountdownRunning) {
          const rem =
            drillCountdownTargetRef.current !== null
              ? computeRemainingSecondsFromTarget(drillCountdownTargetRef.current)
              : drillCountdownSec;
          drillCountdownTargetRef.current = null;
          setDrillCountdownSec(rem);
          setDrillCountdownRunning(false);
          void updateLockScreenTimer({
            title: drillLabel,
            subtitle: formatLockScreenSubtitle(false, subLabel),
            totalSeconds: drillCountdownTotalSec,
            remainingSeconds: rem,
            running: false,
          });
        } else {
          const rem = drillCountdownSec > 0 ? drillCountdownSec : drillCountdownTotalSec;
          drillCountdownTargetRef.current = computeTargetEndTimeMs(rem);
          setDrillCountdownSec(rem);
          setDrillCountdownRunning(true);
          void startLockScreenTimer({
            title: drillLabel,
            subtitle: formatLockScreenSubtitle(true, subLabel),
            totalSeconds: drillCountdownTotalSec,
            remainingSeconds: rem,
            running: true,
          });
        }
      } else if (command === 'end') {
        drillCountdownTargetRef.current = null;
        setDrillCountdownRunning(false);
        setDrillCountdownSec(0);
        void stopLockScreenTimer();
      }
    });
  }, [drillCountdownRunning, drillCountdownSec, drillCountdownTotalSec, selectedDrillId, drills, sessionTitle]);

  // Stopwatch loop
  useEffect(() => {
    if (!swRunning) return;
    swStartRef.current = performance.now();
    const id = window.setInterval(() => {
      if (swStartRef.current !== null) {
        setSwElapsedMs(swAccumulatedRef.current + (performance.now() - swStartRef.current));
      }
    }, 31);
    return () => {
      window.clearInterval(id);
      if (swStartRef.current !== null) {
        swAccumulatedRef.current += performance.now() - swStartRef.current;
        swStartRef.current = null;
      }
    };
  }, [swRunning]);

  const handleToggleStopwatch = () => {
    if (swRunning) {
      setSwRunning(false);
    } else {
      setSwRunning(true);
    }
  };

  const handleResetStopwatch = () => {
    setSwRunning(false);
    swStartRef.current = null;
    swAccumulatedRef.current = 0;
    setSwElapsedMs(0);
    setSwLaps([]);
  };

  const handleLapStopwatch = () => {
    const current = swElapsedMs;
    if (current <= 0) return;
    setSwLaps((prev) => [current, ...prev].slice(0, 8));
    const preset = RUNNING_PRESETS.find((p) => p.key === runPresetKey) || RUNNING_PRESETS[1];
    setRunValue(formatRunInputFromMs(current, preset.unit));
  };

  const handleUseStopwatchForRun = () => {
    const current = swElapsedMs;
    if (current <= 0) return;
    const preset = RUNNING_PRESETS.find((p) => p.key === runPresetKey) || RUNNING_PRESETS[1];
    setRunValue(formatRunInputFromMs(current, preset.unit));
  };

  if (!isOpen) return null;

  const activePlayerObj =
    selectedPlayerId !== 'team'
      ? players.find((p) => p.id === selectedPlayerId)
      : undefined;

  const resolvedAthleteName = activePlayerObj
    ? activePlayerObj.name
    : customAthleteName.trim() || undefined;
  const resolvedAthleteNumber = activePlayerObj ? activePlayerObj.number : undefined;
  const resolvedPlayerId = activePlayerObj ? activePlayerObj.id : undefined;

  const filteredRoster = availablePlayers.filter((p) => {
    if (!playerSearch.trim()) return true;
    const q = playerSearch.toLowerCase();
    return p.name.toLowerCase().includes(q) || String(p.number).includes(q);
  });

  const activePlan = trainingState.plans.find((p) => p.id === trainingState.activePlanId);
  const planDrills = (activePlan?.drills || [])
    .map((id) => drills.find((d) => d.id === id))
    .filter(Boolean) as Drill[];

  const activeRunPreset = RUNNING_PRESETS.find((p) => p.key === runPresetKey) || RUNNING_PRESETS[1];
  const activeJumpPreset = JUMPING_PRESETS.find((p) => p.key === jumpPresetKey) || JUMPING_PRESETS[0];

  const advanceToNextPlayer = () => {
    if (!activePlayerObj || filteredRoster.length <= 1) return;
    const idx = filteredRoster.findIndex((p) => p.id === activePlayerObj.id);
    if (idx >= 0) {
      const next = filteredRoster[(idx + 1) % filteredRoster.length];
      setSelectedPlayerId(next.id);
    }
  };

  // Compute historical best for current athlete + activity key
  const findHistoricalBest = (activityKey: string, higherIsBetter: boolean): number | null => {
    const vals: number[] = [];
    for (const log of logs) {
      for (const e of log.entries || []) {
        if (e.activityKey !== activityKey) continue;
        if (resolvedPlayerId && e.playerId !== resolvedPlayerId) continue;
        if (typeof e.numericValue === 'number') vals.push(e.numericValue);
      }
    }
    if (vals.length === 0) return null;
    return higherIsBetter ? Math.max(...vals) : Math.min(...vals);
  };

  const addEntry = (entry: LiveActivityMetricEntry, advancePlayer = false) => {
    setEntries((prev) => [entry, ...prev]);

    // Optional real-time Combine sync into Player Growth
    if (
      syncCombineEnabled &&
      onSyncPlayerCombine &&
      entry.playerId &&
      entry.numericValue !== undefined
    ) {
      const payload: Parameters<NonNullable<LiveTrainingModalProps['onSyncPlayerCombine']>>[0] = {
        playerId: entry.playerId,
        date: sessionDate,
        note: entry.note || `Recorded during ${sessionTitle}`,
      };
      if (entry.activityKey === 'sprint_20m') payload.sprint20m = `${entry.value}s`;
      else if (entry.activityKey === 'agility') payload.agilityTime = `${entry.value}s`;
      else if (entry.activityKey === 'vert_standing') payload.standingVerticalCm = Math.round(entry.numericValue);
      else if (entry.activityKey === 'run_2km') payload.timeTrial2km = entry.value;
      else if (entry.activityKey === 'yoyo') payload.yoyoLevel = entry.value;

      if (
        payload.sprint20m ||
        payload.agilityTime ||
        payload.standingVerticalCm ||
        payload.timeTrial2km ||
        payload.yoyoLevel
      ) {
        onSyncPlayerCombine(payload);
      }
    }

    if (advancePlayer) {
      advanceToNextPlayer();
    }
  };

  const handleRecordRun = (advanceAfter = false) => {
    const val = runValue.trim();
    if (!val) return;
    const label =
      activeRunPreset.key === 'run_custom'
        ? customRunLabel.trim() || 'Custom Run'
        : activeRunPreset.label;
    addEntry(
      {
        id: `entry-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        category: 'running',
        activityKey: activeRunPreset.key,
        label,
        playerId: resolvedPlayerId,
        playerName: resolvedAthleteName,
        playerNumber: resolvedAthleteNumber,
        value: val,
        numericValue: parseNumericMetric(val),
        unit: activeRunPreset.unit,
        note: runNote.trim() || undefined,
        recordedAt: Date.now(),
      },
      advanceAfter
    );
    setRunValue('');
    setRunNote('');
    setJustSavedMsg(`Logged ${label}${resolvedAthleteName ? ` for ${resolvedAthleteName}` : ''}`);
    window.setTimeout(() => setJustSavedMsg(null), 2400);
  };

  const handleRecordJump = (advanceAfter = false) => {
    const val = jumpValue.trim();
    if (!val) return;
    const label =
      activeJumpPreset.key === 'jump_custom'
        ? customJumpLabel.trim() || 'Custom Jump'
        : activeJumpPreset.label;
    addEntry(
      {
        id: `entry-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        category: 'jumping',
        activityKey: activeJumpPreset.key,
        label,
        playerId: resolvedPlayerId,
        playerName: resolvedAthleteName,
        playerNumber: resolvedAthleteNumber,
        value: val,
        numericValue: parseNumericMetric(val),
        unit: activeJumpPreset.unit,
        note: jumpNote.trim() || undefined,
        recordedAt: Date.now(),
      },
      advanceAfter
    );
    setJumpValue('');
    setJumpNote('');
    setJustSavedMsg(`Logged ${label}${resolvedAthleteName ? ` for ${resolvedAthleteName}` : ''}`);
    window.setTimeout(() => setJustSavedMsg(null), 2400);
  };

  const handleRecordDrill = () => {
    const selected = drills.find((d) => d.id === selectedDrillId);
    const label = selected?.title || 'Field Drill';
    addEntry({
      id: `entry-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      category: 'drill',
      activityKey: `drill:${selectedDrillId || 'general'}`,
      label,
      drillId: selected?.id,
      playerId: resolvedPlayerId,
      playerName: resolvedAthleteName,
      playerNumber: resolvedAthleteNumber,
      value: drillMinsActual.trim() || String(selected?.mins || 10),
      numericValue: parseNumericMetric(drillMinsActual),
      unit: 'mins',
      rating: drillRating,
      tags: drillTags.length > 0 ? [...drillTags] : undefined,
      note: drillNote.trim() || undefined,
      recordedAt: Date.now(),
    });
    setDrillTags([]);
    setDrillNote('');
    setJustSavedMsg(`Logged drill "${label}"`);
    window.setTimeout(() => setJustSavedMsg(null), 2400);
  };

  const handleRecordNote = () => {
    const body = quickNoteBody.trim();
    if (!body) return;
    addEntry({
      id: `entry-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      category: 'note',
      activityKey: 'field_note',
      label: quickNoteTitle.trim() || 'Coach Note',
      playerId: resolvedPlayerId,
      playerName: resolvedAthleteName,
      playerNumber: resolvedAthleteNumber,
      value: 'Note',
      unit: '',
      note: body,
      recordedAt: Date.now(),
    });
    setQuickNoteBody('');
    setJustSavedMsg('Added field note to session');
    window.setTimeout(() => setJustSavedMsg(null), 2400);
  };

  const handleSaveFullSession = () => {
    // If coach typed something in the active field and forgot to hit "+ Log", capture quick note automatically
    const pendingEntries = [...entries];
    if (pendingEntries.length === 0 && !sessionNote.trim() && !quickNoteBody.trim()) {
      setJustSavedMsg('Record at least one time, jump, drill, or coaching note first.');
      window.setTimeout(() => setJustSavedMsg(null), 3000);
      return;
    }

    if (quickNoteBody.trim()) {
      pendingEntries.unshift({
        id: `entry-${Date.now()}`,
        category: 'note',
        activityKey: 'field_note',
        label: quickNoteTitle.trim() || 'Coach Note',
        playerId: resolvedPlayerId,
        playerName: resolvedAthleteName,
        playerNumber: resolvedAthleteNumber,
        value: 'Note',
        unit: '',
        note: quickNoteBody.trim(),
        recordedAt: Date.now(),
      });
      setQuickNoteBody('');
    }

    const now = Date.now();
    const logPayload: TrainingSessionLog = {
      id: editingSessionId || `tlog-${now}`,
      teamId,
      date: sessionDate,
      title: sessionTitle.trim() || 'Field Training Session',
      planId: initialContext?.planId || trainingState.activePlanId || undefined,
      coachName: coachName || 'Coach',
      groundCondition,
      attendanceCount,
      sessionNote: sessionNote.trim(),
      entries: pendingEntries,
      createdAt: editingSessionId
        ? logs.find((l) => l.id === editingSessionId)?.createdAt || now
        : now,
      updatedAt: now,
    };

    const nextLogs = editingSessionId
      ? logs.map((l) => (l.id === editingSessionId ? logPayload : l))
      : [logPayload, ...logs];

    onSaveLogs(nextLogs);
    setEntries(pendingEntries);
    setEditingSessionId(logPayload.id);
    setJustSavedMsg('Training session saved!');
    window.setTimeout(() => setJustSavedMsg(null), 3200);
  };

  const handleLoadPastSession = (log: TrainingSessionLog) => {
    setEditingSessionId(log.id);
    setSessionDate(log.date);
    setSessionTitle(log.title);
    setGroundCondition(log.groundCondition || 'Dry');
    setAttendanceCount(log.attendanceCount || players.length || 16);
    setSessionNote(log.sessionNote || '');
    setEntries(log.entries || []);
    setModalTab('record');
  };

  const handleStartFreshSession = () => {
    setEditingSessionId(null);
    setSessionDate(todayStr);
    setSessionTitle('Field Training Session');
    setGroundCondition('Dry');
    setSessionNote('');
    setEntries([]);
    setModalTab('record');
  };

  const handleDeleteLog = (logId: string) => {
    const nextLogs = logs.filter((l) => l.id !== logId);
    onSaveLogs(nextLogs);
    if (editingSessionId === logId) {
      handleStartFreshSession();
    }
  };

  const runBest = findHistoricalBest(activeRunPreset.key, activeRunPreset.higherIsBetter);
  const jumpBest = findHistoricalBest(activeJumpPreset.key, activeJumpPreset.higherIsBetter);

  const filteredLogs = logs.filter((log) => {
    if (!historyFilter.trim()) return true;
    const q = historyFilter.toLowerCase();
    return (
      log.title.toLowerCase().includes(q) ||
      log.date.includes(q) ||
      log.sessionNote.toLowerCase().includes(q) ||
      log.entries.some(
        (e) =>
          e.label.toLowerCase().includes(q) ||
          (e.playerName && e.playerName.toLowerCase().includes(q)) ||
          (e.note && e.note.toLowerCase().includes(q))
      )
    );
  });

  const outerWrapperClass = inlineScreen
    ? containedInline
      ? 'w-full bg-slate-50 text-slate-900 rounded-2xl border border-slate-200 shadow-xs flex flex-col overflow-hidden min-h-[calc(100dvh-10rem)]'
      : 'w-full min-h-[100dvh] bg-slate-50 text-slate-900 flex flex-col'
    : 'fixed inset-0 z-[2200] bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4';

  const cardWrapperClass = inlineScreen
    ? 'flex-1 flex flex-col min-h-0 w-full max-w-3xl mx-auto'
    : 'bg-slate-50 text-slate-900 w-full sm:max-w-3xl h-[94dvh] sm:h-auto sm:max-h-[90dvh] rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden';

  const headerClasses = inlineScreen
    ? containedInline
      ? 'bg-white border-b border-slate-200 px-4 py-3 shrink-0 space-y-3 sticky top-0 z-20'
      : 'bg-white border-b border-slate-200 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 shrink-0 space-y-3 sticky top-0 z-20'
    : 'bg-white border-b border-slate-200 px-4 sm:px-6 py-3 shrink-0 space-y-3';

  return (
    <div className={outerWrapperClass}>
      <div className={cardWrapperClass}>
        {/* Grab handle on mobile modal */}
        {!inlineScreen && (
          <div className="sm:hidden pt-2.5 pb-1 bg-white flex justify-center shrink-0">
            <div className="w-10 h-1.5 rounded-full bg-slate-300" />
          </div>
        )}

        {/* Sticky Top Header */}
        <div className={headerClasses}>
          <div className="flex items-center justify-between gap-2.5">
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 truncate">
                Live Session Mode{teamName ? ` · ${teamName}` : ''}
              </div>
              <h3 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight truncate">
                Live Training Recorder
              </h3>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {headerRightSlot}
              {onOpenUpdatePlan && (
                <button
                  type="button"
                  onClick={onOpenUpdatePlan}
                  className="px-3 min-h-[40px] rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-xs font-black transition cursor-pointer whitespace-nowrap flex items-center gap-1.5"
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                  <span>Update Plan</span>
                </button>
              )}
              {editingSessionId && (
                <button
                  type="button"
                  onClick={handleStartFreshSession}
                  className="px-3 min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black transition cursor-pointer whitespace-nowrap"
                >
                  New
                </button>
              )}
              {!inlineScreen && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close live training recorder"
                  className="w-11 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>

          {/* Primary Segmented Bar: Record Now | Today's Log | Past Sessions */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setModalTab('record')}
              className={`min-h-[40px] px-2.5 rounded-lg text-xs font-black transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                modalTab === 'record'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-700 hover:bg-white/70'
              }`}
            >
              <Timer className="w-3.5 h-3.5" />
              <span>Record</span>
            </button>
            <button
              type="button"
              onClick={() => setModalTab('session')}
              className={`min-h-[40px] px-2.5 rounded-lg text-xs font-black transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                modalTab === 'session'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-700 hover:bg-white/70'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>Entries ({entries.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setModalTab('history')}
              className={`min-h-[40px] px-2.5 rounded-lg text-xs font-black transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                modalTab === 'history'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-700 hover:bg-white/70'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Past ({logs.length})</span>
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div
          className={`flex-1 px-4 sm:px-6 py-4 space-y-4 ${
            inlineScreen && !containedInline ? '' : 'overflow-y-auto'
          }`}
        >
          {justSavedMsg && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{justSavedMsg}</span>
            </div>
          )}

          {modalTab === 'record' && (
            <>
              {/* Session Header Row (Date, Title, Conditions) */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-6">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block mb-1">
                      Session Name
                    </label>
                    <input
                      type="text"
                      value={sessionTitle}
                      onChange={(e) => setSessionTitle(e.target.value)}
                      placeholder="e.g. Tuesday Track & Skills"
                      className="w-full min-h-[44px] px-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block mb-1">
                      Date
                    </label>
                    <input
                      type="date"
                      value={sessionDate}
                      onChange={(e) => setSessionDate(e.target.value)}
                      className="w-full min-h-[44px] px-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono tabular-nums font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block mb-1">
                      Ground
                    </label>
                    <select
                      value={groundCondition}
                      onChange={(e) => setGroundCondition(e.target.value as any)}
                      className="w-full min-h-[44px] px-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 cursor-pointer"
                    >
                      {GROUND_CONDITIONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Athlete / Squad Picker (Mobile thumb-friendly horizontal scroller) */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                    {activePlayerObj ? (
                      <User className="w-4 h-4 text-sky-600" />
                    ) : (
                      <Users className="w-4 h-4 text-emerald-600" />
                    )}
                    <span>
                      Recording For:{' '}
                      {activePlayerObj
                        ? `#${activePlayerObj.number} ${activePlayerObj.name}`
                        : customAthleteName.trim() || 'Whole Squad'}
                    </span>
                  </span>
                  {availablePlayers.length > 6 && (
                    <input
                      type="text"
                      value={playerSearch}
                      onChange={(e) => setPlayerSearch(e.target.value)}
                      placeholder="Filter # or name..."
                      className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-900 w-36"
                    />
                  )}
                </div>

                {availablePlayers.length > 0 ? (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
                    <button
                      type="button"
                      onClick={() => setSelectedPlayerId('team')}
                      className={`min-h-[44px] px-3.5 rounded-xl text-xs font-black transition cursor-pointer whitespace-nowrap shrink-0 border ${
                        selectedPlayerId === 'team'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Whole Squad
                    </button>
                    {filteredRoster.map((p) => {
                      const active = selectedPlayerId === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setSelectedPlayerId(p.id)}
                          className={`min-h-[44px] px-3 rounded-xl text-xs font-black transition cursor-pointer whitespace-nowrap shrink-0 border flex items-center gap-1.5 ${
                            active
                              ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                              : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <span className="font-mono tabular-nums opacity-80">#{p.number}</span>
                          <span>{p.name.split(' ')[0]}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <input
                    type="text"
                    value={customAthleteName}
                    onChange={(e) => setCustomAthleteName(e.target.value)}
                    placeholder="Optional athlete name (leave blank for whole squad)"
                    className="w-full min-h-[44px] px-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-900"
                  />
                )}
              </div>

              {/* 4-Way Activity Category Switcher */}
              <div className="grid grid-cols-4 gap-1.5 bg-slate-200/75 p-1 rounded-2xl">
                {(
                  [
                    { id: 'running', label: 'Running', icon: Timer },
                    { id: 'jumping', label: 'Jumping', icon: Zap },
                    { id: 'drill', label: 'Drills', icon: Activity },
                    { id: 'note', label: 'Notes', icon: Flag },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = activeCategory === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveCategory(tab.id)}
                      className={`min-h-[44px] rounded-xl text-xs font-black transition cursor-pointer flex flex-col sm:flex-row items-center justify-center gap-1 px-2 ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-700 hover:text-slate-950'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* CATEGORY 1: RUNNING & SPEED (+ LIVE STOPWATCH) */}
              {activeCategory === 'running' && (
                <div className="space-y-4">
                  {/* Built-in Live Field Stopwatch */}
                  <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-3 border border-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
                        Live Field Stopwatch
                      </span>
                      <span className="text-xs font-mono tabular-nums text-slate-300">
                        {activeRunPreset.label}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="text-4xl sm:text-5xl font-mono tabular-nums font-black tracking-tight text-amber-400">
                        {formatStopwatchMs(swElapsedMs)}
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={handleToggleStopwatch}
                          className={`min-h-[48px] px-4 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
                            swRunning
                              ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                              : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                          }`}
                        >
                          {swRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                          <span>{swRunning ? 'Stop' : 'Start'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleLapStopwatch}
                          disabled={swElapsedMs <= 0}
                          className="min-h-[48px] px-3 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 text-xs font-black transition cursor-pointer"
                        >
                          Lap / Use
                        </button>

                        <button
                          type="button"
                          onClick={handleResetStopwatch}
                          className="min-h-[48px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-black flex items-center justify-center transition cursor-pointer"
                          aria-label="Reset stopwatch"
                        >
                          <RotateCcw className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {swLaps.length > 0 && (
                      <div className="flex items-center gap-2 overflow-x-auto pt-2 border-t border-slate-800 text-xs font-mono tabular-nums">
                        <span className="text-slate-400 shrink-0">Splits:</span>
                        {swLaps.map((lapMs, idx) => (
                          <button
                            key={`${lapMs}-${idx}`}
                            type="button"
                            onClick={() =>
                              setRunValue(formatRunInputFromMs(lapMs, activeRunPreset.unit))
                            }
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 shrink-0 cursor-pointer"
                          >
                            {formatRunInputFromMs(lapMs, activeRunPreset.unit)}
                            {activeRunPreset.unit !== 'mm:ss' ? 's' : ''}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Running Activity Picker & Result Entry */}
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
                    <div className="flex flex-wrap gap-1.5">
                      {RUNNING_PRESETS.map((preset) => (
                        <button
                          key={preset.key}
                          type="button"
                          onClick={() => setRunPresetKey(preset.key)}
                          className={`min-h-[40px] px-3 rounded-xl text-xs font-black transition cursor-pointer ${
                            runPresetKey === preset.key
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    {runPresetKey === 'run_custom' && (
                      <input
                        type="text"
                        value={customRunLabel}
                        onChange={(e) => setCustomRunLabel(e.target.value)}
                        placeholder="Custom running activity (e.g. 6 × 100m Shutttle)"
                        className="w-full min-h-[44px] px-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-900"
                      />
                    )}

                    {runPresetKey === 'beep_test' && (
                      <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-4 border border-slate-800">
                        {/* Hidden preloaded Beep Test Academy audio elements (iOS/Safari compatible) */}
                        <audio ref={beepIntroAudioRef} src={BTA_PREVIEW_URL} preload="auto" playsInline />
                        <audio ref={beepLevelAudioRef} src={BTA_LEVEL_BEEP_URL} preload="auto" playsInline />
                        <audio ref={beepShuttleAudioRef} src={BTA_SHUTTLE_BEEP_URL} preload="auto" playsInline />
                        <input
                          ref={beepFileInputRef}
                          type="file"
                          accept="audio/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            resetBeepTest();
                            if (customBeepAudioUrl) URL.revokeObjectURL(customBeepAudioUrl);
                            const nextUrl = URL.createObjectURL(file);
                            setCustomBeepAudioUrl(nextUrl);
                            setCustomBeepAudioName(file.name);
                          }}
                        />

                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <div className="flex items-center gap-2">
                            <Volume2 className="w-4 h-4 text-amber-400 shrink-0" />
                            <div>
                              <span className="text-xs font-extrabold text-amber-300 uppercase tracking-wider block">
                                20m Beep Test Audio Pacer
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {customBeepAudioUrl
                                  ? `Custom MP3: ${customBeepAudioName}`
                                  : 'Beep Test Academy official count-in & tones'}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setBeepSoundEnabled(!beepSoundEnabled)}
                              className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-800 text-xs font-bold text-slate-200 hover:text-white cursor-pointer flex items-center gap-1.5"
                            >
                              {beepSoundEnabled ? <Volume2 className="w-3.5 h-3.5 text-emerald-400" /> : <VolumeX className="w-3.5 h-3.5 text-rose-400" />}
                              <span>{beepSoundEnabled ? 'Audio ON' : 'Muted'}</span>
                            </button>
                            <a
                              href="https://beeptestacademy.com/how-to-conduct-a-beep-test/"
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs text-sky-400 underline underline-offset-2 hover:text-sky-300 font-semibold"
                            >
                              Protocol
                            </a>
                          </div>
                        </div>

                        {/* Count-In & Custom Full MP3 Controls */}
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2">
                          {!customBeepAudioUrl ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setBeepWithCountIn(true)}
                                disabled={beepRunning}
                                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer disabled:opacity-60 ${
                                  beepWithCountIn
                                    ? 'bg-amber-400 text-slate-950'
                                    : 'bg-slate-800 text-slate-300 hover:text-white'
                                }`}
                              >
                                Site Count-In (12s)
                              </button>
                              <button
                                type="button"
                                onClick={() => setBeepWithCountIn(false)}
                                disabled={beepRunning}
                                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer disabled:opacity-60 ${
                                  !beepWithCountIn
                                    ? 'bg-amber-400 text-slate-950'
                                    : 'bg-slate-800 text-slate-300 hover:text-white'
                                }`}
                              >
                                Start Instant
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                resetBeepTest();
                                if (customBeepAudioUrl) URL.revokeObjectURL(customBeepAudioUrl);
                                setCustomBeepAudioUrl(null);
                                setCustomBeepAudioName('');
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold cursor-pointer"
                            >
                              Use Built-In Site Audio
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => beepFileInputRef.current?.click()}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                            title="Optionally load your full downloaded MP3 from beeptestacademy.com"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>{customBeepAudioUrl ? 'Change MP3' : 'Load Full MP3'}</span>
                          </button>
                        </div>

                        {customBeepAudioUrl && (
                          <audio
                            ref={beepCustomAudioRef}
                            src={customBeepAudioUrl}
                            controls
                            playsInline
                            onPlay={() => setBeepRunning(true)}
                            onPause={() => setBeepRunning(false)}
                            onEnded={() => {
                              setBeepRunning(false);
                              setBeepPhase('completed');
                            }}
                            onTimeUpdate={(e) => {
                              const cur = e.currentTarget.currentTime;
                              if (cur < BTA_COUNT_IN_START_SEC) {
                                setBeepPhase('count_in');
                                setBeepCountInLeft(BTA_COUNT_IN_START_SEC - cur);
                              } else {
                                const state = getBeepStateAtTestTime(cur - BTA_COUNT_IN_START_SEC);
                                setBeepPhase(state.finished ? 'completed' : 'running');
                                setBeepElapsedSec(cur - BTA_COUNT_IN_START_SEC);
                                setBeepLevel(state.level);
                                setBeepShuttle(state.shuttle);
                                setBeepShuttleSecLeft(state.shuttleSecLeft);
                              }
                            }}
                            className="w-full h-10 rounded-lg"
                          />
                        )}

                        {beepAudioError && (
                          <p className="text-xs font-semibold text-amber-300 bg-amber-950/50 border border-amber-800/60 rounded-xl px-3 py-2">
                            {beepAudioError}
                          </p>
                        )}

                        {/* Live Level & Shuttle Display */}
                        <div className="grid grid-cols-3 gap-3 text-center py-3 bg-slate-950 rounded-xl border border-slate-800">
                          <div>
                            <div className="text-[11px] uppercase font-bold text-slate-400">Level</div>
                            <div className="text-3xl font-black text-amber-400 font-mono tabular-nums">{beepLevel}</div>
                          </div>
                          <div>
                            <div className="text-[11px] uppercase font-bold text-slate-400">Shuttle</div>
                            <div className="text-3xl font-black text-sky-400 font-mono tabular-nums">
                              {beepShuttle} <span className="text-xs font-normal text-slate-400">/ {currentBeepData.shuttles}</span>
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] uppercase font-bold text-slate-400">Speed</div>
                            <div className="text-xl sm:text-2xl font-black text-emerald-400 font-mono tabular-nums">
                              {currentBeepData.speed.toFixed(1)} <span className="text-xs">km/h</span>
                            </div>
                          </div>
                        </div>

                        {/* Shuttle Countdown / Count-in Progress */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums text-slate-300">
                            <span>
                              {beepPhase === 'count_in'
                                ? 'Count-in — line up on 20m start:'
                                : beepPhase === 'completed'
                                ? 'Level 21 completed:'
                                : 'Next shuttle beep in:'}
                            </span>
                            <div className="flex items-center gap-3">
                              <span className="text-[11px] text-slate-400">
                                {String(Math.floor(beepElapsedSec / 60)).padStart(2, '0')}:
                                {String(Math.floor(beepElapsedSec % 60)).padStart(2, '0')}
                              </span>
                              <span className="font-black text-amber-400 text-sm">
                                {beepPhase === 'count_in'
                                  ? `${Math.max(0, beepCountInLeft).toFixed(1)}s`
                                  : `${Math.max(0, beepShuttleSecLeft).toFixed(1)}s`}
                              </span>
                            </div>
                          </div>
                          <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                            <div
                              className={`h-full transition-all duration-100 ${
                                beepPhase === 'count_in' ? 'bg-sky-400' : 'bg-amber-400'
                              }`}
                              style={{
                                width:
                                  beepPhase === 'count_in'
                                    ? `${Math.max(0, Math.min(100, (beepCountInLeft / BTA_COUNT_IN_START_SEC) * 100))}%`
                                    : `${Math.max(0, Math.min(100, (beepShuttleSecLeft / getShuttleDurationSec(currentBeepData.speed)) * 100))}%`,
                              }}
                            />
                          </div>
                        </div>

                        {/* Beep Test Controls */}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={toggleBeepPlayback}
                            className={`flex-1 min-h-[46px] px-4 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition cursor-pointer ${
                              beepRunning
                                ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                                : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                            }`}
                          >
                            {beepRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                            <span>
                              {beepRunning
                                ? 'Pause Beep Test'
                                : beepPhase === 'idle' || beepPhase === 'completed'
                                ? 'Play Beep Test Audio'
                                : 'Resume Beep Test'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={resetBeepTest}
                            className="min-h-[46px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-black flex items-center justify-center cursor-pointer"
                            aria-label="Reset Beep Test"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setRunValue(`${beepLevel}.${beepShuttle}`);
                              setRunNote(`Completed Level ${beepLevel}, Shuttle ${beepShuttle}`);
                              setJustSavedMsg(`Filled Beep Test Score: ${beepLevel}.${beepShuttle}`);
                              window.setTimeout(() => setJustSavedMsg(null), 2500);
                            }}
                            className="min-h-[46px] px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-black whitespace-nowrap cursor-pointer shadow-xs"
                          >
                            Fill Score ({beepLevel}.{beepShuttle})
                          </button>
                        </div>
                      </div>
                    )}

                    {runPresetKey === 'fitness_workout' && (
                      <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-4 border border-slate-800">
                        <input
                          ref={fitnessImportInputRef}
                          type="file"
                          accept=".xml,.gpx"
                          className="hidden"
                          onChange={handleImportFitnessFile}
                        />

                        {/* Header */}
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <div className="flex items-center gap-2">
                            <HeartPulse className="w-4 h-4 text-rose-400 shrink-0" />
                            <div>
                              <span className="text-xs font-extrabold text-rose-300 uppercase tracking-wider block">
                                Apple Fitness · Runs, Walks & Conditioning
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {fitnessNativeAvailable
                                  ? 'Sync directly with Apple HealthKit & Fitness'
                                  : 'Live GPS run/walk tracker · Import Apple Health XML / GPX'}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            {fitnessNativeAvailable ? (
                              <button
                                type="button"
                                onClick={handleSyncAppleFitness}
                                disabled={fitnessSyncing}
                                className="min-h-[38px] px-3 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                              >
                                <RefreshCw className={`w-3.5 h-3.5 ${fitnessSyncing ? 'animate-spin' : ''}`} />
                                <span>{fitnessAuthorized ? 'Sync Fitness' : 'Connect Apple Fitness'}</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => fitnessImportInputRef.current?.click()}
                                className="min-h-[38px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                              >
                                <Upload className="w-3.5 h-3.5" />
                                <span>Import Health / GPX</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Today's Apple Health Summary (when connected on iOS) */}
                        {fitnessTodaySummary && (
                          <div className="flex items-center justify-between text-xs bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2 text-slate-300 font-mono tabular-nums">
                            <span className="flex items-center gap-1.5 text-slate-400 font-sans font-semibold">
                              <Footprints className="w-3.5 h-3.5 text-emerald-400" />
                              Today in Apple Health
                            </span>
                            <span>
                              {fitnessTodaySummary.steps.toLocaleString()} steps ·{' '}
                              {(fitnessTodaySummary.distanceMeters / 1000).toFixed(2)} km
                            </span>
                          </div>
                        )}

                        {/* Activity Type Selector */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          {(
                            [
                              { key: 'running', label: 'Outdoor Run' },
                              { key: 'walking', label: 'Outdoor Walk' },
                              { key: 'hiit', label: 'HIIT / Sprints' },
                              { key: 'football', label: 'Field Session' },
                            ] as const
                          ).map((item) => (
                            <button
                              key={item.key}
                              type="button"
                              onClick={() => setFitnessActivityType(item.key)}
                              disabled={fitnessRecording}
                              className={`min-h-[40px] px-2.5 rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-60 ${
                                fitnessActivityType === item.key
                                  ? 'bg-rose-500 text-white'
                                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                              }`}
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>

                        {/* Live Run / Walk Metrics */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center py-3 px-2 bg-slate-950 rounded-xl border border-slate-800">
                          <div>
                            <div className="text-[11px] uppercase font-bold text-slate-400">Duration</div>
                            <div className="text-2xl font-black text-amber-400 font-mono tabular-nums">
                              {formatDurationClock(fitnessElapsedSec)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] uppercase font-bold text-slate-400">Distance</div>
                            <div className="text-2xl font-black text-sky-400 font-mono tabular-nums">
                              {(effectiveFitnessDistanceMeters / 1000).toFixed(2)} <span className="text-xs font-normal text-slate-400">km</span>
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] uppercase font-bold text-slate-400">Pace</div>
                            <div className="text-xl font-black text-emerald-400 font-mono tabular-nums">
                              {formatPaceMinPerKm(fitnessElapsedSec, effectiveFitnessDistanceMeters)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] uppercase font-bold text-slate-400">Est. Energy</div>
                            <div className="text-xl font-black text-rose-400 font-mono tabular-nums">
                              {effectiveFitnessCalories} <span className="text-xs font-normal text-slate-400">kcal</span>
                            </div>
                          </div>
                        </div>

                        {/* Manual Distance Input + GPS State */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs text-slate-300">
                            <MapPin className={`w-3.5 h-3.5 ${fitnessGpsActive ? 'text-emerald-400' : 'text-slate-500'}`} />
                            <span>
                              {fitnessGpsActive
                                ? `GPS tracking active (${fitnessTrackPoints.length} pts)`
                                : 'Auto GPS distance (or enter km manually):'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              inputMode="decimal"
                              value={fitnessManualKm}
                              onChange={(e) => setFitnessManualKm(e.target.value)}
                              placeholder="Distance km"
                              className="w-28 min-h-[38px] px-2.5 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono tabular-nums text-white focus:outline-none focus:border-rose-400"
                            />
                            <span className="text-xs text-slate-400 font-mono">km</span>
                          </div>
                        </div>

                        {/* Recorder Controls */}
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={handleToggleFitnessRecording}
                            className={`flex-1 min-h-[46px] px-4 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition cursor-pointer ${
                              fitnessRecording
                                ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                                : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                            }`}
                          >
                            {fitnessRecording ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                            <span>
                              {fitnessRecording
                                ? 'Pause Tracking'
                                : fitnessElapsedSec > 0
                                ? 'Resume Workout'
                                : `Start ${getFitnessActivityLabel(fitnessActivityType)}`}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={handleSaveAndSyncFitnessWorkout}
                            disabled={fitnessSaving}
                            className="min-h-[46px] px-4 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                          >
                            <Save className="w-4 h-4" />
                            <span>{fitnessNativeAvailable ? 'Save to Apple Fitness' : 'Save Workout'}</span>
                          </button>

                          {fitnessTrackPoints.length >= 2 && (
                            <button
                              type="button"
                              onClick={handleDownloadGpx}
                              className="min-h-[46px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                              title="Download GPX route file"
                            >
                              <Download className="w-4 h-4" />
                              <span>.GPX</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={handleResetFitnessRecording}
                            className="min-h-[46px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-black flex items-center justify-center cursor-pointer"
                            aria-label="Reset Run/Walk Tracker"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        </div>

                        {fitnessStatusMsg && (
                          <p className="text-xs font-semibold text-sky-200 bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2">
                            {fitnessStatusMsg}
                          </p>
                        )}

                        {/* Synced / Imported Workouts List */}
                        {fitnessWorkouts.length > 0 && (
                          <div className="pt-2 border-t border-slate-800 space-y-2">
                            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
                              <span>Recent Apple Fitness Workouts</span>
                              <span className="font-mono tabular-nums">{fitnessWorkouts.length} found</span>
                            </div>
                            <div className="max-h-56 overflow-y-auto divide-y divide-slate-800 bg-slate-950/60 rounded-xl border border-slate-800">
                              {fitnessWorkouts.map((w) => (
                                <div key={w.id} className="px-3 py-2.5 flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="text-xs font-extrabold text-white truncate">
                                      {w.activityLabel} · <span className="text-slate-400 font-semibold">{w.sourceName}</span>
                                    </div>
                                    <div className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                                      {new Date(w.startDate).toLocaleDateString()} ·{' '}
                                      {w.distanceMeters > 50 ? `${(w.distanceMeters / 1000).toFixed(2)} km · ` : ''}
                                      {formatDurationClock(w.durationSec)}
                                      {w.caloriesKcal > 0 ? ` · ${Math.round(w.caloriesKcal)} kcal` : ''}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleLogSyncedWorkout(w)}
                                    className="min-h-[38px] px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold shrink-0 cursor-pointer"
                                  >
                                    + Log
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                      <div className="sm:col-span-5">
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                            Result ({activeRunPreset.unit})
                          </label>
                          {runBest !== null && (
                            <span className="text-[11px] font-mono tabular-nums font-bold text-emerald-700">
                              Best: {runBest}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={runValue}
                            onChange={(e) => setRunValue(e.target.value)}
                            placeholder={activeRunPreset.placeholder}
                            className="w-full min-h-[48px] px-3.5 bg-slate-50 border-2 border-slate-300 focus:border-sky-600 rounded-xl text-lg font-mono tabular-nums font-black text-slate-900 focus:outline-none"
                          />
                          {swElapsedMs > 0 && (
                            <button
                              type="button"
                              onClick={handleUseStopwatchForRun}
                              className="min-h-[48px] px-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-800 text-xs font-black whitespace-nowrap cursor-pointer"
                            >
                              Fill Watch
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="sm:col-span-7">
                        <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block mb-1">
                          Split / Technique Note
                        </label>
                        <input
                          type="text"
                          value={runNote}
                          onChange={(e) => setRunNote(e.target.value)}
                          placeholder="e.g. Fast first 5m, slight headwind"
                          className="w-full min-h-[48px] px-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <button
                        type="button"
                        onClick={() => handleRecordRun(false)}
                        disabled={!runValue.trim()}
                        className="flex-1 min-h-[48px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-sm font-black flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Add {activeRunPreset.label}</span>
                      </button>

                      {activePlayerObj && filteredRoster.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRecordRun(true)}
                          disabled={!runValue.trim()}
                          className="min-h-[48px] px-4 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-sm font-black flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
                        >
                          <Check className="w-4 h-4" />
                          <span>Log & Next Player</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* CATEGORY 2: JUMPING & POWER */}
              {activeCategory === 'jumping' && (
                <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
                  <div className="flex flex-wrap gap-1.5">
                    {JUMPING_PRESETS.map((preset) => (
                      <button
                        key={preset.key}
                        type="button"
                        onClick={() => setJumpPresetKey(preset.key)}
                        className={`min-h-[40px] px-3 rounded-xl text-xs font-black transition cursor-pointer ${
                          jumpPresetKey === preset.key
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  {jumpPresetKey === 'jump_custom' && (
                    <input
                      type="text"
                      value={customJumpLabel}
                      onChange={(e) => setCustomJumpLabel(e.target.value)}
                      placeholder="Custom jump activity (e.g. Broad Jump Left Leg)"
                      className="w-full min-h-[44px] px-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-900"
                    />
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-6">
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                          Measurement ({activeJumpPreset.unit})
                        </label>
                        {jumpBest !== null && (
                          <span className="text-[11px] font-mono tabular-nums font-bold text-emerald-700">
                            Best: {jumpBest} {activeJumpPreset.unit}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const cur = parseNumericMetric(jumpValue) ?? Number(activeJumpPreset.placeholder);
                            setJumpValue(String(Math.max(0, cur - 1)));
                          }}
                          className="min-w-[44px] min-h-[48px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 font-black text-base cursor-pointer"
                        >
                          -1
                        </button>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={jumpValue}
                          onChange={(e) => setJumpValue(e.target.value)}
                          placeholder={activeJumpPreset.placeholder}
                          className="w-full min-h-[48px] px-3 bg-slate-50 border-2 border-slate-300 focus:border-emerald-600 rounded-xl text-lg font-mono tabular-nums font-black text-center text-slate-900 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const cur = parseNumericMetric(jumpValue) ?? Number(activeJumpPreset.placeholder);
                            setJumpValue(String(cur + 1));
                          }}
                          className="min-w-[44px] min-h-[48px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 font-black text-base cursor-pointer"
                        >
                          +1
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const cur = parseNumericMetric(jumpValue) ?? Number(activeJumpPreset.placeholder);
                            setJumpValue(String(cur + 5));
                          }}
                          className="min-w-[44px] min-h-[48px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 font-black text-sm cursor-pointer"
                        >
                          +5
                        </button>
                      </div>
                    </div>

                    <div className="sm:col-span-6">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block mb-1">
                        Landing / Technique Cue
                      </label>
                      <input
                        type="text"
                        value={jumpNote}
                        onChange={(e) => setJumpNote(e.target.value)}
                        placeholder="e.g. Quiet knee alignment on landing"
                        className="w-full min-h-[48px] px-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      onClick={() => handleRecordJump(false)}
                      disabled={!jumpValue.trim()}
                      className="flex-1 min-h-[48px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-sm font-black flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add {activeJumpPreset.label}</span>
                    </button>

                    {activePlayerObj && filteredRoster.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRecordJump(true)}
                        disabled={!jumpValue.trim()}
                        className="min-h-[48px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-black flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
                      >
                        <Check className="w-4 h-4" />
                        <span>Log & Next Player</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* CATEGORY 3: DRILLS EXECUTION & NOTES */}
              {activeCategory === 'drill' && (
                <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
                  {/* Live Drill Block Countdown Timer (Lock Screen + Apple Watch) */}
                  {(() => {
                    const selectedDrillObj = drills.find((d) => d.id === selectedDrillId);
                    const targetMins = Math.max(1, parseInt(drillMinsActual, 10) || selectedDrillObj?.mins || 10);
                    const totalSec = targetMins * 60;
                    const drillLabel = selectedDrillObj?.title || 'Field Drill';
                    const subLabel = selectedDrillObj?.cat || sessionTitle || 'Live Training';

                    return (
                      <div className="bg-slate-900 text-white rounded-2xl p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-[11px] font-black uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5" />
                              <span>Live Drill Timer</span>
                            </div>
                            <div className="text-2xl font-mono tabular-nums font-black text-amber-400 mt-0.5">
                              {drillCountdownSec > 0
                                ? formatCountdownClock(drillCountdownSec)
                                : formatCountdownClock(totalSec)}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {drillCountdownSec > 0 ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (drillCountdownRunning) {
                                      const rem =
                                        drillCountdownTargetRef.current !== null
                                          ? computeRemainingSecondsFromTarget(drillCountdownTargetRef.current)
                                          : drillCountdownSec;
                                      drillCountdownTargetRef.current = null;
                                      setDrillCountdownSec(rem);
                                      setDrillCountdownRunning(false);
                                      void updateLockScreenTimer({
                                        title: drillLabel,
                                        subtitle: formatLockScreenSubtitle(false, subLabel),
                                        totalSeconds: drillCountdownTotalSec,
                                        remainingSeconds: rem,
                                        running: false,
                                      });
                                    } else {
                                      drillCountdownTargetRef.current = computeTargetEndTimeMs(drillCountdownSec);
                                      setDrillCountdownRunning(true);
                                      void startLockScreenTimer({
                                        title: drillLabel,
                                        subtitle: formatLockScreenSubtitle(true, subLabel),
                                        totalSeconds: drillCountdownTotalSec,
                                        remainingSeconds: drillCountdownSec,
                                        running: true,
                                      });
                                    }
                                  }}
                                  className={`min-h-[40px] px-3.5 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer ${
                                    drillCountdownRunning
                                      ? 'bg-amber-400 text-slate-950'
                                      : 'bg-emerald-400 text-slate-950'
                                  }`}
                                >
                                  {drillCountdownRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                                  <span>{drillCountdownRunning ? 'Pause' : 'Resume'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    drillCountdownTargetRef.current = null;
                                    setDrillCountdownRunning(false);
                                    setDrillCountdownSec(0);
                                    void stopLockScreenTimer();
                                  }}
                                  className="min-h-[40px] px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Square className="w-3.5 h-3.5 fill-current" />
                                  <span>End</span>
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setDrillCountdownTotalSec(totalSec);
                                  setDrillCountdownSec(totalSec);
                                  drillCountdownTargetRef.current = computeTargetEndTimeMs(totalSec);
                                  setDrillCountdownRunning(true);
                                  void startLockScreenTimer({
                                    title: drillLabel,
                                    subtitle: formatLockScreenSubtitle(true, subLabel),
                                    totalSeconds: totalSec,
                                    remainingSeconds: totalSec,
                                    running: true,
                                  });
                                }}
                                className="min-h-[40px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer"
                              >
                                <Play className="w-3.5 h-3.5" />
                                <span>Start {targetMins}m Timer</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {lockScreenSupported && drillCountdownSec > 0 && (
                          <div className="text-[11px] font-bold text-emerald-300 border-t border-slate-800 pt-2">
                            Active on iPhone Lock Screen &amp; Apple Watch · Pause or End from your lock screen or wrist
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {planDrills.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 block">
                        From Active Session Plan ({activePlan?.name})
                      </span>
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                        {planDrills.map((d) => (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => {
                              setSelectedDrillId(d.id);
                              setDrillMinsActual(String(d.mins || 10));
                            }}
                            className={`min-h-[40px] px-3 rounded-xl text-xs font-black whitespace-nowrap shrink-0 cursor-pointer border transition ${
                              selectedDrillId === d.id
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-indigo-50 text-indigo-900 border-indigo-200'
                            }`}
                          >
                            {d.title}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-8">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block mb-1">
                        Drill Activity
                      </label>
                      <select
                        value={selectedDrillId}
                        onChange={(e) => {
                          setSelectedDrillId(e.target.value);
                          const d = drills.find((item) => item.id === e.target.value);
                          if (d) setDrillMinsActual(String(d.mins || 10));
                        }}
                        className="w-full min-h-[48px] px-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-900 cursor-pointer"
                      >
                        {drills.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.title} ({d.cat} · {d.mins}m)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-4">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block mb-1">
                        Actual Time (mins)
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={90}
                        value={drillMinsActual}
                        onChange={(e) => setDrillMinsActual(e.target.value)}
                        className="w-full min-h-[48px] px-3 bg-slate-50 border border-slate-200 rounded-xl text-base font-mono tabular-nums font-black text-slate-900"
                      />
                    </div>
                  </div>

                  {/* Execution Rating */}
                  <div>
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block mb-1.5">
                      Execution Quality ({drillRating} / 5)
                    </label>
                    <div className="grid grid-cols-5 gap-2">
                      {[1, 2, 3, 4, 5].map((rating) => (
                        <button
                          key={rating}
                          type="button"
                          onClick={() => setDrillRating(rating)}
                          className={`min-h-[44px] rounded-xl text-sm font-mono font-black border transition cursor-pointer flex items-center justify-center gap-1 ${
                            drillRating === rating
                              ? 'bg-amber-400 text-slate-950 border-amber-400'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <Star
                            className={`w-3.5 h-3.5 ${
                              drillRating >= rating ? 'fill-current' : 'opacity-40'
                            }`}
                          />
                          <span>{rating}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Quick Coach Tags */}
                  <div>
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block mb-1.5">
                      Quick Observation Tags
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {DRILL_COACH_TAGS.map((tag) => {
                        const active = drillTags.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() =>
                              setDrillTags((prev) =>
                                prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
                              )
                            }
                            className={`min-h-[38px] px-3 rounded-xl text-xs font-bold transition cursor-pointer border ${
                              active
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {tag}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block mb-1">
                      What happened on the ground?
                    </label>
                    <textarea
                      rows={2}
                      value={drillNote}
                      onChange={(e) => setDrillNote(e.target.value)}
                      placeholder="e.g. Clean hands through the reset leg, need louder talk on switch..."
                      className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleRecordDrill}
                    className="w-full min-h-[48px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-black flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Log Drill Result</span>
                  </button>
                </div>
              )}

              {/* CATEGORY 4: GENERAL FIELD NOTES */}
              {activeCategory === 'note' && (
                <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                  <div>
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block mb-1">
                      Note Topic
                    </label>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {['Field Observation', 'Standout Effort', 'Injury / Load Watch', 'Next Session Fix'].map(
                        (topic) => (
                          <button
                            key={topic}
                            type="button"
                            onClick={() => setQuickNoteTitle(topic)}
                            className={`min-h-[36px] px-2.5 rounded-lg text-xs font-bold cursor-pointer ${
                              quickNoteTitle === topic
                                ? 'bg-slate-900 text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            {topic}
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  <textarea
                    rows={3}
                    value={quickNoteBody}
                    onChange={(e) => setQuickNoteBody(e.target.value)}
                    placeholder="Capture coaching notes while running training — voice cues, player feedback, sore calves, or tactical adjustments..."
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900"
                  />

                  <button
                    type="button"
                    onClick={handleRecordNote}
                    disabled={!quickNoteBody.trim()}
                    className="w-full min-h-[48px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-sm font-black flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Note to Session</span>
                  </button>
                </div>
              )}

              {/* Session Reflection & Combine Sync Toggle */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Session Summary Note
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-600">Attendance:</span>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={attendanceCount}
                      onChange={(e) => setAttendanceCount(parseInt(e.target.value, 10) || 1)}
                      className="w-16 px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono tabular-nums font-bold text-slate-900 text-center"
                    />
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={sessionNote}
                  onChange={(e) => setSessionNote(e.target.value)}
                  placeholder="Overall session wrap-up, energy level, weather impact, focus for Thursday/Game Day..."
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900"
                />

                {onSyncPlayerCombine && (
                  <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={syncCombineEnabled}
                      onChange={(e) => setSyncCombineEnabled(e.target.checked)}
                      className="w-4 h-4 accent-emerald-600 rounded"
                    />
                    <span>
                      Auto-sync player 20m sprint, agility, 2km, Yo-Yo & vertical jump to Player Growth
                    </span>
                  </label>
                )}
              </div>
            </>
          )}

          {/* TAB 2: CURRENT SESSION ENTRIES */}
          {modalTab === 'session' && (
            <div className="space-y-3">
              {entries.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
                  <ClipboardList className="w-8 h-8 text-slate-400 mx-auto" />
                  <h4 className="text-sm font-black text-slate-900">No entries recorded yet</h4>
                  <p className="text-xs text-slate-600 max-w-sm mx-auto">
                    Switch to Record to time sprints, log vertical jumps, score drills, or jot down coaching notes.
                  </p>
                  <button
                    type="button"
                    onClick={() => setModalTab('record')}
                    className="mt-2 min-h-[44px] px-4 rounded-xl bg-slate-900 text-white text-xs font-black cursor-pointer"
                  >
                    Start Recording
                  </button>
                </div>
              ) : (
                entries.map((entry) => (
                  <div
                    key={entry.id}
                    className="bg-white rounded-2xl border border-slate-200 p-4 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        <span
                          className={
                            entry.category === 'running'
                              ? 'text-sky-700'
                              : entry.category === 'jumping'
                              ? 'text-emerald-700'
                              : entry.category === 'drill'
                              ? 'text-indigo-700'
                              : 'text-amber-700'
                          }
                        >
                          {entry.category}
                        </span>
                        <span>·</span>
                        <span className="font-mono tabular-nums">
                          {new Date(entry.recordedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        {entry.playerName && (
                          <>
                            <span>·</span>
                            <span className="text-slate-800">
                              {entry.playerNumber ? `#${entry.playerNumber} ` : ''}
                              {entry.playerName}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex items-baseline gap-2.5 flex-wrap">
                        <span className="text-sm font-black text-slate-900">{entry.label}</span>
                        {entry.value !== 'Note' && (
                          <span className="text-base font-mono tabular-nums font-black text-slate-900">
                            {entry.value} {entry.unit}
                          </span>
                        )}
                        {typeof entry.rating === 'number' && (
                          <span className="text-xs font-mono tabular-nums font-bold text-amber-700">
                            {entry.rating}/5 quality
                          </span>
                        )}
                      </div>

                      {entry.tags && entry.tags.length > 0 && (
                        <div className="text-[11px] font-semibold text-slate-600">
                          {entry.tags.join(' · ')}
                        </div>
                      )}

                      {entry.note && (
                        <p className="text-xs text-slate-700 leading-relaxed">{entry.note}</p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setEntries((prev) => prev.filter((item) => item.id !== entry.id))}
                      className="w-10 h-10 rounded-xl text-slate-500 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center shrink-0 cursor-pointer"
                      aria-label="Remove entry"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 3: PAST SAVED SESSIONS */}
          {modalTab === 'history' && (
            <div className="space-y-3">
              <input
                type="text"
                value={historyFilter}
                onChange={(e) => setHistoryFilter(e.target.value)}
                placeholder="Search past sessions by player, drill, date, or note..."
                className="w-full min-h-[44px] px-3.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900"
              />

              {filteredLogs.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
                  <History className="w-8 h-8 text-slate-400 mx-auto" />
                  <h4 className="text-sm font-black text-slate-900">No saved training sessions</h4>
                  <p className="text-xs text-slate-600">
                    Save your first on-field session to track sprint times, jumps, and coaching notes over the season.
                  </p>
                </div>
              ) : (
                filteredLogs.map((log) => {
                  const runCount = log.entries.filter((e) => e.category === 'running').length;
                  const jumpCount = log.entries.filter((e) => e.category === 'jumping').length;
                  const drillCount = log.entries.filter((e) => e.category === 'drill').length;
                  return (
                    <div
                      key={log.id}
                      className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[11px] font-mono tabular-nums font-bold text-slate-500">
                            {log.date} · {log.groundCondition || 'Dry'} · {runCount} runs / {jumpCount} jumps / {drillCount} drills
                          </div>
                          <h4 className="text-base font-black text-slate-900 truncate mt-0.5">
                            {log.title}
                          </h4>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleLoadPastSession(log)}
                            className="min-h-[38px] px-3 rounded-xl bg-slate-900 text-white text-xs font-black cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteLog(log.id)}
                            className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-100 flex items-center justify-center cursor-pointer"
                            aria-label="Delete session log"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {log.sessionNote && (
                        <p className="text-xs text-slate-700 bg-slate-50 rounded-xl p-2.5 border border-slate-200/70">
                          {log.sessionNote}
                        </p>
                      )}

                      {log.entries.length > 0 && (
                        <div className="divide-y divide-slate-100 border-t border-slate-100 pt-2">
                          {log.entries.slice(0, 6).map((e) => (
                            <div
                              key={e.id}
                              className="py-1.5 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0 truncate">
                                <span className="font-bold text-slate-900">{e.label}</span>
                                {e.playerName && (
                                  <span className="text-slate-500"> · {e.playerName}</span>
                                )}
                              </div>
                              <span className="font-mono tabular-nums font-black text-slate-900 shrink-0">
                                {e.value === 'Note' ? e.note?.slice(0, 28) : `${e.value} ${e.unit}`}
                              </span>
                            </div>
                          ))}
                          {log.entries.length > 6 && (
                            <div className="pt-1.5 text-[11px] font-bold text-slate-500">
                              +{log.entries.length - 6} more logged items (tap Edit to view all)
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Sticky Bottom CTA Bar (Mobile thumb zone) */}
        <div
          className={`bg-white border-t border-slate-200 px-4 sm:px-6 pt-3 shrink-0 flex items-center justify-between gap-3 ${
            inlineScreen && !containedInline
              ? 'sticky bottom-0 z-20 pb-[max(0.75rem,env(safe-area-inset-bottom))]'
              : 'pb-3'
          }`}
        >
          <div className="hidden sm:block text-xs text-slate-600 font-medium">
            <span className="font-mono tabular-nums font-bold text-slate-900">{entries.length}</span>{' '}
            {entries.length === 1 ? 'activity logged' : 'activities logged'} in this session
          </div>
          <button
            type="button"
            onClick={handleSaveFullSession}
            className="w-full sm:w-auto sm:min-w-[220px] min-h-[48px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] text-slate-950 text-sm font-black flex items-center justify-center gap-2 transition cursor-pointer shadow-sm"
          >
            <Save className="w-4 h-4" />
            <span>
              {editingSessionId ? 'Update Session Log' : 'Save Session'} ({entries.length})
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
