import React, { useMemo, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  Circle,
  Footprints,
  Play,
  Timer,
  User,
} from 'lucide-react';
import type { TrainingCalendarEvent } from '../types';
import {
  SOLO_8WK_PLAN,
  SOLO_8WK_PLAN_ID,
  SOLO_8WK_SCHEDULE,
  SOLO_KICKING_DRILL_IDS,
  SOLO_RUNNING_30M_DRILL_ID,
  buildSolo8WeekCalendarEvents,
  loadSolo8WeekCompletedIds,
  saveSolo8WeekCompletedIds,
  type SoloWeekDayPair,
} from '../data/soloTrainingPlan';
import { getTodayDateStr } from '../utils/trainingEvents';

interface SoloEightWeekPlanCardProps {
  teamId?: string;
  isActivePlan: boolean;
  onActivatePlan: () => void;
  onOpenDrill: (drillId: string) => void;
  onOpenRunningBlock: () => void;
  onScheduleEvents?: (events: TrainingCalendarEvent[]) => Promise<void> | void;
  existingEvents?: TrainingCalendarEvent[];
  createdBy?: string;
  createdByName?: string;
}

const DAY_PAIR_LABELS: { value: SoloWeekDayPair; label: string }[] = [
  { value: 'tue_thu', label: 'Tue & Thu' },
  { value: 'tue_fri', label: 'Tue & Fri' },
  { value: 'mon_thu', label: 'Mon & Thu' },
  { value: 'wed_sat', label: 'Wed & Sat' },
];

const KICKING_QUICK_LABELS: { id: string; label: string; mins: number }[] = [
  { id: SOLO_KICKING_DRILL_IDS[0], label: '1. Gate & Bin Precision', mins: 8 },
  { id: SOLO_KICKING_DRILL_IDS[1], label: '2. Boundary Checkside Arc', mins: 8 },
  { id: SOLO_KICKING_DRILL_IDS[2], label: '3. Ground-Ball to Kick', mins: 7 },
  { id: SOLO_KICKING_DRILL_IDS[3], label: '4. Fatigue Routine Set Shot', mins: 7 },
];

