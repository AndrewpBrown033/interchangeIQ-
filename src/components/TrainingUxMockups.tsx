import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CalendarPlus,
  Check,
  ChevronRight,
  Clock,
  Compass,
  Layers,
  Minus,
  Pause,
  Play,
  Plus,
  Search,
  Smartphone,
  Laptop,
  Watch,
  Columns2,
  Printer,
  Square,
  SlidersHorizontal,
} from 'lucide-react';

interface TrainingUxMockupsProps {
  onClose: () => void;
  closeLabel?: string;
}

type FilterMode = 'both' | 'mobile' | 'laptop';

interface MockDrill {
  id: string;
  title: string;
  category: 'Warm-Up' | 'Skills' | 'Tactics' | 'Conditioning';
  mins: number;
  players: string;
  cue: string;
  equipment: string;
}

const MOCK_DRILLS: MockDrill[] = [
  {
    id: 'd1',
    title: 'Triangle Handball Loop',
    category: 'Warm-Up',
    mins: 10,
    players: '12–18 players',
    cue: 'Talk early, hit the chest on the move, follow your handpass.',
    equipment: '6 cones · 3 footballs',
  },
  {
    id: 'd2',
    title: 'Wing Exit Under Pressure',
    category: 'Tactics',
    mins: 15,
    players: '16–22 players',
    cue: 'First look inside 45°, width on weak side before switching.',
    equipment: '8 cones · 2 sets bibs · 6 footballs',
  },
  {
    id: 'd3',
    title: 'Snap & Ground-Ball Craft',
    category: 'Skills',
    mins: 15,
    players: '8–14 players',
    cue: 'Low body height over the ball, clean gather in one take.',
    equipment: '4 cones · 8 footballs · 2 tackle bags',
  },
  {
    id: 'd4',
    title: 'Repeat 60m Transition',
    category: 'Conditioning',
    mins: 12,
    players: 'Full squad',
    cue: 'Hold lane width at 85% speed, 40s jog recovery.',
    equipment: '4 marker poles · whistle',
  },
];

const MOCK_ATHLETES = [
  { id: 'a1', name: 'Mia Thompson', jumper: '4', sprint20: 3.18, leapCm: 54, loadMins: 165, yoyo: '16.4' },
  { id: 'a2', name: 'Chloe Evans', jumper: '11', sprint20: 3.24, leapCm: 51, loadMins: 150, yoyo: '15.8' },
  { id: 'a3', name: 'Ruby Jenkins', jumper: '7', sprint20: 3.12, leapCm: 57, loadMins: 180, yoyo: '17.1' },
  { id: 'a4', name: 'Sienna Patel', jumper: '19', sprint20: 3.31, leapCm: 48, loadMins: 140, yoyo: '15.2' },
];

