import type { UserProfile } from '../types';
import { getDefaultPortalsForRole, type PortalId } from './accessControl';
import {
  OWNER_ADMIN_EMAILS,
  getRoleRank,
  isAdminRole,
  isOwnerAdminUser,
  isPendingStatus,
  normalizeRole,
  normalizeUserStatus,
  type AuthUserLike,
  type ParsedUserRecord,
} from './userRole';

export interface RawUserSnapshotEntry {
  docId: string;
  raw: Record<string, unknown>;
  parsed: ParsedUserRecord;
}

export interface MigrationUpdateOp {
  docId: string;
  patch: Record<string, unknown>;
  reasons: string[];
}

export interface MigrationDeleteOp {
  docId: string;
  mergedIntoDocId: string;
  reasons: string[];
}

export interface LegacyUserMigrationPlan {
  updates: MigrationUpdateOp[];
  deletes: MigrationDeleteOp[];
  totalAffectedDocs: number;
}

function arraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Sanitizes portal IDs, removing deprecated 'portal' values and optionally backfilling
 * role defaults for active non-restricted users when no valid portals remain.
 */
export function sanitizeMigratedPortals(
  rawPortals: unknown,
  canonicalRole: string,
  status?: 'Pending' | 'Active'
): PortalId[] {
  if (isAdminRole(canonicalRole) && status !== 'Pending') {
    return ['app', 'training'];
  }

  const valid: PortalId[] = [];
  if (Array.isArray(rawPortals)) {
    for (const item of rawPortals) {
      if ((item === 'app' || item === 'training') && !valid.includes(item)) {
        valid.push(item);
      }
    }
  }

  if (valid.length > 0) return valid;

  if (status !== 'Pending') {
    return getDefaultPortalsForRole(canonicalRole);
  }
  return [];
}

/**
 * Builds a Firestore-rules-compliant self-migration patch for the currently signed-in
 * user's own `/users/{uid}` document. Never modifies `role` or `teamIds` for ordinary users.
 */
export function buildSelfMigrationPatch(
  entry: RawUserSnapshotEntry | null | undefined,
  currentUser?: AuthUserLike | null
): Record<string, unknown> | null {
  if (!entry || !currentUser || currentUser.isAnonymous || !currentUser.uid) return null;
  if (entry.docId !== currentUser.uid) return null;
  // Owner admin promotion is handled separately by buildOwnerAdminSyncPayload
  if (isOwnerAdminUser(currentUser)) return null;
  if (isPendingStatus(entry.raw.status)) return null;

  const patch: Record<string, unknown> = {};
  const raw = entry.raw;

  if (typeof raw.uid !== 'string' || raw.uid.trim() !== currentUser.uid) {
    patch.uid = currentUser.uid;
  }

  const rawEmail = typeof raw.email === 'string' ? raw.email : '';
  const normEmail = rawEmail.trim().toLowerCase();
  if (normEmail && rawEmail !== normEmail) {
    patch.email = normEmail;
  }

  const normStatus = normalizeUserStatus(raw.status) || 'Active';
  if (raw.status !== normStatus) {
    patch.status = normStatus;
  }

  const canonicalRole = normalizeRole(raw.role);
  const hasDeprecatedPortal =
    Array.isArray(raw.allowedPortals) && raw.allowedPortals.includes('portal');
  const cleanPortals = sanitizeMigratedPortals(raw.allowedPortals, canonicalRole, normStatus);

  if (hasDeprecatedPortal) {
    patch.allowedPortals = cleanPortals;
  } else if (
    !Array.isArray(raw.allowedPortals) &&
    cleanPortals.length > 0
  ) {
    patch.allowedPortals = cleanPortals;
  }

  return Object.keys(patch).length > 0 ? patch : null;
}

