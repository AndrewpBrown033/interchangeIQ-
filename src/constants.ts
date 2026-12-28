import { Player, Rotation, Plan, Drill, SkillAssessment, TeamProfile, GameHistory, LineupTemplate } from './types';
import { AFL_SPEED_DEFAULT_DRILLS } from './data/aflSpeedDrills';
import { SOLO_DEFAULT_DRILLS } from './data/soloTrainingPlan';

export const APP_VERSION = 'v1.7';

// New users (self sign-up or admin invite) start on a Provisional license with
// access to this sandbox team so they have something to explore immediately.
// It is automatically dropped from a user's teamIds the moment a real team is assigned.
export const DEMO_TEAM_ID = 'demo-team';

export const DEMO_TEAM: TeamProfile = {
  id: DEMO_TEAM_ID,
  name: 'Demo Team',
  createdAt: 0,
  isDemo: true,
};

export const POSITIONS: [string, string, number, number][] = [
  // Full Forward Line (Top End - Attacking Goal)
  ['LFP', 'LFP', 26, 18],
  ['FF', 'FF', 50, 9],
  ['RFP', 'RFP', 74, 18],

  // Half Forward Line
  ['LHF', 'LHF', 24, 26],
  ['CHF', 'CHF', 50, 26],
  ['RHF', 'RHF', 76, 26],

  // Midfield 1 (Center Top)
  ['C', 'C', 38, 39],
  ['R', 'R', 62, 39],

  // Wings
  ['LW', 'LW', 20, 50],
  ['RW', 'RW', 80, 50],

  // Midfield 2 (Center Bottom)
  ['RR', 'RR', 38, 61],
  ['ROV', 'ROV', 62, 61],

  // Half Back Line
  ['LBF', 'LBF', 24, 74],
  ['CHB', 'CHB', 50, 74],
  ['RBF', 'RBF', 76, 74],

  // Full Back Line (Bottom End - Defending Goal)
  ['LBP', 'LBP', 26, 82],
  ['FB', 'FB', 50, 91],
  ['RBP', 'RBP', 74, 82],
];

export const POSITION_GROUPS: Record<string, string[]> = {
  FWD: ['LFP', 'FF', 'RFP', 'LHF', 'CHF', 'RHF'],
  MID: ['LW', 'C', 'RW', 'ROV', 'RR'],
  DEF: ['LBF', 'CHB', 'RBF', 'LBP', 'FB', 'RBP'],
  RUCK: ['R'],
};

export const AGE_GROUPS = [
  'Under 8',
  'Under 9',
  'Under 10',
  'Under 11',
  'Under 12',
  'Under 13',
  'Under 14',
  'Under 15',
  'Under 16',
  'Under 17',
  'Under 18',
  'Seniors',
] as const;

export interface PlayingTemplate {
  id: string;
  name: string;
  shortLabel: string;
  teamSize: number;
  description: string;
  recommendedAgeGroups: string[];
  positions: [string, string, number, number][];
  groups: Record<string, string[]>;
}

export const PLAYING_TEMPLATES: Record<string, PlayingTemplate> = {
  '18-a-side': {
    id: '18-a-side',
    name: '18-a-side (Full Field / AFL Standard)',
    shortLabel: '18 Players',
    teamSize: 18,
    description: 'Standard 18 players on field (6 FWD, 6 MID/RUCK, 6 DEF). Used for U16, U18 & Seniors.',
    recommendedAgeGroups: ['Under 16', 'Under 17', 'Under 18', 'Seniors'],
    positions: POSITIONS,
    groups: POSITION_GROUPS,
  },
  '16-a-side': {
    id: '16-a-side',
    name: '16-a-side (Youth / Junior AFL U13-U15)',
    shortLabel: '16 Players',
    teamSize: 16,
    description: '16 players on field (5 FWD, 6 MID/RUCK, 5 DEF). Ideal for U13–U15 Youth football.',
    recommendedAgeGroups: ['Under 13', 'Under 14', 'Under 15'],
    positions: [
      ['LFP', 'LFP', 26, 18],
      ['FF', 'FF', 50, 9],
      ['RFP', 'RFP', 74, 18],
      ['CHF', 'CHF', 50, 26],
      ['RHF', 'RHF', 76, 26],
      ['C', 'C', 38, 39],
      ['R', 'R', 62, 39],
      ['LW', 'LW', 20, 50],
      ['RW', 'RW', 80, 50],
      ['RR', 'RR', 38, 61],
      ['ROV', 'ROV', 62, 61],
      ['LBF', 'LBF', 24, 74],
      ['CHB', 'CHB', 50, 74],
      ['LBP', 'LBP', 26, 82],
      ['FB', 'FB', 50, 91],
      ['RBP', 'RBP', 74, 82],
    ],
    groups: {
      FWD: ['LFP', 'FF', 'RFP', 'CHF', 'RHF'],
      MID: ['LW', 'C', 'RW', 'ROV', 'RR'],
      DEF: ['LBF', 'CHB', 'LBP', 'FB', 'RBP'],
      RUCK: ['R'],
    },
  },
  '15-a-side': {
    id: '15-a-side',
    name: '15-a-side (15 Players Youth Structure)',
    shortLabel: '15 Players',
    teamSize: 15,
    description: '15 players on field (5 FWD, 5 MID/RUCK, 5 DEF). Common for regional youth comps.',
    recommendedAgeGroups: ['Under 13', 'Under 14', 'Under 15'],
    positions: [
      ['LFP', 'LFP', 26, 18],
      ['FF', 'FF', 50, 9],
      ['RFP', 'RFP', 74, 18],
      ['LHF', 'LHF', 28, 26],
      ['CHF', 'CHF', 50, 26],
      ['C', 'C', 38, 45],
      ['R', 'R', 62, 45],
      ['LW', 'LW', 20, 52],
      ['RW', 'RW', 80, 52],
      ['ROV', 'ROV', 50, 60],
      ['LBP', 'LBP', 26, 82],
      ['FB', 'FB', 50, 91],
      ['RBP', 'RBP', 74, 82],
      ['LBF', 'LBF', 28, 74],
      ['CHB', 'CHB', 50, 74],
    ],
    groups: {
      FWD: ['LFP', 'FF', 'RFP', 'LHF', 'CHF'],
      MID: ['LW', 'C', 'RW', 'ROV'],
      DEF: ['LBP', 'FB', 'RBP', 'LBF', 'CHB'],
      RUCK: ['R'],
    },
  },
  '12-a-side': {
    id: '12-a-side',
    name: '12-a-side (Junior U11–U12 Modified Field)',
    shortLabel: '12 Players',
    teamSize: 12,
    description: '12 players on field (4 FWD, 4 MID/RUCK, 4 DEF). Official for U11 & U12 Junior AFL.',
    recommendedAgeGroups: ['Under 11', 'Under 12'],
    positions: [
      ['LFP', 'LFP', 28, 18],
      ['FF', 'FF', 50, 10],
      ['RFP', 'RFP', 72, 18],
      ['CHF', 'CHF', 50, 28],
      ['C', 'C', 38, 48],
      ['R', 'R', 62, 48],
      ['LW', 'LW', 22, 50],
      ['RW', 'RW', 78, 50],
      ['CHB', 'CHB', 50, 72],
      ['LBP', 'LBP', 28, 82],
      ['FB', 'FB', 50, 90],
      ['RBP', 'RBP', 72, 82],
    ],
    groups: {
      FWD: ['LFP', 'FF', 'RFP', 'CHF'],
      MID: ['LW', 'C', 'RW'],
      DEF: ['LBP', 'FB', 'RBP', 'CHB'],
      RUCK: ['R'],
    },
  },
  '9-a-side': {
    id: '9-a-side',
    name: '9-a-side (Junior U8–U10 / AFL Nines)',
    shortLabel: '9 Players',
    teamSize: 9,
    description: '9 players on field (3 FWD, 3 MID/RUCK, 3 DEF). Official for U8–U10 Junior AFL & Nines.',
    recommendedAgeGroups: ['Under 8', 'Under 9', 'Under 10'],
    positions: [
      ['LFP', 'LFP', 28, 20],
      ['FF', 'FF', 50, 12],
      ['RFP', 'RFP', 72, 20],
      ['C', 'C', 38, 50],
      ['R', 'R', 50, 50],
      ['ROV', 'ROV', 62, 50],
      ['LBP', 'LBP', 28, 80],
      ['FB', 'FB', 50, 88],
      ['RBP', 'RBP', 72, 80],
    ],
    groups: {
      FWD: ['LFP', 'FF', 'RFP'],
      MID: ['C', 'ROV'],
      DEF: ['LBP', 'FB', 'RBP'],
      RUCK: ['R'],
    },
  },
};

export function getDefaultTemplateForAgeGroup(ageGroup?: string): string {
  if (!ageGroup) return '18-a-side';
  const ag = ageGroup.toUpperCase();
  if (ag.includes('8') || ag.includes('9') || ag.includes('10')) {
    return '9-a-side';
  }
  if (ag.includes('11') || ag.includes('12')) {
    return '12-a-side';
  }
  if (ag.includes('13') || ag.includes('14') || ag.includes('15')) {
    return '16-a-side';
  }
  return '18-a-side';
}

export function getPositionsForTemplate(templateId?: string): [string, string, number, number][] {
  if (templateId && PLAYING_TEMPLATES[templateId]) {
    return PLAYING_TEMPLATES[templateId].positions;
  }
  return POSITIONS;
}

export function getPositionGroupsForTemplate(templateId?: string): Record<string, string[]> {
  if (templateId && PLAYING_TEMPLATES[templateId]) {
    return PLAYING_TEMPLATES[templateId].groups;
  }
  return POSITION_GROUPS;
}

export const POSITION_FULL_NAMES: Record<string, string> = {
  LFP: 'Left Forward Pocket',
  FF: 'Full Forward',
  RFP: 'Right Forward Pocket',
  LHF: 'Left Half Forward',
  CHF: 'Centre Half Forward',
  RHF: 'Right Half Forward',
  C: 'Centre',
  ROV: 'Rover',
  RR: 'Ruck Rover',
  R: 'Ruck',
  LW: 'Left Wing',
  RW: 'Right Wing',
  LBF: 'Left Back Flank',
  RBF: 'Right Back Flank',
  LHB: 'Left Back Flank (LBF)',
  RHB: 'Right Back Flank (RBF)',
  LBP: 'Left Back Pocket',
  FB: 'Full Back',
  RBP: 'Right Back Pocket',
  'FP-L': 'Forward Pocket Left',
  'FP-R': 'Forward Pocket Right',
  'HF-L': 'Half Forward Left',
  'HF-R': 'Half Forward Right',
  'HB-L': 'Half Back Left',
  'HB-R': 'Half Back Right',
  'BP-L': 'Back Pocket Left',
  'BP-R': 'Back Pocket Right',
  M1: 'Centre',
  M2: 'Rover',
  M3: 'Ruck Rover',
};

export function normalizePosition(pos: string): string {
  if (!pos) return '';
  if (pos === 'M1') return 'C';
  if (pos === 'M2') return 'ROV';
  if (pos === 'M3') return 'RR';
  return pos;
}

export function stripSideFromPosition(pos: string): string {
  if (!pos) return '';
  let norm = normalizePosition(pos).toUpperCase();
  if (norm === 'LFP' || norm === 'RFP' || norm === 'FP-L' || norm === 'FP-R' || norm === 'FP') return 'FP';
  if (norm === 'LHF' || norm === 'RHF' || norm === 'HF-L' || norm === 'HF-R' || norm === 'HF' || norm === 'LHB' || norm === 'RHB') return 'HF';
  if (norm === 'LW' || norm === 'RW' || norm === 'W-L' || norm === 'W-R' || norm === 'W') return 'W';
  if (norm === 'LBF' || norm === 'RBF' || norm === 'HB-L' || norm === 'HB-R' || norm === 'HB') return 'HB';
  if (norm === 'LBP' || norm === 'RBP' || norm === 'BP-L' || norm === 'BP-R' || norm === 'BP') return 'BP';
  if (norm.endsWith('-L') || norm.endsWith('-R')) return norm.slice(0, -2);
  return norm;
}

export function matchPositions(pos1: string, pos2: string): boolean {
  if (!pos1 || !pos2) return false;
  const n1 = normalizePosition(pos1);
  const n2 = normalizePosition(pos2);
  if (n1 === n2) return true;
  return stripSideFromPosition(n1) === stripSideFromPosition(n2);
}

