import type { Drill, RunningActivityType, RunningWorkoutTemplate } from '../types';

export type AflSpeedCategory =
  | 'Acceleration'
  | 'Top Speed'
  | 'Change of Direction'
  | 'Reactive Speed'
  | 'Elastic Power'
  | 'Repeat Speed';

export type SpeedAnimationKind =
  | 'falling_start'
  | 'flying_20'
  | 'curved_wing_arc'
  | 'partner_chase'
  | 'pivot_180_shuttle'
  | 't_drill_box'
  | 'reactive_gate_break'
  | 'plyo_bound_sprint'
  | 'sled_drive_release'
  | 'stoppage_repeat_burst';

export interface AflSpeedPhase {
  label: string;
  range: [number, number]; // normalized 0..1 of animation loop
  cue: string;
}

export interface AflSpeedDrillSpec {
  id: string;
  number: number;
  title: string;
  shortTitle: string;
  category: AflSpeedCategory;
  animationKind: SpeedAnimationKind;
  distanceLabel: string;
  repScheme: string;
  mins: number;
  players: string;
  overview: string;
  coachingNote: string;
  focusPoints: string[];
  equipment: string[];
  phases: AflSpeedPhase[];
  workout: {
    activityType: RunningActivityType;
    workSeconds: number;
    workLabel: string;
    recoverySeconds: number;
    recoveryLabel: string;
    rounds: number;
    warmupSeconds: number;
    cooldownSeconds: number;
    notes: string;
  };
  fieldDiagram: Drill['diagram'];
}

