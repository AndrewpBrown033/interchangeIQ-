import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Circle,
  Clock,
  Dumbbell,
  Flame,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  TrendingUp,
  Zap,
} from 'lucide-react';
import {
  GIRLS_STRENGTH_PROGRAMS,
  StrengthAgeGroup,
  StrengthExercise,
  StrengthFocus,
} from '../data/girlsStrengthPrograms';
import { COHORT_BENCHMARKS } from '../utils/interchangeIQRubric';
import StrengthMovementDiagram from './StrengthMovementDiagram';

type SessionFilter = 'day-a' | 'day-b' | 'day-c' | 'all';
type FocusFilter = 'all' | 'speed' | 'vertical' | 'plyo';

interface FlattenedExercise extends StrengthExercise {
  sessionId: 'day-a' | 'day-b' | 'day-c';
  sessionTitle: string;
}

const COMPLETED_STORAGE_KEY = 'iiq_strength_completed_v1';
const AGE_STORAGE_KEY = 'iiq_strength_age_v1';

const AGE_GROUPS: { id: StrengthAgeGroup; label: string; sub: string }[] = [
  { id: 'U12', label: 'U/12 Girls', sub: 'Bodyweight & Light DBs (2–5 kg)' },
  { id: 'U14', label: 'U/14 Girls', sub: 'Elastic Power & Free Weights (6–22 kg)' },
  { id: 'U16', label: 'U/16 Girls', sub: 'Contrast Strength-Power (Barbell & Trap Bar)' },
];

const FOCUS_LABELS: Record<StrengthFocus, string> = {
  speed: 'Sprint Speed',
  vertical: 'Vertical Leap',
  both: 'Speed + Leap',
};

