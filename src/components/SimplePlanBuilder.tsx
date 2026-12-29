import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Compass,
  Minus,
  Play,
  Plus,
  Search,
  Timer,
  X,
} from 'lucide-react';
import type { Drill, TrainingPlan } from '../types';
import { filterDrills } from '../utils/drillSearch';

export type PlanBuilderStep = 'edit' | 'picker' | 'ready';

interface SimplePlanBuilderProps {
  plan: TrainingPlan | null;
  allPlans: TrainingPlan[];
  drills: Drill[];
  isCreatingNew?: boolean;
  onCancelCreateNew?: () => void;
  onSavePlan: (payload: {
    id?: string;
    name: string;
    date: string;
    targetMins: number;
    drills: string[];
  }) => string;
  onSelectPlanId: (planId: string) => void;
  onCreateNewPlanDraft: () => void;
  onPreviewDrill: (drillId: string) => void;
  onRunPlanLive: (planId: string, firstDrillId?: string) => void;
  onOpenStudio: (planId: string, firstDrillId?: string) => void;
  onBack?: () => void;
}

const DEFAULT_TARGET_MINS = 60;

function formatTodayFriendly(): string {
  try {
    return new Date().toLocaleDateString('en-AU', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
  } catch {
    return 'Today';
  }
}

function parseNumericPlayers(playersStr: string): number | null {
  const m = String(playersStr || '').match(/\d+/);
  return m ? parseInt(m[0], 10) : null;
}

function matchesAgeFilter(drill: Drill, ageFilter: string): boolean {
  if (ageFilter === 'All') return true;
  const text = `${drill.title} ${drill.cat} ${drill.players} ${drill.overview} ${drill.coachingNote || ''}`.toLowerCase();
  if (ageFilter === 'U10') return text.includes('u10') || text.includes('u/10') || text.includes('junior') || text.includes('fundamental');
  if (ageFilter === 'U12-U14') return text.includes('u12') || text.includes('u14') || text.includes('u/12') || text.includes('u/14') || (!text.includes('senior') && !text.includes('u18'));
  if (ageFilter === 'U16+') return text.includes('u16') || text.includes('u18') || text.includes('u/16') || text.includes('senior') || text.includes('match');
  return true;
}

function matchesPlayersFilter(drill: Drill, playersFilter: string): boolean {
  if (playersFilter === 'All') return true;
  const lower = `${drill.players} ${drill.title} ${drill.cat}`.toLowerCase();
  const count = parseNumericPlayers(drill.players);
  if (playersFilter === 'Solo') {
    return lower.includes('solo') || lower.includes('1 ') || count === 1;
  }
  if (playersFilter === 'Small (2-6)') {
    return count !== null ? count >= 2 && count <= 6 : lower.includes('pair') || lower.includes('small');
  }
  if (playersFilter === 'Group (8+)') {
    return count !== null ? count >= 7 : lower.includes('squad') || lower.includes('team') || lower.includes('group');
  }
  return true;
}

export default function SimplePlanBuilder({
  plan,
  drills,
  isCreatingNew = false,
  onSavePlan,
  onPreviewDrill,
  onRunPlanLive,
  onOpenStudio,
  onBack,
  onCancelCreateNew,
}: SimplePlanBuilderProps) {
  const [step, setStep] = useState<PlanBuilderStep>(() =>
    !isCreatingNew && plan && plan.drills.length > 0 ? 'ready' : 'edit'
  );

  const [draftName, setDraftName] = useState<string>(
    isCreatingNew ? '' : plan?.name || 'Tuesday - Kicking and handball'
  );
  const [draftDate, setDraftDate] = useState<string>(
    isCreatingNew ? formatTodayFriendly() : plan?.date || formatTodayFriendly()
  );
  const [draftTargetMins, setDraftTargetMins] = useState<number>(
    isCreatingNew ? DEFAULT_TARGET_MINS : plan?.targetMins || DEFAULT_TARGET_MINS
  );
  const [draftDrillIds, setDraftDrillIds] = useState<string[]>(
    isCreatingNew ? [] : plan?.drills ? [...plan.drills] : []
  );
  const [savedToast, setSavedToast] = useState<string | null>(null);

  // Sync draft whenever switching to a different plan or entering new-plan mode
  useEffect(() => {
    if (isCreatingNew) {
      setDraftName('');
      setDraftDate(formatTodayFriendly());
      setDraftTargetMins(DEFAULT_TARGET_MINS);
      setDraftDrillIds([]);
      setStep('edit');
      setSavedToast(null);
      return;
    }
    if (plan) {
      setDraftName(plan.name);
      setDraftDate(plan.date || formatTodayFriendly());
      const drillSum = plan.drills.reduce((acc, id) => {
        const d = drills.find((item) => item.id === id);
        return acc + (d?.mins || 0);
      }, 0);
      setDraftTargetMins(plan.targetMins || Math.max(DEFAULT_TARGET_MINS, drillSum || DEFAULT_TARGET_MINS));
      setDraftDrillIds([...plan.drills]);
      setStep((prev) => (prev === 'picker' ? 'picker' : plan.drills.length > 0 ? 'ready' : 'edit'));
      setSavedToast(null);
    }
  }, [plan?.id, isCreatingNew]);

  // Step 2: Filter & Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [skillFilter, setSkillFilter] = useState<string>('All');
  const [maxMinsFilter, setMaxMinsFilter] = useState<number | null>(null);
  const [ageFilter, setAgeFilter] = useState<string>('All');
  const [playersFilter, setPlayersFilter] = useState<string>('All');
  const [openFilterMenu, setOpenFilterMenu] = useState<'skill' | 'mins' | 'age' | 'players' | null>(null);

  const skillOptions = useMemo(
    () => ['All', ...Array.from(new Set(drills.map((d) => d.cat || 'General')))],
    [drills]
  );

  const draftDrillObjects = useMemo(
    () =>
      draftDrillIds
        .map((id) => drills.find((d) => d.id === id))
        .filter((d): d is Drill => Boolean(d)),
    [draftDrillIds, drills]
  );

  const usedMins = useMemo(
    () => draftDrillObjects.reduce((sum, d) => sum + (d.mins || 0), 0),
    [draftDrillObjects]
  );
  const safeTargetMins = Math.max(10, draftTargetMins || DEFAULT_TARGET_MINS);
  const freeMins = Math.max(0, safeTargetMins - usedMins);
  const progressPct = Math.min(100, Math.round((usedMins / safeTargetMins) * 100));

  const filteredPickerDrills = useMemo(() => {
    const base = filterDrills(drills, {
      query: searchQuery,
      category: skillFilter,
    });
    return base.filter((d) => {
      if (maxMinsFilter !== null && (d.mins || 0) > maxMinsFilter) return false;
      if (!matchesAgeFilter(d, ageFilter)) return false;
      if (!matchesPlayersFilter(d, playersFilter)) return false;
      return true;
    });
  }, [drills, searchQuery, skillFilter, maxMinsFilter, ageFilter, playersFilter]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    skillFilter !== 'All' ||
    maxMinsFilter !== null ||
    ageFilter !== 'All' ||
    playersFilter !== 'All';

  const clearAllFilters = () => {
    setSearchQuery('');
    setSkillFilter('All');
    setMaxMinsFilter(null);
    setAgeFilter('All');
    setPlayersFilter('All');
    setOpenFilterMenu(null);
  };

  const handleToggleDrill = (drillId: string) => {
    setDraftDrillIds((prev) => {
      const idx = prev.indexOf(drillId);
      if (idx >= 0) {
        return prev.filter((_, i) => i !== idx);
      }
      return [...prev, drillId];
    });
  };

  const handleRemoveDrillAtIndex = (index: number) => {
    setDraftDrillIds((prev) => prev.filter((_, i) => i !== index));
  };

  const handleMoveDrill = (fromIdx: number, toIdx: number) => {
    setDraftDrillIds((prev) => {
      if (toIdx < 0 || toIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const commitPlan = (nextStep: PlanBuilderStep = 'ready'): string => {
    const cleanName = draftName.trim() || 'Tuesday plan';
    const savedId = onSavePlan({
      id: isCreatingNew ? undefined : plan?.id,
      name: cleanName,
      date: draftDate.trim() || formatTodayFriendly(),
      targetMins: safeTargetMins,
      drills: draftDrillIds,
    });
    setDraftName(cleanName);
    setStep(nextStep);
    setSavedToast('Plan saved');
    window.setTimeout(() => setSavedToast(null), 2600);
    return savedId;
  };

  // SCREEN 2: FILTER & ADD DRILLS
  if (step === 'picker') {
    return (
      <section className="bg-slate-50 rounded-3xl border border-slate-200 overflow-hidden flex flex-col shadow-sm">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3 bg-slate-50">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                setOpenFilterMenu(null);
                setStep(draftDrillIds.length > 0 && !isCreatingNew ? 'ready' : 'edit');
              }}
              aria-label="Close drill picker"
              className="w-11 h-11 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-900 shrink-0 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h2 className="text-[22px] font-extrabold text-slate-900 tracking-tight leading-tight">
                Add drills
              </h2>
              <p className="text-xs font-semibold text-slate-500 truncate">
                {draftName.trim() || 'New plan'} · {usedMins} of {safeTargetMins} min
              </p>
            </div>
          </div>

          <span className="text-xs font-bold text-slate-500 tabular-nums shrink-0">
            {draftDrillIds.length} selected
          </span>
        </div>

        {/* Search box */}
        <div className="px-5 pt-1">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search drills"
              aria-label="Search drills"
              className="w-full h-12 pl-10 pr-10 bg-white border border-slate-300 rounded-xl text-base font-medium text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Filter Chips */}
        <div className="px-5 py-3 space-y-2">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
            <button
              type="button"
              onClick={() => setOpenFilterMenu((m) => (m === 'skill' ? null : 'skill'))}
              className={`h-11 px-3.5 rounded-full text-sm font-bold whitespace-nowrap shrink-0 border transition cursor-pointer ${
                skillFilter !== 'All'
                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              {skillFilter === 'All' ? 'Skill' : `Skill: ${skillFilter}`}
            </button>

            <button
              type="button"
              onClick={() => setOpenFilterMenu((m) => (m === 'mins' ? null : 'mins'))}
              className={`h-11 px-3.5 rounded-full text-sm font-bold whitespace-nowrap shrink-0 border transition cursor-pointer ${
                maxMinsFilter !== null
                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              {maxMinsFilter !== null ? `Up to ${maxMinsFilter} min` : 'Duration'}
            </button>

            <button
              type="button"
              onClick={() => setOpenFilterMenu((m) => (m === 'age' ? null : 'age'))}
              className={`h-11 px-3.5 rounded-full text-sm font-bold whitespace-nowrap shrink-0 border transition cursor-pointer ${
                ageFilter !== 'All'
                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              {ageFilter === 'All' ? 'Age' : `Age: ${ageFilter}`}
            </button>

            <button
              type="button"
              onClick={() => setOpenFilterMenu((m) => (m === 'players' ? null : 'players'))}
              className={`h-11 px-3.5 rounded-full text-sm font-bold whitespace-nowrap shrink-0 border transition cursor-pointer ${
                playersFilter !== 'All'
                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              {playersFilter === 'All' ? 'Players' : playersFilter}
            </button>
          </div>

          {/* Inline Filter Selector Drawer */}
          {openFilterMenu === 'skill' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-2.5 flex flex-wrap gap-1.5">
              {skillOptions.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setSkillFilter(cat);
                    setOpenFilterMenu(null);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    skillFilter === cat
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {openFilterMenu === 'mins' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-2.5 flex flex-wrap gap-1.5">
              {[
                { label: 'Any length', val: null },
                { label: 'Up to 10 min', val: 10 },
                { label: 'Up to 15 min', val: 15 },
                { label: 'Up to 20 min', val: 20 },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => {
                    setMaxMinsFilter(opt.val);
                    setOpenFilterMenu(null);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    maxMinsFilter === opt.val
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {openFilterMenu === 'age' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-2.5 flex flex-wrap gap-1.5">
              {['All', 'U10', 'U12-U14', 'U16+'].map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    setAgeFilter(opt);
                    setOpenFilterMenu(null);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    ageFilter === opt
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          )}

          {openFilterMenu === 'players' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-2.5 flex flex-wrap gap-1.5">
              {['All', 'Solo', 'Small (2-6)', 'Group (8+)'].map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    setPlayersFilter(opt);
                    setOpenFilterMenu(null);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    playersFilter === opt
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Count + Clear filters */}
        <div className="flex items-center justify-between px-5 pb-2 text-[13px] font-bold text-slate-600">
          <span className="tabular-nums">
            {filteredPickerDrills.length} of {drills.length} drills
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="text-blue-700 hover:underline cursor-pointer"
            >
              Clear filters
            </button>
          )}
        </div>

        {/* Drill list */}
        <div className="px-5 pb-5 space-y-2.5 max-h-[520px] overflow-y-auto">
          {filteredPickerDrills.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2">
              <p className="text-sm font-bold text-slate-700">No drills match those filters.</p>
              <button
                type="button"
                onClick={clearAllFilters}
                className="px-4 h-10 rounded-xl bg-blue-600 text-white text-xs font-extrabold cursor-pointer"
              >
                Clear filters
              </button>
            </div>
          ) : (
            filteredPickerDrills.map((drill) => {
              const isAdded = draftDrillIds.includes(drill.id);
              return (
                <div
                  key={drill.id}
                  className="bg-white border border-slate-200 rounded-2xl p-3.5 flex items-center gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onPreviewDrill(drill.id)}
                    className="flex-1 min-w-0 text-left cursor-pointer group"
                    title="Preview drill diagram"
                  >
                    <div className="text-[15px] font-bold text-slate-900 truncate group-hover:text-blue-700 transition">
                      {drill.title}
                    </div>
                    <div className="text-[13px] text-slate-600 mt-0.5 truncate">
                      {drill.cat} · {drill.players}
                    </div>
                  </button>

                  <div className="text-[13px] font-bold text-slate-700 whitespace-nowrap tabular-nums">
                    {drill.mins} min
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggleDrill(drill.id)}
                    className={`min-w-[76px] h-11 px-3 rounded-xl text-sm font-bold transition cursor-pointer shrink-0 ${
                      isAdded
                        ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        : 'bg-blue-600 hover:bg-blue-700 text-white'
                    }`}
                  >
                    {isAdded ? 'Added' : 'Add'}
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Bottom sticky Done CTA */}
        <div className="p-4 sm:px-5 bg-white border-t border-slate-200">
          <button
            type="button"
            onClick={() => {
              setOpenFilterMenu(null);
              commitPlan('ready');
            }}
            className="w-full h-[54px] rounded-[14px] bg-blue-600 hover:bg-blue-700 text-white text-base font-extrabold transition cursor-pointer"
          >
            Done · {draftDrillIds.length} {draftDrillIds.length === 1 ? 'drill' : 'drills'} in plan
          </button>
        </div>
      </section>
    );
  }

  // SCREEN 3: PLAN READY SUMMARY
  if (step === 'ready') {
    return (
      <section className="bg-slate-50 rounded-3xl border border-slate-200 overflow-hidden flex flex-col shadow-sm">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setStep('edit')}
              aria-label="Edit plan details"
              title="Edit plan name, date, and length"
              className="w-11 h-11 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-900 shrink-0 cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h2 className="text-[22px] font-extrabold text-slate-900 tracking-tight truncate">
                {draftName.trim() || 'Tuesday plan'}
              </h2>
              <p className="text-xs font-semibold text-slate-500">
                {draftDate} · Target {safeTargetMins} min
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {savedToast && (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-xl">
                <Check className="w-3.5 h-3.5" />
                <span>{savedToast}</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => setStep('edit')}
              className="h-10 px-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Edit details
            </button>
          </div>
        </div>

        {/* Progress */}
        <div className="px-5 pt-2 pb-4 space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[17px] font-extrabold text-slate-900 tabular-nums">
              {draftDrillObjects.length} {draftDrillObjects.length === 1 ? 'drill' : 'drills'}
            </h3>
            <span className="text-[13px] font-bold text-emerald-700 tabular-nums">
              {usedMins} of {safeTargetMins} min · {freeMins} min free
            </span>
          </div>
          <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                usedMins > safeTargetMins ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {/* Drill cards */}
          <div className="space-y-2.5 pt-1">
            {draftDrillObjects.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center space-y-2">
                <p className="text-sm font-bold text-slate-700">No drills added yet</p>
                <p className="text-xs text-slate-500">Tap below to browse and add drills to this plan.</p>
              </div>
            ) : (
              draftDrillObjects.map((d, idx) => (
                <div
                  key={`${d.id}-${idx}`}
                  className="bg-white border border-slate-200 rounded-2xl p-3.5 flex items-center gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onPreviewDrill(d.id)}
                    className="flex-1 min-w-0 text-left cursor-pointer group"
                    title="Open drill diagram in Studio"
                  >
                    <div className="text-[15px] font-bold text-slate-900 truncate group-hover:text-blue-700 transition">
                      {d.title}
                    </div>
                    <div className="text-[13px] text-slate-600 mt-0.5 truncate">
                      {d.cat} · {d.players}
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    {draftDrillObjects.length > 1 && (
                      <div className="flex flex-col">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveDrill(idx, idx - 1)}
                          aria-label={`Move ${d.title} up`}
                          className="w-6 h-5 flex items-center justify-center text-slate-400 hover:text-slate-800 disabled:opacity-25 cursor-pointer"
                        >
                          <ChevronUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === draftDrillObjects.length - 1}
                          onClick={() => handleMoveDrill(idx, idx + 1)}
                          aria-label={`Move ${d.title} down`}
                          className="w-6 h-5 flex items-center justify-center text-slate-400 hover:text-slate-800 disabled:opacity-25 cursor-pointer"
                        >
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    <div className="text-[13px] font-bold text-slate-700 whitespace-nowrap tabular-nums px-1">
                      {d.mins} min
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveDrillAtIndex(idx)}
                      aria-label={`Remove ${d.title}`}
                      className="w-11 h-11 rounded-xl bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-600 flex items-center justify-center cursor-pointer transition"
                    >
                      <Minus className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              ))
            )}

            <button
              type="button"
              onClick={() => setStep('picker')}
              className="w-full h-12 rounded-[14px] border border-slate-300 bg-white hover:bg-slate-100 text-blue-700 text-[15px] font-bold cursor-pointer transition"
            >
              + Add more drills
            </button>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="mt-auto p-4 sm:px-5 bg-white border-t border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <button
            type="button"
            onClick={() => commitPlan('ready')}
            className="flex-1 h-[54px] rounded-[14px] bg-blue-600 hover:bg-blue-700 text-white text-base font-extrabold cursor-pointer transition"
          >
            Save plan
          </button>

          {draftDrillObjects.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const id = commitPlan('ready');
                onRunPlanLive(id, draftDrillObjects[0]?.id);
              }}
              className="h-[54px] px-5 rounded-[14px] bg-emerald-600 hover:bg-emerald-700 text-white text-[15px] font-extrabold flex items-center justify-center gap-2 cursor-pointer transition"
            >
              <Timer className="w-4 h-4" />
              <span>Run live / Watch</span>
            </button>
          )}

          {draftDrillObjects.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const id = commitPlan('ready');
                onOpenStudio(id, draftDrillObjects[0]?.id);
              }}
              className="h-[54px] px-4 rounded-[14px] border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <Compass className="w-4 h-4" />
              <span>Studio</span>
            </button>
          )}
        </div>
      </section>
    );
  }

  // SCREEN 1: CREATE / EDIT PLAN DETAILS
  return (
    <section className="bg-slate-50 rounded-3xl border border-slate-200 overflow-hidden flex flex-col shadow-sm">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3">
        <div className="flex items-center gap-3 min-w-0">
          {(onBack || onCancelCreateNew || (!isCreatingNew && draftDrillObjects.length > 0)) && (
            <button
              type="button"
              onClick={() => {
                if (isCreatingNew && onCancelCreateNew) {
                  onCancelCreateNew();
                } else if (!isCreatingNew && draftDrillObjects.length > 0) {
                  setStep('ready');
                } else if (onBack) {
                  onBack();
                }
              }}
              aria-label="Back"
              className="w-11 h-11 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-900 shrink-0 cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}
          <h2 className="text-[22px] font-extrabold text-slate-900 tracking-tight truncate">
            {isCreatingNew ? 'New plan' : draftName.trim() || 'Edit plan'}
          </h2>
        </div>

        {!isCreatingNew && draftDrillObjects.length > 0 && (
          <button
            type="button"
            onClick={() => {
              const id = commitPlan('ready');
              onRunPlanLive(id, draftDrillObjects[0]?.id);
            }}
            className="h-10 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Run live</span>
          </button>
        )}
      </div>

      {/* Form Fields */}
      <div className="px-5 py-2 space-y-3.5">
        <label className="block">
          <span className="text-[13px] font-bold text-slate-600">Plan name</span>
          <input
            type="text"
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            placeholder="Tuesday - Kicking and handball"
            className="mt-1.5 block w-full h-12 rounded-xl border border-slate-300 bg-white px-3.5 text-base font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-[13px] font-bold text-slate-600">Date</span>
            <input
              type="text"
              value={draftDate}
              onChange={(e) => setDraftDate(e.target.value)}
              placeholder="Tue 5 Jan"
              className="mt-1.5 block w-full h-12 rounded-xl border border-slate-300 bg-white px-3.5 text-base font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </label>

          <label className="block">
            <span className="text-[13px] font-bold text-slate-600">Length (min)</span>
            <input
              type="number"
              min={10}
              max={180}
              step={5}
              value={draftTargetMins}
              onChange={(e) => setDraftTargetMins(Math.max(10, parseInt(e.target.value, 10) || 60))}
              className="mt-1.5 block w-full h-12 rounded-xl border border-slate-300 bg-white px-3.5 text-base font-semibold text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </label>
        </div>
      </div>

      {/* Drills Progress + List */}
      <div className="px-5 pt-4 pb-5 space-y-2.5">
        <div className="flex items-baseline justify-between">
          <h3 className="text-[17px] font-extrabold text-slate-900">Drills</h3>
          <span className="text-[13px] font-bold text-slate-600 tabular-nums">
            {usedMins} of {safeTargetMins} min
          </span>
        </div>

        <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${
              usedMins > safeTargetMins ? 'bg-amber-500' : 'bg-emerald-500'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="space-y-2.5 pt-1">
          {draftDrillObjects.map((d, idx) => (
            <div
              key={`${d.id}-${idx}`}
              className="bg-white border border-slate-200 rounded-2xl p-3.5 flex items-center gap-3"
            >
              <button
                type="button"
                onClick={() => onPreviewDrill(d.id)}
                className="flex-1 min-w-0 text-left cursor-pointer"
              >
                <div className="text-[15px] font-bold text-slate-900 truncate">{d.title}</div>
                <div className="text-[13px] text-slate-600 mt-0.5 truncate">
                  {d.cat} · {d.players}
                </div>
              </button>

              <div className="text-[13px] font-bold text-slate-700 whitespace-nowrap tabular-nums">
                {d.mins} min
              </div>

              <button
                type="button"
                onClick={() => handleRemoveDrillAtIndex(idx)}
                aria-label={`Remove ${d.title}`}
                className="w-11 h-11 rounded-xl bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-600 flex items-center justify-center cursor-pointer transition"
              >
                <Minus className="w-5 h-5" />
              </button>
            </div>
          ))}

          <button
            type="button"
            onClick={() => setStep('picker')}
            className="w-full h-[54px] rounded-[14px] border-2 border-dashed border-blue-300 bg-blue-50 hover:bg-blue-100/70 text-blue-700 text-base font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition"
          >
            <Plus className="w-4 h-4" />
            <span>Add drills</span>
          </button>
        </div>
      </div>

      {/* Footer CTA */}
      <div className="mt-auto p-4 sm:px-5 bg-white border-t border-slate-200">
        <button
          type="button"
          onClick={() => commitPlan('ready')}
          className="w-full h-[54px] rounded-[14px] bg-blue-600 hover:bg-blue-700 text-white text-base font-extrabold cursor-pointer transition"
        >
          Save plan
        </button>
      </div>
    </section>
  );
}
