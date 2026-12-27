import { isIPhoneDevice, type DeviceDetectionEnv } from './deviceDetection';

export type AppFlavor = 'suite' | 'gameday' | 'training';
export type RootAppTarget = 'chooser' | 'app' | 'training' | 'admin';

export interface AppFlavorEnv {
  nativeFlavor?: string | null;
  nativeBundleId?: string | null;
  viteFlavor?: string | null;
  search?: string;
  pathname?: string;
  deviceEnv?: DeviceDetectionEnv;
}

export function normalizeAppFlavor(raw?: string | null): AppFlavor | null {
  if (!raw) return null;
  const val = raw.trim().toLowerCase();
  if (!val) return null;
  if (
    val === 'gameday' ||
    val === 'game' ||
    val === 'matchday' ||
    val === 'com.interchangeiq.app' ||
    val === 'com.interchangeiq.gameday'
  ) {
    return 'gameday';
  }
  if (
    val === 'training' ||
    val === 'drills' ||
    val === 'com.interchangeiq.training'
  ) {
    return 'training';
  }
  if (val === 'suite' || val === 'chooser' || val === 'all') {
    return 'suite';
  }
  return null;
}

export function getAppFlavor(customEnv?: AppFlavorEnv): AppFlavor {
  const hasWindow = typeof window !== 'undefined';

  const nativeFlavor = normalizeAppFlavor(
    customEnv?.nativeFlavor !== undefined
      ? customEnv.nativeFlavor
      : hasWindow
        ? window.__IIQ_APP_FLAVOR__
        : undefined
  );
  if (nativeFlavor) return nativeFlavor;

  const bundleFlavor = normalizeAppFlavor(
    customEnv?.nativeBundleId !== undefined
      ? customEnv.nativeBundleId
      : hasWindow
        ? window.__IIQ_BUNDLE_ID__
        : undefined
  );
  if (bundleFlavor) return bundleFlavor;

  const viteFlavor = normalizeAppFlavor(
    customEnv?.viteFlavor !== undefined
      ? customEnv.viteFlavor
      : import.meta.env?.VITE_APP_FLAVOR
  );
  if (viteFlavor) return viteFlavor;

  const search =
    customEnv?.search !== undefined
      ? customEnv.search
      : hasWindow
        ? window.location?.search || ''
        : '';
  if (search) {
    try {
      const params = new URLSearchParams(search);
      const queryFlavor = normalizeAppFlavor(params.get('flavor'));
      if (queryFlavor) return queryFlavor;
    } catch {
      // ignore invalid query strings
    }
  }

  return 'suite';
}

export function isStandaloneFlavor(flavor: AppFlavor = getAppFlavor()): boolean {
  return flavor === 'gameday' || flavor === 'training';
}

export function getAppDisplayName(flavor: AppFlavor = getAppFlavor()): string {
  if (flavor === 'gameday') return 'InterchangeIQ-Gameday';
  if (flavor === 'training') return 'InterchangeIQ-Training';
  return 'InterchangeIQ';
}

export function getAppPortalName(flavor: AppFlavor = getAppFlavor()): string {
  if (flavor === 'gameday') return 'Game Management Portal';
  if (flavor === 'training') return 'Training Portal';
  return 'Coaching Suite';
}

export function getAppLoginSubtitle(flavor: AppFlavor = getAppFlavor()): string {
  if (flavor === 'gameday') return 'Match Day, Lineups, Rotations & Scoring Sign In';
  if (flavor === 'training') return 'Drill Studio, Weekly Plans & Live Sessions Sign In';
  return 'Match Day, Training & Squad Portal Sign In';
}

export function coerceTargetForFlavor(
  target: RootAppTarget,
  flavor: AppFlavor = getAppFlavor()
): RootAppTarget {
  if (flavor === 'gameday') return 'app';
  if (flavor === 'training') return 'training';
  return target;
}

export function resolveRootTarget(customEnv?: AppFlavorEnv): RootAppTarget {
  const flavor = getAppFlavor(customEnv);
  if (flavor === 'gameday') return 'app';
  if (flavor === 'training') return 'training';

  const hasWindow = typeof window !== 'undefined';
  const rawPathname =
    customEnv?.pathname !== undefined
      ? customEnv.pathname
      : hasWindow
        ? window.location?.pathname || '/'
        : '/';
  const rawPath = rawPathname.replace(/\/$/, '') || '/';
  const search =
    customEnv?.search !== undefined
      ? customEnv.search
      : hasWindow
        ? window.location?.search || ''
        : '';

  try {
    const params = new URLSearchParams(search);
    const queryApp = params.get('app');
    if (queryApp === 'chooser') return 'chooser';
    if (queryApp === 'admin' || rawPath === '/admin') return 'admin';
    if (queryApp === 'game' || queryApp === 'app' || rawPath === '/app') return 'app';
    if (
      queryApp === 'training' ||
      queryApp === 'drills' ||
      rawPath === '/training' ||
      rawPath === '/drills'
    ) {
      return 'training';
    }
    if (params.get('invite') || params.get('mode') === 'resetPassword') return 'app';
  } catch {
    // ignore malformed query strings
  }

  if (isIPhoneDevice(customEnv?.deviceEnv ?? (search ? { search } : undefined))) {
    return 'training';
  }
  return 'chooser';
}
