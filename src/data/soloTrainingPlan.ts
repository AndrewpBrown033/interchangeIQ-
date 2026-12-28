import type { Drill, TrainingCalendarEvent } from '../types';

export const SOLO_8WK_PLAN_ID = 'tp_solo_8wk_running_kicking';
export const SOLO_RUNNING_30M_DRILL_ID = 'solo-30min-running-block';
export const SOLO_KICKING_DRILL_IDS = [
  'solo-kick-target-bins',
  'solo-kick-checkside-arc',
  'solo-kick-groundball-release',
  'solo-kick-fatigued-setshot',
] as const;

export const SOLO_ALL_DRILL_IDS = [
  SOLO_RUNNING_30M_DRILL_ID,
  ...SOLO_KICKING_DRILL_IDS,
] as const;

export const SOLO_8WK_PLAN = {
  id: SOLO_8WK_PLAN_ID,
  name: '8-Week Solo Plan · 2x/Wk (30m Run + 4 Kicking)',
  drills: [...SOLO_ALL_DRILL_IDS],
};

export interface SoloWeekSessionSpec {
  sessionCode: 'A' | 'B';
  title: string;
  runningTarget: string;
  kickingFocus: string;
}

export interface SoloWeekPlanSpec {
  week: number;
  phaseTitle: string;
  focusSummary: string;
  runningVolumeNote: string;
  sessionA: SoloWeekSessionSpec;
  sessionB: SoloWeekSessionSpec;
}