export function getZoneForPosition(pos: string): 'FWD' | 'MID' | 'DEF' | 'RUCK' {
  const norm = normalizePosition(pos);
  for (const [zone, posList] of Object.entries(POSITION_GROUPS)) {
    if (posList.includes(norm) || posList.includes(pos)) {
      return zone as 'FWD' | 'MID' | 'DEF' | 'RUCK';
    }
  }
  if (['FF', 'FP', 'FP-L', 'FP-R', 'CHF', 'HF', 'HF-L', 'HF-R', 'LFP', 'RFP', 'LHF', 'RHF'].includes(norm)) return 'FWD';
  if (['C', 'ROV', 'RR', 'W', 'W-L', 'W-R', 'LW', 'RW', 'M1', 'M2', 'M3'].includes(norm)) return 'MID';
  if (['FB', 'BP', 'BP-L', 'BP-R', 'CHB', 'HB', 'HB-L', 'HB-R', 'LBP', 'RBP', 'LBF', 'RBF'].includes(norm)) return 'DEF';
  if (['R', 'RUCK'].includes(norm)) return 'RUCK';
  return 'MID';
}

export function normalizeLineup(lineupObj: Record<string, string>): Record<string, string> {
  if (!lineupObj) return {};
  const newObj: Record<string, string> = {};
  for (const [key, val] of Object.entries(lineupObj)) {
    const normKey = normalizePosition(key);
    newObj[normKey] = val;
  }
  return newObj;
}

export function normalizePlayers<T extends { positions?: string[] }>(playersList: T[]): T[] {
  if (!Array.isArray(playersList)) return [];
  return playersList.map((p) => {
    if (!p.positions || !Array.isArray(p.positions)) return p;
    let changed = false;
    const normPositions = p.positions.map((pos) => {
      const n = normalizePosition(pos);
      if (n !== pos) changed = true;
      return n;
    });
    return changed ? { ...p, positions: normPositions } : p;
  });
}

export interface RotationGap {
  id: string;
  type: 'empty_slot' | 'unassigned_plan' | 'unassigned_bench';
  title: string;
  description: string;
  slotKey?: string;
  playerId?: string;
  rotId?: string;
}

export function detectRotationGaps(
  players: Player[],
  lineup: Record<string, string>,
  rotations: Rotation[],
  currentQuarter: number
): RotationGap[] {
  const gaps: RotationGap[] = [];
  if (!Array.isArray(players)) return gaps;

  const assignedPlayerIds = new Set(Object.values(lineup || {}).filter(Boolean));
  const availableBenchPlayers = players.filter(
    (p) => p.status === 'available' && !assignedPlayerIds.has(p.id)
  );

  // 1. Vacant On-Field Position Slots
  POSITIONS.forEach(([posKey]) => {
    const normKey = normalizePosition(posKey);
    if (!lineup[normKey] && !lineup[posKey] && availableBenchPlayers.length > 0) {
      gaps.push({
        id: `gap-slot-${posKey}`,
        type: 'empty_slot',
        title: `Vacant Field Slot: ${posKey}`,
        description: `Position ${posKey} (${POSITION_FULL_NAMES[posKey] || posKey}) is unassigned with ${availableBenchPlayers.length} bench player(s) available.`,
        slotKey: normKey,
      });
    }
  });

  // 2. Scheduled Rotations missing IN or OUT player in current quarter
  (rotations || []).forEach((r) => {
    if (r.quarter === currentQuarter && !r.applied) {
      if (!r.outId || !r.inId) {
        gaps.push({
          id: `gap-rot-${r.id}`,
          type: 'unassigned_plan',
          title: `Incomplete Rotation Entry @ Q${r.quarter} ${r.minute}:00`,
          description: `Scheduled rotation at min ${r.minute} is missing ${!r.outId ? 'OUT player' : 'IN player'}.`,
          rotId: r.id,
        });
      }
    }
  });

  // 3. Bench players with NO scheduled rotation in current quarter
  const activePlanRotations = (rotations || []).filter((r) => r.quarter === currentQuarter && !r.applied);
  const plannedPlayerIds = new Set<string>();
  activePlanRotations.forEach((r) => {
    if (r.outId) plannedPlayerIds.add(r.outId);
    if (r.inId) plannedPlayerIds.add(r.inId);
    if (r.groupP1Id) plannedPlayerIds.add(r.groupP1Id);
    if (r.groupP2Id) plannedPlayerIds.add(r.groupP2Id);
    if (r.groupP3Id) plannedPlayerIds.add(r.groupP3Id);
  });

  availableBenchPlayers.forEach((p) => {
    if (!plannedPlayerIds.has(p.id)) {
      const prefStr = p.positions && p.positions.length > 0 ? p.positions.join('/') : p.primaryZone;
      gaps.push({
        id: `gap-bench-${p.id}`,
        type: 'unassigned_bench',
        title: `Unscheduled Bench Player: #${p.number} ${p.nick || p.name}`,
        description: `Player has no planned rotation for Q${currentQuarter} (Pref Position: ${prefStr}).`,
        playerId: p.id,
      });
    }
  });

  return gaps;
}

export const DEFAULT_PLAYERS: Player[] = [
  { id: 'p1', name: 'Alex Morgan', nick: '', number: '7', positions: ['MID'], primaryZone: 'MID', status: 'available', active: 1980, bench: 720, note: '', slotTimes: { 'C': 1200, 'ROV': 480, 'RR': 300 } },
  { id: 'p2', name: 'Bella Hart', nick: '', number: '12', positions: ['FWD'], primaryZone: 'FWD', status: 'available', active: 1620, bench: 1080, note: '', slotTimes: { 'FF': 1020, 'FP-L': 600 } },
  { id: 'p3', name: 'Chloe Nguyen', nick: '', number: '18', positions: ['DEF'], primaryZone: 'DEF', status: 'available', active: 2200, bench: 500, note: '', slotTimes: { 'CHB': 1400, 'HB-L': 800 } },
  { id: 'p4', name: 'Daisy King', nick: '', number: '22', positions: ['MID'], primaryZone: 'MID', status: 'available', active: 1800, bench: 900, note: '', slotTimes: { 'W-L': 1100, 'W-R': 700 } },
  { id: 'p5', name: 'Evie Brown', nick: '', number: '31', positions: ['FWD'], primaryZone: 'FWD', status: 'available', active: 1500, bench: 1200, note: '', slotTimes: { 'CHF': 900, 'HF-R': 600 } },
  { id: 'p6', name: 'Frankie Lee', nick: '', number: '44', positions: ['DEF'], primaryZone: 'DEF', status: 'available', active: 2040, bench: 660, note: '', slotTimes: { 'FB': 1440, 'BP-R': 600 } },
  { id: 'p7', name: 'Georgia Smith', nick: '', number: '55', positions: ['RUCK'], primaryZone: 'RUCK', status: 'available', active: 2300, bench: 400, note: '', slotTimes: { 'R': 2300 } },
  { id: 'p8', name: 'Harper Jones', nick: '', number: '5', positions: ['MID'], primaryZone: 'MID', status: 'available', active: 0, bench: 0, note: '' },
  { id: 'p9', name: 'Indie Patel', nick: '', number: '9', positions: ['FWD'], primaryZone: 'FWD', status: 'available', active: 0, bench: 0, note: '' },
  { id: 'p10', name: 'Jess Taylor', nick: '', number: '14', positions: ['DEF'], primaryZone: 'DEF', status: 'available', active: 0, bench: 0, note: '' },
  { id: 'p11', name: 'Kai Wilson', nick: '', number: '23', positions: ['MID'], primaryZone: 'MID', status: 'available', active: 0, bench: 0, note: '' },
  { id: 'p12', name: 'Luca Green', nick: '', number: '33', positions: ['FWD'], primaryZone: 'FWD', status: 'available', active: 0, bench: 0, note: '' },
  { id: 'p13', name: 'Mia Clarke', nick: '', number: '41', positions: ['DEF'], primaryZone: 'DEF', status: 'available', active: 0, bench: 0, note: '' },
  { id: 'p14', name: 'Nora Hall', nick: '', number: '2', positions: ['MID'], primaryZone: 'MID', status: 'available', active: 0, bench: 0, note: '' },
  { id: 'p15', name: 'Olive White', nick: '', number: '16', positions: ['FWD'], primaryZone: 'FWD', status: 'available', active: 0, bench: 0, note: '' },
  { id: 'p16', name: 'Piper Young', nick: '', number: '27', positions: ['DEF'], primaryZone: 'DEF', status: 'available', active: 0, bench: 0, note: '' },
  { id: 'p17', name: 'Quinn Baker', nick: '', number: '36', positions: ['MID'], primaryZone: 'MID', status: 'available', active: 0, bench: 0, note: '' },
  { id: 'p18', name: 'Ruby Scott', nick: '', number: '49', positions: ['DEF'], primaryZone: 'DEF', status: 'available', active: 0, bench: 0, note: '' },
  { id: 'p19', name: 'Sasha Evans', nick: '', number: '60', positions: ['FWD'], primaryZone: 'FWD', status: 'available', active: 0, bench: 0, note: '' },
  { id: 'p20', name: 'Tilly Adams', nick: '', number: '71', positions: ['MID'], primaryZone: 'MID', status: 'available', active: 0, bench: 0, note: '' },
];

