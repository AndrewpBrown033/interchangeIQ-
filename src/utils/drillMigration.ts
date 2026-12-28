import { DEFAULT_DRILLS } from '../constants';
import { SOLO_8WK_PLAN } from '../data/soloTrainingPlan';
import { Drill, TrainingState } from '../types';
import { parseDrillList } from './drillSerialization';

export const DRILL_LIBRARY_VERSION = '2026-team-blueprint-v4';
const DRILLS_STORAGE_KEY = 'iiq_drills';
const DRILLS_VERSION_KEY = 'iiq_drills_version';
const TRAINING_STATE_KEY = 'iiq_training_state';

const LEGACY_DEFAULT_DRILL_IDS = new Set([
  'drill-abc-loop',
  'five-person-diamond',
  'one-v-one-kick-tennis',
  'hot-spot-kick',
  'criss-cross-handball',
  'marking-contest',
  'three-man-weave',
  'handball-soccer',
  'eight-point-front-square',
  'switch-through-centre',
  'crumbing-triangle',
  'red-rover-handball',
  'decision-making-lanework',
  'loose-ball-1on1',
  'kick-follow-up-hands',
  'backdoor-switch-handball',
  'kick-to-space-numbers',
  'huddle-and-break',
  'left-right-combo',
  'tap-and-crumb',
  'shuttle-run-stop-kick',
  'second-effort-circuit',
  'inside-runners',
  'front-square-cutover',
  'fat-side-avenue',
  'draw-the-opponent',
  'rolling-ball-rising-handball',
  'hashtag-drill',
  'circle-work',
  'diamond-drill',
  'chaos-ball',
  'numbers-game',
  'wave-drill',
  'front-and-centre',
]);

export function hasCompleteBlueprint(drill: Drill | undefined | null): boolean {
  if (!drill) return false;
  return Boolean(
    drill.diagram?.fieldView &&
      drill.diagram?.dimensions?.lengthM &&
      drill.diagram?.dimensions?.widthM &&
      drill.coachingNote &&
      Array.isArray(drill.focusPoints) &&
      drill.focusPoints.length > 0 &&
      Array.isArray(drill.equipment) &&
      drill.equipment.length > 0 &&
      Array.isArray(drill.diagram?.players) &&
      drill.diagram.players.length > 0
  );
}

/**
 * Returns true if the supplied drill list contains pre-migration legacy defaults,
 * misses regenerated built-in team drills, or holds outdated built-in copies
 * lacking complete tactical blueprint specs.
 */
export function needsDrillCatalogUpgrade(existingDrills: Drill[] | null | undefined): boolean {
  if (!Array.isArray(existingDrills) || existingDrills.length === 0) return true;
  const defaultIds = new Set(DEFAULT_DRILLS.map((d) => d.id));
  const existingById = new Map(existingDrills.map((d) => [d.id, d]));

  for (const d of existingDrills) {
    if (d && d.id && LEGACY_DEFAULT_DRILL_IDS.has(d.id) && !defaultIds.has(d.id)) {
      return true;
    }
  }

  for (const def of DEFAULT_DRILLS) {
    const existing = existingById.get(def.id);
    if (!existing || !hasCompleteBlueprint(existing)) {
      return true;
    }
  }

  return false;
}

/**
 * Merges regenerated team DEFAULT_DRILLS with any custom coach-created drills
 * (drills whose ID is not part of the built-in default catalog).
 */
export function mergeRegeneratedTeamDrills(existingDrills: Drill[]): Drill[] {
  const defaultIds = new Set(DEFAULT_DRILLS.map((d) => d.id));
  const customDrills = (existingDrills || []).filter(
    (d) => d && d.id && !LEGACY_DEFAULT_DRILL_IDS.has(d.id) && !defaultIds.has(d.id)
  );
  return [...DEFAULT_DRILLS, ...customDrills];
}

/**
 * Normalizes a raw drill list (e.g. from Firestore or localStorage) and automatically
 * upgrades legacy/incomplete built-in team drills while preserving custom coach drills.
 */
