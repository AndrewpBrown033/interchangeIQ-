import { describe, it, expect, beforeEach } from 'vitest';
import {
  getDefaultPortalsForRole,
  getUserAllowedPortals,
  hasPortalAccess,
  hasFeatureAccess,
  type PortalId,
} from '../accessControl';
import type { UserProfile, TeamProfile } from '../../types';

// Minimal localStorage polyfill for Node test environment
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  // @ts-expect-error test polyfill
  globalThis.localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
    key: () => null,
    length: 0,
  };
});

function user(partial: Partial<UserProfile> & Pick<UserProfile, 'uid' | 'role'>): UserProfile {
  return {
    email: partial.email ?? 'coach@example.com',
    name: partial.name ?? 'Coach',
    teamIds: partial.teamIds ?? ['team1'],
    ...partial,
  };
}

function team(partial: Partial<TeamProfile> & Pick<TeamProfile, 'id' | 'name'>): TeamProfile {
  return {
    createdAt: Date.now(),
    ...partial,
  };
}

describe('getDefaultPortalsForRole', () => {
  it('gives Admin all portals', () => {
    expect(getDefaultPortalsForRole('Admin')).toEqual(['app', 'training', 'portal']);
  });

  it('gives Coach roles all portals', () => {
    expect(getDefaultPortalsForRole('Coach')).toEqual(['app', 'training', 'portal']);
    expect(getDefaultPortalsForRole('Head Coach')).toEqual(['app', 'training', 'portal']);
    expect(getDefaultPortalsForRole('Assistant Coach')).toEqual(['app', 'training', 'portal']);
  });

  it('gives Manager app + portal only', () => {
    expect(getDefaultPortalsForRole('Manager')).toEqual(['app', 'portal']);
  });

  it('restricts player/parent/provisional to portal', () => {
    expect(getDefaultPortalsForRole('Player')).toEqual(['portal']);
    expect(getDefaultPortalsForRole('Parent')).toEqual(['portal']);
    expect(getDefaultPortalsForRole('Provisional')).toEqual(['portal']);
  });

  it('falls back to portal when role is missing', () => {
    expect(getDefaultPortalsForRole(undefined)).toEqual(['portal']);
    expect(getDefaultPortalsForRole('')).toEqual(['portal']);
  });
});

describe('getUserAllowedPortals', () => {
  it('Admin always gets all portals', () => {
    const admin = user({
      uid: 'a1',
      role: 'Admin',
      allowedPortals: ['portal'],
    });
    expect(getUserAllowedPortals(admin)).toEqual(['app', 'training', 'portal']);
  });

  it('honours explicit allowedPortals on non-admin users', () => {
    const coach = user({
      uid: 'c1',
      role: 'Coach',
      allowedPortals: ['app', 'portal'],
    });
    expect(getUserAllowedPortals(coach)).toEqual(['app', 'portal']);
  });

  it('falls back to role defaults when allowedPortals is empty', () => {
    const manager = user({ uid: 'm1', role: 'Manager', allowedPortals: [] });
    expect(getUserAllowedPortals(manager)).toEqual(['app', 'portal']);
  });

  it('reads cached portals from localStorage when user is null', () => {
    localStorage.setItem('iiq_user_allowed_portals', JSON.stringify(['portal']));
    expect(getUserAllowedPortals(null)).toEqual(['portal']);
  });

  it('defaults to all portals when user is null and cache is empty', () => {
    expect(getUserAllowedPortals(null)).toEqual(['app', 'training', 'portal']);
  });
});

describe('hasPortalAccess', () => {
  const coach = user({ uid: 'c1', role: 'Coach' });
  const parent = user({ uid: 'p1', role: 'Parent' });
  const admin = user({ uid: 'a1', role: 'Admin' });

  it('allows coach into all portals by default', () => {
    expect(hasPortalAccess('app', coach)).toBe(true);
    expect(hasPortalAccess('training', coach)).toBe(true);
    expect(hasPortalAccess('portal', coach)).toBe(true);
  });

  it('blocks parent from app and training', () => {
    expect(hasPortalAccess('app', parent)).toBe(false);
    expect(hasPortalAccess('training', parent)).toBe(false);
    expect(hasPortalAccess('portal', parent)).toBe(true);
  });

  it('Admin bypasses team portal restrictions', () => {
    const restrictedTeam = team({
      id: 't1',
      name: 'Restricted',
      allowedPortals: ['portal'],
    });
    expect(hasPortalAccess('app', admin, restrictedTeam)).toBe(true);
  });

  it('respects team.allowedPortals for non-admin', () => {
    const restrictedTeam = team({
      id: 't1',
      name: 'Restricted',
      allowedPortals: ['portal'],
    });
    expect(hasPortalAccess('app', coach, restrictedTeam)).toBe(false);
    expect(hasPortalAccess('portal', coach, restrictedTeam)).toBe(true);
  });

  it('returns false for empty portal id', () => {
    expect(hasPortalAccess('' as PortalId, coach)).toBe(false);
  });
});

describe('hasFeatureAccess', () => {
  const coach = user({ uid: 'c1', role: 'Coach' });
  const parent = user({ uid: 'p1', role: 'Parent' });
  const admin = user({ uid: 'a1', role: 'Admin' });

  it('Admin always has feature access', () => {
    expect(hasFeatureAccess('chat', admin)).toBe(true);
    expect(hasFeatureAccess('growth', admin)).toBe(true);
    expect(hasFeatureAccess('jarvis', admin)).toBe(true);
  });

  it('requires portal access for portal features', () => {
    expect(hasFeatureAccess('chat', parent)).toBe(true);
    expect(hasFeatureAccess('calendar', parent)).toBe(true);
    expect(hasFeatureAccess('growth', parent)).toBe(false);
    expect(hasFeatureAccess('training', parent)).toBe(false);
  });

  it('honours team feature flags', () => {
    const teamNoGrowth = team({
      id: 't1',
      name: 'No Growth',
      showPlayerGrowth: false,
      showTraining: true,
      showJarvis: false,
    });
    expect(hasFeatureAccess('growth', coach, teamNoGrowth)).toBe(false);
    expect(hasFeatureAccess('training', coach, teamNoGrowth)).toBe(true);
    expect(hasFeatureAccess('jarvis', coach, teamNoGrowth)).toBe(false);
  });

  it('honours user.allowedFeatures overrides', () => {
    const limited = user({
      uid: 'c2',
      role: 'Coach',
      allowedFeatures: ['chat'], // no growth / training / jarvis
    });
    expect(hasFeatureAccess('growth', limited)).toBe(false);
    expect(hasFeatureAccess('training', limited)).toBe(false);
    expect(hasFeatureAccess('jarvis', limited)).toBe(false);
  });
});
