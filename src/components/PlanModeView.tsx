import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Player, Rotation, Plan } from '../types';
import { POSITIONS, POSITION_GROUPS } from '../constants';
import ThreeWayRotationModal from './ThreeWayRotationModal';
import {
  ArrowLeft,
  Trash2,
  RotateCcw,
  Plus,
  ArrowRight,
  Repeat,
  ChevronDown,
  Layers,
  Sparkles,
  CheckCircle2,
  XCircle,
  Zap,
  RefreshCw,
  ArrowUp,
  Clock,
  Play,
  Pause,
  Save,
  UserPlus,
  Calendar,
  Circle,
  Eye,
  Filter,
  Sliders,
  Tag,
  Hourglass,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen
} from 'lucide-react';

interface PlanModeViewProps {
  onClose: () => void;
  onNavigateToGameDay?: () => void;
  players: Player[];
  onUpdatePlayers: (players: Player[]) => void;
  lineup: Record<string, string>;
  onUpdateLineup: (lineup: Record<string, string>) => void;
  rotations: Rotation[];
  onUpdateRotations: (rotations: Rotation[]) => void;
  plans: Plan[];
  onUpdatePlans: (plans: Plan[]) => void;
  currentQuarter?: number;
  activePlanIds?: string[];
  onTogglePlanRunning?: (planId: string) => void;
  teamName?: string;
  activeTeamId?: string | null;
}

const POSITION_DESCRIPTIONS: Record<string, string> = {
  'RBP': 'Right Back Pkt',
  'FB': 'Full Back',
  'LBP': 'Left Back Pkt',
  'RBF': 'Right Back Flank',
  'RHB': 'Right Back Flank',
  'CHB': 'Ctr Half Back',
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
  'RHF': 'Right Half Fwd',
  'CHF': 'Ctr Half Fwd',
  'LHF': 'Left Half Fwd',
  'RFP': 'Right Fwd Pkt',
  'FF': 'Full Forward',
  'LFP': 'Left Fwd Pkt',
};

// Signature color palettes for distinct visual plan grouping
export const PLAN_COLOR_PALETTES = [
  {
    id: 'blue',
    name: 'Blue',
    hex: '#2563eb',
    darkHex: '#1d4ed8',
    bg: 'bg-blue-600',
    lightBg: 'bg-blue-50 text-blue-800 border-blue-200',
    border: 'border-blue-500',
    ring: 'ring-blue-400',
    text: 'text-blue-600',
    badge: 'bg-blue-600 text-white',
  },
  {
    id: 'emerald',
    name: 'Emerald',
    hex: '#059669',
    darkHex: '#047857',
    bg: 'bg-emerald-600',
    lightBg: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    border: 'border-emerald-500',
    ring: 'ring-emerald-400',
    text: 'text-emerald-600',
    badge: 'bg-emerald-600 text-white',
  },
  {
    id: 'purple',
    name: 'Purple',
    hex: '#7c3aed',
    darkHex: '#6d28d9',
    bg: 'bg-purple-600',
    lightBg: 'bg-purple-50 text-purple-800 border-purple-200',
    border: 'border-purple-500',
    ring: 'ring-purple-400',
    text: 'text-purple-600',
    badge: 'bg-purple-600 text-white',
  },
  {
    id: 'amber',
    name: 'Amber',
    hex: '#d97706',
    darkHex: '#b45309',
    bg: 'bg-amber-600',
    lightBg: 'bg-amber-50 text-amber-900 border-amber-200',
    border: 'border-amber-500',
    ring: 'ring-amber-400',
    text: 'text-amber-700',
    badge: 'bg-amber-600 text-white',
  },
  {
    id: 'rose',
    name: 'Rose',
    hex: '#e11d48',
    darkHex: '#be123c',
    bg: 'bg-rose-600',
    lightBg: 'bg-rose-50 text-rose-800 border-rose-200',
    border: 'border-rose-500',
    ring: 'ring-rose-400',
    text: 'text-rose-600',
    badge: 'bg-rose-600 text-white',
  },
  {
    id: 'cyan',
    name: 'Cyan',
    hex: '#0891b2',
    darkHex: '#0e7490',
    bg: 'bg-cyan-600',
    lightBg: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    border: 'border-cyan-500',
    ring: 'ring-cyan-400',
    text: 'text-cyan-700',
    badge: 'bg-cyan-600 text-white',
  },
];

export function getPlanColor(planId: string, plans: Plan[]) {
  const idx = plans.findIndex((p) => p.id === planId);
  const safeIdx = idx >= 0 ? idx : 0;
  return PLAN_COLOR_PALETTES[safeIdx % PLAN_COLOR_PALETTES.length];
}

