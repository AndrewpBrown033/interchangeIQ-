import React, { useState, useEffect } from 'react';
import {
  Drill,
  TrainingState,
  ApiKeySettings,
  FieldViewMode,
  DiagramSpec,
  Player,
  TrainingCalendarEvent,
  TrainingSessionLog,
  LiveActivityCategory,
} from '../types';
import TrainingDiagramCanvas from './TrainingDiagramCanvas';
import DrillDimensionControls from './DrillDimensionControls';
import StrengthProgramView from './StrengthProgramView';
import GirlsTrainingTimeline from './GirlsTrainingTimeline';
import LiveTrainingModal from './LiveTrainingModal';
import RunningSessionView from './RunningSessionView';
import SoloEightWeekPlanCard from './SoloEightWeekPlanCard';
import SquadLoadMatrixCard from './SquadLoadMatrixCard';
import { SOLO_8WK_PLAN, SOLO_8WK_PLAN_ID } from '../data/soloTrainingPlan';
import { mergeRegeneratedTeamDrills } from '../utils/drillMigration';
import { filterDrills } from '../utils/drillSearch';
import {
  addDrillToPlanList,
  removeDrillAtIndexFromPlanList,
  renamePlanInList,
  reorderDrillInPlanList,
} from '../utils/planEditorHelpers';
import { isIPhoneDevice } from '../utils/deviceDetection';
import { formatEventDateLabel, formatTime12h, getTodayDateStr, getUpcomingTrainingEvents } from '../utils/trainingEvents';
import {
  addLockScreenTimerCommandListener,
  computeRemainingSecondsFromTarget,
  computeTargetEndTimeMs,
  formatLockScreenSubtitle,
  isLockScreenTimerSupported,
  startLockScreenTimer,
  stopLockScreenTimer,
  updateLockScreenTimer,
} from '../utils/lockScreenTimer';
import {
  Play,
  Pause,
  Library,
  FolderHeart,
  Plus,
  Trash,
  ArrowLeft,
  ArrowRight,
  Eye,
  Edit3,
  X,
  FileEdit,
  Sparkles,
  Loader2,
  RotateCcw,
  Gauge,
  Info,
  Clock,
  Users,
  Search,
  CheckCircle2,
  Save,
  Check,
  Share2,
  Layers,
  Ruler,
  Maximize2,
  AlertCircle,
  UserPlus,
  ArrowRightLeft,
  Compass,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Dumbbell,
  CalendarDays,
  SlidersHorizontal,
  RefreshCw,
  Timer,
  Square,
  Minus,
  Footprints,
} from 'lucide-react';

export function AflBallIcon({ className = "w-4 h-3" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 16" className={className} fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="AFL Football">
      <defs>
        <radialGradient id="aflBallUiGrad" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#FB923C" />
          <stop offset="40%" stopColor="#EA580C" />
          <stop offset="80%" stopColor="#C2410C" />
          <stop offset="100%" stopColor="#7C2D12" />
        </radialGradient>
      </defs>
      {/* AFL Sherrin Prolate Spheroid Oval */}
      <ellipse cx="12" cy="8" rx="10.5" ry="6.5" fill="url(#aflBallUiGrad)" stroke="#431407" strokeWidth="1.2" />
      {/* Seam curves */}
      <path d="M2.5 8 C5 4.5, 19 4.5, 21.5 8" stroke="#7C2D12" strokeWidth="0.8" fill="none" opacity="0.6" />
      <path d="M2.5 8 C5 11.5, 19 11.5, 21.5 8" stroke="#431407" strokeWidth="0.8" fill="none" opacity="0.6" />
      {/* Center spine */}
      <line x1="3.5" y1="8" x2="20.5" y2="8" stroke="#431407" strokeWidth="0.9" />
      {/* Crisp White AFL Lacing */}
      <line x1="8" y1="8" x2="16" y2="8" stroke="#FFFFFF" strokeWidth="1.3" strokeLinecap="round" />
      <line x1="9" y1="6" x2="9" y2="10" stroke="#FFFFFF" strokeWidth="1.1" strokeLinecap="round" />
      <line x1="11" y1="5.6" x2="11" y2="10.4" stroke="#FFFFFF" strokeWidth="1.1" strokeLinecap="round" />
      <line x1="13" y1="5.6" x2="13" y2="10.4" stroke="#FFFFFF" strokeWidth="1.1" strokeLinecap="round" />
      <line x1="15" y1="6" x2="15" y2="10" stroke="#FFFFFF" strokeWidth="1.1" strokeLinecap="round" />
    </svg>
  );
}

interface TrainingScreenProps {
  drills: Drill[];
  onUpdateDrills: (updated: Drill[]) => void;
  trainingState: TrainingState;
  onUpdateTrainingState: (state: TrainingState) => void;
  onNavigateToJarvis?: () => void;
  apiKeys?: ApiKeySettings;
  embeddedInPortal?: boolean;
  players?: Player[];
  teamId?: string;
  teamName?: string;
  coachName?: string;
  trainingLogs?: TrainingSessionLog[];
  onSaveTrainingLogs?: (logs: TrainingSessionLog[]) => void;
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
  upcomingEvents?: TrainingCalendarEvent[];
  onScheduleCalendarEvents?: (events: TrainingCalendarEvent[]) => Promise<void> | void;
  liveRecorderTrigger?: number;
  iphoneFocusMode?: 'live' | 'plan';
  onRequestIphonePlan?: () => void;
  onBackToIphoneLive?: () => void;
  iphoneHeaderSlot?: React.ReactNode;
  iphoneStandalone?: boolean;
}

