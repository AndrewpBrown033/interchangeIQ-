import { describe, it, expect } from 'vitest';
import {
  buildOwnerAdminSyncPayload,
  collectAuthEmails,
  findPendingInviteForUser,
  getRoleRank,
  isAdminRole,
  isOwnerAdminUser,
  normalizeRole,
  parseFirestoreUserDoc,
  resolveCurrentUserProfile,
} from '../userRole';

describe('normalizeRole', () => {
  it('normalizes Admin aliases and casing', () => {
    expect(normalizeRole('Admin')).toBe('Admin');
    expect(normalizeRole('admin')).toBe('Admin');
    expect(normalizeRole('  ADMIN  ')).toBe('Admin');
    expect(normalizeRole('super_admin')).toBe('Admin');
    expect(normalizeRole('Club Admin')).toBe('Admin');
    expect(normalizeRole('administrator')).toBe('Admin');
  });

  it('normalizes coaching and management roles', () => {
    expect(normalizeRole('head_coach')).toBe('Head Coach');
    expect(normalizeRole('head coach')).toBe('Head Coach');
    expect(normalizeRole('assistant-coach')).toBe('Assistant Coach');
    expect(normalizeRole('asst coach')).toBe('Assistant Coach');
    expect(normalizeRole('coach')).toBe('Coach');
    expect(normalizeRole('team_manager')).toBe('Manager');
    expect(normalizeRole('manager')).toBe('Manager');
  });

  it('normalizes restricted roles and missing values', () => {
    expect(normalizeRole('player')).toBe('Player');
    expect(normalizeRole('guardian')).toBe('Parent');
    expect(normalizeRole('provisional')).toBe('Provisional');
    expect(normalizeRole('')).toBe('Provisional');
    expect(normalizeRole(undefined)).toBe('Provisional');
    expect(normalizeRole(null)).toBe('Provisional');
  });

  it('preserves custom non-empty role names', () => {
    expect(normalizeRole('Runner')).toBe('Runner');
    expect(normalizeRole('  S&C Lead  ')).toBe('S&C Lead');
  });
});

describe('isAdminRole and getRoleRank', () => {
  it('identifies Admin variants case-insensitively', () => {
    expect(isAdminRole('Admin')).toBe(true);
    expect(isAdminRole('admin')).toBe(true);
    expect(isAdminRole('super_admin')).toBe(true);
    expect(isAdminRole('Coach')).toBe(false);
    expect(isAdminRole('Provisional')).toBe(false);
  });

  it('ranks elevated roles strictly above Provisional', () => {
    expect(getRoleRank('Admin')).toBeGreaterThan(getRoleRank('Head Coach'));
    expect(getRoleRank('Head Coach')).toBeGreaterThan(getRoleRank('Assistant Coach'));
    expect(getRoleRank('Assistant Coach')).toBeGreaterThan(getRoleRank('Runner'));
    expect(getRoleRank('Runner')).toBeGreaterThan(getRoleRank('Player'));
    expect(getRoleRank('Player')).toBeGreaterThan(getRoleRank('Provisional'));
  });
});

describe('parseFirestoreUserDoc', () => {
  it('normalizes role, email, teamIds, and status from raw Firestore data', () => {
    const parsed = parseFirestoreUserDoc('doc-123', {
      uid: 'uid-abc',
      email: '  Andrewpbrown@me.com  ',
      name: '  Andrew Brown ',
      role: 'super_admin',
      teamIds: ['team-1', '', 42],
      status: 'active',
    });

    expect(parsed.docId).toBe('doc-123');
    expect(parsed.uid).toBe('uid-abc');
    expect(parsed.email).toBe('Andrewpbrown@me.com');
    expect(parsed.name).toBe('Andrew Brown');
    expect(parsed.role).toBe('Admin');
    expect(parsed.teamIds).toEqual(['team-1']);
    expect(parsed.status).toBe('Active');
  });

  it('defaults uid to docId when uid field is absent', () => {
    const parsed = parseFirestoreUserDoc('auth-uid-9', {
      email: 'coach@club.org',
      role: 'coach',
    });
    expect(parsed.uid).toBe('auth-uid-9');
    expect(parsed.role).toBe('Coach');
  });
});

