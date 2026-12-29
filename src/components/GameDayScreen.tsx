import React, { useState, useEffect, useRef } from 'react';
import { Player, Score, Rotation, Plan, GameInfo, ApiKeySettings, TeamProfile } from '../types';
import { POSITIONS, POSITION_GROUPS, normalizePosition, getZoneForPosition, matchPositions, stripSideFromPosition, detectRotationGaps, RotationGap, POSITION_FULL_NAMES, PLAYING_TEMPLATES, getPositionsForTemplate, getPositionGroupsForTemplate, AGE_GROUPS, getDefaultTemplateForAgeGroup } from '../constants';
import { Play, Pause, RotateCcw, AlertTriangle, Check, RefreshCw, X, Award, ChevronDown, ChevronUp, AlertCircle, Info, Ban, Volume2, VolumeX, Smartphone, Bell, Layers, Settings, Edit3, Save, Calendar, Clock, ArrowUp, Sparkles, Camera, Bot, Zap, CalendarClock, Plus, Minus, ChevronLeft, ChevronRight, PanelRightClose, PanelRightOpen, Users, Maximize2, Minimize2, ClipboardList, Hourglass, Trash2, ListPlus, Watch, Home, Trophy, SlidersHorizontal } from 'lucide-react';
import PlanModeView from './PlanModeView';
import LineupPhotoImport from './LineupPhotoImport';
import MobileGameDaySession from './MobileGameDaySession';
import { triggerHaptic } from '../utils/nativeBridge';
import { isIPhoneDevice } from '../utils/deviceDetection';
import {
  addLockScreenTimerCommandListener,
  formatLockScreenSubtitle,
  isLockScreenTimerSupported,
  startLockScreenTimer,
  stopLockScreenTimer,
  updateLockScreenTimer,
} from '../utils/lockScreenTimer';

const POSITION_DESCRIPTIONS: Record<string, string> = {
  'RBP': 'Right Back Pocket',
  'FB': 'Full Back',
  'LBP': 'Left Back Pocket',
  'RBF': 'Right Back Flank',
  'RHB': 'Right Back Flank',
  'CHB': 'Centre Half Back',
  'LBF': 'Left Back Flank',
  'LHB': 'Left Back Flank',
  'RR': 'Ruck Rover',
  'ROV': 'Rover',
  'RW': 'Right Wing',
  'LW': 'Left Wing',
  'C': 'Centre',
  'M3': 'Ruck Rover',
  'M2': 'Rover',
  'M1': 'Centre',
  'R': 'Ruck',
  'RHF': 'Right Half Forward',
  'CHF': 'Centre Half Forward',
  'LHF': 'Left Half Forward',
  'RFP': 'Right Forward Pocket',
  'FF': 'Full Forward',
  'LFP': 'Left Forward Pocket',
  'FP-L': 'Forward Pocket Left',
  'FP-R': 'Forward Pocket Right',
  'HF-L': 'Half Forward Left',
  'HF-R': 'Half Forward Right',
  'W-L': 'Wing Left',
  'W-R': 'Wing Right',
  'HB-L': 'Half Back Left',
  'HB-R': 'Half Back Right',
  'BP-L': 'Back Pocket Left',
  'BP-R': 'Back Pocket Right',
};

interface GameDayScreenProps {
  players: Player[];
  onUpdatePlayers: (players: Player[]) => void;
  // Optional lightweight variant that updates on-screen state only, with no
  // Firestore write. Used by the per-second match clock tick so watching
  // the game doesn't write the whole team document to the cloud every
  // second — see the clock effect below. Falls back to onUpdatePlayers
  // (still correct, just less efficient) if not provided.
  onUpdatePlayersLocal?: (players: Player[]) => void;
  lineup: Record<string, string>;
  onUpdateLineup: (lineup: Record<string, string>) => void;
  apiKeys?: ApiKeySettings;
  onUpdateApiKeys?: (keys: ApiKeySettings) => void;
  isDebugEnabled?: boolean;
  score: Score;
  onUpdateScore: (score: Score) => void;
  gameInfo: GameInfo;
  onUpdateGameInfo: (info: GameInfo) => void;
  rotations: Rotation[];
  onUpdateRotations: (rotations: Rotation[]) => void;
  plans: Plan[];
  onUpdatePlans?: (plans: Plan[]) => void;
  activePlanIds: string[];
  onTogglePlanRunning: (planId: string) => void;
  onCompleteGame: () => void;
  onSaveGameToHistory: () => void;
  onOpenLoadLineup: () => void;
  onOpenNewGame: () => void;
  onSaveLineup: () => void;
  onSelectPlayerId: (id: string | null) => void;
  onNavigate: (tabId: string) => void;
  soundEnabled: boolean;
  soundVolume: number;
  soundTone: string;
  hapticEnabled: boolean;
  hapticPattern: string;
  activeTeamProfile?: TeamProfile;
  teams?: TeamProfile[];
  activeTeamId?: string | null;
  autoOpenScan?: boolean;
  onClearAutoOpenScan?: () => void;
}

export interface PendingDragChange {
  type: 'slot' | 'bench';
  playerId: string;
  targetSlot?: string;
  sourceSlot?: string;
  occupantPlayerId?: string;
}

export interface RotationSuggestionItem {
  id: string;
  type: 'direct' | 'threeway';
  priorityLabel: string;
  outPlayer: Player;
  inPlayer: Player;
  midPlayer?: Player;
  outSlot?: string;
  midSlot?: string;
  reason: string;
  suggestionText: string;
}

