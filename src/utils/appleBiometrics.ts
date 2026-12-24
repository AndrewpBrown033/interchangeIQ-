import { Capacitor, registerPlugin } from '@capacitor/core';

export type AppleBiometryType = 'faceId' | 'touchId' | 'opticId' | 'none';

export interface AppleBiometricsStatus {
  supported: boolean;
  available: boolean;
  passcodeAvailable: boolean;
  biometryType: AppleBiometryType;
  hasStoredCredentials: boolean;
  storedEmail: string;
}

interface AppleBiometricsNativePlugin {
  getAvailability(): Promise<{
    available: boolean;
    passcodeAvailable: boolean;
    biometryType: AppleBiometryType;
    hasStoredCredentials: boolean;
    storedEmail: string;
  }>;
  authenticate(options?: { reason?: string }): Promise<{ verified: boolean }>;
  enableBiometrics(options: {
    email: string;
    password: string;
    reason?: string;
  }): Promise<{ enabled: boolean; email: string; biometryType: AppleBiometryType }>;
  unlockWithBiometrics(options?: {
    reason?: string;
  }): Promise<{ verified: boolean; email: string; password: string }>;
  disableBiometrics(): Promise<{ disabled: boolean }>;
}

const AppleBiometricsNative = registerPlugin<AppleBiometricsNativePlugin>('AppleBiometrics');

export function isIOSBiometricsShell(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
}

export function getBiometryLabel(biometryType: AppleBiometryType): string {
  switch (biometryType) {
    case 'faceId':
      return 'Face ID';
    case 'touchId':
      return 'Touch ID';
    case 'opticId':
      return 'Optic ID';
    default:
      return 'Apple Biometrics';
  }
}

export function isBiometricsCancelError(err: unknown): boolean {
  const anyErr = err as { code?: unknown; message?: unknown } | null | undefined;
  const code = typeof anyErr?.code === 'string' ? anyErr.code : '';
  const msg = typeof anyErr?.message === 'string' ? anyErr.message.toLowerCase() : '';
  return code === 'BIOMETRICS_CANCELLED' || msg.includes('cancel');
}

export async function getAppleBiometricsStatus(): Promise<AppleBiometricsStatus> {
  if (!isIOSBiometricsShell()) {
    return {
      supported: false,
      available: false,
      passcodeAvailable: false,
      biometryType: 'none',
      hasStoredCredentials: false,
      storedEmail: '',
    };
  }
  try {
    const res = await AppleBiometricsNative.getAvailability();
    return {
      supported: Boolean(res?.available || res?.passcodeAvailable),
      available: Boolean(res?.available),
      passcodeAvailable: Boolean(res?.passcodeAvailable),
      biometryType: res?.biometryType || 'none',
      hasStoredCredentials: Boolean(res?.hasStoredCredentials),
      storedEmail: (res?.storedEmail || '').trim().toLowerCase(),
    };
  } catch {
    return {
      supported: false,
      available: false,
      passcodeAvailable: false,
      biometryType: 'none',
      hasStoredCredentials: false,
      storedEmail: '',
    };
  }
}

export async function enableAppleBiometrics(
  email: string,
  password: string,
  reason = 'Enable Face ID / Touch ID sign-in for InterchangeIQ'
): Promise<{ ok: boolean; cancelled?: boolean; error?: string }> {
  if (!isIOSBiometricsShell()) {
    return { ok: false, error: 'Apple Biometrics is only available in the InterchangeIQ iOS app.' };
  }
  try {
    const res = await AppleBiometricsNative.enableBiometrics({
      email: email.trim().toLowerCase(),
      password,
      reason,
    });
    return { ok: Boolean(res?.enabled) };
  } catch (err) {
    return {
      ok: false,
      cancelled: isBiometricsCancelError(err),
      error: err instanceof Error ? err.message : 'Could not enable Apple Biometrics.',
    };
  }
}

export async function unlockWithAppleBiometrics(
  reason = 'Sign in to InterchangeIQ'
): Promise<{ ok: boolean; email?: string; password?: string; cancelled?: boolean; error?: string }> {
  if (!isIOSBiometricsShell()) {
    return { ok: false, error: 'Apple Biometrics is only available in the InterchangeIQ iOS app.' };
  }
  try {
    const res = await AppleBiometricsNative.unlockWithBiometrics({ reason });
    if (res?.verified && res.email && res.password) {
      return { ok: true, email: res.email, password: res.password };
    }
    return { ok: false, error: 'Saved biometric credentials could not be verified.' };
  } catch (err) {
    return {
      ok: false,
      cancelled: isBiometricsCancelError(err),
      error: err instanceof Error ? err.message : 'Biometric sign-in failed.',
    };
  }
}

export async function authenticateWithAppleBiometrics(
  reason = 'Verify your identity to unlock InterchangeIQ'
): Promise<{ ok: boolean; cancelled?: boolean; error?: string }> {
  if (!isIOSBiometricsShell()) {
    return { ok: false, error: 'Apple Biometrics is only available in the InterchangeIQ iOS app.' };
  }
  try {
    const res = await AppleBiometricsNative.authenticate({ reason });
    return { ok: Boolean(res?.verified) };
  } catch (err) {
    return {
      ok: false,
      cancelled: isBiometricsCancelError(err),
      error: err instanceof Error ? err.message : 'Biometric authentication failed.',
    };
  }
}

export async function disableAppleBiometrics(): Promise<boolean> {
  if (!isIOSBiometricsShell()) return false;
  try {
    const res = await AppleBiometricsNative.disableBiometrics();
    return Boolean(res?.disabled);
  } catch {
    return false;
  }
}