export default function TrainingScreen({
  drills,
  onUpdateDrills,
  trainingState,
  onUpdateTrainingState,
  onNavigateToJarvis,
  apiKeys,
  embeddedInPortal = false,
  players = [],
  teamId,
  teamName,
  coachName,
  trainingLogs,
  onSaveTrainingLogs,
  onSyncPlayerCombine,
  upcomingEvents = [],
  onScheduleCalendarEvents,
  liveRecorderTrigger = 0,
  iphoneFocusMode,
  onRequestIphonePlan,
  onBackToIphoneLive,
  iphoneHeaderSlot,
  iphoneStandalone = false,
}: TrainingScreenProps) {
  const [showAddEditModal, setShowAddEditModal] = useState(false);
  const [isSavingDrill, setIsSavingDrill] = useState(false);
  const [isDrillSaved, setIsDrillSaved] = useState(false);
  const [editingDrill, setEditingDrill] = useState<Drill | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [studioSearchQuery, setStudioSearchQuery] = useState('');
  const [studioLibCat, setStudioLibCat] = useState<string>('All');
  const [planDrillSearchQuery, setPlanDrillSearchQuery] = useState<string>('');
  const [planDrillCat, setPlanDrillCat] = useState<string>('All');
  const [timelineSectionTab, setTimelineSectionTab] = useState<'all' | 'load' | 'schedule'>('all');
  const [animSpeed, setAnimSpeed] = useState<number>(1);
  const [regeneratedBanner, setRegeneratedBanner] = useState<boolean>(false);

  // iPhone-only live session default mode (explicitly excludes iPads, Android, and desktop)
  const [internalIphoneMode, setInternalIphoneMode] = useState<'live' | 'plan' | 'desktop'>(() =>
    isIPhoneDevice() ? 'live' : 'desktop'
  );
  const effectiveIphoneMode: 'live' | 'plan' | 'desktop' =
    iphoneFocusMode ?? internalIphoneMode;

  const [isCreatingPlanInline, setIsCreatingPlanInline] = useState(false);
  const [newPlanNameInput, setNewPlanNameInput] = useState('');
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [editingPlanNameInput, setEditingPlanNameInput] = useState<string>('');

  // Live Coach Field Recorder modal state
  const [showLiveRecorder, setShowLiveRecorder] = useState<boolean>(false);
  const [liveRecorderContext, setLiveRecorderContext] = useState<{
    category?: LiveActivityCategory;
    drillId?: string;
    planId?: string;
  } | undefined>(undefined);
  const [localLogs, setLocalLogs] = useState<TrainingSessionLog[]>(() => {
    try {
      const raw = localStorage.getItem(`iiq_training_logs_${teamId || 'default'}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const resolvedTrainingLogs = trainingLogs !== undefined ? trainingLogs : localLogs;
  const handleUpdateLogs = (nextLogs: TrainingSessionLog[]) => {
    setLocalLogs(nextLogs);
    try {
      localStorage.setItem(`iiq_training_logs_${teamId || 'default'}`, JSON.stringify(nextLogs));
    } catch {}
    if (onSaveTrainingLogs) {
      onSaveTrainingLogs(nextLogs);
    }
  };

  useEffect(() => {
    if (liveRecorderTrigger > 0) {
      setLiveRecorderContext(undefined);
      if (effectiveIphoneMode === 'plan') {
        if (onBackToIphoneLive) {
          onBackToIphoneLive();
        } else {
          setInternalIphoneMode('live');
        }
      } else if (effectiveIphoneMode === 'desktop') {
        setShowLiveRecorder(true);
      }
    }
  }, [liveRecorderTrigger, effectiveIphoneMode, onBackToIphoneLive]);

  // Dynamic Drill Dimension and Field View States
  const [fieldView, setFieldView] = useState<FieldViewMode>('centre_square');
  const [drillLengthM, setDrillLengthM] = useState<number>(30);
  const [drillWidthM, setDrillWidthM] = useState<number>(20);
  const [showDimensionLines, setShowDimensionLines] = useState<boolean>(true);
  const [scalePlayers, setScalePlayers] = useState<boolean>(true);
  const [boardTheme, setBoardTheme] = useState<'blueprint' | 'turf'>('blueprint');
  const [showStudioToolbox, setShowStudioToolbox] = useState<boolean>(false);
  const [drillTimerSec, setDrillTimerSec] = useState<number>(0);
  const [drillTimerTotalSec, setDrillTimerTotalSec] = useState<number>(600);
  const [drillTimerRunning, setDrillTimerRunning] = useState<boolean>(false);
  const drillTimerTargetEndRef = React.useRef<number | null>(null);
  const lockScreenSupported = React.useMemo(() => isLockScreenTimerSupported(), []);

  // Edit/Add Form states
  const [formTitle, setFormTitle] = useState('');
  const [formCat, setFormCat] = useState('');
  const [formMins, setFormMins] = useState(10);
  const [formPlayers, setFormPlayers] = useState('Custom');
  const [formOverview, setFormOverview] = useState('');
  const [formCoachingNote, setFormCoachingNote] = useState('');
  const [formFieldView, setFormFieldView] = useState<FieldViewMode>('centre_square');
  const [formLengthM, setFormLengthM] = useState<number>(30);
  const [formWidthM, setFormWidthM] = useState<number>(20);
  const [formSteps, setFormSteps] = useState<[string, string][]>([['', '']]);
  const [formError, setFormError] = useState('');

  // AI-powered "paste drill notes" extraction state
  const [importRawText, setImportRawText] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState('');

  // Diagram Interactivity and AI Generation States
  const [isGeneratingDiagram, setIsGeneratingDiagram] = useState(false);
  const [diagramAiError, setDiagramAiError] = useState<string | null>(null);
  // Lets the coach hide the Drill Brief & Coaching Cues sidebar in the Studio view so the
  // tactical board/canvas can take the full width of the screen.
  const [isStudioSidebarCollapsed, setIsStudioSidebarCollapsed] = useState(false);
  const [newPlayerLabel, setNewPlayerLabel] = useState('');
  const [newPlayerKind, setNewPlayerKind] = useState<'own' | 'opp' | 'coach'>('own');
  const [arrowFrom, setArrowFrom] = useState('');
  const [arrowTo, setArrowTo] = useState('');
  const [arrowStyle, setArrowStyle] = useState<'pass' | 'run' | 'second_call' | 'rotation' | 'pressure' | 'ball'>('pass');
  const [selectedElementToRemove, setSelectedElementToRemove] = useState<string>('');
  // Which placement tool is armed on the field. When set, the next click on the canvas drops
  // that element exactly where the coach clicked, instead of the old behaviour where every new
  // player/cone landed dead-center on top of whatever was already there (which looked broken —
  // it silently stacked new elements invisibly on top of existing ones).
  const [activeFieldTool, setActiveFieldTool] = useState<'player' | 'cone' | 'ball' | null>(null);
  const [activeToolboxTab, setActiveToolboxTab] = useState<'player' | 'cone' | 'ball' | 'arrow' | 'remove'>('player');

  // AI provider selection
  const isClaudeEnabled = apiKeys?.claudeEnabled !== false;
  const isGeminiEnabled = apiKeys?.geminiEnabled !== false;
  const isOpenrouterEnabled = apiKeys?.openrouterEnabled !== false;

  const [aiProvider, setAiProvider] = useState<'claude' | 'gemini' | 'openrouter'>(() => {
    try {
      const saved = localStorage.getItem('iiq_ai_provider');
      if (saved === 'claude' || saved === 'gemini' || saved === 'openrouter') return saved;
    } catch (_e) {}
    return 'openrouter';
  });

  const handleSetAiProvider = (p: 'claude' | 'gemini' | 'openrouter') => {
    setAiProvider(p);
    try {
      localStorage.setItem('iiq_ai_provider', p);
    } catch (_e) {}
  };

  const activeDrill = drills.find((d) => d.id === trainingState.activeId) || drills[0] || null;

  // Staged diagram working copy to prevent auto-save background sync from overwriting active work
  const [workingDiagram, setWorkingDiagram] = useState<DiagramSpec>(() => {
    return activeDrill?.diagram || { players: [], cones: [], arrows: [], ballPositions: [] };
  });
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isSavingDiagram, setIsSavingDiagram] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);
  const lastActiveDrillIdRef = React.useRef<string | null>(activeDrill?.id || null);

  // Synchronize working copy ONLY when coach explicitly switches to a different drill
  useEffect(() => {
    if (activeDrill && activeDrill.id !== lastActiveDrillIdRef.current) {
      lastActiveDrillIdRef.current = activeDrill.id;
      // Check if there is an unsaved draft in localStorage for this drill
      try {
        const cachedDraft = localStorage.getItem(`iiq_draft_diagram_${activeDrill.id}`);
        if (cachedDraft) {
          const parsed = JSON.parse(cachedDraft);
          if (parsed && (parsed.players || parsed.cones)) {
            setWorkingDiagram(parsed);
            setHasUnsavedChanges(true);
            setSaveSuccessMsg(null);
            return;
          }
        }
      } catch (_e) {}

      setWorkingDiagram(activeDrill.diagram || { players: [], cones: [], arrows: [], ballPositions: [] });
      setHasUnsavedChanges(false);
      setSaveSuccessMsg(null);
    }
  }, [activeDrill?.id]);

  // Wall-clock accurate countdown timer for active drill block (syncs with iPhone Lock Screen & Apple Watch)
  useEffect(() => {
    if (!drillTimerRunning) return;
    if (drillTimerTargetEndRef.current === null && drillTimerSec > 0) {
      drillTimerTargetEndRef.current = computeTargetEndTimeMs(drillTimerSec);
    }

    const tick = () => {
      if (drillTimerTargetEndRef.current === null) return;
      const nextRemaining = computeRemainingSecondsFromTarget(drillTimerTargetEndRef.current);
      setDrillTimerSec(nextRemaining);
      if (nextRemaining <= 0) {
        drillTimerTargetEndRef.current = null;
        setDrillTimerRunning(false);
        void stopLockScreenTimer();
      }
    };

    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [drillTimerRunning]);

  // Listen to Pause/Play/Toggle/End commands from iPhone Lock Screen & Apple Watch
  useEffect(() => {
    if (drillTimerSec <= 0 && !drillTimerRunning) return;
    return addLockScreenTimerCommandListener((command) => {
      const drillTitle = activeDrill?.title || 'Drill Block';
      const subtitle = activeDrill?.cat || 'Tactical Studio';

      if (command === 'pause') {
        const rem =
          drillTimerTargetEndRef.current !== null
            ? computeRemainingSecondsFromTarget(drillTimerTargetEndRef.current)
            : drillTimerSec;
        drillTimerTargetEndRef.current = null;
        setDrillTimerSec(rem);
        setDrillTimerRunning(false);
        void updateLockScreenTimer({
          title: drillTitle,
          subtitle: formatLockScreenSubtitle(false, subtitle),
          totalSeconds: drillTimerTotalSec,
          remainingSeconds: rem,
          running: false,
        });
      } else if (command === 'play') {
        const rem = drillTimerSec > 0 ? drillTimerSec : drillTimerTotalSec;
        drillTimerTargetEndRef.current = computeTargetEndTimeMs(rem);
        setDrillTimerSec(rem);
        setDrillTimerRunning(true);
        void startLockScreenTimer({
          title: drillTitle,
          subtitle: formatLockScreenSubtitle(true, subtitle),
          totalSeconds: drillTimerTotalSec,
          remainingSeconds: rem,
          running: true,
        });
      } else if (command === 'toggle') {
        if (drillTimerRunning) {
          const rem =
            drillTimerTargetEndRef.current !== null
              ? computeRemainingSecondsFromTarget(drillTimerTargetEndRef.current)
              : drillTimerSec;
          drillTimerTargetEndRef.current = null;
          setDrillTimerSec(rem);
          setDrillTimerRunning(false);
          void updateLockScreenTimer({
            title: drillTitle,
            subtitle: formatLockScreenSubtitle(false, subtitle),
            totalSeconds: drillTimerTotalSec,
            remainingSeconds: rem,
            running: false,
          });
        } else {
          const rem = drillTimerSec > 0 ? drillTimerSec : drillTimerTotalSec;
          drillTimerTargetEndRef.current = computeTargetEndTimeMs(rem);
          setDrillTimerSec(rem);
          setDrillTimerRunning(true);
          void startLockScreenTimer({
            title: drillTitle,
            subtitle: formatLockScreenSubtitle(true, subtitle),
            totalSeconds: drillTimerTotalSec,
            remainingSeconds: rem,
            running: true,
          });
        }
      } else if (command === 'end') {
        drillTimerTargetEndRef.current = null;
        setDrillTimerRunning(false);
        setDrillTimerSec(0);
        void stopLockScreenTimer();
      }
    });
  }, [drillTimerRunning, drillTimerSec, drillTimerTotalSec, activeDrill?.title, activeDrill?.cat]);

  // Update working diagram locally and store draft in local storage without triggering cloud sync
  const handleUpdateDiagram = (newDiagram: DiagramSpec) => {
    setWorkingDiagram(newDiagram);
    setHasUnsavedChanges(true);
    setSaveSuccessMsg(null);
    if (activeDrill?.id) {
      try {
        localStorage.setItem(`iiq_draft_diagram_${activeDrill.id}`, JSON.stringify(newDiagram));
      } catch (_e) {}
    }
  };

  // Explicit coach save button: writes staged diagram into active drill and saves to cloud & local
  const handleSaveDiagram = () => {
    if (!activeDrill) return;
    setIsSavingDiagram(true);
    const diagramToSave: DiagramSpec = {
      ...workingDiagram,
      fieldView,
      dimensions: {
        fieldView,
        lengthM: drillLengthM,
        widthM: drillWidthM,
        showDimensionLines,
        scalePlayers
      }
    };
    const updated = drills.map((d) =>
      d.id === activeDrill.id ? { ...d, diagram: diagramToSave } : d
    );
    onUpdateDrills(updated);
    try {
      localStorage.setItem(`iiq_saved_diagram_${activeDrill.id}`, JSON.stringify(diagramToSave));
      localStorage.removeItem(`iiq_draft_diagram_${activeDrill.id}`);
    } catch (_e) {}

    const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setWorkingDiagram(diagramToSave);
    setHasUnsavedChanges(false);
    setLastSavedTime(nowStr);
    setSaveSuccessMsg(`Diagram saved to library and cloud at ${nowStr}!`);
    setTimeout(() => {
      setIsSavingDiagram(false);
      setSaveSuccessMsg(null);
    }, 3500);
  };

  // Revert staged diagram back to the saved drill version
  const handleRevertDiagram = () => {
    if (!activeDrill) return;
    try {
      localStorage.removeItem(`iiq_draft_diagram_${activeDrill.id}`);
    } catch (_e) {}
    setWorkingDiagram(activeDrill.diagram || { players: [], cones: [], arrows: [], ballPositions: [] });
    setHasUnsavedChanges(false);
    setSaveSuccessMsg('Restored last saved diagram');
    setTimeout(() => setSaveSuccessMsg(null), 2500);
  };

  const handleAddPlayer = (label: string, kind: 'own' | 'opp' | 'coach', pos?: { x: number; y: number }) => {
    if (!activeDrill) return;
    const currentDiagram = workingDiagram || { players: [], arrows: [], ballPositions: [] };
    const players = [...(currentDiagram.players || [])];

    let cleanLabel = label.trim().slice(0, 10).toUpperCase();
    if (!cleanLabel) {
      const labels = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      const existingLabels = new Set(players.map(p => p.label));
      cleanLabel = Array.from(labels).find(l => !existingLabels.has(l)) || 'P';
    }

    const fallbackX = 200 + (players.length % 5) * 130;
    const fallbackY = 140 + Math.floor(players.length / 5) * 100;

    players.push({
      label: cleanLabel,
      x: pos?.x ?? fallbackX,
      y: pos?.y ?? fallbackY,
      kind
    });

    handleUpdateDiagram({
      ...currentDiagram,
      players
    });
  };

  const handleAddCone = (pos?: { x: number; y: number }) => {
    if (!activeDrill) return;
    const currentDiagram = workingDiagram || { players: [], arrows: [], ballPositions: [] };
    const cones = [...(currentDiagram.cones || [])];
    const fallbackX = 250 + (cones.length % 5) * 110;
    const fallbackY = 380 - (cones.length % 3) * 60;
    cones.push({ x: pos?.x ?? fallbackX, y: pos?.y ?? fallbackY });

    handleUpdateDiagram({
      ...currentDiagram,
      cones
    });
  };

  const handlePlaceBall = (pos: { x: number; y: number }) => {
    if (!activeDrill) return;
    const currentDiagram = workingDiagram || { players: [], arrows: [], ballPositions: [] };
    const positions = [...(currentDiagram.ballPositions || [])];
    const idx = trainingState.step;
    while (positions.length <= idx) {
      positions.push({ x: 450, y: 260 });
    }
    positions[idx] = pos;
    handleUpdateDiagram({
      ...currentDiagram,
      ballPositions: positions
    });
  };

  // Single entry point the canvas calls when a placement tool is armed and the coach clicks
  // the field. Keeps the tool armed afterward so several elements can be dropped in a row —
  // press Escape or click the tool button again to stop placing.
  const handlePlaceElement = (tool: 'player' | 'cone' | 'ball', x: number, y: number) => {
    if (tool === 'player') {
      handleAddPlayer(newPlayerLabel, newPlayerKind, { x, y });
      setNewPlayerLabel('');
    } else if (tool === 'cone') {
      handleAddCone({ x, y });
    } else if (tool === 'ball') {
      handlePlaceBall({ x, y });
    }
  };

  useEffect(() => {
    if (!activeFieldTool) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveFieldTool(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeFieldTool]);


  const handleAddArrow = (fromLabel: string, toLabel: string, style: 'pass' | 'run' | 'second_call' | 'rotation' | 'pressure' | 'ball') => {
    if (!activeDrill) return;
    const currentDiagram = workingDiagram || { players: [], arrows: [], ballPositions: [] };

    let fromX = 250, fromY = 180;
    let toX = 650, toY = 380;

    const fromPlayer = currentDiagram.players?.find(p => p.label === fromLabel);
    if (fromPlayer) {
      fromX = fromPlayer.x;
      fromY = fromPlayer.y;
    } else if (fromLabel.startsWith('Cone ')) {
      const coneIdx = parseInt(fromLabel.replace('Cone ', ''), 10);
      const cone = currentDiagram.cones?.[coneIdx];
      if (cone) {
        fromX = cone.x;
        fromY = cone.y;
      }
    }

    const toPlayer = currentDiagram.players?.find(p => p.label === toLabel);
    if (toPlayer) {
      toX = toPlayer.x;
      toY = toPlayer.y;
    } else if (toLabel.startsWith('Cone ')) {
      const coneIdx = parseInt(toLabel.replace('Cone ', ''), 10);
      const cone = currentDiagram.cones?.[coneIdx];
      if (cone) {
        toX = cone.x;
        toY = cone.y;
      }
    }

    const path = `M ${fromX} ${fromY} L ${toX} ${toY}`;

    let color = '#38BDF8';
    if (style === 'pass') color = '#F59E0B';
    else if (style === 'second_call') color = '#A855F7';
    else if (style === 'rotation') color = '#84CC16';
    else if (style === 'pressure') color = '#EF4444';
    else if (style === 'ball') color = '#111827';

    const arrows = [...(currentDiagram.arrows || [])];
    arrows.push({
      path,
      color,
      dash: style === 'pass' ? '8 6' : style === 'ball' ? '1 6' : ''
    });

    handleUpdateDiagram({
      ...currentDiagram,
      arrows
    });
  };

  const handleRemovePlayer = (label: string) => {
    if (!activeDrill) return;
    const currentDiagram = workingDiagram || { players: [], arrows: [], ballPositions: [] };
    const players = (currentDiagram.players || []).filter(p => p.label !== label);
    handleUpdateDiagram({
      ...currentDiagram,
      players
    });
  };

  const handleRemoveCone = (index: number) => {
    if (!activeDrill) return;
    const currentDiagram = workingDiagram || { players: [], arrows: [], ballPositions: [] };
    const cones = (currentDiagram.cones || []).filter((_, i) => i !== index);
    handleUpdateDiagram({
      ...currentDiagram,
      cones
    });
  };

  const handleRemoveArrow = (index: number) => {
    if (!activeDrill) return;
    const currentDiagram = workingDiagram || { players: [], arrows: [], ballPositions: [] };
    const arrows = (currentDiagram.arrows || []).filter((_, i) => i !== index);
    handleUpdateDiagram({
      ...currentDiagram,
      arrows
    });
  };

  const handleRemoveLastAdded = () => {
    if (!activeDrill) return;
    const currentDiagram = workingDiagram || { players: [], arrows: [], ballPositions: [] };
    
    if (currentDiagram.arrows && currentDiagram.arrows.length > 0) {
      handleUpdateDiagram({
        ...currentDiagram,
        arrows: currentDiagram.arrows.slice(0, -1)
      });
      return;
    }
    if (currentDiagram.cones && currentDiagram.cones.length > 0) {
      handleUpdateDiagram({
        ...currentDiagram,
        cones: currentDiagram.cones.slice(0, -1)
      });
      return;
    }
    if (currentDiagram.players && currentDiagram.players.length > 0) {
      handleUpdateDiagram({
        ...currentDiagram,
        players: currentDiagram.players.slice(0, -1)
      });
      return;
    }
  };

  const handleRemoveElementCanvas = (type: 'player' | 'cone' | 'arrow', identifier: string | number) => {
    if (type === 'player') {
      handleRemovePlayer(String(identifier));
    } else if (type === 'cone') {
      handleRemoveCone(Number(identifier));
    } else if (type === 'arrow') {
      handleRemoveArrow(Number(identifier));
    }
  };

  const handleClearDiagram = () => {
    if (!activeDrill) return;
    handleUpdateDiagram({
      surface: 'aussie',
      fieldView: 'centre_square',
      cones: [],
      players: [
        { label: 'A', x: 250, y: 180 },
        { label: 'B', x: 650, y: 180 },
        { label: 'C', x: 450, y: 380 },
      ],
      arrows: [],
      ballPositions: [{ x: 250, y: 180 }, { x: 650, y: 180 }, { x: 450, y: 380 }]
    });
  };

  const handleGenerateAiDiagram = async () => {
    if (!activeDrill) return;
    setIsGeneratingDiagram(true);
    setDiagramAiError(null);

    const stepIndex = trainingState.step;
    const activeDrillSteps = activeDrill.steps || [];
    const activeStep = activeDrillSteps[stepIndex] || ['Step', 'Describe instruction.'];

    // Client-side fallback generator in case network/AI endpoint is blocked or slow
    const generateLocalTacticalDiagram = (): DiagramSpec => {
      const textContext = `${activeDrill.title || ''} ${activeStep[0] || ''} ${activeStep[1] || ''}`.toLowerCase();
      const isContest = textContext.includes('contest') || textContext.includes('1v1') || textContext.includes('pressure') || textContext.includes('tackle') || textContext.includes('opp');
      const isBoundary = textContext.includes('boundary') || textContext.includes('flank') || textContext.includes('wing');
      const isHandball = textContext.includes('handball') || textContext.includes('loop') || textContext.includes('quick');

      let players: Array<{ label: string; x: number; y: number; kind: 'own' | 'opp' | 'coach' }> = [
        { label: 'A', x: 260, y: 260, kind: 'own' },
        { label: 'B', x: 490, y: 190, kind: 'own' },
        { label: 'C', x: 630, y: 310, kind: 'own' },
      ];
      let arrows = [
        { path: 'M 260 260 L 490 190', color: '#F59E0B', dash: '8 6' },
        { path: 'M 490 190 L 630 310', color: '#38BDF8', dash: '' }
      ];
      let cones = [
        { x: 240, y: 260 },
        { x: 490, y: 160 },
        { x: 630, y: 340 }
      ];

      if (isBoundary) {
        players = [
          { label: 'HB', x: 220, y: 360, kind: 'own' },
          { label: 'LEAD', x: 460, y: 300, kind: 'own' },
          { label: 'HF', x: 640, y: 210, kind: 'own' },
          { label: 'DEF', x: 480, y: 280, kind: isContest ? 'opp' : 'own' }
        ];
        arrows = [
          { path: 'M 220 360 L 460 300', color: '#F59E0B', dash: '8 6' },
          { path: 'M 460 300 L 640 210', color: '#38BDF8', dash: '' }
        ];
      } else if (isHandball) {
        players = [
          { label: '1', x: 300, y: 260, kind: 'own' },
          { label: '2', x: 450, y: 170, kind: 'own' },
          { label: '3', x: 580, y: 260, kind: 'own' },
          { label: '4', x: 450, y: 350, kind: 'own' }
        ];
        arrows = [
          { path: 'M 300 260 L 450 170', color: '#F59E0B', dash: '6 4' },
          { path: 'M 450 170 L 580 260', color: '#F59E0B', dash: '6 4' },
          { path: 'M 580 260 L 450 350', color: '#84CC16', dash: '' }
        ];
      }

      const ballPositions = Array.from({ length: Math.max(activeDrillSteps.length, 1) }).map((_, idx) => {
        const p = players[idx % players.length] || { x: 450, y: 260 };
        return { x: p.x, y: p.y };
      });

      return {
        surface: 'aussie',
        fieldView: isBoundary ? 'half' : 'centre_square',
        cones,
        players,
        arrows,
        ballPositions
      };
    };

    try {
      let effectiveProvider = aiProvider;
      let effectiveKey = aiProvider === 'gemini'
        ? apiKeys?.geminiApiKey
        : (aiProvider === 'claude' ? apiKeys?.anthropicApiKey : apiKeys?.openrouterApiKey);

      if (aiProvider === 'openrouter' && !apiKeys?.openrouterApiKey) {
        effectiveProvider = 'gemini';
        effectiveKey = apiKeys?.geminiApiKey;
      }

      // Controller with 6 second timeout to prevent hanging UI
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6000);

      const res = await fetch('/api/generate-diagram', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          title: activeDrill.title,
          overview: activeDrill.overview,
          steps: activeDrill.steps,
          stepIndex,
          stepTitle: activeStep[0],
          stepContent: activeStep[1],
          existingDiagram: workingDiagram,
          provider: effectiveProvider,
          apiKeyOverride: effectiveKey,
          openrouterModel: apiKeys?.openrouterModel,
        }),
      }).finally(() => clearTimeout(timeoutId));

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.diagram && (data.diagram.players || data.diagram.arrows)) {
        handleUpdateDiagram(data.diagram);
        setDiagramAiError(null);
        setSaveSuccessMsg(`Step ${stepIndex + 1} tactical diagram created! Click "Save Diagram" to keep.`);
        setTimeout(() => setSaveSuccessMsg(null), 4000);
      } else {
        // Safe local generation fallback
        const fallback = generateLocalTacticalDiagram();
        handleUpdateDiagram(fallback);
        setDiagramAiError(null);
        setSaveSuccessMsg(`Step ${stepIndex + 1} tactical diagram generated! Click "Save Diagram" to keep.`);
        setTimeout(() => setSaveSuccessMsg(null), 4000);
      }
    } catch (err: any) {
      console.warn('AI tactical API fallback triggered:', err);
      const fallback = generateLocalTacticalDiagram();
      handleUpdateDiagram(fallback);
      setDiagramAiError(null);
      setSaveSuccessMsg(`Step ${stepIndex + 1} tactical diagram generated! Click "Save Diagram" to keep.`);
      setTimeout(() => setSaveSuccessMsg(null), 4000);
    } finally {
      setIsGeneratingDiagram(false);
    }
  };

  // Synchronize fieldView & dimensions whenever active drill changes
  useEffect(() => {
    if (activeDrill) {
      const dView =
        activeDrill.diagram?.fieldView ||
        activeDrill.diagram?.dimensions?.fieldView ||
        (activeDrill.id === 'drill-abc-loop' || activeDrill.id === 'five-person-diamond'
          ? 'centre_square'
          : 'centre_square');
      const dLength =
        activeDrill.diagram?.dimensions?.lengthM ||
        (activeDrill.id === 'drill-abc-loop' ? 30 : activeDrill.id === 'five-person-diamond' ? 25 : 35);
      const dWidth =
        activeDrill.diagram?.dimensions?.widthM ||
        (activeDrill.id === 'drill-abc-loop' ? 20 : activeDrill.id === 'five-person-diamond' ? 25 : 25);
      const dShowLines = activeDrill.diagram?.dimensions?.showDimensionLines ?? true;

      setFieldView(dView);
      setDrillLengthM(dLength);
      setDrillWidthM(dWidth);
      setShowDimensionLines(dShowLines);
    }
  }, [activeDrill?.id]);

  const categories = ['All', ...Array.from(new Set(drills.map((d) => d.cat || 'General')))];

  const filteredDrills = filterDrills(drills, {
    query: searchQuery,
    category: trainingState.filter,
  });

  const activePlan =
    trainingState.plans.find((p) => p.id === trainingState.activePlanId) ||
    trainingState.plans[0] ||
    null;

  const studioLibraryDrills = filterDrills(drills, {
    query: studioSearchQuery,
    category: studioLibCat,
  });

  const planSearchDrills = filterDrills(drills, {
    query: planDrillSearchQuery,
    category: planDrillCat,
  });

  const studioPlanDrills = activePlan
    ? activePlan.drills
        .map((id, planIdx) => {
          const found = drills.find((d) => d.id === id);
          return found ? { drill: found, planIdx } : null;
        })
        .filter((item): item is { drill: Drill; planIdx: number } => Boolean(item))
    : [];

  const studioPlanTotalMins = studioPlanDrills.reduce((sum, item) => sum + (item.drill.mins || 0), 0);

  const nextScheduledEvent = React.useMemo(() => {
    const todayStr = getTodayDateStr();
    return getUpcomingTrainingEvents(upcomingEvents, todayStr).upcoming[0] || null;
  }, [upcomingEvents]);

  const handleAdjustDrillMins = (drillId: string, delta: number) => {
    onUpdateDrills(
      drills.map((d) =>
        d.id === drillId
          ? { ...d, mins: Math.max(5, Math.min(60, (d.mins || 10) + delta)) }
          : d
      )
    );
  };

  const handleAddToPlanInStudio = (drillId: string) => {
    if (!activePlan) {
      const newPlanId = `tp-${Date.now()}`;
      onUpdateTrainingState({
        ...trainingState,
        plans: [...trainingState.plans, { id: newPlanId, name: 'Training Session 1', drills: [drillId] }],
        activePlanId: newPlanId,
      });
      return;
    }
    if (activePlan.drills.includes(drillId)) return;
    onUpdateTrainingState({
      ...trainingState,
      plans: trainingState.plans.map((p) =>
        p.id === activePlan.id ? { ...p, drills: [...p.drills, drillId] } : p
      ),
    });
  };

  const handleOpenAddDrill = () => {
    setEditingDrill(null);
    setFormTitle('');
    setFormCat('Handball');
    setFormMins(10);
    setFormPlayers('6 Players');
    setFormOverview('');
    setFormCoachingNote('');
    setFormFieldView('centre_square');
    setFormLengthM(30);
    setFormWidthM(20);
    setFormSteps([
      ['Setup', 'Position players at designated cone markers and explain rotation flow.'],
      ['Execution', 'Deliver first ball on coach call and maintain continuous rhythm.'],
      ['Reset & Review', 'Steady tempo and rotate positions through the stations.'],
    ]);
    setFormError('');
    handleOpenImportModal();
    setShowAddEditModal(true);
  };

  const handleOpenEditDrill = (drill: Drill) => {
    setEditingDrill(drill);
    setFormTitle(drill.title);
    setFormCat(drill.cat || 'General');
    setFormMins(drill.mins || 10);
    setFormPlayers(drill.players || 'Custom');
    setFormOverview(drill.overview || '');
    setFormCoachingNote(drill.coachingNote || '');
    setFormFieldView(drill.diagram?.fieldView || drill.diagram?.dimensions?.fieldView || 'centre_square');
    setFormLengthM(drill.diagram?.dimensions?.lengthM || 30);
    setFormWidthM(drill.diagram?.dimensions?.widthM || 20);
    setFormSteps(drill.steps && drill.steps.length > 0 ? [...drill.steps] : [['Step 1', '']]);
    setFormError('');
    handleOpenImportModal();
    setShowAddEditModal(true);
  };

  const handleStepChange = (index: number, fieldIndex: 0 | 1, value: string) => {
    const updated = [...formSteps];
    updated[index][fieldIndex] = value;
    setFormSteps(updated);
  };

  const handleOpenImportModal = () => {
    setImportRawText('');
    setImportError('');
  };

  // Heuristic rule-based fallback parser for structured coaching drill notes
  const parseDrillLocally = (raw: string) => {
    const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) return null;

    let title = '';
    let cat = 'Handball';
    let mins = 10;
    let players = '6 Players';
    let overview = '';
    let coachingNote = '';
    const steps: [string, string][] = [];

    // Category detection keywords
    const lowerRaw = raw.toLowerCase();
    if (lowerRaw.includes('kick')) cat = 'Kicking';
    else if (lowerRaw.includes('handball') || lowerRaw.includes('hands')) cat = 'Handball';
    else if (lowerRaw.includes('mark') || lowerRaw.includes('overhead')) cat = 'Marking';
    else if (lowerRaw.includes('tackle') || lowerRaw.includes('pressure')) cat = 'Tackling';
    else if (lowerRaw.includes('contest') || lowerRaw.includes('stoppage') || lowerRaw.includes('clearance')) cat = 'Contested Ball';
    else if (lowerRaw.includes('decision') || lowerRaw.includes('game sense') || lowerRaw.includes('match play')) cat = 'Game Sense';
    else if (lowerRaw.includes('fitness') || lowerRaw.includes('run') || lowerRaw.includes('shuttle')) cat = 'Fitness';

    // Parse lines
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const titleMatch = line.match(/^(?:drill\s*title|title|drill\s*name|name):\s*(.+)$/i);
      const catMatch = line.match(/^(?:category|cat|type):\s*(.+)$/i);
      const minsMatch = line.match(/(?:duration|time|mins?|minutes?):\s*(\d+)/i) || line.match(/(\d+)\s*(?:mins?|minutes?)\b/i);
      const playersMatch = line.match(/^(?:players?|numbers?|group(?:\s*size)?|setup):\s*(.+)$/i);
      const overviewMatch = line.match(/^(?:overview|objective|goal|purpose|description):\s*(.+)$/i);
      const coachingMatch = line.match(/^(?:coaching\s*(?:note|points?|cues?)|key\s*points?|note):\s*(.+)$/i);
      const stepMatch = line.match(/^(?:step\s*(\d+)|phase\s*(\d+)|(\d+)[.)])\s*[:-]?\s*(.+)$/i);

      if (titleMatch && !title) {
        title = titleMatch[1].trim();
      } else if (catMatch) {
        cat = catMatch[1].trim();
      } else if (playersMatch) {
        players = playersMatch[1].trim();
      } else if (overviewMatch && !overview) {
        overview = overviewMatch[1].trim();
      } else if (coachingMatch && !coachingNote) {
        coachingNote = coachingMatch[1].trim();
      } else if (minsMatch && mins === 10) {
        const val = parseInt(minsMatch[1], 10);
        if (val > 0) mins = val;
      } else if (stepMatch) {
        const stepNum = stepMatch[1] || stepMatch[2] || stepMatch[3];
        const stepBody = stepMatch[4].trim();
        const parts = stepBody.split(/[-–:]\s*/);
        if (parts.length > 1) {
          steps.push([parts[0].trim(), parts.slice(1).join(' - ').trim()]);
        } else {
          steps.push([`Step ${stepNum}`, stepBody]);
        }
      } else if (!title && i === 0 && !line.includes(':')) {
        title = line;
      } else if (!overview && !line.startsWith('-') && !line.startsWith('*') && line.length > 20 && !stepMatch) {
        overview = line;
      } else if (line.startsWith('-') || line.startsWith('•') || line.startsWith('*')) {
        const bulletText = line.replace(/^[-•*]\s*/, '').trim();
        steps.push([`Step ${steps.length + 1}`, bulletText]);
      }
    }

    if (!title) title = lines[0].replace(/^#+\s*/, '').slice(0, 40);
    if (steps.length === 0) {
      steps.push(['Setup', 'Position cones and assemble players into stations.']);
      steps.push(['Execution', 'Execute drill sequence at match intensity with continuous rotations.']);
    }

    return {
      title,
      cat,
      mins,
      players,
      overview: overview || 'High-tempo skill and tactical execution drill.',
      coachingNote,
      steps,
    };
  };

  const applyExtractedDrill = (extracted: any) => {
    setFormTitle(extracted.title || '');
    setFormCat(extracted.cat || 'Handball');
    setFormMins(Number(extracted.mins) > 0 ? Number(extracted.mins) : 10);
    setFormPlayers(extracted.players || '6 Players');
    setFormOverview(extracted.overview || '');
    setFormCoachingNote(extracted.coachingNote || '');
    setFormSteps(
      Array.isArray(extracted.steps) && extracted.steps.length > 0
        ? extracted.steps.map((s: any) => [String(s[0] || 'Step'), String(s[1] || '')])
        : [['Setup', 'Position markers and assemble players.']]
    );
    setFormError('');
  };

  const handleApplyLocalParse = () => {
    if (!importRawText.trim()) {
      setImportError('Paste some drill notes first.');
      return;
    }
    const parsed = parseDrillLocally(importRawText);
    if (parsed) {
      applyExtractedDrill(parsed);
      setImportError('');
    }
  };

  const handleAiExtractDrill = async (targetProvider?: 'claude' | 'gemini' | 'openrouter') => {
    if (!importRawText.trim()) {
      setImportError('Paste the drill notes you want to import first.');
      return;
    }
    setIsImporting(true);
    setImportError('');

    const providerToUse = targetProvider || aiProvider;
    if (targetProvider && targetProvider !== aiProvider) {
      handleSetAiProvider(targetProvider);
    }

    try {
      const res = await fetch('/api/import-drill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText: importRawText,
          provider: providerToUse,
          apiKeyOverride: providerToUse === 'gemini'
            ? apiKeys?.geminiApiKey
            : (providerToUse === 'claude' ? apiKeys?.anthropicApiKey : apiKeys?.openrouterApiKey),
          openrouterModel: apiKeys?.openrouterModel,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.drill) {
        let errMessage = data.details || data.error || 'Could not extract a drill from that text.';
        if (typeof errMessage === 'object') {
          try {
            errMessage = JSON.stringify(errMessage);
          } catch {
            errMessage = 'Server error occurred.';
          }
        }
        if (errMessage.includes('UNAUTHENTICATED') || errMessage.includes('401') || errMessage.includes('invalid authentication') || errMessage.includes('ACCESS_TOKEN_TYPE_UNSUPPORTED')) {
          errMessage = `API Key Authentication Error: The ${providerToUse === 'gemini' ? 'Gemini' : (providerToUse === 'claude' ? 'Claude' : 'OpenRouter')} API key is missing or invalid. Please check your API keys in Admin > Jarvis Settings or Secrets, or switch providers.`;
        }
        setImportError(errMessage);
        setIsImporting(false);
        return;
      }

      applyExtractedDrill(data.drill);
      setImportError('');
    } catch (err: any) {
      setImportError(err.message || 'Import request failed. Please try again.');
    } finally {
      setIsImporting(false);
    }
  };

  const handleAddStepRow = () => {
    setFormSteps([...formSteps, ['', '']]);
  };

  const handleRemoveStepRow = (index: number) => {
    if (formSteps.length <= 1) return;
    setFormSteps(formSteps.filter((_, i) => i !== index));
  };

  const handleSaveDrill = () => {
    if (!formTitle.trim()) {
      setFormError('Please enter a drill title.');
      return;
    }
    const cleanSteps = formSteps.map(([title, content]) => [
      title.trim() || 'Step',
      content.trim() || 'Describe this step.',
    ]) as [string, string][];

    let updatedList: Drill[];
    let drillId = '';

    if (editingDrill) {
      drillId = editingDrill.id;
      updatedList = drills.map((d) =>
        d.id === editingDrill.id
          ? {
              ...d,
              title: formTitle.trim(),
              cat: formCat.trim() || 'General',
              mins: Math.max(1, formMins),
              players: formPlayers.trim() || 'Custom',
              overview: formOverview.trim() || 'Overview',
              coachingNote: formCoachingNote.trim() || undefined,
              steps: cleanSteps,
              diagram: {
                ...(d.diagram || { players: [], arrows: [], ballPositions: [] }),
                fieldView: formFieldView,
                dimensions: {
                  lengthM: formLengthM,
                  widthM: formWidthM,
                  fieldView: formFieldView,
                  showDimensionLines: true,
                },
              },
            }
          : d
      );
    } else {
      drillId = `custom-${Date.now()}`;
      const newDrill: Drill = {
        id: drillId,
        title: formTitle.trim(),
        cat: formCat.trim() || 'General',
        mins: Math.max(1, formMins),
        players: formPlayers.trim() || 'Custom',
        overview: formOverview.trim() || 'Overview',
        coachingNote: formCoachingNote.trim() || undefined,
        steps: cleanSteps,
        diagram: {
          surface: 'aussie',
          fieldView: formFieldView,
          dimensions: {
            lengthM: formLengthM,
            widthM: formWidthM,
            fieldView: formFieldView,
            showDimensionLines: true,
          },
          players: [
            { label: 'A', x: 250, y: 180 },
            { label: 'B', x: 650, y: 180 },
            { label: 'C', x: 450, y: 380 },
          ],
          arrows: [{ path: 'M 250 180 L 650 180 L 450 380 Z', color: '#F59E0B' }],
          ballPositions: [{ x: 250, y: 180 }, { x: 650, y: 180 }, { x: 450, y: 380 }],
        },
      };
      updatedList = [...drills, newDrill];
    }

    setIsSavingDrill(true);
    onUpdateDrills(updatedList);

    setFieldView(formFieldView);
    setDrillLengthM(formLengthM);
    setDrillWidthM(formWidthM);

    onUpdateTrainingState({
      ...trainingState,
      view: 'viewer',
      activeId: drillId,
      step: 0,
    });

    setIsSavingDrill(false);
    setIsDrillSaved(true);
    setTimeout(() => {
      setShowAddEditModal(false);
      setIsDrillSaved(false);
    }, 350);
  };

  const handleDeleteDrill = (drillId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm('Are you sure you want to delete this drill?')) return;
    const updated = drills.filter((d) => d.id !== drillId);
    onUpdateDrills(updated);

    const updatedPlans = trainingState.plans.map((p) => ({
      ...p,
      drills: p.drills.filter((id) => id !== drillId),
    }));

    let nextActiveId = trainingState.activeId;
    let nextView = trainingState.view;
    if (trainingState.activeId === drillId) {
      const remaining = updated[0];
      nextActiveId = remaining ? remaining.id : '';
      nextView = 'library';
    }

    onUpdateTrainingState({
      ...trainingState,
      view: nextView,
      activeId: nextActiveId,
      plans: updatedPlans,
    });
  };

  const handleAddToPlan = (drillId: string, opts?: { stayInCurrentView?: boolean }) => {
    const targetPlanId = activePlan?.id || trainingState.activePlanId;
    if (!targetPlanId) {
      const newPlanId = `tp-${Date.now()}`;
      const newPlans = [
        ...trainingState.plans,
        { id: newPlanId, name: 'Training Session 1', drills: [drillId] },
      ];
      onUpdateTrainingState({
        ...trainingState,
        plans: newPlans,
        activePlanId: newPlanId,
        view: opts?.stayInCurrentView ? trainingState.view : 'plans',
      });
      return;
    }

    const updatedPlans = addDrillToPlanList(trainingState.plans, targetPlanId, drillId);
    onUpdateTrainingState({
      ...trainingState,
      plans: updatedPlans,
      activePlanId: targetPlanId,
      view: opts?.stayInCurrentView ? trainingState.view : 'plans',
    });
  };

  const handleToggleDrillInActivePlan = (drillId: string) => {
    const targetPlan = activePlan;
    if (!targetPlan) {
      handleAddToPlan(drillId, { stayInCurrentView: true });
      return;
    }
    const existingIndex = targetPlan.drills.indexOf(drillId);
    const updatedPlans =
      existingIndex >= 0
        ? removeDrillAtIndexFromPlanList(trainingState.plans, targetPlan.id, existingIndex)
        : addDrillToPlanList(trainingState.plans, targetPlan.id, drillId);
    onUpdateTrainingState({
      ...trainingState,
      plans: updatedPlans,
      activePlanId: targetPlan.id,
    });
  };

  const handleRemoveFromPlan = (index: number) => {
    const targetPlanId = activePlan?.id || trainingState.activePlanId;
    if (!targetPlanId) return;
    const updatedPlans = removeDrillAtIndexFromPlanList(
      trainingState.plans,
      targetPlanId,
      index
    );
    onUpdateTrainingState({
      ...trainingState,
      plans: updatedPlans,
    });
  };

  const handleMoveDrillInPlan = (fromIndex: number, toIndex: number) => {
    const targetPlanId = activePlan?.id || trainingState.activePlanId;
    if (!targetPlanId) return;
    const updatedPlans = reorderDrillInPlanList(
      trainingState.plans,
      targetPlanId,
      fromIndex,
      toIndex
    );
    onUpdateTrainingState({
      ...trainingState,
      plans: updatedPlans,
    });
  };

  const handleStartRenamePlan = (plan: { id: string; name: string }, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setEditingPlanId(plan.id);
    setEditingPlanNameInput(plan.name);
  };

  const handleConfirmRenamePlan = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!editingPlanId) return;
    const updatedPlans = renamePlanInList(
      trainingState.plans,
      editingPlanId,
      editingPlanNameInput
    );
    onUpdateTrainingState({
      ...trainingState,
      plans: updatedPlans,
    });
    setEditingPlanId(null);
    setEditingPlanNameInput('');
  };

  const handleCreatePlan = () => {
    setNewPlanNameInput(`Session Plan ${trainingState.plans.length + 1}`);
    setIsCreatingPlanInline(true);
  };

  const handleConfirmCreatePlan = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = newPlanNameInput.trim();
    if (!trimmed) return;
    const newPlanId = `tp-${Date.now()}`;
    const newPlans = [
      ...trainingState.plans,
      { id: newPlanId, name: trimmed, drills: [] },
    ];
    onUpdateTrainingState({
      ...trainingState,
      plans: newPlans,
      activePlanId: newPlanId,
      view: 'plans',
    });
    setIsCreatingPlanInline(false);
    setNewPlanNameInput('');
  };

  const handleDeletePlan = (planId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm('Are you sure you want to delete this plan?')) return;
    const updated = trainingState.plans.filter((p) => p.id !== planId);
    const nextActivePlanId =
      trainingState.activePlanId === planId
        ? updated[0]
          ? updated[0].id
          : null
        : trainingState.activePlanId;

    onUpdateTrainingState({
      ...trainingState,
      plans: updated,
      activePlanId: nextActivePlanId,
    });
  };

  const activeDrillSteps = activeDrill?.steps || [];
  const currentStep = activeDrillSteps[trainingState.step] || activeDrillSteps[0] || ['Step', ''];

  const handleRegenerateTeamDrills = () => {
    const merged = mergeRegeneratedTeamDrills(drills);
    onUpdateDrills(merged);
    if (!merged.some((d) => d.id === trainingState.activeId)) {
      onUpdateTrainingState({
        ...trainingState,
        activeId: merged[0]?.id || '',
        step: 0,
      });
    }
    setRegeneratedBanner(true);
    window.setTimeout(() => setRegeneratedBanner(false), 3200);
  };

  const switchIphoneToPlan = () => {
    onUpdateTrainingState({ ...trainingState, view: 'plans' });
    if (onRequestIphonePlan) {
      onRequestIphonePlan();
    } else {
      setInternalIphoneMode('plan');
    }
  };

  const switchIphoneToLive = (ctx?: {
    category?: LiveActivityCategory;
    drillId?: string;
    planId?: string;
  }) => {
    if (ctx) {
      setLiveRecorderContext(ctx);
    }
    if (onBackToIphoneLive) {
      onBackToIphoneLive();
    } else {
      setInternalIphoneMode('live');
    }
  };

  const isIphonePlanView = effectiveIphoneMode === 'plan';

  return (
    <div
      id="training-section"
      className={effectiveIphoneMode === 'live' ? 'text-slate-900' : 'space-y-6 text-slate-900'}
    >
      {effectiveIphoneMode !== 'live' && (
        <>
          {/* Contextual Header: iPhone Plan Update bar vs Unified Desktop/iPad Toolbar */}
      {isIphonePlanView ? (
        <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3.5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => switchIphoneToLive()}
              className="flex items-center gap-1.5 px-3.5 min-h-[42px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition cursor-pointer whitespace-nowrap shadow-xs"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Live Recording</span>
            </button>

            <div className="flex items-center gap-2 shrink-0">
              {iphoneHeaderSlot}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
                iPhone Plan Editor
              </div>
              <h2 className="text-lg font-black text-slate-900 tracking-tight truncate">
                {trainingState.view === 'library'
                  ? 'Add Drills to Plan'
                  : trainingState.view === 'running'
                  ? 'Running Shuttles & Intervals'
                  : 'Update Session Plan'}
              </h2>
            </div>

            <div className="flex items-center gap-1 bg-slate-100 border border-slate-200 p-1 rounded-xl shrink-0">
              <button
                type="button"
                onClick={() => onUpdateTrainingState({ ...trainingState, view: 'plans' })}
                className={`px-3 min-h-[36px] rounded-lg text-xs font-black transition cursor-pointer whitespace-nowrap ${
                  trainingState.view === 'plans'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-700 hover:bg-white/70'
                }`}
              >
                Plans
              </button>
              <button
                type="button"
                onClick={() => onUpdateTrainingState({ ...trainingState, view: 'running' })}
                className={`px-3 min-h-[36px] rounded-lg text-xs font-black transition cursor-pointer whitespace-nowrap ${
                  trainingState.view === 'running'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-700 hover:bg-white/70'
                }`}
              >
                Running
              </button>
              <button
                type="button"
                onClick={() => onUpdateTrainingState({ ...trainingState, view: 'library' })}
                className={`px-3 min-h-[36px] rounded-lg text-xs font-black transition cursor-pointer whitespace-nowrap ${
                  trainingState.view === 'library'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-700 hover:bg-white/70'
                }`}
              >
                Drills ({drills.length})
              </button>
            </div>
          </div>
        </div>
      ) : embeddedInPortal ? (
        <div className="bg-white rounded-2xl border border-slate-200 px-5 py-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-indigo-700">
              <span>
                {trainingState.view === 'plans'
                  ? 'Session Plans'
                  : trainingState.view === 'running'
                  ? 'Running & Interval Shuttles'
                  : trainingState.view === 'strength'
                  ? 'Girls U/12–U/16 Athletic Program'
                  : trainingState.view === 'timeline'
                  ? 'Weekly Microcycle & 6-Week Curve'
                  : trainingState.view === 'viewer'
                  ? 'Tactical Pitch Blueprint'
                  : 'Team Drill Catalog'}
              </span>
              <span className="text-slate-300">·</span>
              <span className="font-mono tabular-nums text-slate-500">
                {drills.length} Drills
              </span>
              {resolvedTrainingLogs.length > 0 && (
                <>
                  <span className="text-slate-300">·</span>
                  <span className="font-mono tabular-nums text-emerald-700">
                    {resolvedTrainingLogs.length} Field Logs
                  </span>
                </>
              )}
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight truncate mt-0.5">
              {trainingState.view === 'plans'
                ? 'Training & Session Plans'
                : trainingState.view === 'running'
                ? 'Running Shuttles & Custom Watch Intervals'
                : trainingState.view === 'strength'
                ? 'Speed, Vertical Leap & AFL Plyometrics'
                : trainingState.view === 'timeline'
                ? 'Girls Weekly Training Plan Timeline'
                : trainingState.view === 'viewer'
                ? activeDrill?.title
                : 'Football Drill Library'}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {trainingState.view === 'viewer' && (
              <button
                type="button"
                onClick={() => onUpdateTrainingState({ ...trainingState, view: 'library' })}
                className="flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-black transition cursor-pointer whitespace-nowrap"
              >
                <Library className="w-3.5 h-3.5" />
                <span>All Drills ({drills.length})</span>
              </button>
            )}
            {trainingState.view === 'library' && (
              <button
                type="button"
                onClick={handleRegenerateTeamDrills}
                className="flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-black transition cursor-pointer whitespace-nowrap"
                title="Refresh built-in team drills to the latest tactical blueprints while keeping custom drills"
              >
                <RefreshCw className="w-3.5 h-3.5 text-indigo-600" />
                <span>{regeneratedBanner ? 'Team Drills Updated' : 'Regenerate Team Drills'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setLiveRecorderContext(undefined);
                setShowLiveRecorder(true);
              }}
              className="flex items-center gap-1.5 px-4 min-h-[40px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition cursor-pointer whitespace-nowrap shadow-xs"
            >
              <Timer className="w-4 h-4" />
              <span>Live Training</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 px-5 py-4 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-indigo-700">
              <span>
                {trainingState.view === 'plans'
                  ? 'Session Plans'
                  : trainingState.view === 'running'
                  ? 'Running & Interval Shuttles'
                  : trainingState.view === 'strength'
                  ? 'Girls U/12–U/16 Athletic Program'
                  : trainingState.view === 'timeline'
                  ? 'Weekly Microcycle & 6-Week Curve'
                  : trainingState.view === 'viewer'
                  ? 'Tactical Pitch Blueprint'
                  : 'Team Drill Catalog'}
              </span>
              <span className="text-slate-300">·</span>
              <span className="font-mono tabular-nums text-slate-500">
                {drills.length} Drills
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight truncate mt-0.5">
              {trainingState.view === 'plans'
                ? 'Training & Session Plans'
                : trainingState.view === 'running'
                ? 'Running Shuttles & Custom Watch Intervals'
                : trainingState.view === 'strength'
                ? 'Speed, Vertical Leap & AFL Plyometrics'
                : trainingState.view === 'timeline'
                ? 'Girls Weekly Training Plan Timeline'
                : trainingState.view === 'viewer'
                ? activeDrill?.title
                : 'Football Drill Library'}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Segmented Mode Tabs matching Training Portal */}
            <div className="flex items-center gap-1 bg-slate-100 border border-slate-200 p-1 rounded-xl overflow-x-auto scrollbar-none">
              <button
                type="button"
                onClick={() => onUpdateTrainingState({ ...trainingState, view: 'viewer' })}
                className={`flex items-center gap-1.5 px-3 min-h-[36px] rounded-lg text-xs font-extrabold transition cursor-pointer whitespace-nowrap shrink-0 ${
                  trainingState.view === 'viewer'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-950 hover:bg-white/70'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Studio</span>
              </button>

              <button
                type="button"
                onClick={() => onUpdateTrainingState({ ...trainingState, view: 'library' })}
                className={`flex items-center gap-1.5 px-3 min-h-[36px] rounded-lg text-xs font-extrabold transition cursor-pointer whitespace-nowrap shrink-0 ${
                  trainingState.view === 'library'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-950 hover:bg-white/70'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Drills ({drills.length})</span>
              </button>

              <button
                type="button"
                onClick={() => onUpdateTrainingState({ ...trainingState, view: 'plans' })}
                className={`flex items-center gap-1.5 px-3 min-h-[36px] rounded-lg text-xs font-extrabold transition cursor-pointer whitespace-nowrap shrink-0 ${
                  trainingState.view === 'plans'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-950 hover:bg-white/70'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Plans</span>
              </button>

              <button
                type="button"
                onClick={() => onUpdateTrainingState({ ...trainingState, view: 'running' })}
                className={`flex items-center gap-1.5 px-3 min-h-[36px] rounded-lg text-xs font-extrabold transition cursor-pointer whitespace-nowrap shrink-0 ${
                  trainingState.view === 'running'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-950 hover:bg-white/70'
                }`}
              >
                <Footprints className="w-3.5 h-3.5" />
                <span>Running</span>
              </button>

              <button
                type="button"
                onClick={() => onUpdateTrainingState({ ...trainingState, view: 'strength' })}
                className={`flex items-center gap-1.5 px-3 min-h-[36px] rounded-lg text-xs font-extrabold transition cursor-pointer whitespace-nowrap shrink-0 ${
                  trainingState.view === 'strength'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-950 hover:bg-white/70'
                }`}
              >
                <Dumbbell className="w-3.5 h-3.5" />
                <span>Strength</span>
              </button>

              <button
                type="button"
                onClick={() => onUpdateTrainingState({ ...trainingState, view: 'timeline' })}
                className={`flex items-center gap-1.5 px-3 min-h-[36px] rounded-lg text-xs font-extrabold transition cursor-pointer whitespace-nowrap shrink-0 ${
                  trainingState.view === 'timeline'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-950 hover:bg-white/70'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>Timeline</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setLiveRecorderContext(undefined);
                setShowLiveRecorder(true);
              }}
              className="flex items-center gap-1.5 px-4 min-h-[40px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition cursor-pointer whitespace-nowrap shadow-xs"
            >
              <Timer className="w-4 h-4" />
              <span>Live Training</span>
            </button>
          </div>
        </div>
      )}

      {/* VIEW 1: DRILL LIBRARY */}
      {trainingState.view === 'library' && (
        <div className="space-y-5">
          {/* Controls Bar: Search, Category Filters, Target Plan Switcher & Create */}
          <div className="bg-white p-4 sm:p-5 rounded-3xl border border-[var(--line)] shadow-sm space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              {/* Search Input */}
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search drills, categories, solo work, or notes..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && searchQuery) {
                      setSearchQuery('');
                    }
                  }}
                  aria-label="Search drills"
                  className="w-full pl-10 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400 focus:bg-white transition"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear drill search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Active Plan Target Switcher (so coaches know which plan receives added drills) */}
              <div className="flex items-center gap-2 flex-wrap shrink-0">
                <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-2xl px-3 py-1.5">
                  <span className="text-[11px] font-bold text-slate-500 whitespace-nowrap">Adding to:</span>
                  <select
                    value={activePlan?.id || ''}
                    onChange={(e) =>
                      onUpdateTrainingState({
                        ...trainingState,
                        activePlanId: e.target.value || null,
                      })
                    }
                    aria-label="Select target plan for adding drills"
                    className="bg-transparent text-xs font-black text-slate-900 outline-none cursor-pointer max-w-[170px]"
                  >
                    {trainingState.plans.length === 0 ? (
                      <option value="">New Training Session</option>
                    ) : (
                      trainingState.plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.drills.length})
                        </option>
                      ))
                    )}
                  </select>
                  {activePlan && (
                    <button
                      type="button"
                      onClick={() => onUpdateTrainingState({ ...trainingState, view: 'plans' })}
                      className="text-[11px] font-black text-emerald-700 hover:text-emerald-800 px-2 py-0.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 transition cursor-pointer whitespace-nowrap"
                    >
                      Edit Plan
                    </button>
                  )}
                </div>

                {!embeddedInPortal && (
                  <button
                    type="button"
                    onClick={handleRegenerateTeamDrills}
                    className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-black text-xs rounded-2xl transition cursor-pointer whitespace-nowrap"
                    title="Refresh built-in team drills while preserving custom drills"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-indigo-600" />
                    <span>{regeneratedBanner ? 'Updated!' : 'Regenerate'}</span>
                  </button>
                )}

                <button
                  onClick={handleOpenAddDrill}
                  className="flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs rounded-2xl shadow-sm transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Drill</span>
                </button>
              </div>
            </div>

            {/* Category Filter Chips + Match Counter */}
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 scrollbar-none">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => onUpdateTrainingState({ ...trainingState, filter: cat })}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black whitespace-nowrap shrink-0 transition cursor-pointer ${
                      trainingState.filter === cat
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <span className="text-[11px] font-mono tabular-nums font-bold text-slate-500 shrink-0 hidden sm:inline">
                {filteredDrills.length} of {drills.length} drills
              </span>
            </div>
          </div>

          {/* Drills Grid */}
          {filteredDrills.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-3 shadow-xs">
              <Search className="w-8 h-8 text-slate-400 mx-auto" />
              <div>
                <h3 className="text-sm font-black text-slate-900">No drills match your search</h3>
                <p className="text-xs text-slate-600 font-medium mt-1">
                  Try another keyword (like &ldquo;t-drill&rdquo;, &ldquo;kicking&rdquo;, or &ldquo;solo&rdquo;) or reset category filters.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  onUpdateTrainingState({ ...trainingState, filter: 'All' });
                }}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black transition cursor-pointer"
              >
                Clear Search &amp; Filters
              </button>
            </div>
          ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {filteredDrills.map((drill) => {
              const dView = drill.diagram?.fieldView || drill.diagram?.dimensions?.fieldView || 'centre_square';
              const dLen = drill.diagram?.dimensions?.lengthM || 30;
              const dWid = drill.diagram?.dimensions?.widthM || 20;

              return (
                <div
                  key={drill.id}
                  className="bg-white rounded-3xl border border-[var(--line)] overflow-hidden shadow-sm hover:shadow-md transition-all flex flex-col group"
                >
                  {/* Miniature Animated Blueprint SVG Preview */}
                  <div
                    onClick={() => {
                      if (isIphonePlanView) {
                        switchIphoneToLive({ category: 'drill', drillId: drill.id });
                      } else {
                        onUpdateTrainingState({
                          ...trainingState,
                          view: 'viewer',
                          activeId: drill.id,
                          step: 0,
                        });
                      }
                    }}
                    className="h-48 bg-[#0B1324] relative cursor-pointer overflow-hidden border-b border-slate-800"
                  >
                    <TrainingDiagramCanvas
                      drill={drill}
                      stepIndex={0}
                      isPaused={false}
                      animSpeed={1}
                      isThumbnail={true}
                      fieldView={dView}
                      lengthM={dLen}
                      widthM={dWid}
                      showDimensionLines={false}
                      scalePlayers={false}
                      boardTheme={boardTheme}
                    />
                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition flex items-center justify-center">
                      <span className="opacity-0 group-hover:opacity-100 transition duration-200 px-3 py-1.5 bg-slate-900/95 text-sky-400 border border-slate-700 text-xs font-black rounded-xl shadow-lg flex items-center gap-1.5">
                        <Play className="w-3.5 h-3.5 fill-sky-400" />
                        <span>{isIphonePlanView ? 'Log Drill Live' : 'Launch Blueprint Studio'}</span>
                      </span>
                    </div>
                  </div>

                  {/* Card Content Body */}
                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5 text-[11px] font-bold text-slate-500">
                        <span className="uppercase tracking-wider text-indigo-700 font-black">
                          {drill.cat}
                        </span>
                        <span className="font-mono tabular-nums">
                          {drill.mins}m · {drill.players}
                        </span>
                      </div>

                      <h3 className="text-base font-black text-slate-900 leading-snug mb-2 group-hover:text-indigo-700 transition">
                        {drill.title}
                      </h3>

                      <p className="text-xs text-slate-600 font-medium leading-relaxed line-clamp-2 mb-3">
                        {drill.overview}
                      </p>

                      {drill.coachingNote && (
                        <div className="p-2.5 bg-sky-50 border border-sky-200/80 rounded-xl mb-4 text-[11px] font-semibold text-sky-950 leading-snug line-clamp-2">
                          {drill.coachingNote}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-100">
                      <button
                        onClick={() => {
                          if (isIphonePlanView) {
                            switchIphoneToLive({ category: 'drill', drillId: drill.id });
                          } else {
                            onUpdateTrainingState({
                              ...trainingState,
                              view: 'viewer',
                              activeId: drill.id,
                              step: 0,
                            });
                          }
                        }}
                        className={`flex items-center justify-center gap-1.5 py-2.5 text-xs font-black rounded-xl transition shadow-xs cursor-pointer ${
                          isIphonePlanView
                            ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                            : 'text-white bg-slate-900 hover:bg-slate-800'
                        }`}
                      >
                        {isIphonePlanView ? (
                          <>
                            <Timer className="w-3.5 h-3.5" />
                            <span>Log Drill</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>Open Studio</span>
                          </>
                        )}
                      </button>
                      {(() => {
                        const isInActivePlan = Boolean(activePlan?.drills.includes(drill.id));
                        return (
                          <button
                            type="button"
                            onClick={() => handleToggleDrillInActivePlan(drill.id)}
                            className={`flex items-center justify-center gap-1.5 py-2.5 text-xs font-black rounded-xl transition cursor-pointer ${
                              isInActivePlan
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                                : 'text-slate-700 bg-slate-100 hover:bg-slate-200'
                            }`}
                            title={
                              activePlan
                                ? isInActivePlan
                                  ? `In ${activePlan.name} (click to remove)`
                                  : `Add to ${activePlan.name}`
                                : 'Create plan & add drill'
                            }
                          >
                            {isInActivePlan ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-700" />
                                <span>In Plan</span>
                              </>
                            ) : (
                              <>
                                <Plus className="w-3.5 h-3.5" />
                                <span>Add to Plan</span>
                              </>
                            )}
                          </button>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          )}
        </div>
      )}

      {/* VIEW 2: INTERACTIVE DRILL STUDIO (VIEWER) - 3-Pane Desktop Studio & Plan Builder */}
      {trainingState.view === 'viewer' && activeDrill && (
        <div className="space-y-6">
          <div
            className={`grid grid-cols-1 gap-5 items-start ${
              isStudioSidebarCollapsed ? 'xl:grid-cols-1' : 'xl:grid-cols-12'
            }`}
          >
            {/* LEFT PANE (3 cols on xl): Quick Drill Library */}
            {!isStudioSidebarCollapsed && (
              <aside className="xl:col-span-3 bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden hidden xl:flex flex-col">
                <div className="px-4 py-3.5 bg-slate-50/90 border-b border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
                        Drill Library
                      </h3>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500 font-bold">
                        {studioLibraryDrills.length} of {drills.length} drills
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleOpenAddDrill}
                      className="px-2.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-black flex items-center gap-1 cursor-pointer transition whitespace-nowrap"
                    >
                      <Plus className="w-3 h-3" />
                      <span>New</span>
                    </button>
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={studioSearchQuery}
                      onChange={(e) => setStudioSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape' && studioSearchQuery) {
                          setStudioSearchQuery('');
                        }
                      }}
                      placeholder="Search drills in Studio..."
                      aria-label="Search drills in Studio"
                      className="w-full pl-8 pr-8 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition"
                    />
                    {studioSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setStudioSearchQuery('')}
                        aria-label="Clear Studio drill search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {categories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setStudioLibCat(cat)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                          studioLibCat === cat
                            ? 'bg-slate-900 text-white'
                            : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
                  {studioLibraryDrills.length === 0 ? (
                    <div className="px-4 py-8 text-center space-y-2">
                      <p className="text-xs font-bold text-slate-600">No drills match &ldquo;{studioSearchQuery || studioLibCat}&rdquo;</p>
                      <button
                        type="button"
                        onClick={() => {
                          setStudioSearchQuery('');
                          setStudioLibCat('All');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-black cursor-pointer transition"
                      >
                        Show all drills
                      </button>
                    </div>
                  ) : (
                    studioLibraryDrills.map((d) => {
                      const isSelected = d.id === activeDrill.id;
                      const isInPlan = Boolean(activePlan?.drills.includes(d.id));
                      return (
                        <div
                          key={d.id}
                          className={`flex items-center gap-1.5 px-3 py-2.5 transition ${
                            isSelected
                              ? 'bg-emerald-50 border-l-4 border-emerald-600'
                              : 'hover:bg-slate-50'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateTrainingState({
                                ...trainingState,
                                activeId: d.id,
                                step: 0,
                              })
                            }
                            className="flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-slate-900 truncate">
                                {d.title}
                              </span>
                              <span className="text-xs font-mono tabular-nums font-bold text-slate-600 shrink-0">
                                {d.mins}m
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                              {d.cat} · {d.players}
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleDrillInActivePlan(d.id)}
                            title={
                              activePlan
                                ? isInPlan
                                  ? `In ${activePlan.name} (click to remove)`
                                  : `Add to ${activePlan.name}`
                                : 'Add to Plan'
                            }
                            aria-label={isInPlan ? `Remove ${d.title} from plan` : `Add ${d.title} to plan`}
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition cursor-pointer ${
                              isInPlan
                                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            {isInPlan ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </aside>
            )}

            {/* CENTER PANE (6 cols on xl): Dark Blueprint Pitch Stage + Stepper + Coaching Details */}
            <div className={isStudioSidebarCollapsed ? 'space-y-4' : 'xl:col-span-6 space-y-4'}>
              <div className="bg-[#0B1324] rounded-3xl border border-slate-800 overflow-hidden shadow-lg">
                {/* Stage Header Bar (matches StrengthMovementDiagram) */}
                <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-sky-400 whitespace-nowrap">
                      Tactical Pitch Stage
                    </span>
                    <span className="text-slate-600">·</span>
                    <span className="text-xs font-bold text-slate-200 truncate">
                      Step {trainingState.step + 1}: {currentStep[0]}
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span className="text-[11px] font-mono tabular-nums text-amber-300 font-semibold whitespace-nowrap">
                      {drillLengthM}m × {drillWidthM}m
                    </span>

                    {/* Blueprint / Turf Surface Switcher */}
                    <div className="flex items-center bg-slate-950 p-0.5 rounded-lg border border-slate-800">
                      <button
                        type="button"
                        onClick={() => setBoardTheme('blueprint')}
                        className={`px-2 py-1 text-[11px] font-black rounded-md transition cursor-pointer whitespace-nowrap ${
                          boardTheme === 'blueprint'
                            ? 'bg-sky-500 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Blueprint
                      </button>
                      <button
                        type="button"
                        onClick={() => setBoardTheme('turf')}
                        className={`px-2 py-1 text-[11px] font-black rounded-md transition cursor-pointer whitespace-nowrap ${
                          boardTheme === 'turf'
                            ? 'bg-emerald-500 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Turf
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsStudioSidebarCollapsed((prev) => !prev)}
                      className="hidden md:flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-slate-300 bg-slate-800 hover:bg-slate-700 rounded-lg transition cursor-pointer whitespace-nowrap"
                    >
                      {isStudioSidebarCollapsed ? (
                        <>
                          <ChevronLeft className="w-3.5 h-3.5" />
                          <span>Show Brief</span>
                        </>
                      ) : (
                        <>
                          <ChevronRight className="w-3.5 h-3.5" />
                          <span>Expand</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Main Pitch SVG Canvas */}
                <div
                  className={`w-full relative aspect-[900/520] max-h-[580px] flex items-center justify-center ${
                    boardTheme === 'blueprint' ? 'bg-[#0B1324]' : 'bg-[#1A3418]'
                  }`}
                >
                  {activeFieldTool && (
                    <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 bg-slate-900/95 text-white text-xs font-black px-3 py-1.5 rounded-full shadow-lg border border-sky-500/40">
                      <span className="flex items-center gap-1.5">
                        {activeFieldTool === 'player' && 'Click field to place player'}
                        {activeFieldTool === 'cone' && 'Click field to place cone'}
                        {activeFieldTool === 'ball' && (
                          <>
                            <AflBallIcon className="w-4 h-3 shrink-0" />
                            <span>Click field to place ball for Step {trainingState.step + 1}</span>
                          </>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveFieldTool(null)}
                        className="p-0.5 hover:bg-white/20 rounded-full cursor-pointer"
                        title="Stop placing"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                  <TrainingDiagramCanvas
                    drill={{
                      ...activeDrill,
                      diagram: workingDiagram,
                    }}
                    stepIndex={trainingState.step}
                    isPaused={trainingState.motionPaused}
                    animSpeed={animSpeed}
                    fieldView={fieldView}
                    lengthM={drillLengthM}
                    widthM={drillWidthM}
                    showDimensionLines={showDimensionLines}
                    scalePlayers={scalePlayers}
                    onUpdateDiagram={handleUpdateDiagram}
                    onRemoveElement={handleRemoveElementCanvas}
                    placementTool={activeFieldTool}
                    onPlaceElement={handlePlaceElement}
                    boardTheme={boardTheme}
                  />
                </div>

                {/* Stage Transport & Inspection Controls (matches StrengthMovementDiagram footer) */}
                <div className="px-4 py-2.5 bg-slate-900 border-t border-slate-800 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateTrainingState({
                          ...trainingState,
                          motionPaused: !trainingState.motionPaused,
                        })
                      }
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-black transition cursor-pointer whitespace-nowrap"
                    >
                      {trainingState.motionPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                      <span>{trainingState.motionPaused ? 'Animate' : 'Pause'}</span>
                    </button>

                    {/* Field Framing Selector */}
                    <div className="flex items-center bg-slate-950 p-0.5 rounded-lg border border-slate-800">
                      {(
                        [
                          { id: 'centre_square', label: 'Centre Sq' },
                          { id: 'half', label: 'Half' },
                          { id: 'full', label: 'Full' },
                          { id: 'grid', label: 'Grid' },
                        ] as const
                      ).map((fv) => (
                        <button
                          key={fv.id}
                          type="button"
                          onClick={() => setFieldView(fv.id)}
                          className={`px-2 py-1 rounded-md text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                            fieldView === fv.id
                              ? 'bg-amber-400 text-slate-950'
                              : 'text-slate-300 hover:text-white hover:bg-slate-800'
                          }`}
                        >
                          {fv.label}
                        </button>
                      ))}
                    </div>

                    {/* Speed Selector */}
                    <div className="flex items-center bg-slate-950 p-0.5 rounded-lg border border-slate-800">
                      {[0.5, 1, 1.5, 2].map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setAnimSpeed(s)}
                          className={`px-2 py-1 text-[11px] font-mono tabular-nums font-bold rounded-md transition cursor-pointer ${
                            animSpeed === s ? 'bg-slate-700 text-white' : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {s}x
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowDimensionLines((d) => !d)}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
                        showDimensionLines
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                      }`}
                    >
                      <Ruler className="w-3.5 h-3.5" />
                      <span>Dimensions</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowStudioToolbox((t) => !t)}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
                        showStudioToolbox || hasUnsavedChanges
                          ? 'bg-amber-400 text-slate-950 border-amber-300'
                          : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                      }`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>{hasUnsavedChanges ? 'Designer (Unsaved)' : 'Edit Board'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Stepper Bar (matches StrengthProgramView stepper) */}
              <div className="bg-white rounded-2xl border border-slate-200 px-4 py-2.5 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const total = activeDrillSteps.length || 1;
                    onUpdateTrainingState({
                      ...trainingState,
                      step: (trainingState.step - 1 + total) % total,
                    });
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-black transition cursor-pointer whitespace-nowrap"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Prev Step</span>
                </button>

                <div className="text-center min-w-0">
                  <div className="text-xs font-mono tabular-nums font-bold text-slate-700">
                    Step {trainingState.step + 1} of {activeDrillSteps.length || 1} · {activeDrill.cat}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {currentStep[0]}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const total = activeDrillSteps.length || 1;
                    onUpdateTrainingState({
                      ...trainingState,
                      step: (trainingState.step + 1) % total,
                    });
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black transition cursor-pointer whitespace-nowrap"
                >
                  <span>Next Step</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Collapsible Tactical Designer & Dimension Controls Drawer */}
              {(showStudioToolbox || hasUnsavedChanges) && (
                <div className="space-y-4">
                  <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4 shadow-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/60">
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-amber-500 fill-amber-500/10" />
                          <span>Tactical Diagram Studio</span>
                        </h4>
                        {hasUnsavedChanges && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black bg-amber-100 text-amber-900 border border-amber-300">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-600"></span>
                            <span>Unsaved Changes</span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 mt-1">
                        Pick a tool below, click the field to place it, drag anything to reposition, double-click to delete — or let AI design the step. Click "Save Diagram" to keep your work.
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                      {/* Explicit Manual Save Button - Always Clickable */}
                      <button
                        type="button"
                        id="btn-save-tactical-diagram"
                        onClick={handleSaveDiagram}
                        disabled={isSavingDiagram}
                        className={`flex items-center justify-center gap-2 px-4 py-2 text-xs font-black rounded-xl cursor-pointer transition shadow-sm ${
                          hasUnsavedChanges
                            ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-md ring-2 ring-emerald-400/50'
                            : 'bg-emerald-700 hover:bg-emerald-600 text-white'
                        }`}
                        title="Click to manually save tactical diagram changes directly to your drill library"
                      >
                        {isSavingDiagram ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Saving...</span>
                          </>
                        ) : saveSuccessMsg ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-200" />
                            <span>Saved!</span>
                          </>
                        ) : (
                          <>
                            <Save className="w-3.5 h-3.5" />
                            <span>Save Diagram</span>
                            {hasUnsavedChanges && (
                              <span className="w-2 h-2 rounded-full bg-amber-300 ml-0.5" title="Unsaved changes pending" />
                            )}
                          </>
                        )}
                      </button>

                      {lastSavedTime && !hasUnsavedChanges && (
                        <span className="hidden sm:inline-flex text-[11px] font-bold text-emerald-800 bg-emerald-100/80 border border-emerald-300/80 px-2 py-1 rounded-lg">
                          Saved {lastSavedTime}
                        </span>
                      )}

                      {hasUnsavedChanges && (
                        <button
                          type="button"
                          onClick={handleRevertDiagram}
                          className="px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200 bg-slate-100 border border-slate-200 rounded-xl cursor-pointer transition"
                          title="Discard unsaved edits and restore last saved diagram"
                        >
                          Discard
                        </button>
                      )}

                      <button
                        id="btn-ai-design-diagram"
                        onClick={handleGenerateAiDiagram}
                        disabled={isGeneratingDiagram}
                        className={`flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-black rounded-xl cursor-pointer transition shadow-xs ${
                          isGeneratingDiagram
                            ? 'bg-slate-100 text-slate-500 border border-slate-200 cursor-not-allowed'
                            : 'bg-indigo-600 hover:bg-indigo-500 text-white hover:shadow-md'
                        }`}
                      >
                        {isGeneratingDiagram ? (
                          <>
                            <div className="w-3.5 h-3.5 border-2 border-slate-400 border-t-transparent rounded-full animate-spin" />
                            <span>Designing Step...</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3.5 h-3.5 text-amber-300 fill-amber-300" />
                            <span>AI Design Step Diagram</span>
                          </>
                        )}
                      </button>

                      <button
                        onClick={handleRemoveLastAdded}
                        className="px-2.5 py-1.5 text-xs font-black text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-xl cursor-pointer transition flex items-center gap-1"
                        title="Remove last added player, cone, or link"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                        <span>Undo Last</span>
                      </button>

                      <button
                        onClick={handleClearDiagram}
                        className="px-2.5 py-1.5 text-xs font-black text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-xl cursor-pointer transition"
                        title="Reset Diagram"
                      >
                        Reset Board
                      </button>
                    </div>
                  </div>

                  {saveSuccessMsg && (
                    <div className="text-[11px] text-emerald-700 bg-emerald-50 px-3 py-2 rounded-xl border border-emerald-200 font-medium flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>{saveSuccessMsg}</span>
                    </div>
                  )}

                  {diagramAiError && (
                    <div className="text-[11px] text-rose-600 bg-rose-50 px-3 py-2 rounded-xl border border-rose-100 font-medium">
                      ⚠️ {diagramAiError}
                    </div>
                  )}

                  {/* Manual Tactical Controls: a tabbed toolbox instead of four dense panels
                      shown all at once. Selecting Player/Cone/Ball arms click-to-place on the
                      field above; Draw Movement / Remove use their own dropdown controls. */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1 scrollbar-none snap-x snap-mandatory">
                      {([
                        { key: 'player', label: 'Add Player', icon: <UserPlus className="w-4 h-4" /> },
                        { key: 'cone', label: 'Add Cone', icon: <Compass className="w-4 h-4" /> },
                        { key: 'ball', label: 'Set Ball', icon: <AflBallIcon className="w-4 h-3 shrink-0" /> },
                        { key: 'arrow', label: 'Draw Movement', icon: <ArrowRightLeft className="w-4 h-4" /> },
                        { key: 'remove', label: 'Remove', icon: <Trash className="w-4 h-4" /> },
                      ] as const).map((tab) => (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => {
                            setActiveToolboxTab(tab.key);
                            setActiveFieldTool(tab.key === 'player' || tab.key === 'cone' || tab.key === 'ball' ? tab.key : null);
                          }}
                          className={`flex items-center gap-1.5 px-3.5 py-2.5 lg:py-1.5 rounded-xl text-xs font-black transition cursor-pointer border shrink-0 whitespace-nowrap snap-start touch-manipulation ${
                            activeToolboxTab === tab.key
                              ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                              : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          {tab.icon}
                          <span>{tab.label}</span>
                        </button>
                      ))}
                    </div>

                    <div className="bg-white p-3.5 rounded-xl border border-slate-200">
                      {/* Player Tab */}
                      {activeToolboxTab === 'player' && (
                        <div className="space-y-2">
                          <p className="text-xs text-slate-600">
                            Click anywhere on the field above to drop a player there. Set the label and team below first if you like.
                          </p>
                          <div className="flex gap-1.5 items-center">
                            <input
                              type="text"
                              maxLength={10}
                              placeholder="Label (e.g. CHF)"
                              value={newPlayerLabel}
                              onChange={(e) => setNewPlayerLabel(e.target.value)}
                              className="w-28 sm:w-32 px-2.5 py-1.5 text-center bg-slate-50 border border-slate-200 rounded-lg text-slate-800 font-bold focus:outline-hidden focus:ring-1 focus:ring-indigo-500 text-xs"
                            />
                            <select
                              value={newPlayerKind}
                              onChange={(e) => setNewPlayerKind(e.target.value as any)}
                              className="flex-1 px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-medium focus:outline-hidden focus:ring-1 focus:ring-indigo-500 text-xs cursor-pointer"
                            >
                              <option value="own">🔵 Own Team</option>
                              <option value="opp">🔴 Opponent</option>
                              <option value="coach">🔘 Coach</option>
                            </select>
                            <button
                              onClick={() => handleAddPlayer(newPlayerLabel, newPlayerKind)}
                              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg font-black cursor-pointer transition text-xs whitespace-nowrap"
                              title="Add without clicking the field — drops into an open spot, drag to reposition"
                            >
                              + Add Anyway
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Cone Tab */}
                      {activeToolboxTab === 'cone' && (
                        <div className="space-y-2">
                          <p className="text-[11px] text-slate-500 leading-normal">
                            Cones (🔸) mark zones, routes, or pivots. Click anywhere on the field above to drop one there.
                          </p>
                          <button
                            onClick={() => handleAddCone()}
                            className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg font-black cursor-pointer transition text-xs"
                          >
                            + Add Anyway (drops into an open spot)
                          </button>
                        </div>
                      )}

                      {/* Ball Tab */}
                      {activeToolboxTab === 'ball' && (
                        <div className="space-y-2">
                          <p className="text-[11px] text-slate-500 leading-normal flex items-start gap-1.5">
                            <AflBallIcon className="w-4 h-3 mt-0.5 shrink-0" />
                            <span>
                              Click anywhere on the field above to set where the AFL ball sits for <b>Step {trainingState.step + 1}</b> of this drill.
                              The faint dotted trail shows the ball's path across every step — flip through steps with the scrubber below and place the ball for each one to map out the whole sequence.
                            </span>
                          </p>
                        </div>
                      )}

                      {/* Arrow / Movement Tab */}
                      {activeToolboxTab === 'arrow' && (
                        <div className="space-y-2">
                          <div className="flex gap-1.5 items-center">
                            <select
                              value={arrowFrom}
                              onChange={(e) => setArrowFrom(e.target.value)}
                              disabled={!(workingDiagram?.players?.length || 0) && !(workingDiagram?.cones?.length || 0)}
                              className="flex-1 px-1.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-bold text-xs cursor-pointer"
                            >
                              {(() => {
                                const pList = workingDiagram?.players || [];
                                const cList = workingDiagram?.cones || [];
                                const opts = [
                                  ...pList.map(p => ({ label: `Player ${p.label}`, value: p.label })),
                                  ...cList.map((_, i) => ({ label: `Cone ${i + 1}`, value: `Cone ${i}` }))
                                ];
                                return opts.map(o => (
                                  <option key={o.value} value={o.value}>{o.label}</option>
                                ));
                              })()}
                            </select>
                            <span className="text-slate-600 font-bold">➜</span>
                            <select
                              value={arrowTo}
                              onChange={(e) => setArrowTo(e.target.value)}
                              disabled={!(workingDiagram?.players?.length || 0) && !(workingDiagram?.cones?.length || 0)}
                              className="flex-1 px-1.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-bold text-xs cursor-pointer"
                            >
                              {(() => {
                                const pList = workingDiagram?.players || [];
                                const cList = workingDiagram?.cones || [];
                                const opts = [
                                  ...pList.map(p => ({ label: `Player ${p.label}`, value: p.label })),
                                  ...cList.map((_, i) => ({ label: `Cone ${i + 1}`, value: `Cone ${i}` }))
                                ];
                                return opts.map(o => (
                                  <option key={o.value} value={o.value}>{o.label}</option>
                                ));
                              })()}
                            </select>
                          </div>
                          <div className="flex gap-1.5 items-center justify-between">
                            <select
                              value={arrowStyle}
                              onChange={(e) => setArrowStyle(e.target.value as any)}
                              className="flex-1 px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-600 font-medium text-[11px] cursor-pointer"
                            >
                              <option value="pass">🏈 Kick / handball (Amber)</option>
                              <option value="run">🏃‍♂️ Lead / Run - 1st Call (Blue)</option>
                              <option value="second_call">🟣 Second Call / Direction (Purple)</option>
                              <option value="rotation">🔄 Rotation flow (Green)</option>
                              <option value="pressure">🛡️ Opp pressure (Red)</option>
                              <option value="ball">🏉 AFL ball path (Dotted black)</option>
                            </select>
                            <button
                              onClick={() => {
                                const pList = workingDiagram?.players || [];
                                const cList = workingDiagram?.cones || [];
                                const opts = [
                                  ...pList.map(p => p.label),
                                  ...cList.map((_, i) => `Cone ${i}`)
                                ];
                                const fromVal = arrowFrom || opts[0] || '';
                                const toVal = arrowTo || opts[1] || opts[0] || '';
                                handleAddArrow(fromVal, toVal, arrowStyle);
                              }}
                              disabled={!(workingDiagram?.players?.length || 0) && !(workingDiagram?.cones?.length || 0)}
                              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white rounded-lg font-black cursor-pointer transition text-xs whitespace-nowrap"
                            >
                              Draw
                            </button>
                          </div>
                          {!(workingDiagram?.players?.length || 0) && !(workingDiagram?.cones?.length || 0) && (
                            <p className="text-[11px] text-amber-700 font-semibold">Add at least one player or cone first so you have something to connect.</p>
                          )}
                        </div>
                      )}

                      {/* Remove Tab */}
                      {activeToolboxTab === 'remove' && (
                        <div className="space-y-2">
                          <select
                            value={selectedElementToRemove}
                            onChange={(e) => setSelectedElementToRemove(e.target.value)}
                            disabled={!(workingDiagram?.players?.length || 0) && !(workingDiagram?.cones?.length || 0) && !(workingDiagram?.arrows?.length || 0)}
                            className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-bold text-xs cursor-pointer truncate"
                          >
                            <option value="">-- Select element --</option>
                            {workingDiagram?.players?.map((p) => (
                              <option key={`rm-p-${p.label}`} value={`player:${p.label}`}>
                                👤 Player {p.label} ({p.kind === 'opp' ? 'Opponent' : p.kind === 'coach' ? 'Coach' : 'Own'})
                              </option>
                            ))}
                            {workingDiagram?.cones?.map((_, idx) => (
                              <option key={`rm-c-${idx}`} value={`cone:${idx}`}>
                                🔸 Cone {idx + 1}
                              </option>
                            ))}
                            {workingDiagram?.arrows?.map((a, idx) => (
                              <option key={`rm-a-${idx}`} value={`arrow:${idx}`}>
                                ➜ Movement Link {idx + 1} {a.color === '#A855F7' ? '(Second Call - Purple)' : a.color === '#F59E0B' ? '(Kick/Handball - Amber)' : a.color === '#38BDF8' ? '(Lead/Run - Blue)' : a.color === '#EF4444' ? '(Pressure - Red)' : a.color === '#111827' ? '(Ball Path - Black)' : '(Rotation - Green)'}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              if (!selectedElementToRemove) return;
                              const [type, val] = selectedElementToRemove.split(':');
                              if (type === 'player') handleRemovePlayer(val);
                              else if (type === 'cone') handleRemoveCone(parseInt(val, 10));
                              else if (type === 'arrow') handleRemoveArrow(parseInt(val, 10));
                              setSelectedElementToRemove('');
                            }}
                            disabled={!selectedElementToRemove}
                            className="w-full py-1.5 bg-rose-50 hover:bg-rose-100 disabled:opacity-40 text-rose-700 border border-rose-200 rounded-lg font-black cursor-pointer transition text-xs flex items-center justify-center gap-1"
                          >
                            <Trash className="w-3.5 h-3.5 text-rose-600" />
                            <span>Delete Selected</span>
                          </button>
                          <p className="text-[11px] text-slate-600">Tip: double-clicking any player or cone directly on the field also removes it.</p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Active Field Elements Interactive List */}
                  {((workingDiagram?.players?.length || 0) > 0 || (workingDiagram?.cones?.length || 0) > 0 || (workingDiagram?.arrows?.length || 0) > 0) && (
                    <div className="pt-3 border-t border-slate-200/80 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                          <span>Active Field Elements</span>
                          <span className="text-[11px] text-slate-600 font-normal lowercase">(click × to remove)</span>
                        </span>
                        <button
                          onClick={handleRemoveLastAdded}
                          className="text-[11px] font-black text-rose-700 hover:text-rose-800 bg-rose-50 hover:bg-rose-100 px-2.5 py-0.5 rounded-md border border-rose-200/80 cursor-pointer transition flex items-center gap-1"
                          title="Undo / Remove Last Added Element"
                        >
                          <RotateCcw className="w-3 h-3 text-rose-600" />
                          <span>Remove Last</span>
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                        {/* Players */}
                        {workingDiagram?.players?.map((p) => (
                          <span
                            key={`p-${p.label}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-black bg-white text-slate-800 border border-slate-200 shadow-2xs group hover:border-rose-300 transition"
                          >
                            <span>{p.kind === 'opp' ? '🔴' : p.kind === 'coach' ? '🔘' : '🔵'}</span>
                            <span>Player {p.label}</span>
                            <button
                              type="button"
                              onClick={() => handleRemovePlayer(p.label)}
                              className="ml-0.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded p-1.5 -m-1 cursor-pointer transition touch-manipulation"
                              title={`Remove Player ${p.label}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                        {/* Cones */}
                        {workingDiagram?.cones?.map((_, idx) => (
                          <span
                            key={`c-${idx}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-black bg-amber-50 text-amber-900 border border-amber-200/80 shadow-2xs group hover:border-rose-300 transition"
                          >
                            <span>🔸 Cone {idx + 1}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveCone(idx)}
                              className="ml-0.5 text-amber-600 hover:text-rose-600 hover:bg-rose-50 rounded p-1.5 -m-1 cursor-pointer transition touch-manipulation"
                              title={`Remove Cone ${idx + 1}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                        {/* Arrows */}
                        {workingDiagram?.arrows?.map((a, idx) => {
                          const isSecondCall = a.color === '#A855F7';
                          const isPass = a.color === '#F59E0B';
                          const isPressure = a.color === '#EF4444';
                          const isBall = a.color === '#111827';
                          const isRotation = a.color === '#84CC16';

                          const styleLabel = isSecondCall ? '2nd Call' : isPass ? 'Pass' : isPressure ? 'Pressure' : isBall ? 'Ball' : isRotation ? 'Rotation' : '1st Lead';
                          const badgeClass = isSecondCall ? 'bg-purple-50 text-purple-900 border-purple-200/80' :
                            isPass ? 'bg-amber-50 text-amber-900 border-amber-200/80' :
                            isPressure ? 'bg-rose-50 text-rose-900 border-rose-200/80' :
                            isBall ? 'bg-slate-100 text-slate-800 border-slate-300' :
                            isRotation ? 'bg-lime-50 text-lime-900 border-lime-200/80' :
                            'bg-sky-50 text-sky-900 border-sky-200/80';

                          return (
                            <span
                              key={`a-${idx}`}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-black border shadow-2xs group hover:border-rose-300 transition ${badgeClass}`}
                            >
                              <span>➜ {styleLabel} {idx + 1}</span>
                              <button
                                type="button"
                                onClick={() => handleRemoveArrow(idx)}
                                className="ml-0.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded p-1.5 -m-1 cursor-pointer transition touch-manipulation"
                                title={`Remove ${styleLabel} Link ${idx + 1}`}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                  {/* Real-time Dynamic Dimension & Pitch Framing Controls */}
                  <DrillDimensionControls
                    fieldView={fieldView}
                    onFieldViewChange={(v) => setFieldView(v)}
                    lengthM={drillLengthM}
                    onLengthChange={(l) => setDrillLengthM(l)}
                    widthM={drillWidthM}
                    onWidthChange={(w) => setDrillWidthM(w)}
                    showDimensionLines={showDimensionLines}
                    onToggleDimensionLines={(s) => setShowDimensionLines(s)}
                    scalePlayers={scalePlayers}
                    onToggleScalePlayers={(sp) => setScalePlayers(sp)}
                    playerCount={
                      parseInt(activeDrill.players.replace(/\D/g, ''), 10) ||
                      (activeDrill.diagram?.players ? activeDrill.diagram.players.length : 6)
                    }
                  />
                </div>
              )}

              {/* Coaching Prescription, Sequence Steps & Built-In Timer (Below Pitch Stage inside Center Pane) */}
              <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
                      {activeDrill.cat} · {activeDrill.players}
                    </div>
                    <h4 className="text-lg font-black text-slate-900 mt-0.5 leading-snug">
                      {activeDrill.title}
                    </h4>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setLiveRecorderContext({ category: 'drill', drillId: activeDrill.id });
                        setShowLiveRecorder(true);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition cursor-pointer whitespace-nowrap"
                    >
                      <Timer className="w-3.5 h-3.5" />
                      <span>Log Drill</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddToPlan(activeDrill.id)}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black transition cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Plan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenEditDrill(activeDrill)}
                      className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
                      title="Edit Drill"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteDrill(activeDrill.id, e)}
                      className="p-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 transition cursor-pointer"
                      title="Delete Drill"
                    >
                      <Trash className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Numeric Prescription Strip (Tabular Numerals matching StrengthProgramView) */}
                <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-2xl p-3 border border-slate-200/80">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">Duration</div>
                    <div className="text-base font-black font-mono tabular-nums text-slate-900">
                      {activeDrill.mins}m
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">Squad Size</div>
                    <div className="text-sm font-black font-mono tabular-nums text-slate-900 truncate">
                      {activeDrill.players}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">Pitch Area</div>
                    <div className="text-sm font-black font-mono tabular-nums text-slate-900">
                      {drillLengthM}×{drillWidthM}m
                    </div>
                  </div>
                  <div className="col-span-3 pt-2 border-t border-slate-200/80 text-xs text-slate-700 font-medium leading-relaxed">
                    {activeDrill.overview}
                  </div>
                </div>

                {/* Built-in Drill Block Countdown Timer (Syncs to iPhone Lock Screen & Apple Watch) */}
                <div className="bg-slate-900 text-white rounded-2xl px-3.5 py-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-amber-400" />
                      <div>
                        <div className="text-[11px] uppercase tracking-wider font-bold text-slate-300">
                          Drill Block Timer
                        </div>
                        <div className="text-sm font-black font-mono tabular-nums">
                          {drillTimerSec > 0
                            ? `${Math.floor(drillTimerSec / 60)}:${String(drillTimerSec % 60).padStart(2, '0')}`
                            : `${activeDrill.mins}m prescribed`}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {drillTimerSec > 0 ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              if (drillTimerRunning) {
                                const rem =
                                  drillTimerTargetEndRef.current !== null
                                    ? computeRemainingSecondsFromTarget(drillTimerTargetEndRef.current)
                                    : drillTimerSec;
                                drillTimerTargetEndRef.current = null;
                                setDrillTimerSec(rem);
                                setDrillTimerRunning(false);
                                void updateLockScreenTimer({
                                  title: activeDrill.title,
                                  subtitle: formatLockScreenSubtitle(false, activeDrill.cat),
                                  totalSeconds: drillTimerTotalSec,
                                  remainingSeconds: rem,
                                  running: false,
                                });
                              } else {
                                drillTimerTargetEndRef.current = computeTargetEndTimeMs(drillTimerSec);
                                setDrillTimerRunning(true);
                                void startLockScreenTimer({
                                  title: activeDrill.title,
                                  subtitle: formatLockScreenSubtitle(true, activeDrill.cat),
                                  totalSeconds: drillTimerTotalSec,
                                  remainingSeconds: drillTimerSec,
                                  running: true,
                                });
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1 cursor-pointer"
                          >
                            {drillTimerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                            <span>{drillTimerRunning ? 'Pause' : 'Resume'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              drillTimerTargetEndRef.current = null;
                              setDrillTimerRunning(false);
                              setDrillTimerSec(0);
                              void stopLockScreenTimer();
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center gap-1 cursor-pointer"
                            title="End Drill Timer"
                          >
                            <Square className="w-3 h-3 fill-current" />
                            <span>End</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            const total = Math.max(60, (activeDrill.mins || 10) * 60);
                            setDrillTimerTotalSec(total);
                            setDrillTimerSec(total);
                            drillTimerTargetEndRef.current = computeTargetEndTimeMs(total);
                            setDrillTimerRunning(true);
                            void startLockScreenTimer({
                              title: activeDrill.title,
                              subtitle: formatLockScreenSubtitle(true, activeDrill.cat),
                              totalSeconds: total,
                              remainingSeconds: total,
                              running: true,
                            });
                          }}
                          className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black cursor-pointer whitespace-nowrap"
                        >
                          Start {activeDrill.mins}m Block
                        </button>
                      )}
                    </div>
                  </div>
                  {lockScreenSupported && drillTimerSec > 0 && (
                    <div className="text-[10px] font-bold text-emerald-300 border-t border-slate-800 pt-1.5">
                      Synced to iPhone Lock Screen &amp; Apple Watch · Pause or End anytime
                    </div>
                  )}
                </div>

                {/* Clickable Sequence Step Cards (matches Strength Phase 1 / Phase 2 cards) */}
                <div className="space-y-2.5">
                  {activeDrillSteps.map((s, idx) => {
                    const isStepActive = trainingState.step === idx;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => onUpdateTrainingState({ ...trainingState, step: idx })}
                        className={`w-full text-left p-3.5 rounded-2xl border transition cursor-pointer ${
                          isStepActive
                            ? 'bg-amber-50 border-amber-400'
                            : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs font-black text-slate-900 mb-1">
                          <span>
                            {idx + 1} · {s[0]}
                          </span>
                          <span
                            className={`text-[11px] font-bold uppercase whitespace-nowrap ${
                              isStepActive ? 'text-amber-700' : 'text-slate-600'
                            }`}
                          >
                            {isStepActive ? 'Active Step' : 'Inspect Step'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 leading-relaxed font-medium">
                          {s[1]}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {/* Coaching Note & Focus Points Callout */}
                {(activeDrill.coachingNote || (activeDrill.focusPoints && activeDrill.focusPoints.length > 0)) && (
                  <div className="bg-sky-50 border border-sky-200 rounded-2xl p-3.5 space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-sky-900">
                      <Info className="w-4 h-4 text-sky-700 shrink-0" />
                      <span>Coaching Note & Key Focus</span>
                    </div>
                    {activeDrill.coachingNote && (
                      <p className="text-xs text-sky-950 font-semibold leading-relaxed">
                        {activeDrill.coachingNote}
                      </p>
                    )}
                    {activeDrill.focusPoints && activeDrill.focusPoints.length > 0 && (
                      <ul className="space-y-1 pt-1 border-t border-sky-200/70">
                        {activeDrill.focusPoints.map((fp, i) => (
                          <li key={i} className="text-xs font-medium text-sky-950 flex items-start gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                            <span>{fp}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT PANE (3 cols on xl): Active Session Plan Builder & Calendar Sync */}
            {!isStudioSidebarCollapsed && (
              <aside className="xl:col-span-3 bg-white rounded-3xl border border-slate-200 shadow-xs p-4 sm:p-5 space-y-4">
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                      Session Plan Builder
                    </div>
                    <h4 className="text-sm font-black text-slate-900 truncate mt-0.5">
                      {activePlan?.name || 'No Plan Selected'}
                    </h4>
                  </div>
                  <span className="font-mono tabular-nums text-xs font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded-lg shrink-0">
                    {studioPlanTotalMins}m
                  </span>
                </div>

                {trainingState.plans.length > 0 && (
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                      Switch Active Plan
                    </label>
                    <select
                      value={activePlan?.id || ''}
                      onChange={(e) =>
                        onUpdateTrainingState({
                          ...trainingState,
                          activePlanId: e.target.value,
                        })
                      }
                      className="w-full min-h-[38px] px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 cursor-pointer outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      {trainingState.plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.drills.length} drills)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Active Plan Drills List with Live ± Duration Adjustment */}
                <div className="divide-y divide-slate-100 border-t border-b border-slate-200">
                  {studioPlanDrills.length === 0 ? (
                    <div className="py-5 text-center text-xs text-slate-500 font-medium">
                      No drills in this plan yet. Add the active drill below.
                    </div>
                  ) : (
                    studioPlanDrills.map(({ drill: planDrill, planIdx }) => {
                      const isCurrent = planDrill.id === activeDrill.id;
                      return (
                        <div
                          key={`${planDrill.id}-${planIdx}`}
                          className={`py-2.5 flex items-center justify-between gap-2 ${
                            isCurrent ? 'bg-emerald-50/60 -mx-2 px-2 rounded-xl' : ''
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateTrainingState({
                                ...trainingState,
                                activeId: planDrill.id,
                                step: 0,
                              })
                            }
                            className="min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <div className="text-xs font-extrabold text-slate-900 truncate">
                              {planIdx + 1}. {planDrill.title}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">{planDrill.cat}</div>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleAdjustDrillMins(planDrill.id, -5)}
                              className="w-6 h-6 rounded-lg border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                              title="Decrease 5m"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-9 text-center font-mono tabular-nums text-xs font-bold text-slate-900">
                              {planDrill.mins}m
                            </span>
                            <button
                              type="button"
                              onClick={() => handleAdjustDrillMins(planDrill.id, 5)}
                              className="w-6 h-6 rounded-lg border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                              title="Increase 5m"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (!activePlan) return;
                                const updatedPlans = trainingState.plans.map((p) => {
                                  if (p.id !== activePlan.id) return p;
                                  const next = [...p.drills];
                                  next.splice(planIdx, 1);
                                  return { ...p, drills: next };
                                });
                                onUpdateTrainingState({ ...trainingState, plans: updatedPlans });
                              }}
                              className="w-6 h-6 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
                              title="Remove from plan"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="space-y-2">
                  {(!activePlan || !activePlan.drills.includes(activeDrill.id)) && (
                    <button
                      type="button"
                      onClick={() => handleAddToPlanInStudio(activeDrill.id)}
                      className="w-full min-h-[38px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Active Drill to Plan</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onUpdateTrainingState({ ...trainingState, view: 'plans' })}
                    className="w-full min-h-[36px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer transition"
                  >
                    Manage All Plans
                  </button>
                </div>

                {/* Calendar Sync Block */}
                <div className="pt-3 border-t border-slate-100 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between font-bold text-slate-800">
                    <span>Calendar Sync</span>
                    <span className="font-mono tabular-nums text-emerald-700">
                      {nextScheduledEvent
                        ? `${formatEventDateLabel(nextScheduledEvent.date, getTodayDateStr())} · ${formatTime12h(
                            nextScheduledEvent.startTime
                          )}`
                        : 'Live Ready'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    {nextScheduledEvent
                      ? `${nextScheduledEvent.title}${
                          nextScheduledEvent.location ? ` at ${nextScheduledEvent.location}` : ''
                        } — updates here sync straight to the simple iPhone view.`
                      : 'Changes made here sync straight to the simple iPhone view for training night.'}
                  </p>
                </div>
              </aside>
            )}
          </div>

          {/* Football Drills Quick Switcher List (shown below studio on <xl screens or when Studio sidebars are collapsed) */}
          <div className={`${isStudioSidebarCollapsed ? 'block' : 'xl:hidden'} bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden`}>
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h4 className="text-sm font-black text-slate-900">Football Drill Roster</h4>
                  <p className="text-xs text-slate-600 font-medium">
                    Search or click any drill row to load its animated pitch blueprint and coaching steps above.
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums font-bold text-slate-600">
                  {studioLibraryDrills.length} of {drills.length} drills
                </span>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={studioSearchQuery}
                    onChange={(e) => setStudioSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape' && studioSearchQuery) {
                        setStudioSearchQuery('');
                      }
                    }}
                    placeholder="Search drills in Studio (e.g. kicking, sprint, solo)..."
                    aria-label="Search Football Drill Roster"
                    className="w-full pl-9 pr-8 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition"
                  />
                  {studioSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setStudioSearchQuery('')}
                      aria-label="Clear drill roster search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setStudioLibCat(cat)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                        studioLibCat === cat
                          ? 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {studioLibraryDrills.length === 0 ? (
                <div className="px-5 py-8 text-center space-y-2">
                  <p className="text-xs font-bold text-slate-600">
                    No drills found for &ldquo;{studioSearchQuery || studioLibCat}&rdquo;.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setStudioSearchQuery('');
                      setStudioLibCat('All');
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-black cursor-pointer transition"
                  >
                    Clear Search &amp; Filters
                  </button>
                </div>
              ) : (
                studioLibraryDrills.map((d, idx) => {
                  const isSelected = d.id === activeDrill.id;
                  const isInPlan = Boolean(activePlan?.drills.includes(d.id));
                  const dLen = d.diagram?.dimensions?.lengthM || 30;
                  const dWid = d.diagram?.dimensions?.widthM || 20;
                  return (
                    <div
                      key={d.id}
                      onClick={() =>
                        onUpdateTrainingState({
                          ...trainingState,
                          activeId: d.id,
                          step: 0,
                        })
                      }
                      className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition cursor-pointer ${
                        isSelected ? 'bg-indigo-50/75' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-mono tabular-nums font-black text-slate-500">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="text-sm font-black text-slate-900">{d.title}</span>
                        </div>
                        <div className="text-xs text-slate-600 font-medium mt-0.5 truncate">
                          {d.cat} · {d.players} · {d.overview}
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <div className="text-right mr-1">
                          <div className="text-xs font-black font-mono tabular-nums text-slate-900">
                            {d.mins} mins
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500">
                            {dLen}×{dWid}m · {(d.steps || []).length} steps
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleDrillInActivePlan(d.id);
                          }}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-black flex items-center gap-1 whitespace-nowrap cursor-pointer transition ${
                            isInPlan
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                              : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                          }`}
                          title={
                            activePlan
                              ? isInPlan
                                ? `In ${activePlan.name} (click to remove)`
                                : `Add to ${activePlan.name}`
                              : 'Add to Plan'
                          }
                        >
                          {isInPlan ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                          <span>{isInPlan ? 'In Plan' : 'Add'}</span>
                        </button>
                        <span
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-black whitespace-nowrap ${
                            isSelected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {isSelected ? 'Viewing' : 'View Diagram'}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 3: SESSION PLANS (Guided 3-Step Workspace: 1. Select/Create Plan -> 2. Edit/Reorder Plan -> 3. Search & Add Drills Inline) */}
      {trainingState.view === 'plans' && (
        <div className="space-y-6">
          {/* Guided 3-Step Plan Builder Bar */}
          <div className="bg-white px-5 py-3.5 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 sm:gap-4 text-xs">
              <span className="inline-flex items-center gap-1.5 font-extrabold text-slate-900">
                <span className="w-5 h-5 rounded-full bg-slate-900 text-amber-300 text-[11px] font-black inline-flex items-center justify-center">1</span>
                <span>Select or create a plan</span>
              </span>
              <span className="text-slate-300 hidden sm:inline">→</span>
              <span className="inline-flex items-center gap-1.5 font-extrabold text-slate-900">
                <span className="w-5 h-5 rounded-full bg-slate-900 text-amber-300 text-[11px] font-black inline-flex items-center justify-center">2</span>
                <span>Rename, reorder &amp; time drills</span>
              </span>
              <span className="text-slate-300 hidden sm:inline">→</span>
              <span className="inline-flex items-center gap-1.5 font-extrabold text-emerald-800">
                <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[11px] font-black inline-flex items-center justify-center">3</span>
                <span>Search &amp; add drills directly below</span>
              </span>
            </div>

            {activePlan && (
              <span className="text-xs font-bold text-slate-600">
                Editing: <strong className="text-slate-900">{activePlan.name}</strong>
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Step 1: Plans List Sidebar (Left 4 Cols) */}
            <div className="xl:col-span-4 bg-white p-5 sm:p-6 rounded-3xl border border-[var(--line)] shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-black text-slate-900">1. Training Plans</h3>
                  <span className="text-[11px] font-mono tabular-nums font-bold uppercase text-slate-600">
                    {trainingState.plans.length} Plans · Tap one to edit
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCreatePlan}
                  className="px-3.5 py-2 text-xs font-black bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-xl transition shadow-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Plan</span>
                </button>
              </div>

              {isCreatingPlanInline && (
                <form
                  onSubmit={handleConfirmCreatePlan}
                  className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-2"
                >
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block">
                    New Session Plan Name
                  </label>
                  <input
                    type="text"
                    value={newPlanNameInput}
                    onChange={(e) => setNewPlanNameInput(e.target.value)}
                    placeholder="e.g. Thursday Night Trackwork"
                    autoFocus
                    className="w-full min-h-[42px] px-3 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsCreatingPlanInline(false);
                        setNewPlanNameInput('');
                      }}
                      className="px-3 min-h-[38px] rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-3.5 min-h-[38px] rounded-xl bg-slate-900 text-white text-xs font-black cursor-pointer"
                    >
                      Create Plan
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-2.5">
                {trainingState.plans.map((p) => {
                  const isActive = p.id === activePlan?.id;
                  const totalMins = p.drills.reduce((acc, drillId) => {
                    const d = drills.find((item) => item.id === drillId);
                    return acc + (d?.mins || 0);
                  }, 0);

                  return (
                    <div
                      key={p.id}
                      onClick={() => {
                        onUpdateTrainingState({
                          ...trainingState,
                          activePlanId: p.id,
                        });
                        if (editingPlanId && editingPlanId !== p.id) {
                          setEditingPlanId(null);
                        }
                      }}
                      className={`p-3.5 rounded-2xl border transition cursor-pointer flex items-center justify-between gap-2 ${
                        isActive
                          ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-900 border-slate-200'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <h4 className={`text-xs font-black truncate ${isActive ? 'text-amber-300' : 'text-slate-900'}`}>
                            {p.name}
                          </h4>
                          {isActive && (
                            <span className="text-[10px] font-black uppercase px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 shrink-0">
                              Selected
                            </span>
                          )}
                        </div>
                        <p className={`text-[11px] font-mono tabular-nums font-bold mt-0.5 ${isActive ? 'text-slate-300' : 'text-slate-600'}`}>
                          {p.drills.length} Drills · {totalMins}m total
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => handleStartRenamePlan(p, e)}
                          title="Rename plan"
                          aria-label={`Rename ${p.name}`}
                          className={`p-1.5 rounded-lg transition cursor-pointer ${
                            isActive
                              ? 'text-slate-300 hover:text-white hover:bg-slate-800'
                              : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200'
                          }`}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleDeletePlan(p.id, e)}
                          title="Delete plan"
                          aria-label={`Delete ${p.name}`}
                          className={`p-1.5 rounded-lg transition cursor-pointer ${
                            isActive
                              ? 'text-slate-300 hover:text-red-400 hover:bg-slate-800'
                              : 'text-slate-500 hover:text-red-600 hover:bg-slate-200'
                          }`}
                        >
                          <Trash className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Step 2 & 3: Active Plan Editor + Inline Search & Add Drills (Right 8 Cols) */}
            <div className="xl:col-span-8 space-y-5">
              {activePlan ? (
                <>
                  {/* Step 2 Card: Selected Plan Header + Reorderable Drills */}
                  <div className="bg-white p-5 sm:p-6 rounded-3xl border border-[var(--line)] shadow-sm space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                      <div className="min-w-0 flex-1">
                        <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700">
                          2. Selected Plan Sequence
                        </span>
                        {editingPlanId === activePlan.id ? (
                          <form onSubmit={handleConfirmRenamePlan} className="flex items-center gap-2 mt-1">
                            <input
                              type="text"
                              value={editingPlanNameInput}
                              onChange={(e) => setEditingPlanNameInput(e.target.value)}
                              autoFocus
                              className="px-3 py-1.5 rounded-xl border border-slate-300 text-base font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 min-w-[200px] flex-1"
                            />
                            <button
                              type="submit"
                              className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-black cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingPlanId(null)}
                              className="px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                            >
                              Cancel
                            </button>
                          </form>
                        ) : (
                          <div className="flex items-center gap-2 mt-0.5">
                            <h3 className="text-xl font-black text-slate-900 truncate">{activePlan.name}</h3>
                            <button
                              type="button"
                              onClick={() => handleStartRenamePlan(activePlan)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
                              title="Rename this plan"
                              aria-label="Rename selected plan"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-3 py-1.5 bg-amber-50 border border-amber-200 rounded-xl text-xs font-black text-amber-900 font-mono tabular-nums">
                          {activePlan.drills.reduce((acc, drillId) => {
                            const d = drills.find((item) => item.id === drillId);
                            return acc + (d?.mins || 0);
                          }, 0)}{' '}
                          mins · {activePlan.drills.length} drills
                        </span>
                        {activePlan.drills.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateTrainingState({
                                ...trainingState,
                                view: 'viewer',
                                activeId: activePlan.drills[0] || trainingState.activeId,
                                step: 0,
                              })
                            }
                            className="px-3 py-1.5 text-xs font-black bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <Compass className="w-3.5 h-3.5" />
                            <span>Open in Studio</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const ctx = {
                              category: 'drill' as const,
                              planId: activePlan.id,
                              drillId: activePlan.drills[0],
                            };
                            if (isIphonePlanView) {
                              switchIphoneToLive(ctx);
                            } else {
                              setLiveRecorderContext(ctx);
                              setShowLiveRecorder(true);
                            }
                          }}
                          className="px-3 py-1.5 text-xs font-black bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Timer className="w-3.5 h-3.5" />
                          <span>Run Session Live</span>
                        </button>
                      </div>
                    </div>

                    {activePlan.drills.length === 0 ? (
                      <div className="text-center py-8 bg-slate-50 rounded-2xl border border-dashed border-slate-200 px-4">
                        <FolderHeart className="w-9 h-9 text-slate-400 mx-auto mb-2" />
                        <h4 className="text-sm font-black text-slate-800">No drills in &ldquo;{activePlan.name}&rdquo; yet</h4>
                        <p className="text-xs text-slate-600 font-medium max-w-md mx-auto mt-1">
                          Use the Search &amp; Add Drills box directly below to find drills and add them in one click.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {activePlan.drills.map((drillId, idx) => {
                          const d = drills.find((item) => item.id === drillId);
                          if (!d) return null;
                          return (
                            <div
                              key={`${drillId}-${idx}`}
                              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-slate-50 hover:bg-slate-100/80 rounded-2xl border border-slate-200 transition"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span className="w-6 h-6 rounded-full bg-slate-900 text-amber-300 text-xs font-black inline-flex items-center justify-center shrink-0">
                                  {idx + 1}
                                </span>
                                <div className="min-w-0">
                                  <h4 className="text-sm font-black text-slate-900 truncate">{d.title}</h4>
                                  <p className="text-xs text-slate-600 font-bold truncate">
                                    {d.cat} · {d.players}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 flex-wrap shrink-0">
                                {/* Duration Adjuster */}
                                <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-xl px-1.5 py-1">
                                  <button
                                    type="button"
                                    onClick={() => handleAdjustDrillMins(d.id, -5)}
                                    className="w-6 h-6 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                                    title="Decrease 5m"
                                  >
                                    <Minus className="w-3 h-3" />
                                  </button>
                                  <span className="w-10 text-center font-mono tabular-nums text-xs font-black text-slate-900">
                                    {d.mins}m
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleAdjustDrillMins(d.id, 5)}
                                    className="w-6 h-6 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                                    title="Increase 5m"
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                </div>

                                {/* Reorder Up / Down */}
                                <div className="flex items-center gap-0.5 bg-white border border-slate-200 rounded-xl p-0.5">
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => handleMoveDrillInPlan(idx, idx - 1)}
                                    className="w-7 h-7 rounded-lg hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center text-slate-700 cursor-pointer"
                                    title="Move drill earlier"
                                    aria-label={`Move ${d.title} up`}
                                  >
                                    <ChevronUp className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === activePlan.drills.length - 1}
                                    onClick={() => handleMoveDrillInPlan(idx, idx + 1)}
                                    className="w-7 h-7 rounded-lg hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center text-slate-700 cursor-pointer"
                                    title="Move drill later"
                                    aria-label={`Move ${d.title} down`}
                                  >
                                    <ChevronDown className="w-3.5 h-3.5" />
                                  </button>
                                </div>

                                {isIphonePlanView ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      switchIphoneToLive({
                                        category: 'drill',
                                        planId: activePlan.id,
                                        drillId: d.id,
                                      })
                                    }
                                    className="px-3 py-1.5 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-800 text-xs font-black rounded-xl transition cursor-pointer whitespace-nowrap"
                                  >
                                    Log Drill
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUpdateTrainingState({
                                        ...trainingState,
                                        view: 'viewer',
                                        activeId: d.id,
                                        step: 0,
                                      })
                                    }
                                    className="px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-black rounded-xl transition cursor-pointer"
                                  >
                                    Studio
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleRemoveFromPlan(idx)}
                                  className="p-1.5 text-slate-500 hover:text-red-600 rounded-lg hover:bg-red-50 transition cursor-pointer"
                                  title="Remove from plan"
                                >
                                  <Trash className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Step 3 Card: Inline Search & Add Drills to Active Plan (No tab-switching!) */}
                  <div className="bg-white p-5 sm:p-6 rounded-3xl border border-[var(--line)] shadow-sm space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-black uppercase tracking-wider text-indigo-700">
                          3. Search &amp; Add Drills to &ldquo;{activePlan.name}&rdquo;
                        </span>
                        <h4 className="text-base font-black text-slate-900">
                          Find Drills &amp; Add in One Click
                        </h4>
                      </div>
                      <span className="text-xs font-mono tabular-nums font-bold text-slate-600">
                        {planSearchDrills.length} of {drills.length} drills
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      <div className="relative">
                        <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={planDrillSearchQuery}
                          onChange={(e) => setPlanDrillSearchQuery(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape' && planDrillSearchQuery) {
                              setPlanDrillSearchQuery('');
                            }
                          }}
                          placeholder="Search drills (e.g. kicking, solo, t-drill, sprint, handball)..."
                          aria-label="Search drills to add to plan"
                          className="w-full pl-10 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white transition"
                        />
                        {planDrillSearchQuery && (
                          <button
                            type="button"
                            onClick={() => setPlanDrillSearchQuery('')}
                            aria-label="Clear plan drill search"
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                        {categories.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setPlanDrillCat(cat)}
                            className={`px-2.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                              planDrillCat === cat
                                ? 'bg-slate-900 text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl max-h-[380px] overflow-y-auto">
                      {planSearchDrills.length === 0 ? (
                        <div className="p-6 text-center space-y-2">
                          <p className="text-xs font-bold text-slate-600">
                            No drills match &ldquo;{planDrillSearchQuery || planDrillCat}&rdquo;.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setPlanDrillSearchQuery('');
                              setPlanDrillCat('All');
                            }}
                            className="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-black cursor-pointer"
                          >
                            Show All Drills
                          </button>
                        </div>
                      ) : (
                        planSearchDrills.map((drill) => {
                          const isInPlan = activePlan.drills.includes(drill.id);
                          return (
                            <div
                              key={drill.id}
                              className={`px-4 py-3 flex items-center justify-between gap-3 transition ${
                                isInPlan ? 'bg-emerald-50/60' : 'hover:bg-slate-50'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs font-black text-slate-900 truncate">
                                    {drill.title}
                                  </span>
                                  <span className="text-[11px] font-mono tabular-nums font-bold text-slate-500">
                                    {drill.mins}m · {drill.cat}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-600 font-medium truncate mt-0.5">
                                  {drill.players} · {drill.overview}
                                </p>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateTrainingState({
                                      ...trainingState,
                                      view: 'viewer',
                                      activeId: drill.id,
                                      step: 0,
                                    })
                                  }
                                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-bold cursor-pointer transition"
                                >
                                  Preview
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleDrillInActivePlan(drill.id)}
                                  className={`px-3 py-1.5 rounded-xl text-[11px] font-black flex items-center gap-1 cursor-pointer transition whitespace-nowrap ${
                                    isInPlan
                                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                      : 'bg-slate-900 hover:bg-slate-800 text-white'
                                  }`}
                                >
                                  {isInPlan ? (
                                    <>
                                      <Check className="w-3.5 h-3.5" />
                                      <span>Added</span>
                                    </>
                                  ) : (
                                    <>
                                      <Plus className="w-3.5 h-3.5" />
                                      <span>Add to Plan</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <div className="bg-white p-8 rounded-3xl border border-[var(--line)] text-center space-y-3">
                  <FolderHeart className="w-12 h-12 text-slate-400 mx-auto" />
                  <h3 className="text-base font-black text-slate-900">Select or Create a Plan</h3>
                  <p className="text-xs text-slate-600 font-medium">
                    Pick a plan on the left or click &ldquo;New Plan&rdquo; to start adding drills.
                  </p>
                </div>
              )}
            </div>
          </div>

          <SoloEightWeekPlanCard
            teamId={teamId}
            isActivePlan={trainingState.activePlanId === SOLO_8WK_PLAN_ID}
            onActivatePlan={() => {
              const hasSolo = trainingState.plans.some((p) => p.id === SOLO_8WK_PLAN_ID);
              const nextPlans = hasSolo
                ? trainingState.plans
                : [
                    ...trainingState.plans,
                    { id: SOLO_8WK_PLAN.id, name: SOLO_8WK_PLAN.name, drills: [...SOLO_8WK_PLAN.drills] },
                  ];
              onUpdateTrainingState({
                ...trainingState,
                plans: nextPlans,
                activePlanId: SOLO_8WK_PLAN_ID,
                activeId: SOLO_8WK_PLAN.drills[0],
                step: 0,
              });
            }}
            onOpenDrill={(drillId) => {
              onUpdateTrainingState({
                ...trainingState,
                view: 'viewer',
                activeId: drillId,
                step: 0,
              });
            }}
            onOpenRunningBlock={() => {
              onUpdateTrainingState({
                ...trainingState,
                activePlanId: SOLO_8WK_PLAN_ID,
                view: 'running',
              });
            }}
            onScheduleEvents={onScheduleCalendarEvents}
            existingEvents={upcomingEvents}
            createdByName={coachName}
          />
        </div>
      )}

      {/* VIEW 4: GIRLS U/12 - U/16 SPEED & VERTICAL STRENGTH PROGRAM */}
      {trainingState.view === 'strength' && <StrengthProgramView />}

      {/* VIEW 6: RUNNING SHUTTLES & APPLE WATCH CUSTOM INTERVALS */}
      {trainingState.view === 'running' && (
        <RunningSessionView
          teamId={teamId}
          teamName={teamName}
          coachName={coachName}
          players={players}
          drills={drills}
          trainingState={trainingState}
          trainingLogs={resolvedTrainingLogs}
          onSaveTrainingLogs={handleUpdateLogs}
        />
      )}

      {/* VIEW 5: GIRLS TRAINING PLAN TIMELINE & SQUAD LOAD MATRIX */}
      {trainingState.view === 'timeline' && (
        <div className="space-y-6">
          {effectiveIphoneMode === 'desktop' && (
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl">
                {([
                  { id: 'all', label: 'All Analytics & Schedule' },
                  { id: 'load', label: 'Squad Load & Testing Matrix' },
                  { id: 'schedule', label: 'Weekly & 6-Week Curve' },
                ] as const).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTimelineSectionTab(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                      timelineSectionTab === tab.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {effectiveIphoneMode === 'desktop' &&
            (timelineSectionTab === 'all' || timelineSectionTab === 'load') && (
              <SquadLoadMatrixCard
                players={players}
                trainingLogs={resolvedTrainingLogs}
                drills={drills}
                trainingState={trainingState}
                upcomingEvents={upcomingEvents}
              />
            )}

          {(effectiveIphoneMode !== 'desktop' ||
            timelineSectionTab === 'all' ||
            timelineSectionTab === 'schedule') && (
            <GirlsTrainingTimeline
              drills={drills}
              trainingState={trainingState}
              onOpenFootballDrill={(drillId) =>
                onUpdateTrainingState({
                  ...trainingState,
                  view: 'viewer',
                  activeId: drillId,
                  step: 0,
                })
              }
              onOpenStrengthView={() =>
                onUpdateTrainingState({
                  ...trainingState,
                  view: 'strength',
                })
              }
            />
          )}
        </div>
      )}

      {/* MODAL: ADD / EDIT DRILL (With Dynamic Dimensions & AI Import) */}
      {showAddEditModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-[2000] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white text-slate-900 rounded-3xl w-full max-w-2xl border border-slate-200 shadow-2xl p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <h3 className="text-lg font-black text-slate-900">
                {editingDrill ? `Edit Drill: ${editingDrill.title}` : 'Create Tactical Training Drill'}
              </h3>
              <button
                onClick={() => setShowAddEditModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800 rounded-full hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <p className="p-3 mb-4 text-xs font-bold bg-red-50 text-red-600 rounded-xl border border-red-100">
                {formError}
              </p>
            )}

            {/* AI Paste Extractor */}
            <div className="mb-4 p-4 bg-gradient-to-br from-indigo-50 to-indigo-100/50 border border-indigo-200 rounded-2xl space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-xs font-black text-indigo-900 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                  <span>AI Drill Extractor</span>
                </span>
                <span className="text-[11px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                  OpenRouter AI Engine
                </span>
              </div>
              <textarea
                value={importRawText}
                onChange={(e) => setImportRawText(e.target.value)}
                placeholder="Paste coaching notes, sequence descriptions, or drill text here..."
                rows={3}
                className="w-full p-2.5 text-xs border border-indigo-200 bg-white rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-400 placeholder:text-slate-500"
              />
              {importError && (
                <div className="p-3 bg-red-50/90 border border-red-200 rounded-xl space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <p className="text-xs font-bold text-red-800 leading-snug">{importError}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-red-200/60">
                    <button
                      type="button"
                      onClick={handleApplyLocalParse}
                      className="px-2.5 py-1 text-[11px] font-black bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition cursor-pointer shadow-2xs"
                    >
                      Auto-Fill with Local Parser
                    </button>
                  </div>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleApplyLocalParse}
                  className="text-[11px] font-bold text-indigo-700 hover:text-indigo-900 underline underline-offset-2 cursor-pointer"
                  title="Instant offline heuristic parser (no API key needed)"
                >
                  Fast Local Parse (No API key needed)
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleAiExtractDrill()}
                    disabled={isImporting}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-black bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl cursor-pointer disabled:opacity-60 shadow-xs"
                  >
                    {isImporting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Parsing with {aiProvider === 'gemini' ? 'Gemini' : (aiProvider === 'claude' ? 'Claude' : 'OpenRouter')}...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Auto-Fill with {aiProvider === 'gemini' ? 'Gemini' : (aiProvider === 'claude' ? 'Claude' : 'OpenRouter')}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Drill Form Fields */}
            <div className="space-y-4">
              <div>
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 block mb-1">
                  Drill Title *
                </label>
                <input
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g. 6-Man Continuous Loop Handball"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white text-slate-900 placeholder:text-slate-500 font-semibold focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 block mb-1">
                    Category
                  </label>
                  <input
                    type="text"
                    value={formCat}
                    onChange={(e) => setFormCat(e.target.value)}
                    placeholder="Handball"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white text-slate-900 placeholder:text-slate-500 font-semibold"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 block mb-1">
                    Duration (mins)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={formMins}
                    onChange={(e) => setFormMins(parseInt(e.target.value, 10) || 10)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white text-slate-900 font-semibold"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 block mb-1">
                    Players / Setup
                  </label>
                  <input
                    type="text"
                    value={formPlayers}
                    onChange={(e) => setFormPlayers(e.target.value)}
                    placeholder="6 players"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white text-slate-900 placeholder:text-slate-500 font-semibold"
                  />
                </div>
              </div>

              {/* Dimensions & Field Perspective */}
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                <label className="text-xs font-black uppercase text-slate-700 flex items-center gap-1.5">
                  <Ruler className="w-3.5 h-3.5 text-sky-600" />
                  <span>Default Dimensions & Field Framing</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">Field View</label>
                    <select
                      value={formFieldView}
                      onChange={(e) => setFormFieldView(e.target.value as FieldViewMode)}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-xl text-xs font-bold bg-white text-slate-900"
                    >
                      <option value="centre_square">🎯 Centre Square (50m × 50m)</option>
                      <option value="half">⚡ Half Field (85m × 120m)</option>
                      <option value="full">🏟️ Full Ground (160m × 135m)</option>
                      <option value="grid">📐 Tactical Grid</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">Length (meters)</label>
                    <input
                      type="number"
                      min="10"
                      max="160"
                      value={formLengthM}
                      onChange={(e) => setFormLengthM(parseInt(e.target.value, 10) || 30)}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-xl text-xs font-bold bg-white text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">Width (meters)</label>
                    <input
                      type="number"
                      min="10"
                      max="135"
                      value={formWidthM}
                      onChange={(e) => setFormWidthM(parseInt(e.target.value, 10) || 20)}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-xl text-xs font-bold bg-white text-slate-900"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 block mb-1">
                  Overview / Objective
                </label>
                <textarea
                  value={formOverview}
                  onChange={(e) => setFormOverview(e.target.value)}
                  rows={2}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium bg-white text-slate-900 placeholder:text-slate-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 block mb-1">
                  Coaching Note / Reset Points
                </label>
                <input
                  type="text"
                  value={formCoachingNote}
                  onChange={(e) => setFormCoachingNote(e.target.value)}
                  placeholder="e.g. Straight legs are reset points between diagonal passes"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold bg-white text-slate-900 placeholder:text-slate-500"
                />
              </div>

              {/* Step Rows */}
              <div className="space-y-2">
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 block">
                  Instruction Steps
                </label>
                {formSteps.map((step, idx) => (
                  <div key={idx} className="flex gap-2 items-start bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                    <div className="flex-1 space-y-1.5">
                      <input
                        type="text"
                        value={step[0]}
                        onChange={(e) => handleStepChange(idx, 0, e.target.value)}
                        placeholder={`Step ${idx + 1} Title`}
                        className="w-full px-2 py-1 bg-white text-slate-900 placeholder:text-slate-500 border border-slate-200 rounded-lg text-xs font-black"
                      />
                      <textarea
                        value={step[1]}
                        onChange={(e) => handleStepChange(idx, 1, e.target.value)}
                        placeholder="Description..."
                        rows={1}
                        className="w-full px-2 py-1 bg-white text-slate-900 placeholder:text-slate-500 border border-slate-200 rounded-lg text-xs font-medium resize-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveStepRow(idx)}
                      disabled={formSteps.length <= 1}
                      className="text-xs font-black text-red-600 bg-red-50 p-1.5 rounded-lg disabled:opacity-30 cursor-pointer"
                    >
                      X
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={handleAddStepRow}
                  className="w-full py-1.5 text-xs font-black border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50 rounded-xl cursor-pointer"
                >
                  + Add Step Row
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4 mt-5">
              <button
                onClick={() => setShowAddEditModal(false)}
                className="px-4 py-2 text-xs font-black text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveDrill}
                disabled={isSavingDrill}
                className={`px-4 py-2 text-xs font-black text-white rounded-xl shadow-md transition cursor-pointer flex items-center gap-1.5 ${
                  isDrillSaved
                    ? 'bg-emerald-700'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                <span>
                  {isSavingDrill ? 'Saving...' : isDrillSaved ? 'Saved! ✓' : editingDrill ? 'Save Changes' : 'Create Drill'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

        </>
      )}

      {/* ON-FIELD LIVE TRAINING RECORDER (full-screen inline on iPhone, modal on iPad/desktop) */}
      <LiveTrainingModal
        isOpen={effectiveIphoneMode === 'desktop' ? showLiveRecorder : effectiveIphoneMode === 'live'}
        inlineScreen={effectiveIphoneMode !== 'desktop'}
        containedInline={!iphoneStandalone}
        onClose={() => setShowLiveRecorder(false)}
        onOpenUpdatePlan={effectiveIphoneMode !== 'desktop' ? switchIphoneToPlan : undefined}
        headerRightSlot={effectiveIphoneMode !== 'desktop' ? iphoneHeaderSlot : undefined}
        teamId={teamId}
        teamName={teamName}
        coachName={coachName}
        players={players}
        drills={drills}
        trainingState={trainingState}
        logs={resolvedTrainingLogs}
        onSaveLogs={handleUpdateLogs}
        onSyncPlayerCombine={onSyncPlayerCombine}
        initialContext={liveRecorderContext}
      />
    </div>
  );
}