/**
 * Computes an idempotent migration plan across raw `/users/*` Firestore documents
 * for the `interchangeiq` database:
 *  - Promotes any owner admin records stuck on Provisional/Pending to Admin + Active
 *  - Normalizes legacy role casing/aliases (e.g. `head_coach` -> `Head Coach`)
 *  - Backfills missing `uid`, `status`, and cleans deprecated `'portal'` portal entries
 *  - Merges duplicate active email documents into the primary UID document
 */
export function computeLegacyUserMigrationPlan(
  entries: ReadonlyArray<RawUserSnapshotEntry>
): LegacyUserMigrationPlan {
  const updatesByDoc = new Map<string, { patch: Record<string, unknown>; reasons: Set<string> }>();
  const deletes: MigrationDeleteOp[] = [];
  const deleteIds = new Set<string>();
  const mergedRoleByDoc = new Map<string, string>();

  const ensureUpdate = (docId: string) => {
    let cur = updatesByDoc.get(docId);
    if (!cur) {
      cur = { patch: {}, reasons: new Set<string>() };
      updatesByDoc.set(docId, cur);
    }
    return cur;
  };

  // Step 1: Detect duplicate active records sharing the same lowercase email
  const activeByEmail = new Map<string, RawUserSnapshotEntry[]>();
  for (const entry of entries) {
    if (isPendingStatus(entry.parsed.status)) continue;
    const emailLower = (entry.parsed.email || '').trim().toLowerCase();
    if (!emailLower) continue;
    const group = activeByEmail.get(emailLower) || [];
    group.push(entry);
    activeByEmail.set(emailLower, group);
  }

  for (const [emailLower, group] of activeByEmail.entries()) {
    if (group.length < 2) continue;

    // Pick the surviving record. Firestore rules (isAdmin / isCoachOrAdmin / myTeamIds) only ever
    // read /users/{request.auth.uid}, so the survivor MUST be the uid-keyed doc when one exists.
    // Previously the highest-ranked legacy doc survived and the uid doc was deleted, which left
    // admins/coaches with no profile at the rules layer (treated as Provisional / no access).
    // The highest role among the group is merged into the survivor below.
    const sorted = [...group].sort((a, b) => {
      const aUidDoc = a.raw.uid === a.docId ? 1 : 0;
      const bUidDoc = b.raw.uid === b.docId ? 1 : 0;
      if (aUidDoc !== bUidDoc) return bUidDoc - aUidDoc;

      const rankDiff = getRoleRank(b.parsed.role) - getRoleRank(a.parsed.role);
      if (rankDiff !== 0) return rankDiff;

      return b.parsed.teamIds.length - a.parsed.teamIds.length;
    });

    const primary = sorted[0];
    const bestRoleEntry = [...group].sort(
      (a, b) => getRoleRank(b.parsed.role) - getRoleRank(a.parsed.role)
    )[0];
    const mergedRole = bestRoleEntry.parsed.role;
    const mergedTeams = Array.from(
      new Set(sorted.flatMap((item) => item.parsed.teamIds))
    );
    const mergedPortals = Array.from(
      new Set(
        sorted.flatMap((item) =>
          sanitizeMigratedPortals(item.raw.allowedPortals, item.parsed.role, 'Active')
        )
      )
    ) as PortalId[];

    const bestName =
      sorted.find((item) => item.parsed.name && !item.parsed.name.includes('@'))?.parsed.name ||
      primary.parsed.name;

    const primaryUpdate = ensureUpdate(primary.docId);
    mergedRoleByDoc.set(primary.docId, mergedRole);
    if (normalizeRole(primary.raw.role) !== mergedRole) {
      primaryUpdate.patch.role = mergedRole;
      primaryUpdate.reasons.add(`Kept highest role (${mergedRole}) from duplicate ${emailLower} records`);
    }
    if (!arraysEqual(primary.parsed.teamIds, mergedTeams)) {
      primaryUpdate.patch.teamIds = mergedTeams;
      primaryUpdate.reasons.add(`Merged teams for duplicate ${emailLower} records`);
    }
    if (mergedPortals.length > 0 && !arraysEqual(primary.parsed.allowedPortals || [], mergedPortals)) {
      primaryUpdate.patch.allowedPortals = mergedPortals;
      primaryUpdate.reasons.add(`Merged portal access for duplicate ${emailLower} records`);
    }
    if (bestName && primary.raw.name !== bestName) {
      primaryUpdate.patch.name = bestName;
      primaryUpdate.reasons.add('Preserved non-email display name during merge');
    }

    for (let i = 1; i < sorted.length; i++) {
      const dup = sorted[i];
      deleteIds.add(dup.docId);
      deletes.push({
        docId: dup.docId,
        mergedIntoDocId: primary.docId,
        reasons: [`Duplicate active record for ${emailLower} merged into ${primary.docId}`],
      });
    }
  }

  // Step 2: Normalize remaining records
  for (const entry of entries) {
    if (deleteIds.has(entry.docId)) continue;
    const raw = entry.raw;
    const reasons: string[] = [];
    const patch: Record<string, unknown> = {};

    const rawEmail = typeof raw.email === 'string' ? raw.email : '';
    const emailLower = rawEmail.trim().toLowerCase();
    if (emailLower && rawEmail !== emailLower) {
      patch.email = emailLower;
      reasons.push('Normalized email casing/whitespace');
    }

    const isOwner = Boolean(emailLower && OWNER_ADMIN_EMAILS.includes(emailLower));
    const currentStatus = normalizeUserStatus(raw.status) || 'Active';
    const nextStatus: 'Pending' | 'Active' = isOwner ? 'Active' : currentStatus;
    if (raw.status !== nextStatus) {
      patch.status = nextStatus;
      reasons.push(isOwner ? 'Activated owner admin status' : `Backfilled status (${nextStatus})`);
    }

    const canonicalRole = isOwner ? 'Admin' : mergedRoleByDoc.get(entry.docId) ?? normalizeRole(raw.role);
    if (raw.role !== canonicalRole) {
      patch.role = canonicalRole;
      reasons.push(`Normalized role to ${canonicalRole}`);
    }

    if (nextStatus !== 'Pending' && (typeof raw.uid !== 'string' || raw.uid.trim() !== entry.parsed.uid)) {
      patch.uid = entry.parsed.uid || entry.docId;
      reasons.push('Backfilled uid field');
    }

    const cleanPortals = sanitizeMigratedPortals(raw.allowedPortals, canonicalRole, nextStatus);
    const hasRawPortalArray = Array.isArray(raw.allowedPortals);
    const rawPortalStrings = hasRawPortalArray
      ? (raw.allowedPortals as unknown[]).filter((v): v is string => typeof v === 'string')
      : [];
    const hasDeprecatedPortal = rawPortalStrings.includes('portal');

    if (isOwner) {
      if (!arraysEqual(rawPortalStrings, ['app', 'training'])) {
        patch.allowedPortals = ['app', 'training'];
        reasons.push('Granted owner admin access to all portals');
      }
    } else if (
      !updatesByDoc.get(entry.docId)?.patch.allowedPortals &&
      (hasDeprecatedPortal || (!hasRawPortalArray && cleanPortals.length > 0))
    ) {
      patch.allowedPortals = cleanPortals;
      reasons.push(
        hasDeprecatedPortal
          ? 'Removed deprecated legacy portal identifier'
          : 'Backfilled default allowedPortals from role'
      );
    }

    if (reasons.length > 0) {
      const target = ensureUpdate(entry.docId);
      Object.assign(target.patch, patch);
      reasons.forEach((r) => target.reasons.add(r));
    }
  }

  const updates: MigrationUpdateOp[] = Array.from(updatesByDoc.entries())
    .filter(([, val]) => Object.keys(val.patch).length > 0)
    .map(([docId, val]) => ({
      docId,
      patch: val.patch,
      reasons: Array.from(val.reasons),
    }));

  return {
    updates,
    deletes,
    totalAffectedDocs: updates.length + deletes.length,
  };
}
