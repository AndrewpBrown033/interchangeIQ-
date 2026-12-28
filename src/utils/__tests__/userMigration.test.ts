import { describe, it, expect } from 'vitest';
import {
  buildSelfMigrationPatch,
  computeLegacyUserMigrationPlan,
  sanitizeMigratedPortals,
  type RawUserSnapshotEntry,
} from '../userMigration';
import { parseFirestoreUserDoc } from '../userRole';

function makeEntry(docId: string, raw: Record<string, unknown>): RawUserSnapshotEntry {
  return {
    docId,
    raw,
    parsed: parseFirestoreUserDoc(docId, raw, 'Member'),
  };
}

describe('sanitizeMigratedPortals', () => {
  it('strips deprecated "portal" id and keeps valid portal ids', () => {
    expect(sanitizeMigratedPortals(['portal', 'training'], 'Coach', 'Active')).toEqual(['training']);
    expect(sanitizeMigratedPortals(['portal'], 'Head Coach', 'Active')).toEqual(['app', 'training']);
    expect(sanitizeMigratedPortals(['portal'], 'Manager', 'Active')).toEqual(['app']);
    expect(sanitizeMigratedPortals(undefined, 'Admin', 'Active')).toEqual(['app', 'training']);
    expect(sanitizeMigratedPortals(['portal'], 'Provisional', 'Pending')).toEqual([]);
  });
});

describe('buildSelfMigrationPatch', () => {
  it('backfills uid, lowercase email, active status, and strips deprecated "portal" without touching role or teamIds', () => {
    const entry = makeEntry('uid-coach-1', {
      email: '  Coach.One@Club.com ',
      role: 'Coach',
      teamIds: ['t1'],
      allowedPortals: ['portal', 'app'],
    });

    const patch = buildSelfMigrationPatch(entry, {
      uid: 'uid-coach-1',
      email: 'coach.one@club.com',
      emailVerified: true,
      isAnonymous: false,
    });

    expect(patch).toEqual({
      uid: 'uid-coach-1',
      email: 'coach.one@club.com',
      status: 'Active',
      allowedPortals: ['app'],
    });
    expect(patch).not.toHaveProperty('role');
    expect(patch).not.toHaveProperty('teamIds');
  });

  it('returns null when user record is already clean', () => {
    const entry = makeEntry('uid-clean', {
      uid: 'uid-clean',
      email: 'clean@club.com',
      role: 'Coach',
      status: 'Active',
      teamIds: ['t1'],
      allowedPortals: ['app', 'training'],
    });

    expect(
      buildSelfMigrationPatch(entry, {
        uid: 'uid-clean',
        email: 'clean@club.com',
        emailVerified: true,
        isAnonymous: false,
      })
    ).toBeNull();
  });
});

describe('computeLegacyUserMigrationPlan', () => {
  it('promotes stuck owner admin docs, normalizes legacy roles, cleans deprecated portals, and merges duplicates idempotently', () => {
    const entries: RawUserSnapshotEntry[] = [
      // Stuck owner admin with Provisional + deprecated portal
      makeEntry('owner-uid', {
        email: 'Andrewpbrown@me.com',
        name: 'Andrew Brown',
        role: 'Provisional',
        teamIds: ['team-1'],
        status: 'Active',
        allowedPortals: ['portal'],
      }),
      // Duplicate active record for same coach email (legacy coach doc + auto provisional uid doc)
      makeEntry('coach-auth-uid', {
        uid: 'coach-auth-uid',
        email: 'sarah@club.org',
        name: 'sarah@club.org',
        role: 'Provisional',
        teamIds: ['team-u16'],
        status: 'Active',
      }),
      makeEntry('legacy-coach-doc', {
        email: 'Sarah@Club.org',
        name: 'Sarah Jenkins',
        role: 'head_coach',
        teamIds: ['team-u12', 'team-u14'],
        allowedPortals: ['portal', 'training'],
      }),
      // Already clean record
      makeEntry('clean-uid', {
        uid: 'clean-uid',
        email: 'clean@club.org',
        name: 'Clean Coach',
        role: 'Coach',
        teamIds: ['team-1'],
        status: 'Active',
        allowedPortals: ['app', 'training'],
      }),
    ];

    const plan = computeLegacyUserMigrationPlan(entries);

    expect(plan.deletes).toEqual([
      expect.objectContaining({
        docId: 'legacy-coach-doc',
        mergedIntoDocId: 'coach-auth-uid',
      }),
    ]);

    const ownerUpdate = plan.updates.find((u) => u.docId === 'owner-uid');
    expect(ownerUpdate?.patch).toEqual({
      uid: 'owner-uid',
      email: 'andrewpbrown@me.com',
      role: 'Admin',
      allowedPortals: ['app', 'training'],
    });

    // The uid-keyed doc survives (Firestore rules only read /users/{auth.uid}) and
    // inherits the highest role + merged teams/portals from the legacy doc.
    const coachUpdate = plan.updates.find((u) => u.docId === 'coach-auth-uid');
    expect(coachUpdate?.patch).toEqual({
      role: 'Head Coach',
      teamIds: ['team-u16', 'team-u12', 'team-u14'],
      allowedPortals: ['training'],
      name: 'Sarah Jenkins',
    });

    expect(plan.updates.find((u) => u.docId === 'clean-uid')).toBeUndefined();
  });

  it('produces zero changes when re-run against already-migrated records', () => {
    const cleanEntries = [
      makeEntry('owner-uid', {
        uid: 'owner-uid',
        email: 'andrewpbrown@me.com',
        name: 'Andrew Brown',
        role: 'Admin',
        teamIds: ['team-1'],
        status: 'Active',
        allowedPortals: ['app', 'training'],
      }),
      makeEntry('coach-uid', {
        uid: 'coach-uid',
        email: 'coach@club.org',
        name: 'Coach',
        role: 'Coach',
        teamIds: ['team-1'],
        status: 'Active',
        allowedPortals: ['app', 'training'],
      }),
    ];

    const plan = computeLegacyUserMigrationPlan(cleanEntries);
    expect(plan.updates).toEqual([]);
    expect(plan.deletes).toEqual([]);
    expect(plan.totalAffectedDocs).toBe(0);
  });
});