export const AFL_SPEED_DRILLS: AflSpeedDrillSpec[] = [
  {
    id: 'afl-speed-falling-start',
    number: 1,
    title: 'Falling Start 20m Acceleration',
    shortTitle: 'Falling Start 20m',
    category: 'Acceleration',
    animationKind: 'falling_start',
    distanceLabel: '20m Strip',
    repScheme: '6 x 20m · 10s Cap / 50s Walk Back',
    mins: 10,
    players: '4–16 players (2 lanes)',
    overview:
      'Players lean forward from a tall two-point stance until gravity breaks balance, attacking the turf at a 45-degree shin angle through 10m and 20m speed gates.',
    coachingNote:
      'Keep eyes 3 metres ahead down the track on steps 1–4 and punch the ground backward behind the hip—standing upright too early bleeds first-step separation.',
    focusPoints: [
      '45-degree body & shin lean before step one strikes',
      'Punch knees aggressively forward and drive arms cheek-to-hip',
      'Full 50s walk-back recovery so every rep stays 98–100% explosive',
    ],
    equipment: ['6 Marker Cones', '2 Timing Gates (Optional)', 'Stopwatch'],
    phases: [
      { label: 'Tall Lean & Gravity Break', range: [0, 0.22], cue: 'Set 45° forward lean from ankles' },
      { label: 'Piston Drive (0–10m)', range: [0.22, 0.56], cue: 'Low shin angles & fast back-side arm punch' },
      { label: 'Transition Burst (10–20m)', range: [0.56, 1], cue: 'Rise smoothly through 20m gate at max effort' },
    ],
    workout: {
      activityType: 'HIIT',
      workSeconds: 10,
      workLabel: '20m Explode',
      recoverySeconds: 50,
      recoveryLabel: 'Walk Back',
      rounds: 6,
      warmupSeconds: 300,
      cooldownSeconds: 180,
      notes: '20m falling starts: explode hard for 3–4 seconds, jog through 25m, walk back for full ATP-PC recovery.',
    },
    fieldDiagram: {
      surface: 'aussie',
      fieldView: 'grid',
      dimensions: { lengthM: 30, widthM: 15, fieldView: 'grid', showDimensionLines: true },
      zones: [{ x: 140, y: 120, width: 620, height: 280, label: '20M ACCELERATION STRIP' }],
      players: [
        { label: 'A', x: 180, y: 195 },
        { label: 'B', x: 180, y: 325 },
        { label: 'C', x: 720, y: 260, kind: 'coach' },
      ],
      cones: [
        { x: 180, y: 150 },
        { x: 430, y: 150 },
        { x: 680, y: 150 },
        { x: 180, y: 370 },
        { x: 430, y: 370 },
        { x: 680, y: 370 },
      ],
      arrows: [
        { path: 'M 195 195 L 675 195', color: '#34D399', dash: '8 5' },
        { path: 'M 195 325 L 675 325', color: '#38BDF8', dash: '8 5' },
      ],
      ballPositions: [{ x: 180, y: 195 }, { x: 430, y: 195 }, { x: 680, y: 195 }],
    },
  },
  {
    id: 'afl-speed-flying-20',
    number: 2,
    title: 'Flying 20m Top-End Velocity',
    shortTitle: 'Flying 20m Sprint',
    category: 'Top Speed',
    animationKind: 'flying_20',
    distanceLabel: '20m Build + 20m Fly',
    repScheme: '5 x 40m · 15s Sprint / 75s Full Rest',
    mins: 12,
    players: '4–14 players (Single-file waves)',
    overview:
      'Players build smoothly over a 20m runway before hitting maximum upright velocity across the middle 20m fly zone—building the top-gear breakaway speed needed to burn off opponents in open space.',
    coachingNote:
      'Do not strain or clench shoulders inside the fly zone. Think "tall spine, hips high, bounce stiff off the forefoot directly underneath your centre of mass."',
    focusPoints: [
      'Gradual 85% ramp through the 20m build-up zone',
      'Upright torso & relaxed jaw/shoulders inside the 20m fly zone',
      'Minimum 75–90s rest between reps to protect pure top-end speed',
    ],
    equipment: ['6 Cones (Start, 20m Gate, 40m Gate)', '50m Runway'],
    phases: [
      { label: 'Smooth Build-Up (0–20m)', range: [0, 0.42], cue: 'Accelerate smoothly without over-striding' },
      { label: 'Max Velocity Fly (20–40m)', range: [0.42, 0.78], cue: 'Tall posture, high knee lift, fast ground contact' },
      { label: 'Controlled Decel (40–50m)', range: [0.78, 1], cue: 'Gradually bleed speed cleanly over 10m' },
    ],
    workout: {
      activityType: 'Outdoor Run',
      workSeconds: 15,
      workLabel: 'Fly 20m',
      recoverySeconds: 75,
      recoveryLabel: 'Full Neural Rest',
      rounds: 5,
      warmupSeconds: 360,
      cooldownSeconds: 240,
      notes: '20m progressive build-up straight into 20m max-velocity fly zone + 10m soft decel.',
    },
    fieldDiagram: {
      surface: 'aussie',
      fieldView: 'centre_square',
      dimensions: { lengthM: 50, widthM: 15, fieldView: 'centre_square', showDimensionLines: true },
      zones: [
        { x: 120, y: 185, width: 260, height: 150, label: '20M BUILD-UP' },
        { x: 380, y: 185, width: 280, height: 150, label: '20M MAX VELOCITY FLY' },
      ],
      players: [
        { label: 'A', x: 135, y: 260 },
        { label: 'B', x: 135, y: 315 },
        { label: 'C', x: 520, y: 145, kind: 'coach' },
      ],
      cones: [
        { x: 135, y: 200 },
        { x: 380, y: 200 },
        { x: 660, y: 200 },
        { x: 760, y: 200 },
      ],
      arrows: [
        { path: 'M 150 260 L 380 260', color: '#F59E0B', dash: '8 6' },
        { path: 'M 380 260 L 660 260', color: '#34D399', dash: '0' },
        { path: 'M 660 260 L 760 260', color: '#94A3B8', dash: '4 6' },
      ],
      ballPositions: [{ x: 135, y: 260 }, { x: 380, y: 260 }, { x: 660, y: 260 }],
    },
  },
  {
    id: 'afl-speed-curved-wing-arc',
    number: 3,
    title: 'Curved Wing Arc Sprint (40m Lead)',
    shortTitle: 'Curved Wing Arc',
    category: 'Top Speed',
    animationKind: 'curved_wing_arc',
    distanceLabel: '40m Curved Arc',
    repScheme: '6 x 40m · 15s Arc Sprint / 45s Rest',
    mins: 12,
    players: '6–16 players (Alternate left & right arcs)',
    overview:
      'AFL forwards and wingers rarely run purely straight lines. Runners accelerate along an oval-hugging 40m arc, leaning inward against centrifugal force to separate on a wide lead.',
    coachingNote:
      'Lean smoothly from the ankles into the curve (not from the waist) and drive the outside arm slightly higher to stay tight on the cone arc.',
    focusPoints: [
      'Smooth inward ankle lean matching oval boundary curvature',
      'Explode off the inside edge of the forefoot around apex cones',
      'Train both clockwise and anti-clockwise wing arcs evenly',
    ],
    equipment: ['8 Curved Arc Cones', '2 Footballs (Optional target lead)'],
    phases: [
      { label: 'Hard Arc Entry', range: [0, 0.3], cue: 'Drop hips & sprint hard onto curve' },
      { label: 'Apex Lean & Drive', range: [0.3, 0.72], cue: 'Hold inside ankle lean at full stride' },
      { label: 'Lead Extension & Mark', range: [0.72, 1], cue: 'Square hips at target cone for kick' },
    ],
    workout: {
      activityType: 'Outdoor Run',
      workSeconds: 15,
      workLabel: 'Wing Arc 40m',
      recoverySeconds: 45,
      recoveryLabel: 'Switch Sides',
      rounds: 6,
      warmupSeconds: 300,
      cooldownSeconds: 240,
      notes: 'Alternate left-bend and right-bend 40m wing arcs to replicate boundary leading patterns.',
    },
    fieldDiagram: {
      surface: 'aussie',
      fieldView: 'full',
      dimensions: { lengthM: 50, widthM: 30, fieldView: 'full', showDimensionLines: true },
      players: [
        { label: 'W', x: 165, y: 345 },
        { label: 'F', x: 710, y: 185 },
        { label: 'C', x: 745, y: 315, kind: 'coach' },
      ],
      cones: [
        { x: 165, y: 345 },
        { x: 295, y: 235 },
        { x: 455, y: 175 },
        { x: 615, y: 170 },
        { x: 710, y: 185 },
      ],
      arrows: [{ path: 'M 175 340 Q 410 145 695 185', color: '#34D399', dash: '8 5' }],
      ballPositions: [{ x: 745, y: 315 }, { x: 710, y: 185 }],
    },
  },
  {
    id: 'afl-speed-partner-chase',
    number: 4,
    title: 'Partner Chase & Evade (10m Head Start)',
    shortTitle: 'Partner Chase',
    category: 'Reactive Speed',
    animationKind: 'partner_chase',
    distanceLabel: '35m Pursuit',
    repScheme: '6 x 35m · 15s Pursuit / 60s Swap Roles',
    mins: 12,
    players: '6–20 players (Matched speed pairs)',
    overview:
      'Attacker starts 10m ahead of Defender and explodes on first movement; Defender reacts instantly to close the gap before the 35m goal-square line. Pure match-specific pursuit speed.',
    coachingNote:
      'Competitive chase drives maximal neural output—pair players of matched pace so the gap stays alive all the way to the finish cone.',
    focusPoints: [
      'Defender reacts to Attacker’s hip drop (no false-start anticipation)',
      'Attacker sustains top-gear turnover through the 35m finish line',
      'Swap roles every rep and keep 60s recovery crisp',
    ],
    equipment: ['6 Cones (0m, 10m, 35m gates)', 'Matched Speed Pairs'],
    phases: [
      { label: 'Staggered 10m Set', range: [0, 0.16], cue: 'Chaser locks eyes on lead runner hips' },
      { label: 'Reaction & Closing Burst', range: [0.16, 0.65], cue: 'Instant low drive on first movement' },
      { label: 'Finish Line Pressure', range: [0.65, 1], cue: 'Hold form & close space through 35m gate' },
    ],
    workout: {
      activityType: 'HIIT',
      workSeconds: 15,
      workLabel: '35m Chase',
      recoverySeconds: 60,
      recoveryLabel: 'Role Swap Rest',
      rounds: 6,
      warmupSeconds: 300,
      cooldownSeconds: 240,
      notes: '3 reps as Lead Runner, 3 reps as Chaser with 10m stagger.',
    },
    fieldDiagram: {
      surface: 'aussie',
      fieldView: 'half',
      dimensions: { lengthM: 40, widthM: 18, fieldView: 'half', showDimensionLines: true },
      zones: [{ x: 140, y: 170, width: 610, height: 180, label: '35M PURSUIT CHANNEL' }],
      players: [
        { label: 'D', x: 170, y: 260, kind: 'opp' },
        { label: 'A', x: 335, y: 260 },
        { label: 'C', x: 520, y: 135, kind: 'coach' },
      ],
      cones: [
        { x: 170, y: 210 },
        { x: 335, y: 210 },
        { x: 720, y: 210 },
        { x: 720, y: 310 },
      ],
      arrows: [
        { path: 'M 350 260 L 710 260', color: '#34D399', dash: '8 5' },
        { path: 'M 185 275 L 705 275', color: '#F59E0B', dash: '6 5' },
      ],
      ballPositions: [{ x: 335, y: 260 }, { x: 720, y: 260 }],
    },
  },
  {
    id: 'afl-speed-180-pivot',
    number: 5,
    title: '180° Pivot & Re-Accelerate Shuttle (15m)',
    shortTitle: '180° Pivot Shuttle',
    category: 'Change of Direction',
    animationKind: 'pivot_180_shuttle',
    distanceLabel: '15m + 15m',
    repScheme: '8 x 30m · 20s Work / 40s Rest',
    mins: 12,
    players: '4–16 players (Shuttle lanes)',
    overview:
      'Flat-out 15m sprint, rapid deceleration and low-hip 180-degree plant on the turn line, then violent re-acceleration back through the start cone—mimicking double-back leading.',
    coachingNote:
      'Drop your centre of gravity on the final two braking steps before the 15m cone so your outside foot drives horizontally back the instant you pivot.',
    focusPoints: [
      'Chop last 2–3 steps into a low, balanced braking stance',
      'Snap hips & head around first on the 180° turn',
      'Alternate planting off left leg and right leg across sets',
    ],
    equipment: ['6 Cones (0m & 15m lines)'],
    phases: [
      { label: 'Outward Sprint (0–15m)', range: [0, 0.36], cue: 'Attack 15m cone at high velocity' },
      { label: 'Brake & 180° Plant', range: [0.36, 0.56], cue: 'Drop hips low, punch outside foot into turf' },
      { label: 'Explosive Re-Acceleration', range: [0.56, 1], cue: 'Stay low on first 3 steps back through gate' },
    ],
    workout: {
      activityType: 'HIIT',
      workSeconds: 20,
      workLabel: '15m-15m Pivot',
      recoverySeconds: 40,
      recoveryLabel: 'Active Rest',
      rounds: 8,
      warmupSeconds: 300,
      cooldownSeconds: 180,
      notes: '4 pivots off left plant foot, 4 pivots off right plant foot.',
    },
    fieldDiagram: {
      surface: 'aussie',
      fieldView: 'grid',
      dimensions: { lengthM: 20, widthM: 15, fieldView: 'grid', showDimensionLines: true },
      players: [
        { label: 'A', x: 205, y: 200 },
        { label: 'B', x: 205, y: 320 },
        { label: 'C', x: 675, y: 260, kind: 'coach' },
      ],
      cones: [
        { x: 205, y: 155 },
        { x: 625, y: 155 },
        { x: 205, y: 365 },
        { x: 625, y: 365 },
      ],
      arrows: [
        { path: 'M 220 192 L 620 192', color: '#38BDF8', dash: '8 5' },
        { path: 'M 620 212 L 220 212', color: '#34D399', dash: '8 5' },
      ],
      ballPositions: [{ x: 205, y: 200 }, { x: 625, y: 200 }, { x: 205, y: 200 }],
    },
  },
  {
    id: 'afl-speed-t-drill-box',
    number: 6,
    title: 'AFL T-Drill Box Explosive Cuts',
    shortTitle: 'T-Drill Explosive Cuts',
    category: 'Change of Direction',
    animationKind: 't_drill_box',
    distanceLabel: '20m x 10m T-Box',
    repScheme: '6 Reps · 25s Effort / 45s Rest',
    mins: 12,
    players: '4–12 players (2 identical T-courses)',
    overview:
      'High-speed 10m vertical sprint to centre cone, explosive lateral cut left 5m, hard crossover sprint 10m across the top bar, cut back to centre, and reverse/sprint finish.',
    coachingNote:
      'Keep chest over knees on every 90-degree lateral plant—avoid letting feet cross or hips drift high when changing direction around cones.',
    focusPoints: [
      'Clean 90-degree inside-foot deceleration at top T cones',
      'Low athletic shin angle during lateral push-offs',
      'Track completion times (~9.0–10.5s target) against Combine agility',
    ],
    equipment: ['4 Cones per T-Course', 'Stopwatch'],
    phases: [
      { label: 'Vertical Burst (10m)', range: [0, 0.22], cue: 'Explode straight to centre apex cone' },
      { label: 'Left & Full-Cross Cut', range: [0.22, 0.62], cue: 'Sharp plant left then drive 10m across bar' },
      { label: 'Centre Return & Finish', range: [0.62, 1], cue: 'Snap back to centre & finish cleanly through gate' },
    ],
    workout: {
      activityType: 'HIIT',
      workSeconds: 25,
      workLabel: 'T-Course Rep',
      recoverySeconds: 45,
      recoveryLabel: 'Recovery',
      rounds: 6,
      warmupSeconds: 300,
      cooldownSeconds: 180,
      notes: '3 reps cutting left first, 3 reps cutting right first.',
    },
    fieldDiagram: {
      surface: 'aussie',
      fieldView: 'centre_square',
      dimensions: { lengthM: 20, widthM: 15, fieldView: 'centre_square', showDimensionLines: true },
      players: [
        { label: 'A', x: 200, y: 260 },
        { label: 'B', x: 135, y: 260 },
        { label: 'C', x: 645, y: 260, kind: 'coach' },
      ],
      cones: [
        { x: 200, y: 260 },
        { x: 520, y: 260 },
        { x: 520, y: 125 },
        { x: 520, y: 395 },
      ],
      arrows: [
        { path: 'M 215 260 L 510 260', color: '#38BDF8', dash: '8 5' },
        { path: 'M 520 250 L 520 135', color: '#F59E0B', dash: '7 4' },
        { path: 'M 532 135 L 532 390', color: '#34D399', dash: '7 4' },
        { path: 'M 505 390 L 505 270', color: '#F59E0B', dash: '7 4' },
        { path: 'M 505 275 L 215 275', color: '#A855F7', dash: '6 5' },
      ],
      ballPositions: [{ x: 200, y: 260 }, { x: 520, y: 125 }, { x: 520, y: 395 }, { x: 200, y: 260 }],
    },
  },
  {
    id: 'afl-speed-reactive-gate',
    number: 7,
    title: 'Reactive Visual / Whistle Gate Break',
    shortTitle: 'Reactive Gate Break',
    category: 'Reactive Speed',
    animationKind: 'reactive_gate_break',
    distanceLabel: '20m Split Gates',
    repScheme: '8 Reps · 15s Effort / 45s Rest',
    mins: 11,
    players: '4–16 players (Coach/Partner signal)',
    overview:
      'Runner approaches a 5m decision cone at 75% pace before Coach flashes left or right (hand, coloured cone, or whistle) triggering a maximum-effort 45° cut through the open gate.',
    coachingNote:
      'Real game speed is perceptual: keep eyes up on the Coach or ball carrier—not down at the cones—until the instant you commit to the break.',
    focusPoints: [
      'Eyes up on visual trigger while decelerating into decision cone',
      'Explode diagonally off the opposite plant foot within 200ms',
      'Zero false steps backward—push turf away in the target direction',
    ],
    equipment: ['5 Cones (Start, Decision, Left/Right Gates)', '2 Coloured Signal Cones'],
    phases: [
      { label: 'Approach & Read Cue', range: [0, 0.36], cue: 'Eyes up approaching decision cone' },
      { label: 'Live Gate Signal!', range: [0.36, 0.54], cue: 'Instant visual react—plant outside foot' },
      { label: '45° Explosive Break', range: [0.54, 1], cue: 'Full acceleration through active gate' },
    ],
    workout: {
      activityType: 'HIIT',
      workSeconds: 15,
      workLabel: 'Reactive Break',
      recoverySeconds: 45,
      recoveryLabel: 'Reset Queue',
      rounds: 8,
      warmupSeconds: 300,
      cooldownSeconds: 180,
      notes: 'Mix visual hand signals, verbal calls, and ball-drop triggers.',
    },
    fieldDiagram: {
      surface: 'aussie',
      fieldView: 'grid',
      dimensions: { lengthM: 25, widthM: 20, fieldView: 'grid', showDimensionLines: true },
      players: [
        { label: 'A', x: 185, y: 260 },
        { label: 'B', x: 120, y: 260 },
        { label: 'C', x: 700, y: 260, kind: 'coach' },
      ],
      cones: [
        { x: 185, y: 260 },
        { x: 375, y: 260 },
        { x: 645, y: 140 },
        { x: 645, y: 380 },
      ],
      arrows: [
        { path: 'M 200 260 L 365 260', color: '#F59E0B', dash: '8 5' },
        { path: 'M 382 252 L 640 148', color: '#34D399', dash: '8 5' },
        { path: 'M 382 268 L 640 372', color: '#38BDF8', dash: '8 5' },
      ],
      ballPositions: [{ x: 185, y: 260 }, { x: 375, y: 260 }, { x: 645, y: 140 }],
    },
  },
  {
    id: 'afl-speed-plyo-bound-sprint',
    number: 8,
    title: 'Plyo Bound-to-Sprint Transition',
    shortTitle: 'Bound-to-Sprint',
    category: 'Elastic Power',
    animationKind: 'plyo_bound_sprint',
    distanceLabel: '10m Bounds + 20m Sprint',
    repScheme: '6 x 30m · 15s Effort / 60s Rest',
    mins: 12,
    players: '4–14 players (Single runway)',
    overview:
      'Three explosive alternating horizontal bounds (maximising horizontal projection and stiff ankle contact) convert directly into a flat-out 20m sprint.',
    coachingNote:
      'Attack the ground with a stiff ankle and active foot strike on each bound—minimal ground contact time fuels elastic rebound straight into sprinting.',
    focusPoints: [
      '3 powerful single-leg horizontal bounds covering maximum turf',
      'Stiff dorsiflexed ankle—avoid heel-slap or collapsing knee',
      'Seamless transition from Bound 3 into rapid sprint cadence',
    ],
    equipment: ['5 Cones (Start + 3 Bound Zones + 30m Finish)', 'Turf Runway'],
    phases: [
      { label: '3 Horizontal Bounds', range: [0, 0.48], cue: 'Big arm swing + stiff forefoot rebound' },
      { label: 'Elastic Landing Transition', range: [0.48, 0.6], cue: 'Carry horizontal momentum forward' },
      { label: '20m Max Sprint Burst', range: [0.6, 1], cue: 'Snap stride frequency up through 30m gate' },
    ],
    workout: {
      activityType: 'HIIT',
      workSeconds: 15,
      workLabel: 'Bound & Sprint',
      recoverySeconds: 60,
      recoveryLabel: 'Elastic Recovery',
      rounds: 6,
      warmupSeconds: 300,
      cooldownSeconds: 240,
      notes: 'Contrast elastic plyometric bounds directly into 20m open sprint.',
    },
    fieldDiagram: {
      surface: 'aussie',
      fieldView: 'grid',
      dimensions: { lengthM: 35, widthM: 15, fieldView: 'grid', showDimensionLines: true },
      players: [
        { label: 'A', x: 145, y: 260 },
        { label: 'B', x: 145, y: 330 },
        { label: 'C', x: 520, y: 155, kind: 'coach' },
      ],
      cones: [
        { x: 145, y: 215 },
        { x: 240, y: 215 },
        { x: 335, y: 215 },
        { x: 430, y: 215 },
        { x: 745, y: 215 },
      ],
      arrows: [
        { path: 'M 150 260 Q 192 205 235 260', color: '#F59E0B', dash: '5 4' },
        { path: 'M 240 260 Q 285 205 330 260', color: '#F59E0B', dash: '5 4' },
        { path: 'M 335 260 Q 382 205 425 260', color: '#F59E0B', dash: '5 4' },
        { path: 'M 435 260 L 740 260', color: '#34D399', dash: '0' },
      ],
      ballPositions: [{ x: 145, y: 260 }, { x: 430, y: 260 }, { x: 745, y: 260 }],
    },
  },
  {
    id: 'afl-speed-sled-release',
    number: 9,
    title: 'Resisted Drive to Unresisted Burst (Contrast)',
    shortTitle: 'Resisted-to-Free Burst',
    category: 'Acceleration',
    animationKind: 'sled_drive_release',
    distanceLabel: '10m Drive + 15m Free',
    repScheme: '6 x 25m · 15s Effort / 60s Rest',
    mins: 12,
    players: '4–12 players (Partner harness or light sled)',
    overview:
      'Players drive against light sled or partner waist-band tension for 5–8m to groove deep horizontal force angles, then get released cleanly into an explosive 15m unresisted burst.',
    coachingNote:
      'Partner provides smooth, consistent rear tension (about 10–15% resistance—never so heavy that sprint mechanics collapse) before cleanly letting go at the release cone.',
    focusPoints: [
      'Deep 45° torso angle and powerful triple extension under load',
      'Clean tether/partner release without stumbling upright',
      'Feel "light-footed" overspeed stride frequency post-release',
    ],
    equipment: ['Light Sleds or Partner Resistance Bands', '4 Marker Cones'],
    phases: [
      { label: 'Resisted Heavy Drive', range: [0, 0.46], cue: 'Push turf backward under load' },
      { label: 'Clean Tether Release', range: [0.46, 0.56], cue: 'Hold lean as resistance drops away' },
      { label: 'Free Overspeed Burst', range: [0.56, 1], cue: 'Rapid leg turnover through 25m line' },
    ],
    workout: {
      activityType: 'HIIT',
      workSeconds: 15,
      workLabel: 'Drive & Release',
      recoverySeconds: 60,
      recoveryLabel: 'Swap / Reset',
      rounds: 6,
      warmupSeconds: 300,
      cooldownSeconds: 180,
      notes: 'Contrast resisted 10m drive with 15m unresisted sprint acceleration.',
    },
    fieldDiagram: {
      surface: 'aussie',
      fieldView: 'grid',
      dimensions: { lengthM: 30, widthM: 15, fieldView: 'grid', showDimensionLines: true },
      players: [
        { label: 'P', x: 165, y: 260, kind: 'opp' },
        { label: 'A', x: 235, y: 260 },
        { label: 'C', x: 520, y: 155, kind: 'coach' },
      ],
      cones: [
        { x: 235, y: 205 },
        { x: 420, y: 205 },
        { x: 720, y: 205 },
      ],
      arrows: [
        { path: 'M 250 260 L 420 260', color: '#F59E0B', dash: '4 4' },
        { path: 'M 425 260 L 715 260', color: '#34D399', dash: '0' },
      ],
      ballPositions: [{ x: 235, y: 260 }, { x: 420, y: 260 }, { x: 720, y: 260 }],
    },
  },
  {
    id: 'afl-speed-stoppage-repeat',
    number: 10,
    title: 'Stoppage Exit 30s Repeat-Speed Shuttle',
    shortTitle: 'Stoppage Repeat Burst',
    category: 'Repeat Speed',
    animationKind: 'stoppage_repeat_burst',
    distanceLabel: '50m Arc Exit',
    repScheme: '8 x 30s Exit Burst / 30s Jog Recovery',
    mins: 13,
    players: '6–20 players (Centre-square waves)',
    overview:
      'Explosive ground-ball clean pickup from the centre stoppage zone followed by a hard 50m exit burst under time pressure—training repeat-sprint capacity under late-quarter fatigue.',
    coachingNote:
      'Get low through the ball without stopping your feet, tuck cleanly to protect possession, and attack the 50m arc line before the 30s shuttle cap expires.',
    focusPoints: [
      'One-touch ground gather while accelerating out of traffic',
      'Sustain exit speed across Rounds 6–8 when legs feel heavy',
      'Beat the 30s cap cleanly and control breathing in 30s recovery',
    ],
    equipment: ['4 Footballs', '6 Boundary / 50m Arc Cones'],
    phases: [
      { label: 'Low Gather in Stoppage', range: [0, 0.24], cue: 'Clean pickup without breaking stride' },
      { label: 'Corridor Exit Acceleration', range: [0.24, 0.72], cue: 'Burst away from stoppage zone' },
      { label: 'Repeat Recovery Reset', range: [0.72, 1], cue: 'Jog cleanly to line before next round' },
    ],
    workout: {
      activityType: 'Mixed Cardio',
      workSeconds: 30,
      workLabel: 'Stoppage Exit',
      recoverySeconds: 30,
      recoveryLabel: '30s Jog Reset',
      rounds: 8,
      warmupSeconds: 300,
      cooldownSeconds: 240,
      notes: '30s time-capped stoppage exit shuttles paired with 30s recovery jog.',
    },
    fieldDiagram: {
      surface: 'aussie',
      fieldView: 'centre_square',
      dimensions: { lengthM: 55, widthM: 35, fieldView: 'centre_square', showDimensionLines: true },
      contestCircle: { x: 230, y: 260, r: 58, label: 'STOPPAGE ZONE', color: '#FBBF24' },
      players: [
        { label: 'M1', x: 185, y: 260 },
        { label: 'M2', x: 230, y: 310 },
        { label: 'F', x: 705, y: 215 },
        { label: 'C', x: 480, y: 120, kind: 'coach' },
      ],
      cones: [
        { x: 230, y: 200 },
        { x: 480, y: 225 },
        { x: 705, y: 215 },
      ],
      arrows: [
        { path: 'M 200 260 L 295 255 Q 485 235 695 218', color: '#34D399', dash: '8 5' },
      ],
      ballPositions: [{ x: 230, y: 260 }, { x: 480, y: 235 }, { x: 705, y: 215 }],
    },
  },
];

