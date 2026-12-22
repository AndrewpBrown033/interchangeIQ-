import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  Circle,
  Compass,
  Dumbbell,
  Flame,
  ShieldCheck,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react';
import { Drill, TrainingState } from '../types';
import {
  GIRLS_STRENGTH_PROGRAMS,
  StrengthAgeGroup,
} from '../data/girlsStrengthPrograms';
import { COHORT_BENCHMARKS } from '../utils/interchangeIQRubric';

interface GirlsTrainingTimelineProps {
  drills: Drill[];
  trainingState: TrainingState;
  onOpenFootballDrill: (drillId: string) => void;
  onOpenStrengthView: () => void;
}

type MatchDayOption = 'sat' | 'sun';
type TimelineBlockType = 'recovery' | 'football_speed' | 'football_leap' | 'primer' | 'match';

interface TimelineDayPlan {
  id: string;
  shortDay: string;
  fullDay: string;
  title: string;
  type: TimelineBlockType;
  loadScore: number; // 1..5 scale for visual bar
  loadLabel: string;
  totalMins: number;
  strengthSessionIds?: ('day-a' | 'day-b' | 'day-c')[];
  footballFocus: string;
  hydrationAndSleepCue: string;
}

interface MesocycleWeek {
  week: number;
  phase: string;
  title: string;
  rpe: number; // 1..10
  volumeNote: string;
  sprintTarget: string;
  leapTarget: string;
  keyMilestone: string;
}

const AGE_STORAGE_KEY = 'iiq_strength_age_v1';
const MATCH_DAY_KEY = 'iiq_girls_timeline_matchday_v1';
const DONE_DAYS_KEY = 'iiq_girls_timeline_done_v1';

const AGE_OPTIONS: { id: StrengthAgeGroup; label: string; tag: string }[] = [
  { id: 'U12', label: 'U/12 Girls', tag: '2 sessions / wk · Foundation' },
  { id: 'U14', label: 'U/14 Girls', tag: '2–3 sessions / wk · Elastic Power' },
  { id: 'U16', label: 'U/16 Girls', tag: '3 sessions / wk · Contrast Peak' },
];