export const DEFAULT_DRILLS: Drill[] = [
  {
    id: "drill-abc-loop",
    title: "Continuous Looping Handball (Drill ABC)",
    cat: "Handball",
    mins: 10,
    players: "6–12 players (2 rows of 3)",
    overview: "Two parallel lines (A, B, C top / D, E, F bottom) execute a continuous high-tempo handball loop: A → D → B → F → C → E → A, pairing tempo resets on straight legs with rapid diagonal hands.",
    coachingNote: "Straight vertical legs (A → D and F → C) act as calm reset beats: steady your hips, lift your eyes, establish eye contact, then fire crisp chest-height diagonal handballs across the lane.",
    drillType: "continuous_loop",
    focusPoints: [
      "Straight legs (A→D & F→C) = Tempo reset & vision check",
      "Diagonal legs (D→B, B→F, C→E, E→A) = Rapid hands in traffic",
      "Punch through the ball with firm chest-height spin",
      "Keep active on toes ready to receive on the move"
    ],
    equipment: ["2 Footballs", "6 Marker Cones"],
    steps: [
      ["Leg 1: A → D (Reset Point 1)", "Player A delivers straight down to Player D. D absorbs the ball calmly and scans upfield before firing diagonally."],
      ["Leg 2: D → B (Diagonal Delivery)", "Player D fires a crisp diagonal handball up-right across traffic to Player B advancing off the line."],
      ["Leg 3: B → F (Diagonal Delivery)", "Player B catches on the move and releases cleanly diagonal down-right to Player F on the far wing."],
      ["Leg 4: F → C (Reset Point 2)", "Player F delivers straight up to Player C. C resets posture and sights E before the return leg."],
      ["Leg 5: C → E (Diagonal Delivery)", "Player C snaps diagonal down-left into Player E who opens hips early to receive."],
      ["Leg 6: E → A (Loop Complete)", "Player E fires diagonal up-left back to Station A to keep the continuous 6-station rhythm unbroken."]
    ],
    diagram: {
      surface: "aussie",
      fieldView: "centre_square",
      dimensions: { lengthM: 30, widthM: 20, fieldView: "centre_square", showDimensionLines: true },
      continuousPath: "M 220 140 L 220 380 L 450 140 L 680 380 L 680 140 L 450 380 Z",
      players: [
        { label: "A", x: 220, y: 140 },
        { label: "B", x: 450, y: 140 },
        { label: "C", x: 680, y: 140 },
        { label: "D", x: 220, y: 380 },
        { label: "E", x: 450, y: 380 },
        { label: "F", x: 680, y: 380 }
      ],
      cones: [
        { x: 185, y: 115 }, { x: 715, y: 115 }, { x: 185, y: 405 }, { x: 715, y: 405 }
      ],
      numberedBadges: [
        { num: 1, x: 195, y: 260, isReset: true, label: "1: RESET", note: "Straight A → D" },
        { num: 2, x: 335, y: 245, isReset: false, label: "2", note: "Diag D → B" },
        { num: 3, x: 565, y: 245, isReset: false, label: "3", note: "Diag B → F" },
        { num: 4, x: 705, y: 260, isReset: true, label: "4: RESET", note: "Straight F → C" },
        { num: 5, x: 565, y: 285, isReset: false, label: "5", note: "Diag C → E" },
        { num: 6, x: 335, y: 285, isReset: false, label: "6", note: "Diag E → A" }
      ],
      arrows: [
        { path: "M 220 140 L 220 380", color: "#F59E0B", dash: "8 6" },
        { path: "M 220 380 L 450 140", color: "#38BDF8", dash: "8 6" },
        { path: "M 450 140 L 680 380", color: "#38BDF8", dash: "8 6" },
        { path: "M 680 380 L 680 140", color: "#F59E0B", dash: "8 6" },
        { path: "M 680 140 L 450 380", color: "#38BDF8", dash: "8 6" },
        { path: "M 450 380 L 220 140", color: "#38BDF8", dash: "8 6" }
      ],
      ballPositions: [
        { x: 220, y: 140 },
        { x: 220, y: 380 },
        { x: 450, y: 140 },
        { x: 680, y: 380 },
        { x: 680, y: 140 },
        { x: 450, y: 380 }
      ]
    }
  },
  {
    id: "five-person-diamond",
    title: "5-Person Dual-Ball Diamond",
    cat: "Handball",
    mins: 10,
    players: "5–10 players (Diamond + Pivot E)",
    overview: "Synchronized diamond setup where two footballs run simultaneously through central pivot E — Amber Loop (A → E → D → A) and Sky Blue Loop (B → E → C → B) — training dual-sided handball composure.",
    coachingNote: "Central pivot E rotates every 60 seconds and must distribute cleanly off BOTH hands without turning their back to play: left-handed to D, right-handed to C.",
    drillType: "dual_loop",
    focusPoints: [
      "Left & right hand parity from central pivot E",
      "Simultaneous dual-ball cadence with loud voice cues",
      "Outside wing players (D, C) sprint onto the give cleanly",
      "Rotate pivot every 60s to keep intensity sharp"
    ],
    equipment: ["2 Footballs", "5 Cones"],
    steps: [
      ["Drop into Pivot E", "A (Amber) and B (Sky) simultaneously fire sharp handballs down to central pivot E."],
      ["Split Left & Right Hands", "Pivot E fires LEFT-HANDED out to D (Amber) and RIGHT-HANDED out to C (Sky) with zero hesitation."],
      ["Outside Return Loop", "Wing runners D and C accelerate forward and return clean handballs to A and B to restart."]
    ],
    diagram: {
      surface: "aussie",
      fieldView: "centre_square",
      dimensions: { lengthM: 25, widthM: 25, fieldView: "centre_square", showDimensionLines: true },
      players: [
        { label: "A", x: 330, y: 110 },
        { label: "B", x: 570, y: 110 },
        { label: "D", x: 190, y: 270 },
        { label: "C", x: 710, y: 270 },
        { label: "E", x: 450, y: 410 }
      ],
      loopPaths: [
        {
          id: "amber-loop",
          name: "Amber Loop (A → E → D → A)",
          color: "#F59E0B",
          ballColor: "#F59E0B",
          path: "M 330 110 L 450 410 L 190 270 Z",
          durationSec: 4.5,
          steps: [
            { num: 1, title: "Step 1: A → E", from: "A", to: "E", desc: "A handballs down into central pivot E", handCallout: "either" },
            { num: 2, title: "Step 2: E → D (Left Hand)", from: "E", to: "D", desc: "E delivers LEFT-HANDED out to left wing D", handCallout: "left" },
            { num: 3, title: "Step 3: D → A", from: "D", to: "A", desc: "D handballs back up to top-left A to complete the loop", handCallout: "either" }
          ],
          badges: [
            { num: 1, x: 375, y: 260, label: "1 (A→E)" },
            { num: 2, x: 310, y: 345, label: "2 (LH → D)" },
            { num: 3, x: 250, y: 185, label: "3 (D→A)" }
          ]
        },
        {
          id: "sky-blue-loop",
          name: "Sky Blue Loop (B → E → C → B)",
          color: "#0284C7",
          ballColor: "#38BDF8",
          path: "M 570 110 L 450 410 L 710 270 Z",
          durationSec: 4.5,
          steps: [
            { num: 1, title: "Step 1: B → E", from: "B", to: "E", desc: "B handballs down into central pivot E", handCallout: "either" },
            { num: 2, title: "Step 2: E → C (Right Hand)", from: "E", to: "C", desc: "E delivers RIGHT-HANDED out to right wing C", handCallout: "right" },
            { num: 3, title: "Step 3: C → B", from: "C", to: "B", desc: "C handballs back up to top-right B to complete the loop", handCallout: "either" }
          ],
          badges: [
            { num: 1, x: 525, y: 260, label: "1 (B→E)" },
            { num: 2, x: 590, y: 345, label: "2 (RH → C)" },
            { num: 3, x: 650, y: 185, label: "3 (C→B)" }
          ]
        }
      ],
      arrows: [
        { path: "M 330 110 L 450 410", color: "#F59E0B", dash: "8 6" },
        { path: "M 450 410 L 190 270", color: "#F59E0B", dash: "8 6" },
        { path: "M 190 270 L 330 110", color: "#F59E0B", dash: "8 6" },
        { path: "M 570 110 L 450 410", color: "#38BDF8", dash: "8 6" },
        { path: "M 450 410 L 710 270", color: "#38BDF8", dash: "8 6" },
        { path: "M 710 270 L 570 110", color: "#38BDF8", dash: "8 6" }
      ],
      ballPositions: [
        { x: 330, y: 110 },
        { x: 450, y: 410 },
        { x: 190, y: 270 }
      ]
    }
  },
  {
    id: "corridor-overlap-chain",
    title: "Corridor Overlap & Inside Runner",
    cat: "Handball",
    mins: 14,
    players: "12–18 players (6 stations A–F)",
    overview: "Teaches the squad to break defensive zones through the corridor: a backline mark wheels inside to a streaming overlap runner, hitting a 45° lead upfield instead of kicking long down the boundary.",
    coachingNote: "Timing of the inside runner (C) is everything — wait until marker B takes two back-steps and calls 'YES!', then accelerate past shoulder at full sprint.",
    drillType: "standard",
    focusPoints: [
      "Inside runner arrives at peak sprint beside the carrier's hip",
      "Kick low, flat weighted passes into the leading player's path",
      "Every kicker follows 10m to cover or rotate cleanly",
      "Loud vocal triggers between A, B, C, and D"
    ],
    equipment: ["4 Footballs", "8 Cones"],
    steps: [
      ["Kick-Out to Edge (A → B)", "Full-back A hits lead B on the 45° flank. B marks strongly out in front."],
      ["Inside Overlap (B → C)", "B back-pedals, hears C streaming inside at pace, and dishes a soft handball into C's stride."],
      ["Break the Lines (C → D)", "Midfielder C takes 3 hard steps through the corridor and drills a flat pass to leading forward D."],
      ["Far Wing Release (D → E)", "D wheels cleanly and spreads wide to wing E running into open space, resetting via F."]
    ],
    diagram: {
      surface: "aussie",
      fieldView: "full",
      dimensions: { lengthM: 90, widthM: 55, fieldView: "full", showDimensionLines: true },
      players: [
        { label: "A", x: 120, y: 340 },
        { label: "B", x: 280, y: 210 },
        { label: "C", x: 430, y: 260 },
        { label: "D", x: 610, y: 170 },
        { label: "E", x: 760, y: 290 },
        { label: "Def", x: 470, y: 325, kind: "opp" }
      ],
      cones: [
        { x: 120, y: 340 }, { x: 280, y: 210 }, { x: 610, y: 170 }, { x: 760, y: 290 }
      ],
      arrows: [
        { path: "M 140 325 C 190 280, 230 245, 265 220", color: "#F59E0B", dash: "9 6" },
        { path: "M 295 215 C 345 230, 385 245, 415 255", color: "#34D399", dash: "8 6" },
        { path: "M 450 250 C 510 215, 555 195, 595 178", color: "#38BDF8", dash: "9 6" },
        { path: "M 630 185 C 680 220, 720 250, 745 278", color: "#A855F7", dash: "8 6" }
      ],
      ballPositions: [
        { x: 120, y: 340 },
        { x: 280, y: 210 },
        { x: 430, y: 260 },
        { x: 610, y: 170 }
      ]
    }
  },
  {
    id: "contested-marking-pack",
    title: "Aerial Launch & Pack Marking",
    cat: "Marking",
    mins: 12,
    players: "8–16 players (Tall + Small pairs)",
    overview: "Directly transfers vertical leap mechanics into match marking: forwards time a staggered approach to jump off one or two feet at the highest point while defenders spoil or contest cleanly.",
    coachingNote: "Pair directly with our Vertical Leap work: eyes glued to the ball flight, jump BEFORE contact arrives, extend arms high, and stick a quiet balanced two-foot landing.",
    drillType: "standard",
    focusPoints: [
      "Protect space early with shoulder positioning, not arms",
      "Time take-off to meet the Sherrin at peak reach above eyebrows",
      "Soft hands absorb ball shock, quiet knees-over-toes landing",
      "Rotate attackers and defenders every 3 deliveries"
    ],
    equipment: ["6 Footballs", "4 Cones", "Bibs for defenders"],
    steps: [
      ["Set Match Positioning", "Coach C sets 35m out. Attacker A1 & A2 position shoulder-to-shoulder with defenders D1 & D2 inside the hot spot."],
      ["High Inside-50 Kick", "Coach C drives a high ball into the 15m hot-spot circle as leads cross."],
      ["Peak Vertical Launch", "A1 drives hard through hips and arms to mark cleanly at maximum reach while D1 contests."],
      ["Snap & Finish", "Marker lands balanced, wheels onto preferred foot, and snaps through goal."]
    ],
    diagram: {
      surface: "aussie",
      fieldView: "half",
      dimensions: { lengthM: 45, widthM: 35, fieldView: "half", showDimensionLines: true },
      contestCircle: { x: 610, y: 260, r: 62, color: "#F59E0B", label: "MARKING ZONE" },
      players: [
        { label: "C", x: 310, y: 260, kind: "coach" },
        { label: "A1", x: 560, y: 225 },
        { label: "A2", x: 575, y: 310 },
        { label: "D1", x: 645, y: 230, kind: "opp" },
        { label: "D2", x: 650, y: 305, kind: "opp" }
      ],
      cones: [
        { x: 520, y: 170 }, { x: 520, y: 350 }, { x: 700, y: 170 }, { x: 700, y: 350 }
      ],
      arrows: [
        { path: "M 335 255 C 440 190, 530 195, 600 250", color: "#F59E0B", dash: "10 6" },
        { path: "M 565 228 L 602 252", color: "#38BDF8", dash: "6 5" },
        { path: "M 615 258 L 785 260", color: "#34D399", dash: "8 5" }
      ],
      ballPositions: [
        { x: 310, y: 260 },
        { x: 475, y: 205 },
        { x: 605, y: 255 },
        { x: 785, y: 260 }
      ]
    }
  },
  {
    id: "front-square-crumbing-web",
    title: "Hot Spot Entry & Front-and-Square Crumb",
    cat: "Marking",
    mins: 12,
    players: "10–16 players",
    overview: "Midfielder kicks under token pressure into the Forward 50 hot spot while small forwards read the contest early to swoop front-and-square at full speed.",
    coachingNote: "Small forwards must NEVER fly in the same pack as talls — hold 4m front-and-centre, knees bent ready to scoop a spilled crumb at pace.",
    drillType: "standard",
    focusPoints: [
      "Delay entry by 1 beat so crumber hits the drop zone at top speed",
      "Hands out early, scoop cleanly off the turf on the move",
      "First receiver snaps goal or dishes off to overlap pocket",
      "Defenders apply realistic tackle-touch pressure on exit"
    ],
    equipment: ["6 Footballs", "6 Cones"],
    steps: [
      ["Entry Under Pressure", "Midfielder M carries through the 50m arc and kicks long to the hot spot as Def1 closes."],
      ["Tall Contest", "Key Forward FF leaps against defender D to bring the ball cleanly to ground front-and-centre."],
      ["Crumb Swoop", "Small Forward Cr accelerates low through the front-and-square arc and gathers one-touch."],
      ["Pocket Finish", "Cr disposes quickly or finishes cleanly around the body toward goal."]
    ],
    diagram: {
      surface: "aussie",
      fieldView: "half",
      dimensions: { lengthM: 60, widthM: 45, fieldView: "half", showDimensionLines: true },
      contestCircle: { x: 620, y: 260, r: 55, color: "#F59E0B", label: "HOT SPOT" },
      players: [
        { label: "M", x: 250, y: 315 },
        { label: "FF", x: 600, y: 245 },
        { label: "D", x: 645, y: 245, kind: "opp" },
        { label: "Cr", x: 540, y: 345 },
        { label: "FP", x: 690, y: 165 }
      ],
      cones: [{ x: 250, y: 345 }, { x: 530, y: 375 }],
      arrows: [
        { path: "M 272 302 C 410 215, 520 205, 610 248", color: "#F59E0B", dash: "10 6" },
        { path: "M 550 330 C 575 305, 595 285, 612 270", color: "#38BDF8", dash: "7 5" },
        { path: "M 622 268 L 785 258", color: "#34D399", dash: "8 6" }
      ],
      ballPositions: [
        { x: 250, y: 315 },
        { x: 615, y: 255 },
        { x: 585, y: 295 },
        { x: 780, y: 258 }
      ]
    }
  },
  {
    id: "first-step-chase-evasion",
    title: "Reactive Evasion & 5m Chase Pressure",
    cat: "Speed & Agility",
    mins: 12,
    players: "8–16 players (2 lanes)",
    overview: "Translates skater bounds and 45° sprint acceleration into football evasion: ball carrier attacks a narrow gate while a chasing defender closes across the angle to force disposal or lay a touch.",
    coachingNote: "Low shin angles on the plant foot (matching Session C Skater Cuts) generate sharp side-step separation without knee valgus — head stays still, sell the hip.",
    drillType: "standard",
    focusPoints: [
      "Commit defender squarely before snapping a crisp lateral step",
      "Chaser keeps inside hip shoulder-square and closes with fast steps",
      "45° forward drive out of every cut into open exit gate",
      "Rest 35–45s between sprints to preserve maximum speed"
    ],
    equipment: ["4 Footballs", "10 Cones"],
    steps: [
      ["Trigger Sprint", "On coach call, carrier A bursts out of the start gate while chaser D sprints on the parallel line."],
      ["Evasion Plant & Cut", "A attacks the central cone, plants outside foot firmly (no knee cave), and cuts past D."],
      ["Chase & Corral", "D drops hips, adjusts angle smoothly, and attempts a two-hand touch before the 15m exit line."],
      ["Release Pass", "Once clear, A hits support teammate B cleanly on the chest before walking back to recover."]
    ],
    diagram: {
      surface: "aussie",
      fieldView: "grid",
      dimensions: { lengthM: 28, widthM: 18, fieldView: "grid", showDimensionLines: true },
      zones: [{ x: 350, y: 150, width: 220, height: 220, label: "EVASION BOX" }],
      players: [
        { label: "A", x: 180, y: 260 },
        { label: "D", x: 430, y: 195, kind: "opp" },
        { label: "B", x: 740, y: 315 },
        { label: "C", x: 450, y: 85, kind: "coach" }
      ],
      cones: [
        { x: 180, y: 210 }, { x: 180, y: 310 }, { x: 450, y: 260 }, { x: 740, y: 210 }, { x: 740, y: 360 }
      ],
      arrows: [
        { path: "M 205 260 C 310 260, 390 250, 440 275", color: "#38BDF8", dash: "8 6" },
        { path: "M 455 280 C 540 315, 640 325, 720 318", color: "#34D399", dash: "8 6" },
        { path: "M 430 210 L 455 270", color: "#EF4444", dash: "5 5" }
      ],
      ballPositions: [
        { x: 180, y: 260 },
        { x: 445, y: 278 },
        { x: 590, y: 312 },
        { x: 740, y: 315 }
      ]
    }
  },
  {
    id: "three-player-weave-shepherd",
    title: "Three-Player Weave & Shepherd Chain",
    cat: "Handball",
    mins: 10,
    players: "Groups of 3–9",
    overview: "Builds the automatic team habit of protecting the ball carrier immediately after giving a handball — weaving behind the receiver to lay a legal protective shepherd.",
    coachingNote: "Never admire your own handball. Give the ball to space in front of your teammate, then run straight behind their hip with arms out to create time.",
    drillType: "standard",
    focusPoints: [
      "Give and immediately wrap behind the receiver's running line",
      "Soft leading handballs out in front so receiver never breaks stride",
      "Loud 'SHEPHERD LEFT / RIGHT' communication at full pace",
      "Finish cleanly with a weighted 25m pass to end station"
    ],
    equipment: ["3 Footballs", "4 Cones"],
    steps: [
      ["Middle Launch (A → B)", "Centre player A drives forward and fires a soft leading handball out wide to B."],
      ["Wrap & Shepherd", "A sprints behind B's hips to block token pressure while B weaves diagonally across."],
      ["Cross-Over Give (B → C)", "B hits C accelerating through the opposite corridor, then wraps behind C."],
      ["Finish & Reset (C → A2)", "C balances for two steps and delivers cleanly to end station A2 to start the return wave."]
    ],
    diagram: {
      surface: "aussie",
      fieldView: "centre_square",
      dimensions: { lengthM: 35, widthM: 25, fieldView: "centre_square", showDimensionLines: true },
      players: [
        { label: "A", x: 190, y: 260 },
        { label: "B", x: 380, y: 155 },
        { label: "C", x: 540, y: 365 },
        { label: "A2", x: 740, y: 260 }
      ],
      cones: [{ x: 190, y: 120 }, { x: 190, y: 400 }, { x: 740, y: 120 }, { x: 740, y: 400 }],
      arrows: [
        { path: "M 210 250 C 275 215, 325 185, 365 165", color: "#F59E0B", dash: "8 6" },
        { path: "M 400 175 C 455 235, 495 295, 525 348", color: "#34D399", dash: "8 6" },
        { path: "M 560 355 C 625 320, 675 290, 725 268", color: "#38BDF8", dash: "8 6" },
        { path: "M 205 270 C 280 285, 345 235, 385 180", color: "#A855F7", dash: "4 6" }
      ],
      ballPositions: [
        { x: 190, y: 260 },
        { x: 380, y: 155 },
        { x: 540, y: 365 },
        { x: 740, y: 260 }
      ]
    }
  },
  {
    id: "afl-hashtag-kicking-grid",
    title: "Hashtag (#) Dual-Square Kicking Flow",
    cat: "Kicking",
    mins: 15,
    players: "8–16 players (2 squares)",
    overview: "Twin connected kicking squares forming a hashtag (#) pattern where players kick on the lead, follow their kick to the next corner, and keep 2–3 balls moving simultaneously.",
    coachingNote: "Receivers must sprint 4m off their cone to meet the ball out in front — never wait flat-footed on the marker.",
    drillType: "standard",
    focusPoints: [
      "Square hips cleanly toward target before dropping the ball",
      "Kick low, spinning drop punts to leading hands",
      "Follow your kick at ¾ pace to keep the station moving",
      "Introduce 2nd football once Square 1 & 2 flow cleanly"
    ],
    equipment: ["3 Footballs", "8 Cones"],
    steps: [
      ["Square 1 Open (A → B)", "Player A hits leading Player B along the top lane and follows their kick to B's line."],
      ["Turn & Drive (B → D)", "B wheels left cleanly and drives a crisp pass down the corridor to D."],
      ["Across & Return (D → C → A)", "D hits C across the middle, and C completes the square back to A."],
      ["Dual-Ball Sync (E–H)", "Square 2 mirrors Square 1 simultaneously, creating high awareness in central traffic."]
    ],
    diagram: {
      surface: "aussie",
      fieldView: "centre_square",
      dimensions: { lengthM: 45, widthM: 45, fieldView: "centre_square", showDimensionLines: true },
      zones: [
        { x: 260, y: 75, width: 380, height: 150, label: "SQUARE 1" },
        { x: 260, y: 295, width: 380, height: 150, label: "SQUARE 2" }
      ],
      cones: [
        { x: 260, y: 75 }, { x: 640, y: 75 }, { x: 260, y: 225 }, { x: 640, y: 225 },
        { x: 260, y: 295 }, { x: 640, y: 295 }, { x: 260, y: 445 }, { x: 640, y: 445 }
      ],
      players: [
        { label: "A", x: 260, y: 75 },
        { label: "B", x: 640, y: 75 },
        { label: "C", x: 260, y: 225 },
        { label: "D", x: 640, y: 225 },
        { label: "E", x: 260, y: 295 },
        { label: "F", x: 640, y: 295 },
        { label: "G", x: 260, y: 445 },
        { label: "H", x: 640, y: 445 }
      ],
      arrows: [
        { path: "M 285 75 L 615 75", color: "#34D399", dash: "9 6" },
        { path: "M 640 95 L 640 205", color: "#34D399", dash: "9 6" },
        { path: "M 615 225 L 285 225", color: "#34D399", dash: "9 6" },
        { path: "M 260 205 L 260 95", color: "#34D399", dash: "9 6" },
        { path: "M 285 295 L 615 295", color: "#38BDF8", dash: "9 6" },
        { path: "M 640 315 L 640 425", color: "#38BDF8", dash: "9 6" },
        { path: "M 615 445 L 285 445", color: "#38BDF8", dash: "9 6" },
        { path: "M 260 425 L 260 315", color: "#38BDF8", dash: "9 6" }
      ],
      ballPositions: [
        { x: 260, y: 75 },
        { x: 640, y: 75 },
        { x: 640, y: 225 },
        { x: 260, y: 225 }
      ]
    }
  },
  {
    id: "lead-45-kick-to-space",
    title: "45° Angled Lead & Kick to Advantage",
    cat: "Kicking",
    mins: 12,
    players: "8–16 players (Pairs)",
    overview: "Trains kickers to judge a teammate's running speed and drop the ball into space ahead of a sharp 45° lead rather than kicking at the player's body.",
    coachingNote: "Aim 3–4 metres in front of the leading player's eyes so they catch at full sprint without breaking stride — defenders cannot spoil space in front.",
    drillType: "standard",
    focusPoints: [
      "Sharp push-off plant step at 45° to create separation",
      "Kick out in front so receiver runs onto the ball at pace",
      "Alternate left and right-side leads every set",
      "Include token trailing defender after 4 mins"
    ],
    equipment: ["4 Footballs", "6 Cones"],
    steps: [
      ["Initial Check & 45° Break", "Forward B checks toward goal then explodes 45° toward the open pocket cone."],
      ["Weighted Pass to Space", "Carrier A sights the sprint lane and drives a low flat drop punt out in front of B."],
      ["Mark & Wheel Inside", "B marks on the chest/hands at pace and immediately wheels toward middle target C."],
      ["Continue Loop", "B hits C cleanly, then rotates across to the opposite kicking line."]
    ],
    diagram: {
      surface: "aussie",
      fieldView: "half",
      dimensions: { lengthM: 55, widthM: 40, fieldView: "half", showDimensionLines: true },
      players: [
        { label: "A", x: 190, y: 360 },
        { label: "B", x: 430, y: 265 },
        { label: "D", x: 475, y: 285, kind: "opp" },
        { label: "C", x: 650, y: 155 }
      ],
      cones: [{ x: 430, y: 265 }, { x: 525, y: 165 }, { x: 650, y: 155 }],
      arrows: [
        { path: "M 435 250 L 520 175", color: "#38BDF8", dash: "6 5" },
        { path: "M 215 348 C 330 275, 435 215, 515 172", color: "#F59E0B", dash: "9 6" },
        { path: "M 535 168 L 635 156", color: "#34D399", dash: "8 6" }
      ],
      ballPositions: [
        { x: 190, y: 360 },
        { x: 385, y: 245 },
        { x: 520, y: 170 },
        { x: 650, y: 155 }
      ]
    }
  },
  {
    id: "centre-bounce-clearance-4v4",
    title: "Centre Bounce Tap & Stoppage Exit",
    cat: "Contested Ball",
    mins: 15,
    players: "10–14 players (4v4 + Wings)",
    overview: "Structured 4v4 centre-square clearance drill teaching rucks to hit pre-called zones while midfielders set depth, sweep the back edge, and exit cleanly to leading half-forwards.",
    coachingNote: "Hold space until the ball leaves the coach's hand — don't crowd the drop zone. One midfielder hunts the tap, one protects defensive side, one sweeps outside.",
    drillType: "standard",
    focusPoints: [
      "Clear ruck-to-rover call before the ball goes up",
      "Rovers accelerate through the tap rather than waiting stationary",
      "First-give handball outside to break the pressure ring",
      "Clean forward entry kick to leading target HF"
    ],
    equipment: ["6 Footballs", "4 Centre Square Cones", "Contrast Bibs"],
    steps: [
      ["Coach Bounce / Throw-Up", "Rucks R and OppR contest centrally while M1/M2 hold staggered depth around the 10m circle."],
      ["Tap to Sweep Lane", "R guides the tap cleanly down into M1's burst path."],
      ["Inside-Out Release", "M1 absorbs contact and fires an immediate handball out wide to outside runner W."],
      ["Forward 50 Entry", "W sprints clear of the square and hits leading forward HF cleanly."]
    ],
    diagram: {
      surface: "aussie",
      fieldView: "centre_square",
      dimensions: { lengthM: 50, widthM: 50, fieldView: "centre_square", showDimensionLines: true },
      contestCircle: { x: 450, y: 260, r: 58, color: "#38BDF8", label: "BOUNCE" },
      players: [
        { label: "C", x: 450, y: 140, kind: "coach" },
        { label: "R", x: 430, y: 260 },
        { label: "OppR", x: 472, y: 260, kind: "opp" },
        { label: "M1", x: 375, y: 345 },
        { label: "M2", x: 525, y: 335, kind: "opp" },
        { label: "W", x: 645, y: 310 },
        { label: "HF", x: 765, y: 195 }
      ],
      arrows: [
        { path: "M 430 275 L 390 330", color: "#F59E0B", dash: "7 5" },
        { path: "M 400 345 C 485 355, 565 340, 628 315", color: "#34D399", dash: "8 6" },
        { path: "M 662 295 L 752 210", color: "#38BDF8", dash: "9 6" }
      ],
      ballPositions: [
        { x: 450, y: 260 },
        { x: 382, y: 340 },
        { x: 645, y: 310 },
        { x: 765, y: 195 }
      ]
    }
  },
  {
    id: "crumbing-triangle-chaos",
    title: "Chaos Ground-Ball Triangle",
    cat: "Contested Ball",
    mins: 12,
    players: "Groups of 5–6",
    overview: "High-intensity 15m triangle forcing clean one-touch ground ball pick-ups and immediate pressure handballs with low hip posture and loud communication.",
    coachingNote: "Sink through the hips (like our Goblet Squat depth) rather than bending from the lower back — keep two hands hovering low over the bounce and release immediately.",
    drillType: "standard",
    focusPoints: [
      "Low athletic hip stance — eyes behind the ball on pickup",
      "Soft hands absorb awkward Sherrin bounces",
      "Instant 1-step release handball to outside triangle runner",
      "Rotate inside attacker/defender every 45 seconds"
    ],
    equipment: ["3 Footballs", "3 Cones"],
    steps: [
      ["Erratic Roll In", "Top feeder B rolls a spinning loose ball into the central contest triangle."],
      ["1v1 Low Pickup", "Attacker A beats Defender D by getting low through hips and securing clean possession."],
      ["Instant Release", "A immediately handballs out to moving wing E or F without getting wrapped up."],
      ["Continuous Feed", "E returns a crisp ball back to B as the next rep fires in."]
    ],
    diagram: {
      surface: "aussie",
      fieldView: "grid",
      dimensions: { lengthM: 20, widthM: 20, fieldView: "grid", showDimensionLines: true },
      zones: [{ x: 300, y: 110, width: 300, height: 300, label: "15m CRUMB ZONE" }],
      cones: [{ x: 450, y: 110 }, { x: 295, y: 405 }, { x: 605, y: 405 }],
      players: [
        { label: "B", x: 450, y: 115 },
        { label: "E", x: 295, y: 400 },
        { label: "F", x: 605, y: 400 },
        { label: "A", x: 425, y: 295 },
        { label: "D", x: 485, y: 295, kind: "opp" }
      ],
      arrows: [
        { path: "M 450 135 L 440 275", color: "#EF4444", dash: "4 5" },
        { path: "M 415 310 L 315 385", color: "#F59E0B", dash: "8 6" },
        { path: "M 320 400 L 580 400", color: "#34D399", dash: "8 6" }
      ],
      ballPositions: [
        { x: 450, y: 115 },
        { x: 440, y: 280 },
        { x: 295, y: 400 },
        { x: 605, y: 400 }
      ]
    }
  },
  {
    id: "switch-fat-side-rebound",
    title: "Defensive 50 Exit & Fat-Side Switch",
    cat: "Decision Making",
    mins: 15,
    players: "10–16 players",
    overview: "When one boundary flank is locked down, players learn to hit a calm backwards/lateral switch across half-back to unleash unguarded overlap runners down the open 'fat side'.",
    coachingNote: "Switch quickly with low flat kicks or backwards handballs — never float high lobs across defensive 50 where interceptors can read the flight.",
    drillType: "standard",
    focusPoints: [
      "Back-pocket carrier scans inside first before forcing down the line",
      "Fast 1-2 lateral switch past defensive zone Opp1 & Opp2",
      "Far wing E times sprint down the open boundary lane",
      "Finish with an inside-50 forward target pass"
    ],
    equipment: ["4 Footballs", "6 Cones", "Contrast Bibs"],
    steps: [
      ["Boundary Hold & Scan", "Defender A wins possession deep on the boundary while Opp1 locks down the line."],
      ["Backdoor / Lateral Switch", "A switches calmly inside to pivot B who immediately shifts play to CHB C."],
      ["Break the Fat Side", "C delivers a flat diagonal pass out to wide wing W running unopposed."],
      ["Attack Downfield", "W carries 15m at pace and hits forward F inside 50."]
    ],
    diagram: {
      surface: "aussie",
      fieldView: "full",
      dimensions: { lengthM: 110, widthM: 80, fieldView: "full", showDimensionLines: true },
      players: [
        { label: "A", x: 165, y: 150 },
        { label: "Opp1", x: 245, y: 120, kind: "opp" },
        { label: "B", x: 245, y: 270 },
        { label: "C", x: 350, y: 375 },
        { label: "Opp2", x: 430, y: 260, kind: "opp" },
        { label: "W", x: 545, y: 420 },
        { label: "F", x: 755, y: 315 }
      ],
      arrows: [
        { path: "M 180 165 L 235 255", color: "#F59E0B", dash: "8 6" },
        { path: "M 265 285 L 335 360", color: "#38BDF8", dash: "8 6" },
        { path: "M 370 385 C 430 410, 485 420, 525 420", color: "#34D399", dash: "8 6" },
        { path: "M 565 408 C 630 375, 685 350, 740 325", color: "#F59E0B", dash: "9 6" }
      ],
      ballPositions: [
        { x: 165, y: 150 },
        { x: 245, y: 270 },
        { x: 350, y: 375 },
        { x: 545, y: 420 }
      ]
    }
  },
  {
    id: "draw-and-give-overload",
    title: "3v2 Overload: Draw & Give Lane",
    cat: "Decision Making",
    mins: 12,
    players: "Groups of 5",
    overview: "Trains ball carriers to run straight at an overloaded defender to fix their feet before firing a clean handball to the free overlap teammate.",
    coachingNote: "Run straight at the defender's outside shoulder so they MUST commit. If you dish too early, the defender slides across and covers both options.",
    drillType: "standard",
    focusPoints: [
      "Commit the defender by carrying directly toward them at pace",
      "Support runners hold 4m width — never drift into the same tackle",
      "Look at the receiver only at the moment of release",
      "Swap attackers and defenders every 3 reps"
    ],
    equipment: ["4 Footballs", "6 Cones"],
    steps: [
      ["Attack the Lane", "Middle carrier A bursts straight toward defender D1 with flankers B and C wide."],
      ["Fix the Defender", "A draws D1 into committing a step forward before releasing laterally."],
      ["Commit & Give", "A fires a sharp chest-height handball to open teammate C on the wide side of D2."],
      ["Clear Through Gate", "C accelerates smoothly through the exit gate and kicks long to restart."]
    ],
    diagram: {
      surface: "aussie",
      fieldView: "centre_square",
      dimensions: { lengthM: 35, widthM: 25, fieldView: "centre_square", showDimensionLines: true },
      zones: [{ x: 200, y: 120, width: 500, height: 280, label: "3v2 CORRIDOR" }],
      players: [
        { label: "A", x: 220, y: 260 },
        { label: "B", x: 220, y: 155 },
        { label: "C", x: 220, y: 365 },
        { label: "D1", x: 460, y: 240, kind: "opp" },
        { label: "D2", x: 560, y: 300, kind: "opp" }
      ],
      arrows: [
        { path: "M 245 260 L 420 250", color: "#38BDF8", dash: "8 6" },
        { path: "M 420 255 C 455 315, 505 360, 625 365", color: "#F59E0B", dash: "8 6" },
        { path: "M 245 365 L 650 365", color: "#34D399", dash: "7 5" }
      ],
      ballPositions: [
        { x: 220, y: 260 },
        { x: 410, y: 252 },
        { x: 530, y: 360 },
        { x: 650, y: 365 }
      ]
    }
  },
  {
    id: "circle-work-reflex-kick",
    title: "Circle Work: Reflex Lead & Hit-Up",
    cat: "Kicking",
    mins: 10,
    players: "7–11 players (Outside ring + Middle)",
    overview: "High-speed reaction kicking drill where a central player leads sharply to mark off the outer ring, then spins quickly onto the opposite foot or body side to hit another perimeter teammate.",
    coachingNote: "Swap the middle player every 45 seconds so every rep stays explosive — outer ring players present two hands early and call loudly.",
    drillType: "standard",
    focusPoints: [
      "Sharp 3-step deceleration before hitting chest/hands mark",
      "Fast 180° balance turn on balls of feet",
      "Crisp 15–20m kicks to space ahead of outer circle",
      "Encourage non-dominant foot reps on every second turn"
    ],
    equipment: ["3 Footballs", "8 Cones"],
    steps: [
      ["Lead to Edge", "Middle player M accelerates sharply toward outer station 7."],
      ["Mark & Balance", "Station 7 hits M on the lead; M secures cleanly and scans opposite side."],
      ["Turn & Deliver", "M wheels sharply and hits outer station 2 presenting hands early."],
      ["Continuous Cycle", "M immediately sprints back through centre toward station 4 for the next ball."]
    ],
    diagram: {
      surface: "aussie",
      fieldView: "centre_square",
      dimensions: { lengthM: 40, widthM: 40, fieldView: "centre_square", showDimensionLines: true },
      players: [
        { label: "1", x: 660, y: 260 },
        { label: "2", x: 595, y: 385 },
        { label: "3", x: 450, y: 435 },
        { label: "4", x: 305, y: 385 },
        { label: "5", x: 240, y: 260 },
        { label: "6", x: 305, y: 135 },
        { label: "7", x: 450, y: 85 },
        { label: "8", x: 595, y: 135 },
        { label: "M", x: 450, y: 260 }
      ],
      arrows: [
        { path: "M 450 105 L 450 240", color: "#F59E0B", dash: "8 6" },
        { path: "M 465 275 L 580 370", color: "#34D399", dash: "8 6" },
        { path: "M 435 275 L 320 370", color: "#38BDF8", dash: "6 6" }
      ],
      ballPositions: [
        { x: 450, y: 85 },
        { x: 450, y: 260 },
        { x: 595, y: 385 },
        { x: 305, y: 385 }
      ]
    }
  },
  {
    id: "wave-transition-end-to-end",
    title: "Full-Ground Wave Transition",
    cat: "Game Sense",
    mins: 15,
    players: "14–22 players (Full squad)",
    overview: "Squad attacks end-to-end in waves of 6–8, finishes with a shot at goal, then instantly sprints back to organize a defensive press when the coach releases a rebound ball.",
    coachingNote: "Demands repeat-sprint courage and immediate defensive communication ('LOCK DOWN THE CORRIDOR!') the second the shot leaves the boot.",
    drillType: "standard",
    focusPoints: [
      "Spread width rapidly on attack to stretch defensive lines",
      "Finish inside 50 cleanly on the run",
      "Immediate sprint-back transition after shot — zero jogging",
      "Protect the central corridor first when defending"
    ],
    equipment: ["6 Footballs", "4 Wing Cones"],
    steps: [
      ["Offensive Wave Launch", "Backline starts rapid ball movement up the corridor through midfielders M1 & M2."],
      ["Forward Entry & Shot", "M2 hits leading forward F who snaps a set/running shot at the right-hand goal."],
      ["Coach Rebound Trigger", "Coach C immediately fires a fresh ball at the far end to trigger defensive transition."],
      ["Sprint-Back Defensive Wall", "The entire squad sprints back across the centre square to form a defensive press."]
    ],
    diagram: {
      surface: "aussie",
      fieldView: "full",
      dimensions: { lengthM: 140, widthM: 95, fieldView: "full", showDimensionLines: true },
      players: [
        { label: "C", x: 450, y: 75, kind: "coach" },
        { label: "B", x: 165, y: 260 },
        { label: "M1", x: 380, y: 190 },
        { label: "M2", x: 540, y: 265 },
        { label: "F", x: 745, y: 245 },
        { label: "Def", x: 645, y: 315, kind: "opp" }
      ],
      arrows: [
        { path: "M 185 248 C 260 215, 315 200, 365 192", color: "#F59E0B", dash: "9 6" },
        { path: "M 400 198 C 460 225, 495 245, 525 258", color: "#34D399", dash: "9 6" },
        { path: "M 560 262 L 728 248", color: "#38BDF8", dash: "9 6" },
        { path: "M 730 305 C 580 355, 360 355, 195 305", color: "#EF4444", dash: "8 6" }
      ],
      ballPositions: [
        { x: 165, y: 260 },
        { x: 380, y: 190 },
        { x: 540, y: 265 },
        { x: 745, y: 245 }
      ]
    }
  },
  {
    id: "numbers-advantage-goal",
    title: "Small-Sided Numbers & Scoring Zone",
    cat: "Game Sense",
    mins: 15,
    players: "12–18 players (2v1 to 4v3)",
    overview: "Coach calls dynamic attacker-vs-defender numbers (2v1, 3v2, 4v3) entering a live Forward-50 corridor so players learn to spot and exploit numerical advantages under match speed.",
    coachingNote: "Attackers push width immediately to stretch defenders; defenders delay and force play toward the boundary line until help recovers.",
    drillType: "standard",
    focusPoints: [
      "Immediate width spread upon coach's number call",
      "Draw the nearest defender cleanly before releasing overlap",
      "Keep calm inside 50 to pick the highest-percentage target",
      "Defenders communicate 'MINE / YOURS' loudly"
    ],
    equipment: ["6 Footballs", "4 Boundary Cones", "Contrast Bibs"],
    steps: [
      ["Coach Calls Numbers (e.g. 3v2)", "Coach shouts '3v2 GO!' and feeds ball to lead attacker A1 outside 50."],
      ["Spread & Overlap", "A2 and A3 sprint into opposite lanes while defenders D1 & D2 protect the corridor."],
      ["Exploit Free Number", "A1 draws D1, dishes to A2, who finds wide pocket A3 sneaking goal-side."],
      ["Shot & Reset", "A3 finishes on goal, groups clear the zone immediately, and next call fires in."]
    ],
    diagram: {
      surface: "aussie",
      fieldView: "half",
      dimensions: { lengthM: 65, widthM: 50, fieldView: "half", showDimensionLines: true },
      zones: [{ x: 180, y: 95, width: 520, height: 330, label: "NUMBERS PLAY ZONE" }],
      players: [
        { label: "C", x: 130, y: 260, kind: "coach" },
        { label: "A1", x: 255, y: 260 },
        { label: "A2", x: 345, y: 165 },
        { label: "A3", x: 485, y: 355 },
        { label: "D1", x: 495, y: 230, kind: "opp" },
        { label: "D2", x: 615, y: 295, kind: "opp" }
      ],
      arrows: [
        { path: "M 275 250 L 330 180", color: "#F59E0B", dash: "8 6" },
        { path: "M 365 178 C 415 245, 445 305, 475 342", color: "#38BDF8", dash: "8 6" },
        { path: "M 505 345 C 610 315, 700 285, 775 262", color: "#34D399", dash: "9 6" }
      ],
      ballPositions: [
        { x: 255, y: 260 },
        { x: 345, y: 165 },
        { x: 485, y: 355 },
        { x: 775, y: 262 }
      ]
    }
  },
  ...AFL_SPEED_DEFAULT_DRILLS,
  ...SOLO_DEFAULT_DRILLS
];

