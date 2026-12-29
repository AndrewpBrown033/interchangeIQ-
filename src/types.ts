export interface Player {
  id: string;
  name: string;
  nick: string;
  number: string;
  positions: string[];
  primaryZone: string;
  /** @deprecated superseded by teamIds — kept only for reading old records */
  teamId?: string;
  // All teams this player is aligned to. A player who is shared across teams
  // (e.g. plays up for a higher age group, or turns out for two sides) will
  // have every team's id here. Each team's own Firestore doc keeps its own
  // copy of the player row (see App.tsx's syncPlayerAcrossTeams), so this
  // array is what lets both squads recognise "this is the same player" and
  // is what the Player Lookup screen uses to decide who a coach can see.
  teamIds?: string[];
  gender?: 'Male' | 'Female';
  ageGroup?: 'U10' | 'U12' | 'U14' | 'U16' | 'U18' | 'Seniors';
  status: 'available' | 'away' | 'injured' | 'other_team';
  active: number; // in seconds
  bench: number;  // in seconds
  note: string;
  slotTimes?: Record<string, number>;
  // Physical & Preferred Attributes
  heightCm?: number;
  // Manual Small/Medium/Tall flag used only while heightCm is 0/unrecorded.
  // Ignored once a real heightCm is entered — the calculated group always
  // takes priority over this flag.
  heightGroupOverride?: 'Small' | 'Medium' | 'Tall';
  weightKg?: number;
  preferredFoot?: 'Right' | 'Left' | 'Dual';
  // Core Skill Ratings (1-10)
  kickAccuracyRating?: number;
  kickDistanceMeters?: number;
  oppositeFootRating?: number;
  handballRating?: number;
  markingRating?: number;
  tacklingRating?: number;
  gameSenseRating?: number;
  fitnessRating?: number;
  // Positional Rubric Attributes (1-10)
  spoilingRating?: number; // FB / CHB spoiling
  overheadMarkingRating?: number; // Overhead vs chest mark
  crumbingRating?: number; // Ground ball gets at drop of ball
  pressureActsRating?: number; // Tackles & chasing inside 50
  ruckTapRating?: number; // Ruck tap placement & follow-up
  leadingTimingRating?: number; // Key Forward leading patterns
  snapGoalRating?: number; // Short snaps & set shots
  defensiveTransitionRating?: number; // Running defender / Wing transition
}

export interface ScoreDetail {
  goals: number;
  behinds: number;
  quarters: { g: number; b: number }[];
}

export interface Score {
  quarter: number;
  home: ScoreDetail;
  away: ScoreDetail;
}

export interface Rotation {
  id: string;
  planId: string;
  teamId?: string;
  quarter: number;
  minute: number;
  type: 'bench' | 'onfield';
  outId: string;
  inId: string;
  out: string; // descriptive text
  inn: string; // descriptive text
  note: string;
  applied: boolean;
  status: 'scheduled' | 'applied';
  // The exact lineup slot each side was made from/to at creation time.
  // Player ids are not guaranteed unique per slot (a player can cover more
  // than one position), so anything that needs to know "which position on
  // the field does this move belong to" should read these instead of
  // reverse-looking-up the lineup by outId/inId — that lookup can resolve
  // to the wrong slot, or to every slot the player occupies, when a player
  // id repeats across positions.
  outSlot?: string;
  inSlot?: string;
  groupId?: string;
  groupType?: '3-way' | 'pair' | string;
  groupP1Id?: string;
  groupP2Id?: string;
  groupP3Id?: string;
  groupInterval?: number;
  // Where this rotation was created — 'planMode' = built visually on the
  // field in Plan Mode's "Create a Substitute" flow; 'builder' (or
  // undefined, for backward compatibility with existing rotations) = the
  // classic pre-built form on the Rotations screen. Used to split Plan
  // Mode's queue into "Planned Moves" vs "Scheduled Rotations".
  origin?: 'planMode' | 'builder';
  // Sequence number assigned within Plan Mode so each move can carry a
  // small, stable on-field marker (①②③...) tying the queue entry to its
  // arrow/position on the pitch.
  planSeq?: number;
  // Indicates an untimed planned substitution (no set match clock minute).
  // Coaches can review these at the start of the game and trigger whenever ready.
  isUntimed?: boolean;
}

export interface Plan {
  id: string;
  name: string;
  teamId?: string;
  drills?: string[];
}

export interface LineupTemplate {
  id: string;
  name: string;
  slots: Record<string, string>; // slotName -> playerId
}

export interface GameInfo {
  team: string;
  opponent?: string;
  round: string;
  date: string;
  time?: string;
  ageGroup?: string;
  playingTemplateId?: string;
  quarterMins?: number;
}

