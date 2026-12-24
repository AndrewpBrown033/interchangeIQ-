import { describe, expect, it } from 'vitest';
import { formatFirebaseAuthError } from '../firebaseAuthErrors';

describe('formatFirebaseAuthError', () => {
  it('maps credential and email/password errors clearly', () => {
    expect(formatFirebaseAuthError({ code: 'auth/invalid-credential' }, 'signin')).toContain(
      'Incorrect email or password'
    );
    expect(formatFirebaseAuthError({ code: 'auth/wrong-password' }, 'signin')).toContain(
      'Incorrect email or password'
    );
    expect(formatFirebaseAuthError({ code: 'auth/email-already-in-use' }, 'signup')).toContain(
      'already exists'
    );
    expect(formatFirebaseAuthError({ code: 'auth/weak-password' }, 'signup')).toContain(
      'at least 6 characters'
    );
  });

  it('surfaces iOS network, timeout, rate-limit, and domain errors explicitly', () => {
    expect(formatFirebaseAuthError({ code: 'auth/network-request-failed' }, 'signin')).toContain(
      'Network error'
    );
    expect(formatFirebaseAuthError({ code: 'auth/timeout' }, 'signin')).toContain(
      'timed out'
    );
    expect(formatFirebaseAuthError({ code: 'auth/too-many-requests' }, 'signin')).toContain(
      'Too many attempts'
    );
    expect(formatFirebaseAuthError({ code: 'auth/unauthorized-domain' }, 'signin')).toContain(
      'auth/unauthorized-domain'
    );
  });

  it('preserves unknown error messages and codes instead of masking them', () => {
    const formatted = formatFirebaseAuthError(
      { code: 'auth/internal-error', message: 'Upstream failure' },
      'signin'
    );
    expect(formatted).toContain('Upstream failure');
    expect(formatted).toContain('auth/internal-error');
  });
});