export default function GameDayScreen({
  players,
  onUpdatePlayers,
  onUpdatePlayersLocal,
  lineup,
  onUpdateLineup,
  apiKeys,
  onUpdateApiKeys,
  isDebugEnabled,
  score,
  onUpdateScore,
  gameInfo,
  onUpdateGameInfo,
  rotations,
  onUpdateRotations,
  plans,
  onUpdatePlans = () => {},
  activePlanIds,
  onTogglePlanRunning,
  onCompleteGame,
  onSaveGameToHistory,
  onOpenLoadLineup,
  onOpenNewGame,
  onSaveLineup,
  onSelectPlayerId,
  onNavigate,
  soundEnabled,
  soundVolume,
  soundTone,
  hapticEnabled,
  hapticPattern,
  activeTeamProfile,
  teams,
  activeTeamId,
  autoOpenScan = false,
  onClearAutoOpenScan,
}: GameDayScreenProps) {
  // Clock & quarter length state
  const quarterLengthMins = Math.max(5, Math.min(30, gameInfo.quarterMins || 15));
  const quarterLengthSecs = quarterLengthMins * 60;
  const [clockRemaining, setClockRemaining] = useState(quarterLengthSecs);
  const [clockRunning, setClockRunning] = useState(false);
  const clockIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const isIPhone = React.useMemo(() => isIPhoneDevice(), []);
  const lockScreenSupported = React.useMemo(() => isLockScreenTimerSupported(), []);
  const [fullOvalView, setFullOvalView] = useState(false);
  const [watchMirrorEnabled, setWatchMirrorEnabled] = useState<boolean>(() => isLockScreenTimerSupported());
  const watchSessionStartedRef = useRef<boolean>(false);

  const handleUpdateQuarterLengthMins = (mins: number) => {
    const clamped = Math.max(5, Math.min(30, mins));
    const prevSecs = quarterLengthSecs;
    onUpdateGameInfo({ ...gameInfo, quarterMins: clamped });
    if (!clockRunning && (clockRemaining === prevSecs || clockRemaining > clamped * 60)) {
      setClockRemaining(clamped * 60);
    }
  };

  const handleAutoFillFairLineup = (): number => {
    const templateId =
      gameInfo.playingTemplateId || activeTeamProfile?.defaultPlayingTemplateId || '18-a-side';
    const templateSlots = getPositionsForTemplate(templateId);
    const nextLineup: Record<string, string> = { ...lineup };
    const assignedIds = new Set(Object.values(nextLineup).filter(Boolean));
    const benchPool = players
      .filter((p) => p.status === 'available' && !assignedIds.has(p.id))
      .sort((a, b) => a.active - b.active || b.bench - a.bench);

    let placed = 0;
    const emptySlots = templateSlots.filter(([slotKey]) => !nextLineup[slotKey]);
    for (const [slotKey] of emptySlots) {
      if (benchPool.length === 0) break;
      let idx = benchPool.findIndex((p) =>
        (p.positions || []).some((pos) => matchPositions(pos, slotKey))
      );
      if (idx === -1) {
        const zone = getZoneForPosition(slotKey);
        idx = benchPool.findIndex((p) => p.primaryZone === zone);
      }
      if (idx === -1) idx = 0;
      const [chosen] = benchPool.splice(idx, 1);
      if (chosen) {
        nextLineup[slotKey] = chosen.id;
        placed += 1;
      }
    }

    if (placed > 0) {
      onUpdateLineup(nextLineup);
    }
    return placed;
  };

  // Refs mirroring the latest players/lineup so the per-second clock tick
  // (below) can always read current values without needing to list them
  // as effect dependencies — doing that used to tear down and rebuild the
  // interval every single second, since the tick itself changes `players`.
  const tickPlayersRef = useRef(players);
  const tickLineupRef = useRef(lineup);
  useEffect(() => { tickPlayersRef.current = players; }, [players]);
  useEffect(() => { tickLineupRef.current = lineup; }, [lineup]);
  // Counts seconds since the running clock last pushed a real Firestore
  // sync. On-screen player times still update every second (via
  // onUpdatePlayersLocal below); the full cloud save + toast only fires
  // every CLOCK_SYNC_INTERVAL_SECONDS, or immediately once the clock stops,
  // so a running match clock doesn't write the whole team document once a
  // second for the entire quarter.
  const clockTicksSinceSyncRef = useRef(0);
  const CLOCK_SYNC_INTERVAL_SECONDS = 10;

  // UI state overlays
  const [showPlanMode, setShowPlanMode] = useState(false);
  const [showScanLineup, setShowScanLineup] = useState(false);

  // Auto open scanner effect
  useEffect(() => {
    if (autoOpenScan) {
      setShowScanLineup(true);
      if (onClearAutoOpenScan) {
        onClearAutoOpenScan();
      }
    }
  }, [autoOpenScan, onClearAutoOpenScan]);
  const [scoreExpanded, setScoreExpanded] = useState(false);
  const [insightsCollapsed, setInsightsCollapsed] = useState(true);
  const [alertCollapsed, setAlertCollapsed] = useState(true);
  const [gameDayInsightsCollapsed, setGameDayInsightsCollapsed] = useState(true);
  const [scoreboardCollapsed, setScoreboardCollapsed] = useState(false);
  const [rotationGapMinimized, setRotationGapMinimized] = useState(true);
  const [aiSuggestionsMinimized, setAiSuggestionsMinimized] = useState(true);
  const [isEditingGameDetails, setIsEditingGameDetails] = useState(false);
  const [isSavingGameDetails, setIsSavingGameDetails] = useState(false);
  const [isGameDetailsSaved, setIsGameDetailsSaved] = useState(false);
  const [editGameDraft, setEditGameDraft] = useState<GameInfo>({ team: '', opponent: '', round: '', date: '', time: '' });

  // 5-Minute Mark AI Rotation Rule Tracking
  const [alerted5MinQuarters, setAlerted5MinQuarters] = useState<number[]>([]);
  const [dismissed5MinAlertQuarter, setDismissed5MinAlertQuarter] = useState<number | null>(null);

  // Ignored AI Bench Rotation Combinations tracking
  const [ignoredCombinationKeys, setIgnoredCombinationKeys] = useState<string[]>([]);

  const isComboIgnored = (outId: string, inId: string, midId?: string) => {
    if (!ignoredCombinationKeys.length) return false;
    const key1 = `${outId}:${inId}`;
    const key2 = midId ? `${outId}:${inId}:${midId}` : key1;
    const key3 = `${inId}:${outId}`;
    return ignoredCombinationKeys.some((k) => k === key1 || k === key2 || k === key3);
  };

  const handleIgnoreSuggestionItem = (item: RotationSuggestionItem) => {
    const comboKey = item.midPlayer
      ? `${item.outPlayer.id}:${item.inPlayer.id}:${item.midPlayer.id}`
      : `${item.outPlayer.id}:${item.inPlayer.id}`;
    setIgnoredCombinationKeys((prev) => [...prev, comboKey, `${item.outPlayer.id}:${item.inPlayer.id}`]);
  };

  const handleClearIgnoredSuggestions = () => {
    setIgnoredCombinationKeys([]);
  };

  // Drag & Substitution Prompt State
  const [draggedPlayerId, setDraggedPlayerId] = useState<string | null>(null);
  const [pendingDragChange, setPendingDragChange] = useState<PendingDragChange | null>(null);
  const [scheduleQuarter, setScheduleQuarter] = useState<number>(1);
  const [scheduleMinute, setScheduleMinute] = useState<number>(5);
  const [scheduleNote, setScheduleNote] = useState<string>('');
  const [isSchedulingMode, setIsSchedulingMode] = useState<boolean>(false);
  const [substitutionModalTab, setSubstitutionModalTab] = useState<'untimed' | 'scheduled'>('untimed');

  // Quick Untimed Planned Sub Modal state
  const [showQuickUntimedModal, setShowQuickUntimedModal] = useState<boolean>(false);
  const [quickUntimedOutId, setQuickUntimedOutId] = useState<string>('');
  const [quickUntimedInId, setQuickUntimedInId] = useState<string>('');
  const [quickUntimedQuarter, setQuickUntimedQuarter] = useState<number>(1);
  const [quickUntimedNote, setQuickUntimedNote] = useState<string>('');
  const [untimedFilterQuarter, setUntimedFilterQuarter] = useState<'current' | 'all'>('current');

  // Player Action Menu state
  const [actionMenuPlayerId, setActionMenuPlayerId] = useState<string | null>(null);
  const [pendingActionPlayerId, setPendingActionPlayerId] = useState<string | null>(null);
  const [pendingActionMode, setPendingActionMode] = useState<'swap' | 'move' | null>(null);

  // Guide Swap active
  const [guidedRotationId, setGuidedRotationId] = useState<string | null>(null);

  // Mobile Touch-Swipe state
  const [swipingPlayerId, setSwipingPlayerId] = useState<string | null>(null);
  const [swipeOffset, setSwipeOffset] = useState<number>(0);
  const [swipePickerPlayer, setSwipePickerPlayer] = useState<Player | null>(null);

  // Toggle layout mode on mobile (field = visual absolute board, list = clear zones list)
  const [fieldViewMode, setFieldViewMode] = useState<'field' | 'list'>('field');
  const [assigningSlot, setAssigningSlot] = useState<string | null>(null);

  // Right-hand Side Bench Sidebar State
  const [benchCollapsed, setBenchCollapsed] = useState<boolean>(false);

  const touchStartX = useRef<number>(0);
  const touchStartY = useRef<number>(0);
  const isSwipeGesture = useRef<boolean>(false);

  const handleTouchStart = (e: React.TouchEvent, playerId: string) => {
    const touch = e.touches[0];
    touchStartX.current = touch.clientX;
    touchStartY.current = touch.clientY;
    setSwipingPlayerId(playerId);
    setSwipeOffset(0);
    isSwipeGesture.current = false;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!swipingPlayerId) return;
    const touch = e.touches[0];
    const diffX = touch.clientX - touchStartX.current;
    const diffY = touch.clientY - touchStartY.current;

    if (!isSwipeGesture.current) {
      if (Math.abs(diffX) > Math.abs(diffY) && Math.abs(diffX) > 8) {
        isSwipeGesture.current = true;
      } else if (Math.abs(diffY) > 8) {
        setSwipingPlayerId(null);
        return;
      }
    }

    if (isSwipeGesture.current) {
      if (e.cancelable) e.preventDefault();
      setSwipeOffset(diffX);
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!swipingPlayerId) return;
    const finalOffset = swipeOffset;
    const playerId = swipingPlayerId;

    setSwipingPlayerId(null);
    setSwipeOffset(0);

    if (isSwipeGesture.current && Math.abs(finalOffset) > 65) {
      const p = players.find((x) => x.id === playerId);
      if (!p) return;

      const activeFldIds = new Set(Object.values(lineup));
      const isBenchPlayer = !activeFldIds.has(playerId) && p.status === 'available';

      if (isBenchPlayer) {
        if (finalOffset > 65) {
          // Swipe Right: Quick Placement Drawer
          setSwipePickerPlayer(p);
          playSatisfactionChime('test');
          playSatisfactionVibration('test');
        } else if (finalOffset < -65) {
          // Swipe Left: Set Injured/Away
          onUpdatePlayers(
            players.map((x) => (x.id === playerId ? { ...x, status: 'injured' } : x))
          );
          // If in lineup, remove
          const currentSlot = Object.keys(lineup).find((k) => lineup[k] === playerId);
          if (currentSlot) {
            const nextLineup = { ...lineup };
            delete nextLineup[currentSlot];
            onUpdateLineup(nextLineup);
          }
          playSatisfactionChime('rotation-due');
          playSatisfactionVibration('timer-end');
        }
      } else {
        // Field Player -> Swiped left or right: Bench them!
        const currentSlot = Object.keys(lineup).find((k) => lineup[k] === playerId);
        if (currentSlot) {
          const nextLineup = { ...lineup };
          delete nextLineup[currentSlot];
          onUpdateLineup(nextLineup);
          playSatisfactionChime('rotation-due');
          playSatisfactionVibration('test');
        }
      }
    }
  };

  // Audio Context for beep alerts
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Global listener to unlock iOS Safari Web Audio restrictions on any user gesture
  useEffect(() => {
    const unlockAudio = () => {
      try {
        if (!audioCtxRef.current) {
          audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
        }
        const ctx = audioCtxRef.current;
        if (ctx && ctx.state === 'suspended') {
          ctx.resume();
        }
        // Play a short silent buffer to satisfy iOS auto-play gesture requirements
        if (ctx) {
          const buffer = ctx.createBuffer(1, 1, 22050);
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.connect(ctx.destination);
          source.start(0);
        }
      } catch (e) {
        console.warn('Silent audio unlock failed', e);
      }
    };

    window.addEventListener('click', unlockAudio, { once: true });
    window.addEventListener('touchstart', unlockAudio, { once: true });
    return () => {
      window.removeEventListener('click', unlockAudio);
      window.removeEventListener('touchstart', unlockAudio);
    };
  }, []);

  // Integrated Chime & Vibration Player
  const playSatisfactionChime = (triggerType: 'timer-end' | 'rotation-due' | 'test') => {
    if (!soundEnabled) return;
    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume();
      }

      const mainVolume = soundVolume;
      const now = ctx.currentTime;

      const playTone = (freq: number, startDelay: number, duration: number, type: OscillatorType = 'sine', decayMult = 1.0) => {
        const osc = ctx.createOscillator();
        const gainNode = ctx.createGain();
        osc.type = type;
        osc.frequency.value = freq;

        osc.connect(gainNode);
        gainNode.connect(ctx.destination);

        const startTime = now + startDelay;
        gainNode.gain.setValueAtTime(0.0001, startTime);
        
        // Attack
        gainNode.gain.linearRampToValueAtTime(mainVolume * 0.35, startTime + 0.015);
        // Decay
        gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + duration * decayMult);

        osc.start(startTime);
        osc.stop(startTime + duration + 0.05);
      };

      if (triggerType === 'rotation-due') {
        if (soundTone === 'acoustic') {
          // Double upbeat acoustic bell
          playTone(587.33, 0.0, 0.45, 'sine'); // D5
          playTone(587.33 * 1.5, 0.0, 0.3, 'sine');
          playTone(880.00, 0.12, 0.55, 'sine'); // A5
          playTone(880.00 * 1.5, 0.12, 0.4, 'sine');
        } else if (soundTone === 'marimba') {
          // Playful woodblock tap pair
          playTone(440.00, 0.0, 0.18, 'triangle');
          playTone(554.37, 0.08, 0.22, 'triangle');
        } else if (soundTone === 'digital') {
          // Tech electronic beep
          playTone(1046.50, 0.0, 0.08, 'square'); // C6
          playTone(1567.98, 0.08, 0.12, 'square'); // G6
        } else {
          // Classic beep
          playTone(880, 0.0, 0.15, 'sine');
          playTone(880, 0.2, 0.15, 'sine');
        }
      } else if (triggerType === 'timer-end') {
        if (soundTone === 'acoustic') {
          // Lush major chord chime sequence: C5, E5, G5, C6
          const notes = [523.25, 659.25, 783.99, 1046.50];
          notes.forEach((freq, idx) => {
            playTone(freq, idx * 0.1, 0.8, 'sine');
            playTone(freq * 1.5, idx * 0.1, 0.6, 'sine');
          });
          // Staggered second repetition
          notes.forEach((freq, idx) => {
            playTone(freq, 0.7 + idx * 0.08, 0.8, 'sine');
            playTone(freq * 1.5, 0.7 + idx * 0.08, 0.6, 'sine');
          });
        } else if (soundTone === 'marimba') {
          // Warm repeating marimba roll
          const notes = [329.63, 392.00, 523.25, 659.25];
          notes.forEach((freq, idx) => {
            playTone(freq, idx * 0.08, 0.3, 'triangle');
            playTone(freq, 0.35 + idx * 0.08, 0.3, 'triangle');
            playTone(freq, 0.7 + idx * 0.08, 0.5, 'triangle');
          });
        } else if (soundTone === 'digital') {
          // Futuristic alarm melody
          for (let i = 0; i < 4; i++) {
            playTone(1320, i * 0.18, 0.12, 'square');
            playTone(1760, i * 0.18 + 0.06, 0.12, 'sawtooth');
          }
        } else {
          // Classic
          playTone(880, 0.0, 0.25, 'sine');
          playTone(880, 0.3, 0.25, 'sine');
          playTone(880, 0.6, 0.25, 'sine');
        }
      } else if (triggerType === 'test') {
        if (soundTone === 'acoustic') {
          // Clean chime preview
          playTone(523.25, 0.0, 0.7, 'sine');
          playTone(523.25 * 1.5, 0.0, 0.5, 'sine');
        } else if (soundTone === 'marimba') {
          // Warm marimba tap
          playTone(523.25, 0.0, 0.25, 'triangle');
        } else if (soundTone === 'digital') {
          // High electronic chirp
          playTone(1200, 0.0, 0.08, 'square');
        } else {
          playTone(880, 0.0, 0.18, 'sine');
        }
      }
    } catch (e) {
      console.warn('Audio feedback failed', e);
    }
  };

  const playSatisfactionVibration = (triggerType: 'timer-end' | 'rotation-due' | 'test') => {
    if (!hapticEnabled) return;
    try {
      // Trigger native iOS Taptic Engine impact/notification
      if (triggerType === 'timer-end' || hapticPattern === 'intense') {
        triggerHaptic('heavy');
      } else if (triggerType === 'rotation-due') {
        triggerHaptic('warning');
      } else {
        triggerHaptic('medium');
      }

      if (!navigator.vibrate) return;
      let pattern: number[] = [];

      if (hapticPattern === 'pulse') {
        if (triggerType === 'rotation-due') {
          pattern = [100, 50, 100];
        } else if (triggerType === 'timer-end') {
          pattern = [200, 100, 200, 100, 200];
        } else {
          pattern = [100];
        }
      } else if (hapticPattern === 'double-tap') {
        if (triggerType === 'rotation-due') {
          pattern = [50, 40, 50];
        } else if (triggerType === 'timer-end') {
          pattern = [70, 50, 70, 100, 70, 50, 70];
        } else {
          pattern = [60, 40, 60];
        }
      } else if (hapticPattern === 'heartbeat') {
        if (triggerType === 'rotation-due') {
          pattern = [80, 100, 150];
        } else if (triggerType === 'timer-end') {
          pattern = [120, 120, 250, 120, 120, 250];
        } else {
          pattern = [90, 90, 120];
        }
      } else if (hapticPattern === 'intense') {
        if (triggerType === 'rotation-due') {
          pattern = [250, 80, 250];
        } else if (triggerType === 'timer-end') {
          pattern = [400, 80, 400, 80, 400];
        } else {
          pattern = [300];
        }
      }

      if (pattern.length > 0) {
        navigator.vibrate(pattern);
      }
    } catch (e) {}
  };

  // Tracking seconds on ground & bench
  useEffect(() => {
    if (clockRunning) {
      clockIntervalRef.current = setInterval(() => {
        setClockRemaining((prev) => {
          if (prev <= 1) {
            setClockRunning(false);
            playSatisfactionChime('timer-end');
            playSatisfactionVibration('timer-end');
            return 0;
          }
          return prev - 1;
        });

        // Update player timers, reading current values off refs rather
        // than the effect's own closure — this is what lets the interval
        // stay alive for the whole quarter instead of being torn down and
        // recreated every second.
        const currentPlayers = tickPlayersRef.current;
        const currentLineup = tickLineupRef.current;
        const updatedPlayers = currentPlayers.map((p) => {
          if (p.status !== 'available') return p;
          const currentSlot = Object.keys(currentLineup).find((key) => currentLineup[key] === p.id);
          if (currentSlot) {
            const nextSlotTimes = { ...(p.slotTimes || {}) };
            nextSlotTimes[currentSlot] = (nextSlotTimes[currentSlot] || 0) + 1;
            return {
              ...p,
              active: p.active + 1,
              slotTimes: nextSlotTimes,
            };
          } else {
            return { ...p, bench: p.bench + 1 };
          }
        });
        tickPlayersRef.current = updatedPlayers;

        // Update on-screen state every second, with no network call, so
        // active/bench times still visibly tick up live everywhere in the
        // app (Team View, bench sidebar, etc).
        if (onUpdatePlayersLocal) {
          onUpdatePlayersLocal(updatedPlayers);
        } else {
          onUpdatePlayers(updatedPlayers);
        }

        // Only push a real Firestore save (and its "saved" toast) every
        // CLOCK_SYNC_INTERVAL_SECONDS, not every tick.
        clockTicksSinceSyncRef.current += 1;
        if (clockTicksSinceSyncRef.current >= CLOCK_SYNC_INTERVAL_SECONDS) {
          clockTicksSinceSyncRef.current = 0;
          onUpdatePlayers(updatedPlayers);
        }
      }, 1000);
    } else {
      if (clockIntervalRef.current) {
        clearInterval(clockIntervalRef.current);
        clockIntervalRef.current = null;
      }
      // Flush any seconds tracked since the last cloud sync as soon as the
      // clock stops or is paused, so pausing never silently drops up to
      // CLOCK_SYNC_INTERVAL_SECONDS of tracked player time.
      if (clockTicksSinceSyncRef.current > 0) {
        clockTicksSinceSyncRef.current = 0;
        onUpdatePlayers(tickPlayersRef.current);
      }
    }

    return () => {
      if (clockIntervalRef.current) {
        clearInterval(clockIntervalRef.current);
      }
    };
  }, [clockRunning]);

  // Mirror Quarter Clock to iOS Lock Screen & Apple Watch when active
  useEffect(() => {
    if (!lockScreenSupported || !watchMirrorEnabled) {
      if (watchSessionStartedRef.current) {
        watchSessionStartedRef.current = false;
        void stopLockScreenTimer();
      }
      return;
    }

    const title = `Q${score.quarter} Match Clock`;
    const context = gameInfo.opponent ? `vs ${gameInfo.opponent}` : (activeTeamProfile?.name || 'Game Day');
    const payload = {
      title,
      subtitle: formatLockScreenSubtitle(clockRunning, context),
      totalSeconds: quarterLengthSecs,
      remainingSeconds: clockRemaining,
      running: clockRunning,
    };

    if (clockRunning) {
      watchSessionStartedRef.current = true;
      void startLockScreenTimer(payload);
    } else if (watchSessionStartedRef.current) {
      void updateLockScreenTimer(payload);
    }
  }, [lockScreenSupported, watchMirrorEnabled, clockRunning, score.quarter, gameInfo.opponent, activeTeamProfile?.name]);

  // Listen for iPhone Lock Screen / Apple Watch remote commands
  useEffect(() => {
    if (!lockScreenSupported) return;
    const unsubscribe = addLockScreenTimerCommandListener((action) => {
      if (action === 'end') {
        setClockRunning(false);
        watchSessionStartedRef.current = false;
        void stopLockScreenTimer();
        return;
      }
      if (action === 'play') {
        setClockRunning(true);
      } else if (action === 'pause') {
        setClockRunning(false);
      } else {
        setClockRunning((prev) => !prev);
      }
    });
    return () => unsubscribe();
  }, [lockScreenSupported]);


  // Handle auto alert when rotation is due
  const elapsedMinute = Math.max(
    0,
    Math.min(quarterLengthMins, Math.floor((quarterLengthSecs - clockRemaining) / 60))
  );

  const plannedRotations = rotations.filter(
    (r) => (activePlanIds.length === 0 || activePlanIds.includes(r.planId) || r.origin === 'planMode' || !r.planId) && (r.outId || r.inId)
  );

  // Untimed planned substitutions for the active quarter (ready on coach's call without a timer)
  const untimedPlannedRotations = plannedRotations.filter(
    (r) => !r.applied && (r.isUntimed || r.minute === 0) && (r.quarter === score.quarter || !r.quarter || r.quarter === 0)
  );

  // All untimed planned substitutions across all quarters
  const allUntimedRotations = plannedRotations.filter(
    (r) => !r.applied && (r.isUntimed || r.minute === 0)
  );

  // Timed rotations that have reached or passed their scheduled minute mark
  const dueRotations = plannedRotations.filter(
    (r) => !r.applied && !r.isUntimed && r.minute > 0 && r.quarter === score.quarter && r.minute <= elapsedMinute
  );

  // Next upcoming timed rotation in this quarter
  const nextRotation = plannedRotations
    .filter((r) => !r.applied && !r.isUntimed && r.minute > 0 && r.quarter === score.quarter && r.minute > elapsedMinute)
    .sort((a, b) => a.minute - b.minute)[0] || null;

  // Beep whenever a new rotation becomes due
  const prevDueCountRef = useRef(0);
  useEffect(() => {
    if (dueRotations.length > prevDueCountRef.current) {
      playSatisfactionChime('rotation-due');
      playSatisfactionVibration('rotation-due');
      setAlertCollapsed(false); // expand alert card
    }
    prevDueCountRef.current = dueRotations.length;
  }, [dueRotations.length]);

  // Auto trigger chime & vibration when match clock reaches the 5-minute mark (300s elapsed)
  useEffect(() => {
    const elapsedSecs = Math.max(0, quarterLengthSecs - clockRemaining);
    if (elapsedSecs >= 300 && !alerted5MinQuarters.includes(score.quarter)) {
      setAlerted5MinQuarters((prev) => [...prev, score.quarter]);
      playSatisfactionChime('rotation-due');
      playSatisfactionVibration('rotation-due');
      setAlertCollapsed(false); // Auto expand Coach's Action Panel
    }
  }, [clockRemaining, score.quarter, alerted5MinQuarters]);

  // Format MM:SS helper
  const fmt = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Coaching Insights calculator - evaluates full bench list for multiple rotations
  const coachingInsights = (): {
    needRest: Player[];
    fresh: Player[];
    outPlayer?: Player;
    inPlayer?: Player;
    midPlayer?: Player;
    outSlot?: string;
    midSlot?: string;
    type: 'direct' | 'threeway' | 'multiple' | 'none';
    suggestion: string;
    reason?: string;
    priorityLabel?: string;
    elapsedSeconds: number;
    is5MinMarkReached: boolean;
    secondsUntil5Min: number;
    suggestionsList: RotationSuggestionItem[];
    gaps?: RotationGap[];
  } => {
    const elapsedSeconds = Math.max(0, quarterLengthSecs - clockRemaining);
    const is5MinMarkReached = elapsedSeconds >= 300;
    const secondsUntil5Min = Math.max(0, 300 - elapsedSeconds);

    const onGroundIds = new Set(Object.values(lineup));
    
    // Collect all players participating in unapplied standard rotation plan entries
    const unappliedPlanRotations = rotations.filter((r) => {
      if (r.applied) return false;
      const matchesPlan = activePlanIds.length === 0 || activePlanIds.includes(r.planId);
      const matchesQuarter = r.quarter === score.quarter;
      return matchesPlan || matchesQuarter;
    });

    const playersInStandardPlan = new Set<string>();
    unappliedPlanRotations.forEach((r) => {
      if (r.outId) playersInStandardPlan.add(r.outId);
      if (r.inId) playersInStandardPlan.add(r.inId);
      if (r.groupP1Id) playersInStandardPlan.add(r.groupP1Id);
      if (r.groupP2Id) playersInStandardPlan.add(r.groupP2Id);
      if (r.groupP3Id) playersInStandardPlan.add(r.groupP3Id);
    });

    const onGroundUnplanned = players.filter(
      (p) => p.status === 'available' && onGroundIds.has(p.id) && !playersInStandardPlan.has(p.id)
    );
    const onBenchUnplanned = players.filter(
      (p) => p.status === 'available' && !onGroundIds.has(p.id) && !playersInStandardPlan.has(p.id)
    );

    const needRest = onGroundUnplanned
      .filter((p) => p.active >= 4 * 60) // 4+ mins active play
      .sort((a, b) => b.active - a.active);

    const fresh = onBenchUnplanned
      .filter((p) => p.bench >= 1 * 60) // 1+ min bench rest
      .sort((a, b) => b.bench - a.bench);

    if (onGroundUnplanned.length === 0 || onBenchUnplanned.length === 0) {
      return {
        needRest: [],
        fresh: [],
        type: 'none',
        suggestion: 'No available players for rotation',
        elapsedSeconds,
        is5MinMarkReached,
        secondsUntil5Min,
        suggestionsList: [],
        gaps: detectRotationGaps(players, lineup, rotations, score.quarter),
      };
    }

    const getNormPositions = (p: Player) => (p.positions || []).map(normalizePosition);

    const suggestionsList: RotationSuggestionItem[] = [];
    let availOnGround = [...onGroundUnplanned].sort((a, b) => b.active - a.active);
    let availBench = [...onBenchUnplanned].sort((a, b) => b.bench - a.bench);

    // Loop to build multiple rotation recommendations from the bench list
    while (availOnGround.length > 0 && availBench.length > 0 && suggestionsList.length < 4) {
      const outPlayer = availOnGround[0];
      const outSlot = Object.keys(lineup).find((k) => lineup[k] === outPlayer.id);
      const outZone = outSlot ? getZoneForPosition(outSlot) : (outPlayer.primaryZone || 'MID');

      let matched = false;

      // 1. Direct Swap - Preferred Position Match (treating Left and Right positions as equivalent)
      const prefCandidates = availBench.filter((p) => {
        const normPos = getNormPositions(p);
        return outSlot && normPos.some((pos) => matchPositions(pos, outSlot)) && !isComboIgnored(outPlayer.id, p.id);
      });
      if (prefCandidates.length > 0) {
        const inPlayer = prefCandidates[0];
        suggestionsList.push({
          id: `sug-pref-${outPlayer.id}-${inPlayer.id}-${suggestionsList.length}`,
          type: 'direct',
          priorityLabel: 'Preferred Position Match',
          outPlayer,
          inPlayer,
          outSlot,
          reason: `#${inPlayer.number} ${inPlayer.name} prefers position ${outSlot} (L/R equivalent: ${getNormPositions(inPlayer).join('/')})`,
          suggestionText: `OUT #${outPlayer.number} ${outPlayer.nick || outPlayer.name} (${outSlot || outZone}) ➔ IN #${inPlayer.number} ${inPlayer.nick || inPlayer.name} (Pref Pos: ${getNormPositions(inPlayer).join('/')})`,
        });
        availOnGround = availOnGround.filter((p) => p.id !== outPlayer.id);
        availBench = availBench.filter((p) => p.id !== inPlayer.id);
        matched = true;
        continue;
      }

      // 2. Direct Swap - Primary Zone Match in remaining bench
      const primaryCandidates = availBench.filter((p) => p.primaryZone === outZone && !isComboIgnored(outPlayer.id, p.id));
      if (primaryCandidates.length > 0) {
        const inPlayer = primaryCandidates[0];
        suggestionsList.push({
          id: `sug-${outPlayer.id}-${inPlayer.id}-${suggestionsList.length}`,
          type: 'direct',
          priorityLabel: 'Primary Zone Match',
          outPlayer,
          inPlayer,
          outSlot,
          reason: `#${inPlayer.number} ${inPlayer.name} primary zone is ${outZone} (${fmt(inPlayer.bench)} bench rest)`,
          suggestionText: `OUT #${outPlayer.number} ${outPlayer.nick || outPlayer.name} (${outSlot || outZone}) ➔ IN #${inPlayer.number} ${inPlayer.nick || inPlayer.name} (Primary Zone: ${outZone})`,
        });
        availOnGround = availOnGround.filter((p) => p.id !== outPlayer.id);
        availBench = availBench.filter((p) => p.id !== inPlayer.id);
        matched = true;
        continue;
      }

      // 3. 3-Way Chain Swap
      for (const mPlayer of availOnGround) {
        if (mPlayer.id === outPlayer.id) continue;
        const midSlot = Object.keys(lineup).find((k) => lineup[k] === mPlayer.id);
        if (!midSlot) continue;
        const midZone = getZoneForPosition(midSlot);

        const mNormPos = getNormPositions(mPlayer);
        const mMatchesOut = mPlayer.primaryZone === outZone || (outSlot && mNormPos.includes(normalizePosition(outSlot))) || mNormPos.some((p) => getZoneForPosition(p) === outZone);

        if (mMatchesOut) {
          const benchForMid = availBench.filter((b) => {
            if (isComboIgnored(outPlayer.id, b.id, mPlayer.id)) return false;
            const bNormPos = getNormPositions(b);
            return b.primaryZone === midZone || bNormPos.includes(normalizePosition(midSlot)) || bNormPos.some((p) => getZoneForPosition(p) === midZone);
          });

          if (benchForMid.length > 0) {
            const inPlayer = benchForMid[0];
            suggestionsList.push({
              id: `sug-3w-${outPlayer.id}-${inPlayer.id}-${suggestionsList.length}`,
              type: 'threeway',
              priorityLabel: '3-Way Chain Swap',
              outPlayer,
              inPlayer,
              midPlayer: mPlayer,
              outSlot,
              midSlot,
              reason: `Shift on-field #${mPlayer.number} ${mPlayer.name} (${midSlot} ➔ ${outSlot}) to free ${midSlot} for bench #${inPlayer.number} ${inPlayer.name}`,
              suggestionText: `3-Way Swap: #${mPlayer.number} ${mPlayer.nick || mPlayer.name} (${midSlot} ➔ ${outSlot}). OUT #${outPlayer.number} ${outPlayer.nick || outPlayer.name} ➔ Bench. IN #${inPlayer.number} ${inPlayer.nick || inPlayer.name} ➔ ${midSlot}.`,
            });
            availOnGround = availOnGround.filter((p) => p.id !== outPlayer.id && p.id !== mPlayer.id);
            availBench = availBench.filter((p) => p.id !== inPlayer.id);
            matched = true;
            break;
          }
        }
      }

      if (matched) continue;

      // 4. Heatmap Experience Option
      const benchWithHeatmap = [...availBench]
        .filter((p) => !isComboIgnored(outPlayer.id, p.id))
        .map((p) => {
          const slotSecs = (outSlot && p.slotTimes?.[outSlot]) || 0;
          let zoneSecs = 0;
          if (p.slotTimes) {
            Object.entries(p.slotTimes).forEach(([posKey, secs]) => {
              if (getZoneForPosition(posKey) === outZone) {
                zoneSecs += secs || 0;
              }
            });
          }
          return { player: p, score: slotSecs * 2 + zoneSecs };
        })
        .sort((a, b) => b.score - a.score || b.player.bench - a.player.bench);

      if (benchWithHeatmap.length > 0 && benchWithHeatmap[0].score > 0) {
        const inPlayer = benchWithHeatmap[0].player;
        suggestionsList.push({
          id: `sug-hm-${outPlayer.id}-${inPlayer.id}-${suggestionsList.length}`,
          type: 'direct',
          priorityLabel: 'Heatmap Experience Option',
          outPlayer,
          inPlayer,
          outSlot,
          reason: `#${inPlayer.number} ${inPlayer.name} has prior historic heatmap experience in ${outSlot || outZone}`,
          suggestionText: `OUT #${outPlayer.number} ${outPlayer.nick || outPlayer.name} (${outSlot || outZone}) ➔ IN #${inPlayer.number} ${inPlayer.nick || inPlayer.name} (Heatmap: ${outZone})`,
        });
        availOnGround = availOnGround.filter((p) => p.id !== outPlayer.id);
        availBench = availBench.filter((p) => p.id !== inPlayer.id);
        matched = true;
        continue;
      }

      // 5. Default Fresh Legs Swap
      const freshLegsCandidates = availBench.filter((p) => !isComboIgnored(outPlayer.id, p.id));
      if (freshLegsCandidates.length > 0) {
        const defaultInPlayer = freshLegsCandidates[0];
        suggestionsList.push({
          id: `sug-fl-${outPlayer.id}-${defaultInPlayer.id}-${suggestionsList.length}`,
          type: 'direct',
          priorityLabel: 'Fresh Legs Swap',
          outPlayer,
          inPlayer: defaultInPlayer,
          outSlot,
          reason: `General rest rotation based on longest bench rest (${fmt(defaultInPlayer.bench)})`,
          suggestionText: `OUT #${outPlayer.number} ${outPlayer.nick || outPlayer.name} (${outSlot || 'Field'}) ➔ IN #${defaultInPlayer.number} ${defaultInPlayer.nick || defaultInPlayer.name}`,
        });
        availOnGround = availOnGround.filter((p) => p.id !== outPlayer.id);
        availBench = availBench.filter((p) => p.id !== defaultInPlayer.id);
        matched = true;
        continue;
      }

      // If no candidate matched for outPlayer, remove outPlayer from availOnGround so algorithm evaluates next player
      if (!matched) {
        availOnGround = availOnGround.filter((p) => p.id !== outPlayer.id);
      }
    }

    const firstItem = suggestionsList[0];

    const gaps = detectRotationGaps(players, lineup, rotations, score.quarter);

    return {
      needRest,
      fresh,
      outPlayer: firstItem?.outPlayer,
      inPlayer: firstItem?.inPlayer,
      midPlayer: firstItem?.midPlayer,
      outSlot: firstItem?.outSlot,
      midSlot: firstItem?.midSlot,
      type: suggestionsList.length > 1 ? 'multiple' : (firstItem?.type || 'none'),
      priorityLabel: firstItem?.priorityLabel,
      reason: firstItem?.reason,
      suggestion: suggestionsList.map((s) => s.suggestionText).join(' | ') || 'No available players for rotation',
      elapsedSeconds,
      is5MinMarkReached,
      secondsUntil5Min,
      suggestionsList,
      gaps,
    };
  };

  const insights = coachingInsights();

  const handleAutoFillGaps = () => {
    if (!insights.gaps || insights.gaps.length === 0) return;

    const nextLineup = { ...lineup };
    const nextRotations = [...rotations];
    let changesCount = 0;

    insights.gaps.forEach((gap) => {
      if (gap.type === 'empty_slot' && gap.slotKey) {
        const assignedIds = new Set(Object.values(nextLineup).filter(Boolean));
        const avail = players.filter((p) => p.status === 'available' && !assignedIds.has(p.id));
        if (avail.length > 0) {
          const prefMatch = avail.find((p) => (p.positions || []).some((pos) => matchPositions(pos, gap.slotKey!)));
          const chosen = prefMatch || avail.find((p) => p.primaryZone === getZoneForPosition(gap.slotKey!)) || avail[0];
          nextLineup[gap.slotKey] = chosen.id;
          changesCount++;
        }
      } else if (gap.type === 'unassigned_plan' && gap.rotId) {
        const rotIndex = nextRotations.findIndex((r) => r.id === gap.rotId);
        if (rotIndex !== -1) {
          const r = nextRotations[rotIndex];
          const assignedIds = new Set(Object.values(nextLineup).filter(Boolean));
          const avail = players.filter((p) => p.status === 'available' && !assignedIds.has(p.id));
          if (!r.inId && avail.length > 0) {
            const outPlayer = players.find((p) => p.id === r.outId);
            const outSlot = outPlayer ? Object.keys(nextLineup).find((k) => nextLineup[k] === outPlayer.id) : null;
            const prefMatch = outSlot ? avail.find((p) => (p.positions || []).some((pos) => matchPositions(pos, outSlot))) : null;
            const chosen = prefMatch || avail[0];
            nextRotations[rotIndex] = { ...r, inId: chosen.id, inn: `#${chosen.number} ${chosen.name}` };
            changesCount++;
          }
        }
      }
    });

    if (changesCount > 0) {
      onUpdateLineup(nextLineup);
      onUpdateRotations(nextRotations);
    }
  };

  const handleAskJarvisFixGaps = () => {
    if (!insights.gaps || insights.gaps.length === 0) return;
    const gapListText = insights.gaps.map((g) => `• ${g.title}: ${g.description}`).join('\n');
    const assignedIds = new Set(Object.values(lineup).filter(Boolean));
    const availBench = players.filter((p) => p.status === 'available' && !assignedIds.has(p.id));
    const benchStr = availBench.map((p) => `#${p.number} ${p.name} (Pref: ${(p.positions || []).join('/') || p.primaryZone})`).join(', ');

    const prompt = `I have ${insights.gaps.length} rotation gap(s) flagged for Quarter ${score.quarter}:\n${gapListText}\n\nAvailable bench players:\n${benchStr}\n\nPlease analyze these gaps, suggest position placements (treating Left and Right positions as equivalent), and provide an optimal tactical rotation plan!`;

    localStorage.setItem('iiq_pending_jarvis_prompt', prompt);
    if (onNavigate) {
      onNavigate('jarvis');
    }
  };

  // Score handlers
  const handleScore = (side: 'home' | 'away', type: 'goal' | 'behind' | 'undoGoal' | 'undoBehind') => {
    const currentQIndex = score.quarter - 1;
    const updated = { ...score };
    const detail = updated[side];

    if (type === 'goal') {
      detail.goals += 1;
      detail.quarters[currentQIndex].g += 1;
    } else if (type === 'behind') {
      detail.behinds += 1;
      detail.quarters[currentQIndex].b += 1;
    } else if (type === 'undoGoal' && detail.goals > 0) {
      detail.goals -= 1;
      if (detail.quarters[currentQIndex].g > 0) {
        detail.quarters[currentQIndex].g -= 1;
      }
    } else if (type === 'undoBehind' && detail.behinds > 0) {
      detail.behinds -= 1;
      if (detail.quarters[currentQIndex].b > 0) {
        detail.quarters[currentQIndex].b -= 1;
      }
    }

    onUpdateScore(updated);

    // Satisfying scoring confirmation tap/chime
    playSatisfactionChime('test');
    playSatisfactionVibration('test');
  };

  const handleSetQuarter = (q: number) => {
    setClockRunning(false);
    setClockRemaining(quarterLengthSecs);
    onUpdateScore({ ...score, quarter: q });
  };

  // Apply a rotation
  const handleApplyRotation = (rotId: string) => {
    const rot = rotations.find((r) => r.id === rotId);
    if (!rot) return;

    // Execute swap
    const nextLineup = { ...lineup };
    const outSlot = rot.outSlot || Object.keys(lineup).find((k) => lineup[k] === rot.outId);
    const inSlot = rot.inSlot || Object.keys(lineup).find((k) => lineup[k] === rot.inId);

    if (rot.outId && rot.inId) {
      if (outSlot && inSlot) {
        nextLineup[outSlot] = rot.inId;
        nextLineup[inSlot] = rot.outId;
      } else if (outSlot) {
        nextLineup[outSlot] = rot.inId;
      } else if (inSlot) {
        nextLineup[inSlot] = rot.inId;
      }
    } else if (rot.outId && !rot.inId) {
      // Player moving to bench
      if (outSlot) {
        delete nextLineup[outSlot];
      }
    } else if (!rot.outId && rot.inId && inSlot) {
      // Player placed from bench to open slot
      nextLineup[inSlot] = rot.inId;
    }

    onUpdateLineup(nextLineup);

    // Mark applied
    onUpdateRotations(
      rotations.map((r) => (r.id === rotId ? { ...r, applied: true, status: 'applied' } : r))
    );

    // Play successful swap arpeggio chime and vibration
    playSatisfactionChime('rotation-due');
    playSatisfactionVibration('rotation-due');
  };

  // Guided Swap logic
  const handleConfirmGuidedSwap = () => {
    if (!guidedRotationId) return;
    handleApplyRotation(guidedRotationId);
    setGuidedRotationId(null);
  };

  // Move player to slot helper
  const handleMovePlayer = (pid: string, targetSlot: string) => {
    const nextLineup = { ...lineup };
    const currentSlot = Object.keys(lineup).find((k) => lineup[k] === pid);

    if (currentSlot) {
      delete nextLineup[currentSlot];
    }

    const occupantPid = lineup[targetSlot];
    if (occupantPid && currentSlot) {
      nextLineup[currentSlot] = occupantPid;
    }

    nextLineup[targetSlot] = pid;
    onUpdateLineup(nextLineup);
  };

  // Immediate Change Execution from Drag Prompt
  const handleExecuteChangeNow = () => {
    if (!pendingDragChange) return;

    if (pendingDragChange.type === 'slot' && pendingDragChange.targetSlot) {
      handleMovePlayer(pendingDragChange.playerId, pendingDragChange.targetSlot);
    } else if (pendingDragChange.type === 'bench' && pendingDragChange.sourceSlot) {
      const nextLineup = { ...lineup };
      delete nextLineup[pendingDragChange.sourceSlot];
      onUpdateLineup(nextLineup);
    }

    playSatisfactionChime('rotation-due');
    playSatisfactionVibration('test');
    setPendingDragChange(null);
  };

  // Scheduled or Untimed Change Execution from Drag Prompt
  const handleConfirmPlannedChange = (isUntimed: boolean = false) => {
    if (!pendingDragChange) return;

    const movingPlayer = players.find((p) => p.id === pendingDragChange.playerId);
    const occupantPlayer = pendingDragChange.occupantPlayerId
      ? players.find((p) => p.id === pendingDragChange.occupantPlayerId)
      : null;

    if (!movingPlayer) {
      setPendingDragChange(null);
      return;
    }

    const planId = activePlanIds[0] || plans[0]?.id || 'game-rotations';

    let outId = '';
    let inId = '';
    let outDesc = '';
    let inDesc = '';

    if (pendingDragChange.type === 'bench') {
      // Player moving from field to bench
      outId = movingPlayer.id;
      inId = '';
      outDesc = `#${movingPlayer.number} ${movingPlayer.nick || movingPlayer.name} (${pendingDragChange.sourceSlot || 'Field'})`;
      inDesc = 'Bench Rest';
    } else if (pendingDragChange.type === 'slot') {
      if (occupantPlayer) {
        // Swapping positions / interchange
        outId = occupantPlayer.id;
        inId = movingPlayer.id;
        outDesc = `#${occupantPlayer.number} ${occupantPlayer.nick || occupantPlayer.name} (${pendingDragChange.targetSlot})`;
        inDesc = `#${movingPlayer.number} ${movingPlayer.nick || movingPlayer.name} (${pendingDragChange.sourceSlot || 'Bench'})`;
      } else {
        // Moving onto open position
        outId = '';
        inId = movingPlayer.id;
        outDesc = `Open Slot (${pendingDragChange.targetSlot})`;
        inDesc = `#${movingPlayer.number} ${movingPlayer.nick || movingPlayer.name}`;
      }
    }

    const newRotation: Rotation = {
      id: `rot-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      planId,
      teamId: activeTeamId || undefined,
      quarter: scheduleQuarter,
      minute: isUntimed ? 0 : scheduleMinute,
      isUntimed: isUntimed,
      type: pendingDragChange.type === 'bench' ? 'bench' : 'onfield',
      outId,
      inId,
      out: outDesc,
      inn: inDesc,
      note: scheduleNote.trim() || (isUntimed ? `Planned substitute for Q${scheduleQuarter} (Untimed • Ready on Call)` : `Scheduled change for Q${scheduleQuarter} @ ${scheduleMinute}m (${movingPlayer.name})`),
      applied: false,
      status: 'scheduled',
      outSlot: pendingDragChange.sourceSlot || pendingDragChange.targetSlot,
      inSlot: pendingDragChange.targetSlot,
      origin: 'planMode',
    };

    onUpdateRotations([...rotations, newRotation]);
    playSatisfactionChime('rotation-due');
    playSatisfactionVibration('rotation-due');
    setPendingDragChange(null);
    setAlertCollapsed(false);
  };

  const handleConfirmScheduledChange = () => {
    handleConfirmPlannedChange(false);
  };

  // Quick Untimed Sub Handler (from Coach Action Panel button)
  const handleSaveQuickUntimedSub = () => {
    if (!quickUntimedOutId || !quickUntimedInId) return;
    if (quickUntimedOutId === quickUntimedInId) return;

    const outP = players.find((p) => p.id === quickUntimedOutId);
    const inP = players.find((p) => p.id === quickUntimedInId);
    if (!outP || !inP) return;

    const outSlot = Object.keys(lineup).find((k) => lineup[k] === outP.id);
    const inSlot = Object.keys(lineup).find((k) => lineup[k] === inP.id);
    const planId = activePlanIds[0] || plans[0]?.id || 'game-rotations';

    const newRot: Rotation = {
      id: `rot-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      planId,
      teamId: activeTeamId || undefined,
      quarter: quickUntimedQuarter,
      minute: 0,
      isUntimed: true,
      type: (!outSlot || !inSlot) ? 'bench' : 'onfield',
      outId: outP.id,
      inId: inP.id,
      outSlot: outSlot,
      inSlot: inSlot,
      out: outSlot ? `OFF [${outSlot}] #${outP.number} ${outP.nick || outP.name}` : `OFF #${outP.number} ${outP.nick || outP.name}`,
      inn: inSlot ? `ON [${inSlot}] #${inP.number} ${inP.nick || inP.name}` : `ON #${inP.number} ${inP.nick || inP.name}`,
      note: quickUntimedNote.trim() || `Planned substitute for Q${quickUntimedQuarter} (Untimed)`,
      applied: false,
      status: 'scheduled',
      origin: 'planMode',
    };

    onUpdateRotations([...rotations, newRot]);
    playSatisfactionChime('rotation-due');
    playSatisfactionVibration('rotation-due');
    setShowQuickUntimedModal(false);
    setQuickUntimedOutId('');
    setQuickUntimedInId('');
    setQuickUntimedNote('');
    setAlertCollapsed(false);
  };

  const handleDeletePlannedRotation = (rotId: string) => {
    onUpdateRotations(rotations.filter((r) => r.id !== rotId));
  };

  // HTML5 Drag events
  const handleDragStart = (e: React.DragEvent, pid: string) => {
    setDraggedPlayerId(pid);
    e.dataTransfer.setData('text/plain', pid);
  };

  const handleDropOnSlot = (e: React.DragEvent, slot: string) => {
    e.preventDefault();
    const pid = draggedPlayerId || e.dataTransfer.getData('text/plain');
    setDraggedPlayerId(null);
    if (!pid) return;

    const p = players.find((x) => x.id === pid);
    if (!p || p.status !== 'available') return;

    const currentSlot = Object.keys(lineup).find((k) => lineup[k] === pid);
    if (currentSlot === slot) return; // Dropped on same position, no-op

    const occupantPid = lineup[slot];

    // Compute smart suggested minute interval based on current game elapsed clock
    const currentElapsedMin = Math.max(0, Math.min(quarterLengthMins, Math.floor((quarterLengthSecs - clockRemaining) / 60)));
    let nextSuggestedMin = 5;
    if (currentElapsedMin < 5) nextSuggestedMin = 5;
    else if (currentElapsedMin < 8) nextSuggestedMin = 8;
    else if (currentElapsedMin < 10) nextSuggestedMin = 10;
    else if (currentElapsedMin < 12) nextSuggestedMin = 12;
    else if (currentElapsedMin < 15) nextSuggestedMin = 15;
    else nextSuggestedMin = Math.min(25, currentElapsedMin + 2);

    setScheduleQuarter(score.quarter);
    setScheduleMinute(nextSuggestedMin);
    setScheduleNote('');
    setIsSchedulingMode(false);

    setPendingDragChange({
      type: 'slot',
      playerId: pid,
      targetSlot: slot,
      sourceSlot: currentSlot,
      occupantPlayerId: occupantPid && occupantPid !== pid ? occupantPid : undefined,
    });
  };

  const handleDropOnBench = (e: React.DragEvent) => {
    e.preventDefault();
    const pid = draggedPlayerId || e.dataTransfer.getData('text/plain');
    setDraggedPlayerId(null);
    if (!pid) return;

    const currentSlot = Object.keys(lineup).find((k) => lineup[k] === pid);
    if (!currentSlot) return; // Already on bench

    const currentElapsedMin = Math.max(0, Math.min(quarterLengthMins, Math.floor((quarterLengthSecs - clockRemaining) / 60)));
    let nextSuggestedMin = 5;
    if (currentElapsedMin < 5) nextSuggestedMin = 5;
    else if (currentElapsedMin < 8) nextSuggestedMin = 8;
    else if (currentElapsedMin < 10) nextSuggestedMin = 10;
    else if (currentElapsedMin < 12) nextSuggestedMin = 12;
    else if (currentElapsedMin < 15) nextSuggestedMin = 15;
    else nextSuggestedMin = Math.min(25, currentElapsedMin + 2);

    setScheduleQuarter(score.quarter);
    setScheduleMinute(nextSuggestedMin);
    setScheduleNote('');
    setIsSchedulingMode(false);

    setPendingDragChange({
      type: 'bench',
      playerId: pid,
      sourceSlot: currentSlot,
    });
  };

  const handleDropOnInjured = (e: React.DragEvent) => {
    e.preventDefault();
    const pid = draggedPlayerId || e.dataTransfer.getData('text/plain');
    if (!pid) return;

    // Mark injured
    onUpdatePlayers(
      players.map((p) => (p.id === pid ? { ...p, status: 'injured' } : p))
    );

    // Remove from slot
    const currentSlot = Object.keys(lineup).find((k) => lineup[k] === pid);
    if (currentSlot) {
      const nextLineup = { ...lineup };
      delete nextLineup[currentSlot];
      onUpdateLineup(nextLineup);
    }
    setDraggedPlayerId(null);
  };

  // Click & tap handlers for Action Sheets (Failsafe for mobile/non-drag devices)
  const handleTapEntity = (pid: string) => {
    const p = players.find((x) => x.id === pid);
    if (!p || p.status !== 'available') return;

    if (pendingActionMode === 'swap' && pendingActionPlayerId) {
      if (pendingActionPlayerId === pid) {
        // click on same player opens menu
        setPendingActionPlayerId(null);
        setPendingActionMode(null);
        setActionMenuPlayerId(pid);
        return;
      }
      // Swap players
      const nextLineup = { ...lineup };
      const aSlot = Object.keys(lineup).find((k) => lineup[k] === pendingActionPlayerId);
      const bSlot = Object.keys(lineup).find((k) => lineup[k] === pid);

      if (aSlot && bSlot) {
        nextLineup[aSlot] = pid;
        nextLineup[bSlot] = pendingActionPlayerId;
      } else if (aSlot) {
        nextLineup[aSlot] = pid;
      } else if (bSlot) {
        nextLineup[bSlot] = pendingActionPlayerId;
      }

      onUpdateLineup(nextLineup);
      setPendingActionPlayerId(null);
      setPendingActionMode(null);
      return;
    }

    setActionMenuPlayerId(pid);
  };

  const handleTapSlot = (slot: string) => {
    if (pendingActionMode === 'move' && pendingActionPlayerId) {
      handleMovePlayer(pendingActionPlayerId, slot);
      setPendingActionPlayerId(null);
      setPendingActionMode(null);
    } else {
      setAssigningSlot(slot);
    }
  };

  const handleMenuAction = (action: 'swap' | 'bench' | 'move' | 'injured' | 'other_team' | 'details') => {
    if (!actionMenuPlayerId) return;
    const pid = actionMenuPlayerId;
    setActionMenuPlayerId(null);

    if (action === 'swap') {
      setPendingActionPlayerId(pid);
      setPendingActionMode('swap');
    } else if (action === 'move') {
      setPendingActionPlayerId(pid);
      setPendingActionMode('move');
    } else if (action === 'bench') {
      const currentSlot = Object.keys(lineup).find((k) => lineup[k] === pid);
      if (currentSlot) {
        const nextLineup = { ...lineup };
        delete nextLineup[currentSlot];
        onUpdateLineup(nextLineup);
      }
    } else if (action === 'injured' || action === 'other_team') {
      const newStatus = action === 'other_team' ? 'other_team' : 'injured';
      onUpdatePlayers(
        players.map((p) => (p.id === pid ? { ...p, status: newStatus } : p))
      );
      const currentSlot = Object.keys(lineup).find((k) => lineup[k] === pid);
      if (currentSlot) {
        const nextLineup = { ...lineup };
        delete nextLineup[currentSlot];
        onUpdateLineup(nextLineup);
      }
    } else if (action === 'details') {
      onSelectPlayerId(pid);
      onNavigate('team');
    }
  };

  // Suggestion Apply Helpers
  const handleApplySuggestionItem = (item: RotationSuggestionItem) => {
    if (item.type === 'direct' && item.outPlayer && item.inPlayer) {
      const nextLineup = { ...lineup };
      const slot = item.outSlot || Object.keys(lineup).find((k) => lineup[k] === item.outPlayer.id);
      if (slot) {
        nextLineup[slot] = item.inPlayer.id;
      }
      onUpdateLineup(nextLineup);
    } else if (item.type === 'threeway' && item.outPlayer && item.inPlayer && item.midPlayer && item.outSlot && item.midSlot) {
      const nextLineup = { ...lineup };
      nextLineup[item.outSlot] = item.midPlayer.id;
      nextLineup[item.midSlot] = item.inPlayer.id;
      onUpdateLineup(nextLineup);
    }
  };

  const handleApplyAllSuggestions = () => {
    if (!insights.suggestionsList || insights.suggestionsList.length === 0) return;
    const nextLineup = { ...lineup };
    insights.suggestionsList.forEach((item) => {
      if (item.type === 'direct' && item.outPlayer && item.inPlayer) {
        const slot = item.outSlot || Object.keys(nextLineup).find((k) => nextLineup[k] === item.outPlayer.id);
        if (slot) {
          nextLineup[slot] = item.inPlayer.id;
        }
      } else if (item.type === 'threeway' && item.outPlayer && item.inPlayer && item.midPlayer && item.outSlot && item.midSlot) {
        nextLineup[item.outSlot] = item.midPlayer.id;
        nextLineup[item.midSlot] = item.inPlayer.id;
      }
    });
    onUpdateLineup(nextLineup);
  };

  const handleApplySuggestion = () => {
    handleApplyAllSuggestions();
  };

  // Derived available players lists
  const availablePlayers = players.filter((p) => p.status === 'available');
  const activeFldIds = new Set(Object.values(lineup));
  const benchPlayers = availablePlayers.filter((p) => !activeFldIds.has(p.id));
  const unavailablePlayers = players.filter((p) => p.status !== 'available');

  const totalPoints = (sDetail: any) => sDetail.goals * 6 + sDetail.behinds;

  if (showPlanMode) {
    return (
      <PlanModeView
        onClose={() => setShowPlanMode(false)}
        onNavigateToGameDay={() => setShowPlanMode(false)}
        players={players}
        onUpdatePlayers={onUpdatePlayers}
        lineup={lineup}
        onUpdateLineup={onUpdateLineup}
        rotations={rotations}
        onUpdateRotations={onUpdateRotations}
        plans={plans}
        onUpdatePlans={onUpdatePlans}
        currentQuarter={score.quarter}
        activePlanIds={activePlanIds}
        onTogglePlanRunning={onTogglePlanRunning}
      />
    );
  }

  const handleSwapPlayersPair = (playerAId: string, playerBId: string) => {
    if (playerAId === playerBId) return;
    const nextLineup = { ...lineup };
    const slotA = Object.keys(nextLineup).find((k) => nextLineup[k] === playerAId);
    const slotB = Object.keys(nextLineup).find((k) => nextLineup[k] === playerBId);

    if (slotA && slotB) {
      nextLineup[slotA] = playerBId;
      nextLineup[slotB] = playerAId;
    } else if (slotA) {
      nextLineup[slotA] = playerBId;
    } else if (slotB) {
      nextLineup[slotB] = playerAId;
    } else {
      return;
    }
    onUpdateLineup(nextLineup);
    playSatisfactionChime('rotation-due');
    playSatisfactionVibration('test');
  };

  const handleBenchPlayerById = (playerId: string) => {
    const slot = Object.keys(lineup).find((k) => lineup[k] === playerId);
    if (!slot) return;
    const nextLineup = { ...lineup };
    delete nextLineup[slot];
    onUpdateLineup(nextLineup);
    playSatisfactionChime('rotation-due');
    playSatisfactionVibration('test');
  };

  const handleSetPlayerStatusById = (
    playerId: string,
    status: 'available' | 'injured' | 'away' | 'other_team'
  ) => {
    onUpdatePlayers(players.map((p) => (p.id === playerId ? { ...p, status } : p)));
    if (status !== 'available') {
      const slot = Object.keys(lineup).find((k) => lineup[k] === playerId);
      if (slot) {
        const nextLineup = { ...lineup };
        delete nextLineup[slot];
        onUpdateLineup(nextLineup);
      }
    }
  };

  if (!fullOvalView) {
    return (
      <>
        <MobileGameDaySession
          players={players}
          lineup={lineup}
          score={score}
          gameInfo={gameInfo}
          activeTeamProfile={activeTeamProfile}
          clockRemaining={clockRemaining}
          clockRunning={clockRunning}
          quarterLengthMins={quarterLengthMins}
          onUpdateQuarterLengthMins={handleUpdateQuarterLengthMins}
          onUpdateGameInfo={onUpdateGameInfo}
          onUpdateLineup={onUpdateLineup}
          onAutoFillFairLineup={handleAutoFillFairLineup}
          onToggleClock={() => setClockRunning((prev) => !prev)}
          onStartClock={() => setClockRunning(true)}
          onPauseClock={() => setClockRunning(false)}
          onResetClock={() => {
            setClockRunning(false);
            setClockRemaining(quarterLengthSecs);
          }}
          onSetQuarter={handleSetQuarter}
          onScore={handleScore}
          dueRotations={dueRotations}
          untimedPlannedRotations={untimedPlannedRotations}
          nextRotation={nextRotation}
          suggestionsList={insights.suggestionsList}
          is5MinMarkReached={insights.is5MinMarkReached}
          onApplyRotation={handleApplyRotation}
          onApplySuggestionItem={handleApplySuggestionItem}
          onIgnoreSuggestionItem={handleIgnoreSuggestionItem}
          onSwapPlayers={handleSwapPlayersPair}
          onMovePlayerToSlot={handleMovePlayer}
          onBenchPlayer={handleBenchPlayerById}
          onSetPlayerStatus={handleSetPlayerStatusById}
          onOpenQuickPlanSub={() => {
            setQuickUntimedQuarter(score.quarter || 1);
            setShowQuickUntimedModal(true);
          }}
          onOpenScanSheet={() => setShowScanLineup(true)}
          onOpenVisualPlan={() => setShowPlanMode(true)}
          onSaveGameToHistory={onSaveGameToHistory}
          onCompleteGame={onCompleteGame}
          onNavigateHome={() => onNavigate('summary')}
          onSwitchToFullView={() => setFullOvalView(true)}
          lockScreenSupported={lockScreenSupported}
          watchMirrorEnabled={watchMirrorEnabled}
          onToggleWatchMirror={() => setWatchMirrorEnabled((prev) => !prev)}
        />

        {showQuickUntimedModal && (
          <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200 flex flex-col max-h-[90vh]">
              <div className="p-4 sm:p-5 bg-slate-900 text-white flex items-center justify-between">
                <div>
                  <h3 className="text-base font-black text-white">Plan Untimed Substitute</h3>
                  <p className="text-xs text-slate-300 font-medium">
                    Queue rotation to execute with 1 tap on your call
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowQuickUntimedModal(false)}
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 space-y-4 overflow-y-auto flex-1">
                <div>
                  <label className="text-[10px] font-black uppercase text-slate-600 tracking-wider block mb-1.5">
                    Match Quarter
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {[1, 2, 3, 4].map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setQuickUntimedQuarter(q)}
                        className={`py-2 rounded-xl text-xs font-black cursor-pointer border ${
                          quickUntimedQuarter === q
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        Q{q}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="text-[10px] font-black uppercase text-rose-700 tracking-wider block mb-1">
                    Player OFF
                  </label>
                  <select
                    value={quickUntimedOutId}
                    onChange={(e) => setQuickUntimedOutId(e.target.value)}
                    className="w-full p-2.5 border border-slate-200 bg-white rounded-xl text-xs font-bold text-slate-900"
                  >
                    <option value="">Select player coming off...</option>
                    {players
                      .filter((p) => p.status === 'available')
                      .map((p) => {
                        const slot = Object.keys(lineup).find((k) => lineup[k] === p.id);
                        return (
                          <option key={p.id} value={p.id}>
                            #{p.number} {p.name} {slot ? `[${slot}]` : '(Bench)'}
                          </option>
                        );
                      })}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-black uppercase text-emerald-700 tracking-wider block mb-1">
                    Player ON
                  </label>
                  <select
                    value={quickUntimedInId}
                    onChange={(e) => setQuickUntimedInId(e.target.value)}
                    className="w-full p-2.5 border border-slate-200 bg-white rounded-xl text-xs font-bold text-slate-900"
                  >
                    <option value="">Select player coming on...</option>
                    {players
                      .filter((p) => p.status === 'available' && p.id !== quickUntimedOutId)
                      .map((p) => {
                        const slot = Object.keys(lineup).find((k) => lineup[k] === p.id);
                        return (
                          <option key={p.id} value={p.id}>
                            #{p.number} {p.name} {slot ? `[${slot}]` : '(Bench)'}
                          </option>
                        );
                      })}
                  </select>
                </div>
              </div>
              <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowQuickUntimedModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!quickUntimedOutId || !quickUntimedInId}
                  onClick={handleSaveQuickUntimedSub}
                  className="px-5 py-2 text-xs font-black bg-blue-600 disabled:opacity-50 text-white rounded-xl cursor-pointer"
                >
                  Save Sub
                </button>
              </div>
            </div>
          </div>
        )}

        {showScanLineup && (
          <LineupPhotoImport
            players={players}
            onUpdatePlayers={onUpdatePlayers}
            onUpdateLineup={onUpdateLineup}
            apiKeys={apiKeys}
            onUpdateApiKeys={onUpdateApiKeys}
            isDebugEnabled={isDebugEnabled}
            onClose={() => setShowScanLineup(false)}
          />
        )}
      </>
    );
  }

  return (
    <div
      className={`space-y-5 relative ${
        isIPhone && fullOvalView
          ? 'px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]'
          : ''
      }`}
    >
      {isIPhone && fullOvalView && (
        <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-2xl px-3.5 py-2">
          <button
            type="button"
            onClick={() => onNavigate('summary')}
            className="min-h-[36px] px-2.5 rounded-xl text-slate-700 hover:bg-slate-100 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Home</span>
          </button>
          <span className="text-xs font-bold text-slate-500 truncate">Full Oval Board</span>
          <button
            type="button"
            onClick={() => setFullOvalView(false)}
            className="min-h-[36px] px-3 rounded-xl bg-slate-900 text-white text-xs font-extrabold cursor-pointer shrink-0"
          >
            Simple View
          </button>
        </div>
      )}

      {/* Unified Match Command Header + Scoreboard & Clock */}
      <section className="rounded-3xl bg-slate-900 text-white p-4 sm:p-5 space-y-4 shadow-sm border border-slate-800">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3.5 border-b border-slate-800">
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
              {gameInfo.round || 'Match Day'} · {gameInfo.date || 'Today'}
              {gameInfo.time ? ` · ${gameInfo.time}` : ''}
            </div>
            <h2 className="text-lg sm:text-xl font-black tracking-tight text-white truncate mt-0.5">
              {gameInfo.team || activeTeamProfile?.name || 'Our Team'}
              {gameInfo.opponent ? ` vs ${gameInfo.opponent}` : ''}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isIPhone && (
              <button
                type="button"
                onClick={() => setFullOvalView(false)}
                className="min-h-[38px] px-3 py-1.5 text-xs font-extrabold bg-sky-400 hover:bg-sky-300 text-slate-950 rounded-xl transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                <span>Match Flow</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowPlanMode(true)}
              className="min-h-[38px] px-3 py-1.5 text-xs font-extrabold bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-xl transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span>Visual Plan</span>
            </button>
            <button
              type="button"
              onClick={() => setShowScanLineup(true)}
              className="min-h-[38px] px-3 py-1.5 text-xs font-extrabold bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Camera className="w-3.5 h-3.5 shrink-0" />
              <span>Scan Sheet</span>
            </button>
            <button
              type="button"
              onClick={onSaveLineup}
              className="min-h-[38px] px-3 py-1.5 text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-xl transition cursor-pointer whitespace-nowrap"
            >
              Save Lineup
            </button>
            <button
              type="button"
              onClick={onOpenLoadLineup}
              className="min-h-[38px] px-3 py-1.5 text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-xl transition cursor-pointer whitespace-nowrap"
            >
              Load Saved
            </button>
            <button
              type="button"
              onClick={() => setScoreboardCollapsed((v) => !v)}
              className="min-h-[38px] px-3 py-1.5 text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl transition flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              {scoreboardCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
              <span>{scoreboardCollapsed ? 'Expand Bar' : 'Compact'}</span>
            </button>
          </div>
        </div>

        {/* Guided Swap Banner */}
        {guidedRotationId && (
          <div className="bg-amber-400/15 border border-amber-400/40 rounded-2xl p-3 flex flex-col md:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <RefreshCw className="w-4 h-4 text-amber-300 shrink-0" />
              <div className="text-xs font-bold text-white">
                Guided swap: {rotations.find((r) => r.id === guidedRotationId)?.out} ➔ {rotations.find((r) => r.id === guidedRotationId)?.inn}
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleConfirmGuidedSwap}
                className="px-3.5 py-1.5 text-xs font-extrabold bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl cursor-pointer"
              >
                Confirm Swap
              </button>
              <button
                type="button"
                onClick={() => setGuidedRotationId(null)}
                className="px-3.5 py-1.5 text-xs font-bold bg-slate-800 text-slate-200 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {scoreboardCollapsed ? (
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-mono tabular-nums">
            <div className="flex items-center gap-3">
              <span className="px-2 py-0.5 bg-blue-600 text-white rounded-md font-black">Q{score.quarter}</span>
              <span className="text-lg font-black text-white">{fmt(clockRemaining)}</span>
              <button
                type="button"
                onClick={() => setClockRunning(!clockRunning)}
                className={`px-3 py-1 rounded-lg font-sans font-extrabold cursor-pointer ${
                  clockRunning ? 'bg-amber-400 text-slate-950' : 'bg-emerald-500 text-slate-950'
                }`}
              >
                {clockRunning ? 'Pause' : 'Start'}
              </button>
            </div>
            <div className="flex items-center gap-2 text-sm font-black">
              <span className="text-sky-300">{totalPoints(score.home)}</span>
              <span className="text-slate-500 font-normal">–</span>
              <span className="text-rose-300">{totalPoints(score.away)}</span>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Quarter Clock Instrument (4 cols) */}
            <div className="lg:col-span-4 bg-slate-800/80 border border-slate-700/80 rounded-2xl p-4 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase tracking-wider text-sky-400">
                  Quarter Clock
                </span>
                <div className="flex items-center gap-1.5">
                  {lockScreenSupported && (
                    <button
                      type="button"
                      onClick={() => setWatchMirrorEnabled((v) => !v)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-extrabold flex items-center gap-1 cursor-pointer ${
                        watchMirrorEnabled ? 'bg-amber-400 text-slate-950' : 'bg-slate-700 text-slate-300'
                      }`}
                    >
                      <Watch className="w-3 h-3" />
                      <span>{watchMirrorEnabled ? 'Watch' : 'Off'}</span>
                    </button>
                  )}
                  <span className="text-[11px] font-mono tabular-nums font-bold text-slate-300">
                    {insights.is5MinMarkReached ? '5m Active' : `5m in ${fmt(insights.secondsUntil5Min)}`}
                  </span>
                </div>
              </div>

              <div>
                <div className="text-4xl font-black font-mono tabular-nums tracking-tight text-white">
                  {fmt(clockRemaining)}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                  {fmt(insights.elapsedSeconds)} / {quarterLengthMins}:00 elapsed
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setClockRunning(!clockRunning)}
                  className={`flex-1 min-h-[40px] rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    clockRunning
                      ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                      : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                  }`}
                >
                  {clockRunning ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                  <span>{clockRunning ? 'Pause' : 'Start Quarter'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setClockRunning(false);
                    setClockRemaining(quarterLengthSecs);
                  }}
                  className="w-10 min-h-[40px] bg-slate-700 hover:bg-slate-600 text-slate-100 rounded-xl flex items-center justify-center cursor-pointer transition"
                  title={`Reset ${quarterLengthMins}:00 Clock`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Live Scoreboard & Match Controls (8 cols) */}
            <div className="lg:col-span-8 bg-slate-800/80 border border-slate-700/80 rounded-2xl p-4 flex flex-col justify-between">
                <div className="flex justify-between items-center pb-2 border-b border-white/10 flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 bg-[var(--cyan)] text-black font-black text-[10px] rounded-md uppercase">
                      Q{score.quarter}
                    </span>
                    <span className="text-[10px] font-black uppercase text-gray-300">
                      {isEditingGameDetails ? 'Edit Game Details' : 'AFL Live Scores'}
                    </span>
                    {!isEditingGameDetails && (gameInfo.round || gameInfo.opponent) && (
                      <span className="text-[10px] text-gray-400 font-semibold hidden sm:inline">
                        • {gameInfo.round || 'Match'} {gameInfo.opponent ? `vs ${gameInfo.opponent}` : ''}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                    {!isEditingGameDetails && (
                      <div className="flex gap-1">
                        {[1, 2, 3, 4].map((q) => (
                          <button
                            key={q}
                            onClick={() => handleSetQuarter(q)}
                            className={`px-2 py-0.5 rounded text-[10px] font-black transition cursor-pointer ${
                              score.quarter === q ? 'bg-[var(--blue)] text-white' : 'bg-white/10 text-gray-300 hover:bg-white/20'
                            }`}
                          >
                            Q{q}
                          </button>
                        ))}
                      </div>
                    )}
                    <button
                      onClick={() => {
                        if (!isEditingGameDetails) {
                          setEditGameDraft({
                            team: gameInfo.team || activeTeamProfile?.name || '',
                            opponent: gameInfo.opponent || '',
                            round: gameInfo.round || '',
                            date: gameInfo.date || new Date().toISOString().slice(0, 10),
                            time: gameInfo.time || '',
                            ageGroup: gameInfo.ageGroup || activeTeamProfile?.ageGroup || 'Under 12',
                            playingTemplateId: gameInfo.playingTemplateId || activeTeamProfile?.defaultPlayingTemplateId || '18-a-side',
                          });
                          setIsEditingGameDetails(true);
                        } else {
                          setIsEditingGameDetails(false);
                        }
                      }}
                      className="px-2.5 py-1 bg-white/10 hover:bg-white/20 text-white rounded-lg text-[10px] font-black flex items-center gap-1 transition cursor-pointer"
                      title={isEditingGameDetails ? "Back to Scorecard" : "Edit Game Details"}
                    >
                      <Settings className="w-3 h-3 text-[var(--cyan)]" />
                      <span>{isEditingGameDetails ? 'Scorecard' : 'Edit Game Details'}</span>
                    </button>
                  </div>
                </div>

                {!isEditingGameDetails ? (
                  <div className="grid grid-cols-2 gap-4 py-3">
                    {/* Home Side */}
                    <div className="flex flex-col items-center border-r border-white/10 pr-2">
                      <div className="flex items-center gap-1.5 mb-1 justify-center text-center">
                        {(activeTeamProfile?.logoUrl || activeTeamProfile?.iconUrl) && (
                          <img src={activeTeamProfile.logoUrl || activeTeamProfile.iconUrl} alt="Logo" className="w-4.5 h-4.5 object-contain rounded" />
                        )}
                        <span className="text-[11px] font-black text-gray-300 tracking-wider uppercase">
                          {gameInfo.team || activeTeamProfile?.name || 'OUR TEAM'}
                        </span>
                        {activeTeamProfile?.jumperUrl && (
                          <img src={activeTeamProfile.jumperUrl} alt="Jumper" className="w-4.5 h-4.5 object-contain rounded border border-slate-700" title="Team Jumper" />
                        )}
                      </div>
                      <div className="flex items-baseline gap-2">
                        <span className="text-3xl font-black text-[var(--cyan)]">{totalPoints(score.home)}</span>
                        <span className="text-sm font-bold text-gray-300">({score.home.goals}.{score.home.behinds})</span>
                      </div>
                      <div className="flex gap-1.5 mt-2.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => handleScore('home', 'goal')}
                          className="px-3 py-2 bg-green-600 hover:bg-green-700 active:bg-green-800 text-white rounded-lg text-xs font-black cursor-pointer touch-manipulation active:scale-95 transition"
                        >
                          +G
                        </button>
                        <button
                          onClick={() => handleScore('home', 'behind')}
                          className="px-3 py-2 bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-white rounded-lg text-xs font-black cursor-pointer touch-manipulation active:scale-95 transition"
                        >
                          +B
                        </button>
                        <button
                          onClick={() => handleScore('home', 'undoGoal')}
                          className="px-2.5 py-2 bg-white/5 hover:bg-white/10 active:bg-white/20 text-gray-300 rounded-lg text-xs font-bold cursor-pointer touch-manipulation active:scale-95 transition"
                        >
                          -G
                        </button>
                        <button
                          onClick={() => handleScore('home', 'undoBehind')}
                          className="px-2.5 py-2 bg-white/5 hover:bg-white/10 active:bg-white/20 text-gray-300 rounded-lg text-xs font-bold cursor-pointer touch-manipulation active:scale-95 transition"
                        >
                          -B
                        </button>
                      </div>
                    </div>

                    {/* Away Side */}
                    <div className="flex flex-col items-center pl-2">
                      <div className="text-[11px] font-black text-gray-300 tracking-wider uppercase mb-1 text-center">
                        {gameInfo.opponent || 'OPPONENT'}
                      </div>
                      <div className="flex items-baseline gap-2">
                        <span className="text-3xl font-black text-red-400">{totalPoints(score.away)}</span>
                        <span className="text-sm font-bold text-gray-300">({score.away.goals}.{score.away.behinds})</span>
                      </div>
                      <div className="flex gap-1.5 mt-2.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => handleScore('away', 'goal')}
                          className="px-3 py-2 bg-green-600 hover:bg-green-700 active:bg-green-800 text-white rounded-lg text-xs font-black cursor-pointer touch-manipulation active:scale-95 transition"
                        >
                          +G
                        </button>
                        <button
                          onClick={() => handleScore('away', 'behind')}
                          className="px-3 py-2 bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-white rounded-lg text-xs font-black cursor-pointer touch-manipulation active:scale-95 transition"
                        >
                          +B
                        </button>
                        <button
                          onClick={() => handleScore('away', 'undoGoal')}
                          className="px-2.5 py-2 bg-white/5 hover:bg-white/10 active:bg-white/20 text-gray-300 rounded-lg text-xs font-bold cursor-pointer touch-manipulation active:scale-95 transition"
                        >
                          -G
                        </button>
                        <button
                          onClick={() => handleScore('away', 'undoBehind')}
                          className="px-2.5 py-2 bg-white/5 hover:bg-white/10 active:bg-white/20 text-gray-300 rounded-lg text-xs font-bold cursor-pointer touch-manipulation active:scale-95 transition"
                        >
                          -B
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="py-3 space-y-3" onClick={(e) => e.stopPropagation()}>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                      <div>
                        <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">
                          Our Team Name
                        </label>
                        <input
                          type="text"
                          value={editGameDraft.team}
                          onChange={(e) => setEditGameDraft({ ...editGameDraft, team: e.target.value })}
                          className="w-full bg-white/10 border border-white/20 rounded-lg px-2.5 py-1.5 text-xs text-white font-bold placeholder-gray-400 focus:outline-none focus:border-[var(--cyan)]"
                          placeholder="Our Team Name"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">
                          Opponent Team Name
                        </label>
                        <input
                          type="text"
                          value={editGameDraft.opponent}
                          onChange={(e) => setEditGameDraft({ ...editGameDraft, opponent: e.target.value })}
                          className="w-full bg-white/10 border border-white/20 rounded-lg px-2.5 py-1.5 text-xs text-white font-bold placeholder-gray-400 focus:outline-none focus:border-[var(--cyan)]"
                          placeholder="e.g. Lions, Magpies"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">
                          Round / Match Title
                        </label>
                        <input
                          type="text"
                          value={editGameDraft.round}
                          onChange={(e) => setEditGameDraft({ ...editGameDraft, round: e.target.value })}
                          className="w-full bg-white/10 border border-white/20 rounded-lg px-2.5 py-1.5 text-xs text-white font-bold placeholder-gray-400 focus:outline-none focus:border-[var(--cyan)]"
                          placeholder="e.g. Round 1"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">
                          Match Date & Time
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="date"
                            value={editGameDraft.date}
                            onChange={(e) => setEditGameDraft({ ...editGameDraft, date: e.target.value })}
                            className="flex-1 bg-white/10 border border-white/20 rounded-lg px-2 py-1.5 text-xs text-white font-bold focus:outline-none focus:border-[var(--cyan)]"
                          />
                          <input
                            type="time"
                            value={editGameDraft.time || ''}
                            onChange={(e) => setEditGameDraft({ ...editGameDraft, time: e.target.value })}
                            className="w-24 bg-white/10 border border-white/20 rounded-lg px-2 py-1.5 text-xs text-white font-bold focus:outline-none focus:border-[var(--cyan)]"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">
                          Age Group
                        </label>
                        <select
                          value={editGameDraft.ageGroup || 'Under 12'}
                          onChange={(e) => {
                            const newAg = e.target.value;
                            const newTpl = getDefaultTemplateForAgeGroup(newAg);
                            setEditGameDraft({ ...editGameDraft, ageGroup: newAg, playingTemplateId: newTpl });
                          }}
                          className="w-full bg-slate-800 border border-white/20 rounded-lg px-2.5 py-1.5 text-xs text-white font-bold focus:outline-none focus:border-[var(--cyan)] cursor-pointer"
                        >
                          {AGE_GROUPS.map((ag) => (
                            <option key={ag} value={ag}>
                              {ag}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">
                          Playing Field Template
                        </label>
                        <select
                          value={editGameDraft.playingTemplateId || '18-a-side'}
                          onChange={(e) => setEditGameDraft({ ...editGameDraft, playingTemplateId: e.target.value })}
                          className="w-full bg-slate-800 border border-white/20 rounded-lg px-2.5 py-1.5 text-xs text-white font-bold focus:outline-none focus:border-[var(--cyan)] cursor-pointer"
                        >
                          {Object.values(PLAYING_TEMPLATES).map((tpl) => (
                            <option key={tpl.id} value={tpl.id}>
                              {tpl.name} ({tpl.teamSize} on pitch)
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
                      <button
                        onClick={() => setIsEditingGameDetails(false)}
                        className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-gray-200 rounded-lg text-xs font-bold transition cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={async () => {
                          setIsSavingGameDetails(true);
                          await onUpdateGameInfo(editGameDraft);
                          setIsSavingGameDetails(false);
                          setIsGameDetailsSaved(true);
                          setTimeout(() => {
                            setIsEditingGameDetails(false);
                            setIsGameDetailsSaved(false);
                          }, 350);
                        }}
                        disabled={isSavingGameDetails}
                        className={`px-4 py-1.5 font-black rounded-lg text-xs flex items-center gap-1.5 shadow-sm transition cursor-pointer ${
                          isGameDetailsSaved
                            ? 'bg-emerald-500 text-white'
                            : 'bg-[var(--cyan)] hover:brightness-110 text-black'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                        <span>{isSavingGameDetails ? 'Saving...' : isGameDetailsSaved ? 'Saved! ✓' : 'Save Details'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
        )}
      </section>

      {/* Insights and alerts Section */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div
          onClick={() => setAlertCollapsed(!alertCollapsed)}
          className="px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50 transition select-none"
        >
          <div className="flex items-center gap-2.5 flex-wrap min-w-0">
            <RefreshCw className={`w-4 h-4 shrink-0 ${dueRotations.length > 0 ? 'text-rose-600' : 'text-blue-600'}`} />
            <h3 className="font-extrabold text-sm text-slate-900">
              Rotations &amp; Coach Queue · Q{score.quarter}
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {dueRotations.length > 0
                ? `${dueRotations.length} due`
                : `${untimedPlannedRotations.length} queued`}
              {insights.suggestionsList.length > 0
                ? ` · ${insights.suggestionsList.length} fresh-legs`
                : ''}
              {insights.gaps && insights.gaps.length > 0
                ? ` · ${insights.gaps.length} gap${insights.gaps.length === 1 ? '' : 's'}`
                : ''}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={(e) => {
                e.stopPropagation();
                onNavigate('rotations');
              }}
              className="px-2.5 py-1 text-[11px] font-extrabold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg transition flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span className="hidden sm:inline">Manage Rotations</span>
            </button>
            <span className="text-[11px] font-black text-slate-600 hover:text-slate-900 flex items-center gap-1">
              {alertCollapsed ? (
                <>
                  <span className="hidden md:inline">Show Panel</span>
                  <ChevronDown className="w-4 h-4 text-gray-400" />
                </>
              ) : (
                <>
                  <span className="hidden md:inline">Hide</span>
                  <ChevronUp className="w-4 h-4 text-gray-400" />
                </>
              )}
            </span>
          </div>
        </div>

        {!alertCollapsed && (
          <div className="p-4 space-y-4">
            {/* 5-Minute Mark AI Rotation Alert Card */}
            {insights.is5MinMarkReached && dismissed5MinAlertQuarter !== score.quarter && insights.suggestionsList.length > 0 && (
              <div className="bg-gradient-to-r from-purple-950 via-indigo-900 to-slate-900 border-2 border-purple-400 p-4 rounded-2xl text-white shadow-lg space-y-3 relative overflow-hidden animate-fade-in">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-purple-500/30 rounded-xl border border-purple-400/40 shrink-0">
                      <Sparkles className="w-5 h-5 text-amber-300 animate-pulse" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-black uppercase tracking-wider text-purple-300 bg-purple-900/80 px-2 py-0.5 rounded-md border border-purple-400/40">
                          ⏰ 5-MIN MARK REACHED
                        </span>
                        <span className="text-[10px] font-extrabold text-amber-300">
                          Quarter {score.quarter} • Elapsed: {fmt(insights.elapsedSeconds)}
                        </span>
                      </div>
                      <h4 className="text-sm font-black text-white mt-1">
                        AI Recommended Rotations ({insights.suggestionsList.length} Bench Changes Ready)
                      </h4>
                    </div>
                  </div>
                  <button
                    onClick={() => setDismissed5MinAlertQuarter(score.quarter)}
                    className="text-xs text-purple-300 hover:text-white font-extrabold px-2.5 py-1 bg-white/10 hover:bg-white/20 rounded-lg transition cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>

                {/* Multiple rotation suggestions list */}
                <div className="space-y-2">
                  {insights.suggestionsList.map((item, idx) => (
                    <div key={item.id} className="bg-white/10 backdrop-blur-md border border-white/15 p-3 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {/* Scheduled badge directly in front of the change */}
                          <span className={`text-[10px] font-black px-2 py-0.5 rounded flex items-center gap-1 ${
                            insights.is5MinMarkReached
                              ? 'bg-amber-400 text-slate-950 border border-amber-300'
                              : 'bg-purple-900/90 text-amber-200 border border-purple-400/50'
                          }`}>
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>
                              {insights.is5MinMarkReached
                                ? `Active @ Q${score.quarter} 05:00`
                                : `Scheduled @ Q${score.quarter} 05:00 (${fmt(insights.secondsUntil5Min)} remaining)`}
                            </span>
                          </span>

                          <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded bg-purple-500/40 text-amber-200 border border-purple-300/30">
                            Option #{idx + 1} • {item.priorityLabel}
                          </span>
                        </div>
                        <p className="text-xs font-extrabold text-white leading-snug pt-0.5">
                          {item.suggestionText}
                        </p>
                        <p className="text-[11px] text-purple-200 flex items-center gap-1 font-medium">
                          <Info className="w-3.5 h-3.5 text-purple-300 shrink-0" />
                          <span>{item.reason}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 self-start md:self-center">
                        <button
                          onClick={() => handleIgnoreSuggestionItem(item)}
                          className="px-2.5 py-1.5 bg-white/10 hover:bg-rose-500/30 text-rose-200 hover:text-white border border-rose-400/30 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                          title="Ignore this suggested combination and calculate another option"
                        >
                          <Ban className="w-3.5 h-3.5 text-rose-300" />
                          <span>Ignore</span>
                        </button>
                        <button
                          onClick={() => handleApplySuggestionItem(item)}
                          className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs rounded-lg transition shadow-sm flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Apply Swap</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    onClick={() => {
                      handleApplyAllSuggestions();
                      setDismissed5MinAlertQuarter(score.quarter);
                    }}
                    className="px-4 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs rounded-xl transition shadow-md flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>⚡ Execute All AI Rotations ({insights.suggestionsList.length} Changes) Now</span>
                  </button>
                </div>
              </div>
            )}

            {/* Planned Substitutions Queue (Ready on Coach's Call / Untimed) */}
            <div className="bg-indigo-50/80 border-2 border-indigo-200 p-3.5 sm:p-4 rounded-2xl space-y-3 shadow-2xs">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 bg-indigo-600 text-white rounded-lg shadow-xs">
                    <Hourglass className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <b className="text-xs font-black text-indigo-950 uppercase tracking-wide">
                        Planned Substitutions (No Set Time)
                      </b>
                      <span className="text-[10px] font-black bg-indigo-200/90 text-indigo-950 px-2 py-0.5 rounded-md">
                        {untimedFilterQuarter === 'all' ? allUntimedRotations.length : untimedPlannedRotations.length} Ready
                      </span>
                    </div>
                    <p className="text-[11px] text-indigo-800 font-medium">
                      Plan rotations at the start of the game or during quarters without setting clock minutes — execute on your call
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {/* Quarter filter switch */}
                  <div className="flex items-center bg-white border border-indigo-200 rounded-lg p-0.5 text-[10px] font-black">
                    <button
                      type="button"
                      onClick={() => setUntimedFilterQuarter('current')}
                      className={`px-2 py-1 rounded-md transition cursor-pointer ${
                        untimedFilterQuarter === 'current'
                          ? 'bg-indigo-600 text-white shadow-2xs'
                          : 'text-indigo-900 hover:bg-indigo-50'
                      }`}
                    >
                      Q{score.quarter} Current ({untimedPlannedRotations.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setUntimedFilterQuarter('all')}
                      className={`px-2 py-1 rounded-md transition cursor-pointer ${
                        untimedFilterQuarter === 'all'
                          ? 'bg-indigo-600 text-white shadow-2xs'
                          : 'text-indigo-900 hover:bg-indigo-50'
                      }`}
                    >
                      All Match ({allUntimedRotations.length})
                    </button>
                  </div>

                  {/* Add planned sub button */}
                  <button
                    type="button"
                    onClick={() => {
                      setQuickUntimedQuarter(score.quarter || 1);
                      setShowQuickUntimedModal(true);
                    }}
                    className="px-3 py-1.5 text-xs font-black bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl transition shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Plan Untimed Sub</span>
                  </button>
                </div>
              </div>

              {/* Display untimed planned substitutions list */}
              {((untimedFilterQuarter === 'all' ? allUntimedRotations : untimedPlannedRotations).length > 0) ? (
                <div className="space-y-2">
                  {(untimedFilterQuarter === 'all' ? allUntimedRotations : untimedPlannedRotations).map((r) => (
                    <div
                      key={r.id}
                      className="bg-white border border-indigo-200/90 rounded-xl p-3 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-2xs hover:border-indigo-400 transition"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[10px] font-black bg-indigo-100 text-indigo-950 px-2 py-0.5 rounded-md border border-indigo-200">
                            Q{r.quarter || score.quarter} • Ready on Call
                          </span>
                          <span className="text-[9px] font-black uppercase tracking-wider text-slate-500">
                            {r.type === 'onfield' ? 'Field Position Swap' : 'Bench Interchange'}
                          </span>
                        </div>
                        <b className="text-sm font-extrabold text-slate-900 block truncate">
                          {r.out} ➔ {r.inn}
                        </b>
                        {r.note && (
                          <p className="text-[11px] text-slate-500 font-medium italic">
                            💬 "{r.note}"
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0 self-start md:self-center">
                        <button
                          type="button"
                          onClick={() => setGuidedRotationId(r.id)}
                          className="px-2.5 py-1.5 text-xs font-bold bg-amber-100 hover:bg-amber-200 text-amber-950 rounded-lg transition cursor-pointer"
                        >
                          Guide Swap
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApplyRotation(r.id)}
                          className="px-3.5 py-1.5 text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl transition shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95"
                        >
                          <Zap className="w-3.5 h-3.5 fill-current text-amber-300" />
                          <span>⚡ Apply Now</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePlannedRotation(r.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                          title="Remove planned rotation"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bg-white/90 border border-dashed border-indigo-200 rounded-xl p-3.5 text-center space-y-1.5">
                  <p className="text-xs font-bold text-indigo-950">
                    No untimed planned substitutions queued for {untimedFilterQuarter === 'all' ? 'the match' : `Q${score.quarter}`}.
                  </p>
                  <p className="text-[11px] text-slate-500 font-medium max-w-lg mx-auto">
                    Before the game or between quarters, you can drag players onto the field or click <b>Plan Untimed Sub</b> to prepare planned substitutions without committing to clock minutes.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickUntimedQuarter(score.quarter || 1);
                      setShowQuickUntimedModal(true);
                    }}
                    className="mt-1 inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black rounded-xl transition shadow-2xs cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+ Add Planned Substitute</span>
                  </button>
                </div>
              )}
            </div>

            {/* Due Rotations (Timed) */}
            {dueRotations.length > 0 ? (
              <div className="bg-rose-50 border border-rose-200 p-3.5 rounded-2xl space-y-3">
                <b className="text-xs font-black text-rose-900 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                  <span>Rotation Due Now — Apply Changes</span>
                </b>
                <div className="space-y-2">
                  {dueRotations.map((r) => (
                    <div
                      key={r.id}
                      className="bg-white border border-rose-200 rounded-xl p-3 flex flex-col md:flex-row items-center justify-between gap-3"
                    >
                      <div>
                        <span className="text-[10px] font-extrabold text-rose-600 uppercase tracking-wider block mb-0.5">
                          {r.type === 'onfield' ? 'On-Field Position Swap' : 'Bench Interchange'}
                        </span>
                        <b className="text-sm font-extrabold text-slate-900">
                          {r.out} ➔ {r.inn}
                        </b>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => setGuidedRotationId(r.id)}
                          className="px-3 py-1.5 text-xs font-bold bg-amber-100 text-amber-950 rounded-lg hover:bg-amber-200 cursor-pointer"
                        >
                          Guide Swap
                        </button>
                        <button
                          onClick={() => handleApplyRotation(r.id)}
                          className="px-3 py-1.5 text-xs font-bold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 cursor-pointer"
                        >
                          Apply Now
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-xl">
                <p className="text-xs font-bold text-emerald-900">All scheduled Q{score.quarter} rotations have been applied.</p>
              </div>
            )}

            {/* Rotation Gap Flag & Jarvis Assistance Card */}
            {insights.gaps && insights.gaps.length > 0 && (
              <div className="p-3 bg-amber-50/90 border border-amber-200 rounded-2xl mb-3 transition">
                <div
                  onClick={() => setRotationGapMinimized(!rotationGapMinimized)}
                  className="flex items-center justify-between flex-wrap gap-2 cursor-pointer select-none"
                >
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="font-black text-xs text-amber-950 uppercase tracking-wide">
                      Rotation Gaps Flagged · {insights.gaps.length} Issue{insights.gaps.length > 1 ? 's' : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={handleAutoFillGaps}
                      className="px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-[11px] rounded-lg transition flex items-center gap-1 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3 text-slate-950 shrink-0" />
                      <span>Auto-Fill Gaps</span>
                    </button>
                    <button
                      onClick={handleAskJarvisFixGaps}
                      className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white font-black text-[11px] rounded-lg transition flex items-center gap-1 cursor-pointer"
                    >
                      <Bot className="w-3 h-3 text-sky-300 shrink-0" />
                      <span>Ask Jarvis AI</span>
                    </button>
                    <button
                      onClick={() => setRotationGapMinimized(!rotationGapMinimized)}
                      className="p-1 text-amber-950 hover:bg-amber-200/60 rounded-md transition cursor-pointer flex items-center gap-1 text-xs font-black"
                    >
                      {rotationGapMinimized ? (
                        <>
                          <span className="text-[11px]">Show</span>
                          <ChevronDown className="w-4 h-4" />
                        </>
                      ) : (
                        <>
                          <span className="text-[11px]">Hide</span>
                          <ChevronUp className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {!rotationGapMinimized && (
                  <div className="space-y-1.5 pt-2.5 mt-2 border-t border-amber-200">
                    {insights.gaps.map((gap) => (
                      <div key={gap.id} className="p-2 bg-white/90 border border-amber-200 rounded-xl text-xs flex items-start gap-2">
                        <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                          <b className="text-amber-950 font-extrabold block">{gap.title}</b>
                          <p className="text-amber-900 text-[11px] font-medium leading-tight">{gap.description}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Smart Suggestion Card with 5-Minute Rule Callouts */}
            <div className="border-t border-slate-100 pt-3 space-y-2">
              <div
                onClick={() => setAiSuggestionsMinimized(!aiSuggestionsMinimized)}
                className="flex items-center justify-between mb-1 flex-wrap gap-2 cursor-pointer p-1.5 hover:bg-slate-50 rounded-xl transition select-none"
              >
                <div className="flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span className="text-[11px] font-black text-slate-800 uppercase tracking-wider">
                    Fresh-Legs Suggestions · {insights.suggestionsList.length} Change{insights.suggestionsList.length === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap" onClick={(e) => e.stopPropagation()}>
                  {ignoredCombinationKeys.length > 0 && (
                    <button
                      onClick={handleClearIgnoredSuggestions}
                      className="px-2 py-0.5 text-[10px] font-black bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-md transition flex items-center gap-1 cursor-pointer"
                      title="Reset ignored combinations and recalculate AI options"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset Ignored ({ignoredCombinationKeys.length})</span>
                    </button>
                  )}
                  <button
                    onClick={() => setAiSuggestionsMinimized(!aiSuggestionsMinimized)}
                    className="p-1 text-slate-700 hover:bg-purple-100 rounded-md transition cursor-pointer flex items-center gap-1 text-xs font-black"
                  >
                    {aiSuggestionsMinimized ? (
                      <>
                        <span className="text-[11px]">Show Suggestions</span>
                        <ChevronDown className="w-4 h-4" />
                      </>
                    ) : (
                      <>
                        <span className="text-[11px]">Hide</span>
                        <ChevronUp className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              </div>

              {!aiSuggestionsMinimized && (
                <>
                  {/* Rule explanation bar */}
                  <div className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 flex-wrap ${
                    insights.is5MinMarkReached
                      ? 'bg-purple-50/90 border-purple-200 text-purple-950 font-bold'
                      : 'bg-blue-50/80 border-blue-200 text-blue-900 font-semibold'
                  }`}>
                    <div className="flex items-center gap-1.5">
                      <Info className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                      <span>
                        <b>AI Rule:</b> Rotation changes start at the <b>5-minute mark (05:00)</b> of the quarter, evaluated from bench availability.
                      </span>
                    </div>
                    <span className="font-mono text-[11px] font-black text-gray-800 bg-white/90 px-2 py-0.5 rounded border border-gray-200 shrink-0">
                      Elapsed: {fmt(insights.elapsedSeconds)} / 15:00
                    </span>
                  </div>

                  {/* List of Multiple Suggested Changes */}
                  <div className="space-y-2 pt-1">
                    {insights.suggestionsList.map((item, idx) => (
                      <div key={item.id} className="p-3 rounded-xl border border-gray-200 bg-gray-50/70 hover:bg-white transition space-y-1.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2 flex-wrap">
                            {/* Scheduled alert badge directly in front of actual change */}
                            <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-lg border flex items-center gap-1 ${
                              insights.is5MinMarkReached
                                ? 'bg-purple-100 text-purple-900 border-purple-300 font-black'
                                : 'bg-amber-100 text-amber-950 border-amber-300 font-extrabold'
                            }`}>
                              <Clock className="w-3 h-3 text-current shrink-0" />
                              <span>
                                {insights.is5MinMarkReached
                                  ? `Active @ Q${score.quarter} 05:00`
                                  : `Scheduled @ Q${score.quarter} 05:00 (${fmt(insights.secondsUntil5Min)} left)`}
                              </span>
                            </span>

                            <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 border border-indigo-200">
                              Rotation #{idx + 1} • {item.priorityLabel}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => handleIgnoreSuggestionItem(item)}
                              className="px-2.5 py-1 bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-300 hover:border-rose-300 font-extrabold text-[11px] rounded-lg transition flex items-center gap-1 cursor-pointer"
                              title="Ignore this suggested combination and calculate another option"
                            >
                              <Ban className="w-3 h-3 text-rose-500" />
                              <span>Ignore</span>
                            </button>
                            <button
                              onClick={() => handleApplySuggestionItem(item)}
                              className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-[11px] rounded-lg transition flex items-center gap-1 cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Apply This Swap</span>
                            </button>
                          </div>
                        </div>

                        <p className="text-xs font-black text-gray-900 leading-snug">
                          {item.suggestionText}
                        </p>
                        <p className="text-[11px] text-gray-600 font-medium flex items-center gap-1">
                          <Info className="w-3 h-3 text-purple-500 shrink-0" />
                          <span>{item.reason}</span>
                        </p>
                      </div>
                    ))}
                  </div>

                  {insights.suggestionsList.length > 0 && (
                    <div className="pt-2">
                      <button
                        onClick={handleApplyAllSuggestions}
                        className={`w-full py-2.5 px-4 font-black text-xs rounded-xl transition shadow-sm flex items-center justify-center gap-2 cursor-pointer ${
                          insights.is5MinMarkReached
                            ? 'bg-purple-700 hover:bg-purple-800 text-white ring-2 ring-purple-300'
                            : 'bg-blue-600 hover:bg-blue-700 text-white'
                        }`}
                      >
                        <RefreshCw className="w-4 h-4" />
                        <span>
                          {insights.is5MinMarkReached
                            ? `Execute All ${insights.suggestionsList.length} Rotations Now`
                            : `Execute All ${insights.suggestionsList.length} Rotations Early (Scheduled @ 05:00)`}
                        </span>
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Next Scheduled & Planned Substitutions Summary */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-gray-100 pt-3">
              <div>
                <span className="text-[10px] font-black text-[var(--muted)] uppercase tracking-wider block mb-1 flex items-center gap-1.5">
                  <Clock className="w-3 h-3 text-indigo-600" />
                  <span>Scheduled &amp; Planned Rotations Q{score.quarter}</span>
                </span>
                <div className="space-y-1.5">
                  {untimedPlannedRotations.length > 0 && (
                    <div className="text-xs font-bold text-indigo-900 bg-indigo-50/80 border border-indigo-200 p-2 rounded-lg flex items-center justify-between gap-2">
                      <div className="truncate">
                        <span className="text-[10px] font-black uppercase text-indigo-600 mr-1.5">Untimed:</span>
                        <span>{untimedPlannedRotations[0].out} ➔ {untimedPlannedRotations[0].inn}</span>
                        {untimedPlannedRotations.length > 1 && (
                          <span className="text-[10px] text-indigo-500 font-semibold ml-1">
                            (+{untimedPlannedRotations.length - 1} more)
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleApplyRotation(untimedPlannedRotations[0].id)}
                        className="px-2 py-0.5 bg-emerald-600 text-white font-black text-[10px] rounded shadow-2xs hover:bg-emerald-700 shrink-0 cursor-pointer"
                      >
                        Apply
                      </button>
                    </div>
                  )}

                  {nextRotation ? (
                    <div className="text-xs font-bold text-slate-700 bg-slate-50 border border-slate-200 p-2 rounded-lg">
                      <span className="text-[10px] font-black uppercase text-slate-500 mr-1.5">@ {nextRotation.minute}:00m:</span>
                      <span>{nextRotation.out} ➔ {nextRotation.inn}</span>
                    </div>
                  ) : untimedPlannedRotations.length === 0 ? (
                    <div className="text-xs text-gray-400 font-semibold">No pending timed or untimed rotations in Q{score.quarter}.</div>
                  ) : null}
                </div>
              </div>
              <div>
                <span className="text-[10px] font-black text-[var(--muted)] uppercase tracking-wider block mb-1">
                  Plans Running
                </span>
                <div className="flex flex-wrap gap-1">
                  {plans.map((p) => {
                    const isRunning = activePlanIds.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        onClick={() => onTogglePlanRunning(p.id)}
                        className={`px-2 py-1 text-[10px] font-extrabold rounded-lg border transition ${
                          isRunning
                            ? 'bg-green-50 text-green-700 border-green-200'
                            : 'bg-gray-50 text-slate-600 border-gray-200 hover:text-slate-900'
                        }`}
                      >
                        {isRunning ? 'Run: ' : 'Pause: '}{p.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Position Layout Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white px-4 py-2.5 rounded-2xl border border-slate-200">
        <div className="min-w-0">
          <span className="text-sm font-black text-slate-900 block leading-tight">Field &amp; Interchange Bench</span>
          <span className="text-xs text-slate-500 font-medium block mt-0.5">
            Drag players or tap any position to swap
          </span>
        </div>

        <div className="flex items-center gap-2 ml-auto flex-wrap">
          {/* View switch */}
          <div className="flex bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setFieldViewMode('field')}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                fieldViewMode === 'field'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Visual Oval
            </button>
            <button
              type="button"
              onClick={() => setFieldViewMode('list')}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                fieldViewMode === 'list'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tactical List
            </button>
          </div>

          {/* Bench toggle button */}
          <button
            type="button"
            onClick={() => setBenchCollapsed(!benchCollapsed)}
            className={`px-3 py-1.5 rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer shadow-xs border ${
              benchCollapsed
                ? 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
            }`}
            title={benchCollapsed ? 'Open Bench sidebar' : 'Minimize Bench sidebar'}
          >
            <Users className="w-3.5 h-3.5 text-current shrink-0" />
            <span>Bench ({benchPlayers.length})</span>
            {benchCollapsed ? (
              <ChevronLeft className="w-3.5 h-3.5 shrink-0 hidden lg:inline" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 shrink-0 hidden lg:inline" />
            )}
          </button>
        </div>
      </div>

      {/* Oval Field and Bench Side-by-Side Section */}
      <div className="flex flex-col lg:flex-row items-stretch gap-4 lg:gap-6 relative">
        {/* Oval Field / Tactical List Container - Inline with Bench */}
        <div className={`transition-all duration-300 w-full min-w-0 ${
          benchCollapsed ? 'lg:flex-1' : 'lg:flex-1'
        }`}>
          {fieldViewMode === 'list' ? (
            <div className="space-y-3">
              {Object.entries(POSITION_GROUPS).map(([groupName, slots]) => {
                const groupLabel =
                  groupName === 'FWD' ? 'Forwards' :
                  groupName === 'MID' ? 'Midfielders' :
                  groupName === 'DEF' ? 'Defenders' :
                  'Followers / Ruck';
                
                const groupBg =
                  groupName === 'FWD' ? 'bg-red-50 text-red-800 border-red-100' :
                  groupName === 'MID' ? 'bg-blue-50 text-blue-800 border-blue-100' :
                  groupName === 'DEF' ? 'bg-emerald-50 text-emerald-800 border-emerald-100' :
                  'bg-purple-50 text-purple-800 border-purple-100';

                return (
                  <div key={groupName} className="bg-white rounded-2xl border border-gray-200 p-4 space-y-3 shadow-sm">
                    <div className={`flex items-center justify-between px-3 py-2 rounded-xl border font-black text-xs uppercase tracking-wider ${groupBg}`}>
                      <span>{groupLabel}</span>
                      <span className="text-[11px] opacity-85">{slots.length} Slots</span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {slots.map((slotName) => {
                        const posConfig = POSITIONS.find(([sn]) => sn === slotName);
                        if (!posConfig) return null;
                        const [, label] = posConfig;
                        const pid = lineup[slotName];
                        const p = pid ? players.find((x) => x.id === pid) : null;
                        const isSelected = pendingActionPlayerId === pid || pendingActionPlayerId === slotName;
                        
                        const isPendingAssign = pendingActionMode === 'move' && pendingActionPlayerId;
                        const pendingPlayer = isPendingAssign ? players.find(x => x.id === pendingActionPlayerId) : null;

                        return (
                          <div
                            key={slotName}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => handleDropOnSlot(e, slotName)}
                            className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition-all ${
                              isSelected 
                                ? 'border-amber-400 bg-amber-50/40 ring-2 ring-amber-300' 
                                : p 
                                  ? 'border-gray-200 bg-gray-50/70 hover:bg-gray-50' 
                                  : 'border-dashed border-gray-200 bg-white hover:bg-gray-50/40'
                            }`}
                          >
                            <div className="flex items-center gap-3 truncate">
                              <div className={`w-11 h-9 rounded-lg flex flex-col items-center justify-center font-black border text-xs shrink-0 ${
                                groupName === 'FWD' ? 'bg-red-50 text-red-600 border-red-100' :
                                groupName === 'MID' ? 'bg-blue-50 text-blue-600 border-blue-100' :
                                groupName === 'DEF' ? 'bg-emerald-50 text-emerald-600 border-emerald-100' :
                                'bg-purple-50 text-purple-600 border-purple-100'
                              }`}>
                                <span className="text-xs tracking-tighter leading-none">{label}</span>
                              </div>
                              <div className="text-left truncate">
                                <h4 className="font-extrabold text-xs text-[var(--navy)] leading-tight truncate">
                                  {POSITION_DESCRIPTIONS[slotName] || label}
                                </h4>
                                <span className="text-[11px] text-slate-600 font-semibold block mt-0.5">
                                  {p ? `Occupied: #${p.number}` : 'Vacant'}
                                </span>
                              </div>
                            </div>

                            <div className="shrink-0">
                              {p ? (
                                <div className="flex items-center gap-1.5">
                                  <div 
                                    onClick={() => handleTapEntity(p.id)}
                                    className="flex items-center gap-2 bg-white px-2.5 py-1 rounded-lg border border-gray-200 cursor-pointer shadow-xs active:scale-95 transition-all"
                                  >
                                    <div className="text-left shrink-0">
                                      <div className="font-black text-xs text-slate-900">
                                        {p.nick || p.name}
                                      </div>
                                      <div className="text-[11px] text-slate-600 font-mono tabular-nums font-bold">
                                        {fmt(p.active)}
                                      </div>
                                    </div>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      onUpdatePlayers(
                                        players.map((x) => (x.id === p.id ? { ...x, status: 'available' } : x))
                                      );
                                      const nextLineup = { ...lineup };
                                      delete nextLineup[slotName];
                                      onUpdateLineup(nextLineup);
                                      playSatisfactionChime('rotation-due');
                                      playSatisfactionVibration('test');
                                    }}
                                    className="p-1.5 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg border border-red-100 transition active:scale-95 cursor-pointer flex items-center justify-center"
                                    title="Bench Player"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPendingActionPlayerId(p.id);
                                      setPendingActionMode('swap');
                                      playSatisfactionChime('test');
                                    }}
                                    className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-600 rounded-lg text-[9px] font-black border border-blue-100 transition active:scale-95 cursor-pointer"
                                  >
                                    Swap
                                  </button>
                                </div>
                              ) : (
                                <div>
                                  {pendingPlayer ? (
                                    <button
                                      type="button"
                                      onClick={() => handleTapSlot(slotName)}
                                      className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-black transition active:scale-95 cursor-pointer"
                                    >
                                      Assign #{pendingPlayer.number}
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setAssigningSlot(slotName)}
                                      className="px-2.5 py-1 border border-dashed border-gray-300 hover:border-blue-400 hover:bg-blue-50/50 text-gray-500 hover:text-blue-600 rounded-lg text-[10px] font-bold transition cursor-pointer"
                                    >
                                      + Place
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Oval Field */
            <div className="overflow-x-auto pb-4 flex justify-center">
              <div className="field relative select-none w-full max-w-[600px]">
                <div className="centre-square"></div>
                <div className="centre-circle-inner"></div>
                <div className="fifty-arc-top"></div>
                <div className="fifty-arc-bottom"></div>

                {/* AFL Goal Posts & Markings - Top End (Forwards) */}
                <div className="goal-line-top" id="afl-goal-line-top"></div>
                <div className="goal-square-top" id="afl-goal-square-top"></div>
                <div className="goal-post behind top-left-behind" id="afl-goal-post-top-1"></div>
                <div className="goal-post main top-left-main" id="afl-goal-post-top-2"></div>
                <div className="goal-post main top-right-main" id="afl-goal-post-top-3"></div>
                <div className="goal-post behind top-right-behind" id="afl-goal-post-top-4"></div>

                {/* AFL Goal Posts & Markings - Bottom End (Defenders) */}
                <div className="goal-line-bottom" id="afl-goal-line-bottom"></div>
                <div className="goal-square-bottom" id="afl-goal-square-bottom"></div>
                <div className="goal-post behind bottom-left-behind" id="afl-goal-post-bottom-1"></div>
                <div className="goal-post main bottom-left-main" id="afl-goal-post-bottom-2"></div>
                <div className="goal-post main bottom-right-main" id="afl-goal-post-bottom-3"></div>
                <div className="goal-post behind bottom-right-behind" id="afl-goal-post-bottom-4"></div>

                {/* Left Direction of Play / Attacking Arrow Indicator */}
                <div className="absolute left-2.5 top-6 bottom-6 z-20 pointer-events-none flex flex-col items-center justify-center gap-1 select-none">
                  <div className="flex flex-col items-center bg-black/65 backdrop-blur-xs border border-emerald-400/40 rounded-full px-1.5 py-2.5 text-emerald-300 shadow-lg">
                    <ArrowUp className="w-4 h-4 stroke-[3] text-emerald-400" />
                    <div className="w-0.5 h-10 bg-gradient-to-t from-emerald-500/20 via-emerald-400/80 to-emerald-300 rounded-full my-1"></div>
                    <span className="text-[7px] font-black uppercase tracking-widest text-emerald-300 [writing-mode:vertical-lr] rotate-180">
                      ATTACK
                    </span>
                  </div>
                </div>

                {/* Dynamic SVG Connecting Lines & Arrowhead Markers for Interchange / Swaps */}
                <svg className="absolute inset-0 w-full h-full pointer-events-none z-15" viewBox="0 0 100 100" preserveAspectRatio="none">
                  <defs>
                    <marker id="afl-arrow-dark" viewBox="0 0 10 10" refX="7.5" refY="5" markerWidth="4.5" markerHeight="4.5" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
                      <path d="M 1.5 1.5 L 8 5 L 1.5 8.5" fill="none" stroke="#0f172a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                    </marker>
                    <marker id="afl-arrow-red" viewBox="0 0 10 10" refX="7.5" refY="5" markerWidth="4.5" markerHeight="4.5" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
                      <path d="M 1.5 1.5 L 8 5 L 1.5 8.5" fill="none" stroke="#dc2626" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                    </marker>
                    <marker id="afl-arrow-amber" viewBox="0 0 10 10" refX="7.5" refY="5" markerWidth="4.5" markerHeight="4.5" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
                      <path d="M 1.5 1.5 L 8 5 L 1.5 8.5" fill="none" stroke="#d97706" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                    </marker>
                  </defs>

                  {/* Draw dashed lines connecting pending selected player to target swap positions */}
                  {pendingActionPlayerId && (() => {
                    const activeFieldPositions = getPositionsForTemplate(gameInfo.playingTemplateId || activeTeamProfile?.defaultPlayingTemplateId);
                    const srcSlot = Object.keys(lineup).find((k) => lineup[k] === pendingActionPlayerId);
                    const srcPosConfig = srcSlot ? activeFieldPositions.find(([sn]) => sn === srcSlot) : null;
                    const x1 = srcPosConfig ? srcPosConfig[2] : 5;
                    const y1 = srcPosConfig ? srcPosConfig[3] : 50;

                    return activeFieldPositions.map(([slotName, label, x2, y2]) => {
                      const targetPid = lineup[slotName];
                      if (targetPid === pendingActionPlayerId) return null;

                      return (
                        <g key={`pending-line-${slotName}`}>
                          <line
                            x1={`${x1}%`}
                            y1={`${y1}%`}
                            x2={`${x2}%`}
                            y2={`${y2}%`}
                            stroke="#0f172a"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeDasharray="5,4"
                            vectorEffect="non-scaling-stroke"
                            markerEnd="url(#afl-arrow-dark)"
                            opacity="0.6"
                          />
                        </g>
                      );
                    });
                  })()}
                </svg>

                {(() => {
                  const activeFieldPositions = getPositionsForTemplate(gameInfo.playingTemplateId || activeTeamProfile?.defaultPlayingTemplateId);
                  return activeFieldPositions.map(([slotName, label, x, y]) => {
                  const pid = lineup[slotName];
                  const p = pid ? players.find((x) => x.id === pid) : null;
                  const isSelected = pendingActionPlayerId === pid || pendingActionPlayerId === slotName;

                  return (
                    <div
                      key={slotName}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => handleDropOnSlot(e, slotName)}
                      onClick={() => {
                        if (p) handleTapEntity(p.id);
                        else handleTapSlot(slotName);
                      }}
                      className={`slot flex items-center justify-center transition-all ${
                        ['R', 'ROV', 'RR', 'C', 'CHF', 'CHB', 'FF', 'FB'].includes(slotName) ? 'key' : ''
                      } ${
                        isSelected
                          ? 'ring-4 ring-red-500 shadow-[0_0_24px_rgba(239,68,68,0.9)] rounded-xl scale-105 z-30'
                          : pendingActionPlayerId
                            ? 'hover:ring-4 hover:ring-emerald-400 hover:shadow-[0_0_20px_rgba(52,211,153,0.8)] cursor-pointer'
                            : ''
                      }`}
                      style={{ left: `${x}%`, top: `${y}%` }}
                    >
                      {p ? (
                        <div className={`relative overflow-hidden w-full h-full rounded-xl bg-white p-1 shadow-md border flex items-center gap-1.5 transition-all select-none ${
                          isSelected
                            ? 'border-2 border-slate-900 ring-2 ring-red-500'
                            : 'border-slate-300 hover:border-slate-400'
                        }`}>
                          {/* RookieMe Interchange Active Badges */}
                          {isSelected && (
                            <div className="absolute top-0.5 right-0.5 z-20 bg-blue-600 text-white font-black text-[7px] px-1 py-0.5 rounded shadow-sm flex items-center gap-0.5 animate-pulse">
                              <span>SWAP</span>
                              <span>⇄</span>
                            </div>
                          )}

                          {/* Swipe-to-bench background indicator */}
                          {swipingPlayerId === p.id && Math.abs(swipeOffset) > 10 && (
                            <div className="absolute inset-0 bg-red-600 text-white flex items-center justify-center gap-1 animate-pulse z-10 rounded-xl">
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span className="text-[8px] font-black uppercase tracking-wider">Bench Player</span>
                            </div>
                          )}

                          <div
                            draggable
                            onDragStart={(e) => handleDragStart(e, p.id)}
                            onTouchStart={(e) => handleTouchStart(e, p.id)}
                            onTouchMove={handleTouchMove}
                            onTouchEnd={handleTouchEnd}
                            style={{
                              transform: swipingPlayerId === p.id ? `translateX(${swipeOffset}px)` : 'none',
                              transition: swipingPlayerId === p.id ? 'none' : 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
                            }}
                            className="w-full h-full flex items-center gap-1.5 bg-white rounded-lg text-black select-none"
                          >
                            {/* Square Jumper Number Badge */}
                            <div className={`w-6.5 h-6.5 sm:w-8 sm:h-8 rounded-md font-black text-white text-[10px] sm:text-[12px] flex items-center justify-center shrink-0 shadow-xs ${
                              POSITION_GROUPS.FWD.includes(slotName) ? 'bg-[#ea580c]' :
                              POSITION_GROUPS.MID.includes(slotName) ? 'bg-[#1d4ed8]' :
                              POSITION_GROUPS.DEF.includes(slotName) ? 'bg-[#15803d]' : 'bg-[#7e22ce]'
                            }`}>
                              {p.number}
                            </div>

                            {/* Player Name & Bottom Stats Row */}
                            <div className="flex-1 min-w-0 flex flex-col justify-between h-full py-0.5 text-left">
                              <div className="font-extrabold text-[9px] sm:text-[11px] text-slate-900 truncate leading-none" title={p.name}>
                                {p.nick || (p.name.split(' ').length > 1 ? `${p.name.split(' ')[0][0]}. ${p.name.split(' ').slice(1).join(' ')}` : p.name)}
                              </div>

                              <div className="flex items-center justify-between gap-0.5 leading-none text-[7px] sm:text-[8.5px] font-black text-slate-600">
                                <span className="px-1 py-0.5 rounded bg-slate-100 text-slate-700 uppercase font-black tracking-tighter">
                                  {label}
                                </span>
                                <span>{fmt(p.active)}</span>
                                <span className="text-slate-800">{Math.min(100, Math.round((p.active / 1800) * 100))}%</span>
                                <span className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full shrink-0 ${
                                  (p.active / 1800) > 0.85 ? 'bg-red-500 animate-pulse' :
                                  (p.active / 1800) > 0.5 ? 'bg-amber-400' : 'bg-emerald-500'
                                }`} />
                              </div>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center justify-center w-full h-full text-center p-0.5 sm:p-1">
                          <span className="text-amber-300 font-black text-[10px] sm:text-[12px] leading-none mb-0.5 tracking-wider uppercase">{label}</span>
                          <span className="hidden sm:block text-[8px] text-white/70 font-extrabold truncate max-w-full leading-tight mb-1" title={POSITION_DESCRIPTIONS[slotName] || slotName}>
                            {POSITION_DESCRIPTIONS[slotName] || slotName}
                          </span>
                          <span className="text-[7px] sm:text-[8px] font-black uppercase text-white/50 border border-dashed border-white/20 bg-white/5 px-1 py-0.5 rounded-sm sm:rounded-md hover:bg-white/15 transition-all">
                            + Assign
                          </span>
                        </div>
                      )}
                    </div>
                  );
                });
              })()}
              </div>
            </div>
          )}
        </div>

        {/* Right-Hand Side Bench Sidebar / Collapsed Dock */}
        {benchCollapsed ? (
          <>
            {/* Desktop / Tablet: Slim Collapsed Vertical Dock */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDropOnBench}
              onClick={() => setBenchCollapsed(false)}
              className="hidden lg:flex flex-col items-center gap-3 py-4 px-2 bg-white border-2 border-dashed border-gray-200 hover:border-indigo-400 bg-white hover:bg-indigo-50/30 rounded-2xl shadow-xs hover:shadow-md transition-all cursor-pointer select-none w-16 shrink-0 group sticky top-4"
              title="Click to open Bench, or drag a player here to bench them"
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setBenchCollapsed(false);
                }}
                className="w-9 h-9 rounded-xl bg-indigo-50 group-hover:bg-indigo-600 text-indigo-600 group-hover:text-white flex items-center justify-center transition shadow-2xs cursor-pointer"
                title="Expand Bench Roster"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>

              <div className="flex flex-col items-center text-center my-1">
                <span className="text-[9px] font-black uppercase text-slate-700 [writing-mode:vertical-lr] rotate-180 tracking-widest">
                  BENCH
                </span>
                <span className="mt-2 px-2 py-0.5 rounded-full bg-indigo-600 text-white font-black text-xs shadow-xs">
                  {benchPlayers.length}
                </span>
              </div>

              {/* Stack of mini player jumper chips */}
              <div className="flex flex-col gap-1 my-1 overflow-hidden max-h-64">
                {benchPlayers.slice(0, 6).map((p) => {
                  const zone = p.primaryZone || p.positions?.[0] || 'MID';
                  const zoneColor =
                    zone === 'FWD' ? 'bg-[#ea580c]' :
                    zone === 'MID' ? 'bg-[#1d4ed8]' :
                    zone === 'DEF' ? 'bg-[#15803d]' : 'bg-[#7e22ce]';
                  return (
                    <div
                      key={p.id}
                      className={`w-7 h-7 rounded-lg ${zoneColor} text-white font-black text-[10px] flex items-center justify-center shadow-2xs transition-transform group-hover:scale-105`}
                      title={`${p.nick || p.name} (#${p.number})`}
                    >
                      {p.number}
                    </div>
                  );
                })}
                {benchPlayers.length > 6 && (
                  <span className="text-[9px] font-black text-slate-400 text-center">
                    +{benchPlayers.length - 6}
                  </span>
                )}
              </div>

              <div className="mt-auto pt-2 border-t border-gray-100 flex flex-col items-center">
                <span className="text-[8px] font-black text-indigo-500 uppercase text-center group-hover:underline leading-tight">
                  Open ➔
                </span>
              </div>
            </div>

            {/* Mobile: Floating / Inline Expand Banner */}
            <div className="flex lg:hidden w-full">
              <button
                type="button"
                onClick={() => setBenchCollapsed(false)}
                className="w-full py-3 px-4 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 rounded-2xl font-black text-xs flex items-center justify-between shadow-xs transition active:scale-98 cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-indigo-600" />
                  <span>Available Bench & Reserves ({benchPlayers.length})</span>
                </div>
                <div className="flex items-center gap-1 text-[11px] font-extrabold text-indigo-600">
                  <span>Show Roster</span>
                  <ChevronDown className="w-4 h-4" />
                </div>
              </button>
            </div>
          </>
        ) : (
          /* Full Expanded Bench Sidebar on the Right - Aligned Inline with Field */
          <div className="w-full lg:w-80 xl:w-96 shrink-0 flex flex-col gap-4 animate-in fade-in slide-in-from-right-3 duration-200">
            {/* Bench Roster Card */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDropOnBench}
              className="bg-white rounded-3xl border border-gray-200 shadow-sm p-4 flex flex-col flex-1"
            >
              <div className="border-b border-gray-100 pb-3 mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center">
                    <Users className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <h3 className="font-black text-sm text-[var(--navy)] leading-tight">Available Bench ({benchPlayers.length})</h3>
                    <span className="text-[11px] text-slate-600 font-semibold">Drag onto field or tap to position</span>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setBenchCollapsed(true)}
                    className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-black transition flex items-center gap-1 cursor-pointer"
                    title="Minimize Bench Roster"
                  >
                    <PanelRightClose className="w-3.5 h-3.5" />
                    <span>Minimize</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 max-h-80 overflow-y-auto pr-1">
                {benchPlayers.map((p) => {
                  const isSelected = pendingActionPlayerId === p.id;
                  const isSwiping = swipingPlayerId === p.id;
                  const currentOffset = isSwiping ? swipeOffset : 0;
                  const zone = p.primaryZone || p.positions?.[0] || 'MID';
                  const zoneBg =
                    zone === 'FWD' ? 'bg-[#ea580c]' :
                    zone === 'MID' ? 'bg-[#1d4ed8]' :
                    zone === 'DEF' ? 'bg-[#15803d]' : 'bg-[#7e22ce]';

                  return (
                    <div key={p.id} className="relative overflow-hidden rounded-2xl border border-gray-200 bg-gray-50 h-[56px] select-none shadow-2xs">
                      {/* Background swipe tracks */}
                      {isSwiping && currentOffset > 10 && (
                        <div className="absolute inset-y-0 left-0 right-0 bg-emerald-500 text-white flex items-center pl-3 gap-1">
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span className="text-[9px] font-black uppercase tracking-wider">Place Field</span>
                        </div>
                      )}
                      {isSwiping && currentOffset < -10 && (
                        <div className="absolute inset-y-0 left-0 right-0 bg-red-500 text-white flex items-center justify-end pr-3 gap-1">
                          <span className="text-[9px] font-black uppercase tracking-wider">Injured</span>
                          <Ban className="w-3.5 h-3.5 shrink-0" />
                        </div>
                      )}

                      {/* Actual Card */}
                      <div
                        draggable
                        onDragStart={(e) => handleDragStart(e, p.id)}
                        onTouchStart={(e) => handleTouchStart(e, p.id)}
                        onTouchMove={handleTouchMove}
                        onTouchEnd={handleTouchEnd}
                        onClick={() => handleTapEntity(p.id)}
                        style={{
                          transform: `translateX(${currentOffset}px)`,
                          transition: isSwiping ? 'none' : 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)'
                        }}
                        className={`absolute inset-0 flex items-center gap-2 p-2 bg-white rounded-2xl cursor-pointer hover:bg-indigo-50/40 transition-colors ${
                          isSelected ? 'ring-2 ring-[var(--amber)] z-10' : ''
                        }`}
                      >
                        <div className={`w-7 h-7 rounded-xl ${zoneBg} text-white font-black flex items-center justify-center text-xs shrink-0 shadow-2xs`}>
                          {p.number}
                        </div>
                        <div className="truncate flex-1">
                          <b className="text-xs text-[var(--navy)] block truncate font-black">{p.nick || p.name}</b>
                          <div className="flex items-center gap-1 mt-0.5">
                            <span className="text-[9px] font-bold text-gray-500">{fmt(p.bench)}</span>
                            <span className="text-[8px] font-black px-1 rounded bg-slate-100 text-slate-600 uppercase">{zone}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {benchPlayers.length === 0 && (
                  <div className="col-span-2 text-center py-6 text-xs text-gray-400 font-semibold">
                    No players currently on the bench.
                  </div>
                )}
              </div>
            </div>

            {/* Injury / Absent / Opponent Loan Card */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDropOnInjured}
              className="bg-white rounded-2xl border border-[var(--line)] shadow-sm p-4"
            >
              <div className="border-b border-gray-100 pb-3 mb-3 flex items-center justify-between">
                <h3 className="font-black text-sm text-[var(--navy)] flex items-center gap-1.5">
                  <Ban className="w-4 h-4 text-purple-600" />
                  <span>Away / Injured / Opponent Duty ({unavailablePlayers.length})</span>
                </h3>
                <span className="text-[9px] bg-purple-50 text-purple-700 px-2 py-0.5 rounded-full font-black border border-purple-200">Drop area</span>
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {unavailablePlayers.map((p) => (
                  <div
                    key={p.id}
                    className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-md bg-slate-800 text-white font-extrabold flex items-center justify-center text-[10px]">
                          #{p.number}
                        </div>
                        <b className="text-xs text-slate-900">{p.nick || p.name}</b>
                      </div>
                      <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md ${
                        p.status === 'other_team'
                          ? 'bg-purple-100 text-purple-900 border border-purple-300'
                          : p.status === 'injured'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-amber-100 text-amber-900'
                      }`}>
                        {p.status === 'other_team' ? '🔄 Playing Opponent' : p.status === 'injured' ? '🩹 Injured' : '✈️ Away'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 pt-1.5 border-t border-slate-200/60 flex-wrap">
                      <button
                        onClick={() => {
                          onUpdatePlayers(
                            players.map((x) => (x.id === p.id ? { ...x, status: 'available' } : x))
                          );
                        }}
                        className="px-2 py-1 bg-emerald-100 hover:bg-emerald-200 text-emerald-900 text-[10px] font-black rounded-lg transition flex items-center gap-1 cursor-pointer"
                      >
                        🟢 Available (Return)
                      </button>
                      {p.status !== 'other_team' && (
                        <button
                          onClick={() => {
                            onUpdatePlayers(
                              players.map((x) => (x.id === p.id ? { ...x, status: 'other_team' } : x))
                            );
                          }}
                          className="px-2 py-1 bg-purple-100 hover:bg-purple-200 text-purple-900 text-[10px] font-black rounded-lg transition flex items-center gap-1 cursor-pointer"
                        >
                          🔄 Play Opponent
                        </button>
                      )}
                      {p.status !== 'injured' && (
                        <button
                          onClick={() => {
                            onUpdatePlayers(
                              players.map((x) => (x.id === p.id ? { ...x, status: 'injured' } : x))
                            );
                          }}
                          className="px-2 py-1 bg-red-100 hover:bg-red-200 text-red-900 text-[10px] font-black rounded-lg transition flex items-center gap-1 cursor-pointer"
                        >
                          🩹 Injured
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {unavailablePlayers.length === 0 && (
                  <p className="text-xs text-gray-400 font-semibold text-center py-4">
                    All players are currently active and available for selection.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Interactive Player Action Sheet / Modal */}
      {actionMenuPlayerId && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-xs z-[2000] flex items-end md:items-center justify-center p-4">
          <div className="bg-white rounded-t-2xl md:rounded-2xl w-full max-w-sm border border-[var(--line)] shadow-2xl p-4 space-y-4">
            {/* Header info */}
            {(() => {
              const p = players.find((x) => x.id === actionMenuPlayerId);
              if (!p) return null;
              const isOnFld = Object.values(lineup).includes(p.id);
              const curPos = Object.keys(lineup).find((k) => lineup[k] === p.id) || 'Bench';

              return (
                <>
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[var(--navy)] to-[var(--blue)] text-white flex items-center justify-center font-black text-lg">
                      #{p.number}
                    </div>
                    <div>
                      <h4 className="text-base font-black text-gray-900 leading-tight">
                        {p.nick ? `${p.nick} (${p.name})` : p.name}
                      </h4>
                      <p className="text-xs text-gray-500 font-semibold mt-0.5">
                        Status: {curPos} • Active: {fmt(p.active)}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 pt-2 border-t border-gray-100">
                    <button
                      onClick={() => handleMenuAction('swap')}
                      className="w-full text-left py-2.5 px-3 bg-blue-50 text-[var(--blue)] font-bold text-xs rounded-xl hover:bg-blue-100 flex items-center gap-2"
                    >
                      🔁 Interchange / Swap Player
                    </button>
                    <button
                      onClick={() => handleMenuAction('move')}
                      className="w-full text-left py-2.5 px-3 bg-gray-50 hover:bg-gray-100 font-bold text-xs text-gray-700 rounded-xl flex items-center gap-2"
                    >
                      🎯 Move to Position on Field
                    </button>
                    {isOnFld && (
                      <button
                        onClick={() => handleMenuAction('bench')}
                        className="w-full text-left py-2.5 px-3 bg-amber-50 hover:bg-amber-100 font-bold text-xs text-amber-700 rounded-xl flex items-center gap-2"
                      >
                        📥 Move to Bench
                      </button>
                    )}
                    <button
                      onClick={() => handleMenuAction('other_team')}
                      className="w-full text-left py-2.5 px-3 bg-purple-50 hover:bg-purple-100 font-bold text-xs text-purple-900 rounded-xl flex items-center gap-2 border border-purple-200/60"
                    >
                      🔄 Playing for Opponent / Other Team
                    </button>
                    <button
                      onClick={() => handleMenuAction('injured')}
                      className="w-full text-left py-2.5 px-3 bg-red-50 hover:bg-red-100 font-bold text-xs text-red-700 rounded-xl flex items-center gap-2"
                    >
                      🩹 Mark Injured / Away
                    </button>
                    <button
                      onClick={() => handleMenuAction('details')}
                      className="w-full text-left py-2.5 px-3 bg-gray-100 hover:bg-gray-200 font-bold text-xs text-gray-700 rounded-xl flex items-center gap-2"
                    >
                      👤 View Player Card
                    </button>
                    <button
                      onClick={() => setActionMenuPlayerId(null)}
                      className="w-full py-2.5 border border-gray-200 text-gray-600 font-bold text-xs rounded-xl hover:bg-gray-50 transition"
                    >
                      Cancel
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* RookieMe-Style Game Management Interchange Visual Overlay */}
      {pendingActionPlayerId && (() => {
        const srcPlayer = players.find((x) => x.id === pendingActionPlayerId);
        const srcSlot = Object.keys(lineup).find((k) => lineup[k] === pendingActionPlayerId);
        const posConfig = srcSlot ? POSITIONS.find(([sn]) => sn === srcSlot) : null;
        const srcPosLabel = posConfig ? posConfig[1] : (srcSlot || 'BENCH');

        return (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-[#091325] border-2 border-slate-700 text-white p-3.5 sm:p-4 rounded-2xl shadow-2xl z-50 max-w-xl w-[94vw] sm:w-full backdrop-blur-md space-y-3 animate-in fade-in slide-in-from-bottom-4 duration-300">
            {/* Header bar */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                <span className="font-black text-xs uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" style={{ animationDuration: '4s' }} />
                  Interchange in Progress
                </span>
              </div>
              <button
                onClick={() => {
                  setPendingActionPlayerId(null);
                  setPendingActionMode(null);
                }}
                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-[10px] font-black uppercase transition cursor-pointer border border-slate-700"
              >
                Cancel
              </button>
            </div>

            {/* OFF & ON Interchange Visual Pair */}
            <div className="grid grid-cols-1 sm:grid-cols-11 gap-2 items-center">
              {/* OFF Player (Red / Crimson Card) */}
              <div className="sm:col-span-5 bg-gradient-to-r from-red-950/90 via-red-900/80 to-red-950/90 border-2 border-red-500/80 p-2.5 rounded-xl flex items-center justify-between gap-2 shadow-lg">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-red-600 border-2 border-white text-white font-black text-sm flex items-center justify-center shrink-0 shadow-md">
                    #{srcPlayer?.number}
                  </div>
                  <div className="truncate">
                    <span className="text-[9px] font-black uppercase tracking-wider text-red-300 block">
                      {srcPosLabel} • {srcSlot ? 'FIELD SWAP FROM' : 'COMING OFF'}
                    </span>
                    <b className="text-xs font-black text-white truncate block">
                      {srcPlayer?.nick || srcPlayer?.name}
                    </b>
                  </div>
                </div>
                <div className="bg-red-600 text-white text-[9px] font-black px-1.5 py-0.5 rounded uppercase flex items-center gap-0.5 shrink-0 shadow-xs">
                  <span>{srcSlot ? 'FROM' : 'OFF'}</span>
                  <span>{srcSlot ? '📍' : '↓'}</span>
                </div>
              </div>

              {/* Central Swap Flow Direction Indicator */}
              <div className="sm:col-span-1 flex items-center justify-center py-1 sm:py-0">
                <div className="w-8 h-8 rounded-full bg-slate-800 border-2 border-amber-400 text-amber-400 font-black flex items-center justify-center shadow-lg text-xs animate-pulse">
                  ⇄
                </div>
              </div>

              {/* ON Player Target Card (Green / Mint Preview) */}
              <div className="sm:col-span-5 bg-gradient-to-r from-emerald-950/90 via-emerald-900/80 to-emerald-950/90 border-2 border-emerald-500/80 p-2.5 rounded-xl flex items-center justify-between gap-2 shadow-lg">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-emerald-500 border-2 border-white text-white font-black text-sm flex items-center justify-center shrink-0 shadow-md animate-pulse">
                    ?
                  </div>
                  <div className="truncate">
                    <span className="text-[9px] font-black uppercase tracking-wider text-emerald-300 block">
                      GOING ON • TARGET
                    </span>
                    <b className="text-xs font-black text-emerald-100 truncate block">
                      Tap Player or Slot...
                    </b>
                  </div>
                </div>
                <div className="bg-emerald-500 text-black text-[9px] font-black px-1.5 py-0.5 rounded uppercase flex items-center gap-0.5 shrink-0 shadow-xs">
                  <span>ON</span>
                  <span>↑</span>
                </div>
              </div>
            </div>

            <p className="text-[10px] text-slate-400 font-semibold text-center italic">
              Tap any player on field or bench to execute the interchange swap.
            </p>
          </div>
        );
      })()}

      {/* Live Game Day Insights Summary */}
      <div className={`card collapsible-card bg-white rounded-2xl border border-[var(--line)] shadow-sm ${gameDayInsightsCollapsed ? 'max-h-[56px] overflow-hidden' : ''}`}>
        <div
          onClick={() => setGameDayInsightsCollapsed(!gameDayInsightsCollapsed)}
          className="p-4 flex items-center justify-between cursor-pointer border-b border-gray-100"
        >
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-[var(--blue)]" />
            <h3 className="font-black text-sm text-[var(--navy)]">Live Game Day Insights</h3>
          </div>
          {gameDayInsightsCollapsed ? <ChevronDown className="w-4 h-4 text-gray-400" /> : <ChevronUp className="w-4 h-4 text-gray-400" />}
        </div>

        {!gameDayInsightsCollapsed && (
          <div className="p-4 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="py-2 text-[10px] font-black text-gray-400 uppercase">Player</th>
                  <th className="py-2 text-[10px] font-black text-gray-400 uppercase">On Ground</th>
                  <th className="py-2 text-[10px] font-black text-gray-400 uppercase">Bench</th>
                  <th className="py-2 text-[10px] font-black text-gray-400 uppercase">% Played</th>
                  <th className="py-2 text-[10px] font-black text-gray-400 uppercase">Position</th>
                </tr>
              </thead>
              <tbody>
                {players
                  .filter((p) => p.status === 'available')
                  .sort((a, b) => b.active - a.active)
                  .map((p) => {
                    const total = p.active + p.bench;
                    const pct = total > 0 ? Math.round((p.active / total) * 100) : 0;
                    const pos = Object.keys(lineup).find((k) => lineup[k] === p.id) || 'Bench';
                    return (
                      <tr key={p.id} className="border-b border-gray-100 text-xs">
                        <td className="py-2.5 font-bold text-gray-900">{p.nick || p.name}</td>
                        <td className="py-2.5 font-semibold text-gray-600">{fmt(p.active)}</td>
                        <td className="py-2.5 font-semibold text-gray-600">{fmt(p.bench)}</td>
                        <td className="py-2.5">
                          <span className={`px-2 py-0.5 rounded-full font-black ${
                            pct > 80 ? 'bg-red-50 text-red-700' : pct > 50 ? 'bg-blue-50 text-[var(--blue)]' : 'bg-green-50 text-[#0E7A48]'
                          }`}>
                            {pct}%
                          </span>
                        </td>
                        <td className="py-2.5 font-extrabold text-[var(--blue)] uppercase">{pos}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Mobile Swipe Position Picker Drawer Overlay */}
      {swipePickerPlayer && (
        <div 
          className="fixed inset-0 z-[2000] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSwipePickerPlayer(null)}
        >
          <div 
            className="bg-white w-full max-w-lg rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[85vh] flex flex-col animate-in slide-in-from-bottom duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="p-4 border-b border-gray-100 bg-gray-50 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-black text-sm shadow-md">
                  #{swipePickerPlayer.number}
                </div>
                <div>
                  <h3 className="font-black text-sm text-[var(--navy)] leading-tight">
                    Place {swipePickerPlayer.nick || swipePickerPlayer.name}
                  </h3>
                  <p className="text-[11px] text-gray-500 font-bold mt-0.5">
                    Select a field position to assign
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setSwipePickerPlayer(null)}
                className="w-8 h-8 rounded-full bg-gray-200 hover:bg-gray-300 flex items-center justify-center text-gray-500 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* List of positions, grouped by group */}
            <div className="p-4 overflow-y-auto space-y-4 flex-1">
              {Object.entries(POSITION_GROUPS).map(([groupName, slots]) => {
                const groupColorClass = 
                  groupName === 'FWD' ? 'text-red-600 bg-red-50 border-red-100' :
                  groupName === 'MID' ? 'text-blue-600 bg-blue-50 border-blue-100' :
                  groupName === 'DEF' ? 'text-emerald-600 bg-emerald-50 border-emerald-100' :
                  'text-purple-600 bg-purple-50 border-purple-100';

                return (
                  <div key={groupName} className="space-y-2">
                    <div className={`text-[10px] font-black tracking-wider uppercase px-2 py-0.5 rounded-md border inline-block ${groupColorClass}`}>
                      {groupName === 'FWD' ? '🔥 Forwards' :
                       groupName === 'MID' ? '⚡ Midfielders' :
                       groupName === 'DEF' ? '🛡️ Defenders' :
                       '🏔️ Followers / Ruck'}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {slots.map((slotName) => {
                        const posConfig = POSITIONS.find(([sn]) => sn === slotName);
                        if (!posConfig) return null;
                        const [, label] = posConfig;

                        const occupantId = lineup[slotName];
                        const occupant = occupantId ? players.find((x) => x.id === occupantId) : null;

                        return (
                          <button
                            key={slotName}
                            type="button"
                            onClick={() => {
                              handleMovePlayer(swipePickerPlayer.id, slotName);
                              setSwipePickerPlayer(null);
                              playSatisfactionChime('rotation-due');
                              playSatisfactionVibration('test');
                            }}
                            className={`p-2.5 rounded-xl border text-left flex items-center justify-between transition cursor-pointer active:scale-95 ${
                              occupant 
                                ? 'bg-gray-50/70 border-gray-100 hover:bg-amber-50 hover:border-amber-200' 
                                : 'bg-white border-dashed border-emerald-200 hover:bg-emerald-50/50 hover:border-emerald-300'
                            }`}
                          >
                            <div className="truncate">
                              <span className="text-[11px] font-black text-gray-800 block leading-tight">
                                {label}
                              </span>
                              <span className="text-[9px] text-gray-400 font-bold block mt-0.5 truncate">
                                {occupant ? `Occupied: #${occupant.number} ${occupant.nick || occupant.name}` : 'Empty Slot'}
                              </span>
                            </div>

                            <div>
                              {occupant ? (
                                <span className="text-[8px] font-black bg-amber-50 text-amber-700 border border-amber-100 px-1.5 py-0.5 rounded-full uppercase shrink-0">
                                  Swap
                                </span>
                              ) : (
                                <span className="text-[8px] font-black bg-emerald-50 text-emerald-700 border border-emerald-100 px-1.5 py-0.5 rounded-full uppercase shrink-0">
                                  Place
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Actions */}
            <div className="p-4 border-t border-gray-100 bg-gray-50 flex gap-2">
              <button
                type="button"
                onClick={() => setSwipePickerPlayer(null)}
                className="flex-1 py-2.5 bg-gray-200 hover:bg-gray-300 text-gray-700 font-bold text-xs rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Drawer Overlay for Assigning a Bench Player to an Empty Position */}
      {assigningSlot && (
        <div 
          className="fixed inset-0 z-[2000] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setAssigningSlot(null)}
        >
          <div 
            className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[85vh] flex flex-col animate-in slide-in-from-bottom duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="p-4 border-b border-gray-100 bg-gray-50 flex items-center justify-between">
              <div>
                <h3 className="font-black text-sm text-[var(--navy)] leading-tight">
                  Assign to {POSITIONS.find(([sn]) => sn === assigningSlot)?.[1] || assigningSlot}
                </h3>
                <p className="text-[11px] text-gray-500 font-bold mt-0.5">
                  {POSITION_DESCRIPTIONS[assigningSlot] || 'Select an available bench player'}
                </p>
              </div>
              <button 
                onClick={() => setAssigningSlot(null)}
                className="w-8 h-8 rounded-full bg-gray-200 hover:bg-gray-300 flex items-center justify-center text-gray-500 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* List of bench players */}
            <div className="p-4 overflow-y-auto space-y-2 flex-1">
              {benchPlayers.length === 0 ? (
                <div className="text-center py-8">
                  <Ban className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                  <p className="text-xs font-bold text-slate-700">No players available on the bench.</p>
                  <p className="text-[11px] text-slate-600 mt-1">Add players to the roster or bench active players to free them up.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2">
                  {benchPlayers.map((p) => {
                    const primaryZone = p.primaryZone || p.positions?.[0] || 'MID';
                    const zoneColorClass = 
                      primaryZone === 'FWD' ? 'bg-red-500' :
                      primaryZone === 'MID' ? 'bg-blue-500' :
                      primaryZone === 'DEF' ? 'bg-emerald-500' :
                      'bg-purple-500';

                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          handleMovePlayer(p.id, assigningSlot);
                          setAssigningSlot(null);
                          playSatisfactionChime('rotation-due');
                          playSatisfactionVibration('test');
                        }}
                        className="p-3 rounded-xl border border-gray-200 hover:border-blue-400 hover:bg-blue-50/20 text-left flex items-center gap-3 transition cursor-pointer bg-white shadow-xs"
                      >
                        <div className={`w-8 h-8 rounded-lg ${zoneColorClass} text-white font-black flex items-center justify-center text-xs shrink-0`}>
                          #{p.number}
                        </div>
                        <div className="flex-1 min-w-0">
                          <b className="text-xs text-[var(--navy)] block truncate">{p.name}</b>
                          <span className="text-[11px] text-slate-600 font-semibold block mt-0.5">
                            Primary Zone: {primaryZone} · Played: {fmt(p.active)}
                          </span>
                        </div>
                        <span className="text-[11px] font-black text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg">
                          Place
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-gray-100 bg-gray-50">
              <button
                type="button"
                onClick={() => setAssigningSlot(null)}
                className="w-full py-2.5 bg-gray-200 hover:bg-gray-300 text-gray-700 font-bold text-xs rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Drag & Drop Player Substitution Prompt Modal (Change Now vs Schedule) */}
      {pendingDragChange && (() => {
        const movingPlayer = players.find((p) => p.id === pendingDragChange.playerId);
        if (!movingPlayer) return null;

        const occupantPlayer = pendingDragChange.occupantPlayerId
          ? players.find((p) => p.id === pendingDragChange.occupantPlayerId)
          : null;

        const srcSlot = pendingDragChange.sourceSlot;
        const targetSlot = pendingDragChange.targetSlot;
        const isBenchDrop = pendingDragChange.type === 'bench';

        const srcSlotName = srcSlot ? (POSITIONS.find(([sn]) => sn === srcSlot)?.[1] || srcSlot) : 'Bench';
        const targetSlotName = targetSlot ? (POSITIONS.find(([sn]) => sn === targetSlot)?.[1] || targetSlot) : 'Bench';

        const movingZone = movingPlayer.primaryZone || movingPlayer.positions?.[0] || 'MID';
        const movingZoneColor =
          movingZone === 'FWD' ? 'bg-orange-500' :
          movingZone === 'MID' ? 'bg-blue-600' :
          movingZone === 'DEF' ? 'bg-emerald-600' :
          'bg-purple-600';

        const occupantZone = occupantPlayer ? (occupantPlayer.primaryZone || occupantPlayer.positions?.[0] || 'MID') : 'MID';
        const occupantZoneColor =
          occupantZone === 'FWD' ? 'bg-orange-500' :
          occupantZone === 'MID' ? 'bg-blue-600' :
          occupantZone === 'DEF' ? 'bg-emerald-600' :
          'bg-purple-600';

        return (
          <div
            className="fixed inset-0 z-[2500] bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200"
            onClick={() => setPendingDragChange(null)}
          >
            <div
              className="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden border border-slate-200 flex flex-col animate-in zoom-in-95 duration-200 max-h-[92vh]"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="p-4 sm:p-5 bg-gradient-to-r from-[#091325] to-[#162746] text-white flex items-center justify-between border-b border-slate-800">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-amber-400/20 text-amber-300 border border-amber-400/40 flex items-center justify-center font-black">
                    <RefreshCw className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-black text-sm sm:text-base text-white leading-tight">
                      Player Substitution
                    </h3>
                    <p className="text-[11px] text-slate-300 font-medium mt-0.5">
                      Apply now or schedule for upcoming game minute
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingDragChange(null)}
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-300 hover:text-white transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Interchange Visual Cards */}
              <div className="p-4 sm:p-5 bg-slate-50 border-b border-slate-200 space-y-3">
                <div className="grid grid-cols-11 gap-2 items-center">
                  {/* Moving Player */}
                  <div className="col-span-5 bg-white border border-slate-200 p-2.5 sm:p-3 rounded-2xl shadow-xs">
                    <span className="text-[9px] font-black uppercase tracking-wider text-indigo-600 block mb-1">
                      {srcSlot ? `From: ${srcSlot}` : 'From: Bench'}
                    </span>
                    <div className="flex items-center gap-2 min-w-0">
                      <div className={`w-8 h-8 rounded-lg ${movingZoneColor} text-white font-black text-xs flex items-center justify-center shrink-0 shadow-xs`}>
                        #{movingPlayer.number}
                      </div>
                      <div className="min-w-0">
                        <b className="text-xs text-slate-900 block truncate">{movingPlayer.nick || movingPlayer.name}</b>
                        <span className="text-[10px] text-slate-500 font-medium block truncate">
                          {srcSlot ? srcSlotName : 'Available on Bench'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Flow Direction Indicator */}
                  <div className="col-span-1 flex items-center justify-center">
                    <div className="w-7 h-7 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center font-black text-xs">
                      {occupantPlayer ? '⇄' : '➔'}
                    </div>
                  </div>

                  {/* Destination Player / Position */}
                  <div className="col-span-5 bg-white border border-slate-200 p-2.5 sm:p-3 rounded-2xl shadow-xs">
                    <span className="text-[9px] font-black uppercase tracking-wider text-emerald-600 block mb-1">
                      {isBenchDrop ? 'To: Bench Rest' : `To: ${targetSlot}`}
                    </span>
                    {isBenchDrop ? (
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-slate-200 text-slate-700 font-black text-xs flex items-center justify-center shrink-0">
                          ↓
                        </div>
                        <div className="min-w-0">
                          <b className="text-xs text-slate-900 block truncate">Interchange Bench</b>
                          <span className="text-[10px] text-slate-500 font-medium block truncate">Sub off to rest</span>
                        </div>
                      </div>
                    ) : occupantPlayer ? (
                      <div className="flex items-center gap-2 min-w-0">
                        <div className={`w-8 h-8 rounded-lg ${occupantZoneColor} text-white font-black text-xs flex items-center justify-center shrink-0 shadow-xs`}>
                          #{occupantPlayer.number}
                        </div>
                        <div className="min-w-0">
                          <b className="text-xs text-slate-900 block truncate">{occupantPlayer.nick || occupantPlayer.name}</b>
                          <span className="text-[10px] text-slate-500 font-medium block truncate">
                            {srcSlot ? `Swap to ${srcSlot}` : 'Sub off to Bench'}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 font-black text-xs flex items-center justify-center shrink-0 border border-emerald-300">
                          ✓
                        </div>
                        <div className="min-w-0">
                          <b className="text-xs text-slate-900 block truncate">{targetSlotName}</b>
                          <span className="text-[10px] text-emerald-600 font-bold block truncate">Open Position</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Action Options */}
              <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto flex-1">
                {/* 1. Change Now (Immediate) */}
                <button
                  type="button"
                  onClick={handleExecuteChangeNow}
                  className="w-full p-3.5 sm:p-4 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white rounded-2xl text-left shadow-md hover:shadow-lg transition flex items-center justify-between gap-3 cursor-pointer group active:scale-[0.99]"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                      <Zap className="w-5 h-5 text-amber-300 fill-amber-300" />
                    </div>
                    <div>
                      <b className="text-sm font-black text-white block">Change Now</b>
                      <span className="text-[11px] text-emerald-100 font-medium block">
                        Execute substitution immediately on live field
                      </span>
                    </div>
                  </div>
                  <span className="px-3 py-1.5 bg-white/20 group-hover:bg-white/30 rounded-xl text-xs font-black shrink-0">
                    Apply Now ➔
                  </span>
                </button>

                <div className="relative flex py-0.5 items-center">
                  <div className="flex-grow border-t border-gray-200"></div>
                  <span className="flex-shrink mx-3 text-[10px] font-black uppercase tracking-wider text-gray-400">OR PLAN AHEAD</span>
                  <div className="flex-grow border-t border-gray-200"></div>
                </div>

                {/* 2. Planned Substitute (No Set Time - Untimed) */}
                <div className={`border-2 rounded-2xl transition-all ${isSchedulingMode && substitutionModalTab === 'untimed' ? 'border-indigo-500 bg-indigo-50/40 p-3.5 sm:p-4 space-y-3 shadow-sm' : 'border-gray-200 bg-white p-3.5 hover:border-indigo-300'}`}>
                  <div
                    onClick={() => {
                      if (isSchedulingMode && substitutionModalTab === 'untimed') {
                        setIsSchedulingMode(false);
                      } else {
                        setIsSchedulingMode(true);
                        setSubstitutionModalTab('untimed');
                      }
                    }}
                    className="flex items-center justify-between cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                        <Hourglass className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <b className="text-sm font-black text-slate-900 block">Planned Substitute (No Set Time)</b>
                          <span className="text-[9px] font-black bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded-full uppercase">On Call</span>
                        </div>
                        <span className="text-[11px] text-slate-500 font-medium block">
                          Queue rotation to review and trigger whenever ready — no minute timer required
                        </span>
                      </div>
                    </div>
                    <span className={`text-xs font-bold px-2.5 py-1 rounded-lg transition shrink-0 ${isSchedulingMode && substitutionModalTab === 'untimed' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700'}`}>
                      {isSchedulingMode && substitutionModalTab === 'untimed' ? 'Configuring' : 'Plan Untimed ⏳'}
                    </span>
                  </div>

                  {/* Expanded Untimed Panel */}
                  {isSchedulingMode && substitutionModalTab === 'untimed' && (
                    <div className="space-y-3 pt-2 border-t border-indigo-100 animate-in fade-in duration-150">
                      {/* Quarter Selector */}
                      <div>
                        <label className="text-[10px] font-black uppercase text-slate-600 tracking-wider block mb-1.5">
                          Target Match Quarter
                        </label>
                        <div className="grid grid-cols-4 gap-1.5">
                          {[1, 2, 3, 4].map((q) => (
                            <button
                              key={q}
                              type="button"
                              onClick={() => setScheduleQuarter(q)}
                              className={`py-2 rounded-xl text-xs font-black transition cursor-pointer border ${
                                scheduleQuarter === q
                                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                  : 'bg-white text-slate-700 border-gray-200 hover:bg-indigo-50'
                              }`}
                            >
                              Q{q} {score.quarter === q ? '• Now' : ''}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Coach Note (Optional) */}
                      <div>
                        <label className="text-[10px] font-black uppercase text-slate-600 tracking-wider block mb-1">
                          Coach Note / Tactical Reason (Optional)
                        </label>
                        <input
                          type="text"
                          value={scheduleNote}
                          onChange={(e) => setScheduleNote(e.target.value)}
                          placeholder="e.g. Bring on fresh legs when midfield tires"
                          className="w-full px-3 py-2 text-xs bg-white border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                        />
                      </div>

                      {/* Save Untimed Planned Sub Button */}
                      <button
                        type="button"
                        onClick={() => handleConfirmPlannedChange(true)}
                        className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs rounded-xl shadow-md transition flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
                      >
                        <Hourglass className="w-4 h-4" />
                        <span>✓ Save Planned Substitute (Q{scheduleQuarter} • Untimed)</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* 3. Schedule with Match Minute Mark (Timed) */}
                <div className={`border-2 rounded-2xl transition-all ${isSchedulingMode && substitutionModalTab === 'scheduled' ? 'border-amber-500 bg-amber-50/40 p-3.5 sm:p-4 space-y-3 shadow-sm' : 'border-gray-200 bg-white p-3.5 hover:border-amber-300'}`}>
                  <div
                    onClick={() => {
                      if (isSchedulingMode && substitutionModalTab === 'scheduled') {
                        setIsSchedulingMode(false);
                      } else {
                        setIsSchedulingMode(true);
                        setSubstitutionModalTab('scheduled');
                      }
                    }}
                    className="flex items-center justify-between cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                        <Clock className="w-5 h-5" />
                      </div>
                      <div>
                        <b className="text-sm font-black text-slate-900 block">Schedule by Minute Mark</b>
                        <span className="text-[11px] text-slate-500 font-medium block">
                          Set a timed alarm to alert at a specific match minute mark
                        </span>
                      </div>
                    </div>
                    <span className={`text-xs font-bold px-2.5 py-1 rounded-lg transition shrink-0 ${isSchedulingMode && substitutionModalTab === 'scheduled' ? 'bg-amber-600 text-white' : 'bg-gray-100 text-gray-700'}`}>
                      {isSchedulingMode && substitutionModalTab === 'scheduled' ? 'Configuring' : 'Set Clock Minute ⏱️'}
                    </span>
                  </div>

                  {/* Expanded Timed Scheduling Panel */}
                  {isSchedulingMode && substitutionModalTab === 'scheduled' && (
                    <div className="space-y-3 pt-2 border-t border-amber-200 animate-in fade-in duration-150">
                      {/* Quarter Selector */}
                      <div>
                        <label className="text-[10px] font-black uppercase text-slate-600 tracking-wider block mb-1.5">
                          Match Quarter
                        </label>
                        <div className="grid grid-cols-4 gap-1.5">
                          {[1, 2, 3, 4].map((q) => (
                            <button
                              key={q}
                              type="button"
                              onClick={() => setScheduleQuarter(q)}
                              className={`py-2 rounded-xl text-xs font-black transition cursor-pointer border ${
                                scheduleQuarter === q
                                  ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                                  : 'bg-white text-slate-700 border-gray-200 hover:bg-amber-50'
                              }`}
                            >
                              Q{q} {score.quarter === q ? '• Now' : ''}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Minute Stepper and Quick Presets */}
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-[10px] font-black uppercase text-slate-600 tracking-wider">
                            Rotation Minute Mark
                          </label>
                          <span className="text-xs font-black text-amber-700">
                            @ {scheduleMinute}:00 min mark
                          </span>
                        </div>

                        {/* Quick Presets */}
                        <div className="grid grid-cols-5 gap-1.5 mb-2">
                          {[5, 8, 10, 12, 15].map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setScheduleMinute(m)}
                              className={`py-1.5 rounded-lg text-[11px] font-black transition cursor-pointer border ${
                                scheduleMinute === m
                                  ? 'bg-amber-600 text-white border-amber-600'
                                  : 'bg-white text-slate-700 border-gray-200 hover:bg-slate-50'
                              }`}
                            >
                              {m} min
                            </button>
                          ))}
                        </div>

                        {/* Stepper */}
                        <div className="flex items-center justify-between bg-white border border-gray-200 rounded-xl p-1.5">
                          <button
                            type="button"
                            onClick={() => setScheduleMinute((prev) => Math.max(1, prev - 1))}
                            className="w-8 h-8 rounded-lg bg-gray-100 hover:bg-gray-200 text-slate-700 font-black flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <span className="text-xs font-black text-slate-800">
                            {scheduleMinute} Minutes into Q{scheduleQuarter}
                          </span>
                          <button
                            type="button"
                            onClick={() => setScheduleMinute((prev) => Math.min(25, prev + 1))}
                            className="w-8 h-8 rounded-lg bg-gray-100 hover:bg-gray-200 text-slate-700 font-black flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Coach Note (Optional) */}
                      <div>
                        <label className="text-[10px] font-black uppercase text-slate-600 tracking-wider block mb-1">
                          Coach Note / Tactical Reason (Optional)
                        </label>
                        <input
                          type="text"
                          value={scheduleNote}
                          onChange={(e) => setScheduleNote(e.target.value)}
                          placeholder="e.g. Rest forward, fresh legs on the ball"
                          className="w-full px-3 py-2 text-xs bg-white border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 font-medium"
                        />
                      </div>

                      {/* Save Schedule Button */}
                      <button
                        type="button"
                        onClick={() => handleConfirmPlannedChange(false)}
                        className="w-full py-3 bg-amber-600 hover:bg-amber-700 text-white font-black text-xs rounded-xl shadow-md transition flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
                      >
                        <CalendarClock className="w-4 h-4" />
                        <span>Save Scheduled Rotation (Q{scheduleQuarter} @ {scheduleMinute}:00)</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Footer */}
              <div className="p-3.5 sm:p-4 bg-slate-50 border-t border-slate-200 flex justify-end">
                <button
                  type="button"
                  onClick={() => setPendingDragChange(null)}
                  className="px-5 py-2.5 bg-gray-200 hover:bg-gray-300 text-slate-700 font-black text-xs rounded-xl transition cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Quick Untimed Planned Substitute Modal */}
      {showQuickUntimedModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200 flex flex-col max-h-[90vh]">
            <div className="p-4 sm:p-5 bg-gradient-to-r from-indigo-900 to-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-indigo-500/30 rounded-2xl border border-indigo-400/40 text-amber-300">
                  <Hourglass className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">Plan Untimed Substitute</h3>
                  <p className="text-xs text-indigo-200 font-medium">
                    Queue rotation for match start / coach's call without setting clock times
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowQuickUntimedModal(false)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
              {/* Quarter selector */}
              <div>
                <label className="text-[10px] font-black uppercase text-slate-600 tracking-wider block mb-1.5">
                  Match Quarter
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {[1, 2, 3, 4].map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setQuickUntimedQuarter(q)}
                      className={`py-2 rounded-xl text-xs font-black transition cursor-pointer border ${
                        quickUntimedQuarter === q
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                          : 'bg-white text-slate-700 border-gray-200 hover:bg-indigo-50'
                      }`}
                    >
                      Q{q} {score.quarter === q ? '• Active' : ''}
                    </button>
                  ))}
                </div>
              </div>

              {/* Player OFF */}
              <div>
                <label className="text-[10px] font-black uppercase text-rose-700 tracking-wider block mb-1">
                  1. Player OFF Field (To Bench / Rest)
                </label>
                <select
                  value={quickUntimedOutId}
                  onChange={(e) => setQuickUntimedOutId(e.target.value)}
                  className="w-full p-2.5 border border-slate-200 bg-white rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-xs font-bold text-slate-900 cursor-pointer"
                >
                  <option value="">Select player coming off...</option>
                  {players
                    .filter((p) => p.status === 'available')
                    .map((p) => {
                      const slot = Object.keys(lineup).find((k) => lineup[k] === p.id);
                      return (
                        <option key={p.id} value={p.id}>
                          #{p.number} {p.name} {slot ? `[${slot}]` : '(Bench)'}
                        </option>
                      );
                    })}
                </select>
              </div>

              {/* Player ON */}
              <div>
                <label className="text-[10px] font-black uppercase text-emerald-700 tracking-wider block mb-1">
                  2. Player ON Field (From Bench / Position)
                </label>
                <select
                  value={quickUntimedInId}
                  onChange={(e) => setQuickUntimedInId(e.target.value)}
                  className="w-full p-2.5 border border-slate-200 bg-white rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-xs font-bold text-slate-900 cursor-pointer"
                >
                  <option value="">Select player coming on...</option>
                  {players
                    .filter((p) => p.status === 'available' && p.id !== quickUntimedOutId)
                    .map((p) => {
                      const slot = Object.keys(lineup).find((k) => lineup[k] === p.id);
                      return (
                        <option key={p.id} value={p.id}>
                          #{p.number} {p.name} {slot ? `[${slot}]` : '(Bench)'}
                        </option>
                      );
                    })}
                </select>
              </div>

              {/* Coach Note */}
              <div>
                <label className="text-[10px] font-black uppercase text-slate-600 tracking-wider block mb-1">
                  Coach Note / Tactical Reason (Optional)
                </label>
                <input
                  type="text"
                  value={quickUntimedNote}
                  onChange={(e) => setQuickUntimedNote(e.target.value)}
                  placeholder="e.g. Midfield rotation, fresh legs on the wing"
                  className="w-full px-3 py-2 text-xs bg-white border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                />
              </div>

              {/* Info banner */}
              <div className="bg-indigo-50/80 border border-indigo-200 p-3 rounded-xl flex items-center gap-2.5 text-xs text-indigo-950">
                <Info className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>
                  This rotation will appear in your <b>Planned Substitutions Queue</b> ready to apply at any moment with 1 tap.
                </span>
              </div>
            </div>

            <div className="p-3.5 sm:p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowQuickUntimedModal(false)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!quickUntimedOutId || !quickUntimedInId}
                onClick={handleSaveQuickUntimedSub}
                className="px-5 py-2 text-xs font-black bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl shadow-md transition flex items-center gap-1.5 cursor-pointer"
              >
                <Hourglass className="w-4 h-4" />
                <span>Save Planned Substitute</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Scan Team Sheet Modal */}
      {showScanLineup && (
        <LineupPhotoImport
          players={players}
          onUpdatePlayers={onUpdatePlayers}
          onUpdateLineup={onUpdateLineup}
          apiKeys={apiKeys}
          onUpdateApiKeys={onUpdateApiKeys}
          isDebugEnabled={isDebugEnabled}
          onClose={() => setShowScanLineup(false)}
        />
      )}
    </div>
  );
}
