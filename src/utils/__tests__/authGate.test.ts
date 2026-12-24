import { describe, it, expect, beforeEach } from 'vitest';
import {
  canOpenPortal,
  isVerifiedFirebaseUser,
  resolveChooserPortalClick,
} from '../authGate';
import type { TeamProfile, UserProfile } from '../../types';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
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

const coachUser: UserProfile = {
  uid: 'u1',
  email: 'coach@club.com',
  name: 'Coach',
  role: 'Coach',
  teamIds: ['t1'],
};

const adminUser: UserProfile = {
  uid: 'u2',
  email: 'admin@club.com',
  name: 'Admin',
  role: 'Admin',
  teamIds: ['t1'],
};

const parentUser: UserProfile = {
  uid: 'u3',
  email: 'parent@club.com',
  name: 'Parent',
  role: 'Parent',
  teamIds: ['t1'],
};

const sampleTeam: TeamProfile = {
  id: 't1',
  name: 'U14 Girls',
  createdAt: 1,
};

describe('isVerifiedFirebaseUser', () => {
  it('rejects null, undefined, anonymous, and unverified users', () => {
    expect(isVerifiedFirebaseUser(null)).toBe(false);
    expect(isVerifiedFirebaseUser(undefined)).toBe(false);
    expect(isVerifiedFirebaseUser({ uid: '1', isAnonymous: true, emailVerified: true })).toBe(false);
    expect(isVerifiedFirebaseUser({ uid: '1', isAnonymous: false, emailVerified: false })).toBe(false);
    expect(isVerifiedFirebaseUser({ uid: '1', isAnonymous: false, emailVerified: undefined })).toBe(false);
  });

  it('accepts non-anonymous email-verified users', () => {
    expect(
      isVerifiedFirebaseUser({
        uid: '1',
        email: 'coach@club.com',
        isAnonymous: false,
        emailVerified: true,
      })
    ).toBe(true);
  });
});

describe('canOpenPortal', () => {
  it('blocks every portal when unauthenticated regardless of user role or cached storage', () => {
    localStorage.setItem('iiq_authenticated', 'true');
    localStorage.setItem('iiq_user_allowed_portals', JSON.stringify(['app', 'training']));

    expect(canOpenPortal(false, 'app', adminUser, sampleTeam)).toBe(false);
    expect(canOpenPortal(false, 'training', adminUser, sampleTeam)).toBe(false);
    expect(canOpenPortal(false, 'app', coachUser, sampleTeam)).toBe(false);
    expect(canOpenPortal(false, 'training', coachUser, sampleTeam)).toBe(false);
    expect(canOpenPortal(false, 'app', null, null)).toBe(false);
    expect(canOpenPortal(false, 'training', null, null)).toBe(false);
  });

  it('allows authorized users into allowed portals once authenticated', () => {
    expect(canOpenPortal(true, 'app', coachUser, sampleTeam)).toBe(true);
    expect(canOpenPortal(true, 'training', coachUser, sampleTeam)).toBe(true);
    expect(canOpenPortal(true, 'app', adminUser, sampleTeam)).toBe(true);
    expect(canOpenPortal(true, 'training', adminUser, sampleTeam)).toBe(true);
  });

  it('still blocks unauthorized roles even when authenticated', () => {
    expect(canOpenPortal(true, 'app', parentUser, sampleTeam)).toBe(false);
    expect(canOpenPortal(true, 'training', parentUser, sampleTeam)).toBe(false);
  });
});

describe('resolveChooserPortalClick', () => {
  it('requires authentication before opening any portal card', () => {
    expect(resolveChooserPortalClick('app', false)).toEqual({
      action: 'require_auth',
      pendingTarget: 'app',
    });
    expect(resolveChooserPortalClick('training', false)).toEqual({
      action: 'require_auth',
      pendingTarget: 'training',
    });
  });

  it('opens the selected portal directly only when authenticated', () => {
    expect(resolveChooserPortalClick('app', true)).toEqual({
      action: 'open',
      target: 'app',
    });
    expect(resolveChooserPortalClick('training', true)).toEqual({
      action: 'open',
      target: 'training',
    });
  });
});