export interface GameHistory {
  id: string;
  team: string; // opponent name
  round: string;
  date: string;
  score: Score;
  rotations: Rotation[];
  lineup: Record<string, string>;
  players: {
    id: string;
    name: string;
    nick: string;
    number: string;
    active: number;
    bench: number;
    slot: string;
  }[];
}

// Data-driven training-diagram schema. Each drill supplies its own spec so the
// diagram accurately reflects that drill's actual setup instead of being
// guessed from the title.
export interface DiagramCone {
  x: number;
  y: number;
}

export interface DiagramPlayer {
  label: string;
  x: number;
  y: number;
  kind?: 'own' | 'opp' | 'coach'; // default 'own'
}

export interface DiagramArrow {
  path: string; // SVG path, drawn in the 900x520 field viewBox
  color: string;
  dash?: string; // strokeDasharray override
}

export interface DiagramZone {
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
}

export interface DiagramContestCircle {
  x: number;
  y: number;
  r: number;
  color?: string;
  label?: string;
}

export interface DiagramBadge {
  num: number;
  x: number;
  y: number;
  isReset?: boolean;
  label?: string;
  note?: string;
}

export interface DrillLoopSequence {
  id: string;
  name: string;
  color: string;
  ballColor?: string;
  path: string; // SVG path string
  durationSec?: number;
  steps?: {
    num: number;
    title: string;
    from: string;
    to: string;
    desc: string;
    handCallout?: 'left' | 'right' | 'both' | 'either';
  }[];
  badges?: DiagramBadge[];
}

export type FieldViewMode = 'full' | 'half' | 'centre_square' | 'grid' | 'soccer';

export interface DrillDimensions {
  lengthM: number;
  widthM: number;
  fieldView?: FieldViewMode;
  showDimensionLines?: boolean;
  scalePlayers?: boolean;
}

export interface DiagramSpec {
  surface?: 'aussie' | 'soccer' | 'grid'; // which base playing surface to draw; default 'aussie'
  fieldView?: FieldViewMode; // 'full' | 'half' | 'centre_square' | 'grid'
  dimensions?: DrillDimensions;
  cones?: DiagramCone[];
  players?: DiagramPlayer[];
  arrows?: DiagramArrow[];
  zones?: DiagramZone[];
  contestCircle?: DiagramContestCircle;
  // Continuous animated loop paths (e.g. A->D->B->F->C->E->A or dual loops)
  loopPaths?: DrillLoopSequence[];
  // Numbered badges on paths
  numberedBadges?: DiagramBadge[];
  // Primary continuous path for single loop animations
  continuousPath?: string;
  // Ball position for each step of the drill (cycled with stepIndex % length).
  // Should have one entry per entry in `steps`, in order.
  ballPositions: { x: number; y: number }[];
}

export type AIProvider = 'claude' | 'gemini' | 'openrouter';

export interface ApiKeySettings {
  anthropicApiKey?: string;
  geminiApiKey?: string;
  openrouterApiKey?: string; // e.g. "sk-or-v1-..."
  openrouterImageApiKey?: string; // e.g. "sk-or-v1-..." optional dedicated vision API key
  openrouterModel?: string; // e.g. "meta-llama/llama-3.3-70b-instruct", "deepseek/deepseek-r1"
  openrouterImageModel?: string; // e.g. "google/gemini-2.0-flash-001", "meta-llama/llama-3.2-11b-vision-instruct"
  claudeEnabled?: boolean;
  geminiEnabled?: boolean;
  openrouterEnabled?: boolean;
  openrouterImageEnabled?: boolean;
  updatedAt?: number;
  updatedBy?: string;
}

export interface NotificationSettings {
  // Channel toggles
  emailEnabled?: boolean;
  pulseEnabled?: boolean;
  pushEnabled?: boolean;
  // SMTP transport used for the Email channel (moved here from server .env so
  // it can be managed in-app instead of editing files on the server)
  smtpHost?: string;
  smtpPort?: number;
  smtpSecure?: boolean;
  smtpUser?: string;
  smtpPass?: string;
  smtpFrom?: string;
  mailerSendApiKey?: string;
  updatedAt?: number;
  updatedBy?: string;
}

export interface DrillRunningConfig {
  activityType?: RunningActivityType;
  workSeconds: number;
  recoverySeconds: number;
  rounds: number;
  distanceMeters?: number;
  warmupSeconds?: number;
  cooldownSeconds?: number;
}