function formatClock(totalSecs: number): string {
  const s = Math.max(0, Math.floor(totalSecs));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export default function TrainingUxMockups({
  onClose,
  closeLabel = 'Back to App',
}: TrainingUxMockupsProps) {
  const [viewFilter, setViewFilter] = useState<FilterMode>('both');

  // Interactive Phone Mockup States
  const [mobileScreenTab, setMobileScreenTab] = useState<'all' | 'flow'>('all');
  const [activeDrillIdx, setActiveDrillIdx] = useState<number>(1);
  const [timerRunning, setTimerRunning] = useState<boolean>(true);
  const [timerSeconds, setTimerSeconds] = useState<number>(522); // 08:42
  const [selectedTestMetric, setSelectedTestMetric] = useState<'sprint' | 'leap'>('sprint');
  const [athleteScores, setAthleteScores] = useState(MOCK_ATHLETES);
  const [savedCheckBanner, setSavedCheckBanner] = useState<boolean>(false);

  // Coach quick setup phone sheet state
  const [draftEventTitle, setDraftEventTitle] = useState<string>('Thursday Craft & Conditioning');
  const [draftEventDay, setDraftEventDay] = useState<'Today' | 'Thu' | 'Sat'>('Today');
  const [draftEventTime, setDraftEventTime] = useState<string>('5:30 PM');
  const [draftPlanName, setDraftPlanName] = useState<string>('Midweek Ball Movement (52m)');
  const [eventSavedNotice, setEventSavedNotice] = useState<boolean>(false);

  // Interactive Laptop Mockup States
  const [laptopTab, setLaptopTab] = useState<'studio' | 'analytics'>('studio');
  const [selectedLibraryCat, setSelectedLibraryCat] = useState<'All' | MockDrill['category']>('All');
  const [laptopSelectedDrillId, setLaptopSelectedDrillId] = useState<string>('d2');
  const [sessionBlocks, setSessionBlocks] = useState<MockDrill[]>(MOCK_DRILLS);
  const [athleteSearch, setAthleteSearch] = useState<string>('');

  // Live tick for the phone timer mockup when running
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerSeconds((prev) => (prev > 0 ? prev - 1 : 600));
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const currentPhoneDrill = MOCK_DRILLS[activeDrillIdx] || MOCK_DRILLS[0];
  const currentLaptopDrill =
    MOCK_DRILLS.find((d) => d.id === laptopSelectedDrillId) || MOCK_DRILLS[0];

  const filteredLibraryDrills = MOCK_DRILLS.filter(
    (d) => selectedLibraryCat === 'All' || d.category === selectedLibraryCat
  );

  const filteredAthletes = athleteScores.filter((a) =>
    a.name.toLowerCase().includes(athleteSearch.trim().toLowerCase())
  );

  const adjustAthleteMetric = (id: string, delta: number) => {
    setAthleteScores((prev) =>
      prev.map((a) => {
        if (a.id !== id) return a;
        if (selectedTestMetric === 'sprint') {
          const next = Math.max(2.6, Math.min(5.0, Number((a.sprint20 + delta).toFixed(2))));
          return { ...a, sprint20: next };
        }
        const nextLeap = Math.max(25, Math.min(85, a.leapCm + delta));
        return { ...a, leapCm: nextLeap };
      })
    );
  };

  const adjustBlockMins = (id: string, delta: number) => {
    setSessionBlocks((prev) =>
      prev.map((b) => (b.id === id ? { ...b, mins: Math.max(5, Math.min(45, b.mins + delta)) } : b))
    );
  };

  const totalLaptopSessionMins = sessionBlocks.reduce((acc, b) => acc + b.mins, 0);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        <div className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          InterchangeIQ Training UX
        </div>

        {/* Segmented View Switcher */}
        <div className="hidden md:flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/80">
          <button
            type="button"
            onClick={() => setViewFilter('both')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
              viewFilter === 'both'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span>Compare Both</span>
          </button>
          <button
            type="button"
            onClick={() => setViewFilter('mobile')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
              viewFilter === 'mobile'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Phone · Simple</span>
          </button>
          <button
            type="button"
            onClick={() => setViewFilter('laptop')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
              viewFilter === 'laptop'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Laptop className="w-3.5 h-3.5" />
            <span>Laptop · Detailed</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold transition whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{closeLabel}</span>
        </button>
      </header>

      <main className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-10 flex-1">
        {/* Intro Context Bar + Mobile View Filter */}
        <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-6">
          <div className="space-y-1.5 max-w-3xl">
            <p className="text-xs font-bold text-emerald-700">
              Interactive UX Concept · Click buttons inside any screen to test the flow
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              Simple on the Oval, Detailed on the Laptop
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              On iPhone, coaches only see today&apos;s session, one big lock-screen-synced drill timer, and 1-tap athlete checks. On laptop, the same data opens into the full tactical studio, session timeline builder, and squad workload analytics.
            </p>
          </div>

          <div className="flex md:hidden items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 self-start">
            {([
              { id: 'both', label: 'Both' },
              { id: 'mobile', label: 'Phone' },
              { id: 'laptop', label: 'Laptop' },
            ] as const).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setViewFilter(item.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 cursor-pointer ${
                  viewFilter === item.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </section>

        {/* PART 1: SIMPLE MOBILE SCREENS */}
        {(viewFilter === 'both' || viewFilter === 'mobile') && (
          <section className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
                  <Smartphone className="w-4 h-4" />
                  <span>Part 1 · iPhone Field Mode</span>
                </div>
                <h2 className="text-xl font-extrabold text-slate-900 mt-0.5">
                  Four Ultra-Simple Screens for Training Night
                </h2>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 self-start">
                <button
                  type="button"
                  onClick={() => setMobileScreenTab('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                    mobileScreenTab === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  All 4 Screens
                </button>
                <button
                  type="button"
                  onClick={() => setMobileScreenTab('flow')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                    mobileScreenTab === 'flow' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Focused 2-Up View
                </button>
              </div>
            </div>

            <div
              className={`grid gap-6 items-start ${
                mobileScreenTab === 'flow'
                  ? 'grid-cols-1 md:grid-cols-2 max-w-4xl'
                  : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4'
              }`}
            >
              {/* PHONE SCREEN 1: SIMPLE HOME / TODAY'S SESSION */}
              <div className="space-y-2.5">
                <div className="px-1">
                  <div className="text-xs font-bold text-slate-500">01 · Launch & Pick</div>
                  <h3 className="text-sm font-extrabold text-slate-900">Today&apos;s Session First</h3>
                </div>

                <div className="mx-auto w-full max-w-[340px] rounded-[2rem] border-4 border-slate-900 bg-white shadow-sm overflow-hidden flex flex-col min-h-[580px]">
                  {/* Minimal Phone Header */}
                  <div className="px-5 pt-5 pb-3 flex items-center justify-between border-b border-slate-100">
                    <div>
                      <div className="text-[11px] font-bold text-emerald-700">InterchangeIQ Training</div>
                      <div className="text-lg font-extrabold text-slate-900 leading-tight">
                        Afternoon, Andrew
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTimerRunning(true)}
                      title="Watch & Lock Screen Ready"
                      className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-700 cursor-pointer"
                    >
                      <Watch className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Single Dominant Anchor: Today's Session */}
                  <div className="p-5 space-y-5 flex-1 flex flex-col justify-between">
                    <div className="space-y-5">
                      <div className="rounded-2xl bg-slate-900 text-white p-5 space-y-4">
                        <div className="space-y-1">
                          <div className="text-xs font-bold text-emerald-400">
                            {draftEventDay} · {draftEventTime} · Main Oval
                          </div>
                          <div className="text-xl font-extrabold leading-snug text-white">
                            {draftEventTitle}
                          </div>
                          <div className="text-xs text-slate-300">
                            {draftPlanName} · 4 drills
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setActiveDrillIdx(0);
                            setTimerSeconds(MOCK_DRILLS[0].mins * 60);
                            setTimerRunning(true);
                          }}
                          className="w-full min-h-[48px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
                        >
                          <Play className="w-4 h-4 fill-current" />
                          <span>Start Session</span>
                        </button>
                      </div>

                      {/* Clean Unboxed List of Simple Choices (No Card Clones) */}
                      <div className="divide-y divide-slate-100 border-t border-b border-slate-100">
                        <button
                          type="button"
                          onClick={() => {
                            setDraftPlanName('Skills & Stoppages (45m)');
                            setDraftEventTitle('Skills & Stoppages');
                          }}
                          className="w-full py-3.5 flex items-center justify-between text-left hover:bg-slate-50 transition cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center text-slate-700 shrink-0">
                              <Layers className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-slate-900 truncate">
                                Pick a Different Plan
                              </div>
                              <div className="text-xs text-slate-500 truncate">
                                3 saved squad plans
                              </div>
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setTimerSeconds(600);
                            setTimerRunning(true);
                          }}
                          className="w-full py-3.5 flex items-center justify-between text-left hover:bg-slate-50 transition cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-full bg-amber-50 flex items-center justify-center text-amber-700 shrink-0">
                              <Clock className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-slate-900 truncate">
                                Quick 10m Drill Timer
                              </div>
                              <div className="text-xs text-slate-500 truncate">
                                Shows on Lock Screen & Watch
                              </div>
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setEventSavedNotice(false)}
                          className="w-full py-3.5 flex items-center justify-between text-left hover:bg-slate-50 transition cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-full bg-emerald-50 flex items-center justify-center text-emerald-700 shrink-0">
                              <CalendarPlus className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-slate-900 truncate">
                                Coach: Set Up Session
                              </div>
                              <div className="text-xs text-slate-500 truncate">
                                Add date & plan in 3 taps
                              </div>
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        </button>
                      </div>
                    </div>

                    {/* 3-Tab Simple Mobile Bottom Nav */}
                    <div className="pt-2 border-t border-slate-100 grid grid-cols-3 text-center text-[11px] font-bold">
                      <span className="py-1.5 text-emerald-700">Today</span>
                      <span className="py-1.5 text-slate-500">Timer</span>
                      <span className="py-1.5 text-slate-500">Log</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* PHONE SCREEN 2: ACTIVE DRILL + BIG LOCK-SCREEN TIMER */}
              <div className="space-y-2.5">
                <div className="px-1">
                  <div className="text-xs font-bold text-slate-500">02 · On the Grass</div>
                  <h3 className="text-sm font-extrabold text-slate-900">One Drill + Giant Timer</h3>
                </div>

                <div className="mx-auto w-full max-w-[340px] rounded-[2rem] border-4 border-slate-900 bg-slate-950 text-white shadow-sm overflow-hidden flex flex-col min-h-[580px]">
                  {/* Top Progress Context */}
                  <div className="px-5 pt-5 pb-3 flex items-center justify-between border-b border-slate-800">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-emerald-400">
                        Drill {activeDrillIdx + 1} of {MOCK_DRILLS.length} · {currentPhoneDrill.category}
                      </div>
                      <div className="text-base font-extrabold text-white truncate">
                        {currentPhoneDrill.title}
                      </div>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-300 shrink-0">
                      {currentPhoneDrill.mins}m block
                    </span>
                  </div>

                  {/* Body: Simple Oval Preview + Coaching Cue + Giant Countdown */}
                  <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                    {/* Lightweight Visual Setup Card (No Studio Buttons) */}
                    <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-2.5">
                      <svg viewBox="0 0 260 110" className="w-full h-24 rounded-xl bg-emerald-950/90 border border-emerald-800/60">
                        <ellipse cx="130" cy="55" rx="116" ry="46" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1.5" />
                        <line x1="130" y1="9" x2="130" y2="101" stroke="rgba(255,255,255,0.16)" strokeWidth="1" strokeDasharray="3 3" />
                        <circle cx="130" cy="55" r="14" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1.5" />
                        <path d="M 55 55 Q 100 24 148 36" fill="none" stroke="#34d399" strokeWidth="2.5" strokeDasharray="5 4" />
                        <path d="M 148 36 L 205 55 L 148 76" fill="none" stroke="#fbbf24" strokeWidth="2.5" />
                        <circle cx="55" cy="55" r="5" fill="#34d399" />
                        <circle cx="148" cy="36" r="5" fill="#fbbf24" />
                        <circle cx="205" cy="55" r="5" fill="#f87171" />
                        <circle cx="148" cy="76" r="5" fill="#38bdf8" />
                      </svg>
                      <p className="text-xs text-slate-200 leading-relaxed font-medium">
                        {currentPhoneDrill.cue}
                      </p>
                      <div className="text-[11px] text-slate-400">
                        {currentPhoneDrill.players} · {currentPhoneDrill.equipment}
                      </div>
                    </div>

                    {/* Giant Countdown Display */}
                    <div className="text-center py-2 space-y-1">
                      <div className="text-5xl font-mono tabular-nums font-black tracking-tight text-amber-400">
                        {formatClock(timerSeconds)}
                      </div>
                      <div className="text-xs text-slate-300 font-medium">
                        {timerRunning ? 'Synced to Lock Screen & Apple Watch' : 'Paused on Phone, Lock Screen & Watch'}
                      </div>
                    </div>

                    {/* Bottom Thumb Zone: Big Simple Controls */}
                    <div className="space-y-2.5">
                      <button
                        type="button"
                        onClick={() => setTimerRunning((r) => !r)}
                        className={`w-full min-h-[48px] rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition cursor-pointer ${
                          timerRunning
                            ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                            : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                        }`}
                      >
                        {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                        <span>{timerRunning ? 'Pause Timer' : 'Resume Timer'}</span>
                      </button>

                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            const next = (activeDrillIdx + 1) % MOCK_DRILLS.length;
                            setActiveDrillIdx(next);
                            setTimerSeconds(MOCK_DRILLS[next].mins * 60);
                            setTimerRunning(true);
                          }}
                          className="min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <span>Next Drill</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTimerRunning(false);
                            setTimerSeconds(currentPhoneDrill.mins * 60);
                          }}
                          className="min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Square className="w-3 h-3 fill-current" />
                          <span>End Drill</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* PHONE SCREEN 3: 1-TAP ATHLETE FIELD LOG */}
              <div className="space-y-2.5">
                <div className="px-1">
                  <div className="text-xs font-bold text-slate-500">03 · Quick Tap Log</div>
                  <h3 className="text-sm font-extrabold text-slate-900">No Spreadsheet Tables</h3>
                </div>

                <div className="mx-auto w-full max-w-[340px] rounded-[2rem] border-4 border-slate-900 bg-white shadow-sm overflow-hidden flex flex-col min-h-[580px]">
                  <div className="px-5 pt-5 pb-3 border-b border-slate-100 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold text-slate-500">Field Check</div>
                        <div className="text-lg font-extrabold text-slate-900">Tap Player Score</div>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-slate-500">4 players</span>
                    </div>

                    <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
                      <button
                        type="button"
                        onClick={() => setSelectedTestMetric('sprint')}
                        className={`min-h-[36px] rounded-lg text-xs font-bold transition cursor-pointer ${
                          selectedTestMetric === 'sprint' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        20m Sprint (s)
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedTestMetric('leap')}
                        className={`min-h-[36px] rounded-lg text-xs font-bold transition cursor-pointer ${
                          selectedTestMetric === 'leap' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        Vertical Leap (cm)
                      </button>
                    </div>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between space-y-4">
                    <div className="divide-y divide-slate-100">
                      {athleteScores.map((athlete) => (
                        <div key={athlete.id} className="py-3 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900 truncate">
                              #{athlete.jumper} {athlete.name}
                            </div>
                            <div className="text-xs text-slate-500">
                              {selectedTestMetric === 'sprint' ? 'Best: 3.12s' : 'Target: 55 cm'}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                adjustAthleteMetric(
                                  athlete.id,
                                  selectedTestMetric === 'sprint' ? -0.02 : -1
                                )
                              }
                              className="w-11 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center cursor-pointer"
                              aria-label="Decrease"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <span className="w-16 text-center font-mono tabular-nums text-sm font-extrabold text-slate-900">
                              {selectedTestMetric === 'sprint'
                                ? `${athlete.sprint20.toFixed(2)}s`
                                : `${athlete.leapCm}cm`}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                adjustAthleteMetric(
                                  athlete.id,
                                  selectedTestMetric === 'sprint' ? 0.02 : 1
                                )
                              }
                              className="w-11 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center cursor-pointer"
                              aria-label="Increase"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setSavedCheckBanner(true)}
                      className="w-full min-h-[48px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-extrabold flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      <Check className="w-4 h-4 text-emerald-400" />
                      <span>{savedCheckBanner ? 'Saved to Squad Log' : 'Save Field Check'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* PHONE SCREEN 4: COACH 3-TAP EVENT SETUP */}
              <div className="space-y-2.5">
                <div className="px-1">
                  <div className="text-xs font-bold text-slate-500">04 · Coach Quick Setup</div>
                  <h3 className="text-sm font-extrabold text-slate-900">3-Step Event Creator</h3>
                </div>

                <div className="mx-auto w-full max-w-[340px] rounded-[2rem] border-4 border-slate-900 bg-white shadow-sm overflow-hidden flex flex-col min-h-[580px]">
                  <div className="px-5 pt-5 pb-3 border-b border-slate-100">
                    <div className="text-xs font-bold text-emerald-700">Coach Setup</div>
                    <div className="text-lg font-extrabold text-slate-900">Set Up Training</div>
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                    <div className="space-y-4">
                      {/* Step 1: Pick Preset */}
                      <div className="space-y-1.5">
                        <div className="text-xs font-bold text-slate-700">1. Session Focus</div>
                        <div className="grid grid-cols-1 gap-1.5">
                          {[
                            { title: 'Thursday Craft & Conditioning', plan: 'Midweek Ball Movement (52m)' },
                            { title: 'Speed & Agility Night', plan: 'Acceleration & Leap (45m)' },
                            { title: 'Pre-Match Taper', plan: 'Sharp Touches (35m)' },
                          ].map((preset) => (
                            <button
                              key={preset.title}
                              type="button"
                              onClick={() => {
                                setDraftEventTitle(preset.title);
                                setDraftPlanName(preset.plan);
                                setEventSavedNotice(false);
                              }}
                              className={`w-full min-h-[44px] px-3.5 rounded-xl border text-left transition cursor-pointer flex items-center justify-between ${
                                draftEventTitle === preset.title
                                  ? 'bg-emerald-50 border-emerald-500 text-slate-900'
                                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <span className="text-xs font-extrabold truncate">{preset.title}</span>
                              {draftEventTitle === preset.title && (
                                <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                              )}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Step 2: Day */}
                      <div className="space-y-1.5">
                        <div className="text-xs font-bold text-slate-700">2. Day & Start Time</div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(['Today', 'Thu', 'Sat'] as const).map((day) => (
                            <button
                              key={day}
                              type="button"
                              onClick={() => {
                                setDraftEventDay(day);
                                setEventSavedNotice(false);
                              }}
                              className={`min-h-[44px] rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                                draftEventDay === day
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              {day}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-3 gap-1.5 pt-1">
                          {(['4:30 PM', '5:30 PM', '6:00 PM'] as const).map((time) => (
                            <button
                              key={time}
                              type="button"
                              onClick={() => {
                                setDraftEventTime(time);
                                setEventSavedNotice(false);
                              }}
                              className={`min-h-[40px] rounded-xl text-xs font-mono font-bold border transition cursor-pointer ${
                                draftEventTime === time
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              {time}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {eventSavedNotice && (
                        <div className="text-xs font-bold text-emerald-700 text-center">
                          Added to Calendar · Screen 01 updated live
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => setEventSavedNotice(true)}
                        className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-extrabold flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        <CalendarPlus className="w-4 h-4" />
                        <span>Add to Team Calendar</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* PART 2: DETAILED LAPTOP WORKSPACE */}
        {(viewFilter === 'both' || viewFilter === 'laptop') && (
          <section className="space-y-5 pt-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                  <Laptop className="w-4 h-4" />
                  <span>Part 2 · Laptop Coach Workspace</span>
                </div>
                <h2 className="text-xl font-extrabold text-slate-900 mt-0.5">
                  Full Planning Studio, Tactical Diagrams & Squad Analytics on Desktop
                </h2>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 self-start">
                <button
                  type="button"
                  onClick={() => setLaptopTab('studio')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                    laptopTab === 'studio' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  A · Drill Studio & Session Builder
                </button>
                <button
                  type="button"
                  onClick={() => setLaptopTab('analytics')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                    laptopTab === 'analytics' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  B · Squad Load & Testing Matrix
                </button>
              </div>
            </div>

            {/* Laptop Browser Frame */}
            <div className="rounded-2xl border border-slate-300 bg-white shadow-sm overflow-hidden">
              {/* Mock Laptop App Header */}
              <div className="px-5 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <span className="text-sm font-extrabold whitespace-nowrap">
                    InterchangeIQ Training · Coach Planner
                  </span>
                  <span className="text-xs text-slate-400 hidden sm:inline">
                    U/16 Girls Squad · Season Week 6
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setLaptopTab('studio')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      laptopTab === 'studio' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Studio & Plans
                  </button>
                  <button
                    type="button"
                    onClick={() => setLaptopTab('analytics')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      laptopTab === 'analytics' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Load & Testing
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Cards</span>
                  </button>
                </div>
              </div>

              {laptopTab === 'studio' ? (
                /* LAPTOP VIEW A: 3-PANE STUDIO + TIMELINE BUILDER */
                <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
                  {/* Left Column (3 cols): Drill Library */}
                  <div className="lg:col-span-3 p-4 space-y-3 bg-slate-50/70">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                        Drill Library
                      </h3>
                      <span className="text-xs font-mono tabular-nums text-slate-500">
                        {filteredLibraryDrills.length} drills
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {(['All', 'Warm-Up', 'Skills', 'Tactics', 'Conditioning'] as const).map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setSelectedLibraryCat(cat)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                            selectedLibraryCat === cat
                              ? 'bg-slate-900 text-white'
                              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>

                    <div className="divide-y divide-slate-200/80 border-t border-slate-200">
                      {filteredLibraryDrills.map((d) => {
                        const selected = d.id === currentLaptopDrill.id;
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => setLaptopSelectedDrillId(d.id)}
                            className={`w-full py-3 px-2.5 text-left transition cursor-pointer ${
                              selected ? 'bg-emerald-50' : 'hover:bg-white'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-slate-900 truncate">
                                {d.title}
                              </span>
                              <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                                {d.mins}m
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {d.category} · {d.players}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Center Column (5 cols): Full Tactical Whiteboard & Coaching Cues */}
                  <div className="lg:col-span-5 p-5 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-xs font-bold text-emerald-700">
                          {currentLaptopDrill.category} · {currentLaptopDrill.players}
                        </div>
                        <h3 className="text-lg font-extrabold text-slate-900">
                          {currentLaptopDrill.title}
                        </h3>
                      </div>
                      <span className="text-xs font-mono tabular-nums font-bold text-slate-700">
                        {currentLaptopDrill.mins} min target
                      </span>
                    </div>

                    {/* Interactive Full Oval Tactical View */}
                    <div className="rounded-2xl bg-slate-950 p-4 border border-slate-800 space-y-3">
                      <svg viewBox="0 0 420 200" className="w-full h-48 rounded-xl bg-emerald-950 border border-emerald-800/70">
                        <ellipse cx="210" cy="100" rx="188" ry="82" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="2" />
                        <line x1="210" y1="18" x2="210" y2="182" stroke="rgba(255,255,255,0.18)" strokeWidth="1.5" strokeDasharray="4 4" />
                        <rect x="165" y="55" width="90" height="90" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.5" />
                        <circle cx="210" cy="100" r="24" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="1.5" />
                        <path d="M 88 100 Q 150 40 228 60" fill="none" stroke="#34d399" strokeWidth="3" strokeDasharray="6 4" />
                        <path d="M 228 60 L 325 100 L 228 142" fill="none" stroke="#fbbf24" strokeWidth="3" />
                        <circle cx="88" cy="100" r="8" fill="#34d399" />
                        <circle cx="228" cy="60" r="8" fill="#fbbf24" />
                        <circle cx="325" cy="100" r="8" fill="#f87171" />
                        <circle cx="228" cy="142" r="8" fill="#38bdf8" />
                        <text x="88" y="103" textAnchor="middle" fill="#0f172a" fontSize="9" fontWeight="bold">A</text>
                        <text x="228" y="63" textAnchor="middle" fill="#0f172a" fontSize="9" fontWeight="bold">B</text>
                        <text x="325" y="103" textAnchor="middle" fill="#0f172a" fontSize="9" fontWeight="bold">C</text>
                        <text x="228" y="145" textAnchor="middle" fill="#0f172a" fontSize="9" fontWeight="bold">D</text>
                      </svg>
                      <div className="flex items-center justify-between text-xs text-slate-300">
                        <span>Equipment: {currentLaptopDrill.equipment}</span>
                        <span className="text-emerald-400 font-bold">Ready for mobile sync</span>
                      </div>
                    </div>

                    <div className="space-y-2 border-t border-slate-100 pt-3">
                      <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                        Detailed Coaching Points & Progressions
                      </div>
                      <p className="text-sm text-slate-700 leading-relaxed">
                        {currentLaptopDrill.cue} Add a passive defender on phase two after 5 clean exits in a row.
                      </p>
                    </div>
                  </div>

                  {/* Right Column (4 cols): Detailed Session Timeline & Scheduling */}
                  <div className="lg:col-span-4 p-4 space-y-4 bg-slate-50/40">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold text-slate-500">Thursday Plan Builder</div>
                        <h3 className="text-sm font-extrabold text-slate-900">
                          {draftPlanName}
                        </h3>
                      </div>
                      <span className="font-mono tabular-nums text-sm font-extrabold text-emerald-700">
                        {totalLaptopSessionMins}m total
                      </span>
                    </div>

                    <div className="divide-y divide-slate-200 border-t border-b border-slate-200 bg-white rounded-xl px-3">
                      {sessionBlocks.map((block, index) => (
                        <div key={block.id} className="py-2.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 truncate">
                              {index + 1}. {block.title}
                            </div>
                            <div className="text-[11px] text-slate-500">{block.category}</div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => adjustBlockMins(block.id, -5)}
                              className="w-7 h-7 rounded-lg border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-10 text-center font-mono tabular-nums text-xs font-bold text-slate-900">
                              {block.mins}m
                            </span>
                            <button
                              type="button"
                              onClick={() => adjustBlockMins(block.id, 5)}
                              className="w-7 h-7 rounded-lg border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-2 text-xs text-slate-600">
                      <div className="flex items-center justify-between font-bold text-slate-800">
                        <span>Calendar Sync</span>
                        <span>{draftEventDay} · {draftEventTime}</span>
                      </div>
                      <p className="leading-relaxed">
                        Changes made here sync straight to the simple iPhone view so you run the oval without laptop complexity.
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                /* LAPTOP VIEW B: SQUAD WORKLOAD & TESTING MATRIX */
                <div className="p-5 sm:p-6 space-y-6">
                  {/* Weekly Load Distribution Row */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    <div className="lg:col-span-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-extrabold text-slate-900">
                          7-Day Squad Load Balance
                        </h3>
                        <span className="text-xs font-mono tabular-nums text-slate-500">
                          235m planned
                        </span>
                      </div>
                      <div className="space-y-2.5 border border-slate-200 rounded-xl p-4">
                        {[
                          { day: 'Mon · Recovery & Plyo', mins: 35, pct: 35 },
                          { day: 'Tue · Speed & Craft', mins: 65, pct: 70 },
                          { day: 'Thu · Main Match Sim', mins: 85, pct: 95 },
                          { day: 'Sat · Match Day Target', mins: 50, pct: 58 },
                        ].map((row) => (
                          <div key={row.day} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-bold text-slate-800">{row.day}</span>
                              <span className="font-mono tabular-nums text-slate-600">{row.mins}m</span>
                            </div>
                            <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-emerald-600"
                                style={{ width: `${row.pct}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Dense Desktop Testing Matrix */}
                    <div className="lg:col-span-7 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-extrabold text-slate-900">
                          Athlete Speed, Leap & Load Matrix
                        </h3>
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={athleteSearch}
                            onChange={(e) => setAthleteSearch(e.target.value)}
                            placeholder="Filter athlete..."
                            className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                      </div>

                      <div className="border border-slate-200 rounded-xl overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-600 uppercase tracking-wider">
                              <th className="py-2.5 px-3">Player</th>
                              <th className="py-2.5 px-3 text-right">20m Sprint</th>
                              <th className="py-2.5 px-3 text-right">Vert Leap</th>
                              <th className="py-2.5 px-3 text-right">Yo-Yo IR1</th>
                              <th className="py-2.5 px-3 text-right">Weekly Load</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-xs">
                            {filteredAthletes.map((a) => (
                              <tr key={a.id} className="hover:bg-slate-50/80">
                                <td className="py-2.5 px-3 font-bold text-slate-900">
                                  #{a.jumper} {a.name}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                                  {a.sprint20.toFixed(2)}s
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                                  {a.leapCm} cm
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                                  {a.yoyo}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-emerald-700">
                                  {a.loadMins}m
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