export function buildRunningWorkoutFromSpeedDrill(
  spec: AflSpeedDrillSpec
): RunningWorkoutTemplate {
  return {
    id: spec.id,
    title: `${spec.number}. ${spec.shortTitle}`,
    activityType: spec.workout.activityType,
    warmup: 'open',
    warmupSeconds: spec.workout.warmupSeconds,
    workGoalType: 'time',
    workSeconds: spec.workout.workSeconds,
    workLabel: spec.workout.workLabel,
    recoveryGoalType: 'time',
    recoverySeconds: spec.workout.recoverySeconds,
    recoveryLabel: spec.workout.recoveryLabel,
    rounds: spec.workout.rounds,
    cooldown: 'open',
    cooldownSeconds: spec.workout.cooldownSeconds,
    notes: spec.workout.notes,
    updatedAt: 1735344000000,
    isDefault: true,
  };
}

export const AFL_SPEED_DEFAULT_DRILLS: Drill[] = AFL_SPEED_DRILLS.map((spec) => ({
  id: spec.id,
  title: `${spec.title} (${spec.category})`,
  cat: 'Speed & Explosive',
  mins: spec.mins,
  players: spec.players,
  overview: spec.overview,
  coachingNote: spec.coachingNote,
  drillType: 'standard',
  focusPoints: spec.focusPoints,
  equipment: spec.equipment,
  steps: spec.phases.map((p) => [p.label, p.cue] as [string, string]),
  diagram: spec.fieldDiagram,
}));