function buildWeeklyTimeline(ageGroup: StrengthAgeGroup, matchDay: MatchDayOption): TimelineDayPlan[] {
  const prog = GIRLS_STRENGTH_PROGRAMS[ageGroup];
  const sessionA = prog.sessions.find((s) => s.id === 'day-a');
  const sessionB = prog.sessions.find((s) => s.id === 'day-b');
  const sessionC = prog.sessions.find((s) => s.id === 'day-c');
  const sAMins = sessionA?.durationMins || 30;
  const sBMins = sessionB?.durationMins || 30;
  const sCMins = sessionC?.durationMins || 22;

  if (matchDay === 'sat') {
    return [
      {
        id: 'mon',
        shortDay: 'Mon',
        fullDay: 'Monday',
        title: 'Mobility & Ankle Spring',
        type: 'recovery',
        loadScore: 2,
        loadLabel: 'Light · 15 min',
        totalMins: 15,
        footballFocus: 'Light ball touch, hamstring glides & hip opener routine at home.',
        hydrationAndSleepCue: 'Aim for 9+ hrs sleep & replenish fluids after weekend match.',
      },
      {
        id: 'tue',
        shortDay: 'Tue',
        fullDay: 'Tuesday',
        title: 'Football + Sprint Speed',
        type: 'football_speed',
        loadScore: 5,
        loadLabel: `High · ${55 + sAMins} min`,
        totalMins: 55 + sAMins,
        strengthSessionIds: ['day-a'],
        footballFocus: 'First-step acceleration, corridor handball chains & pressure transitions.',
        hydrationAndSleepCue: 'Complete Session A speed/strength crisp before fatigue sets in.',
      },
      {
        id: 'wed',
        shortDay: 'Wed',
        fullDay: 'Wednesday',
        title: 'Active Recovery & Touch',
        type: 'recovery',
        loadScore: 1,
        loadLabel: 'Recovery · 20 min',
        totalMins: 20,
        footballFocus: 'Low-impact kicking accuracy, wall passes & calf foam rolling.',
        hydrationAndSleepCue: '48h recovery window before Thursday AFL plyometrics & vertical power session.',
      },
      {
        id: 'thu',
        shortDay: 'Thu',
        fullDay: 'Thursday',
        title: 'AFL Plyo + Vertical Leap',
        type: 'football_leap',
        loadScore: 4,
        loadLabel: `Power · ${45 + sBMins + Math.round(sCMins * 0.6)} min`,
        totalMins: 45 + sBMins + Math.round(sCMins * 0.6),
        strengthSessionIds: ['day-c', 'day-b'],
        footballFocus: 'Warm-up with Session C AFL Plyometrics (lateral evasion cuts & marking catches) into overhead marking drills.',
        hydrationAndSleepCue: 'Keep AFL plyometric jumps crisp with full rest and quiet soft knees-over-toes landings.',
      },
      {
        id: 'fri',
        shortDay: 'Fri',
        fullDay: 'Friday',
        title: 'Pre-Match Neural Taper',
        type: 'primer',
        loadScore: 2,
        loadLabel: 'Primer · 15 min',
        totalMins: 15,
        footballFocus: 'Short 10 m strides, 3 × 5 pogo hops & tactical set-play walk-through.',
        hydrationAndSleepCue: 'Early dinner with complex carbs + water bottle ready for Saturday.',
      },
      {
        id: 'sat',
        shortDay: 'Sat',
        fullDay: 'Saturday',
        title: 'Match Day',
        type: 'match',
        loadScore: 5,
        loadLabel: 'Game · 70 min',
        totalMins: 70,
        footballFocus: 'Apply explosive 5 m chase speed & contested vertical marking in game.',
        hydrationAndSleepCue: 'Dynamic 8-min warm-up before first bounce; protein snack post-game.',
      },
      {
        id: 'sun',
        shortDay: 'Sun',
        fullDay: 'Sunday',
        title: 'Rest & Family Recovery',
        type: 'recovery',
        loadScore: 1,
        loadLabel: 'Off · 15 min',
        totalMins: 15,
        footballFocus: 'Walk, stretch quads/hamstrings & review one highlight from Match Day.',
        hydrationAndSleepCue: 'Zero structured sprinting or jumping — let tendons rebuild stronger.',
      },
    ];
  }

  // Sunday Match Day layout (shifts Session B to Thursday or Friday primer for 48h buffer)
  return [
    {
      id: 'mon',
      shortDay: 'Mon',
      fullDay: 'Monday',
      title: 'Post-Match Flush & Mobility',
      type: 'recovery',
      loadScore: 1,
      loadLabel: 'Recovery · 15 min',
      totalMins: 15,
      footballFocus: 'Gentle hamstring/hip mobility & recovery walk following Sunday match.',
      hydrationAndSleepCue: 'Rehydrate and prioritize early sleep to restore neuromuscular energy.',
    },
    {
      id: 'tue',
      shortDay: 'Tue',
      fullDay: 'Tuesday',
      title: 'Football + Sprint Speed',
      type: 'football_speed',
      loadScore: 5,
      loadLabel: `High · ${55 + sAMins} min`,
      totalMins: 55 + sAMins,
      strengthSessionIds: ['day-a'],
      footballFocus: 'Acceleration mechanics, fast handball support & 20 m sprint repeats.',
      hydrationAndSleepCue: 'Stay tall/45° on acceleration starts; track rest periods cleanly.',
    },
    {
      id: 'wed',
      shortDay: 'Wed',
      fullDay: 'Wednesday',
      title: 'Skill Touch & Core Control',
      type: 'recovery',
      loadScore: 2,
      loadLabel: 'Light · 20 min',
      totalMins: 20,
      footballFocus: 'Clean kicking mechanics, non-dominant handballs & trunk stability.',
      hydrationAndSleepCue: 'Light session keeps legs bouncy for Thursday power work.',
    },
    {
      id: 'thu',
      shortDay: 'Thu',
      fullDay: 'Thursday',
      title: 'Football + Vertical Leap',
      type: 'football_leap',
      loadScore: 5,
      loadLabel: `Power · ${55 + sBMins} min`,
      totalMins: 55 + sBMins,
      strengthSessionIds: ['day-b'],
      footballFocus: 'Contested aerial marking, midfield clearances & match simulation.',
      hydrationAndSleepCue: 'Full rest between jump sets keeps vertical take-off height maximal.',
    },
    {
      id: 'fri',
      shortDay: 'Fri',
      fullDay: 'Friday',
      title: 'AFL Plyometrics Session',
      type: 'primer',
      loadScore: 3,
      loadLabel: `Plyo · ${sCMins} min`,
      totalMins: sCMins,
      strengthSessionIds: ['day-c'],
      footballFocus: 'Fresh 48h pre-game Session C AFL Plyometrics: skater evasion cuts, bounds & marking catches.',
      hydrationAndSleepCue: '48-hour recovery buffer before Sunday Match Day bounce — keep contacts crisp, never sloppy.',
    },
    {
      id: 'sat',
      shortDay: 'Sat',
      fullDay: 'Saturday',
      title: 'Pre-Match Primer',
      type: 'primer',
      loadScore: 2,
      loadLabel: 'Primer · 15 min',
      totalMins: 15,
      footballFocus: 'Fast crisp pogo springs, 3 × 15 m acceleration pop & set-shot touches.',
      hydrationAndSleepCue: 'Short & snappy — leave the tank 100% full for Sunday morning.',
    },
    {
      id: 'sun',
      shortDay: 'Sun',
      fullDay: 'Sunday',
      title: 'Match Day',
      type: 'match',
      loadScore: 5,
      loadLabel: 'Game · 70 min',
      totalMins: 70,
      footballFocus: 'Bring first-step chase pressure & confident overhead leap all 4 quarters.',
      hydrationAndSleepCue: 'Complete dynamic ACL warm-up 15 mins before siren.',
    },
  ];
}