export function resolveSynchronizedDrills(rawDrills: unknown): {
  drills: Drill[];
  upgraded: boolean;
} {
  if (!Array.isArray(rawDrills) || rawDrills.length === 0) {
    return { drills: DEFAULT_DRILLS, upgraded: false };
  }
  const parsedDrills = parseDrillList(rawDrills as any[]) as Drill[];
  if (needsDrillCatalogUpgrade(parsedDrills)) {
    return {
      drills: mergeRegeneratedTeamDrills(parsedDrills),
      upgraded: true,
    };
  }
  return { drills: parsedDrills, upgraded: false };
}

/**
 * Loads drills from localStorage and upgrades built-in team drills when
 * DRILL_LIBRARY_VERSION advances or legacy/incomplete team drills remain.
 */
export function loadInitialTeamDrills(): Drill[] {
  try {
    const saved = localStorage.getItem(DRILLS_STORAGE_KEY);
    const savedVersion = localStorage.getItem(DRILLS_VERSION_KEY);

    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const parsedDrills = parseDrillList(parsed) as Drill[];
        if (savedVersion === DRILL_LIBRARY_VERSION && !needsDrillCatalogUpgrade(parsedDrills)) {
          return parsedDrills;
        }
        const upgraded = mergeRegeneratedTeamDrills(parsedDrills);
        try {
          localStorage.setItem(DRILLS_STORAGE_KEY, JSON.stringify(upgraded));
          localStorage.setItem(DRILLS_VERSION_KEY, DRILL_LIBRARY_VERSION);
        } catch {}
        return upgraded;
      }
    }

    try {
      localStorage.setItem(DRILLS_VERSION_KEY, DRILL_LIBRARY_VERSION);
    } catch {}
  } catch {
    // ignore storage errors
  }
  return DEFAULT_DRILLS;
}

export function createDefaultTrainingState(drills: Drill[] = DEFAULT_DRILLS): TrainingState {
  const catalog = drills.length > 0 ? drills : DEFAULT_DRILLS;
  const defaultPlanIds = [
    catalog[0]?.id,
    catalog[2]?.id,
    catalog[3]?.id,
    catalog[1]?.id,
  ].filter(Boolean) as string[];

  return {
    view: 'viewer',
    filter: 'All',
    activeId: catalog[0]?.id || 'drill-abc-loop',
    step: 0,
    motionPaused: false,
    plans: [
      {
        id: 'tp_standard_60',
        name: '60-Min Game Readiness & Clearance Session',
        drills: defaultPlanIds,
      },
      {
        id: 'tp_warmup_30',
        name: '30-Min Dynamic Skills & Corridor Warmup',
        drills: defaultPlanIds.slice(0, 2),
      },
      {
        id: SOLO_8WK_PLAN.id,
        name: SOLO_8WK_PLAN.name,
        drills: [...SOLO_8WK_PLAN.drills],
      },
    ],
    activePlanId: 'tp_standard_60',
  };
}

export function loadSyncedTrainingState(drills: Drill[] = DEFAULT_DRILLS): TrainingState {
  const fallback = createDefaultTrainingState(drills);
  const validIds = new Set((drills.length > 0 ? drills : DEFAULT_DRILLS).map((d) => d.id));
  try {
    const saved = localStorage.getItem(TRAINING_STATE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object') {
        const rawPlans: TrainingState['plans'] =
          Array.isArray(parsed.plans) && parsed.plans.length > 0 ? parsed.plans : fallback.plans;
        const hasSoloPlan = rawPlans.some((p) => p && p.id === SOLO_8WK_PLAN.id);
        const plans = hasSoloPlan
          ? rawPlans
          : [
              ...rawPlans,
              {
                id: SOLO_8WK_PLAN.id,
                name: SOLO_8WK_PLAN.name,
                drills: [...SOLO_8WK_PLAN.drills],
              },
            ];
        const activePlanId =
          parsed.activePlanId && plans.some((p: any) => p.id === parsed.activePlanId)
            ? parsed.activePlanId
            : plans[0]?.id || null;
        return {
          ...fallback,
          ...parsed,
          activeId: validIds.has(parsed.activeId) ? parsed.activeId : fallback.activeId,
          plans,
          activePlanId,
        };
      }
    }
  } catch {
    // ignore
  }
  return fallback;
}
