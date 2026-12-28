import { describe, it, expect, beforeEach } from 'vitest';
import { DEFAULT_DRILLS } from '../../constants';
import { Drill } from '../../types';
import {
  DRILL_LIBRARY_VERSION,
  loadInitialTeamDrills,
  loadSyncedTrainingState,
  mergeRegeneratedTeamDrills,
  needsDrillCatalogUpgrade,
  resolveSynchronizedDrills,
} from '../drillMigration';

const storageMap = new Map<string, string>();
const mockLocalStorage = {
  getItem: (key: string) => (storageMap.has(key) ? storageMap.get(key)! : null),
  setItem: (key: string, val: string) => {
    storageMap.set(key, String(val));
  },
  removeItem: (key: string) => {
    storageMap.delete(key);
  },
  clear: () => {
    storageMap.clear();
  },
};
Object.defineProperty(globalThis, 'localStorage', {
  value: mockLocalStorage,
  configurable: true,
});

describe('drillMigration & regenerated DEFAULT_DRILLS', () => {
  beforeEach(() => {
    storageMap.clear();
  });

  it('includes a complete blueprint specification for every regenerated team drill', () => {
    expect(DEFAULT_DRILLS.length).toBeGreaterThanOrEqual(14);

    const seenIds = new Set<string>();
    for (const drill of DEFAULT_DRILLS) {
      expect(drill.id).toBeTruthy();
      expect(seenIds.has(drill.id)).toBe(false);
      seenIds.add(drill.id);

      expect(drill.title.length).toBeGreaterThan(3);
      expect(drill.overview.length).toBeGreaterThan(10);
      expect(drill.coachingNote && drill.coachingNote.length).toBeGreaterThan(10);
      expect(Array.isArray(drill.focusPoints) && drill.focusPoints.length).toBeGreaterThanOrEqual(2);
      expect(Array.isArray(drill.equipment) && drill.equipment.length).toBeGreaterThanOrEqual(1);
      expect(drill.steps.length).toBeGreaterThanOrEqual(3);

      expect(drill.diagram).toBeDefined();
      expect(drill.diagram?.fieldView).toBeTruthy();
      expect(drill.diagram?.dimensions?.lengthM).toBeGreaterThan(0);
      expect(drill.diagram?.dimensions?.widthM).toBeGreaterThan(0);
      const minPlayers = drill.id.startsWith('solo-') ? 1 : 3;
      expect(drill.diagram?.players?.length).toBeGreaterThanOrEqual(minPlayers);
      expect(drill.diagram?.ballPositions?.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('upgrades legacy default drills while preserving custom coach drills', () => {
    const legacyDrill: Drill = {
      id: 'hot-spot-kick',
      title: 'Old Hot Spot',
      cat: 'Old',
      mins: 10,
      players: '6',
      overview: 'Legacy',
      steps: [['Setup', 'Legacy step']],
    };
    const customDrill: Drill = {
      id: 'custom-coach-drill-99',
      title: 'Coach Custom Exit Drill',
      cat: 'Custom',
      mins: 14,
      players: '12',
      overview: 'Custom team exit structure.',
      steps: [['Phase 1', 'Win stoppage and exit wide.']],
    };

    const merged = mergeRegeneratedTeamDrills([legacyDrill, customDrill]);
    expect(merged.some((d) => d.id === 'custom-coach-drill-99')).toBe(true);
    expect(merged.some((d) => d.id === 'hot-spot-kick')).toBe(false);
    expect(merged.some((d) => d.id === 'corridor-overlap-chain')).toBe(true);
    expect(merged.length).toBe(DEFAULT_DRILLS.length + 1);
  });

  it('auto-upgrades cached legacy localStorage drills once when version changes', () => {
    const customDrill: Drill = {
      id: 'my-squad-special',
      title: 'My Squad Special',
      cat: 'Custom',
      mins: 10,
      players: '8',
      overview: 'Special drill',
      steps: [['Step 1', 'Run']],
    };
    const legacyDefault: Drill = {
      id: 'criss-cross-handball',
      title: 'Legacy Criss Cross',
      cat: 'Skills',
      mins: 10,
      players: '8',
      overview: 'Old',
      steps: [['Step 1', 'Old']],
    };

    localStorage.setItem('iiq_drills', JSON.stringify([legacyDefault, customDrill]));

    const loaded = loadInitialTeamDrills();
    expect(localStorage.getItem('iiq_drills_version')).toBe(DRILL_LIBRARY_VERSION);
    expect(loaded.some((d) => d.id === 'my-squad-special')).toBe(true);
    expect(loaded.some((d) => d.id === 'criss-cross-handball')).toBe(false);
    expect(loaded.length).toBe(DEFAULT_DRILLS.length + 1);
  });

  it('detects stale Firestore drills lacking complete blueprints even when local version matches', () => {
    localStorage.setItem('iiq_drills_version', DRILL_LIBRARY_VERSION);
    const partialCopy: Drill = {
      ...DEFAULT_DRILLS[0],
      diagram: undefined,
    };
    const customDrill: Drill = {
      id: 'custom-club-cone-drill',
      title: 'Club Cone Drill',
      cat: 'Custom',
      mins: 12,
      players: '10',
      overview: 'Custom club setup.',
      steps: [['Step 1', 'Move the ball quickly.']],
    };

    expect(needsDrillCatalogUpgrade([partialCopy, customDrill])).toBe(true);

    const resolved = resolveSynchronizedDrills([partialCopy, customDrill]);
    expect(resolved.upgraded).toBe(true);
    expect(resolved.drills.some((d) => d.id === 'custom-club-cone-drill')).toBe(true);
    expect(resolved.drills[0].diagram?.players?.length).toBeGreaterThanOrEqual(3);

    const alreadyFresh = resolveSynchronizedDrills([...DEFAULT_DRILLS, customDrill]);
    expect(alreadyFresh.upgraded).toBe(false);
    expect(alreadyFresh.drills.length).toBe(DEFAULT_DRILLS.length + 1);
  });

  it('provides unified default session plans and valid active drill in loadSyncedTrainingState', () => {
    const state = loadSyncedTrainingState(DEFAULT_DRILLS);
    expect(state.view).toBe('viewer');
    expect(state.plans.some((p) => p.id === 'tp_standard_60')).toBe(true);
    expect(state.plans.some((p) => p.id === 'tp_warmup_30')).toBe(true);
    expect(state.activePlanId).toBe('tp_standard_60');
    expect(DEFAULT_DRILLS.some((d) => d.id === state.activeId)).toBe(true);
  });
});