function buildSixWeekProgression(ageGroup: StrengthAgeGroup): MesocycleWeek[] {
  const isU12 = ageGroup === 'U12';
  const isU14 = ageGroup === 'U14';
  return [
    {
      week: 1,
      phase: 'Phase 1 · Foundation',
      title: 'Landing Alignment & Posture',
      rpe: 5.5,
      volumeNote: isU12 ? '2 × 6–8 reps · Max 24 plyo contacts' : '3 × 6–8 reps · Light Load',
      sprintTarget: '45° wall drive & skater bound stick',
      leapTarget: '2s freeze stick + 20 cm soft drop',
      keyMilestone: 'Establish baseline 20 m sprint, vertical jump & quiet ACL landing control.',
    },
    {
      week: 2,
      phase: 'Phase 1 · Foundation',
      title: 'Hip Hinge & Ankle Spring',
      rpe: 6.0,
      volumeNote: isU12 ? '3 × 6–8 reps · 2–4 kg DBs' : '3 × 6–8 reps · Moderate DBs',
      sprintTarget: 'First-3-step drive + skip-stride bounds',
      leapTarget: 'Pogo rebound (<200ms) + 1-step AFL catch',
      keyMilestone: 'Zero inward knee collapse on skater cuts, split squats and box landings.',
    },
    {
      week: 3,
      phase: 'Phase 2 · Force Build',
      title: 'Progressive Resistance + AFL Plyo',
      rpe: 6.8,
      volumeNote: isU12 ? '3 × 6–8 reps · 3–5 kg DBs' : isU14 ? '3–4 × 6 reps · Trap Bar 18–22 kg' : '4 × 5 reps · 75% Trap Bar / Squat',
      sprintTarget: 'Banded starts + lateral skater 5 m cut',
      leapTarget: 'Explosive goblet + staggered marking leap',
      keyMilestone: 'Add +1–2 kg only while bar & plyometric rebound speed stay snappy.',
    },
    {
      week: 4,
      phase: 'Phase 2 · Force Build',
      title: 'Unilateral & Hamstring Armor',
      rpe: 7.4,
      volumeNote: isU12 ? '3 × 5–8 reps · Tempo control' : isU14 ? '3–4 × 5–6 reps · ~34 plyo contacts' : '4 × 4–5 reps · ~38 plyo contacts',
      sprintTarget: 'RDL eccentric control + single-leg bounds',
      leapTarget: 'Split squat symmetry + drop-to-rebound',
      keyMilestone: 'Mid-block check: left vs right skater bound & single-leg hop symmetry within 5%.',
    },
    {
      week: 5,
      phase: 'Phase 3 · Speed-Power Peak',
      title: 'Maximal Contrast & Aerial Velocity',
      rpe: 8.0,
      volumeNote: isU12 ? '3 × 4–6 reps · Max jump intent' : '4 × 4 reps · Full 90–120s rest',
      sprintTarget: 'Unresisted 20 m + mini-hurdle bounds',
      leapTarget: 'Contested pack marking leap + CMJ peak',
      keyMilestone: 'Peak rate of force development — crisp AFL plyo contacts with full recovery.',
    },
    {
      week: 6,
      phase: 'Phase 4 · Taper & Test',
      title: 'Freshness & Combine Retest',
      rpe: 6.0,
      volumeNote: '2 × 4 reps · 40% lower volume',
      sprintTarget: '20 m Electronic / Timed Trial',
      leapTarget: 'Vertical Leap Combine Retest',
      keyMilestone: 'Retest 20 m Sprint & Vertical Leap in Player Profile to track gains.',
    },
  ];
}