export const SOLO_8WK_SCHEDULE: SoloWeekPlanSpec[] = [
  {
    week: 1,
    phaseTitle: 'Week 1 · Base Mechanics & Rhythm',
    focusSummary: 'Set steady aerobic running rhythm and clean ball drop mechanics.',
    runningVolumeNote: '30m continuous tempo/jog (RPE 6–7)',
    sessionA: {
      sessionCode: 'A',
      title: 'Session 1 · Foundation Run + Precision Setup',
      runningTarget: '5m stride warmup · 20m comfortable oval/road cruise · 5m cooldown',
      kickingFocus: 'Balanced ball drop & straight guide line across all 4 solo kicking stations',
    },
    sessionB: {
      sessionCode: 'B',
      title: 'Session 2 · Tempo Intervals + Arc Balance',
      runningTarget: '5m warmup · 10x (60s stride / 60s float jog) · 5m cooldown',
      kickingFocus: 'Dual-foot control hitting 20m & 30m cone gates cleanly',
    },
  },
  {
    week: 2,
    phaseTitle: 'Week 2 · Stride Control & Weak-Foot Reps',
    focusSummary: 'Build 30-min repeat pace and sharpen non-preferred foot accuracy.',
    runningVolumeNote: '30m (60s work / 45s recovery intervals)',
    sessionA: {
      sessionCode: 'A',
      title: 'Session 3 · Progressive Tempo + Weak-Foot Targets',
      runningTarget: '5m warmup · 2x 10m steady build runs (2m walk between) · 3m cooldown',
      kickingFocus: '60% dominant / 40% opposite-foot drop punts in Target Bins',
    },
    sessionB: {
      sessionCode: 'B',
      title: 'Session 4 · Shuttle Strides + Clean Pick-Up Timing',
      runningTarget: '5m warmup · 12x (60s stride / 45s jog) · 4m cooldown',
      kickingFocus: 'Soft hands one-touch ground ball into 2-step balanced release',
    },
  },
  {
    week: 3,
    phaseTitle: 'Week 3 · Boundary Arc Endurance & Penetration',
    focusSummary: 'Raise shuttle pace and drive lower, flatter pass trajectory.',
    runningVolumeNote: '30m (14x 60s work / 30s jog + warmup/cooldown)',
    sessionA: {
      sessionCode: 'A',
      title: 'Session 5 · 60/30 Shuttle Block + Low-Dart Kicking',
      runningTarget: '5m warmup · 14x (60s shuttle cap / 30s rest) · 4m cooldown',
      kickingFocus: 'Firm ankle lock & punch through ball for flat 35m corridor hits',
    },
    sessionB: {
      sessionCode: 'B',
      title: 'Session 6 · Fartlek Surges + Checkside Pocket Angles',
      runningTarget: '5m warmup · 20m fartlek (30s surge / 90s cruise) · 5m cooldown',
      kickingFocus: 'Tight boundary arc footwork into checkside & snap finishes',
    },
  },
  {
    week: 4,
    phaseTitle: 'Week 4 · Mid-Block Consolidation & Fatigue Shots',
    focusSummary: 'Pair mid-block heart rate work with calm set-shot execution.',
    runningVolumeNote: '30m (mixed tempo + 20m threshold cruise)',
    sessionA: {
      sessionCode: 'A',
      title: 'Session 7 · Threshold Cruise + Routine Under Pulse',
      runningTarget: '5m warmup · 20m steady threshold run · 5m recovery walk/jog',
      kickingFocus: 'Strict 3-breath reset routine before every set shot at 35m–40m',
    },
    sessionB: {
      sessionCode: 'B',
      title: 'Session 8 · 45/30 Oval Repeats + Running Targets',
      runningTarget: '5m warmup · 16x (45s hard / 30s jog) · 5m cooldown',
      kickingFocus: 'Hit moving lead-lane cones at full running stride',
    },
  },
  {
    week: 5,
    phaseTitle: 'Week 5 · Match-Speed Repeat Sprints',
    focusSummary: 'Increase anaerobic burst intensity inside the 30-min running block.',
    runningVolumeNote: '30m (repeat 30s/30s & 60s/30s high-output efforts)',
    sessionA: {
      sessionCode: 'A',
      title: 'Session 9 · 30s Repeat Bursts + Rapid Release',
      runningTarget: '5m warmup · 20x (30s fast burst / 30s jog) · 5m cooldown',
      kickingFocus: 'Quick 1.5s ground-ball gather-to-kick timing under speed',
    },
    sessionB: {
      sessionCode: 'B',
      title: 'Session 10 · 60/30 Beat-the-Clock + Pocket Craft',
      runningTarget: '5m warmup · 14x (60s cap / 30s rest) beating Zone 4–5 pace · 4m cooldown',
      kickingFocus: 'Both pockets checkside / banana accuracy (10 hits minimum)',
    },
  },
  {
    week: 6,
    phaseTitle: 'Week 6 · High-Speed Kick Execution',
    focusSummary: 'Lower kicking errors immediately following high heart-rate intervals.',
    runningVolumeNote: '30m (progressive split speed + repeat recovery)',
    sessionA: {
      sessionCode: 'A',
      title: 'Session 11 · Negative-Split 30m + Long Targets',
      runningTarget: '5m warmup · 20m negative split (faster second 10m) · 5m cooldown',
      kickingFocus: 'Step up distance to 40m–45m cone gates with tight spiral',
    },
    sessionB: {
      sessionCode: 'B',
      title: 'Session 12 · 150m/50m Grid Shuttles + Scramble Shots',
      runningTarget: '5m warmup · 15x (50s work / 30s rest) · 5m cooldown',
      kickingFocus: 'Crumbing bounce gather + snap goal inside 20m pocket',
    },
  },
  {
    week: 7,
    phaseTitle: 'Week 7 · Peak Match Simulation Load',
    focusSummary: 'Peak conditioning block transferring directly into tired-leg skills.',
    runningVolumeNote: '30m (4th-quarter surge intervals)',
    sessionA: {
      sessionCode: 'A',
      title: 'Session 13 · 4th-Quarter Surges + Clutch Routine',
      runningTarget: '5m warmup · 3x (5m fast + 1:40 float) · 5m cooldown',
      kickingFocus: 'Beat your Week 1–4 set-shot conversion score while legs are heavy',
    },
    sessionB: {
      sessionCode: 'B',
      title: 'Session 14 · Max-Effort Shuttles + Dual-Foot Gates',
      runningTarget: '5m warmup · 14x (60s max cap / 30s rest) · 4m cooldown',
      kickingFocus: 'No consecutive misses on alternating left/right corridor kicks',
    },
  },
  {
    week: 8,
    phaseTitle: 'Week 8 · Taper Speed & Benchmark Test',
    focusSummary: 'Sharpen freshness, test heart-rate recovery, and lock in confidence.',
    runningVolumeNote: '30m (sharp crisp efforts + benchmark compare)',
    sessionA: {
      sessionCode: 'A',
      title: 'Session 15 · Crisp Speed Intervals + Sharp Touch',
      runningTarget: '6m warmup · 10x (30s fast / 90s easy recovery) · 4m cooldown',
      kickingFocus: 'High-confidence rhythm kicking; finish each station on 3 clean hits in a row',
    },
    sessionB: {
      sessionCode: 'B',
      title: 'Session 16 · Week 8 Final Re-Test & Goals Check',
      runningTarget: '5m warmup · 20m best-effort test run (compare Week 1 HR/pace) · 5m cooldown',
      kickingFocus: 'Scored 4-station solo challenge across all kicking drills',
    },
  },
];