export interface Drill {
  id: string;
  title: string;
  cat: string;
  mins: number;
  players: string;
  overview: string;
  coachingNote?: string;
  drillType?: 'continuous_loop' | 'dual_loop' | 'standard';
  focusPoints?: string[];
  equipment?: string[];
  steps: [string, string][]; // [stepTitle, stepContent]
  diagram?: DiagramSpec; // optional - falls back to a generic diagram if omitted
  runningConfig?: DrillRunningConfig;
  authorUid?: string;
  authorName?: string;
  teamId?: string;
  teamName?: string;
  visibility?: 'shared' | 'team';
  updatedAt?: number;
}

export type RunningActivityType = 'Outdoor Run' | 'HIIT' | 'Mixed Cardio';
export type RunningBoundaryGoal = 'open' | 'skip' | 'time';
export type RunningIntervalGoal = 'time' | 'open';

export interface RunningWorkoutTemplate {
  id: string;
  title: string;
  activityType: RunningActivityType;
  warmup: RunningBoundaryGoal;
  warmupSeconds?: number;
  workGoalType: RunningIntervalGoal;
  workSeconds: number;
  workLabel?: string;
  recoveryGoalType: RunningIntervalGoal;
  recoverySeconds: number;
  recoveryLabel?: string;
  rounds: number;
  cooldown: RunningBoundaryGoal;
  cooldownSeconds?: number;
  notes?: string;
  updatedAt: number;
  isDefault?: boolean;
}

export interface RunningIntervalStep {
  id: string;
  kind: 'warmup' | 'work' | 'recovery' | 'cooldown';
  label: string;
  goalType: 'open' | 'time';
  durationSeconds: number; // 0 when Open
  roundIndex?: number;
  totalRounds?: number;
}

export interface ShuttleRepLog {
  round: number;
  elapsedSeconds: number;
  targetSeconds: number;
  beatCap: boolean;
  deltaSeconds: number; // positive = under cap, negative = over cap
}

export interface TrainingPlan {
  id: string;
  name: string;
  drills: string[]; // drillIds
  date?: string;
  targetMins?: number;
}

export interface TrainingState {
  view: 'library' | 'viewer' | 'plans' | 'strength' | 'timeline' | 'running';
  filter: string;
  activeId: string;
  step: number;
  motionPaused: boolean;
  plans: TrainingPlan[];
  activePlanId: string | null;
}

export type LiveActivityCategory = 'running' | 'jumping' | 'drill' | 'note';

export interface LiveActivityMetricEntry {
  id: string;
  category: LiveActivityCategory;
  activityKey: string;
  label: string;
  drillId?: string;
  playerId?: string;
  playerName?: string;
  playerNumber?: string;
  value: string;
  numericValue?: number;
  unit: string;
  rating?: number;
  tags?: string[];
  note?: string;
  recordedAt: number;
}

export interface TrainingSessionLog {
  id: string;
  teamId?: string;
  date: string;
  title: string;
  planId?: string;
  coachName?: string;
  groundCondition?: 'Dry' | 'Dewy' | 'Wet' | 'Indoor / Gym';
  attendanceCount?: number;
  sessionNote: string;
  entries: LiveActivityMetricEntry[];
  createdAt: number;
  updatedAt: number;
}

export interface TrainingCalendarEvent {
  id: string;
  teamId: string;
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  durationMins: number;
  location?: string;
  planId?: string;
  drillId?: string;
  focus?: string;
  notes?: string;
  type?: 'training' | 'fitness' | 'recovery' | 'match';
  createdBy?: string;
  createdByName?: string;
  createdAt: number;
  rsvps?: Record<string, 'going' | 'maybe' | 'unavailable'>;
}

export interface AuditLogEntry {
  ts: number;
  user: string;
  action: string;
}

export interface TeamProfile {
  id: string;
  name: string;
  createdAt: number;
  showTraining?: boolean;
  showPlayerGrowth?: boolean;
  showJarvis?: boolean;
  isInactive?: boolean;
  isDemo?: boolean;
  logoUrl?: string;
  jumperUrl?: string;
  iconUrl?: string;
  ageGroup?: string;
  defaultPlayingTemplateId?: string;
  allowedPortals?: ('app' | 'training' | 'portal')[];
}

