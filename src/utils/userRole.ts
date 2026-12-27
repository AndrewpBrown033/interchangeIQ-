import type { UserProfile } from '../types';

export interface AuthUserLike {
  uid?: string | null;
  email?: string | null;
  displayName?: string | null;
  isAnonymous?: boolean | null;
  emailVerified?: boolean | null;
  providerData?: Array<{ email?: string | null }> | null;
}

export interface ParsedUserRecord extends UserProfile {
  docId: string;
}

export const OWNER_ADMIN_EMAILS: readonly string[] = [
  'andrewpbrown@me.com',
  'andrewpbrown33@gmail.com',
];

/**
 * Returns true only when the Firebase Auth user has a verified, non-anonymous session
 * whose Firebase-verified email matches a designated club owner admin address.
 */
export function isOwnerAdminUser(currentUser?: AuthUserLike | null): boolean {
  if (!currentUser || currentUser.isAnonymous) return false;
  if (currentUser.emailVerified !== true) return false;
  const verifiedEmails = collectAuthEmails(currentUser, null);
  return verifiedEmails.some((e) => OWNER_ADMIN_EMAILS.includes(e));
}

/**
 * Normalizes Firestore role strings (case, whitespace, underscores/hyphens, common aliases)
 * into canonical InterchangeIQ role labels so both portals evaluate permissions consistently.
 */
export function normalizeRole(raw?: unknown): string {
  if (typeof raw !== 'string') return 'Provisional';
  const trimmed = raw.trim();
  if (!trimmed) return 'Provisional';

  const key = trimmed.toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');

  if (
    key === 'admin' ||
    key === 'administrator' ||
    key === 'super admin' ||
    key === 'club admin' ||
    key === 'owner'
  ) {
    return 'Admin';
  }
  if (key === 'head coach' || key === 'senior coach') {
    return 'Head Coach';
  }
  if (key === 'assistant coach' || key === 'asst coach' || key === 'assistant') {
    return 'Assistant Coach';
  }
  if (key === 'coach') {
    return 'Coach';
  }
  if (key === 'manager' || key === 'team manager') {
    return 'Manager';
  }
  if (key === 'player') {
    return 'Player';
  }
  if (key === 'parent' || key === 'guardian') {
    return 'Parent';
  }
  if (key === 'provisional') {
    return 'Provisional';
  }
  return trimmed;
}

/**
 * Returns true if the given role resolves to Admin regardless of casing/formatting.
 */
export function isAdminRole(role?: unknown): boolean {
  return normalizeRole(role) === 'Admin';
}

/**
 * Ranks roles from highest privilege (Admin) down to Provisional (0)
 * so an auto-created Provisional doc cannot shadow an active elevated profile.
 */
export function getRoleRank(role?: unknown): number {
  const canonical = normalizeRole(role);
  const key = canonical.toLowerCase();
  if (key === 'admin') return 5;
  if (key === 'head coach' || key === 'coach') return 4;
  if (key === 'assistant coach' || key === 'manager') return 3;
  if (key && key !== 'provisional' && key !== 'player' && key !== 'parent') return 2;
  if (key === 'player' || key === 'parent') return 1;
  return 0;
}

export function isPendingStatus(status?: unknown): boolean {
  return typeof status === 'string' && status.trim().toLowerCase() === 'pending';
}

export function normalizeUserStatus(status?: unknown): 'Pending' | 'Active' | undefined {
  if (typeof status !== 'string') return undefined;
  const key = status.trim().toLowerCase();
  if (key === 'pending' || key === 'invited') return 'Pending';
  if (key === 'active') return 'Active';
  return undefined;
}

/**
 * Collects all normalized (trimmed, lowercase) email addresses associated with an authenticated user.
 */