export const DEFAULT_GROWTH_RECORDS: SkillAssessment[] = [
  {
    id: 'g1',
    playerId: 'p1',
    date: '2025-02-15',
    seasonLabel: '2025 Start of Season',
    timeTrial2km: '09:12',
    yoyoLevel: '14.2',
    sprint20m: '3.62s',
    fitnessRating: 6,
    preferredFoot: 'Right',
    kickDistanceMeters: 28,
    kickAccuracyRating: 6,
    oppositeFootRating: 4,
    handballRating: 7,
    markingRating: 6,
    tacklingRating: 7,
    gameSenseRating: 7,
    developmentGoals: 'Build kicking penetration over 30m and develop left foot confidence.',
    coachNotes: 'Alex showed great enthusiasm at initial testing. Needs work on kicking through the ball.'
  },
  {
    id: 'g2',
    playerId: 'p1',
    date: '2026-02-10',
    seasonLabel: '2026 Pre-Season',
    timeTrial2km: '08:25',
    yoyoLevel: '15.8',
    sprint20m: '3.42s',
    fitnessRating: 8,
    preferredFoot: 'Right',
    kickDistanceMeters: 36,
    kickAccuracyRating: 8,
    oppositeFootRating: 7,
    handballRating: 8,
    markingRating: 7,
    tacklingRating: 8,
    gameSenseRating: 9,
    developmentGoals: 'Maintain high aerobic base and lead mid-rotation inside 50 entries.',
    coachNotes: 'Massive year-on-year growth! Opposite foot kicking improved tremendously. Time trial down by 47s!'
  },
  {
    id: 'g3',
    playerId: 'p2',
    date: '2025-02-15',
    seasonLabel: '2025 Start of Season',
    timeTrial2km: '09:45',
    yoyoLevel: '13.5',
    sprint20m: '3.55s',
    fitnessRating: 5,
    preferredFoot: 'Right',
    kickDistanceMeters: 30,
    kickAccuracyRating: 7,
    oppositeFootRating: 3,
    handballRating: 6,
    markingRating: 8,
    tacklingRating: 5,
    gameSenseRating: 6,
    developmentGoals: 'Improve repeat sprint ability and forward press defensive tackling.',
    coachNotes: 'Strong aerial hands. Needs off-season conditioning for running games.'
  },
  {
    id: 'g4',
    playerId: 'p2',
    date: '2026-02-10',
    seasonLabel: '2026 Pre-Season',
    timeTrial2km: '08:50',
    yoyoLevel: '15.1',
    sprint20m: '3.38s',
    fitnessRating: 8,
    preferredFoot: 'Right',
    kickDistanceMeters: 38,
    kickAccuracyRating: 8,
    oppositeFootRating: 6,
    handballRating: 8,
    markingRating: 9,
    tacklingRating: 7,
    gameSenseRating: 8,
    developmentGoals: 'Focus on set shot routine consistency under fatigue.',
    coachNotes: 'Outstanding progress in fitness and kicking power (+8m distance gain).'
  },
  {
    id: 'g5',
    playerId: 'p3',
    date: '2025-02-15',
    seasonLabel: '2025 Start of Season',
    timeTrial2km: '08:50',
    yoyoLevel: '14.8',
    sprint20m: '3.48s',
    fitnessRating: 7,
    preferredFoot: 'Left',
    kickDistanceMeters: 32,
    kickAccuracyRating: 7,
    oppositeFootRating: 4,
    handballRating: 7,
    markingRating: 7,
    tacklingRating: 8,
    gameSenseRating: 7,
    developmentGoals: 'Develop right foot kick for defensive exits under pressure.',
    coachNotes: 'Solid defensive Reader. Work on right side clearance option.'
  },
  {
    id: 'g6',
    playerId: 'p3',
    date: '2026-02-10',
    seasonLabel: '2026 Pre-Season',
    timeTrial2km: '08:15',
    yoyoLevel: '16.2',
    sprint20m: '3.35s',
    fitnessRating: 9,
    preferredFoot: 'Left',
    kickDistanceMeters: 40,
    kickAccuracyRating: 9,
    oppositeFootRating: 7,
    handballRating: 9,
    markingRating: 8,
    tacklingRating: 9,
    gameSenseRating: 9,
    developmentGoals: 'Key defensive pillar - organize back 6 zone positioning.',
    coachNotes: 'Top 2km time trial in squad. Right foot now very reliable under heat.'
  }
];