export const SOLO_DEFAULT_DRILLS: Drill[] = [
  {
    id: SOLO_RUNNING_30M_DRILL_ID,
    title: 'Solo 30-Min Running & Repeat Tempo',
    cat: 'Fitness',
    mins: 30,
    players: '1 player (Solo)',
    overview:
      'Solo 30-minute conditioning block built for one player using iPhone or standalone Apple Watch timers before moving into your 4 kicking drills.',
    coachingNote:
      'Run the first 5 minutes as a gradual build warmup, lock into 20 minutes of controlled tempo or 60s/30s shuttle intervals, and finish with a 5-minute nasal-breathing cooldown before picking up the footy.',
    drillType: 'standard',
    focusPoints: [
      '5:00 gradual stride warmup before high-output efforts',
      '20:00 main block (tempo cruise or 60s work / 30s float intervals)',
      '5:00 slow jog recovery so legs feel springy for kicking',
      'Sync Apple Watch heart rate zones to track week-on-week fitness',
    ],
    equipment: ['4 Marker Cones (Optional 50m–100m loop)', 'Apple Watch / Running Timer', 'Water Bottle'],
    steps: [
      ['0–5m · Progressive Stride Warmup', 'Easy jog building into 3x 40m smooth build-up strides along the boundary line.'],
      ['5–25m · Main 20-Min Running Block', 'Alternate between Session A steady tempo cruise and Session B 60s work / 30s active jog intervals.'],
      ['25–30m · Cooldown & Reset', 'Drop pace to a relaxed 3-min jog + 2-min walk, grab two footballs, and transition straight to Kicking Drill 1.'],
    ],
    diagram: {
      surface: 'aussie',
      fieldView: 'full',
      dimensions: { lengthM: 120, widthM: 80, fieldView: 'full', showDimensionLines: true },
      zones: [{ x: 140, y: 100, width: 620, height: 320, label: '30-MIN SOLO RUNNING LOOP' }],
      cones: [
        { x: 190, y: 150 },
        { x: 710, y: 150 },
        { x: 710, y: 370 },
        { x: 190, y: 370 },
      ],
      players: [{ label: 'P1', x: 190, y: 150 }],
      arrows: [
        { path: 'M 190 150 L 710 150', color: '#34D399', dash: '' },
        { path: 'M 710 150 L 710 370', color: '#38BDF8', dash: '' },
        { path: 'M 710 370 L 190 370 L 190 150', color: '#F59E0B', dash: '' },
      ],
      ballPositions: [
        { x: 450, y: 150 },
        { x: 710, y: 260 },
        { x: 190, y: 260 },
      ],
    },
  },
  {
    id: 'solo-kick-target-bins',
    title: '1. Solo Gate & Bin Precision Kicking',
    cat: 'Kicking',
    mins: 8,
    players: '1 player (Solo)',
    overview:
      'Solo drop-punt accuracy drill: set up a 2m target cone gate (or rubbish bin / goal post) at 20m and 35m and alternate left/right foot low-trajectory passes, jogging to retrieve each ball.',
    coachingNote:
      'Hold the football vertically with thumbs slightly forward, guide it onto the hard sweet spot of the boot with the same-side hand, and punch the ball low so it clears waist height.',
    drillType: 'standard',
    focusPoints: [
      'Vertical ball drop onto sweet spot — zero wobble',
      'Square hips & follow through directly toward the cone gate',
      'Alternate 5 dominant-foot kicks then 5 opposite-foot kicks',
      'Jog briskly to retrieve to maintain light field rhythm',
    ],
    equipment: ['2 Footballs', '6 Cones (2 Start + 4 Target Gate Cones)'],
    steps: [
      ['Mark 20m & 35m Target Gates', 'Solo player P1 sets two 2m-wide cone gates down the corridor from a single launch cone.'],
      ['Low-Dart Drop Punt (20m)', 'Approach smoothly off 3 balanced steps and thread a flat drop punt cleanly through Gate A.'],
      ['Retrieve & Step Back (35m)', 'Jog out to retrieve, reset at the launch cone, and hit Gate B alternating left and right foot.'],
    ],
    diagram: {
      surface: 'aussie',
      fieldView: 'grid',
      dimensions: { lengthM: 40, widthM: 22, fieldView: 'grid', showDimensionLines: true },
      zones: [{ x: 150, y: 105, width: 600, height: 310, label: 'SOLO TARGET GATE CORRIDOR' }],
      cones: [
        { x: 200, y: 260 },
        { x: 460, y: 225 },
        { x: 460, y: 295 },
        { x: 690, y: 220 },
        { x: 690, y: 300 },
      ],
      players: [{ label: 'P1', x: 200, y: 260 }],
      arrows: [
        { path: 'M 218 260 L 458 260', color: '#F59E0B', dash: '8 5' },
        { path: 'M 472 260 L 688 260', color: '#38BDF8', dash: '8 5' },
        { path: 'M 688 290 C 520 340, 340 340, 215 282', color: '#34D399', dash: '' },
      ],
      ballPositions: [
        { x: 200, y: 260 },
        { x: 460, y: 260 },
        { x: 690, y: 260 },
      ],
    },
  },
  {
    id: 'solo-kick-checkside-arc',
    title: '2. Solo Boundary Arc & Checkside Snap',
    cat: 'Kicking',
    mins: 8,
    players: '1 player (Solo)',
    overview:
      'Single-player pocket finishing drill: arc around the forward-flank cones at 3/4 pace, straighten hips briefly, and curl checkside bananas or around-the-corner snaps from both pockets.',
    coachingNote:
      'Drop the ball angled across the outside of the boot on checkside kicks and keep your head down over the contact point before checking the flight.',
    drillType: 'standard',
    focusPoints: [
      'Round the flank cone cleanly at controlled forward speed',
      'Balance on 2 planting steps rather than rushing off-balance',
      'Practice both left-pocket checkside and right-pocket snap curls',
      'Score clean goals between the tall sticks / target cones',
    ],
    equipment: ['2 Footballs', '4 Arc Cones', 'Goal Posts or Target Pole'],
    steps: [
      ['Arc Around Flank Cones', 'P1 starts 30m out on the pocket flank and sprints smoothly around the curved 3-cone arc.'],
      ['Compose & Open Angle', 'Check stride on the 4th cone so shoulders stay steady rather than leaning backward.'],
      ['Curl Checkside / Snap & Swap Sides', 'Strike across the ball through the goal corridor, retrieve quickly, and mirror from the opposite pocket.'],
    ],
    diagram: {
      surface: 'aussie',
      fieldView: 'half',
      dimensions: { lengthM: 50, widthM: 40, fieldView: 'half', showDimensionLines: true },
      zones: [{ x: 430, y: 110, width: 360, height: 300, label: 'SOLO POCKET FINISHING ARC' }],
      cones: [
        { x: 460, y: 380 },
        { x: 540, y: 350 },
        { x: 625, y: 325 },
        { x: 685, y: 300 },
      ],
      players: [{ label: 'P1', x: 460, y: 380 }],
      arrows: [
        { path: 'M 472 374 C 540 352, 605 335, 675 304', color: '#34D399', dash: '' },
        { path: 'M 685 296 C 745 275, 765 258, 795 258', color: '#F59E0B', dash: '8 5' },
      ],
      ballPositions: [
        { x: 460, y: 380 },
        { x: 685, y: 300 },
        { x: 795, y: 258 },
      ],
    },
  },
  {
    id: 'solo-kick-groundball-release',
    title: '3. Solo Ground-Ball Pick-Up to Run-On Kick',
    cat: 'Kicking',
    mins: 7,
    players: '1 player (Solo)',
    overview:
      'Solo ground-ball craft drill: roll or bounce a football 8–10m ahead of yourself, burst onto the ball cleanly one-touch without breaking stride, take 2 composed steps, and hit a 30m cone target.',
    coachingNote:
      'Drop your hips—not just your back—so your fingers scoop underneath the front tip of the footy; lift eyes immediately on step two before executing the kick.',
    drillType: 'standard',
    focusPoints: [
      'Low hip hinge & clean one-touch scoop off wet or dry turf',
      '1–2 short gather steps to absorb speed and set ball grip',
      'Raise eyes to target cone before releasing drop punt',
      'Perform 6 reps off right roll, 6 reps off left roll',
    ],
    equipment: ['2 Footballs', '4 Cones (Start + 10m Pickup Zone + 30m Target)'],
    steps: [
      ['Roll Out & Chase', 'P1 rolls the ball 10m forward along the lane and bursts immediately after it.'],
      ['One-Touch Clean Scoop', 'Drop low through the pickup zone, gather cleanly into two hands, and accelerate 3 paces.'],
      ['Eyes Up & Hit Target', 'Set balance over the 18m cone and pierce a crisp 30m pass into the end gate before jogging back.'],
    ],
    diagram: {
      surface: 'aussie',
      fieldView: 'grid',
      dimensions: { lengthM: 45, widthM: 20, fieldView: 'grid', showDimensionLines: true },
      zones: [
        { x: 140, y: 120, width: 620, height: 280, label: 'GROUND BALL PICKUP TO KICK' },
      ],
      cones: [
        { x: 170, y: 260 },
        { x: 350, y: 260 },
        { x: 470, y: 260 },
        { x: 720, y: 225 },
        { x: 720, y: 295 },
      ],
      players: [{ label: 'P1', x: 170, y: 260 }],
      arrows: [
        { path: 'M 185 260 L 345 260', color: '#111827', dash: '2 6' },
        { path: 'M 185 268 C 260 282, 340 278, 462 262', color: '#34D399', dash: '' },
        { path: 'M 476 260 L 716 260', color: '#F59E0B', dash: '8 5' },
      ],
      ballPositions: [
        { x: 350, y: 260 },
        { x: 470, y: 260 },
        { x: 720, y: 260 },
      ],
    },
  },
  {
    id: 'solo-kick-fatigued-setshot',
    title: '4. Solo Match-Fatigue Routine Set Shot',
    cat: 'Kicking',
    mins: 7,
    players: '1 player (Solo)',
    overview:
      'Build 4th-quarter composure alone: sprint a quick 30m shuttle to the mark cone, reset heart rate with your 3-breath set-shot routine, and execute controlled set shots from 35m–45m.',
    coachingNote:
      'Never rush the kick because your heart is pounding—plant your feet behind the mark, take two slow nasal breaths, lock onto a target behind the goals, and trust a smooth walk-in approach.',
    drillType: 'standard',
    focusPoints: [
      '30m sprint into the mark cone to elevate match-like pulse',
      'Consistent 3-breath pre-shot reset routine every single rep',
      'Smooth accelerating walk-in approach aligned straight to target',
      'Track score out of 8 shots across Sessions A & B each week',
    ],
    equipment: ['2 Footballs', '3 Cones (Shuttle + Mark Line)', 'Goal Posts or Wall Target'],
    steps: [
      ['30m Shuttle Approach to Mark', 'P1 sprints from goal square / 20m cone back out to the 40m mark cone where the ball rests.'],
      ['Heart-Rate Reset Routine', 'Pick up the football, walk back 8 paces cleanly, take 3 deep breaths, and pick a post behind the goals.'],
      ['Aligned Walk-In & Follow Through', 'Accelerate smoothly toward the mark and kick straight through the target line without falling sideways.'],
    ],
    diagram: {
      surface: 'aussie',
      fieldView: 'half',
      dimensions: { lengthM: 55, widthM: 35, fieldView: 'half', showDimensionLines: true },
      zones: [{ x: 320, y: 120, width: 470, height: 280, label: '40M MATCH-FATIGUE SET SHOT' }],
      cones: [
        { x: 640, y: 260 },
        { x: 430, y: 260 },
        { x: 360, y: 260 },
      ],
      players: [{ label: 'P1', x: 640, y: 260 }],
      arrows: [
        { path: 'M 630 256 L 372 256', color: '#EF4444', dash: '' },
        { path: 'M 372 268 L 430 262', color: '#34D399', dash: '' },
        { path: 'M 438 260 L 795 260', color: '#F59E0B', dash: '8 5' },
      ],
      ballPositions: [
        { x: 430, y: 260 },
        { x: 430, y: 260 },
        { x: 795, y: 260 },
      ],
    },
  },
];