export const GirlsTrainingTimeline: React.FC<GirlsTrainingTimelineProps> = ({
  drills,
  trainingState,
  onOpenFootballDrill,
  onOpenStrengthView,
}) => {
  const [ageGroup, setAgeGroup] = useState<StrengthAgeGroup>(() => {
    try {
      const saved = localStorage.getItem(AGE_STORAGE_KEY);
      if (saved === 'U12' || saved === 'U14' || saved === 'U16') return saved;
    } catch {}
    return 'U14';
  });

  const [matchDay, setMatchDay] = useState<MatchDayOption>(() => {
    try {
      const saved = localStorage.getItem(MATCH_DAY_KEY);
      if (saved === 'sat' || saved === 'sun') return saved;
    } catch {}
    return 'sat';
  });

  const [selectedDayId, setSelectedDayId] = useState<string>('tue');
  const [selectedWeekNum, setSelectedWeekNum] = useState<number>(3);

  const [doneKeys, setDoneKeys] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(DONE_DAYS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(AGE_STORAGE_KEY, ageGroup);
    } catch {}
  }, [ageGroup]);

  useEffect(() => {
    try {
      localStorage.setItem(MATCH_DAY_KEY, matchDay);
    } catch {}
  }, [matchDay]);

  useEffect(() => {
    try {
      localStorage.setItem(DONE_DAYS_KEY, JSON.stringify(doneKeys));
    } catch {}
  }, [doneKeys]);

  const weeklyPlan = useMemo(
    () => buildWeeklyTimeline(ageGroup, matchDay),
    [ageGroup, matchDay]
  );

  const sixWeekPlan = useMemo(
    () => buildSixWeekProgression(ageGroup),
    [ageGroup]
  );

  const selectedDay = weeklyPlan.find((d) => d.id === selectedDayId) || weeklyPlan[1];
  const selectedWeek = sixWeekPlan.find((w) => w.week === selectedWeekNum) || sixWeekPlan[0];
  const program = GIRLS_STRENGTH_PROGRAMS[ageGroup];
  const femaleBenchmark = COHORT_BENCHMARKS.Female[ageGroup];

  // Pull football drills from the active session plan (or fallback to first 4 drills)
  const activePlan =
    trainingState.plans.find((p) => p.id === trainingState.activePlanId) ||
    trainingState.plans[0] ||
    null;

  const planDrills: Drill[] = useMemo(() => {
    if (activePlan && activePlan.drills.length > 0) {
      const mapped = activePlan.drills
        .map((id) => drills.find((d) => d.id === id))
        .filter((d): d is Drill => Boolean(d));
      if (mapped.length > 0) return mapped;
    }
    return drills.slice(0, 4);
  }, [activePlan, drills]);

  const dayFootballDrills: Drill[] = useMemo(() => {
    if (selectedDay.type === 'football_speed') {
      return planDrills.slice(0, 2);
    }
    if (selectedDay.type === 'football_leap') {
      return planDrills.length > 2 ? planDrills.slice(2, 4) : planDrills.slice(0, 2);
    }
    if (selectedDay.type === 'primer') {
      return planDrills.slice(0, 1);
    }
    return [];
  }, [selectedDay.type, planDrills]);

  const dayStrengthSessions = useMemo(() => {
    if (!selectedDay.strengthSessionIds || selectedDay.strengthSessionIds.length === 0) return [];
    return selectedDay.strengthSessionIds
      .map((sid) => program.sessions.find((s) => s.id === sid))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));
  }, [selectedDay.strengthSessionIds, program.sessions]);

  const dayStorageKey = (dayId: string) => `${ageGroup}:${matchDay}:${dayId}`;
  const completedCount = weeklyPlan.filter((d) =>
    doneKeys.includes(dayStorageKey(d.id))
  ).length;
  const progressPct = Math.round((completedCount / weeklyPlan.length) * 100);

  const toggleDayDone = (dayId: string) => {
    const key = dayStorageKey(dayId);
    setDoneKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const typeColors: Record<TimelineBlockType, { accent: string; bg: string; label: string }> = {
    recovery: { accent: '#94A3B8', bg: 'bg-slate-800 text-slate-200', label: 'Recovery' },
    football_speed: { accent: '#38BDF8', bg: 'bg-sky-500/20 text-sky-300', label: 'Football + Speed' },
    football_leap: { accent: '#34D399', bg: 'bg-emerald-500/20 text-emerald-300', label: 'Football + Leap' },
    primer: { accent: '#FBBF24', bg: 'bg-amber-500/20 text-amber-300', label: 'Primer' },
    match: { accent: '#F97316', bg: 'bg-orange-500/20 text-orange-300', label: 'Match Day' },
  };

  return (
    <div className="space-y-6 text-slate-900">
      {/* Header Control Bar */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 sm:p-6 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-700">
            <CalendarDays className="w-4 h-4" />
            <span>Girls Visual Training Timeline · Football + Strength Plan</span>
          </div>
          <h3 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            {ageGroup} Weekly Schedule & 6-Week Progression
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 font-medium">
            Shows every girl when Football drills, Sprint Speed, Vertical Leap, and Match Recovery happen across the week.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Age Tier Switcher */}
          <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-2xl border border-slate-200">
            {AGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAgeGroup(opt.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer whitespace-nowrap ${
                  ageGroup === opt.id
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Match Day Toggle */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-2xl border border-slate-200">
            <button
              type="button"
              onClick={() => setMatchDay('sat')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                matchDay === 'sat'
                  ? 'bg-orange-500 text-white shadow-xs'
                  : 'text-slate-700 hover:bg-white'
              }`}
            >
              Sat Match
            </button>
            <button
              type="button"
              onClick={() => setMatchDay('sun')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                matchDay === 'sun'
                  ? 'bg-orange-500 text-white shadow-xs'
                  : 'text-slate-700 hover:bg-white'
              }`}
            >
              Sun Match
            </button>
          </div>
        </div>
      </div>

      {/* SECTION 1: INTERACTIVE WEEKLY TIMELINE STAGE (Blueprint #0B1324 matching Strength & Football) */}
      <div className="bg-[#0B1324] text-slate-100 rounded-3xl border border-slate-800 shadow-lg overflow-hidden">
        <div className="px-5 py-3 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-sky-400">
              7-Day Microcycle Timeline
            </span>
            <span className="text-slate-600">·</span>
            <span className="text-xs font-bold text-slate-200">
              Click any day node to view Football drills & strength sets
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs font-mono tabular-nums text-emerald-300 font-bold">
              {completedCount}/7 days complete ({progressPct}%)
            </span>
          </div>
        </div>

        {/* Visual Connected Horizontal Timeline Nodes */}
        <div className="p-5 sm:p-6 overflow-x-auto">
          <div className="min-w-[740px] relative">
            {/* Horizontal connecting rail */}
            <div className="absolute left-8 right-8 top-[58px] h-0.5 bg-slate-800" />

            <div className="grid grid-cols-7 gap-3 relative z-10">
              {weeklyPlan.map((day) => {
                const isSelected = selectedDay.id === day.id;
                const isDone = doneKeys.includes(dayStorageKey(day.id));
                const meta = typeColors[day.type];
                const barHeightPx = day.loadScore * 8; // 8px..40px proportional load meter

                return (
                  <button
                    key={day.id}
                    type="button"
                    onClick={() => setSelectedDayId(day.id)}
                    className={`flex flex-col items-center p-3.5 rounded-2xl border transition cursor-pointer text-center ${
                      isSelected
                        ? 'bg-slate-900 border-sky-400 shadow-md'
                        : 'bg-slate-950/60 border-slate-800/80 hover:border-slate-700 hover:bg-slate-900/70'
                    }`}
                  >
                    {/* Proportional Load Intensity Bar */}
                    <div className="h-10 flex items-end justify-center mb-2">
                      <div
                        className="w-3 rounded-t-sm transition-all duration-200"
                        style={{
                          height: `${barHeightPx}px`,
                          backgroundColor: meta.accent,
                          opacity: isSelected ? 1 : 0.72,
                        }}
                      />
                    </div>

                    {/* Timeline Node Dot */}
                    <div
                      className={`w-6 h-6 rounded-full flex items-center justify-center border-2 mb-2 transition ${
                        isDone
                          ? 'bg-emerald-500 border-emerald-300 text-slate-950'
                          : isSelected
                          ? 'bg-[#0B1324] border-sky-400 text-sky-300'
                          : 'bg-[#0B1324] border-slate-500 text-slate-300'
                      }`}
                    >
                      {isDone ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : day.type === 'match' ? (
                        <Trophy className="w-3 h-3 text-orange-400" />
                      ) : (
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: meta.accent }} />
                      )}
                    </div>

                    <div className="text-xs font-black text-white">
                      {day.shortDay}
                    </div>
                    <div className="text-[11px] font-bold text-slate-200 mt-0.5 leading-tight line-clamp-2 min-h-[28px]">
                      {day.title}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-300 mt-1">
                      {day.totalMins}m
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Selected Day Focus Inspector */}
        <div className="bg-slate-950/75 border-t border-slate-800 p-5 sm:p-6 grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Day Summary & Action */}
          <div className="xl:col-span-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-sky-400 font-bold">
                {selectedDay.fullDay} · {selectedDay.loadLabel}
              </span>
              <button
                type="button"
                onClick={() => toggleDayDone(selectedDay.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer whitespace-nowrap ${
                  doneKeys.includes(dayStorageKey(selectedDay.id))
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                }`}
              >
                {doneKeys.includes(dayStorageKey(selectedDay.id)) ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Completed</span>
                  </>
                ) : (
                  <>
                    <Circle className="w-3.5 h-3.5" />
                    <span>Mark Day Done</span>
                  </>
                )}
              </button>
            </div>

            <h4 className="text-lg font-black text-white">{selectedDay.title}</h4>
            <p className="text-xs text-slate-300 leading-relaxed font-medium">
              {selectedDay.footballFocus}
            </p>

            <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <p className="text-xs text-slate-300 leading-snug">
                {selectedDay.hydrationAndSleepCue}
              </p>
            </div>
          </div>

          {/* Linked Football Drills Block */}
          <div className="xl:col-span-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5" />
                <span>Football Field Drills</span>
              </span>
              <span className="text-[11px] font-mono tabular-nums text-slate-300">
                {dayFootballDrills.length > 0 ? `${dayFootballDrills.length} drills` : 'Low-load touch'}
              </span>
            </div>

            {dayFootballDrills.length > 0 ? (
              <div className="space-y-2">
                {dayFootballDrills.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onOpenFootballDrill(d.id)}
                    className="w-full text-left p-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-sky-500/50 transition flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-black text-white truncate">{d.title}</div>
                      <div className="text-[11px] text-slate-300 font-mono tabular-nums">
                        {d.cat} · {d.mins} min · {d.players}
                      </div>
                    </div>
                    <span className="text-[11px] font-black text-sky-400 whitespace-nowrap shrink-0">
                      Open Studio →
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 text-xs text-slate-300 leading-relaxed">
                {selectedDay.type === 'match'
                  ? 'Game Day priority: apply sharp 5 m chase bursts & aerial marking skills during the 4 quarters.'
                  : 'No heavy pitch drills today — keep legs fresh with light barefoot touches & dynamic mobility.'}
              </div>
            )}
          </div>

          {/* Linked Girls Strength & AFL Plyometrics Block */}
          <div className="xl:col-span-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                <Dumbbell className="w-3.5 h-3.5" />
                <span>Strength & AFL Plyo Block</span>
              </span>
              {dayStrengthSessions.length > 0 && (
                <span className="text-[11px] font-mono tabular-nums text-slate-300">
                  {dayStrengthSessions.map((s) => `${s.durationMins}m`).join(' + ')}
                </span>
              )}
            </div>

            {dayStrengthSessions.length > 0 ? (
              <div className="space-y-2.5">
                {dayStrengthSessions.map((sessionItem) => (
                  <div key={sessionItem.id} className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-black text-white">
                        {sessionItem.title}
                      </div>
                      {sessionItem.id === 'day-a' ? (
                        <Zap className="w-4 h-4 text-amber-400 shrink-0" />
                      ) : sessionItem.id === 'day-c' ? (
                        <Flame className="w-4 h-4 text-sky-400 shrink-0" />
                      ) : (
                        <Flame className="w-4 h-4 text-emerald-400 shrink-0" />
                      )}
                    </div>
                    <ul className="space-y-1 text-[11px] text-slate-200">
                      {sessionItem.exercises.map((ex) => (
                        <li key={ex.id} className="flex items-center justify-between gap-2">
                          <span className="truncate">{ex.name}</span>
                          <span className="font-mono tabular-nums text-slate-300 shrink-0">
                            {ex.sets}×{ex.reps}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={onOpenStrengthView}
                  className="w-full py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition cursor-pointer"
                >
                  Open Movement Diagrams →
                </button>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 text-xs text-slate-300 leading-relaxed space-y-2">
                <p>
                  {selectedDay.type === 'primer'
                    ? 'Optional neural primer only: 3 × 5 ankle pogo hops + 3 × 10 m acceleration pop to feel springy before Match Day.'
                    : 'Recovery window between heavy strength & AFL plyometric days so muscles and tendons adapt.'}
                </p>
                <button
                  type="button"
                  onClick={onOpenStrengthView}
                  className="text-xs font-bold text-sky-400 hover:text-sky-300 underline underline-offset-2 cursor-pointer"
                >
                  Review {ageGroup} Strength & Plyo Library
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* SECTION 2: 6-WEEK PROGRESSION CURVE & MILESTONE TIMELINE */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4" />
              <span>6-Week Strength & Speed Progression</span>
            </div>
            <h4 className="text-lg font-black text-slate-900 mt-0.5">
              How Intensity Builds Toward Girls {ageGroup} Combine Goals
            </h4>
          </div>
          <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-slate-700">
            <span>20 m Sprint Elite: &le; {femaleBenchmark?.sprint20m?.r5.toFixed(2)}s</span>
            <span>·</span>
            <span>Vertical Leap Elite: &ge; {femaleBenchmark?.vertical?.r5} cm</span>
          </div>
        </div>

        {/* SVG Progression Curve + Clickable Week Nodes */}
        <div className="bg-[#0B1324] rounded-2xl border border-slate-800 p-5 overflow-x-auto">
          <div className="min-w-[640px]">
            <svg viewBox="0 0 720 150" className="w-full h-44 block" role="img" aria-label="6-week training intensity timeline">
              <defs>
                <linearGradient id="iiqTimelineArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {/* Subtle Horizontal Reference Lines */}
              {[35, 70, 105].map((yVal) => (
                <line key={yVal} x1="40" y1={yVal} x2="680" y2={yVal} stroke="rgba(148,163,184,0.12)" strokeWidth="1" strokeDasharray="4 4" />
              ))}
              <text x="14" y="39" fill="#94A3B8" fontSize="10" fontWeight="700" fontFamily="monospace">PEAK</text>
              <text x="14" y="74" fill="#94A3B8" fontSize="10" fontWeight="700" fontFamily="monospace">BUILD</text>
              <text x="14" y="109" fill="#94A3B8" fontSize="10" fontWeight="700" fontFamily="monospace">BASE</text>

              {(() => {
                const coords = sixWeekPlan.map((w, i) => {
                  const x = 80 + i * 116;
                  const y = 132 - ((w.rpe - 4) / 5) * 90;
                  return { x, y, w };
                });
                const linePath = coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ');
                const areaPath = `${linePath} L ${coords[coords.length - 1].x} 130 L ${coords[0].x} 130 Z`;

                return (
                  <g>
                    <path d={areaPath} fill="url(#iiqTimelineArea)" />
                    <path d={linePath} fill="none" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />

                    {coords.map(({ x, y, w }) => {
                      const active = w.week === selectedWeekNum;
                      return (
                        <g
                          key={w.week}
                          onClick={() => setSelectedWeekNum(w.week)}
                          className="cursor-pointer"
                        >
                          <line x1={x} y1={y} x2={x} y2="132" stroke={active ? '#FBBF24' : 'rgba(148,163,184,0.2)'} strokeWidth={active ? '2' : '1'} />
                          <circle
                            cx={x}
                            cy={y}
                            r={active ? 9 : 6.5}
                            fill={active ? '#FBBF24' : '#0B1324'}
                            stroke={active ? '#FFFBEB' : '#38BDF8'}
                            strokeWidth="2.5"
                          />
                          <text x={x} y={y - 14} textAnchor="middle" fill={active ? '#FBBF24' : '#E2E8F0'} fontSize="10.5" fontWeight="700" fontFamily="monospace">
                            RPE {w.rpe.toFixed(1)}
                          </text>
                          <text x={x} y="146" textAnchor="middle" fill={active ? '#FFFFFF' : '#CBD5E1'} fontSize="11" fontWeight="800" fontFamily="monospace">
                            WEEK {w.week}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                );
              })()}
            </svg>
          </div>
        </div>

        {/* Selected Week Detail Strip */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-50 rounded-2xl p-4 border border-slate-200">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
              Week {selectedWeek.week} · {selectedWeek.phase}
            </div>
            <div className="text-sm font-black text-slate-900 mt-0.5">{selectedWeek.title}</div>
            <div className="text-xs font-mono tabular-nums text-slate-600 mt-1">
              {selectedWeek.volumeNote}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Sprint Speed Target
            </div>
            <div className="text-xs font-bold text-slate-900 mt-1">{selectedWeek.sprintTarget}</div>
          </div>

          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Vertical Leap Target
            </div>
            <div className="text-xs font-bold text-slate-900 mt-1">{selectedWeek.leapTarget}</div>
          </div>

          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
              Weekly Milestone
            </div>
            <div className="text-xs font-medium text-slate-700 mt-1 leading-snug">
              {selectedWeek.keyMilestone}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default GirlsTrainingTimeline;