export const DEMO_TEAM_SAMPLE_GROWTH_RECORDS: SkillAssessment[] = [
  {
    id: 'demo-g1-a',
    playerId: 'dp1',
    date: '2025-11-12',
    seasonLabel: '2025 Post-Season Baseline',
    gender: 'Female',
    ageGroup: 'U16',
    timeTrial2km: '08:45',
    yoyoLevel: '15.2',
    sprint20m: '3.42s',
    agilityTime: '8.80s',
    standingVerticalCm: 48,
    fitnessRating: 7,
    preferredFoot: 'Right',
    kickDistanceMeters: 32,
    kickAccuracyRating: 7,
    oppositeFootRating: 5,
    handballRating: 8,
    markingRating: 7,
    tacklingRating: 8,
    gameSenseRating: 8,
    overallInterchangeIqScore: 3.8,
    overallRatingBadge: 'Advanced',
    developmentGoals: 'Build opposite foot kicking power and repeat sprint endurance.',
    coachNotes: 'Captain set the benchmark early in pre-season.'
  },
  {
    id: 'demo-g1-b',
    playerId: 'dp1',
    date: '2026-02-15',
    seasonLabel: '2026 Pre-Season Benchmark',
    gender: 'Female',
    ageGroup: 'U16',
    timeTrial2km: '08:12',
    yoyoLevel: '16.5',
    sprint20m: '3.28s',
    agilityTime: '8.45s',
    standingVerticalCm: 53,
    fitnessRating: 9,
    preferredFoot: 'Right',
    kickDistanceMeters: 38,
    kickAccuracyRating: 9,
    oppositeFootRating: 7,
    handballRating: 9,
    markingRating: 8,
    tacklingRating: 9,
    gameSenseRating: 9,
    overallInterchangeIqScore: 4.6,
    overallRatingBadge: 'Elite',
    developmentGoals: 'Lead midfield stoppage setup and maintain elite work rate.',
    coachNotes: 'Massive YoY gains! Sprint down by 0.14s, 2km time trial improved by 33s.'
  },
  {
    id: 'demo-g2-a',
    playerId: 'dp2',
    date: '2025-11-12',
    seasonLabel: '2025 Post-Season Baseline',
    gender: 'Female',
    ageGroup: 'U16',
    timeTrial2km: '09:20',
    yoyoLevel: '14.0',
    sprint20m: '3.55s',
    agilityTime: '9.10s',
    standingVerticalCm: 45,
    fitnessRating: 6,
    preferredFoot: 'Right',
    kickDistanceMeters: 34,
    kickAccuracyRating: 7,
    oppositeFootRating: 4,
    handballRating: 7,
    markingRating: 8,
    tacklingRating: 6,
    gameSenseRating: 7,
    overallInterchangeIqScore: 3.3,
    overallRatingBadge: 'Developing',
    developmentGoals: 'Improve aerial jump timing and forward pressure tackling.',
    coachNotes: 'Natural forward line instincts. Focus on aerobic base.'
  },
  {
    id: 'demo-g2-b',
    playerId: 'dp2',
    date: '2026-02-15',
    seasonLabel: '2026 Pre-Season Benchmark',
    gender: 'Female',
    ageGroup: 'U16',
    timeTrial2km: '08:35',
    yoyoLevel: '15.6',
    sprint20m: '3.36s',
    agilityTime: '8.65s',
    standingVerticalCm: 52,
    fitnessRating: 8,
    preferredFoot: 'Right',
    kickDistanceMeters: 42,
    kickAccuracyRating: 9,
    oppositeFootRating: 6,
    handballRating: 8,
    markingRating: 9,
    tacklingRating: 8,
    gameSenseRating: 8,
    overallInterchangeIqScore: 4.2,
    overallRatingBadge: 'Advanced',
    developmentGoals: 'Focus on set shot routine consistency under fatigue.',
    coachNotes: 'Gained +8m on kick distance! Strong overhead mark in pack situations.'
  },
  {
    id: 'demo-g3-a',
    playerId: 'dp3',
    date: '2025-11-12',
    seasonLabel: '2025 Post-Season Baseline',
    gender: 'Female',
    ageGroup: 'U16',
    timeTrial2km: '08:55',
    yoyoLevel: '14.8',
    sprint20m: '3.48s',
    agilityTime: '8.95s',
    standingVerticalCm: 46,
    fitnessRating: 7,
    preferredFoot: 'Left',
    kickDistanceMeters: 30,
    kickAccuracyRating: 7,
    oppositeFootRating: 4,
    handballRating: 8,
    markingRating: 8,
    tacklingRating: 8,
    gameSenseRating: 8,
    overallInterchangeIqScore: 3.6,
    overallRatingBadge: 'Advanced',
    developmentGoals: 'Enhance right foot exit kicking out of defense.',
    coachNotes: 'Vice Captain leadership in key defender line.'
  },
  {
    id: 'demo-g3-b',
    playerId: 'dp3',
    date: '2026-02-15',
    seasonLabel: '2026 Pre-Season Benchmark',
    gender: 'Female',
    ageGroup: 'U16',
    timeTrial2km: '08:18',
    yoyoLevel: '16.1',
    sprint20m: '3.32s',
    agilityTime: '8.50s',
    standingVerticalCm: 51,
    fitnessRating: 9,
    preferredFoot: 'Left',
    kickDistanceMeters: 37,
    kickAccuracyRating: 9,
    oppositeFootRating: 7,
    handballRating: 9,
    markingRating: 9,
    tacklingRating: 9,
    gameSenseRating: 9,
    overallInterchangeIqScore: 4.5,
    overallRatingBadge: 'Elite',
    developmentGoals: 'Direct backline zone shifts during transition.',
    coachNotes: 'Elite defensive rating. Right foot exit kick is now a weapon.'
  },
  {
    id: 'demo-g4-a',
    playerId: 'dp4',
    date: '2025-11-12',
    seasonLabel: '2025 Post-Season Baseline',
    gender: 'Female',
    ageGroup: 'U16',
    timeTrial2km: '08:30',
    yoyoLevel: '15.5',
    sprint20m: '3.38s',
    agilityTime: '8.70s',
    standingVerticalCm: 47,
    fitnessRating: 8,
    preferredFoot: 'Right',
    kickDistanceMeters: 31,
    kickAccuracyRating: 7,
    oppositeFootRating: 5,
    handballRating: 8,
    markingRating: 7,
    tacklingRating: 7,
    gameSenseRating: 8,
    overallInterchangeIqScore: 3.9,
    overallRatingBadge: 'Advanced',
    developmentGoals: 'Improve wing running patterns and defensive tracking.',
    coachNotes: 'Excellent natural speed on the wing.'
  },
  {
    id: 'demo-g4-b',
    playerId: 'dp4',
    date: '2026-02-15',
    seasonLabel: '2026 Pre-Season Benchmark',
    gender: 'Female',
    ageGroup: 'U16',
    timeTrial2km: '07:58',
    yoyoLevel: '17.0',
    sprint20m: '3.22s',
    agilityTime: '8.25s',
    standingVerticalCm: 54,
    fitnessRating: 10,
    preferredFoot: 'Right',
    kickDistanceMeters: 36,
    kickAccuracyRating: 8,
    oppositeFootRating: 7,
    handballRating: 9,
    markingRating: 8,
    tacklingRating: 8,
    gameSenseRating: 9,
    overallInterchangeIqScore: 4.7,
    overallRatingBadge: 'Elite',
    developmentGoals: 'Maintain top-level wing endurance and inside 50 delivery.',
    coachNotes: 'First player under 8 mins in 2km trial! Fastest 20m sprint in squad (3.22s).'
  },
  {
    id: 'demo-g7-a',
    playerId: 'dp7',
    date: '2025-11-12',
    seasonLabel: '2025 Post-Season Baseline',
    gender: 'Female',
    ageGroup: 'U16',
    timeTrial2km: '09:40',
    yoyoLevel: '13.8',
    sprint20m: '3.65s',
    agilityTime: '9.30s',
    standingVerticalCm: 52,
    fitnessRating: 6,
    preferredFoot: 'Right',
    kickDistanceMeters: 32,
    kickAccuracyRating: 6,
    oppositeFootRating: 4,
    handballRating: 7,
    markingRating: 8,
    tacklingRating: 7,
    gameSenseRating: 7,
    overallInterchangeIqScore: 3.4,
    overallRatingBadge: 'Developing',
    developmentGoals: 'Increase vertical jump reach and hitout direction targeting.',
    coachNotes: 'Tallest player on roster. High ceiling.'
  },
  {
    id: 'demo-g7-b',
    playerId: 'dp7',
    date: '2026-02-15',
    seasonLabel: '2026 Pre-Season Benchmark',
    gender: 'Female',
    ageGroup: 'U16',
    timeTrial2km: '08:48',
    yoyoLevel: '15.4',
    sprint20m: '3.45s',
    agilityTime: '8.80s',
    standingVerticalCm: 61,
    fitnessRating: 8,
    preferredFoot: 'Right',
    kickDistanceMeters: 38,
    kickAccuracyRating: 8,
    oppositeFootRating: 6,
    handballRating: 8,
    markingRating: 9,
    tacklingRating: 8,
    gameSenseRating: 8,
    overallInterchangeIqScore: 4.3,
    overallRatingBadge: 'Advanced',
    developmentGoals: 'Follow up hitouts as extra midfielder around stoppages.',
    coachNotes: 'Squad leader in vertical jump (61cm)! +9cm gain YoY.'
  }
];

