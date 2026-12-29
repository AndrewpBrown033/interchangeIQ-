import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  limit,
  onSnapshot,
  query,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import type { Drill } from '../types';
import { parseDrillList, sanitizeDrillList } from './drillSerialization';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionChecked = false;
export async function testFirestoreConnection(): Promise<void> {
  if (connectionChecked) return;
  connectionChecked = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

const SHARED_DRILLS_CACHE_KEY = 'iiq_shared_drills_cache_v1';

export function toSafeDrillId(rawId: string): string {
  const cleaned = String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  return cleaned || `drill-${Date.now()}`;
}

export function loadCachedSharedDrills(): Drill[] {
  try {
    const raw = localStorage.getItem(SHARED_DRILLS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parseDrillList(parsed) as Drill[];
  } catch {
    return [];
  }
}

export function saveCachedSharedDrills(drills: Drill[]): void {
  try {
    localStorage.setItem(SHARED_DRILLS_CACHE_KEY, JSON.stringify(sanitizeDrillList(drills)));
  } catch {
    // ignore storage limits
  }
}

export interface SharedDrillWriteContext {
  authorUid?: string;
  authorName?: string;
  teamId?: string;
  teamName?: string;
}

function buildSharedDrillDocument(
  drill: Drill,
  ctx: SharedDrillWriteContext
): Record<string, unknown> {
  const safeId = toSafeDrillId(drill.id);
  const uid = ctx.authorUid || auth.currentUser?.uid || drill.authorUid || 'local-coach';
  const [sanitized] = sanitizeDrillList([{ ...drill, id: safeId }]);
  const payload: Record<string, unknown> = {
    id: safeId,
    title: String(sanitized.title || drill.title || 'Custom Drill').slice(0, 160),
    cat: String(sanitized.cat || drill.cat || 'General').slice(0, 80),
    mins: Math.max(1, Math.min(180, Number(sanitized.mins) || 10)),
    players: String(sanitized.players || 'Squad').slice(0, 80),
    overview: String(sanitized.overview || '').slice(0, 2000),
    coachingNote: String(sanitized.coachingNote || '').slice(0, 2000),
    drillType: String(sanitized.drillType || 'standard').slice(0, 40),
    focusPoints: Array.isArray(sanitized.focusPoints) ? sanitized.focusPoints.slice(0, 30) : [],
    equipment: Array.isArray(sanitized.equipment) ? sanitized.equipment.slice(0, 30) : [],
    steps: Array.isArray(sanitized.steps) ? sanitized.steps.slice(0, 40) : [],
    diagram: sanitized.diagram ?? null,
    authorUid: String(uid).slice(0, 128),
    authorName: String(drill.authorName || ctx.authorName || 'Coach').slice(0, 120),
    teamId: String(drill.teamId || ctx.teamId || 'default').slice(0, 128),
    teamName: String(drill.teamName || ctx.teamName || 'Team').slice(0, 120),
    visibility: drill.visibility === 'team' ? 'team' : 'shared',
    updatedAt: Date.now(),
  };

  if (sanitized.runningConfig) {
    payload.runningConfig = sanitized.runningConfig;
  }

  return payload;
}

export async function saveDrillToSharedDatabase(
  drill: Drill,
  ctx: SharedDrillWriteContext = {}
): Promise<Drill> {
  const safeId = toSafeDrillId(drill.id);
  const enriched: Drill = {
    ...drill,
    id: safeId,
    authorUid: ctx.authorUid || auth.currentUser?.uid || drill.authorUid,
    authorName: drill.authorName || ctx.authorName || 'Coach',
    teamId: drill.teamId || ctx.teamId,
    teamName: drill.teamName || ctx.teamName,
    visibility: drill.visibility || 'shared',
    updatedAt: Date.now(),
  };

  const cached = loadCachedSharedDrills();
  const nextCache = [enriched, ...cached.filter((d) => d.id !== enriched.id)].slice(0, 120);
  saveCachedSharedDrills(nextCache);

  if (!auth.currentUser) {
    return enriched;
  }

  const path = `sharedDrills/${safeId}`;
  try {
    const payload = buildSharedDrillDocument(enriched, {
      ...ctx,
      authorUid: auth.currentUser.uid,
    });
    await setDoc(doc(db, 'sharedDrills', safeId), payload, { merge: true });
    return enriched;
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.WRITE, path);
    } catch {
      // Keep local cache intact even if user lacks write permission on an existing doc authored by someone else
    }
    return enriched;
  }
}