describe('resolveCurrentUserProfile', () => {
  it('prefers an active Admin profile over a duplicate Provisional UID doc', () => {
    const records = [
      parseFirestoreUserDoc('auth-uid', {
        uid: 'auth-uid',
        email: 'andrewpbrown@me.com',
        role: 'Provisional',
        status: 'Active',
      }),
      parseFirestoreUserDoc('legacy-admin-doc', {
        uid: 'legacy-admin-doc',
        email: 'Andrewpbrown@me.com',
        role: 'admin',
        status: 'Active',
        teamIds: ['t1'],
      }),
    ];

    const resolved = resolveCurrentUserProfile(records, {
      uid: 'auth-uid',
      email: 'andrewpbrown@me.com',
    });

    expect(resolved?.role).toBe('Admin');
    expect(resolved?.docId).toBe('legacy-admin-doc');
    expect(resolved?.teamIds).toEqual(['t1']);
  });

  it('matches by Firestore docId even when stored uid field differs', () => {
    const records = [
      parseFirestoreUserDoc('auth-uid', {
        uid: 'stale-uid',
        email: 'other@example.com',
        role: 'Coach',
        status: 'Active',
      }),
    ];

    const resolved = resolveCurrentUserProfile(records, {
      uid: 'auth-uid',
      email: 'coach@example.com',
    });

    expect(resolved?.role).toBe('Coach');
    expect(resolved?.docId).toBe('auth-uid');
  });

  it('matches linked providerData email addresses', () => {
    const records = [
      parseFirestoreUserDoc('admin-doc', {
        email: 'coach.primary@me.com',
        role: 'Admin',
        status: 'Active',
      }),
    ];

    const authUser = {
      uid: 'u1',
      email: 'u1@privaterelay.appleid.com',
      providerData: [{ email: 'Coach.Primary@me.com' }],
    };

    expect(collectAuthEmails(authUser)).toEqual([
      'u1@privaterelay.appleid.com',
      'coach.primary@me.com',
    ]);

    const resolved = resolveCurrentUserProfile(records, authUser);
    expect(resolved?.role).toBe('Admin');
  });

  it('ignores Pending invite documents when resolving active role', () => {
    const records = [
      parseFirestoreUserDoc('pending-invite', {
        email: 'newcoach@club.org',
        role: 'Admin',
        status: 'pending',
      }),
    ];

    const resolved = resolveCurrentUserProfile(records, {
      uid: 'new-uid',
      email: 'newcoach@club.org',
    });

    expect(resolved).toBeNull();
  });

  it('never fabricates a profile when no Firestore record matches', () => {
    const records = [
      parseFirestoreUserDoc('someone-else', {
        email: 'someone@club.org',
        role: 'Admin',
      }),
    ];

    expect(
      resolveCurrentUserProfile(records, { uid: 'u2', email: 'unlisted@club.org' })
    ).toBeNull();
  });
});

describe('findPendingInviteForUser', () => {
  it('finds pending invite case-insensitively across auth emails and respects dismissals', () => {
    const records = [
      parseFirestoreUserDoc('inv-1', {
        email: 'Andrewpbrown@me.com',
        role: 'admin',
        status: 'pending',
        inviteCode: 'CODE123',
      }),
    ];

    const found = findPendingInviteForUser(records, {
      uid: 'u1',
      email: 'andrewpbrown@me.com',
    });
    expect(found?.role).toBe('Admin');
    expect(found?.docId).toBe('inv-1');

    const dismissed = findPendingInviteForUser(
      records,
      { uid: 'u1', email: 'andrewpbrown@me.com' },
      null,
      null,
      { 'inv-1': true }
    );
    expect(dismissed).toBeNull();
  });

  it('ignores stale Provisional pending email invites for verified owner admins', () => {
    const records = [
      parseFirestoreUserDoc('stale-prov-invite', {
        email: 'Andrewpbrown@me.com',
        role: 'Provisional',
        status: 'pending',
      }),
    ];

    const found = findPendingInviteForUser(records, {
      uid: 'owner-uid',
      email: 'andrewpbrown@me.com',
      emailVerified: true,
      isAnonymous: false,
    });
    expect(found).toBeNull();
  });
});