export default function PlanModeView({
  onClose,
  onNavigateToGameDay,
  players,
  onUpdatePlayers,
  lineup,
  onUpdateLineup,
  rotations,
  onUpdateRotations,
  plans,
  onUpdatePlans,
  currentQuarter = 1,
  activePlanIds = [],
  onTogglePlanRunning,
  teamName = 'Active Squad',
  activeTeamId,
}: PlanModeViewProps) {
  // Scoped plans strictly for the active team
  const scopedPlans = useMemo(() => {
    const filtered = plans.filter((p) => !p.teamId || !activeTeamId || p.teamId === activeTeamId);
    if (filtered.length > 0) return filtered;
    return [{ id: `plan-${activeTeamId || 'default'}-q1`, name: 'Q1 Rotation', teamId: activeTeamId || undefined }];
  }, [plans, activeTeamId]);

  const validPlayerIds = useMemo(() => new Set(players.map((p) => p.id)), [players]);

  // Multi-Plan Visibility: array of plan IDs currently shown on the visual overlay, or ['all']
  const [selectedPlanIds, setSelectedPlanIds] = useState<string[]>(() => {
    return scopedPlans.map((p) => p.id);
  });

  // Keep selectedPlanIds valid when plans list changes
  useEffect(() => {
    if (scopedPlans.length > 0) {
      setSelectedPlanIds((prev) => {
        const valid = prev.filter((id) => id === 'all' || scopedPlans.some((p) => p.id === id));
        return valid.length > 0 ? valid : scopedPlans.map((p) => p.id);
      });
    }
  }, [scopedPlans]);

  // Target plan that newly staged substitutes attach to
  const [activeTargetPlanId, setActiveTargetPlanId] = useState<string>(scopedPlans[0]?.id || 'default');

  useEffect(() => {
    if (!scopedPlans.some((p) => p.id === activeTargetPlanId)) {
      setActiveTargetPlanId(scopedPlans[0]?.id || 'default');
    }
  }, [scopedPlans, activeTargetPlanId]);

  const [selectedQuarter, setSelectedQuarter] = useState<number>(currentQuarter);
  // Time selector for staging planned moves
  const [selectedMinute, setSelectedMinute] = useState<number>(7);
  const [isUntimedMode, setIsUntimedMode] = useState<boolean>(false);
  const [showThreeWayModal, setShowThreeWayModal] = useState(false);
  const [mobileTab, setMobileTab] = useState<'bench' | 'pitch' | 'queue'>('pitch');
  // Lets the coach hide either the Bench (left) or Queue (right) desktop column so the field
  // pitch in the middle — the main working area — gets more room.
  const [isBenchColumnCollapsed, setIsBenchColumnCollapsed] = useState<boolean>(false);
  const [isQueueColumnCollapsed, setIsQueueColumnCollapsed] = useState<boolean>(false);
  const [queuePlanFilter, setQueuePlanFilter] = useState<string>('all');

  // Link selection state for rotation linking
  const [selectedSource, setSelectedSource] = useState<{ type: 'bench' | 'field'; id: string; slot?: string } | null>(null);

  // "Create a Substitute" staging
  const [substituteMode, setSubstituteMode] = useState(true);
  const [pendingMoves, setPendingMoves] = useState<Rotation[]>([]);
  const [isSavingPending, setIsSavingPending] = useState<boolean>(false);
  const [isPendingSaved, setIsPendingSaved] = useState<boolean>(false);

  // Which move (pending or already-saved) is currently selected
  const [selectedMoveId, setSelectedMoveId] = useState<string | null>(null);

  // Check if a plan is currently visible
  const isPlanVisible = (planId: string) => {
    if (selectedPlanIds.includes('all')) return true;
    return selectedPlanIds.includes(planId);
  };

  const isAllPlansVisible = selectedPlanIds.includes('all') || (scopedPlans.length > 0 && selectedPlanIds.length === scopedPlans.length);

  const togglePlanVisibility = (planId: string) => {
    if (selectedPlanIds.includes('all')) {
      // Switch from all to all except this plan
      setSelectedPlanIds(scopedPlans.map((p) => p.id).filter((id) => id !== planId));
      return;
    }

    if (selectedPlanIds.includes(planId)) {
      if (selectedPlanIds.length === 1) {
        // Don't deselect the last one, just keep it
        return;
      }
      setSelectedPlanIds(selectedPlanIds.filter((id) => id !== planId));
    } else {
      setSelectedPlanIds([...selectedPlanIds, planId]);
    }
  };

  const handleShowAllPlans = () => {
    setSelectedPlanIds(scopedPlans.map((p) => p.id));
  };

  const handleSelectSinglePlanOnly = (planId: string) => {
    setSelectedPlanIds([planId]);
    setActiveTargetPlanId(planId);
  };

  // Filter rotations for selected quarter, visible plans, and ONLY valid players on this team
  const qRotations = useMemo(() => {
    return rotations.filter((r) => {
      if (!r) return false;
      const matchQuarter = r.quarter === selectedQuarter;
      const matchPlan = isPlanVisible(r.planId);
      const matchTeam = !r.teamId || !activeTeamId || r.teamId === activeTeamId;
      const validPlayers = validPlayerIds.has(r.outId) && validPlayerIds.has(r.inId);
      return matchQuarter && matchPlan && matchTeam && validPlayers;
    });
  }, [rotations, selectedQuarter, selectedPlanIds, activeTeamId, validPlayerIds]);

  // Split into moves built visually in Plan Mode vs pre-built ones
  const plannedMoves = qRotations.filter((r) => r.origin === 'planMode');
  const scheduledRotations = qRotations.filter((r) => r.origin !== 'planMode');

  // Offline-safe local staging key scoped to team and plan
  const pendingStorageKey = `iiq_planmode_pending_${activeTeamId || 'default'}_${activeTargetPlanId}_q${selectedQuarter}`;
  const hasLoadedPendingRef = useRef<string | null>(null);

  useEffect(() => {
    if (hasLoadedPendingRef.current === pendingStorageKey) return;
    hasLoadedPendingRef.current = pendingStorageKey;
    try {
      const raw = localStorage.getItem(pendingStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      // Clean out any pending moves referencing foreign or missing players
      const validPending = (Array.isArray(parsed) ? parsed : []).filter(
        (r) => validPlayerIds.has(r.outId) && validPlayerIds.has(r.inId)
      );
      setPendingMoves(validPending);
    } catch {
      setPendingMoves([]);
    }
    setSelectedSource(null);
    setSelectedMoveId(null);
  }, [pendingStorageKey, validPlayerIds]);

  useEffect(() => {
    try {
      if (pendingMoves.length > 0) {
        localStorage.setItem(pendingStorageKey, JSON.stringify(pendingMoves));
      } else {
        localStorage.removeItem(pendingStorageKey);
      }
    } catch {
      // Local storage fallback
    }
  }, [pendingMoves, pendingStorageKey]);

  // Active field vs bench (strictly filtered by valid team players)
  const activeFieldPids = useMemo(() => {
    return new Set(Object.values(lineup).filter((pid) => validPlayerIds.has(pid)));
  }, [lineup, validPlayerIds]);

  const benchPlayers = useMemo(() => {
    return players.filter((p) => p.status === 'available' && !activeFieldPids.has(p.id));
  }, [players, activeFieldPids]);

  // Helper time format
  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  // Helper energy calculation
  const getEnergyPct = (p: Player) => {
    if (p.status === 'injured') return 0;
    const secs = p.active || 0;
    if (secs > 1500) return 60;
    if (secs > 1000) return 75;
    if (secs > 600) return 88;
    if (secs > 200) return 93;
    return 100;
  };

  // Connect two selected entities (field or bench)
  const handleEntityClick = (entity: { type: 'bench' | 'field'; id: string; slot?: string }) => {
    if (!selectedSource) {
      setSelectedSource(entity);
    } else if (selectedSource.id === entity.id) {
      setSelectedSource(null);
    } else {
      stageSubstitute(selectedSource, entity);
    }
  };

  const stageSubstitute = (
    from: { type: 'bench' | 'field'; id: string; slot?: string },
    to: { type: 'bench' | 'field'; id: string; slot?: string }
  ) => {
    if (from.id === to.id) return;
    const pOut = players.find((p) => p.id === from.id);
    const pIn = players.find((p) => p.id === to.id);
    if (!pOut || !pIn) return;

    const isBenchSwap = from.type === 'bench' || to.type === 'bench';
    const targetPlan = scopedPlans.find((p) => p.id === activeTargetPlanId) || scopedPlans[0];

    const newRot: Rotation = {
      id: `rot-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      planId: targetPlan?.id || 'default-plan',
      teamId: activeTeamId || undefined,
      quarter: selectedQuarter,
      minute: isUntimedMode ? 0 : selectedMinute,
      isUntimed: isUntimedMode,
      type: isBenchSwap ? 'bench' : 'onfield',
      outId: pOut.id,
      inId: pIn.id,
      outSlot: from.type === 'field' ? from.slot : undefined,
      inSlot: to.type === 'field' ? to.slot : undefined,
      out: isBenchSwap
        ? `OFF (${from.slot || 'Bench'}) #${pOut.number} ${pOut.name}`
        : `FROM (${from.slot || 'Field'}) #${pOut.number} ${pOut.name}`,
      inn: isBenchSwap
        ? `ON (${to.slot || 'Bench'}) #${pIn.number} ${pIn.name}`
        : `TO (${to.slot || 'Field'}) #${pIn.number} ${pIn.name}`,
      note: isBenchSwap
        ? (isUntimedMode ? 'Planned Interchange (Untimed)' : 'Bench Interchange')
        : (isUntimedMode ? 'Planned Position Swap (Untimed)' : 'On-Field Position Swap'),
      applied: false,
      status: 'scheduled',
      origin: 'planMode',
    };

    setPendingMoves((prev) => [...prev, newRot]);
    // Destination player/slot becomes the next source for fast chained substitutions
    setSelectedSource({ type: to.type, id: to.id, slot: to.slot });
    setSelectedMoveId(newRot.id);
  };

  const handleUpdateMoveMinute = (rotId: string, newMinute: number) => {
    const clamped = Math.max(1, Math.min(30, newMinute));
    // Check if in pendingMoves
    if (pendingMoves.some((r) => r.id === rotId)) {
      setPendingMoves((prev) => prev.map((r) => (r.id === rotId ? { ...r, minute: clamped } : r)));
      return;
    }
    // Otherwise update saved rotations
    onUpdateRotations(rotations.map((r) => (r.id === rotId ? { ...r, minute: clamped } : r)));
  };

  const handleRemovePendingMove = (rotId: string) => {
    setPendingMoves((prev) => prev.filter((r) => r.id !== rotId));
    if (selectedMoveId === rotId) setSelectedMoveId(null);
  };

  const handleRemoveSavedRotation = (rotId: string) => {
    onUpdateRotations(rotations.filter((r) => r.id !== rotId));
    if (selectedMoveId === rotId) setSelectedMoveId(null);
  };

  const handleDiscardPending = () => {
    setPendingMoves([]);
    setSelectedMoveId(null);
  };

  // Commits every staged substitute into the shared rotations list
  const handleSaveChanges = () => {
    if (pendingMoves.length === 0) return;
    setIsSavingPending(true);
    const existingMaxSeq = plannedMoves.reduce((max, r) => Math.max(max, r.planSeq || 0), 0);
    const toSave = pendingMoves.map((r, i) => ({ ...r, planSeq: existingMaxSeq + i + 1 }));
    onUpdateRotations([...rotations, ...toSave]);
    setPendingMoves([]);
    setSelectedMoveId(toSave[toSave.length - 1]?.id || null);
    setIsSavingPending(false);
    setIsPendingSaved(true);
    setTimeout(() => {
      setIsPendingSaved(false);
    }, 1200);
  };

  const handleClearQueue = () => {
    onUpdateRotations(rotations.filter((r) => r.quarter !== selectedQuarter));
    setPendingMoves([]);
    setSelectedMoveId(null);
  };

  // Applies selected move to the live game lineup
  const handleApplySelectedToGame = () => {
    const rot = [...plannedMoves, ...scheduledRotations].find((r) => r.id === selectedMoveId);
    if (!rot) return;

    const nextLineup = { ...lineup };
    const outSlot = Object.keys(lineup).find((k) => lineup[k] === rot.outId);
    const inSlot = Object.keys(lineup).find((k) => lineup[k] === rot.inId);

    if (outSlot && inSlot) {
      nextLineup[outSlot] = rot.inId;
      nextLineup[inSlot] = rot.outId;
    } else if (outSlot) {
      nextLineup[outSlot] = rot.inId;
    }

    onUpdateLineup(nextLineup);
    onUpdateRotations(
      rotations.map((r) => (r.id === rot.id ? { ...r, applied: true, status: 'applied' } : r))
    );
    setSelectedMoveId(null);
  };

  // Reference timer for planning
  const QUARTER_LENGTH_SECONDS = 15 * 60;
  const [clockRunning, setClockRunning] = useState(false);
  const [clockRemaining, setClockRemaining] = useState(QUARTER_LENGTH_SECONDS);

  useEffect(() => {
    if (!clockRunning) return;
    const interval = setInterval(() => {
      setClockRemaining((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [clockRunning]);

  useEffect(() => {
    if (clockRemaining === 0) setClockRunning(false);
  }, [clockRemaining]);

  const resetClock = () => {
    setClockRunning(false);
    setClockRemaining(QUARTER_LENGTH_SECONDS);
  };

  // Numbering and display mappings
  const orderedPlanMoves = [...plannedMoves].sort((a, b) => (a.planSeq || 0) - (b.planSeq || 0) || a.minute - b.minute);
  const allDisplayedPlanMoves = [...orderedPlanMoves, ...pendingMoves];
  const planMoveNumberByPlayer: Record<string, number> = {};
  const planMoveNumberByRotId: Record<string, number> = {};
  const planMovePlanIdByPlayer: Record<string, string> = {};

  allDisplayedPlanMoves.forEach((r, idx) => {
    const n = idx + 1;
    planMoveNumberByPlayer[r.outId] = n;
    planMoveNumberByPlayer[r.inId] = n;
    planMovePlanIdByPlayer[r.outId] = r.planId;
    planMovePlanIdByPlayer[r.inId] = r.planId;
    planMoveNumberByRotId[r.id] = n;
  });

  return (
    <div className="space-y-4 relative font-sans select-none text-slate-900 w-full flex flex-col">
      {/* Top Page Header */}
      <div
        className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 rounded-2xl border border-blue-900/30 shadow-sm text-white"
        style={{ backgroundColor: '#030345' }}
      >
        {/* Left: Title & Squad Context */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center font-black text-lg shrink-0 shadow-xs">
            🏟️
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-black tracking-tight text-[#f2f3f6]">Visual Oval Plan Overlay</h2>
              <span className="px-2 py-0.5 bg-[var(--cyan)] text-black font-black text-[10px] rounded-md uppercase">
                Q{selectedQuarter}
              </span>
              {plans.length > 1 && (
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 bg-blue-500/20 text-blue-200 border border-blue-400/30 rounded-md text-[10px] font-bold">
                  <Layers className="w-3 h-3 text-blue-300" />
                  {isAllPlansVisible ? `All ${plans.length} Plans Visible` : `${selectedPlanIds.length} of ${plans.length} Plans Visible`}
                </span>
              )}
            </div>
            <p className="text-xs text-blue-200 font-semibold mt-0.5">
              Tactical oval layout, scheduled substitution timeline, and multi-plan groupings • {teamName}
            </p>
          </div>
        </div>

        {/* Center: Quarter Switcher & Clock */}
        <div className="flex flex-wrap items-center gap-2.5 justify-between lg:justify-center">
          {/* Quarter Pills Q1 Q2 Q3 Q4 */}
          <div className="flex bg-white/10 p-1 rounded-xl border border-white/15 gap-1">
            {[1, 2, 3, 4].map((q) => (
              <button
                key={q}
                onClick={() => setSelectedQuarter(q)}
                className={`px-3 py-1 text-xs font-black rounded-lg transition cursor-pointer ${
                  selectedQuarter === q
                    ? 'bg-[var(--cyan)] text-slate-950 shadow-xs'
                    : 'text-slate-200 hover:text-white hover:bg-white/10'
                }`}
              >
                Q{q}
              </button>
            ))}
          </div>

          {/* Quarter Reference Clock */}
          <div
            className="flex items-center gap-1.5 bg-white/10 px-2.5 py-1 rounded-xl border border-white/15"
            title="Local reference clock for planning moves"
          >
            <Clock className={`w-3.5 h-3.5 ${clockRunning ? 'text-emerald-400 animate-pulse' : 'text-[var(--cyan)]'}`} />
            <span className="font-mono font-black text-sm text-white tabular-nums">
              {formatTime(clockRemaining)}
            </span>
            <button
              onClick={() => setClockRunning(!clockRunning)}
              className={`p-1 rounded-md transition cursor-pointer ${
                clockRunning ? 'bg-amber-500 text-black hover:bg-amber-400' : 'bg-emerald-600 text-white hover:bg-emerald-500'
              }`}
              title={clockRunning ? 'Pause reference clock' : 'Start reference clock'}
            >
              {clockRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            </button>
            <button
              onClick={resetClock}
              className="p-1 rounded-md bg-white/10 hover:bg-white/20 text-slate-300 transition cursor-pointer"
              title="Reset clock"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-2 justify-end">
          <button
            onClick={() => setShowThreeWayModal(true)}
            className="px-3 py-1.5 text-xs font-black bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl transition cursor-pointer flex items-center gap-1.5 shadow-xs shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>3-Way Builder</span>
          </button>

          {onNavigateToGameDay && (
            <button
              onClick={onNavigateToGameDay}
              className="px-3 py-1.5 text-xs font-black bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition cursor-pointer flex items-center gap-1.5 shadow-xs shrink-0"
              title="Navigate to Game Day Scorecard"
            >
              <Play className="w-3.5 h-3.5 text-emerald-300" />
              <span>Game Day</span>
            </button>
          )}

          <button
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-bold bg-white/10 hover:bg-white/20 text-white rounded-xl transition cursor-pointer flex items-center gap-1.5 shrink-0 border border-white/20"
            title="Return to Table View"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
        </div>
      </div>

      {/* MULTI-PLAN SELECTOR & VISUAL GROUPING BAR */}
      <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-black text-slate-700 uppercase tracking-wider shrink-0 pr-1">
            <Layers className="w-4 h-4 text-indigo-600" />
            <span>Visible Plans:</span>
          </div>

          {/* Show All Plans Button */}
          <button
            onClick={handleShowAllPlans}
            className={`px-2.5 py-1 rounded-lg text-xs font-black transition cursor-pointer flex items-center gap-1.5 border ${
              isAllPlansVisible
                ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>All Plans ({scopedPlans.length})</span>
          </button>

          {/* Individual Plan Badges & Toggles */}
          {scopedPlans.map((p, idx) => {
            const pColor = getPlanColor(p.id, scopedPlans);
            const isVisible = isPlanVisible(p.id);
            const isRunning = activePlanIds.includes(p.id);
            const planMoveCount = rotations.filter((r) => r.planId === p.id && r.quarter === selectedQuarter).length;

            return (
              <div
                key={p.id}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-xs font-extrabold transition ${
                  isVisible
                    ? `${pColor.lightBg} ${pColor.border} shadow-xs ring-1 ${pColor.ring}`
                    : 'bg-slate-50 text-slate-400 border-slate-200 opacity-60'
                }`}
              >
                {/* Plan Color Swatch / Checkbox */}
                <button
                  type="button"
                  onClick={() => togglePlanVisibility(p.id)}
                  className="flex items-center gap-1.5 cursor-pointer"
                  title={isVisible ? `Hide ${p.name}` : `Show ${p.name}`}
                >
                  <span
                    className="w-3 h-3 rounded-full border border-white shrink-0 shadow-xs"
                    style={{ backgroundColor: pColor.hex }}
                  />
                  <span className="truncate max-w-[120px] sm:max-w-[160px]">{p.name}</span>
                  <span className="text-[10px] px-1 py-0.2 rounded-full bg-white/80 border border-slate-200 text-slate-700 font-bold">
                    {planMoveCount}
                  </span>
                </button>

                {/* Is Running in Live Game Tag */}
                {onTogglePlanRunning && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onTogglePlanRunning(p.id);
                    }}
                    className={`ml-1 px-1.5 py-0.2 rounded text-[9px] font-black uppercase cursor-pointer border ${
                      isRunning
                        ? 'bg-emerald-600 text-white border-emerald-700'
                        : 'bg-slate-100 text-slate-500 border-slate-300 hover:bg-slate-200'
                    }`}
                    title={isRunning ? 'Active on game day (click to pause)' : 'Paused on game day (click to run)'}
                  >
                    {isRunning ? 'Run' : 'Off'}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Target Plan Selector for newly created moves */}
        <div className="flex items-center gap-2 shrink-0 bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-200">
          <span className="text-[11px] font-bold text-slate-500">Staging into:</span>
          <select
            value={activeTargetPlanId}
            onChange={(e) => setActiveTargetPlanId(e.target.value)}
            className="bg-white text-slate-900 font-extrabold text-xs px-2 py-1 rounded-lg border border-slate-300 focus:outline-none cursor-pointer"
          >
            {scopedPlans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Container Panel */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden min-h-[620px] flex flex-col">
        {/* Mobile Subheader Tab Switcher */}
        <div className="flex md:hidden bg-slate-900 text-white border-b border-slate-800 p-1.5 gap-1 shrink-0">
          <button
            onClick={() => setMobileTab('bench')}
            className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-black transition flex items-center justify-center gap-1.5 cursor-pointer ${
              mobileTab === 'bench' ? 'bg-amber-500 text-slate-950 shadow-xs' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <span>Bench ({benchPlayers.length})</span>
          </button>

          <button
            onClick={() => setMobileTab('pitch')}
            className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-black transition flex items-center justify-center gap-1.5 cursor-pointer ${
              mobileTab === 'pitch' ? 'bg-amber-500 text-slate-950 shadow-xs' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <span>Field Pitch</span>
          </button>

          <button
            onClick={() => setMobileTab('queue')}
            className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-black transition flex items-center justify-center gap-1.5 cursor-pointer ${
              mobileTab === 'queue' ? 'bg-amber-500 text-slate-950 shadow-xs' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <span>Queue ({qRotations.length + pendingMoves.length})</span>
          </button>
        </div>

        {/* Desktop Panel Toggle Bar */}
        <div className="hidden md:flex items-center gap-2 bg-slate-900 text-white border-b border-slate-800 px-3 py-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsBenchColumnCollapsed((prev) => !prev)}
            className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-black transition cursor-pointer text-slate-300 hover:bg-white/10 hover:text-white"
            title={isBenchColumnCollapsed ? 'Show Bench panel' : 'Hide Bench panel for a bigger field view'}
          >
            {isBenchColumnCollapsed ? <PanelLeftOpen className="w-3.5 h-3.5" /> : <PanelLeftClose className="w-3.5 h-3.5" />}
            <span>{isBenchColumnCollapsed ? 'Show Bench' : 'Hide Bench'}</span>
          </button>
          <div className="flex-1" />
          <button
            type="button"
            onClick={() => setIsQueueColumnCollapsed((prev) => !prev)}
            className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-black transition cursor-pointer text-slate-300 hover:bg-white/10 hover:text-white"
            title={isQueueColumnCollapsed ? 'Show Queue panel' : 'Hide Queue panel for a bigger field view'}
          >
            <span>{isQueueColumnCollapsed ? 'Show Queue' : 'Hide Queue'}</span>
            {isQueueColumnCollapsed ? <PanelRightOpen className="w-3.5 h-3.5" /> : <PanelRightClose className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Main Workspace Layout */}
        <div className="flex-1 grid grid-cols-12 overflow-hidden bg-[#f3f4f6]">
          {/* LEFT COLUMN: BENCH & TIME CONTROLS */}
          <div
            className={`col-span-12 md:col-span-3 lg:col-span-3 border-r border-slate-200 bg-[#f8fafc] flex-col overflow-hidden ${
              mobileTab === 'bench' ? (isBenchColumnCollapsed ? 'flex md:hidden' : 'flex') : (isBenchColumnCollapsed ? 'hidden' : 'hidden md:flex')
            }`}
          >
            {/* Create a Substitute Staging Panel with Minute & Quarter Timing Controls */}
            <div className="p-3 border-b border-slate-200 bg-white shrink-0 space-y-2.5">
              <button
                onClick={() => setSubstituteMode(!substituteMode)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl font-black text-xs transition cursor-pointer border ${
                  substituteMode
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:border-slate-400'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <UserPlus className="w-3.5 h-3.5 text-amber-400" />
                  <span>Create a Substitute</span>
                </span>
                {substituteMode && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
              </button>

              {/* TIMING SELECTION FOR PLANNED MOVE */}
              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 space-y-2">
                {/* Mode Selector: Timed vs Untimed */}
                <div className="flex items-center bg-white border border-slate-200 rounded-lg p-0.5 text-[10px] font-black">
                  <button
                    type="button"
                    onClick={() => setIsUntimedMode(false)}
                    className={`flex-1 py-1 rounded-md transition cursor-pointer flex items-center justify-center gap-1 ${
                      !isUntimedMode
                        ? 'bg-amber-500 text-slate-950 font-black shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Clock className="w-3 h-3" />
                    <span>Timed ({selectedMinute}m)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsUntimedMode(true)}
                    className={`flex-1 py-1 rounded-md transition cursor-pointer flex items-center justify-center gap-1 ${
                      isUntimedMode
                        ? 'bg-indigo-600 text-white font-black shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Hourglass className="w-3 h-3" />
                    <span>Untimed (No Set Time)</span>
                  </button>
                </div>

                {!isUntimedMode ? (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black text-slate-700 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-amber-600" />
                        <span>Scheduled Time:</span>
                      </span>
                      <span className="text-xs font-extrabold text-amber-700 bg-amber-100/80 px-2 py-0.5 rounded-md border border-amber-300 font-mono">
                        Q{selectedQuarter} @ {selectedMinute}:00m
                      </span>
                    </div>

                    {/* Minute Stepper */}
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => setSelectedMinute((prev) => Math.max(1, prev - 1))}
                        className="px-2 py-1 bg-white border border-slate-300 rounded-lg text-slate-700 font-black text-xs hover:bg-slate-100 cursor-pointer"
                        title="1 minute earlier"
                      >
                        -1m
                      </button>

                      <div className="flex-1 flex items-center justify-center gap-1 bg-white border border-slate-200 rounded-lg py-0.5">
                        <span className="text-xs font-black text-slate-800 font-mono">{selectedMinute}</span>
                        <span className="text-[10px] text-slate-500 font-semibold">min mark</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelectedMinute((prev) => Math.min(30, prev + 1))}
                        className="px-2 py-1 bg-white border border-slate-300 rounded-lg text-slate-700 font-black text-xs hover:bg-slate-100 cursor-pointer"
                        title="1 minute later"
                      >
                        +1m
                      </button>
                    </div>

                    {/* Quick Minute Preset Pills */}
                    <div className="flex flex-wrap gap-1">
                      {[2, 5, 7, 10, 12, 15].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setSelectedMinute(m)}
                          className={`flex-1 py-0.5 text-[10px] font-black rounded border transition cursor-pointer ${
                            selectedMinute === m
                              ? 'bg-amber-500 text-slate-950 border-amber-600 shadow-xs'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {m}'
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="bg-indigo-50/80 border border-indigo-200 p-2.5 rounded-lg text-[11px] text-indigo-950 space-y-1">
                    <div className="flex items-center gap-1.5 font-extrabold text-indigo-900">
                      <Hourglass className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Planned Rotation (Untimed)</span>
                    </div>
                    <p className="text-indigo-800 text-[10.5px] leading-tight">
                      This rotation will be saved for <b>Q{selectedQuarter}</b> without a fixed minute. Review & apply it on Game Day whenever ready.
                    </p>
                  </div>
                )}
              </div>

              {substituteMode && (
                <p className="text-[10.5px] text-slate-500 font-semibold leading-snug">
                  {!selectedSource
                    ? '1. Tap a player on the field to substitute out.'
                    : '2. Now tap a bench player (interchange) or field player (infield swap).'}
                  <br />
                  <span className="text-slate-700 font-bold">
                    {isUntimedMode
                      ? `Planned for Q${selectedQuarter} (Untimed • Ready on Call).`
                      : `Planned for Q${selectedQuarter} @ ${selectedMinute} min mark.`}
                  </span>
                </p>
              )}

              {/* Pending Staged Substitutions Banner */}
              {pendingMoves.length > 0 && (
                <div className="flex flex-col gap-2 bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black text-amber-900">
                      {pendingMoves.length} Staged — Not Saved
                    </span>
                    <span className="text-[9px] font-bold text-amber-700 bg-amber-200/60 px-1.5 py-0.5 rounded">
                      Q{selectedQuarter}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={handleSaveChanges}
                      disabled={isSavingPending}
                      className={`flex-1 py-1.5 text-xs font-black text-white rounded-lg transition cursor-pointer flex items-center justify-center gap-1.5 shadow-xs ${
                        isPendingSaved ? 'bg-emerald-700' : 'bg-emerald-600 hover:bg-emerald-500'
                      }`}
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{isSavingPending ? 'Saving...' : isPendingSaved ? 'Saved! ✓' : 'Save Changes'}</span>
                    </button>
                    <button
                      onClick={handleDiscardPending}
                      className="px-2.5 py-1.5 text-xs font-bold bg-white hover:bg-red-50 text-red-600 border border-red-200 rounded-lg transition cursor-pointer"
                      title="Discard all pending moves"
                    >
                      Discard
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Bench Header */}
            <div className="p-3 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-xs uppercase tracking-wider text-slate-700">BENCH</span>
                <span className="w-5 h-5 rounded-full bg-slate-200 text-slate-700 font-bold text-[11px] flex items-center justify-center">
                  {benchPlayers.length}
                </span>
              </div>
              <span className="text-[10px] text-slate-400 font-semibold">Tap to swap on</span>
            </div>

            {/* Bench Player Cards List */}
            <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
              {benchPlayers.map((p) => {
                const energyPct = getEnergyPct(p);
                const isSelected = selectedSource?.id === p.id;

                return (
                  <div
                    key={p.id}
                    onClick={() => handleEntityClick({ type: 'bench', id: p.id })}
                    className={`p-1.5 rounded-lg border transition-all cursor-pointer flex items-center justify-between gap-2 shadow-xs ${
                      isSelected
                        ? 'bg-amber-50/80 border-2 border-slate-900 ring-2 ring-slate-900/20 shadow-sm scale-[1.01]'
                        : 'bg-white border-slate-200/90 hover:border-slate-400'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className={`w-6 h-6 rounded-md font-black text-white text-[11px] flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-orange-600'
                            : Number(p.number) % 4 === 0
                            ? 'bg-orange-600'
                            : Number(p.number) % 3 === 0
                            ? 'bg-blue-600'
                            : Number(p.number) % 2 === 0
                            ? 'bg-purple-600'
                            : 'bg-slate-900'
                        }`}
                      >
                        {p.number}
                      </div>

                      <div className="min-w-0 flex flex-col justify-center">
                        <div className="font-extrabold text-[11px] text-slate-900 truncate leading-tight">
                          {p.name.split(' ').length > 1
                            ? `${p.name.split(' ')[0][0]}. ${p.name.split(' ').slice(1).join(' ')}`
                            : p.name}
                        </div>
                        <div className="text-[10px] text-slate-500 font-bold flex items-center gap-2 leading-tight">
                          <span>{formatTime(p.active || 314)}</span>
                          <span>{energyPct}%</span>
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 flex items-center justify-center text-[6px] text-white font-black ${
                              energyPct < 20
                                ? 'bg-red-500'
                                : energyPct < 70
                                ? 'bg-amber-400'
                                : 'bg-emerald-500'
                            }`}
                          >
                            {energyPct < 20 && '!'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              {benchPlayers.length === 0 && (
                <div className="p-6 text-center text-slate-400 text-xs italic">All players active on field</div>
              )}
            </div>
          </div>

          {/* CENTER COLUMN: AFL PITCH CANVAS WITH MULTI-PLAN CONNECTING ARROWS */}
          <div
            className={`col-span-12 flex-col relative items-center justify-center p-2 sm:p-3 overflow-hidden bg-[#f3f4f6] ${
              (() => {
                const bothCollapsed = isBenchColumnCollapsed && isQueueColumnCollapsed;
                const oneCollapsed = isBenchColumnCollapsed !== isQueueColumnCollapsed;
                const spanClass = bothCollapsed ? 'md:col-span-12' : oneCollapsed ? 'md:col-span-9' : 'md:col-span-6';
                return `${spanClass} ${mobileTab === 'pitch' ? 'flex' : 'hidden md:flex'}`;
              })()
            }`}
          >
            {/* Pitch Visual Plan Legend Strip */}
            <div className="w-full max-w-[550px] mb-2 flex flex-wrap items-center justify-between gap-1 px-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {plans
                  .filter((p) => isPlanVisible(p.id))
                  .map((p) => {
                    const pColor = getPlanColor(p.id, plans);
                    const movesCount = qRotations.filter((r) => r.planId === p.id).length;
                    return (
                      <div
                        key={p.id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/90 border border-slate-200 shadow-2xs text-[10px] font-extrabold text-slate-800"
                      >
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: pColor.hex }} />
                        <span className="truncate max-w-[110px]">{p.name}</span>
                        <span className="text-slate-500">({movesCount})</span>
                      </div>
                    );
                  })}
              </div>

              <span className="text-[10px] text-slate-500 font-bold">
                {qRotations.length + pendingMoves.length} total moves in Q{selectedQuarter}
              </span>
            </div>

            {/* EXACT AFL PITCH CANVAS */}
            <div className="field relative select-none w-full max-w-[550px] my-auto">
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
                  <ArrowUp className="w-4 h-4 stroke-[3] text-emerald-400 animate-pulse" />
                  <div className="w-0.5 h-10 bg-gradient-to-t from-emerald-500/20 via-emerald-400/80 to-emerald-300 rounded-full my-1"></div>
                  <span className="text-[7px] font-black uppercase tracking-widest text-emerald-300 [writing-mode:vertical-lr] rotate-180">
                    ATTACK
                  </span>
                </div>
              </div>

              {/* SVG CONNECTING ARROWS — Color-coded by plan with custom markers */}
              <svg
                className="absolute inset-0 w-full h-full pointer-events-none z-30"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
              >
                <defs>
                  {/* Dynamic Markers for each plan color */}
                  {PLAN_COLOR_PALETTES.map((pal) => (
                    <marker
                      key={`marker-${pal.id}`}
                      id={`afl-arrow-${pal.id}`}
                      viewBox="0 0 10 10"
                      refX="7.5"
                      refY="5"
                      markerWidth="4.5"
                      markerHeight="4.5"
                      markerUnits="userSpaceOnUse"
                      orient="auto-start-reverse"
                    >
                      <path
                        d="M 1.5 1.5 L 8 5 L 1.5 8.5"
                        fill="none"
                        stroke={pal.hex}
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    </marker>
                  ))}
                  <marker
                    id="afl-arrow-pending"
                    viewBox="0 0 10 10"
                    refX="7.5"
                    refY="5"
                    markerWidth="4.5"
                    markerHeight="4.5"
                    markerUnits="userSpaceOnUse"
                    orient="auto-start-reverse"
                  >
                    <path
                      d="M 1.5 1.5 L 8 5 L 1.5 8.5"
                      fill="none"
                      stroke="#d97706"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  </marker>
                </defs>

                {(() => {
                  const movesToDraw = [...pendingMoves];
                  if (selectedMoveId) {
                    const selRot = [...plannedMoves, ...scheduledRotations].find((r) => r.id === selectedMoveId);
                    if (selRot && !movesToDraw.some((m) => m.id === selRot.id)) {
                      movesToDraw.push(selRot);
                    }
                  } else {
                    // Draw all visible planned moves across all active plans!
                    plannedMoves.forEach((pm) => {
                      if (!movesToDraw.some((m) => m.id === pm.id)) {
                        movesToDraw.push(pm);
                      }
                    });
                  }

                  if (movesToDraw.length === 0) return null;

                  return movesToDraw.map((rot) => {
                    const isPending = pendingMoves.some((r) => r.id === rot.id);
                    const isSelected = selectedMoveId === rot.id;
                    const moveSeq = planMoveNumberByRotId[rot.id];
                    const planColor = getPlanColor(rot.planId, plans);
                    const planObj = plans.find((p) => p.id === rot.planId);

                    const outSlot = rot.outSlot || Object.keys(lineup).find((k) => lineup[k] === rot.outId);
                    const inSlot = rot.inSlot || Object.keys(lineup).find((k) => lineup[k] === rot.inId);

                    const outPosConfig = outSlot ? POSITIONS.find(([sn]) => sn === outSlot) : null;
                    const inPosConfig = inSlot ? POSITIONS.find(([sn]) => sn === inSlot) : null;

                    let x1 = outPosConfig ? outPosConfig[2] : 5;
                    let y1 = outPosConfig ? outPosConfig[3] : 50;
                    let x2 = inPosConfig ? inPosConfig[2] : 50;
                    let y2 = inPosConfig ? inPosConfig[3] : 50;

                    if (outPosConfig && !inPosConfig) {
                      x2 = 5;
                      y2 = y1;
                    } else if (!outPosConfig && inPosConfig) {
                      x1 = 5;
                      y1 = y2;
                    } else if (!outPosConfig && !inPosConfig) {
                      return null;
                    }

                    const mx = (x1 + x2) / 2;
                    const my = (y1 + y2) / 2;
                    const strokeColor = isPending ? '#d97706' : planColor.hex;
                    const markerId = isPending ? 'url(#afl-arrow-pending)' : `url(#afl-arrow-${planColor.id})`;

                    return (
                      <g key={rot.id}>
                        <line
                          x1={`${x1}%`}
                          y1={`${y1}%`}
                          x2={`${x2}%`}
                          y2={`${y2}%`}
                          stroke={strokeColor}
                          strokeWidth={isSelected ? '3.2' : '2.2'}
                          strokeLinecap="round"
                          strokeDasharray={isPending ? '4,3' : '6,4'}
                          vectorEffect="non-scaling-stroke"
                          markerEnd={markerId}
                          opacity={isSelected ? 1 : 0.88}
                        />
                        {moveSeq !== undefined && (
                          <g>
                            <circle
                              cx={`${mx}%`}
                              cy={`${my}%`}
                              r="2.5"
                              fill={isPending ? '#d97706' : planColor.hex}
                              stroke="#ffffff"
                              strokeWidth="0.7"
                            />
                            <text
                              x={`${mx}%`}
                              y={`${my}%`}
                              textAnchor="middle"
                              dominantBaseline="central"
                              fill="#ffffff"
                              fontSize="2.4"
                              fontWeight="900"
                            >
                              {moveSeq}
                            </text>
                            {/* Minute badge near the midpoint */}
                            <rect
                              x={`${mx - 3.8}%`}
                              y={`${my + 2.8}%`}
                              width="7.6%"
                              height="2.4%"
                              rx="1.2"
                              fill="#0f172a"
                              opacity="0.85"
                            />
                            <text
                              x={`${mx}%`}
                              y={`${my + 4.1}%`}
                              textAnchor="middle"
                              dominantBaseline="central"
                              fill="#ffffff"
                              fontSize="1.6"
                              fontWeight="bold"
                            >
                              {rot.minute}'m
                            </text>
                          </g>
                        )}
                      </g>
                    );
                  });
                })()}
              </svg>

              {/* FIELD POSITIONS */}
              {POSITIONS.map(([slotName, label, x, y]) => {
                const pid = lineup[slotName];
                const p = pid ? players.find((x) => x.id === pid) : null;
                const energyPct = p ? getEnergyPct(p) : 100;
                const isSelected = selectedSource?.id === pid;
                const moveNum = pid ? planMoveNumberByPlayer[pid] : undefined;
                const movePlanId = pid ? planMovePlanIdByPlayer[pid] : undefined;
                const movePlanColor = movePlanId ? getPlanColor(movePlanId, plans) : null;
                const isPendingMove = pid ? pendingMoves.some((r) => r.outId === pid || r.inId === pid) : false;
                const isScheduledOnly = pid
                  ? scheduledRotations.some((r) => r.outId === pid || r.inId === pid) && !moveNum
                  : false;

                return (
                  <div
                    key={slotName}
                    onClick={() => {
                      if (p) {
                        handleEntityClick({ type: 'field', id: p.id, slot: slotName });
                      } else if (selectedSource) {
                        const pSource = players.find((x) => x.id === selectedSource.id);
                        if (pSource) {
                          if (selectedSource.type === 'bench') {
                            const updated = { ...lineup, [slotName]: pSource.id };
                            onUpdateLineup(updated);
                          } else if (selectedSource.type === 'field' && selectedSource.slot) {
                            const updated = { ...lineup };
                            delete updated[selectedSource.slot];
                            updated[slotName] = pSource.id;
                            onUpdateLineup(updated);
                          }
                          setSelectedSource(null);
                        }
                      }
                    }}
                    className={`slot flex items-center justify-center transition-all ${
                      ['R', 'ROV', 'RR', 'C', 'CHF', 'CHB', 'FF', 'FB'].includes(slotName) ? 'key' : ''
                    } ${
                      isSelected
                        ? 'ring-4 ring-inset ring-slate-900 shadow-[0_0_10px_rgba(15,23,42,0.6)] z-40'
                        : isPendingMove
                        ? 'ring-2 ring-inset ring-amber-500 z-30'
                        : moveNum
                        ? `ring-2 ring-inset ${movePlanColor?.ring || 'ring-orange-500'} z-30`
                        : isScheduledOnly
                        ? 'ring-2 ring-inset ring-slate-400 z-30'
                        : selectedSource
                        ? 'hover:ring-2 hover:ring-inset hover:ring-emerald-400 cursor-pointer'
                        : ''
                    }`}
                    style={{ left: `${x}%`, top: `${y}%` }}
                  >
                    {moveNum && (
                      <div
                        className={`absolute -top-2 -left-2 z-50 w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-black text-white border-2 border-white shadow-md ${
                          isPendingMove ? 'bg-amber-500' : movePlanColor?.bg || 'bg-blue-600'
                        }`}
                        title={
                          isPendingMove
                            ? `Pending substitute #${moveNum} (not yet saved)`
                            : `Planned move #${moveNum} • ${plans.find((pl) => pl.id === movePlanId)?.name || 'Plan'}`
                        }
                      >
                        {moveNum}
                      </div>
                    )}
                    {p ? (
                      <div
                        className={`relative overflow-hidden w-full h-full rounded-xl bg-white p-1 shadow-md border flex items-center gap-1.5 transition-all select-none ${
                          isSelected
                            ? 'border-2 border-slate-900 ring-2 ring-slate-900/30'
                            : isPendingMove
                            ? 'border-2 border-amber-500 ring-1 ring-amber-300'
                            : moveNum
                            ? `border-2 ${movePlanColor?.border || 'border-blue-500'} ring-1 ${movePlanColor?.ring || 'ring-blue-300'}`
                            : isScheduledOnly
                            ? 'border-2 border-slate-400 ring-1 ring-slate-300'
                            : 'border-slate-300 hover:border-slate-400'
                        }`}
                      >
                        {/* Jumper Number Box */}
                        <div
                          className={`w-6.5 h-6.5 sm:w-8 sm:h-8 rounded-md font-black text-white text-[10px] sm:text-[12px] flex items-center justify-center shrink-0 shadow-xs ${
                            POSITION_GROUPS.FWD.includes(slotName)
                              ? 'bg-[#ea580c]'
                              : POSITION_GROUPS.MID.includes(slotName)
                              ? 'bg-[#1d4ed8]'
                              : POSITION_GROUPS.DEF.includes(slotName)
                              ? 'bg-[#15803d]'
                              : 'bg-[#7e22ce]'
                          }`}
                        >
                          {p.number}
                        </div>

                        {/* Player Name & Stats */}
                        <div className="flex-1 min-w-0 flex flex-col justify-between h-full py-0.5 text-left">
                          <div
                            className="font-extrabold text-[9px] sm:text-[11px] text-slate-900 truncate leading-none"
                            title={p.name}
                          >
                            {p.nick ||
                              (p.name.split(' ').length > 1
                                ? `${p.name.split(' ')[0][0]}. ${p.name.split(' ').slice(1).join(' ')}`
                                : p.name)}
                          </div>

                          <div className="flex items-center justify-between gap-0.5 leading-none text-[7px] sm:text-[8.5px] font-black text-slate-600">
                            <span className="px-1 py-0.5 rounded bg-slate-100 text-slate-700 uppercase font-black tracking-tighter">
                              {label}
                            </span>
                            <span>{formatTime(p.active || 314)}</span>
                            <span className="text-slate-800">{energyPct}%</span>
                            <span
                              className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full shrink-0 ${
                                energyPct < 30
                                  ? 'bg-red-500 animate-pulse'
                                  : energyPct < 70
                                  ? 'bg-amber-400'
                                  : 'bg-emerald-500'
                              }`}
                            />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center w-full h-full text-center p-0.5 sm:p-1 cursor-pointer">
                        <span className="text-amber-300 font-black text-[10px] sm:text-[12px] leading-none mb-0.5 tracking-wider uppercase">
                          {label}
                        </span>
                        <span
                          className="hidden sm:block text-[8px] text-white/70 font-extrabold truncate max-w-full leading-tight mb-1"
                          title={POSITION_DESCRIPTIONS[slotName] || slotName}
                        >
                          {POSITION_DESCRIPTIONS[slotName] || slotName}
                        </span>
                        <span className="text-[7px] sm:text-[8px] font-black uppercase text-white/50 border border-dashed border-white/20 bg-white/5 px-1 py-0.5 rounded-sm sm:rounded-md hover:bg-white/15 transition-all">
                          + Assign
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* DEF / FWD DIRECTION INDICATOR */}
              <div className="absolute bottom-3 right-4 z-20 flex flex-col items-center gap-0.5 text-[8px] font-black text-slate-700/80 uppercase tracking-wider">
                <span>DEF</span>
                <div className="w-4 h-4 rounded-full border border-slate-700/60 flex items-center justify-center text-[9px]">
                  ↓
                </div>
                <span>FWD</span>
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: QUEUE & PLAN-GROUPED MOVES */}
          <div
            className={`col-span-12 md:col-span-3 lg:col-span-3 border-l border-slate-200 bg-white text-slate-900 flex-col overflow-hidden ${
              mobileTab === 'queue' ? (isQueueColumnCollapsed ? 'flex md:hidden' : 'flex') : (isQueueColumnCollapsed ? 'hidden' : 'hidden md:flex')
            }`}
          >
            {/* Header Bar */}
            <div className="p-3 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
              <div className="flex items-center gap-1.5">
                <span className="font-extrabold text-xs tracking-wider text-orange-600">Planned Moves</span>
                <span className="w-5 h-5 rounded-full bg-red-500 text-white font-black text-[10px] flex items-center justify-center">
                  {qRotations.length + pendingMoves.length}
                </span>
              </div>

              <span className="text-[11px] font-black uppercase text-slate-900 tracking-wider italic">
                Q{selectedQuarter} Timeline
              </span>
            </div>

            {/* Queue Plan Filter Selector if multiple plans exist */}
            {plans.length > 1 && (
              <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto">
                <span className="text-[10px] font-black text-slate-500 shrink-0">Filter Queue:</span>
                <button
                  type="button"
                  onClick={() => setQueuePlanFilter('all')}
                  className={`px-2 py-0.5 rounded text-[10px] font-extrabold transition cursor-pointer shrink-0 border ${
                    queuePlanFilter === 'all'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  All ({qRotations.length + pendingMoves.length})
                </button>
                {plans.map((p) => {
                  const pColor = getPlanColor(p.id, plans);
                  const count = [...qRotations, ...pendingMoves].filter((r) => r.planId === p.id).length;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setQueuePlanFilter(p.id)}
                      className={`px-2 py-0.5 rounded text-[10px] font-extrabold transition cursor-pointer shrink-0 border flex items-center gap-1 ${
                        queuePlanFilter === p.id
                          ? `${pColor.bg} text-white ${pColor.border}`
                          : `${pColor.lightBg} border-slate-200`
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-white" />
                      <span className="truncate max-w-[80px]">{p.name}</span>
                      <span>({count})</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Move List */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-4 bg-white">
              {qRotations.length === 0 && pendingMoves.length === 0 && (
                <div className="text-center py-8 px-2 space-y-2">
                  <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                    <RefreshCw className="w-5 h-5" />
                  </div>
                  <div className="font-extrabold text-xs text-slate-700">No Rotations Queued for Q{selectedQuarter}</div>
                  <p className="text-[11px] text-slate-500 font-medium leading-relaxed">
                    Set a time mark (e.g. 7m) on the left and tap two players on the field to schedule a substitute.
                  </p>
                </div>
              )}

              {/* PENDING — NOT SAVED */}
              {pendingMoves.length > 0 && (
                <MoveSection
                  title="Staged — Not Saved"
                  count={pendingMoves.length}
                  accent="amber"
                  onClearAll={handleDiscardPending}
                  clearLabel="Discard All"
                >
                  {pendingMoves
                    .filter((r) => queuePlanFilter === 'all' || r.planId === queuePlanFilter)
                    .map((rot) => {
                      const planColor = getPlanColor(rot.planId, plans);
                      const planObj = plans.find((p) => p.id === rot.planId);
                      return (
                        <MoveCard
                          key={rot.id}
                          rot={rot}
                          players={players}
                          plans={plans}
                          planObj={planObj}
                          planColor={planColor}
                          seq={planMoveNumberByRotId[rot.id]}
                          accent="amber"
                          isSelected={selectedMoveId === rot.id}
                          onSelect={() => setSelectedMoveId(selectedMoveId === rot.id ? null : rot.id)}
                          onRemove={() => handleRemovePendingMove(rot.id)}
                          onUpdateMinute={(newMin) => handleUpdateMoveMinute(rot.id, newMin)}
                        />
                      );
                    })}
                </MoveSection>
              )}

              {/* PLANNED MOVES — built & saved in Plan Mode */}
              {plannedMoves.length > 0 && (
                <MoveSection title="Planned Moves" count={plannedMoves.length} accent="orange">
                  {orderedPlanMoves
                    .filter((r) => queuePlanFilter === 'all' || r.planId === queuePlanFilter)
                    .map((rot) => {
                      const planColor = getPlanColor(rot.planId, plans);
                      const planObj = plans.find((p) => p.id === rot.planId);
                      return (
                        <MoveCard
                          key={rot.id}
                          rot={rot}
                          players={players}
                          plans={plans}
                          planObj={planObj}
                          planColor={planColor}
                          seq={planMoveNumberByRotId[rot.id]}
                          accent="orange"
                          isSelected={selectedMoveId === rot.id}
                          isApplied={rot.applied}
                          onSelect={() => setSelectedMoveId(selectedMoveId === rot.id ? null : rot.id)}
                          onRemove={() => handleRemoveSavedRotation(rot.id)}
                          onUpdateMinute={(newMin) => handleUpdateMoveMinute(rot.id, newMin)}
                        />
                      );
                    })}
                </MoveSection>
              )}

              {/* SCHEDULED ROTATIONS */}
              {scheduledRotations.length > 0 && (
                <MoveSection
                  title="Scheduled Rotations"
                  count={scheduledRotations.length}
                  accent="slate"
                  icon={<Calendar className="w-3.5 h-3.5 text-slate-500" />}
                >
                  {scheduledRotations
                    .filter((r) => queuePlanFilter === 'all' || r.planId === queuePlanFilter)
                    .map((rot) => {
                      const planColor = getPlanColor(rot.planId, plans);
                      const planObj = plans.find((p) => p.id === rot.planId);
                      return (
                        <MoveCard
                          key={rot.id}
                          rot={rot}
                          players={players}
                          plans={plans}
                          planObj={planObj}
                          planColor={planColor}
                          accent="slate"
                          isSelected={selectedMoveId === rot.id}
                          isApplied={rot.applied}
                          onSelect={() => setSelectedMoveId(selectedMoveId === rot.id ? null : rot.id)}
                          onRemove={() => handleRemoveSavedRotation(rot.id)}
                          onUpdateMinute={(newMin) => handleUpdateMoveMinute(rot.id, newMin)}
                        />
                      );
                    })}
                </MoveSection>
              )}
            </div>

            {/* Action Footer Buttons */}
            <div className="p-3 border-t border-slate-200 bg-white grid grid-cols-2 gap-2 shrink-0">
              <button
                onClick={handleClearQueue}
                className="py-2 px-3 font-extrabold text-[11px] rounded-lg border border-slate-300 text-slate-700 bg-white hover:bg-slate-50 transition cursor-pointer uppercase tracking-wider text-center"
              >
                CLEAR ALL
              </button>
              <button
                onClick={handleApplySelectedToGame}
                disabled={!selectedMoveId || pendingMoves.some((r) => r.id === selectedMoveId)}
                title={
                  !selectedMoveId
                    ? 'Select a planned or scheduled move first'
                    : pendingMoves.some((r) => r.id === selectedMoveId)
                    ? 'Save this move before applying it to the game'
                    : 'Apply this move to the live lineup'
                }
                className={`py-2 px-3 font-extrabold text-[11px] rounded-lg border transition uppercase tracking-wider text-center ${
                  selectedMoveId && !pendingMoves.some((r) => r.id === selectedMoveId)
                    ? 'bg-slate-900 hover:bg-slate-800 text-white border-slate-900 cursor-pointer shadow-xs'
                    : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                }`}
              >
                APPLY TO GAME
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 3-Way Set Rotation Generator Modal */}
      <ThreeWayRotationModal
        isOpen={showThreeWayModal}
        onClose={() => setShowThreeWayModal(false)}
        players={players}
        lineup={lineup}
        plans={scopedPlans}
        currentPlanId={activeTargetPlanId}
        onUpdatePlans={onUpdatePlans}
        rotations={rotations}
        onUpdateRotations={onUpdateRotations}
        activeTeamId={activeTeamId}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Move Section & Card Presentational Components
// ---------------------------------------------------------------------------

function MoveSection({
  title,
  count,
  accent,
  icon,
  children,
  onClearAll,
  clearLabel,
}: {
  title: string;
  count: number;
  accent: 'amber' | 'orange' | 'slate';
  icon?: React.ReactNode;
  children: React.ReactNode;
  onClearAll?: () => void;
  clearLabel?: string;
}) {
  const badgeClasses = {
    amber: 'border-amber-500/80 text-amber-700 bg-amber-50',
    orange: 'border-orange-500/80 text-slate-900 bg-orange-50',
    slate: 'border-slate-400/80 text-slate-600 bg-slate-50',
  }[accent];

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between pb-2 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <div
            className={`w-6 h-6 rounded-full border-2 font-extrabold text-xs flex items-center justify-center ${badgeClasses}`}
          >
            {count}
          </div>
          <div className="font-extrabold text-xs text-slate-900 flex items-center gap-1.5">
            {icon}
            <span>{title}</span>
          </div>
        </div>
        {onClearAll && (
          <button
            onClick={onClearAll}
            className="text-[10px] font-bold text-red-600 hover:text-red-700 transition cursor-pointer"
          >
            {clearLabel || 'Clear All'}
          </button>
        )}
      </div>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

function MoveCard({
  rot,
  players,
  plans,
  planObj,
  planColor,
  seq,
  accent,
  isSelected,
  isApplied,
  onSelect,
  onRemove,
  onUpdateMinute,
}: {
  rot: Rotation;
  players: Player[];
  plans: Plan[];
  planObj?: Plan;
  planColor?: {
    id: string;
    hex: string;
    bg: string;
    lightBg: string;
    border: string;
    text: string;
  };
  seq?: number;
  accent: 'amber' | 'orange' | 'slate';
  isSelected: boolean;
  isApplied?: boolean;
  onSelect: () => void;
  onRemove: () => void;
  onUpdateMinute?: (newMinute: number) => void;
}) {
  const pOut = players.find((p) => p.id === rot.outId);
  const pIn = players.find((p) => p.id === rot.inId);
  const isBench =
    rot.type === 'bench' ||
    rot.out.toUpperCase().startsWith('OFF') ||
    rot.inn.toUpperCase().startsWith('ON') ||
    rot.out.toLowerCase().includes('bench') ||
    rot.inn.toLowerCase().includes('bench');

  const is3Way = rot.groupId || rot.groupType === '3-way' || (rot.note && rot.note.includes('3-Way'));

  const getCleanPosLabel = (str: string) => {
    return (
      str
        .replace(/^(OFF|ON|FROM|TO|Pos A|Pos B)\s*/i, '')
        .replace(/^\(([^\)]+)\)/, '$1')
        .trim()
        .split(' ')[0] || 'Field'
    );
  };

  const ringClass = isSelected
    ? accent === 'amber'
      ? 'border-amber-600 ring-2 ring-amber-300 bg-amber-50/60'
      : accent === 'orange'
      ? 'border-orange-600 ring-2 ring-orange-300 bg-orange-50/60'
      : 'border-slate-600 ring-2 ring-slate-300 bg-slate-100'
    : 'border-slate-200 bg-slate-50/80 hover:bg-slate-50';

  const badgeBg = accent === 'amber' ? 'bg-amber-500' : planColor?.bg || 'bg-blue-600';

  return (
    <div
      onClick={onSelect}
      className={`p-2.5 rounded-xl border transition flex flex-col gap-2 text-xs cursor-pointer ${ringClass}`}
      title={isSelected ? "Selected — showing this move's arrow on the field" : "Tap to see this move's path on the field"}
    >
      {/* Top Meta Header: Plan Badge, Grouping Tag, and Scheduled Time */}
      <div className="flex items-center justify-between gap-1.5 pb-1 border-b border-slate-200/60">
        <div className="flex flex-wrap items-center gap-1 min-w-0">
          {/* Sequence Number */}
          {seq !== undefined && (
            <div
              className={`shrink-0 w-4.5 h-4.5 rounded-full text-white font-black text-[9px] flex items-center justify-center ${badgeBg}`}
            >
              {seq}
            </div>
          )}

          {/* Plan Name Badge */}
          {planObj && (
            <span
              className={`px-1.5 py-0.2 rounded text-[9.5px] font-black truncate max-w-[110px] ${
                planColor?.lightBg || 'bg-blue-50 text-blue-700'
              }`}
            >
              📋 {planObj.name}
            </span>
          )}

          {/* 3-Way or Infield Grouping Badge */}
          {is3Way ? (
            <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-purple-100 text-purple-800 border border-purple-200">
              🔄 3-Way Set
            </span>
          ) : !isBench ? (
            <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-blue-100 text-blue-800 border border-blue-200">
              ⚡ Infield
            </span>
          ) : null}
        </div>

        {/* Scheduled Time Stepper & Badge */}
        <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
          {rot.isUntimed || rot.minute === 0 ? (
            <div className="flex items-center bg-indigo-50 border border-indigo-200 rounded-md px-1.5 py-0.5 gap-1 text-[10px] font-black text-indigo-950 shadow-2xs">
              <Hourglass className="w-3 h-3 text-indigo-600" />
              <span>Untimed • On Call</span>
            </div>
          ) : (
            <div className="flex items-center bg-white border border-slate-200 rounded-md px-1 py-0.2 gap-1 text-[10px] font-black text-amber-800 font-mono shadow-2xs">
              <Clock className="w-3 h-3 text-amber-600" />
              <span>{rot.minute}:00m</span>
            </div>
          )}

          {onUpdateMinute && !rot.isUntimed && rot.minute > 0 && (
            <div className="flex items-center">
              <button
                type="button"
                onClick={() => onUpdateMinute(rot.minute - 1)}
                className="w-4 h-4 rounded bg-slate-200 hover:bg-slate-300 text-slate-800 text-[10px] font-black flex items-center justify-center cursor-pointer"
                title="1 min earlier"
              >
                -
              </button>
              <button
                type="button"
                onClick={() => onUpdateMinute(rot.minute + 1)}
                className="w-4 h-4 rounded bg-slate-200 hover:bg-slate-300 text-slate-800 text-[10px] font-black flex items-center justify-center ml-0.5 cursor-pointer"
                title="1 min later"
              >
                +
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Players Involved */}
      <div className="space-y-1 min-w-0">
        {pOut && (
          <div className="flex items-center gap-1.5 font-extrabold text-slate-900 truncate">
            <span
              className={`text-[9px] font-black uppercase px-1.5 py-0.2 rounded shrink-0 ${
                isBench
                  ? 'bg-red-100 text-red-700 border border-red-200'
                  : 'bg-blue-100 text-blue-700 border border-blue-200'
              }`}
            >
              {isBench ? 'OFF' : 'FROM'}
            </span>
            <span className={`text-[11px] font-black ${isBench ? 'text-red-600' : 'text-blue-600'}`}>
              #{pOut.number}
            </span>
            <span className="truncate">{pOut.name}</span>
            <span className="text-[9px] text-slate-500 font-semibold uppercase">({getCleanPosLabel(rot.out)})</span>
          </div>
        )}

        {pIn && (
          <div className="flex items-center gap-1.5 font-extrabold text-slate-900 truncate">
            <span
              className={`text-[9px] font-black uppercase px-1.5 py-0.2 rounded shrink-0 ${
                isBench
                  ? 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                  : 'bg-purple-100 text-purple-700 border border-purple-200'
              }`}
            >
              {isBench ? 'ON' : 'TO'}
            </span>
            <span className={`text-[11px] font-black ${isBench ? 'text-emerald-600' : 'text-purple-600'}`}>
              #{pIn.number}
            </span>
            <span className="truncate">{pIn.name}</span>
            <span className="text-[9px] text-slate-500 font-semibold uppercase">({getCleanPosLabel(rot.inn)})</span>
          </div>
        )}
      </div>

      {/* Footer: Applied Status & Trash */}
      <div className="flex items-center justify-between pt-1 border-t border-slate-100">
        {isApplied ? (
          <span className="inline-block text-[9px] font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded">
            ✓ Applied to game
          </span>
        ) : (
          <span className="text-[9px] text-slate-400 font-bold">Scheduled Q{rot.quarter}</span>
        )}

        <button
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="p-1 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition shrink-0 cursor-pointer"
          title="Remove rotation"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}