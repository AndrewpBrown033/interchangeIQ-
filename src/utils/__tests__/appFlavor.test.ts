import { describe, expect, it } from 'vitest';
import {
  coerceTargetForFlavor,
  getAppDisplayName,
  getAppFlavor,
  getAppLoginSubtitle,
  getAppPortalName,
  isStandaloneFlavor,
  normalizeAppFlavor,
  resolveRootTarget,
} from '../appFlavor';

describe('appFlavor utilities', () => {
  it('normalizes known flavor strings and bundle IDs', () => {
    expect(normalizeAppFlavor('gameday')).toBe('gameday');
    expect(normalizeAppFlavor('com.interchangeiq.app')).toBe('gameday');
    expect(normalizeAppFlavor('training')).toBe('training');
    expect(normalizeAppFlavor('com.interchangeiq.training')).toBe('training');
    expect(normalizeAppFlavor('suite')).toBe('suite');
    expect(normalizeAppFlavor('unknown')).toBeNull();
  });

  it('prefers native iOS injected flavor/bundleId over URL queries', () => {
    expect(
      getAppFlavor({
        nativeFlavor: 'training',
        search: '?flavor=gameday',
      })
    ).toBe('training');

    expect(
      getAppFlavor({
        nativeBundleId: 'com.interchangeiq.app',
        search: '?flavor=training',
      })
    ).toBe('gameday');
  });

  it('locks gameday flavor strictly to game management target', () => {
    expect(resolveRootTarget({ nativeFlavor: 'gameday', search: '?app=training' })).toBe('app');
    expect(resolveRootTarget({ nativeBundleId: 'com.interchangeiq.app', pathname: '/training' })).toBe('app');
    expect(coerceTargetForFlavor('chooser', 'gameday')).toBe('app');
    expect(coerceTargetForFlavor('training', 'gameday')).toBe('app');
  });

  it('locks training flavor strictly to training portal target', () => {
    expect(resolveRootTarget({ nativeFlavor: 'training', search: '?app=game' })).toBe('training');
    expect(resolveRootTarget({ nativeBundleId: 'com.interchangeiq.training', pathname: '/app' })).toBe('training');
    expect(coerceTargetForFlavor('chooser', 'training')).toBe('training');
    expect(coerceTargetForFlavor('app', 'training')).toBe('training');
  });

  it('preserves standard suite routing when no standalone flavor is active', () => {
    expect(
      resolveRootTarget({
        nativeFlavor: null,
        nativeBundleId: null,
        viteFlavor: null,
        pathname: '/',
        search: '',
        deviceEnv: { userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 0 },
      })
    ).toBe('chooser');

    expect(
      resolveRootTarget({
        nativeFlavor: null,
        nativeBundleId: null,
        viteFlavor: null,
        pathname: '/',
        search: '?app=game',
      })
    ).toBe('app');

    expect(
      resolveRootTarget({
        nativeFlavor: null,
        nativeBundleId: null,
        viteFlavor: null,
        pathname: '/admin',
        search: '',
      })
    ).toBe('admin');

    expect(
      resolveRootTarget({
        nativeFlavor: null,
        nativeBundleId: null,
        viteFlavor: null,
        pathname: '/',
        search: '?app=admin',
      })
    ).toBe('admin');

    expect(coerceTargetForFlavor('admin', 'gameday')).toBe('app');
    expect(coerceTargetForFlavor('admin', 'training')).toBe('training');
  });

  it('provides accurate display names, portal names, subtitles, and standalone flags', () => {
    expect(getAppDisplayName('gameday')).toBe('InterchangeIQ-Gameday');
    expect(getAppDisplayName('training')).toBe('InterchangeIQ-Training');
    expect(getAppDisplayName('suite')).toBe('InterchangeIQ');

    expect(getAppPortalName('gameday')).toBe('Game Management Portal');
    expect(getAppPortalName('training')).toBe('Training Portal');
    expect(getAppPortalName('suite')).toBe('Coaching Suite');

    expect(getAppLoginSubtitle('gameday')).toContain('Match Day');
    expect(getAppLoginSubtitle('training')).toContain('Drill Studio');

    expect(isStandaloneFlavor('gameday')).toBe(true);
    expect(isStandaloneFlavor('training')).toBe(true);
    expect(isStandaloneFlavor('suite')).toBe(false);
  });
});