export default function SoloEightWeekPlanCard({
  teamId,
  isActivePlan,
  onActivatePlan,
  onOpenDrill,
  onOpenRunningBlock,
  onScheduleEvents,
  existingEvents = [],
  createdBy,
  createdByName,
}: SoloEightWeekPlanCardProps) {
  const [completedIds, setCompletedIds] = useState<string[]>(() =>
    loadSolo8WeekCompletedIds(teamId)
  );
  const [showScheduler, setShowScheduler] = useState(false);
  const [startDateStr, setStartDateStr] = useState<string>(() => getTodayDateStr());
  const [dayPair, setDayPair] = useState<SoloWeekDayPair>('tue_thu');
  const [startTime, setStartTime] = useState<string>('17:30');
  const [scheduling, setScheduling] = useState(false);
  const [scheduleNotice, setScheduleNotice] = useState<string | null>(null);

  const scheduledEventsMap = useMemo(() => {
    const map = new Map<string, TrainingCalendarEvent>();
    for (const ev of existingEvents) {
      if (ev.planId === SOLO_8WK_PLAN_ID || ev.id.startsWith('solo-8wk-')) {
        map.set(ev.id, ev);
      }
    }
    return map;
  }, [existingEvents]);

  const scheduledCount = useMemo(
    () => existingEvents.filter((e) => e.planId === SOLO_8WK_PLAN_ID).length,
    [existingEvents]
  );

  const completedCount = completedIds.length;
  const pct = Math.round((completedCount / 16) * 100);

  const toggleSessionDone = (sessionKey: string) => {
    setCompletedIds((prev) => {
      const next = prev.includes(sessionKey)
        ? prev.filter((id) => id !== sessionKey)
        : [...prev, sessionKey];
      saveSolo8WeekCompletedIds(teamId, next);
      return next;
    });
  };

  const handleScheduleAll16 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onScheduleEvents) return;
    setScheduling(true);
    setScheduleNotice(null);
    try {
      const events = buildSolo8WeekCalendarEvents({
        startDateStr,
        dayPair,
        startTime,
        teamId: teamId || 'default',
        createdBy,
        createdByName,
      });
      await onScheduleEvents(events);
      onActivatePlan();
      setScheduleNotice(
        `Scheduled all 16 solo sessions (8 weeks × 2/week) starting ${events[0]?.date || startDateStr}.`
      );
      setShowScheduler(false);
    } finally {
      setScheduling(false);
    }
  };

  return (
    <section
      id="solo-8-week-plan"
      className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-5"
    >
      {/* Top Program Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-black uppercase tracking-wider text-emerald-700">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200">
              <User className="w-3 h-3" />1 Player Solo Program
            </span>
            <span className="font-mono tabular-nums text-slate-600">
              8 Weeks · 2 Sessions / Week · 16 Total
            </span>
          </div>
          <h3 className="text-lg sm:text-xl font-black text-slate-900">
            {SOLO_8WK_PLAN.name}
          </h3>
          <p className="text-xs text-slate-600 font-medium">
            Every session follows the same clean structure: <strong className="text-slate-900">30 min Running</strong> followed by <strong className="text-slate-900">4 Solo Kicking Drills (30 min)</strong> — built for 1 athlete with phone or standalone Apple Watch.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isActivePlan && (
            <button
              type="button"
              onClick={onActivatePlan}
              className="min-h-[40px] px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black cursor-pointer transition whitespace-nowrap"
            >
              Activate 8-Week Plan
            </button>
          )}
          <button
            type="button"
            onClick={onOpenRunningBlock}
            className="min-h-[40px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
          >
            <Timer className="w-3.5 h-3.5 text-emerald-400" />
            <span>30m Run Timer / Watch</span>
          </button>
          {onScheduleEvents && (
            <button
              type="button"
              onClick={() => setShowScheduler((v) => !v)}
              className="min-h-[40px] px-3.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>
                {scheduledCount > 0 ? `Reschedule 16 Dates (${scheduledCount})` : 'Schedule 8 Weeks to Calendar'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Progress & Session Blueprint Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-5 rounded-2xl bg-slate-950 text-white p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              8-Week Completion
            </span>
            <span className="font-mono tabular-nums text-xs font-black text-emerald-400">
              {completedCount} / 16 Sessions ({pct}%)
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-emerald-400 transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-300">
            <span>2 sessions/wk × 60 mins</span>
            <span>Watch offline sync ready</span>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2.5">
          <div className="text-[11px] font-black uppercase tracking-wider text-slate-500">
            Per-Session Solo Structure (60 mins · 1 Player)
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onOpenDrill(SOLO_RUNNING_30M_DRILL_ID)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Play className="w-3 h-3 text-emerald-400" />
              <span>30m Solo Running Block</span>
            </button>
            {KICKING_QUICK_LABELS.map((k) => (
              <button
                key={k.id}
                type="button"
                onClick={() => onOpenDrill(k.id)}
                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-amber-50 border border-slate-200 hover:border-amber-300 text-slate-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition"
              >
                <Footprints className="w-3 h-3 text-amber-600" />
                <span>{k.label}</span>
                <span className="font-mono tabular-nums text-[10px] text-slate-500">
                  {k.mins}m
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Inline 8-Week Calendar Scheduler */}
      {showScheduler && onScheduleEvents && (
        <form
          onSubmit={(e) => void handleScheduleAll16(e)}
          className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
        >
          <div>
            <label className="block text-[11px] font-black uppercase tracking-wider text-emerald-900 mb-1">
              Week 1 Start Date
            </label>
            <input
              type="date"
              value={startDateStr}
              onChange={(e) => setStartDateStr(e.target.value)}
              className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-emerald-200 text-xs font-bold text-slate-900"
            />
          </div>
          <div>
            <label className="block text-[11px] font-black uppercase tracking-wider text-emerald-900 mb-1">
              Twice-Weekly Days
            </label>
            <select
              value={dayPair}
              onChange={(e) => setDayPair(e.target.value as SoloWeekDayPair)}
              className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-emerald-200 text-xs font-bold text-slate-900 cursor-pointer"
            >
              {DAY_PAIR_LABELS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-black uppercase tracking-wider text-emerald-900 mb-1">
              Session Time
            </label>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-emerald-200 text-xs font-bold text-slate-900"
            />
          </div>
          <button
            type="submit"
            disabled={scheduling}
            className="min-h-[38px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer transition"
          >
            {scheduling ? 'Scheduling...' : 'Create All 16 Sessions'}
          </button>
        </form>
      )}

      {scheduleNotice && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-bold text-emerald-900">
          {scheduleNotice}
        </div>
      )}

      {/* 8-Week Twice-Weekly Session Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {SOLO_8WK_SCHEDULE.map((wk) => {
          const sessions = [wk.sessionA, wk.sessionB];
          const weekDoneCount = sessions.filter((s) =>
            completedIds.includes(`w${wk.week}-${s.sessionCode}`)
          ).length;

          return (
            <div
              key={wk.week}
              className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-black text-slate-900">{wk.phaseTitle}</h4>
                  <p className="text-[11px] text-slate-600 font-medium">{wk.focusSummary}</p>
                </div>
                <span
                  className={`font-mono tabular-nums text-[11px] font-black px-2 py-0.5 rounded-md border shrink-0 ${
                    weekDoneCount === 2
                      ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  {weekDoneCount}/2 Done
                </span>
              </div>

              <div className="space-y-2">
                {sessions.map((spec) => {
                  const key = `w${wk.week}-${spec.sessionCode}`;
                  const isDone = completedIds.includes(key);
                  const calId = `solo-8wk-w${wk.week}-${spec.sessionCode.toLowerCase()}-${teamId || 'default'}`;
                  const calEvent = scheduledEventsMap.get(calId);

                  return (
                    <div
                      key={key}
                      className={`rounded-xl border p-3 transition ${
                        isDone
                          ? 'bg-emerald-50/70 border-emerald-300'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => toggleSessionDone(key)}
                          className="flex items-start gap-2.5 text-left cursor-pointer group flex-1 min-w-0"
                        >
                          {isDone ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          ) : (
                            <Circle className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-black text-slate-900 leading-snug">
                              {spec.title}
                            </div>
                            <div className="text-[11px] text-slate-600 mt-1">
                              <span className="font-bold text-slate-800">30m Run:</span>{' '}
                              {spec.runningTarget}
                            </div>
                            <div className="text-[11px] text-slate-600 mt-0.5">
                              <span className="font-bold text-slate-800">4 Solo Kicking Drills:</span>{' '}
                              {spec.kickingFocus}
                            </div>
                          </div>
                        </button>
                        {calEvent?.date && (
                          <span className="font-mono tabular-nums text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded shrink-0">
                            {calEvent.date}
                          </span>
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
    </section>
  );
}
