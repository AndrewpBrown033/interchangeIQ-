import React, { useState } from 'react';
import { APP_VERSION } from '../constants';
import { 
  Lock, 
  User, 
  Mail, 
  XCircle, 
  CheckCircle2, 
  TrendingUp,
  ArrowRight,
  Info,
  UserPlus,
  Terminal,
  ScanFace,
  Fingerprint
} from 'lucide-react';
import {
  auth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendEmailVerification,
  withAuthTimeout,
  sendEmailVerificationToCurrentUser,
  sendPasswordReset,
  checkPasswordResetCode,
  completePasswordReset,
} from '../lib/firebase';
import { formatFirebaseAuthError } from '../utils/firebaseAuthErrors';
import {
  disableAppleBiometrics,
  enableAppleBiometrics,
  getAppleBiometricsStatus,
  getBiometryLabel,
  unlockWithAppleBiometrics,
  type AppleBiometricsStatus,
} from '../utils/appleBiometrics';
import {
  getAppDisplayName,
  getAppFlavor,
  getAppLoginSubtitle,
  getAppPortalName,
  type AppFlavor,
} from '../utils/appFlavor';
import { FirebaseDebugModal } from './FirebaseDebug';

interface LoginScreenProps {
  onLoginSuccess: (userName: string, email: string) => void;
  defaultUserName: string;
  isDebugEnabled?: boolean;
  onBackToChooser?: () => void;
  portal?: 'gameday' | 'training';
}