// ---------------------------------------------------------------------------
// Demo Team sample dataset — seeds the sandbox "Demo Team" (isDemo: true)
// with a realistic 20-player squad, 3 completed games, a live match-day
// lineup, and 2 saved lineup templates, so new/Provisional users exploring
// the demo have something populated to look at instead of an empty squad.
// Scoped entirely to DEMO_TEAM_ID — never applied to any real team.
// ---------------------------------------------------------------------------

export const DEMO_TEAM_SAMPLE_PLAYERS: Player[] = [
  { id: 'dp1', name: 'Zoe Campbell', nick: '', number: '7', positions: ['MID'], primaryZone: 'MID', status: 'available', active: 1860, bench: 660, note: 'Captain', slotTimes: { 'C': 1200, 'ROV': 660 }, heightCm: 163, weightKg: 58, gender: 'Female', ageGroup: 'U16' },
  { id: 'dp2', name: 'Maddie Foster', nick: '', number: '12', positions: ['FWD'], primaryZone: 'FWD', status: 'available', active: 1560, bench: 900, note: '', slotTimes: { 'FF': 1560 }, heightCm: 156, weightKg: 50, gender: 'Female', ageGroup: 'U16' },
  { id: 'dp3', name: 'Priya Anand', nick: '', number: '18', positions: ['DEF'], primaryZone: 'DEF', status: 'available', active: 2100, bench: 480, note: 'Vice-Captain', slotTimes: { 'CHB': 1500, 'BP-L': 600 }, heightCm: 174, weightKg: 66, gender: 'Female', ageGroup: 'U16' },
  { id: 'dp4', name: 'Aisha Osei', nick: '', number: '22', positions: ['MID'], primaryZone: 'MID', status: 'available', active: 1740, bench: 780, note: '', slotTimes: { 'W-L': 1080, 'W-R': 660 }, heightCm: 165, weightKg: 59, gender: 'Female', ageGroup: 'U16' },
  { id: 'dp5', name: 'Charlotte Reyes', nick: 'Charlie', number: '31', positions: ['FWD'], primaryZone: 'FWD', status: 'available', active: 1440, bench: 1140, note: '', slotTimes: { 'CHF': 900, 'HF-L': 540 }, heightCm: 168, weightKg: 60, gender: 'Female', ageGroup: 'U16' },
  { id: 'dp6', name: 'Grace Thompson', nick: '', number: '44', positions: ['DEF'], primaryZone: 'DEF', status: 'available', active: 1980, bench: 540, note: '', slotTimes: { 'FB': 1500, 'BP-R': 480 }, heightCm: 176, weightKg: 68, gender: 'Female', ageGroup: 'U16' },
  { id: 'dp7', name: 'Willow Baxter', nick: '', number: '55', positions: ['RUCK'], primaryZone: 'RUCK', status: 'available', active: 2160, bench: 420, note: '', slotTimes: { 'R': 2160 }, heightCm: 181, weightKg: 72, gender: 'Female', ageGroup: 'U16' },
  { id: 'dp8', name: 'Talia Nguyen', nick: '', number: '5', positions: ['MID'], primaryZone: 'MID', status: 'injured', active: 600, bench: 300, note: 'Hamstring strain — reassess in 2 weeks', slotTimes: { 'C': 600 }, heightCm: 160, weightKg: 54, gender: 'Female', ageGroup: 'U16' },
  { id: 'dp9', name: 'Sienna Walsh', nick: '', number: '9', positions: ['FWD'], primaryZone: 'FWD', status: 'available', active: 1320, bench: 960, note: '', slotTimes: { 'FP-R': 1320 }, heightCm: 154, weightKg: 48, gender: 'Female', ageGroup: 'U16' },
  { id: 'dp10', name: 'Ruby Fitzgerald', nick: '', number: '14', positions: ['DEF'], primaryZone: 'DEF', status: 'available', active: 1620, bench: 720, note: '', slotTimes: { 'HB-L': 1020, 'BP-L': 600 }, heightCm: 162, weightKg: 56, gender: 'Female', ageGroup: 'U16' },
  { id: 'dp11', name: 'Isla McKenzie', nick: '', number: '23', positions: ['MID'], primaryZone: 'MID', status: 'available', active: 1500, bench: 900, note: '', slotTimes: { 'ROV': 900, 'RR': 600 }, heightCm: 158, weightKg: 52, gender: 'Female', ageGroup: 'U16' },
  { id: 'dp12', name: 'Ebony Carter', nick: '', number: '33', positions: ['FWD'], primaryZone: 'FWD', status: 'away', active: 0, bench: 0, note: 'Rep squad duty this round', heightCm: 159, weightKg: 53, gender: 'Female', ageGroup: 'U16' },
  { id: 'dp13', name: 'Freya Douglas', nick: '', number: '41', positions: ['DEF'], primaryZone: 'DEF', status: 'available', active: 1380, bench: 1020, note: '', slotTimes: { 'HB-R': 1380 }, heightCm: 166, weightKg: 58, gender: 'Female', ageGroup: 'U16' },
  { id: 'dp14', name: 'Amelia Novak', nick: '', number: '2', positions: ['MID'], primaryZone: 'MID', status: 'available', active: 1260, bench: 1140, note: '', slotTimes: { 'W-R': 1260 }, heightCm: 164, weightKg: 57, gender: 'Female', ageGroup: 'U16' },
  { id: 'dp15', name: 'Layla Simmons', nick: '', number: '16', positions: ['FWD'], primaryZone: 'FWD', status: 'available', active: 1140, bench: 1260, note: '', slotTimes: { 'FP-L': 1140 }, heightCm: 152, weightKg: 47, gender: 'Female', ageGroup: 'U16' },
  { id: 'dp16', name: 'Poppy Hendricks', nick: '', number: '27', positions: ['DEF'], primaryZone: 'DEF', status: 'injured', active: 420, bench: 300, note: 'Rolled ankle — team physio managing', slotTimes: { 'BP-R': 420 }, heightCm: 161, weightKg: 55, gender: 'Female', ageGroup: 'U16' },
  { id: 'dp17', name: 'Harriet Cole', nick: '', number: '36', positions: ['MID'], primaryZone: 'MID', status: 'available', active: 0, bench: 0, note: '', heightCm: 167, weightKg: 59, gender: 'Female', ageGroup: 'U16' },
  { id: 'dp18', name: 'Violet Marsh', nick: '', number: '49', positions: ['DEF'], primaryZone: 'DEF', status: 'available', active: 0, bench: 0, note: '', heightCm: 163, weightKg: 56, gender: 'Female', ageGroup: 'U16' },
  { id: 'dp19', name: 'Matilda Grant', nick: '', number: '60', positions: ['FWD'], primaryZone: 'FWD', status: 'available', active: 0, bench: 0, note: '', heightCm: 155, weightKg: 49, gender: 'Female', ageGroup: 'U16' },
  { id: 'dp20', name: 'Scarlett Boyd', nick: '', number: '71', positions: ['MID'], primaryZone: 'MID', status: 'available', active: 0, bench: 0, note: '', heightCm: 172, weightKg: 61, gender: 'Female', ageGroup: 'U16' },
];