export function collectAuthEmails(
  currentUser?: AuthUserLike | null,
  fallbackEmail?: string | null
): string[] {
  const seen = new Set<string>();
  const add = (value?: string | null) => {
    if (typeof value !== 'string') return;
    const norm = value.trim().toLowerCase();
    if (norm) seen.add(norm);
  };
  add(fallbackEmail);
  add(currentUser?.email);
  if (Array.isArray(currentUser?.providerData)) {
    for (const provider of currentUser.providerData) {
      add(provider?.email);
    }
  }
  return Array.from(seen);
}

/**
 * Converts a raw Firestore /users/{docId} document into a normalized ParsedUserRecord.
 */
export function parseFirestoreUserDoc(
  docId: string,
  data: Record<string, unknown>,
  fallbackName = 'Member'
): ParsedUserRecord {
  const rawEmail = typeof data.email === 'string' ? data.email.trim() : '';
  const rawName = typeof data.name === 'string' ? data.name.trim() : '';
  const rawUid = typeof data.uid === 'string' && data.uid.trim() ? data.uid.trim() : docId;
  const teamIds = Array.isArray(data.teamIds)
    ? data.teamIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    : [];
  const allowedFeatures = Array.isArray(data.allowedFeatures)
    ? data.allowedFeatures.filter((f): f is string => typeof f === 'string')
    : undefined;
  const allowedPortals = Array.isArray(data.allowedPortals)
    ? data.allowedPortals.filter(
        (p): p is 'app' | 'training' | 'portal' =>
          p === 'app' || p === 'training' || p === 'portal'
      )
    : undefined;

  return {
    docId,
    uid: rawUid,
    email: rawEmail,
    name: rawName || rawEmail || fallbackName,
    role: normalizeRole(data.role),
    teamIds,
    status: normalizeUserStatus(data.status),
    invitedBy: typeof data.invitedBy === 'string' ? data.invitedBy : undefined,
    invitedAt: typeof data.invitedAt === 'number' ? data.invitedAt : undefined,
    inviteCode: typeof data.inviteCode === 'string' ? data.inviteCode : undefined,
    allowedFeatures,
    allowedPortals,
  };
}

/**
 * Resolves the active profile for the signed-in user from Firestore user records.
 * Matches by Firestore docId, stored uid, or any normalized auth/provider email,
 * ignoring Pending invites and preferring the highest-ranked active role.
 */
export function resolveCurrentUserProfile(
  records: ReadonlyArray<UserProfile & { docId?: string }>,
  currentUser?: AuthUserLike | null,
  fallbackEmail?: string | null
): (UserProfile & { docId?: string }) | null {
  const ownerAdmin = isOwnerAdminUser(currentUser);
  const targetUid = currentUser?.uid ? currentUser.uid.trim() : '';
  const authEmails = new Set(collectAuthEmails(currentUser, fallbackEmail));
  if (!targetUid && authEmails.size === 0) return null;

  const matches: Array<UserProfile & { docId?: string }> = [];
  const seenKeys = new Set<string>();

  for (const record of records) {
    if (isPendingStatus(record.status)) continue;

    const key = record.docId ? `doc:${record.docId}` : `uid:${record.uid}:${record.email}`;
    if (seenKeys.has(key)) continue;

    const docMatchesUid = Boolean(
      targetUid && (record.docId === targetUid || record.uid === targetUid)
    );
    const recordEmail = (record.email || '').trim().toLowerCase();
    const docMatchesEmail = Boolean(recordEmail && authEmails.has(recordEmail));

    if (docMatchesUid || docMatchesEmail) {
      matches.push({
        ...record,
        role: normalizeRole(record.role),
      });
      seenKeys.add(key);
    }
  }

  if (matches.length === 0) {
    if (ownerAdmin && targetUid) {
      const verifiedEmail = collectAuthEmails(currentUser, null)[0] || '';
      return {
        docId: targetUid,
        uid: targetUid,
        email: verifiedEmail,
        name: currentUser?.displayName?.trim() || verifiedEmail.split('@')[0] || 'Admin',
        role: 'Admin',
        teamIds: [],
        status: 'Active',
        allowedPortals: ['app', 'training'],
      };
    }
    return null;
  }

  matches.sort((a, b) => {
    const rankDiff = getRoleRank(b.role) - getRoleRank(a.role);
    if (rankDiff !== 0) return rankDiff;

    const aExactDoc = targetUid && a.docId === targetUid ? 1 : 0;
    const bExactDoc = targetUid && b.docId === targetUid ? 1 : 0;
    if (aExactDoc !== bExactDoc) return bExactDoc - aExactDoc;

    const aExactUid = targetUid && a.uid === targetUid ? 1 : 0;
    const bExactUid = targetUid && b.uid === targetUid ? 1 : 0;
    if (aExactUid !== bExactUid) return bExactUid - aExactUid;

    return 0;
  });

  const best = matches[0];
  if (ownerAdmin && !isAdminRole(best.role)) {
    return {
      ...best,
      role: 'Admin',
      status: 'Active',
      allowedPortals: ['app', 'training'],
    };
  }

  return best;
}

