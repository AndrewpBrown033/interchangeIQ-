import React, { useMemo, useState } from 'react';
import {
  Activity,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronRight,
  Clock,
  Compass,
  Dumbbell,
  Layers,
  LayoutGrid,
  LogOut,
  MapPin,
  Play,
  Plus,
  Sparkles,
  Timer,
  Trash2,
  Watch,
  X,
  Footprints,
} from 'lucide-react';
import type {
  Drill,
  TeamProfile,
  TrainingCalendarEvent,
  TrainingState,
} from '../types';
import {
  calculatePlanTotalMins,
  formatEventDateLabel,
  formatTime12h,
  getFriendlyGreeting,
  getTodayDateStr,
  getUpcomingTrainingEvents,
} from '../utils/trainingEvents';

export interface CreateTrainingEventInput {
  title: string;
  date: string;
  startTime: string;
  durationMins: number;
  location?: string;
  planId?: string;
  notes?: string;
  type: 'training' | 'fitness' | 'recovery';
}

interface TrainingWelcomeScreenProps {
  appDisplayName: string;
  userName: string;
  teamName?: string;
  teams: TeamProfile[];
  activeTeamId: string;
  onSelectTeam: (teamId: string) => void;
  drills: Drill[];
  trainingState: TrainingState;
  events: TrainingCalendarEvent[];
  canManageEvents: boolean;
  onCreateEvent: (input: CreateTrainingEventInput) => Promise<void> | void;
  onDeleteEvent: (eventId: string) => Promise<void> | void;
  onStartFromEvent: (event: TrainingCalendarEvent, mode: 'session' | 'timer') => void;
  onSelectPlan: (planId: string, mode: 'session' | 'studio' | 'timer') => void;
  onQuickOpen: (target: 'live' | 'studio' | 'library' | 'plans' | 'strength' | 'timeline' | 'running') => void;
  onOpenMobileTab?: (tab: 'drill' | 'log', autoStartTimer?: boolean) => void;
  onSwitchApp?: (app: 'chooser' | 'app' | 'training' | 'admin') => void;
  onLogout: () => void;
  isIPhone?: boolean;
  activeTimerSummary?: {
    title: string;
    remainingText: string;
    running: boolean;
    onOpen: () => void;
  } | null;
}

const PRESET_TITLES = [
  'Main Training Session',
  'Speed & Agility Night',
  'Ball Movement & Craft',
  'Pre-Match Taper',
];