// Best-18 match-day lineup used both as the "live" current lineup and as the
// basis for the first saved lineup template below.
export const DEMO_TEAM_SAMPLE_LINEUP: Record<string, string> = {
  LFP: 'dp15', FF: 'dp2', RFP: 'dp9',
  LHF: 'dp5', CHF: 'dp17', RHF: 'dp19',
  C: 'dp1', R: 'dp7',
  LW: 'dp4', RW: 'dp14',
  RR: 'dp11', ROV: 'dp8',
  LBF: 'dp13', CHB: 'dp3', RBF: 'dp18',
  LBP: 'dp10', FB: 'dp6', RBP: 'dp16',
};

export const DEMO_TEAM_SAMPLE_SAVED_LINEUPS: LineupTemplate[] = [
  {
    id: 'dl1',
    name: 'Round 3 Best 18',
    slots: {
      LFP: 'dp15', FF: 'dp2', RFP: 'dp9',
      LHF: 'dp5', CHF: 'dp17', RHF: 'dp19',
      C: 'dp1', R: 'dp7',
      LW: 'dp4', RW: 'dp14',
      RR: 'dp11', ROV: 'dp8',
      LBF: 'dp13', CHB: 'dp3', RBF: 'dp18',
      LBP: 'dp10', FB: 'dp6', RBP: 'dp16',
    },
  },
  {
    id: 'dl2',
    name: 'Development Rotation A',
    slots: {
      LFP: 'dp19', FF: 'dp9', RFP: 'dp15',
      LHF: 'dp2', CHF: 'dp5', RHF: 'dp20',
      C: 'dp17', R: 'dp7',
      LW: 'dp14', RW: 'dp4',
      RR: 'dp8', ROV: 'dp1',
      LBF: 'dp18', CHB: 'dp10', RBF: 'dp13',
      LBP: 'dp16', FB: 'dp3', RBP: 'dp6',
    },
  },
];

