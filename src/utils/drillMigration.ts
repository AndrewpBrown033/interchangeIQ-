import { DEFAULT_DRILLS } from '../constants';
import { Drill } from '../types';
import { parseDrillList } from './drillSerialization';

export const DRILL_LIBRARY_VERSION = '2026-team-blueprint-v2';
const DRILLS_STORAGE_KEY = 'iiq_drills';
const DRILLS_VERSION_KEY = 'iiq_drills_version';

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
 * Loads drills from localStorage and upgrades built-in team drills once
 * when DRILL_LIBRARY_VERSION advances, preserving custom coach-created drills.
 */
export function loadInitialTeamDrills(): Drill[] {
  try {
    const saved = localStorage.getItem(DRILLS_STORAGE_KEY);
    const savedVersion = localStorage.getItem(DRILLS_VERSION_KEY);

    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const parsedDrills = parseDrillList(parsed) as Drill[];
        if (savedVersion === DRILL_LIBRARY_VERSION) {
          return parsedDrills;
        }
        const upgraded = mergeRegeneratedTeamDrills(parsedDrills);
        try {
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