export default function TrainingWelcomeScreen({
  appDisplayName,
  userName,
  teamName,
  teams,
  activeTeamId,
  onSelectTeam,
  drills,
  trainingState,
  events,
  canManageEvents,
  onCreateEvent,
  onDeleteEvent,
  onStartFromEvent,
  onSelectPlan,
  onQuickOpen,
  onOpenMobileTab,
  onSwitchApp,
  onLogout,
  isIPhone = false,
  activeTimerSummary = null,
}: TrainingWelcomeScreenProps) {
  const todayStr = getTodayDateStr();
  const greeting = useMemo(() => getFriendlyGreeting(), []);
  const firstName = useMemo(() => {
    const clean = (userName || '').trim();
    if (!clean) return 'Coach';
    return clean.split(/\s+/)[0] || 'Coach';
  }, [userName]);

  const { upcoming, past } = useMemo(
    () => getUpcomingTrainingEvents(events, todayStr),
    [events, todayStr]
  );
  const [showPastEvents, setShowPastEvents] = useState(false);

  // Coach event creation form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayStr);
  const [startTime, setStartTime] = useState('17:30');
  const [durationMins, setDurationMins] = useState<number>(60);
  const [location, setLocation] = useState('');
  const [planId, setPlanId] = useState<string>(trainingState.plans[0]?.id || '');
  const [eventType, setEventType] = useState<'training' | 'fitness' | 'recovery'>('training');
  const [notes, setNotes] = useState('');
  const [savingEvent, setSavingEvent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const visibleEvents = showPastEvents ? [...upcoming, ...past] : upcoming;

  const handlePlanChangeInForm = (nextPlanId: string) => {
    setPlanId(nextPlanId);
    if (nextPlanId) {
      const foundPlan = trainingState.plans.find((p) => p.id === nextPlanId);
      const total = calculatePlanTotalMins(foundPlan, drills);
      if (total > 0) {
        setDurationMins(total);
      }
      if (!title.trim() && foundPlan) {
        setTitle(foundPlan.name);
      }
    }
  };

  const handleSubmitEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('Please enter a session title.');
      return;
    }
    if (!date) {
      setFormError('Please pick a training date.');
      return;
    }
    setFormError(null);
    setSavingEvent(true);
    try {
      await onCreateEvent({
        title: trimmedTitle,
        date,
        startTime: startTime || '17:30',
        durationMins: Math.max(5, Math.min(240, Number(durationMins) || 60)),
        location: location.trim() || undefined,
        planId: planId || undefined,
        notes: notes.trim() || undefined,
        type: eventType,
      });
      setTitle('');
      setLocation('');
      setNotes('');
      setShowCreateForm(false);
      setMobilePanel('none');
      setShowPastEvents(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save training event.');
    } finally {
      setSavingEvent(false);
    }
  };

  // Mobile simple drawer toggles
  const [mobilePanel, setMobilePanel] = useState<'none' | 'plans' | 'events' | 'setup'>('none');

  const getNextWeekdayDate = (targetDay: number): string => {
    const now = new Date();
    const diff = (targetDay - now.getDay() + 7) % 7 || 7;
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
    return d.toISOString().split('T')[0];
  };

  if (isIPhone) {
    const heroEvent = upcoming[0] || null;
    const heroPlan =
      (heroEvent?.planId
        ? trainingState.plans.find((p) => p.id === heroEvent.planId)
        : undefined) ||
      trainingState.plans.find((p) => p.id === trainingState.activePlanId) ||
      trainingState.plans[0] ||
      null;
    const heroPlanTotalMins = heroPlan ? calculatePlanTotalMins(heroPlan, drills) : 60;
    const heroPlanDrillCount = heroPlan ? heroPlan.drills.length : drills.length;

    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        {/* Minimal Mobile Header */}
        <header className="px-4 pt-2 pb-3 flex items-center justify-between gap-3 border-b border-slate-200 bg-white">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-emerald-700 truncate">
              {appDisplayName} · {teamName || 'Training'}
            </div>
            <h1 className="text-lg font-extrabold text-slate-900 leading-tight truncate">
              {greeting}, {firstName}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {teams.length > 1 && (
              <select
                value={activeTeamId}
                onChange={(e) => onSelectTeam(e.target.value)}
                className="bg-slate-100 border border-slate-200 rounded-xl px-2 min-h-[40px] text-xs font-bold text-slate-800 outline-none max-w-[110px] truncate cursor-pointer"
                title="Select Team"
              >
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => {
                if (activeTimerSummary) {
                  activeTimerSummary.onOpen();
                } else if (onOpenMobileTab) {
                  onOpenMobileTab('drill', true);
                } else if (heroEvent) {
                  onStartFromEvent(heroEvent, 'timer');
                }
              }}
              className={`w-10 h-10 rounded-xl flex items-center justify-center cursor-pointer transition ${
                activeTimerSummary?.running
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
              title="Open Watch & Lock-Screen Timer"
              aria-label="Watch & Lock-Screen Timer"
            >
              <Watch className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 flex items-center justify-center cursor-pointer transition"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="px-4 py-4 pb-24 space-y-4 flex-1 max-w-md w-full mx-auto">
          {activeTimerSummary && (
            <button
              type="button"
              onClick={activeTimerSummary.onOpen}
              className="w-full rounded-2xl bg-amber-50 border border-amber-300 px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-amber-800">
                  {activeTimerSummary.running ? 'Lock Screen & Watch Active' : 'Drill Timer Paused'}
                </div>
                <div className="text-sm font-extrabold text-slate-900 truncate">
                  {activeTimerSummary.title}
                </div>
              </div>
              <span className="font-mono tabular-nums text-lg font-black text-slate-900 shrink-0">
                {activeTimerSummary.remainingText}
              </span>
            </button>
          )}

          {/* SINGLE FOCAL HERO: TODAY'S / NEXT SESSION */}
          <section className="rounded-3xl bg-slate-900 text-white p-5 space-y-4 shadow-sm">
            {heroEvent ? (
              <>
                <div className="space-y-1">
                  <div className="text-xs font-bold text-emerald-400">
                    {formatEventDateLabel(heroEvent.date, todayStr)} · {formatTime12h(heroEvent.startTime)}
                    {heroEvent.location ? ` · ${heroEvent.location}` : ''}
                  </div>
                  <h2 className="text-xl font-extrabold leading-snug text-white">
                    {heroEvent.title}
                  </h2>
                  <p className="text-xs text-slate-300 font-medium">
                    {heroPlan ? `${heroPlan.name} · ${heroPlanDrillCount} drills` : `${heroEvent.durationMins} min session`}
                  </p>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => onStartFromEvent(heroEvent, 'session')}
                    className="w-full min-h-[48px] rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Start Session</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartFromEvent(heroEvent, 'timer')}
                    className="w-full min-h-[42px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <Watch className="w-3.5 h-3.5 text-amber-400" />
                    <span>Start Lock-Screen &amp; Watch Timer</span>
                  </button>
                </div>
              </>
            ) : heroPlan ? (
              <>
                <div className="space-y-1">
                  <div className="text-xs font-bold text-emerald-400">
                    Active Training Plan · {heroPlanTotalMins}m
                  </div>
                  <h2 className="text-xl font-extrabold leading-snug text-white">
                    {heroPlan.name}
                  </h2>
                  <p className="text-xs text-slate-300 font-medium">
                    {heroPlanDrillCount} drill{heroPlanDrillCount === 1 ? '' : 's'} ready on the oval
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectPlan(heroPlan.id, 'session')}
                  className="w-full min-h-[48px] rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Start Session</span>
                </button>
              </>
            ) : (
              <>
                <div className="space-y-1">
                  <div className="text-xs font-bold text-emerald-400">Ready on the Track</div>
                  <h2 className="text-xl font-extrabold leading-snug text-white">
                    Field Training Session
                  </h2>
                  <p className="text-xs text-slate-300 font-medium">
                    Run drills with lock-screen timer or tap quick athlete checks.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onQuickOpen('live')}
                  className="w-full min-h-[48px] rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Start Session</span>
                </button>
              </>
            )}
          </section>

          {/* CLEAN UNBOXED HAIRLINE ACTION LIST */}
          <section className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 px-4">
            <button
              type="button"
              onClick={() => setMobilePanel((p) => (p === 'plans' ? 'none' : 'plans'))}
              className="w-full py-3.5 flex items-center justify-between text-left cursor-pointer min-h-[56px]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center text-slate-700 shrink-0">
                  <Layers className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-slate-900 truncate">
                    Pick a Different Plan
                  </div>
                  <div className="text-xs text-slate-500 truncate">
                    {trainingState.plans.length} saved squad plan{trainingState.plans.length === 1 ? '' : 's'}
                  </div>
                </div>
              </div>
              <ChevronRight
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                  mobilePanel === 'plans' ? 'rotate-90' : ''
                }`}
              />
            </button>

            {mobilePanel === 'plans' && (
              <div className="py-3 space-y-2">
                {trainingState.plans.map((p) => {
                  const mins = calculatePlanTotalMins(p, drills);
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 py-2 px-3 rounded-xl bg-slate-50 border border-slate-200/80"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-900 truncate">
                          {p.name}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500">
                          {p.drills.length} drills · {mins}m
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectPlan(p.id, 'session')}
                        className="min-h-[38px] px-3 rounded-xl bg-slate-900 text-white text-xs font-extrabold shrink-0 cursor-pointer"
                      >
                        Start
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                if (heroEvent) {
                  onStartFromEvent(heroEvent, 'timer');
                } else if (heroPlan) {
                  onSelectPlan(heroPlan.id, 'timer');
                } else {
                  onQuickOpen('live');
                }
              }}
              className="w-full py-3.5 flex items-center justify-between text-left cursor-pointer min-h-[56px]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-amber-50 flex items-center justify-center text-amber-700 shrink-0">
                  <Clock className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-slate-900 truncate">
                    Quick Drill Timer
                  </div>
                  <div className="text-xs text-slate-500 truncate">
                    Mirrors to Lock Screen &amp; Apple Watch
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onQuickOpen('running')}
              className="w-full py-3.5 flex items-center justify-between text-left cursor-pointer min-h-[56px]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-emerald-50 flex items-center justify-center text-emerald-700 shrink-0">
                  <Footprints className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-slate-900 truncate">
                    Running &amp; Shuttle Timer
                  </div>
                  <div className="text-xs text-slate-500 truncate">
                    Editable 60s Shuttle / 30s Rest &amp; Watch Guide
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            {(upcoming.length > 1 || past.length > 0) && (
              <>
                <button
                  type="button"
                  onClick={() => setMobilePanel((p) => (p === 'events' ? 'none' : 'events'))}
                  className="w-full py-3.5 flex items-center justify-between text-left cursor-pointer min-h-[56px]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-sky-50 flex items-center justify-center text-sky-700 shrink-0">
                      <CalendarDays className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold text-slate-900 truncate">
                        All Calendar Sessions
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {upcoming.length} upcoming
                      </div>
                    </div>
                  </div>
                  <ChevronRight
                    className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                      mobilePanel === 'events' ? 'rotate-90' : ''
                    }`}
                  />
                </button>

                {mobilePanel === 'events' && (
                  <div className="py-3 space-y-2">
                    {upcoming.map((ev) => (
                      <div
                        key={ev.id}
                        className="flex items-center justify-between gap-2 py-2.5 px-3 rounded-xl bg-slate-50 border border-slate-200/80"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-slate-900 truncate">
                            {ev.title}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                            {formatEventDateLabel(ev.date, todayStr)} · {formatTime12h(ev.startTime)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onStartFromEvent(ev, 'session')}
                            className="min-h-[36px] px-3 rounded-xl bg-slate-900 text-white text-xs font-extrabold cursor-pointer"
                          >
                            Open
                          </button>
                          {canManageEvents && (
                            <button
                              type="button"
                              onClick={() => onDeleteEvent(ev.id)}
                              className="w-9 h-9 rounded-xl text-slate-400 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {canManageEvents && (
              <>
                <button
                  type="button"
                  onClick={() => setMobilePanel((p) => (p === 'setup' ? 'none' : 'setup'))}
                  className="w-full py-3.5 flex items-center justify-between text-left cursor-pointer min-h-[56px]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-emerald-50 flex items-center justify-center text-emerald-700 shrink-0">
                      <CalendarPlus className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold text-slate-900 truncate">
                        Coach: Set Up Session
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        Add date &amp; plan in 3 taps
                      </div>
                    </div>
                  </div>
                  <ChevronRight
                    className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                      mobilePanel === 'setup' ? 'rotate-90' : ''
                    }`}
                  />
                </button>

                {/* 3-STEP COACH QUICK SETUP */}
                {mobilePanel === 'setup' && (
                  <form onSubmit={handleSubmitEvent} className="py-4 space-y-4">
                    {formError && (
                      <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                        {formError}
                      </div>
                    )}

                    {/* Step 1: Focus Preset / Title */}
                    <div className="space-y-1.5">
                      <div className="text-xs font-extrabold text-slate-700">1. Session Focus</div>
                      <div className="space-y-1.5">
                        {PRESET_TITLES.slice(0, 3).map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setTitle(preset)}
                            className={`w-full min-h-[42px] px-3 rounded-xl border text-left text-xs font-extrabold flex items-center justify-between cursor-pointer transition ${
                              title === preset
                                ? 'bg-emerald-50 border-emerald-500 text-slate-900'
                                : 'bg-white border-slate-200 text-slate-700'
                            }`}
                          >
                            <span>{preset}</span>
                            {title === preset && <Check className="w-4 h-4 text-emerald-700" />}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="Or type custom session title"
                        className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900"
                      />
                    </div>

                    {/* Step 2: Day & Time */}
                    <div className="space-y-1.5">
                      <div className="text-xs font-extrabold text-slate-700">2. Day &amp; Start Time</div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          { label: 'Today', val: todayStr },
                          { label: 'Thu', val: getNextWeekdayDate(4) },
                          { label: 'Sat', val: getNextWeekdayDate(6) },
                        ].map((d) => (
                          <button
                            key={d.label}
                            type="button"
                            onClick={() => setDate(d.val)}
                            className={`min-h-[42px] rounded-xl text-xs font-extrabold border cursor-pointer ${
                              date === d.val
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-200'
                            }`}
                          >
                            {d.label}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          { label: '4:30 PM', val: '16:30' },
                          { label: '5:30 PM', val: '17:30' },
                          { label: '6:00 PM', val: '18:00' },
                        ].map((t) => (
                          <button
                            key={t.val}
                            type="button"
                            onClick={() => setStartTime(t.val)}
                            className={`min-h-[40px] rounded-xl text-xs font-mono font-bold border cursor-pointer ${
                              startTime === t.val
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white text-slate-700 border-slate-200'
                            }`}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Step 3: Optional Plan + Save */}
                    <div className="space-y-2">
                      <select
                        value={planId}
                        onChange={(e) => handlePlanChangeInForm(e.target.value)}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900"
                      >
                        <option value="">Optional: Link a Training Plan</option>
                        {trainingState.plans.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({calculatePlanTotalMins(p, drills)}m)
                          </option>
                        ))}
                      </select>

                      <button
                        type="submit"
                        disabled={savingEvent}
                        className="w-full min-h-[48px] rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                      >
                        <CalendarPlus className="w-4 h-4" />
                        <span>{savingEvent ? 'Saving...' : 'Add to Team Calendar'}</span>
                      </button>
                    </div>
                  </form>
                )}
              </>
            )}
          </section>
        </main>

        {/* 3-Tab Simple Mobile Bottom Nav */}
        <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]">
          <div className="max-w-md mx-auto grid grid-cols-3 h-16">
            <button
              type="button"
              onClick={() => setMobilePanel('none')}
              className="flex flex-col items-center justify-center gap-1 text-[11px] font-bold text-emerald-700 cursor-pointer"
            >
              <CalendarDays className="w-5 h-5" />
              <span>Today</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (onOpenMobileTab) {
                  onOpenMobileTab('drill', false);
                } else {
                  onQuickOpen('live');
                }
              }}
              className="flex flex-col items-center justify-center gap-1 text-[11px] font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <Clock className="w-5 h-5" />
              <span>Timer</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (onOpenMobileTab) {
                  onOpenMobileTab('log', false);
                } else {
                  onQuickOpen('live');
                }
              }}
              className="flex flex-col items-center justify-center gap-1 text-[11px] font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <Activity className="w-5 h-5" />
              <span>Log</span>
            </button>
          </div>
        </nav>
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen bg-slate-50 text-slate-900 flex flex-col ${
        isIPhone ? 'pt-[max(0.75rem,env(safe-area-inset-top))]' : ''
      }`}
    >
      {/* Top Bar */}
      <header className="max-w-5xl w-full mx-auto px-4 sm:px-6 pt-4 pb-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-black uppercase tracking-wider text-emerald-700 truncate">
              {appDisplayName}
            </div>
            <div className="text-xs font-bold text-slate-600 truncate">
              {teamName || 'Squad Training Portal'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {teams.length > 1 && (
            <select
              value={activeTeamId}
              onChange={(e) => onSelectTeam(e.target.value)}
              className="bg-white border border-slate-200 rounded-xl px-2.5 min-h-[40px] text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500 max-w-[140px] truncate cursor-pointer"
              title="Select Team"
            >
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          {onSwitchApp && (
            <button
              type="button"
              onClick={() => onSwitchApp('chooser')}
              className="w-10 h-10 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer transition"
              title="Switch App"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="w-10 h-10 rounded-xl bg-white border border-slate-200 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-slate-700 flex items-center justify-center cursor-pointer transition"
            title="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-6 flex-1">
        {/* Friendly Welcome Hero */}
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800">
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-300 uppercase tracking-wider">
                <span>
                  {new Date().toLocaleDateString(undefined, {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                  })}
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                {greeting}, {firstName}!
              </h1>
              <p className="text-sm text-slate-200 font-medium leading-relaxed">
                Welcome back to training. Pick a session from your calendar or choose one of your saved training plans to get started.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {canManageEvents && (
                <button
                  type="button"
                  onClick={() => setShowCreateForm(true)}
                  className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center gap-2 shadow-sm transition cursor-pointer"
                >
                  <CalendarPlus className="w-4 h-4" />
                  <span>Set Up Training Event</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onQuickOpen('live')}
                className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 text-white border border-white/15 text-xs font-black flex items-center gap-2 transition cursor-pointer"
              >
                <Timer className="w-4 h-4 text-emerald-300" />
                <span>Quick Live Session</span>
              </button>
            </div>
          </div>
        </section>

        {/* Active Running Timer Banner (if a timer is active in background) */}
        {activeTimerSummary && (
          <button
            type="button"
            onClick={activeTimerSummary.onOpen}
            className="w-full rounded-2xl bg-amber-50 border border-amber-300 px-4 py-3 flex items-center justify-between gap-3 text-left shadow-xs hover:bg-amber-100/80 transition cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-black uppercase tracking-wider text-amber-800">
                  {activeTimerSummary.running ? 'Drill Timer Running · Lock Screen Active' : 'Drill Timer Paused'}
                </div>
                <div className="text-sm font-black text-slate-900 truncate">
                  {activeTimerSummary.title}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono tabular-nums text-lg font-black text-slate-900">
                {activeTimerSummary.remainingText}
              </span>
              <ChevronRight className="w-4 h-4 text-amber-800" />
            </div>
          </button>
        )}

        {/* Two-Column Main Chooser: Calendar Events + Training Plans */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: Calendar Training Events (7 Cols) */}
          <section className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-700">
                  <CalendarDays className="w-3.5 h-3.5" />
                  <span>Training Calendar</span>
                </div>
                <h2 className="text-lg sm:text-xl font-black text-slate-900 mt-0.5">
                  Select a Scheduled Session
                </h2>
              </div>

              <div className="flex items-center gap-2">
                {past.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowPastEvents((v) => !v)}
                    className="px-3 min-h-[36px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                  >
                    {showPastEvents ? 'Hide Past' : `Past (${past.length})`}
                  </button>
                )}
                {canManageEvents && (
                  <button
                    type="button"
                    onClick={() => setShowCreateForm((v) => !v)}
                    className="px-3.5 min-h-[38px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                  >
                    {showCreateForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                    <span>{showCreateForm ? 'Close' : 'Set Up Event'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Coach Event Setup Drawer */}
            {canManageEvents && showCreateForm && (
              <form
                onSubmit={handleSubmitEvent}
                className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-4 space-y-3.5"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black text-slate-900">
                    Set Up New Training Event
                  </h3>
                  <span className="text-[11px] font-bold text-emerald-800">
                    Adds to Team Calendar
                  </span>
                </div>

                {formError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                    {formError}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 block">
                    Session Title
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Thursday Night Track & Craft"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-slate-200 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {PRESET_TITLES.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setTitle(preset)}
                        className="px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-100 border border-emerald-200 text-[11px] font-bold text-slate-700 cursor-pointer transition"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 block mb-1">
                      Date
                    </label>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 block mb-1">
                      Start Time
                    </label>
                    <input
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 block mb-1">
                      Duration (mins)
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={240}
                      value={durationMins}
                      onChange={(e) => setDurationMins(parseInt(e.target.value, 10) || 60)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-mono font-bold text-slate-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 block mb-1">
                      Link Training Plan (Optional)
                    </label>
                    <select
                      value={planId}
                      onChange={(e) => handlePlanChangeInForm(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-900 cursor-pointer"
                    >
                      <option value="">No plan linked yet</option>
                      {trainingState.plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.drills.length} drills · {calculatePlanTotalMins(p, drills)}m)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 block mb-1">
                      Oval / Location
                    </label>
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="e.g. Main Oval #1"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                  <div>
                    <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 block mb-1">
                      Session Focus
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {([
                        { id: 'training', label: 'Footy' },
                        { id: 'fitness', label: 'Fitness' },
                        { id: 'recovery', label: 'Recovery' },
                      ] as const).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setEventType(opt.id)}
                          className={`min-h-[38px] rounded-xl text-xs font-black border transition cursor-pointer ${
                            eventType === opt.id
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 block mb-1">
                      Notes for Squad
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Runners & boots, arrive 10 mins early"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-900"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowCreateForm(false)}
                    className="px-4 min-h-[40px] rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEvent}
                    className="px-4 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-xs cursor-pointer disabled:opacity-60"
                  >
                    {savingEvent ? 'Saving...' : 'Save to Calendar'}
                  </button>
                </div>
              </form>
            )}

            {/* Event Cards */}
            {visibleEvents.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center space-y-3">
                <CalendarDays className="w-10 h-10 text-emerald-600 mx-auto opacity-80" />
                <div className="space-y-1">
                  <h3 className="text-sm font-black text-slate-900">
                    No training events on your calendar yet
                  </h3>
                  <p className="text-xs text-slate-600 font-medium max-w-md mx-auto">
                    {canManageEvents
                      ? 'Set up a training session with a date, time, and linked drill plan so your coaches and players can jump straight in.'
                      : 'Ask your coach to schedule a session on the calendar, or pick any training plan on the right to start now.'}
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2 pt-1">
                  {canManageEvents && (
                    <button
                      type="button"
                      onClick={() => setShowCreateForm(true)}
                      className="px-4 min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <CalendarPlus className="w-4 h-4" />
                      <span>Set Up Training Event</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onQuickOpen('timeline')}
                    className="px-4 min-h-[42px] rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-800 text-xs font-black cursor-pointer"
                  >
                    View Weekly Timeline
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {visibleEvents.map((ev) => {
                  const linkedPlan = ev.planId
                    ? trainingState.plans.find((p) => p.id === ev.planId)
                    : undefined;
                  const dateLabel = formatEventDateLabel(ev.date, todayStr);
                  const isToday = ev.date === todayStr;

                  return (
                    <div
                      key={ev.id}
                      className={`rounded-2xl border p-4 transition space-y-3 ${
                        isToday
                          ? 'bg-emerald-50/50 border-emerald-300 shadow-xs'
                          : 'bg-slate-50/70 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                            <span
                              className={`px-2 py-0.5 rounded-lg text-[11px] font-black ${
                                isToday
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-slate-900 text-white'
                              }`}
                            >
                              {dateLabel}
                            </span>
                            <span className="font-mono tabular-nums text-slate-700">
                              {formatTime12h(ev.startTime)}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="font-mono tabular-nums text-slate-600">
                              {ev.durationMins} min
                            </span>
                          </div>

                          <h3 className="text-base font-black text-slate-900 truncate">
                            {ev.title}
                          </h3>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 font-medium">
                            {ev.location && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="w-3.5 h-3.5 text-slate-500" />
                                <span>{ev.location}</span>
                              </span>
                            )}
                            {linkedPlan && (
                              <span className="inline-flex items-center gap-1 text-indigo-700 font-bold">
                                <Layers className="w-3.5 h-3.5" />
                                <span>Plan: {linkedPlan.name}</span>
                              </span>
                            )}
                          </div>

                          {ev.notes && (
                            <p className="text-xs text-slate-600 font-medium pt-0.5">
                              {ev.notes}
                            </p>
                          )}
                        </div>

                        {canManageEvents && (
                          <button
                            type="button"
                            onClick={() => onDeleteEvent(ev.id)}
                            title="Remove training event"
                            className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onStartFromEvent(ev, 'session')}
                          className="flex-1 min-w-[140px] min-h-[42px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Open Session</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartFromEvent(ev, 'timer')}
                          className="min-h-[42px] px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          <span>Start Lock-Screen Timer</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* RIGHT: Saved Training Plans Picker (5 Cols) */}
          <section className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-indigo-700">
                  <Layers className="w-3.5 h-3.5" />
                  <span>Training Plans</span>
                </div>
                <h2 className="text-lg sm:text-xl font-black text-slate-900 mt-0.5">
                  Select a Plan to Use
                </h2>
              </div>

              <button
                type="button"
                onClick={() => onQuickOpen('plans')}
                className="px-3 min-h-[36px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-black transition cursor-pointer"
              >
                Manage
              </button>
            </div>

            {trainingState.plans.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center space-y-3">
                <p className="text-xs font-bold text-slate-600">
                  No session plans created yet.
                </p>
                <button
                  type="button"
                  onClick={() => onQuickOpen('plans')}
                  className="px-4 min-h-[40px] rounded-xl bg-slate-900 text-white text-xs font-black cursor-pointer"
                >
                  Build a Training Plan
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {trainingState.plans.map((plan) => {
                  const isActive = plan.id === trainingState.activePlanId;
                  const totalMins = calculatePlanTotalMins(plan, drills);
                  const planDrillObjs = plan.drills
                    .map((id) => drills.find((d) => d.id === id))
                    .filter((d): d is Drill => Boolean(d));

                  return (
                    <div
                      key={plan.id}
                      className={`rounded-2xl border p-4 transition space-y-3 ${
                        isActive
                          ? 'bg-indigo-50/50 border-indigo-300 shadow-xs'
                          : 'bg-slate-50/80 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-black text-slate-900 truncate">
                              {plan.name}
                            </h3>
                            {isActive && (
                              <span className="px-2 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-black uppercase">
                                Active
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-mono tabular-nums text-slate-600 font-bold mt-0.5">
                            {planDrillObjs.length} drills · {totalMins} mins total
                          </p>
                        </div>
                      </div>

                      {planDrillObjs.length > 0 && (
                        <div className="space-y-1">
                          {planDrillObjs.slice(0, 3).map((d, idx) => (
                            <div
                              key={`${d.id}-${idx}`}
                              className="flex items-center justify-between text-xs text-slate-700 bg-white/90 px-2.5 py-1.5 rounded-lg border border-slate-200/80"
                            >
                              <span className="font-bold truncate pr-2">
                                {idx + 1}. {d.title}
                              </span>
                              <span className="font-mono tabular-nums text-slate-500 shrink-0">
                                {d.mins}m
                              </span>
                            </div>
                          ))}
                          {planDrillObjs.length > 3 && (
                            <div className="text-[11px] font-bold text-slate-500 pl-1">
                              +{planDrillObjs.length - 3} more drill{planDrillObjs.length - 3 === 1 ? '' : 's'}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectPlan(plan.id, isIPhone ? 'session' : 'studio')}
                          className="flex-1 min-h-[40px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black transition cursor-pointer"
                        >
                          Use Plan
                        </button>
                        {planDrillObjs.length > 0 && (
                          <button
                            type="button"
                            onClick={() => onSelectPlan(plan.id, 'timer')}
                            className="min-h-[40px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black flex items-center gap-1.5 transition cursor-pointer"
                          >
                            <Clock className="w-3.5 h-3.5" />
                            <span>Start Drill Timer</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Bottom Workspace Shortcuts */}
        <section className="space-y-2.5">
          <div className="text-[11px] font-black uppercase tracking-wider text-slate-500">
            More Training Tools
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <button
              type="button"
              onClick={() => onQuickOpen('running')}
              className="p-3.5 rounded-2xl bg-white border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/40 text-left transition cursor-pointer space-y-1 shadow-2xs"
            >
              <Footprints className="w-4 h-4 text-emerald-700" />
              <div className="text-xs font-black text-slate-900">Running Shuttles</div>
              <div className="text-[11px] text-slate-600 font-medium">60s Cap / 30s Rest</div>
            </button>

            <button
              type="button"
              onClick={() => onQuickOpen('live')}
              className="p-3.5 rounded-2xl bg-white border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/40 text-left transition cursor-pointer space-y-1 shadow-2xs"
            >
              <Timer className="w-4 h-4 text-emerald-600" />
              <div className="text-xs font-black text-slate-900">Live Field Recorder</div>
              <div className="text-[11px] text-slate-600 font-medium">Runs, jumps & drill logs</div>
            </button>

            <button
              type="button"
              onClick={() => onQuickOpen('studio')}
              className="p-3.5 rounded-2xl bg-white border border-slate-200 hover:border-sky-300 hover:bg-sky-50/40 text-left transition cursor-pointer space-y-1 shadow-2xs"
            >
              <Compass className="w-4 h-4 text-sky-600" />
              <div className="text-xs font-black text-slate-900">Drill Studio</div>
              <div className="text-[11px] text-slate-600 font-medium">{drills.length} tactical boards</div>
            </button>

            <button
              type="button"
              onClick={() => onQuickOpen('timeline')}
              className="p-3.5 rounded-2xl bg-white border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 text-left transition cursor-pointer space-y-1 shadow-2xs"
            >
              <CalendarDays className="w-4 h-4 text-indigo-600" />
              <div className="text-xs font-black text-slate-900">Weekly Timeline</div>
              <div className="text-[11px] text-slate-600 font-medium">7-day load & 6-wk plan</div>
            </button>

            <button
              type="button"
              onClick={() => onQuickOpen('strength')}
              className="p-3.5 rounded-2xl bg-white border border-slate-200 hover:border-amber-300 hover:bg-amber-50/40 text-left transition cursor-pointer space-y-1 shadow-2xs"
            >
              <Dumbbell className="w-4 h-4 text-amber-600" />
              <div className="text-xs font-black text-slate-900">Strength & Plyo</div>
              <div className="text-[11px] text-slate-600 font-medium">Speed & vertical leaps</div>
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