export async function syncDrillsCatalogToSharedDatabase(
  drillsList: Drill[],
  ctx: SharedDrillWriteContext = {}
): Promise<{ syncedCount: number }> {
  const uid = auth.currentUser?.uid;
  const enrichedList = drillsList.map((d) => ({
    ...d,
    id: toSafeDrillId(d.id),
    authorUid: uid || d.authorUid,
    authorName: d.authorName || ctx.authorName || 'Coach',
    teamId: d.teamId || ctx.teamId,
    teamName: d.teamName || ctx.teamName,
    visibility: d.visibility || ('shared' as const),
    updatedAt: Date.now(),
  }));

  saveCachedSharedDrills(enrichedList);

  if (!uid) {
    return { syncedCount: enrichedList.length };
  }

  let syncedCount = 0;
  const chunkSize = 200;
  for (let i = 0; i < enrichedList.length; i += chunkSize) {
    const chunk = enrichedList.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    chunk.forEach((drill) => {
      const payload = buildSharedDrillDocument(drill, { ...ctx, authorUid: uid });
      batch.set(doc(db, 'sharedDrills', drill.id), payload, { merge: true });
    });
    try {
      await batch.commit();
      syncedCount += chunk.length;
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.WRITE, 'sharedDrills');
      } catch {
        // Ignore individual chunk failure cleanly
      }
    }
  }
  return { syncedCount };
}

export async function deleteDrillFromSharedDatabase(drillId: string): Promise<void> {
  const safeId = toSafeDrillId(drillId);
  const cached = loadCachedSharedDrills().filter((d) => d.id !== safeId);
  saveCachedSharedDrills(cached);

  if (!auth.currentUser) return;
  try {
    await deleteDoc(doc(db, 'sharedDrills', safeId));
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.DELETE, `sharedDrills/${safeId}`);
    } catch {
      // Ignore if doc wasn't owned by current user
    }
  }
}

export async function fetchSharedDrillById(drillId: string): Promise<Drill | null> {
  const safeId = toSafeDrillId(drillId);
  const localMatch = loadCachedSharedDrills().find((d) => d.id === safeId);
  if (!auth.currentUser) {
    return localMatch || null;
  }
  try {
    const snap = await getDoc(doc(db, 'sharedDrills', safeId));
    if (snap.exists()) {
      const [parsed] = parseDrillList([snap.data()]) as Drill[];
      return parsed || null;
    }
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.GET, `sharedDrills/${safeId}`);
    } catch {
      // Fallback to cache
    }
  }
  return localMatch || null;
}

export function subscribeSharedDrills(
  onUpdate: (drills: Drill[]) => void,
  onError?: (err: Error) => void
): () => void {
  const cached = loadCachedSharedDrills();
  if (cached.length > 0) {
    onUpdate(cached);
  }

  const uid = auth.currentUser?.uid;
  if (!uid) {
    return () => {};
  }

  void testFirestoreConnection();

  const q = query(
    collection(db, 'sharedDrills'),
    where('visibility', '==', 'shared'),
    limit(80)
  );

  return onSnapshot(
    q,
    (snap) => {
      const raw: any[] = [];
      snap.forEach((docSnap) => {
        raw.push({ ...docSnap.data(), id: docSnap.id });
      });
      const parsed = (parseDrillList(raw) as Drill[]).sort(
        (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
      );
      saveCachedSharedDrills(parsed);
      onUpdate(parsed);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'sharedDrills');
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export function buildSharedDrillUrl(drillId: string): string {
  const url = new URL(window.location.href);
  url.searchParams.set('sharedDrill', toSafeDrillId(drillId));
  return url.toString();
}