export default function LoginScreen({
  onLoginSuccess,
  defaultUserName,
  isDebugEnabled = false,
  onBackToChooser,
  portal,
}: LoginScreenProps) {
  const detectedFlavor = getAppFlavor();
  const appFlavor: AppFlavor = detectedFlavor === 'suite' && portal ? portal : detectedFlavor;
  const appDisplayName = getAppDisplayName(appFlavor);
  const appPortalName = getAppPortalName(appFlavor);
  const appSubtitle = getAppLoginSubtitle(appFlavor);
  const [isRegistering, setIsRegistering] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isDebugOpen, setIsDebugOpen] = useState(false);
  
  // Login Form States
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Registration Form States
  const [regName, setRegName] = useState(defaultUserName);
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Verification flow states
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null);
  const [checkingVerification, setCheckingVerification] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [showVerificationHelp, setShowVerificationHelp] = useState(false);

  const [isSendingReset, setIsSendingReset] = useState(false);

  // Apple Face ID / Touch ID biometric states (iOS native app only)
  const [biometrics, setBiometrics] = useState<AppleBiometricsStatus | null>(null);
  const [isBiometricLoading, setIsBiometricLoading] = useState(false);
  const [enableBiometricsOnLogin, setEnableBiometricsOnLogin] = useState(true);
  const autoBiometricAttemptedRef = React.useRef(false);

  // "Set New Password" flow — triggered when someone arrives via the real
  // Firebase reset link, which lands here as ?mode=resetPassword&oobCode=...
  const [resetOobCode, setResetOobCode] = useState<string | null>(null);
  const [resetCodeStatus, setResetCodeStatus] = useState<'checking' | 'valid' | 'invalid' | null>(null);
  const [resetTargetEmail, setResetTargetEmail] = useState<string | null>(null);
  const [resetCodeError, setResetCodeError] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [isSubmittingNewPassword, setIsSubmittingNewPassword] = useState(false);
  const [newPasswordDone, setNewPasswordDone] = useState(false);

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode');
    const oobCode = params.get('oobCode');
    if (mode === 'resetPassword' && oobCode) {
      setResetOobCode(oobCode);
      setResetCodeStatus('checking');
      checkPasswordResetCode(oobCode).then((result) => {
        if (result.ok) {
          setResetCodeStatus('valid');
          setResetTargetEmail(result.email || null);
        } else {
          setResetCodeStatus('invalid');
          setResetCodeError(result.error || 'This reset link is invalid or has expired.');
        }
      });
    }
  }, []);

  const handleBiometricSignIn = React.useCallback(async () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsBiometricLoading(true);

    const biometryLabel = getBiometryLabel(biometrics?.biometryType || 'none');
    const unlock = await unlockWithAppleBiometrics(`Sign in to ${appDisplayName} with ${biometryLabel}`);
    if (!unlock.ok || !unlock.email || !unlock.password) {
      setIsBiometricLoading(false);
      if (!unlock.cancelled && unlock.error) {
        setErrorMessage(unlock.error);
      }
      return;
    }

    try {
      const credential = await withAuthTimeout(
        signInWithEmailAndPassword(auth, unlock.email, unlock.password)
      );
      if (!credential.user.emailVerified) {
        setEmail(unlock.email);
        setPassword(unlock.password);
        setShowVerificationHelp(true);
        setErrorMessage('Please verify your email address before signing in.');
        setIsBiometricLoading(false);
        return;
      }
      setShowVerificationHelp(false);
      const resolvedDisplayName = credential.user.displayName || unlock.email.split('@')[0];
      try {
        localStorage.setItem('iiq_user_email', unlock.email);
        localStorage.setItem('iiq_username', resolvedDisplayName);
      } catch {
        // ignore
      }
      setIsBiometricLoading(false);
      onLoginSuccess(resolvedDisplayName, unlock.email);
    } catch (err: any) {
      console.error('Biometric Firebase login error:', err);
      setIsBiometricLoading(false);
      setEmail(unlock.email);
      const code = err?.code;
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        setErrorMessage('Your saved password no longer matches. Sign in with your password once to update Face ID / Touch ID.');
      } else {
        setErrorMessage(formatFirebaseAuthError(err, 'signin'));
      }
    }
  }, [biometrics?.biometryType, onLoginSuccess]);

  React.useEffect(() => {
    let active = true;
    getAppleBiometricsStatus().then((status) => {
      if (!active) return;
      setBiometrics(status);
      if (status.storedEmail && !email) {
        setEmail(status.storedEmail);
      }
      let justLoggedOut = false;
      try {
        justLoggedOut = sessionStorage.getItem('iiq_just_logged_out') === '1';
      } catch {
        // ignore
      }
      if (
        status.supported &&
        status.hasStoredCredentials &&
        !justLoggedOut &&
        !resetOobCode &&
        !autoBiometricAttemptedRef.current
      ) {
        autoBiometricAttemptedRef.current = true;
        void handleBiometricSignIn();
      }
    });
    return () => {
      active = false;
    };
  }, [handleBiometricSignIn, resetOobCode]);

  const handleSubmitNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetOobCode) return;
    setResetCodeError(null);
    if (newPassword.length < 6) {
      setResetCodeError('Password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setResetCodeError('Passwords do not match.');
      return;
    }
    setIsSubmittingNewPassword(true);
    const result = await completePasswordReset(resetOobCode, newPassword);
    setIsSubmittingNewPassword(false);
    if (result.ok) {
      setNewPasswordDone(true);
      if (resetTargetEmail) setEmail(resetTargetEmail);
      // Clear the reset params from the URL so refreshing doesn't re-trigger this flow
      window.history.replaceState({}, '', window.location.pathname);
    } else {
      setResetCodeError(result.error || 'Could not reset password. Please request a new reset link.');
    }
  };

  const handleForgotPassword = async () => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMessage('Please enter your email address in the field above first.');
      return;
    }
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSendingReset(true);

    const result = await sendPasswordReset(trimmedEmail);
    setIsSendingReset(false);

    if (result.ok) {
      setSuccessMessage(`Password reset link sent to ${trimmedEmail}. Please check your inbox or spam folder.`);
    } else {
      setErrorMessage(`Could not send reset email: ${result.error}${result.details ? ` (${result.details})` : ''}`);
    }
  };

  const handleResendVerification = async () => {
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedPassword = password.trim();
    if (!trimmedEmail || !trimmedPassword) {
      setErrorMessage('Enter your email and password first, then resend verification.');
      return;
    }

    setIsResending(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const credential = await withAuthTimeout(
        signInWithEmailAndPassword(auth, trimmedEmail, trimmedPassword)
      );
      if (credential.user.emailVerified) {
        setShowVerificationHelp(false);
        if (biometrics?.supported && enableBiometricsOnLogin) {
          const label = getBiometryLabel(biometrics.biometryType);
          const enrolled = await enableAppleBiometrics(
            trimmedEmail,
            trimmedPassword,
            `Enable ${label} sign-in for ${appDisplayName}`
          );
          if (enrolled.ok) {
            setBiometrics((prev) =>
              prev ? { ...prev, hasStoredCredentials: true, storedEmail: trimmedEmail } : prev
            );
          }
        }
        setSuccessMessage('Your email is already verified. Signing you in...');
        onLoginSuccess(credential.user.displayName || trimmedEmail.split('@')[0], trimmedEmail);
      } else {
        await withAuthTimeout(sendEmailVerification(credential.user));
        setSuccessMessage(`Verification email resent to ${trimmedEmail}.`);
      }
    } catch (err: any) {
      console.error('Resend verification error:', err);
      setErrorMessage(formatFirebaseAuthError(err, 'verify'));
    } finally {
      setIsResending(false);
    }
  };

  const handleCheckSignInVerification = async () => {
    setCheckingVerification(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const enteredEmail = email.trim().toLowerCase();
      const enteredPassword = password.trim();
      if (!auth.currentUser && enteredEmail && enteredPassword) {
        await withAuthTimeout(signInWithEmailAndPassword(auth, enteredEmail, enteredPassword));
      }
      if (!auth.currentUser) {
        setErrorMessage('Enter your email and password and tap Sign In first.');
        return;
      }
      await withAuthTimeout(auth.currentUser.reload());
      if (auth.currentUser.emailVerified) {
        await withAuthTimeout(auth.currentUser.getIdToken(true));
        setShowVerificationHelp(false);
        const resolvedEmail = (auth.currentUser.email || enteredEmail).toLowerCase();
        if (biometrics?.supported && enableBiometricsOnLogin && enteredPassword) {
          const label = getBiometryLabel(biometrics.biometryType);
          const enrolled = await enableAppleBiometrics(
            resolvedEmail,
            enteredPassword,
            `Enable ${label} sign-in for ${appDisplayName}`
          );
          if (enrolled.ok) {
            setBiometrics((prev) =>
              prev ? { ...prev, hasStoredCredentials: true, storedEmail: resolvedEmail } : prev
            );
          }
        }
        onLoginSuccess(auth.currentUser.displayName || resolvedEmail.split('@')[0], resolvedEmail);
      } else {
        setErrorMessage('Email not yet verified. Open the verification link in your inbox, then tap again.');
      }
    } catch (err: any) {
      console.error('Verification check error:', err);
      setErrorMessage(formatFirebaseAuthError(err, 'verify'));
    } finally {
      setCheckingVerification(false);
    }
  };

  // Email and Password Registration Handler
  const handleRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsLoading(true);

    const trimmedName = regName.trim();
    const trimmedEmail = regEmail.trim().toLowerCase();
    const trimmedPassword = regPassword.trim();

    if (!trimmedName || !trimmedEmail || !trimmedPassword) {
      setErrorMessage('Please fill in all fields.');
      setIsLoading(false);
      return;
    }

    if (trimmedPassword.length < 6) {
      setErrorMessage('Password must be at least 6 characters long.');
      setIsLoading(false);
      return;
    }

    try {
      // 1. Create the real Firebase Auth account directly (do not mask errors with anonymous fallback)
      const credential = await withAuthTimeout(
        createUserWithEmailAndPassword(auth, trimmedEmail, trimmedPassword)
      );

      // 2. Save display name on Firebase Auth user (best-effort)
      try {
        await withAuthTimeout(updateProfile(credential.user, { displayName: trimmedName }), 8000);
      } catch (_profileErr) {
        // non-blocking
      }

      // 3. Send verification email
      let verificationSent = true;
      try {
        await withAuthTimeout(sendEmailVerification(credential.user));
      } catch (emailErr) {
        verificationSent = false;
        console.warn('Failed to send initial verification email:', emailErr);
      }

      // 4. Save non-sensitive local profile hint for quick offline display
      const recordId = `pass_${trimmedEmail.replace(/[^a-zA-Z0-9]/g, '_')}`;
      const record = {
        id: recordId,
        email: trimmedEmail,
        userName: trimmedName,
        registeredAt: Date.now(),
      };
      try {
        const saved = localStorage.getItem('iiq_registered_passkeys');
        const parsed = saved ? JSON.parse(saved) : [];
        const next = [...parsed.filter((k: any) => k.email?.toLowerCase() !== trimmedEmail), record];
        localStorage.setItem('iiq_registered_passkeys', JSON.stringify(next));
        localStorage.setItem('iiq_user_email', trimmedEmail);
        localStorage.setItem('iiq_username', trimmedName);
      } catch {
        // ignore storage quota / privacy mode errors
      }

      // 5. Prompt verification flow instead of immediate sign-in
      if (verificationSent) {
        setSuccessMessage('Account created — a verification email has been sent. Please check your inbox and click the link to verify.');
      } else {
        setErrorMessage('Account created, but sending the verification email failed. Tap "Resend verification email" below.');
      }
      setPendingVerificationEmail(trimmedEmail);
      setIsLoading(false);
    } catch (err: any) {
      console.error('Registration error:', err);
      setErrorMessage(formatFirebaseAuthError(err, 'signup'));
      setIsLoading(false);
    }
  };

  // Email and Password Login Handler
  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsLoading(true);

    const enteredEmail = email.trim().toLowerCase();
    const enteredPassword = password.trim();

    if (!enteredEmail || !enteredPassword) {
      setErrorMessage('Please enter both Email and Password.');
      setIsLoading(false);
      return;
    }

    try {
      const credential = await withAuthTimeout(
        signInWithEmailAndPassword(auth, enteredEmail, enteredPassword)
      );
      if (!credential.user.emailVerified) {
        setShowVerificationHelp(true);
        setErrorMessage('Please verify your email address before signing in.');
        setIsLoading(false);
        return;
      }
      setShowVerificationHelp(false);
      try {
        localStorage.setItem('iiq_user_email', enteredEmail);
      } catch {
        // ignore
      }

      if (biometrics?.supported && enableBiometricsOnLogin) {
        const label = getBiometryLabel(biometrics.biometryType);
        const enrolled = await enableAppleBiometrics(
          enteredEmail,
          enteredPassword,
          `Enable ${label} sign-in for ${appDisplayName}`
        );
        if (enrolled.ok) {
          setBiometrics((prev) =>
            prev
              ? { ...prev, hasStoredCredentials: true, storedEmail: enteredEmail }
              : prev
          );
        }
      }

      setIsLoading(false);
      onLoginSuccess(credential.user.displayName || enteredEmail.split('@')[0], enteredEmail);
    } catch (err: any) {
      console.error('Login error:', err);
      setShowVerificationHelp(false);
      setErrorMessage(formatFirebaseAuthError(err, 'signin'));
      setIsLoading(false);
    }
  };

  // Real Firebase reset link landed here — show the "Set New Password" screen
  // instead of the normal sign-in form until it's resolved.
  if (resetOobCode) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-4 font-sans">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-md p-6 space-y-5">
          <div className="text-center space-y-2 pt-2 flex flex-col items-center">
            <div className="w-12 h-12 rounded-xl bg-slate-900 flex items-center justify-center text-white">
              <Lock className="w-6 h-6" strokeWidth={2.3} />
            </div>
            <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">Set a new password</h2>
          </div>

          {resetCodeStatus === 'checking' && (
            <p className="text-xs text-gray-500 font-semibold text-center">Verifying your reset link...</p>
          )}

          {resetCodeStatus === 'invalid' && (
            <div className="rounded-xl p-3 bg-red-50 border border-red-200 text-red-600 text-xs font-semibold text-center space-y-2">
              <p>{resetCodeError}</p>
              <button
                type="button"
                onClick={() => { setResetOobCode(null); window.history.replaceState({}, '', window.location.pathname); }}
                className="text-blue-600 hover:underline font-bold"
              >
                Back to sign in
              </button>
            </div>
          )}

          {resetCodeStatus === 'valid' && !newPasswordDone && (
            <>
              <p className="text-xs text-gray-500 font-semibold text-center">
                Choose a new password for <span className="text-gray-800">{resetTargetEmail}</span>.
              </p>
              {resetCodeError && (
                <div className="rounded-xl p-3 bg-red-50 border border-red-200 text-red-600 text-xs font-semibold">
                  {resetCodeError}
                </div>
              )}
              <form onSubmit={handleSubmitNewPassword} className="space-y-3">
                <input
                  type="password"
                  required
                  placeholder="New password (min. 6 characters)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-xs text-gray-900 focus:outline-none focus:border-blue-500 focus:bg-white font-semibold"
                />
                <input
                  type="password"
                  required
                  placeholder="Confirm new password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-xs text-gray-900 focus:outline-none focus:border-blue-500 focus:bg-white font-semibold"
                />
                <button
                  type="submit"
                  disabled={isSubmittingNewPassword}
                  className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] disabled:opacity-50 text-white rounded-xl text-xs font-black transition-all"
                >
                  {isSubmittingNewPassword ? 'Saving...' : 'Set New Password'}
                </button>
              </form>
            </>
          )}

          {newPasswordDone && (
            <div className="space-y-3 text-center">
              <div className="rounded-xl p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Password updated. You can sign in now.</span>
              </div>
              <button
                type="button"
                onClick={() => setResetOobCode(null)}
                className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black transition-all"
              >
                Go to Sign In
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-4 font-sans">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-md p-6 space-y-6">
        
        {onBackToChooser && (
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
            <button
              type="button"
              onClick={onBackToChooser}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 transition cursor-pointer"
            >
              <span>&larr; Apps Selection</span>
            </button>
            <span className="text-[11px] uppercase font-extrabold tracking-wider text-slate-500">{appPortalName}</span>
          </div>
        )}

        {/* Brand logo & header */}
        <div className="text-center space-y-2 pt-1 flex flex-col items-center">
          <div
            className={`w-12 h-12 rounded-xl flex items-center justify-center text-white ${
              appFlavor === 'training' ? 'bg-emerald-600' : 'bg-slate-900'
            }`}
          >
            <TrendingUp className="w-6 h-6" strokeWidth={2.3} />
          </div>
          <span
            className={`text-[11px] uppercase font-extrabold tracking-widest ${
              appFlavor === 'training' ? 'text-emerald-700' : appFlavor === 'gameday' ? 'text-blue-700' : 'text-slate-500'
            }`}
          >
            {appPortalName}
          </span>
          <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">{appDisplayName}</h2>
          <p className="text-xs text-slate-600 font-semibold">
            {appSubtitle}
          </p>
        </div>

        {/* Form Toggle Tabs */}
        <div className="grid grid-cols-2 gap-2 bg-gray-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => { setIsRegistering(false); setErrorMessage(null); setSuccessMessage(null); }}
            className={`py-2 text-xs font-black rounded-lg transition-all ${
              !isRegistering 
                ? 'bg-white text-gray-900 shadow-sm border border-gray-200/40' 
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => { setIsRegistering(true); setErrorMessage(null); setSuccessMessage(null); }}
            className={`py-2 text-xs font-black rounded-lg transition-all ${
              isRegistering 
                ? 'bg-white text-gray-900 shadow-sm border border-gray-200/40' 
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            Enroll New Account
          </button>
        </div>

        {/* Error notifications */}
        {errorMessage && (
          <div className="bg-red-50 border border-red-200 text-red-600 rounded-xl p-3 flex gap-2 items-start text-xs font-semibold leading-relaxed animate-in fade-in duration-150">
            <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Success notifications */}
        {successMessage && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-600 rounded-xl p-3 flex gap-2 items-start text-xs font-semibold leading-relaxed animate-in fade-in duration-150">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* LOGIN FORM */}
        {!isRegistering ? (
          <form onSubmit={handlePasswordLogin} className="space-y-4 animate-in fade-in duration-150">
            {biometrics?.supported && biometrics.hasStoredCredentials && (() => {
              const label = getBiometryLabel(biometrics.biometryType);
              const BioIcon = biometrics.biometryType === 'touchId' ? Fingerprint : ScanFace;
              return (
                <div className="p-3.5 rounded-2xl bg-slate-900 text-white space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300 font-semibold">
                    <span className="truncate">Saved account: {biometrics.storedEmail}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await disableAppleBiometrics();
                        setBiometrics((prev) =>
                          prev ? { ...prev, hasStoredCredentials: false, storedEmail: '' } : prev
                        );
                        setSuccessMessage(`${label} sign-in removed from this device.`);
                      }}
                      className="text-slate-300 hover:text-white underline shrink-0 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleBiometricSignIn}
                    disabled={isBiometricLoading || isLoading}
                    className="w-full py-2.5 px-4 bg-white hover:bg-slate-100 active:scale-[0.99] disabled:opacity-50 text-slate-900 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <BioIcon className="w-4 h-4 text-indigo-600" />
                    <span>{isBiometricLoading ? `Verifying ${label}...` : `Sign In with ${label}`}</span>
                  </button>
                </div>
              );
            })()}

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase text-slate-600 tracking-wider flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-slate-500" />
                <span>Coach Email / User ID</span>
              </label>
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
                placeholder="coach@yourclub.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-blue-600 focus:bg-white font-semibold"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between items-center">
                <label className="text-[11px] font-bold uppercase text-slate-600 tracking-wider flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-slate-500" />
                  <span>Password</span>
                </label>
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  disabled={isSendingReset}
                  className="text-[11px] font-bold text-blue-700 hover:text-blue-900 hover:underline cursor-pointer disabled:opacity-50"
                >
                  {isSendingReset ? 'Sending Reset...' : 'Forgot password?'}
                </button>
              </div>
              <input
                type="password"
                autoComplete="current-password"
                required
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-blue-600 focus:bg-white font-semibold"
              />
            </div>

            {biometrics?.supported && (
              <label className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableBiometricsOnLogin}
                  onChange={(e) => setEnableBiometricsOnLogin(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span className="text-xs font-bold text-slate-700">
                  {biometrics.hasStoredCredentials
                    ? `Update saved ${getBiometryLabel(biometrics.biometryType)} credentials on sign-in`
                    : `Save & unlock with ${getBiometryLabel(biometrics.biometryType)}`}
                </span>
              </label>
            )}

            <button
              type="submit"
              disabled={isLoading || isBiometricLoading}
              className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] disabled:opacity-50 text-white rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              <span>{isLoading ? 'Verifying...' : 'Sign In'}</span>
            </button>

            {showVerificationHelp && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCheckSignInVerification}
                  disabled={checkingVerification}
                  className="w-full py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black transition-all disabled:opacity-50"
                >
                  {checkingVerification ? 'Checking...' : 'I verified — continue'}
                </button>
                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={isResending}
                  className="w-full py-2.5 px-3 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-xs font-black transition-all disabled:opacity-50"
                >
                  {isResending ? 'Resending...' : 'Resend verification email'}
                </button>
              </div>
            )}

          </form>
        ) : (
          /* REGISTRATION FORM */
          <form onSubmit={handleRegistration} className="space-y-4 animate-in fade-in duration-150">
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase text-slate-600 tracking-wider flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-slate-500" />
                <span>Coach Full Name</span>
              </label>
              <input
                type="text"
                autoComplete="name"
                autoCapitalize="words"
                required
                placeholder="e.g. Liam Smith"
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-blue-600 focus:bg-white font-semibold"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase text-slate-600 tracking-wider flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-slate-500" />
                <span>Coach Email (User ID)</span>
              </label>
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
                placeholder="coach@yourclub.com"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-blue-600 focus:bg-white font-semibold"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase text-slate-600 tracking-wider flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-slate-500" />
                <span>Account Password</span>
              </label>
              <input
                type="password"
                autoComplete="new-password"
                required
                placeholder="••••••••"
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-blue-600 focus:bg-white font-semibold"
              />
              <span className="text-[11px] text-slate-600 font-medium block leading-tight">
                Password must be at least 6 characters.
              </span>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3 bg-blue-600 hover:bg-blue-700 active:scale-[0.99] disabled:opacity-50 text-white rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2"
            >
              <UserPlus className="w-4 h-4" />
              <span>{isLoading ? 'Creating...' : 'Register & Create Account'}</span>
            </button>

            {/* Verification prompt UI (shown after registering) */}
            {pendingVerificationEmail && (
              <div className="space-y-3 mt-2 border-t pt-3">
                <p className="text-xs text-gray-500">
                  A verification email was sent to <b>{pendingVerificationEmail}</b>. Click the link in that email, then press the button below to continue signing in.
                </p>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      setCheckingVerification(true);
                      setErrorMessage(null);
                      try {
                        if (auth.currentUser) {
                          await withAuthTimeout(auth.currentUser.reload());
                          if (auth.currentUser.emailVerified) {
                            await withAuthTimeout(auth.currentUser.getIdToken(true));
                            setPendingVerificationEmail(null);
                            setSuccessMessage('Email verified — signing you in...');
                            // Attempt to find username from local passkeys cache
                            const saved = localStorage.getItem('iiq_registered_passkeys');
                            const parsed = saved ? JSON.parse(saved) : [];
                            const found = parsed.find((k: any) => k.email.toLowerCase() === pendingVerificationEmail);
                            const displayName = found ? (found.userName || regName) : regName;
                            setTimeout(() => {
                              onLoginSuccess(displayName, pendingVerificationEmail || regEmail);
                            }, 400);
                            return;
                          } else {
                            setErrorMessage('Email not yet verified. Please click the link in the email and try again.');
                          }
                        } else {
                          setErrorMessage('No active auth session. Please sign in with your email after verification.');
                        }
                      } catch (err) {
                        console.error('Verification check error', err);
                        setErrorMessage(formatFirebaseAuthError(err, 'verify'));
                      } finally {
                        setCheckingVerification(false);
                      }
                    }}
                    className="px-4 py-2 bg-green-600 text-white rounded-xl text-xs font-black disabled:opacity-50"
                    disabled={checkingVerification}
                  >
                    {checkingVerification ? 'Checking...' : "I verified — continue"}
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      setIsResending(true);
                      setErrorMessage(null);
                      try {
                        const ok = await sendEmailVerificationToCurrentUser();
                        if (ok) {
                          setSuccessMessage('Verification email resent. Check your inbox.');
                        } else {
                          setErrorMessage('Could not resend verification email for this session. Switch to Sign In and try resending there.');
                        }
                      } catch (err) {
                        console.error('Resend error', err);
                        setErrorMessage(formatFirebaseAuthError(err, 'verify'));
                      } finally {
                        setIsResending(false);
                      }
                    }}
                    className="px-4 py-2 bg-blue-50 text-blue-700 rounded-xl text-xs font-black disabled:opacity-50"
                    disabled={isResending}
                  >
                    {isResending ? 'Resending...' : 'Resend verification email'}
                  </button>
                </div>
              </div>
            )}

          </form>
        )}

        {/* Footer */}
        <div className="border-t border-slate-100 pt-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-slate-600">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold tracking-wider">{APP_VERSION}</span>
            {isDebugEnabled && (
              <>
                <span className="text-slate-300">•</span>
                <button
                  onClick={() => setIsDebugOpen(true)}
                  type="button"
                  className="text-[11px] font-bold text-blue-700 hover:text-blue-900 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Terminal className="w-3 h-3" />
                  <span>Debug System / Firebase</span>
                </button>
              </>
            )}
          </div>
          <span className="text-[11px] font-semibold">{appDisplayName} &bull; {appPortalName}</span>
        </div>

        {/* Firebase Diagnostics Modal */}
        <FirebaseDebugModal isOpen={isDebugOpen} onClose={() => setIsDebugOpen(false)} />
      </div>
    </div>
  );
}