export interface SkillAssessment {
  id: string;
  playerId: string;
  date: string; // e.g. "2026-03-01"
  seasonLabel: string; // e.g. "2025 Start of Season", "2026 Pre-Season", "2026 Mid-Season"
  // Combine Test vs General Skills Flag
  isCombineTest?: boolean;
  assessmentType?: 'Skill Assessment' | 'Combine Test';
  // InterchangeIQ Demographics
  gender?: 'Male' | 'Female';
  ageGroup?: 'U10' | 'U12' | 'U14' | 'U16' | 'U18' | 'Seniors';
  // Fitness & Combine Tests
  timeTrial2km?: string; // e.g. "08:45"
  yoyoLevel?: string; // e.g. "15.2"
  sprint20m?: string; // e.g. "3.40s"
  agilityTime?: string; // e.g. "8.65s"
  standingVerticalCm?: number; // e.g. 52
  fitnessRating: number; // 1-10
  // Kicking
  preferredFoot: 'Right' | 'Left' | 'Dual';
  kickDistanceMeters: number; // e.g. 35
  kickAccuracyRating: number; // 1-10
  oppositeFootRating: number; // 1-10
  // Fundamental Skills
  handballRating: number; // 1-10
  markingRating: number; // 1-10
  tacklingRating: number; // 1-10
  gameSenseRating: number; // 1-10
  // Position-Specific Rubric Attributes
  spoilingRating?: number; // 1-10 (FB/CHB/Ruck defensive contest)
  overheadMarkingRating?: number; // 1-10 (Overhead vs chest marking)
  crumbingRating?: number; // 1-10 (Small forward / Midfield ground ball cleanliness)
  pressureActsRating?: number; // 1-10 (Small forward / Midfield chase & tackle inside 50)
  ruckTapRating?: number; // 1-10 (Ruck tap placement & follow-up)
  leadingTimingRating?: number; // 1-10 (Key Forward leading patterns & space creation)
  snapGoalRating?: number; // 1-10 (Short snaps & set shots)
  defensiveTransitionRating?: number; // 1-10 (Running defender / Wing transition & support play)
  // InterchangeIQ Calculated Ratings
  overallInterchangeIqScore?: number; // 1.0 - 5.0
  overallRatingBadge?: 'Elite' | 'Advanced' | 'Developing' | 'Emerging' | 'Needs Development';
  // Goals & Notes
  developmentGoals: string;
  coachNotes: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  name: string;
  role: 'Provisional' | 'Coach' | 'Assistant Coach' | 'Manager' | 'Admin' | string;
  teamIds: string[];
  status?: 'Pending' | 'Active';
  invitedBy?: string;
  invitedAt?: number;
  inviteCode?: string;
  allowedFeatures?: string[];
  allowedPortals?: ('app' | 'training' | 'portal')[];
}

export interface TacticalPrompt {
  id: string;
  title: string;
  category: 'Ball Movement' | 'Defensive Structure' | 'Stoppages & Ruck' | 'Skill Benchmark' | 'Match Strategy' | 'Fitness & Conditioning' | 'Player Analysis' | 'Position Heatmap';
  promptText: string;
  focusArea?: string;
  targetUnit?: string;
  duration?: string;
  isSystemDefault?: boolean;
  createdBy?: string;
  createdAt: number;
}

export type ChannelType = 'public' | 'coach_only';

export interface ChatChannel {
  id: string;
  name: string;
  description?: string;
  teamId: string;
  type: ChannelType; // 'public' for players and parents; 'coach_only' for coaches & admins
  createdBy: string;
  createdByName: string;
  createdAt: number;
  assignedUserIds?: string[]; // Array of user UIDs assigned to this channel (must be assigned users of the team)
  isDefault?: boolean;
}

export interface ChatMessage {
  id: string;
  channelId: string;
  teamId: string;
  text: string;
  authorUid: string;
  authorName: string;
  authorRole?: string;
  createdAt: number;
  reactions?: Record<string, string[]>; // e.g. { '👍': ['uid1', 'uid2'] }
  isPinned?: boolean;
}

export function isCoachRole(role?: string): boolean {
  if (!role) return false;
  const r = role.toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return (
    r.includes('coach') ||
    r === 'admin' ||
    r === 'administrator' ||
    r === 'super admin' ||
    r === 'club admin' ||
    r === 'owner' ||
    r === 'manager' ||
    r === 'team manager'
  );
}

export type TaskType = 'attendance_match' | 'attendance_training' | 'chat_callout' | 'coach_assignment';

export interface TeamTask {
  id: string;
  teamId: string;
  title: string;
  description?: string;
  type: TaskType;
  // For attendance tasks:
  eventId?: string;
  eventDate?: string;
  eventLocation?: string;
  currentRsvp?: 'going' | 'maybe' | 'unavailable' | 'none';
  // For chat callout tasks:
  channelId?: string;
  channelName?: string;
  messageId?: string;
  messageText?: string;
  authorName?: string;
  // Assignment & Resolution:
  targetType?: 'all' | 'player' | 'coaches';
  assignedUserIds?: string[];
  dueDate?: string;
  completed?: boolean;
  completedAt?: number;
  completedBy?: string;
  createdAt: number;
  createdBy?: string;
}