export const StrengthProgramView: React.FC = () => {
  const [ageGroup, setAgeGroup] = useState<StrengthAgeGroup>(() => {
    try {
      const saved = localStorage.getItem(AGE_STORAGE_KEY);
      if (saved === 'U12' || saved === 'U14' || saved === 'U16') return saved;
    } catch {}
    return 'U14';
  });

  const [sessionFilter, setSessionFilter] = useState<SessionFilter>('day-a');
  const [focusFilter, setFocusFilter] = useState<FocusFilter>('all');
  const [selectedExerciseId, setSelectedExerciseId] = useState<string>('');

  // Diagram controls
  const [phaseMode, setPhaseMode] = useState<'auto' | 'load' | 'drive'>('auto');
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [showVectors, setShowVectors] = useState<boolean>(true);

  // Completed checklist persisted in localStorage
  const [completedIds, setCompletedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(COMPLETED_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  // Built-in rest countdown timer
  const [restRemaining, setRestRemaining] = useState<number>(0);
  const [restRunning, setRestRunning] = useState<boolean>(false);

  const program = GIRLS_STRENGTH_PROGRAMS[ageGroup];
  const femaleBenchmark = COHORT_BENCHMARKS.Female[ageGroup];

  useEffect(() => {
    try {
      localStorage.setItem(AGE_STORAGE_KEY, ageGroup);
    } catch {}
  }, [ageGroup]);

  useEffect(() => {
    try {
      localStorage.setItem(COMPLETED_STORAGE_KEY, JSON.stringify(completedIds));
    } catch {}
  }, [completedIds]);

  const allProgramExercises: FlattenedExercise[] = useMemo(() => {
    return program.sessions.flatMap((s) =>
      s.exercises.map((ex) => ({
        ...ex,
        sessionId: s.id,
        sessionTitle: s.title,
      }))
    );
  }, [program]);

  const visibleExercises: FlattenedExercise[] = useMemo(() => {
    return allProgramExercises.filter((ex) => {
      const matchesSession = sessionFilter === 'all' || ex.sessionId === sessionFilter;
      const matchesFocus =
        focusFilter === 'all'
          ? true
          : focusFilter === 'plyo'
          ? Boolean(ex.isPlyometric)
          : ex.focus === focusFilter || ex.focus === 'both';
      return matchesSession && matchesFocus;
    });
  }, [allProgramExercises, sessionFilter, focusFilter]);

  // Keep active selection aligned with visible list
  useEffect(() => {
    if (visibleExercises.length === 0) return;
    if (!visibleExercises.some((e) => e.id === selectedExerciseId)) {
      setSelectedExerciseId(visibleExercises[0].id);
      setPhaseMode('auto');
    }
  }, [visibleExercises, selectedExerciseId]);

  const activeIndex = Math.max(
    0,
    visibleExercises.findIndex((e) => e.id === selectedExerciseId)
  );
  const activeExercise = visibleExercises[activeIndex] || visibleExercises[0];

  // Rest timer countdown loop
  useEffect(() => {
    if (!restRunning || restRemaining <= 0) return;
    const timer = window.setInterval(() => {
      setRestRunning((running) => {
        if (!running) return false;
        return true;
      });
      setRestRemaining((prev) => {
        if (prev <= 1) {
          setRestRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [restRunning, restRemaining]);

  const toggleCompleted = (exerciseId: string) => {
    setCompletedIds((prev) =>
      prev.includes(exerciseId)
        ? prev.filter((id) => id !== exerciseId)
        : [...prev, exerciseId]
    );
  };

  const handleResetProgressForAge = () => {
    const ageIds = new Set(allProgramExercises.map((e) => e.id));
    setCompletedIds((prev) => prev.filter((id) => !ageIds.has(id)));
  };

  const ageCompletedCount = allProgramExercises.filter((ex) =>
    completedIds.includes(ex.id)
  ).length;

  const startRestTimer = (seconds: number) => {
    setRestRemaining(seconds);
    setRestRunning(true);
  };

  const selectAdjacent = (delta: number) => {
    if (visibleExercises.length === 0) return;
    const nextIdx =
      (activeIndex + delta + visibleExercises.length) % visibleExercises.length;
    setSelectedExerciseId(visibleExercises[nextIdx].id);
    setPhaseMode('auto');
  };

  return (
    <div className="space-y-6 text-slate-900">
      {/* Top Program Selector & Cohort Benchmarks Header */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-700">
              <Dumbbell className="w-4 h-4" />
              <span>Girls Athletic Development · Speed & Vertical Power</span>
            </div>
            <h3 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              {program.title}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 font-medium">
              {program.developmentalStage} · {program.weeklyFrequency}
            </p>
          </div>

          {/* Age Group Switcher (U/12, U/14, U/16) */}
          <div className="grid grid-cols-3 gap-2 bg-slate-100 p-1.5 rounded-2xl border border-slate-200 shrink-0">
            {AGE_GROUPS.map((g) => {
              const active = ageGroup === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setAgeGroup(g.id)}
                  className={`px-3.5 py-2 rounded-xl text-left transition cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'text-slate-700 hover:bg-white/80'
                  }`}
                >
                  <div className="text-xs sm:text-sm font-black whitespace-nowrap">
                    {g.label}
                  </div>
                  <div
                    className={`text-[11px] font-semibold leading-snug mt-0.5 hidden sm:block ${
                      active ? 'text-slate-300' : 'text-slate-600'
                    }`}
                  >
                    {g.sub}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Program Philosophy + Live Female Combine Benchmarks */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 pt-4 border-t border-slate-100">
          <div className="xl:col-span-7 space-y-3">
            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed font-medium">
              {program.loadPhilosophy}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
              {program.coachingPriorities.map((tip, idx) => (
                <div
                  key={idx}
                  className="bg-slate-50 rounded-xl p-3 border border-slate-200/80"
                >
                  <div className="text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1">
                    Coaching Focus {idx + 1}
                  </div>
                  <p className="text-xs text-slate-700 font-medium leading-snug">
                    {tip}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Synced Female Youth Combine Targets */}
          <div className="xl:col-span-5 bg-slate-950 text-slate-100 rounded-2xl p-5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-black uppercase tracking-wider text-slate-200">
                  Girls {ageGroup} Combine Targets
                </span>
              </div>
              <span className="text-[11px] font-mono tabular-nums text-slate-300">
                {ageCompletedCount}/{allProgramExercises.length} done
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-slate-900 rounded-xl p-3 border border-slate-800">
                <div className="text-[11px] font-bold text-sky-400 uppercase tracking-wider">
                  20 m Sprint Speed
                </div>
                <div className="text-lg font-black font-mono tabular-nums text-white mt-0.5">
                  &le; {femaleBenchmark?.sprint20m?.r5.toFixed(2)}s
                </div>
                <div className="text-[11px] text-slate-300 font-mono tabular-nums">
                  Club goal: &le; {femaleBenchmark?.sprint20m?.r3Max.toFixed(2)}s
                </div>
              </div>

              <div className="bg-slate-900 rounded-xl p-3 border border-slate-800">
                <div className="text-[11px] font-bold text-amber-400 uppercase tracking-wider">
                  Vertical Leap
                </div>
                <div className="text-lg font-black font-mono tabular-nums text-white mt-0.5">
                  &ge; {femaleBenchmark?.vertical?.r5} cm
                </div>
                <div className="text-[11px] text-slate-300 font-mono tabular-nums">
                  Club goal: &ge; {femaleBenchmark?.vertical?.r3Min} cm
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
              <span className="truncate">{program.primaryAdaptation}</span>
              {ageCompletedCount > 0 && (
                <button
                  type="button"
                  onClick={handleResetProgressForAge}
                  className="text-white hover:text-amber-300 underline underline-offset-2 shrink-0 cursor-pointer"
                >
                  Reset week
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Session & Goal Filter Controls Bar */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm px-5 py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setSessionFilter('day-a')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition cursor-pointer whitespace-nowrap ${
              sessionFilter === 'day-a'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Session A · Sprint Speed
          </button>
          <button
            type="button"
            onClick={() => setSessionFilter('day-b')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition cursor-pointer whitespace-nowrap ${
              sessionFilter === 'day-b'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Session B · Vertical Leap
          </button>
          <button
            type="button"
            onClick={() => setSessionFilter('day-c')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition cursor-pointer whitespace-nowrap ${
              sessionFilter === 'day-c'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Session C · AFL Plyometrics
          </button>
          <button
            type="button"
            onClick={() => setSessionFilter('all')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition cursor-pointer whitespace-nowrap ${
              sessionFilter === 'all'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Full Weekly Plan ({allProgramExercises.length})
          </button>
        </div>

        {/* Performance Goal Filter */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mr-1">
            Focus:
          </span>
          {(
            [
              { id: 'all', label: 'All Movements' },
              { id: 'speed', label: 'Sprint Speed' },
              { id: 'vertical', label: 'Vertical Leap' },
              { id: 'plyo', label: 'AFL Plyometrics' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFocusFilter(f.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                focusFilter === f.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Two-Zone Biomechanics Stage + Prescription Deck */}
      {activeExercise && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left Zone (~60%): Interactive Movement Diagram */}
          <div className="xl:col-span-7 space-y-3.5">
            <StrengthMovementDiagram
              exercise={activeExercise}
              phaseMode={phaseMode}
              isPaused={isPaused}
              showVectors={showVectors}
              onTogglePause={() => setIsPaused((p) => !p)}
              onChangePhaseMode={(m) => {
                setPhaseMode(m);
                if (m === 'auto') setIsPaused(false);
              }}
              onToggleVectors={() => setShowVectors((v) => !v)}
            />

            {/* Diagram Stepper Bar */}
            <div className="bg-white rounded-2xl border border-slate-200 px-4 py-2.5 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => selectAdjacent(-1)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-black transition cursor-pointer whitespace-nowrap"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Previous</span>
              </button>

              <div className="text-center min-w-0">
                <div className="text-xs font-mono tabular-nums font-bold text-slate-700">
                  Exercise {activeIndex + 1} of {visibleExercises.length} ·{' '}
                  {activeExercise.sessionId === 'day-a'
                    ? 'Session A'
                    : activeExercise.sessionId === 'day-b'
                    ? 'Session B'
                    : 'Session C · AFL Plyo'}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {activeExercise.biomechanicsTarget}
                </div>
              </div>

              <button
                type="button"
                onClick={() => selectAdjacent(1)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black transition cursor-pointer whitespace-nowrap"
              >
                <span>Next</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Right Zone (~40%): Prescription, Phase Breakdown & Safety Card */}
          <div className="xl:col-span-5 bg-white rounded-3xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
                  {activeExercise.focus === 'speed' ? (
                    <Zap className="w-3.5 h-3.5 text-amber-500" />
                  ) : (
                    <Flame className="w-3.5 h-3.5 text-emerald-600" />
                  )}
                  <span>
                    {FOCUS_LABELS[activeExercise.focus]}
                    {activeExercise.isPlyometric ? ' · AFL Plyo' : ''} · {activeExercise.equipment}
                  </span>
                </div>
                <h4 className="text-lg font-black text-slate-900 mt-0.5 leading-snug">
                  {activeExercise.name}
                </h4>
              </div>

              <button
                type="button"
                onClick={() => toggleCompleted(activeExercise.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer shrink-0 ${
                  completedIds.includes(activeExercise.id)
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                }`}
              >
                {completedIds.includes(activeExercise.id) ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Done</span>
                  </>
                ) : (
                  <>
                    <Circle className="w-4 h-4" />
                    <span>Mark Done</span>
                  </>
                )}
              </button>
            </div>

            {/* Numeric Prescription Strip (Tabular Numerals) */}
            <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-2xl p-3 border border-slate-200/80">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">Sets</div>
                <div className="text-base font-black font-mono tabular-nums text-slate-900">
                  {activeExercise.sets}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">Reps / Dist</div>
                <div className="text-sm font-black font-mono tabular-nums text-slate-900">
                  {activeExercise.reps}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">Rest</div>
                <div className="text-base font-black font-mono tabular-nums text-slate-900">
                  {activeExercise.restSec}s
                </div>
              </div>
              <div className="col-span-3 pt-2 border-t border-slate-200/80 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-700">
                  Load: <strong className="text-slate-900">{activeExercise.loadGuidance}</strong>
                </span>
                <span className="font-mono tabular-nums text-[11px] text-slate-600">
                  {activeExercise.tempo}
                </span>
              </div>
            </div>

            {/* Interactive Rest Countdown Timer */}
            <div className="flex items-center justify-between gap-2 bg-slate-900 text-white rounded-2xl px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-400" />
                <div>
                  <div className="text-[11px] uppercase tracking-wider font-bold text-slate-300">
                    Set Recovery Timer
                  </div>
                  <div className="text-sm font-black font-mono tabular-nums">
                    {restRemaining > 0
                      ? `${Math.floor(restRemaining / 60)}:${String(restRemaining % 60).padStart(2, '0')}`
                      : `${activeExercise.restSec}s recommended`}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {restRemaining > 0 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setRestRunning((r) => !r)}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1 cursor-pointer"
                    >
                      {restRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{restRunning ? 'Pause' : 'Resume'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRestRunning(false);
                        setRestRemaining(0);
                      }}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                      title="Reset Rest Timer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => startRestTimer(activeExercise.restSec)}
                    className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black cursor-pointer whitespace-nowrap"
                  >
                    Start {activeExercise.restSec}s Rest
                  </button>
                )}
              </div>
            </div>

            {/* Interactive Phase 1 & Phase 2 Technique Cues */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setPhaseMode(phaseMode === 'load' ? 'auto' : 'load')}
                className={`w-full text-left p-3 rounded-2xl border transition cursor-pointer ${
                  phaseMode === 'load'
                    ? 'bg-amber-50 border-amber-400'
                    : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-black text-slate-900 mb-1">
                  <span>1 · {activeExercise.phase1Label}</span>
                  <span className="text-[11px] font-bold uppercase text-amber-700">
                    {phaseMode === 'load' ? 'Diagram Locked' : 'Inspect Pose'}
                  </span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed font-medium">
                  {activeExercise.phase1Cue}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setPhaseMode(phaseMode === 'drive' ? 'auto' : 'drive')}
                className={`w-full text-left p-3 rounded-2xl border transition cursor-pointer ${
                  phaseMode === 'drive'
                    ? 'bg-emerald-50 border-emerald-500'
                    : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-black text-slate-900 mb-1">
                  <span>2 · {activeExercise.phase2Label}</span>
                  <span className="text-[11px] font-bold uppercase text-emerald-700">
                    {phaseMode === 'drive' ? 'Diagram Locked' : 'Inspect Pose'}
                  </span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed font-medium">
                  {activeExercise.phase2Cue}
                </p>
              </button>
            </div>

            {/* Female Youth Form & ACL Protection Note */}
            <div className="bg-sky-50 border border-sky-200 rounded-2xl p-3.5 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
              <div>
                <div className="text-[11px] font-black uppercase tracking-wider text-sky-900">
                  Girls {ageGroup} Technique & Knee Safety
                </div>
                <p className="text-xs text-sky-950 font-medium leading-relaxed mt-0.5">
                  {activeExercise.femaleYouthSafetyNote}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full Session Schedule List (Click any movement to inspect diagram) */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h4 className="text-sm font-black text-slate-900">
              {sessionFilter === 'all'
                ? `Girls ${ageGroup} Full Weekly Strength & AFL Plyometrics Schedule`
                : program.sessions.find((s) => s.id === sessionFilter)?.title}
            </h4>
            <p className="text-xs text-slate-600 font-medium">
              {sessionFilter === 'all'
                ? 'Click any exercise row to load its animated movement diagram and coaching cues above.'
                : program.sessions.find((s) => s.id === sessionFilter)?.subtitle}
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums font-bold text-slate-600">
            {visibleExercises.length} exercises shown
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {visibleExercises.map((ex, idx) => {
            const isSelected = activeExercise?.id === ex.id;
            const isDone = completedIds.includes(ex.id);
            return (
              <div
                key={ex.id}
                onClick={() => {
                  setSelectedExerciseId(ex.id);
                  setPhaseMode('auto');
                }}
                className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition cursor-pointer ${
                  isSelected ? 'bg-indigo-50/75' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCompleted(ex.id);
                    }}
                    className={`mt-0.5 sm:mt-0 shrink-0 cursor-pointer ${
                      isDone ? 'text-emerald-600' : 'text-slate-400 hover:text-slate-600'
                    }`}
                    title={isDone ? 'Completed' : 'Mark Completed'}
                  >
                    {isDone ? <CheckCircle2 className="w-5 h-5" /> : <Circle className="w-5 h-5" />}
                  </button>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-mono tabular-nums font-black text-slate-500">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span
                        className={`text-sm font-black ${
                          isDone ? 'line-through text-slate-500' : 'text-slate-900'
                        }`}
                      >
                        {ex.name}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 font-medium mt-0.5">
                      {FOCUS_LABELS[ex.focus]}
                      {ex.isPlyometric ? ' · AFL Plyo' : ''} · {ex.equipment} · {ex.loadGuidance}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-4 pl-8 sm:pl-0 shrink-0">
                  <div className="text-right">
                    <div className="text-xs font-black font-mono tabular-nums text-slate-900">
                      {ex.sets} × {ex.reps}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500">
                      Rest {ex.restSec}s · {ex.tempo}
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg text-xs font-black whitespace-nowrap ${
                      isSelected
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {isSelected ? 'Viewing' : 'View Diagram'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default StrengthProgramView;
