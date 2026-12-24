export type AuthErrorContext = 'signin' | 'signup' | 'reset' | 'verify';

/**
 * Maps Firebase Auth errors (and timeout/network errors) into clear,
 * user-friendly messages that preserve diagnostic error codes when unexpected.
 */
export function formatFirebaseAuthError(err: unknown, context: AuthErrorContext = 'signin'): string {
  const anyErr = err as { code?: unknown; message?: unknown } | null | undefined;
  const code = typeof anyErr?.code === 'string' ? anyErr.code : '';
  const rawMessage = typeof anyErr?.message === 'string' ? anyErr.message : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Double-check your details or tap "Forgot password?".';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact your club administrator.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to "Sign In" (or use "Forgot password?").';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a minute and try again, or reset your password.';
    case 'auth/network-request-failed':
      return 'Network error reaching authentication service. Check your internet connection and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/password authentication is not enabled for this project.';
    case 'auth/unauthorized-domain':
      return 'This app origin is not authorized in Firebase Authentication settings (auth/unauthorized-domain).';
    case 'auth/timeout':
      return 'Authentication timed out waiting for a response. Check your internet connection and try again.';
    case 'auth/requires-recent-login':
      return 'Please sign in again to complete this action.';
    default:
      break;
  }

  if (rawMessage) {
    const prefix =
      context === 'signup'
        ? 'Account creation failed'
        : context === 'reset'
          ? 'Could not send reset email'
          : context === 'verify'
            ? 'Verification check failed'
            : 'Sign-in failed';
    return code ? `${prefix}: ${rawMessage} (${code})` : `${prefix}: ${rawMessage}`;
  }

  if (context === 'signup') {
    return 'Account creation failed. Please check your details and try again.';
  }
  if (context === 'reset') {
    return 'Could not send password reset email. Please try again.';
  }
  if (context === 'verify') {
    return 'Could not confirm email verification. Please try again.';
  }
  return 'Sign-in failed. Check your email and password, then try again.';
}