/**
 * Returns the Firestore payload needed to promote/create the verified owner admin's
 * /users/{uid} document if the persisted Firestore record is missing or not yet Admin.
 */
export function buildOwnerAdminSyncPayload(
  records: ReadonlyArray<UserProfile & { docId?: string }>,
  currentUser?: AuthUserLike | null,
  fallbackName?: string | null
): UserProfile | null {
  if (!isOwnerAdminUser(currentUser) || !currentUser?.uid) return null;
  const uid = currentUser.uid.trim();
  if (!uid) return null;

  const uidRecord = records.find((r) => r.docId === uid || r.uid === uid);
  if (uidRecord && isAdminRole(uidRecord.role) && uidRecord.status !== 'Pending') {
    return null;
  }

  const verifiedEmail = collectAuthEmails(currentUser, null)[0] || '';
  if (!verifiedEmail) return null;

  return {
    uid,
    email: verifiedEmail,
    name: uidRecord?.name || fallbackName?.trim() || currentUser.displayName?.trim() || 'Andrew Brown',
    role: 'Admin',
    teamIds: Array.isArray(uidRecord?.teamIds) ? uidRecord.teamIds : [],
    status: 'Active',
    allowedPortals: ['app', 'training'],
  };
}

/**
 * Finds the best matching Pending invitation for the signed-in user by invite code or email.
 */
export function findPendingInviteForUser(
  records: ReadonlyArray<UserProfile & { docId?: string }>,
  currentUser?: AuthUserLike | null,
  fallbackEmail?: string | null,
  inviteCodeFromUrl?: string | null,
  dismissedInviteIds?: Record<string, boolean>
): (UserProfile & { docId?: string }) | null {
  const isDismissed = (r: UserProfile & { docId?: string }) =>
    Boolean(dismissedInviteIds?.[r.uid] || (r.docId && dismissedInviteIds?.[r.docId]));

  if (inviteCodeFromUrl) {
    const codeMatch = records.find(
      (r) =>
        isPendingStatus(r.status) &&
        !isDismissed(r) &&
        (r.inviteCode === inviteCodeFromUrl || r.uid === inviteCodeFromUrl || r.docId === inviteCodeFromUrl)
    );
    if (codeMatch) {
      return { ...codeMatch, role: normalizeRole(codeMatch.role) };
    }
  }

  const authEmails = new Set(collectAuthEmails(currentUser, fallbackEmail));
  if (authEmails.size === 0) return null;

  const ownerAdmin = isOwnerAdminUser(currentUser);
  const emailMatches = records.filter(
    (r) =>
      isPendingStatus(r.status) &&
      !isDismissed(r) &&
      authEmails.has((r.email || '').trim().toLowerCase()) &&
      (!ownerAdmin || isAdminRole(r.role))
  );
  if (emailMatches.length === 0) return null;

  emailMatches.sort((a, b) => getRoleRank(b.role) - getRoleRank(a.role));
  return { ...emailMatches[0], role: normalizeRole(emailMatches[0].role) };
}