export const DEMO_TEAM_SAMPLE_HISTORY: GameHistory[] = [
  {
    id: 'dg1',
    team: 'Thunder Cats',
    round: 'Round 1',
    date: '2026-04-05',
    score: {
      quarter: 4,
      home: { goals: 8, behinds: 6, quarters: [{ g: 1, b: 2 }, { g: 3, b: 1 }, { g: 2, b: 1 }, { g: 2, b: 2 }] },
      away: { goals: 5, behinds: 4, quarters: [{ g: 0, b: 1 }, { g: 2, b: 1 }, { g: 1, b: 1 }, { g: 2, b: 1 }] },
    },
    rotations: [],
    lineup: { ...DEMO_TEAM_SAMPLE_LINEUP },
    players: [
      { id: 'dp1', name: 'Zoe Campbell', nick: '', number: '7', active: 1740, bench: 660, slot: 'C' },
      { id: 'dp2', name: 'Maddie Foster', nick: '', number: '12', active: 1440, bench: 900, slot: 'FF' },
      { id: 'dp3', name: 'Priya Anand', nick: '', number: '18', active: 1920, bench: 480, slot: 'CHB' },
      { id: 'dp5', name: 'Charlotte Reyes', nick: 'Charlie', number: '31', active: 1380, bench: 1080, slot: 'CHF' },
      { id: 'dp6', name: 'Grace Thompson', nick: '', number: '44', active: 1860, bench: 540, slot: 'FB' },
      { id: 'dp7', name: 'Willow Baxter', nick: '', number: '55', active: 2040, bench: 420, slot: 'R' },
      { id: 'dp9', name: 'Sienna Walsh', nick: '', number: '9', active: 1260, bench: 960, slot: 'RFP' },
      { id: 'dp10', name: 'Ruby Fitzgerald', nick: '', number: '14', active: 1500, bench: 720, slot: 'LBP' },
      { id: 'dp11', name: 'Isla McKenzie', nick: '', number: '23', active: 1440, bench: 900, slot: 'ROV' },
      { id: 'dp15', name: 'Layla Simmons', nick: '', number: '16', active: 1080, bench: 1260, slot: 'LFP' },
    ],
  },
  {
    id: 'dg2',
    team: 'Eagles Ridge',
    round: 'Round 2',
    date: '2026-04-12',
    score: {
      quarter: 4,
      home: { goals: 4, behinds: 7, quarters: [{ g: 1, b: 2 }, { g: 1, b: 1 }, { g: 1, b: 2 }, { g: 1, b: 2 }] },
      away: { goals: 6, behinds: 5, quarters: [{ g: 1, b: 1 }, { g: 2, b: 1 }, { g: 1, b: 2 }, { g: 2, b: 1 }] },
    },
    rotations: [],
    lineup: { ...DEMO_TEAM_SAMPLE_LINEUP, CHF: 'dp2', FF: 'dp17' },
    players: [
      { id: 'dp1', name: 'Zoe Campbell', nick: '', number: '7', active: 1800, bench: 600, slot: 'C' },
      { id: 'dp3', name: 'Priya Anand', nick: '', number: '18', active: 2040, bench: 360, slot: 'CHB' },
      { id: 'dp4', name: 'Aisha Osei', nick: '', number: '22', active: 1680, bench: 720, slot: 'LW' },
      { id: 'dp6', name: 'Grace Thompson', nick: '', number: '44', active: 1920, bench: 480, slot: 'FB' },
      { id: 'dp7', name: 'Willow Baxter', nick: '', number: '55', active: 2160, bench: 300, slot: 'R' },
      { id: 'dp8', name: 'Talia Nguyen', nick: '', number: '5', active: 600, bench: 300, slot: 'C' },
      { id: 'dp13', name: 'Freya Douglas', nick: '', number: '41', active: 1320, bench: 1020, slot: 'HB-R' },
      { id: 'dp14', name: 'Amelia Novak', nick: '', number: '2', active: 1200, bench: 1140, slot: 'RW' },
    ],
  },
  {
    id: 'dg3',
    team: 'Coastal Sharks',
    round: 'Round 3',
    date: '2026-04-19',
    score: {
      quarter: 4,
      home: { goals: 9, behinds: 5, quarters: [{ g: 2, b: 1 }, { g: 2, b: 2 }, { g: 3, b: 1 }, { g: 2, b: 1 }] },
      away: { goals: 3, behinds: 8, quarters: [{ g: 1, b: 2 }, { g: 0, b: 3 }, { g: 1, b: 2 }, { g: 1, b: 1 }] },
    },
    rotations: [],
    lineup: { ...DEMO_TEAM_SAMPLE_LINEUP },
    players: [
      { id: 'dp1', name: 'Zoe Campbell', nick: '', number: '7', active: 1860, bench: 660, slot: 'C' },
      { id: 'dp2', name: 'Maddie Foster', nick: '', number: '12', active: 1560, bench: 900, slot: 'FF' },
      { id: 'dp5', name: 'Charlotte Reyes', nick: 'Charlie', number: '31', active: 1440, bench: 1140, slot: 'CHF' },
      { id: 'dp7', name: 'Willow Baxter', nick: '', number: '55', active: 2160, bench: 420, slot: 'R' },
      { id: 'dp9', name: 'Sienna Walsh', nick: '', number: '9', active: 1320, bench: 960, slot: 'FP-R' },
      { id: 'dp10', name: 'Ruby Fitzgerald', nick: '', number: '14', active: 1620, bench: 720, slot: 'LBP' },
      { id: 'dp11', name: 'Isla McKenzie', nick: '', number: '23', active: 1500, bench: 900, slot: 'ROV' },
      { id: 'dp16', name: 'Poppy Hendricks', nick: '', number: '27', active: 420, bench: 300, slot: 'BP-R' },
      { id: 'dp18', name: 'Violet Marsh', nick: '', number: '49', active: 1080, bench: 1260, slot: 'RBP' },
      { id: 'dp19', name: 'Matilda Grant', nick: '', number: '60', active: 960, bench: 1380, slot: 'RHF' },
    ],
  },
];

// Position height convention (Small / Medium / Tall) — mirrors the
// heightPreference set on each AFL_POSITIONAL_RUBRIC group in
// src/utils/aflPositionalRubric.ts, expressed per raw position code so it
// can be shown directly on position picker buttons.
export const POSITION_HEIGHT_FACTOR: Record<string, 'Small' | 'Medium' | 'Tall'> = {
  LFP: 'Small', FF: 'Tall', RFP: 'Small',
  LHF: 'Small', CHF: 'Tall', RHF: 'Small',
  C: 'Medium', ROV: 'Medium', RR: 'Medium', R: 'Tall',
  LW: 'Medium', RW: 'Medium',
  LBF: 'Medium', CHB: 'Tall', RBF: 'Medium',
  LBP: 'Medium', FB: 'Tall', RBP: 'Medium',
};

/**
 * Strict data isolation helper:
 * Guarantees plans and rotations belong strictly to the target team,
 * and purges any rotations/moves that reference players from other squads or orphan IDs.
 */
export function sanitizeTeamPlansAndRotations(
  plans: Plan[] | undefined | null,
  rotations: Rotation[] | undefined | null,
  players: Player[] | undefined | null,
  teamId: string
): { plans: Plan[]; rotations: Rotation[]; activePlanIds: string[] } {
  const safePlayers = Array.isArray(players) ? players : [];
  const validPlayerIds = new Set(safePlayers.map((p) => p.id));

  // Scoped plans: keep plans matching this teamId or untagged plans, and tag with teamId
  let scopedPlans = (Array.isArray(plans) ? plans : [])
    .filter((p) => !p.teamId || p.teamId === teamId)
    .map((p) => ({ ...p, teamId: teamId }));

  if (scopedPlans.length === 0) {
    const defaultPlanId = `plan-${teamId}-q1`;
    scopedPlans = [{ id: defaultPlanId, name: 'Q1 Rotation', teamId }];
  }

  const validPlanIds = new Set(scopedPlans.map((p) => p.id));

  // Scoped & sanitized rotations: ONLY keep rotations where:
  // 1. planId is in validPlanIds (belongs to this team's plans)
  // 2. outId and inId both exist in current team's player roster
  // 3. Any 3-way rotation group members exist in current team's player roster
  const sanitizedRotations = (Array.isArray(rotations) ? rotations : []).filter((r) => {
    if (!r || !r.planId || !validPlanIds.has(r.planId)) return false;
    if (r.teamId && r.teamId !== teamId) return false;
    if (!r.outId || !r.inId) return false;
    if (!validPlayerIds.has(r.outId) || !validPlayerIds.has(r.inId)) return false;
    if (r.groupP1Id && !validPlayerIds.has(r.groupP1Id)) return false;
    if (r.groupP2Id && !validPlayerIds.has(r.groupP2Id)) return false;
    if (r.groupP3Id && !validPlayerIds.has(r.groupP3Id)) return false;
    return true;
  }).map((r) => {
    // Dynamically keep out/inn player names accurate to current team squad numbers & names
    const outP = safePlayers.find((p) => p.id === r.outId);
    const inP = safePlayers.find((p) => p.id === r.inId);
    return {
      ...r,
      teamId: teamId,
      out: outP ? `#${outP.number} ${outP.name}` : r.out,
      inn: inP ? `#${inP.number} ${inP.name}` : r.inn,
    };
  });

  const activePlanIds = scopedPlans.map((p) => p.id);

  return {
    plans: scopedPlans,
    rotations: sanitizedRotations,
    activePlanIds,
  };
}

