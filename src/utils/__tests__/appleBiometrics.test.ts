import { describe, expect, it } from 'vitest';
import {
  getAppleBiometricsStatus,
  getBiometryLabel,
  isBiometricsCancelError,
  isIOSBiometricsShell,
} from '../appleBiometrics';

describe('appleBiometrics helpers', () => {
  it('maps biometry types to clear Apple labels', () => {
    expect(getBiometryLabel('faceId')).toBe('Face ID');
    expect(getBiometryLabel('touchId')).toBe('Touch ID');
    expect(getBiometryLabel('opticId')).toBe('Optic ID');
    expect(getBiometryLabel('none')).toBe('Apple Biometrics');
  });

  it('identifies biometric cancellation errors cleanly', () => {
    expect(isBiometricsCancelError({ code: 'BIOMETRICS_CANCELLED', message: 'User canceled' })).toBe(
      true
    );
    expect(isBiometricsCancelError(new Error('Authentication canceled by user.'))).toBe(true);
    expect(isBiometricsCancelError({ code: 'BIOMETRICS_FAILED', message: 'Mismatch' })).toBe(
      false
    );
  });

  it('returns unsupported status safely outside native iOS shell', async () => {
    expect(isIOSBiometricsShell()).toBe(false);
    const status = await getAppleBiometricsStatus();
    expect(status).toEqual({
      supported: false,
      available: false,
      passcodeAvailable: false,
      biometryType: 'none',
      hasStoredCredentials: false,
      storedEmail: '',
    });
  });
});