describe('owner admin resolution and anti-spoofing', () => {
  it('recognizes verified club owner admin emails case-insensitively and rejects unverified or spoofed sessions', () => {
    expect(
      isOwnerAdminUser({
        uid: 'u-owner',
        email: 'Andrewpbrown@me.com',
        emailVerified: true,
        isAnonymous: false,
      })
    ).toBe(true);

    expect(
      isOwnerAdminUser({
        uid: 'u-owner-2',
        email: 'andrewpbrown33@gmail.com',
        emailVerified: true,
        isAnonymous: false,
      })
    ).toBe(true);

    expect(
      isOwnerAdminUser({
        uid: 'u-unverified',
        email: 'Andrewpbrown@me.com',
        emailVerified: false,
        isAnonymous: false,
      })
    ).toBe(false);

    expect(
      isOwnerAdminUser({
        uid: 'u-anon',
        email: 'Andrewpbrown@me.com',
        emailVerified: true,
        isAnonymous: true,
      })
    ).toBe(false);

    expect(isOwnerAdminUser(null)).toBe(false);
  });

  it('upgrades a stale Provisional Firestore doc or empty collection to Admin for verified owner admin', () => {
    const staleRecords = [
      parseFirestoreUserDoc('owner-uid', {
        uid: 'owner-uid',
        email: 'andrewpbrown@me.com',
        name: 'Andrew Brown',
        role: 'Provisional',
        teamIds: ['team-u14'],
        status: 'Active',
      }),
    ];

    const upgraded = resolveCurrentUserProfile(staleRecords, {
      uid: 'owner-uid',
      email: 'Andrewpbrown@me.com',
      emailVerified: true,
      isAnonymous: false,
    });
    expect(upgraded?.role).toBe('Admin');
    expect(upgraded?.status).toBe('Active');
    expect(upgraded?.allowedPortals).toEqual(['app', 'training']);
    expect(upgraded?.teamIds).toEqual(['team-u14']);

    const synthesized = resolveCurrentUserProfile([], {
      uid: 'owner-uid',
      email: 'Andrewpbrown@me.com',
      displayName: 'Andrew Brown',
      emailVerified: true,
      isAnonymous: false,
    });
    expect(synthesized?.role).toBe('Admin');
    expect(synthesized?.uid).toBe('owner-uid');
    expect(synthesized?.allowedPortals).toEqual(['app', 'training']);
  });

  it('never elevates via spoofed fallbackEmail when Firebase Auth user is unverified or a different email', () => {
    const resolved = resolveCurrentUserProfile(
      [],
      {
        uid: 'attacker-uid',
        email: 'attacker@example.com',
        emailVerified: true,
        isAnonymous: false,
      },
      'Andrewpbrown@me.com'
    );
    expect(resolved).toBeNull();
  });

  it('builds a Firestore sync payload when owner admin doc is missing or Provisional, and returns null once Admin', () => {
    const authUser = {
      uid: 'owner-uid',
      email: 'Andrewpbrown@me.com',
      displayName: 'Andrew Brown',
      emailVerified: true,
      isAnonymous: false,
    };

    const missingPayload = buildOwnerAdminSyncPayload([], authUser, 'Andrew Brown');
    expect(missingPayload).toEqual({
      uid: 'owner-uid',
      email: 'andrewpbrown@me.com',
      name: 'Andrew Brown',
      role: 'Admin',
      teamIds: [],
      status: 'Active',
      allowedPortals: ['app', 'training'],
    });

    const stalePayload = buildOwnerAdminSyncPayload(
      [
        parseFirestoreUserDoc('owner-uid', {
          uid: 'owner-uid',
          email: 'andrewpbrown@me.com',
          name: 'Andrew Brown',
          role: 'Provisional',
          teamIds: ['team-1'],
          status: 'Active',
        }),
      ],
      authUser
    );
    expect(stalePayload?.role).toBe('Admin');
    expect(stalePayload?.teamIds).toEqual(['team-1']);

    const alreadyAdminPayload = buildOwnerAdminSyncPayload(
      [
        parseFirestoreUserDoc('owner-uid', {
          uid: 'owner-uid',
          email: 'andrewpbrown@me.com',
          role: 'Admin',
          status: 'Active',
        }),
      ],
      authUser
    );
    expect(alreadyAdminPayload).toBeNull();
  });
});