export type SoloWeekDayPair = 'tue_thu' | 'tue_fri' | 'mon_thu' | 'wed_sat';

const DAY_PAIR_OFFSETS: Record<SoloWeekDayPair, [number, number]> = {
  tue_thu: [2, 4], // Tuesday, Thursday
  tue_fri: [2, 5], // Tuesday, Friday
  mon_thu: [1, 4], // Monday, Thursday
  wed_sat: [3, 6], // Wednesday, Saturday
};

function formatYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function buildSolo8WeekCalendarEvents(params: {
  startDateStr: string;
  dayPair: SoloWeekDayPair;
  startTime: string;
  teamId: string;
  createdBy?: string;
  createdByName?: string;
}): TrainingCalendarEvent[] {
  const baseDate = new Date(`${params.startDateStr}T00:00:00`);
  const safeBase = Number.isNaN(baseDate.getTime()) ? new Date() : baseDate;
  safeBase.setHours(0, 0, 0, 0);

  // Align to Monday of the starting week so day offsets fall predictably
  const jsDay = safeBase.getDay(); // 0=Sun..6=Sat
  const diffToMon = jsDay === 0 ? -6 : 1 - jsDay;
  const week1Monday = new Date(safeBase);
  week1Monday.setDate(safeBase.getDate() + diffToMon);

  const [d1Offset, d2Offset] = DAY_PAIR_OFFSETS[params.dayPair] || DAY_PAIR_OFFSETS.tue_thu;
  const orderedOffsets = [d1Offset, d2Offset].sort((a, b) => a - b);

  const upcomingDates: string[] = [];
  for (let weekCursor = 0; weekCursor < 10 && upcomingDates.length < 16; weekCursor++) {
    for (const dayOffset of orderedOffsets) {
      if (upcomingDates.length >= 16) break;
      const dt = new Date(week1Monday);
      dt.setDate(week1Monday.getDate() + weekCursor * 7 + (dayOffset - 1));
      if (dt >= safeBase) {
        upcomingDates.push(formatYmd(dt));
      }
    }
  }

  const now = Date.now();
  const events: TrainingCalendarEvent[] = [];

  SOLO_8WK_SCHEDULE.forEach((wk, wIdx) => {
    const specs: SoloWeekSessionSpec[] = [wk.sessionA, wk.sessionB];
    specs.forEach((spec, sIdx) => {
      const slotIdx = wIdx * 2 + sIdx;
      const dateStr = upcomingDates[slotIdx] || formatYmd(safeBase);
      events.push({
        id: `solo-8wk-w${wk.week}-${spec.sessionCode.toLowerCase()}-${params.teamId}`,
        teamId: params.teamId,
        title: `W${wk.week} ${spec.title}`,
        date: dateStr,
        startTime: params.startTime || '17:30',
        durationMins: 60,
        location: 'Local Oval / Solo Track',
        planId: SOLO_8WK_PLAN_ID,
        drillId: SOLO_RUNNING_30M_DRILL_ID,
        focus: `${wk.phaseTitle} · 30m Run + 4 Solo Kicking Drills`,
        notes: `Run (30m): ${spec.runningTarget}\nKicking (4 Solo Drills · 30m): ${spec.kickingFocus}`,
        type: 'training',
        createdBy: params.createdBy || 'coach',
        createdByName: params.createdByName || 'Coach',
        createdAt: now + slotIdx,
      });
    });
  });

  return events;
}

const PROGRESS_KEY_PREFIX = 'iiq_solo_8wk_done_';

export function loadSolo8WeekCompletedIds(teamId?: string): string[] {
  try {
    const raw = localStorage.getItem(`${PROGRESS_KEY_PREFIX}${teamId || 'default'}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveSolo8WeekCompletedIds(teamId: string | undefined, ids: string[]): void {
  try {
    localStorage.setItem(`${PROGRESS_KEY_PREFIX}${teamId || 'default'}`, JSON.stringify(ids));
  } catch {
    // ignore storage limits
  }
}
