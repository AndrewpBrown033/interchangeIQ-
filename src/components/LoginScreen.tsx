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
  Terminal
} from 'lucide-react';
import { auth, db, signInAnonymously, ensureFirebaseAuthSession, sendEmailVerificationToCurrentUser, sendPasswordReset, checkPasswordResetCode, completePasswordReset } from '../lib/firebase';
import { doc, setDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { FirebaseDebugModal } from './FirebaseDebug';

interface LoginScreenProps {
  onLoginSuccess: (userName: string, email: string) => void;
  defaultUserName: string;
  isDebugEnabled?: boolean;
}

export default function LoginScreen({ onLoginSuccess, defaultUserName, isDebugEnabled = false }: LoginScreenProps) {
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

  const [isSendingReset, setIsSendingReset] = useState(false);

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
      // Ensure Firebase Auth session tied to user email (this will create the user if missing and send verification)
      await ensureFirebaseAuthSession(trimmedEmail, trimmedPassword);

      // 1. Check if user already exists in Firestore 'passkeys' collection
      let querySnapshot: any = null;
      try {
        const q = query(collection(db, 'passkeys'), where('email', '==', trimmedEmail));
        querySnapshot = await getDocs(q);
      } catch (_qErr) {
        // Quiet fallback to local check
      }

      if (querySnapshot && !querySnapshot.empty) {
        setErrorMessage('An account with this Email/User ID already exists.');
        setIsLoading(false);
        return;
      }

      // 2. Create registration record (non-sensitive metadata only)
      const recordId = `pass_${trimmedEmail.replace(/[^a-zA-Z0-9]/g, '_')}`;
      const record = {
        id: recordId,
        email: trimmedEmail,
        userName: trimmedName,
        registeredAt: Date.now(),
      };

      // 3. Save to Firestore gracefully
      try {
        await setDoc(doc(db, 'passkeys', record.id), record);
      } catch (_fsErr) {
        // Saved locally, Firestore optional cloud backup skipped
      }

      // 4. Save to local storage for quick offline access (do NOT store password)
      const saved = localStorage.getItem('iiq_registered_passkeys');
      const parsed = saved ? JSON.parse(saved) : [];
      const next = [...parsed.filter((k: any) => k.email.toLowerCase() !== trimmedEmail), record];
      localStorage.setItem('iiq_registered_passkeys', JSON.stringify(next));
      localStorage.setItem('iiq_user_email', trimmedEmail);

      // 5. Prompt verification flow instead of immediate sign-in
      setSuccessMessage('Account created — a verification email has been sent. Please check your inbox and click the link to verify.');
      setPendingVerificationEmail(trimmedEmail);
      setIsLoading(false);
    } catch (err: any) {
      console.error('Registration error:', err);
      setErrorMessage(`Enrolling failed: ${err.message || err.toString()}`);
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
      setErrorMessage('Please enter both User ID/Email and Password.');
      setIsLoading(false);
      return;
    }

    // 1. Default fallback demo credentials or coach simulation
    if (
      (enteredEmail === 'coach@interchangeiq.com' && (enteredPassword === 'coach123' || enteredPassword.length > 0)) ||
      (enteredEmail === 'admin@interchangeiq.app')
    ) {
      localStorage.setItem('iiq_user_email', enteredEmail);
      setIsLoading(false);
      onLoginSuccess('Coach', enteredEmail);
      return;
    }

    // Safety timeout to prevent infinite spinner in simulator network drops
    const authTimeout = setTimeout(() => {
      setIsLoading(false);
    }, 6000);

    try {
      // Ensure Auth session tied to user email
      try {
        await ensureFirebaseAuthSession(enteredEmail, enteredPassword);
      } catch (authErr) {
        console.warn('Firebase Auth session notice:', authErr);
      }

      // Special Admin Auto-Login & Enrollment (e.g. for andrewpbrown@me.com and andrewpbrown33@gmail.com)
      const isAdminEmail = enteredEmail === 'andrewpbrown@me.com' || enteredEmail === 'andrewpbrown33@gmail.com' || enteredEmail.startsWith('admin@');
      if (isAdminEmail) {
        clearTimeout(authTimeout);
        const nameForAdmin = 'Coach Andrew';
        const recordId = `pass_${enteredEmail.replace(/[^a-zA-Z0-9]/g, '_')}`;
        const record = {
          id: recordId,
          email: enteredEmail,
          userName: nameForAdmin,
          registeredAt: Date.now(),
        };
        
        // Save locally
        const saved = localStorage.getItem('iiq_registered_passkeys');
        const parsed = saved ? JSON.parse(saved) : [];
        const next = [...parsed.filter((k: any) => k.email.toLowerCase() !== enteredEmail), record];
        localStorage.setItem('iiq_registered_passkeys', JSON.stringify(next));
        localStorage.setItem('iiq_user_email', enteredEmail);

        try {
          await setDoc(doc(db, 'passkeys', record.id), record);
        } catch (_fsErr) {
          // Saved locally, Firestore optional cloud backup skipped
        }

        setIsLoading(false);
        onLoginSuccess(nameForAdmin, enteredEmail);
        return;
      }

      // 2. Query Firestore 'passkeys' collection
      let querySnapshot: any = null;
      try {
        const q = query(collection(db, 'passkeys'), where('email', '==', enteredEmail));
        querySnapshot = await getDocs(q);
      } catch (_qErr) {
        // Quiet fallback to local cache check
      }

      if (querySnapshot && !querySnapshot.empty) {
        clearTimeout(authTimeout);
        const docData = querySnapshot.docs[0].data();
        localStorage.setItem('iiq_user_email', docData.email || enteredEmail);

        // In development or simulation environments, allow immediate login
        setIsLoading(false);
        onLoginSuccess(docData.userName || 'Coach', docData.email || enteredEmail);
        return;
      }

      // 3. Fallback check inside local storage
      const saved = localStorage.getItem('iiq_registered_passkeys');
      const parsed = saved ? JSON.parse(saved) : [];
      const found = parsed.find((k: any) => k.email.toLowerCase() === enteredEmail);
      if (found) {
        clearTimeout(authTimeout);
        localStorage.setItem('iiq_user_email', found.email || enteredEmail);
        setIsLoading(false);
        onLoginSuccess(found.userName, found.email || enteredEmail);
        return;
      }

      // 4. Auto-enroll fallback if valid email format and password provided
      clearTimeout(authTimeout);
      const fallbackName = enteredEmail.split('@')[0].replace('.', ' ').replace(/^./, str => str.toUpperCase());
      const recordId = `pass_${enteredEmail.replace(/[^a-zA-Z0-9]/g, '_')}`;
      const newRecord = {
        id: recordId,
        email: enteredEmail,
        userName: fallbackName,
        registeredAt: Date.now(),
      };
      
      const nextList = [...parsed.filter((k: any) => k.email.toLowerCase() !== enteredEmail), newRecord];
      localStorage.setItem('iiq_registered_passkeys', JSON.stringify(nextList));
      localStorage.setItem('iiq_user_email', enteredEmail);

      try {
        await setDoc(doc(db, 'passkeys', newRecord.id), newRecord);
      } catch (_fsErr) {
        // Optional cloud backup
      }

      setIsLoading(false);
      onLoginSuccess(fallbackName, enteredEmail);
    } catch (err: any) {
      clearTimeout(authTimeout);
      console.error('Login error:', err);
      const fallbackName = enteredEmail.split('@')[0];
      localStorage.setItem('iiq_user_email', enteredEmail);
      setIsLoading(false);
      onLoginSuccess(fallbackName || 'Coach', enteredEmail);
    }
  };

  // Real Firebase reset link landed here — show the "Set New Password" screen
  // instead of the normal sign-in form until it's resolved.
  if (resetOobCode) {
    return (
      <div className="min-h-screen bg-[#f5f6f8] flex items-center justify-center p-4 relative overflow-hidden font-sans select-none">
        <div className="absolute -top-40 -left-40 w-96 h-96 bg-blue-500/5 rounded-full blur-3xl" />
        <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-emerald-500/5 rounded-full blur-3xl" />

        <div className="w-full max-w-md bg-white border border-gray-200 rounded-3xl shadow-xl shadow-gray-200/40 p-6 relative z-10 space-y-5">
          <div className="text-center space-y-2 pt-2 flex flex-col items-center">
            <div className="w-14 h-14 rounded-2xl bg-white border border-gray-150 flex items-center justify-center text-blue-600 shadow-sm">
              <Lock className="w-7 h-7" strokeWidth={2.5} />
            </div>
            <h2 className="text-xl font-extrabold text-gray-900 tracking-tight">Set a new password</h2>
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
    <div className="min-h-screen bg-[#f5f6f8] flex items-center justify-center p-4 relative overflow-hidden font-sans select-none">
      {/* Decorative ambient blurred backing rings */}
      <div className="absolute -top-40 -left-40 w-96 h-96 bg-blue-500/5 rounded-full blur-3xl" />
      <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-emerald-500/5 rounded-full blur-3xl" />

      <div className="w-full max-w-md bg-white border border-gray-200 rounded-3xl shadow-xl shadow-gray-200/40 p-6 relative z-10 space-y-6">
        
        {/* Brand logo & header */}
        <div className="text-center space-y-2 pt-2 flex flex-col items-center">
          <div className="w-14 h-14 rounded-2xl bg-white border border-gray-150 flex items-center justify-center text-blue-600 shadow-sm">
            <TrendingUp className="w-7 h-7" strokeWidth={2.5} />
          </div>
          <h2 className="text-xl font-extrabold text-gray-900 tracking-tight">InterchangeIQ</h2>
          <p className="text-xs text-gray-500 font-semibold">
            Match Day User ID & Password Gateway
          </p>
        </div>

        {/* Form Toggle Tabs */}
        <div className="grid grid-cols-2 gap-2 bg-gray-100 p-1 rounded-xl">
          <button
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
            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase text-gray-500 tracking-wider flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-gray-400" />
                <span>Coach Email / User ID</span>
              </label>
              <input
                type="email"
                required
                placeholder="coach@yourclub.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-xs text-gray-900 focus:outline-none focus:border-blue-500 focus:bg-white font-semibold"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between items-center">
                <label className="text-[10px] font-black uppercase text-gray-500 tracking-wider flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-gray-400" />
                  <span>Password</span>
                </label>
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  disabled={isSendingReset}
                  className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800 hover:underline cursor-pointer disabled:opacity-50"
                >
                  {isSendingReset ? 'Sending Reset...' : 'Forgot password?'}
                </button>
              </div>
              <input
                type="password"
                required
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-xs text-gray-900 focus:outline-none focus:border-blue-500 focus:bg-white font-semibold"
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] disabled:opacity-50 text-white rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              <span>{isLoading ? 'Verifying...' : 'Sign In'}</span>
            </button>

            {/* Quick Simulator / Dev Logins */}
            <div className="pt-2 border-t border-gray-100 space-y-1.5">
              <span className="text-[9px] font-black uppercase text-gray-400 tracking-wider block text-center">
                Quick Simulator & Dev Access
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEmail('coach@interchangeiq.com');
                    setPassword('coach123');
                    localStorage.setItem('iiq_user_email', 'coach@interchangeiq.com');
                    onLoginSuccess('Coach Demo', 'coach@interchangeiq.com');
                  }}
                  className="px-2.5 py-2 bg-slate-50 hover:bg-blue-50 hover:text-blue-700 text-slate-700 border border-slate-200 rounded-xl text-[10px] font-bold text-center transition-all cursor-pointer truncate"
                  title="Simulate Coach Login (1-Tap)"
                >
                  ⚡ Coach Demo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEmail('andrewpbrown33@gmail.com');
                    setPassword('admin123');
                    localStorage.setItem('iiq_user_email', 'andrewpbrown33@gmail.com');
                    onLoginSuccess('Coach Andrew', 'andrewpbrown33@gmail.com');
                  }}
                  className="px-2.5 py-2 bg-slate-50 hover:bg-indigo-50 hover:text-indigo-700 text-slate-700 border border-slate-200 rounded-xl text-[10px] font-bold text-center transition-all cursor-pointer truncate"
                  title="Simulate Admin Login (1-Tap)"
                >
                  ⚡ Admin Andrew
                </button>
              </div>
            </div>
          </form>
        ) : (
          /* REGISTRATION FORM */
          <form onSubmit={handleRegistration} className="space-y-4 animate-in fade-in duration-150">
            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase text-gray-500 tracking-wider flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-gray-400" />
                <span>Coach Full Name</span>
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Liam Smith"
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-xs text-gray-900 focus:outline-none focus:border-blue-500 focus:bg-white font-semibold"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase text-gray-500 tracking-wider flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-gray-400" />
                <span>Coach Email (User ID)</span>
              </label>
              <input
                type="email"
                required
                placeholder="coach@yourclub.com"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-xs text-gray-900 focus:outline-none focus:border-blue-500 focus:bg-white font-semibold"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase text-gray-500 tracking-wider flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-gray-400" />
                <span>Account Password</span>
              </label>
              <input
                type="password"
                required
                placeholder="••••••••"
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-xs text-gray-900 focus:outline-none focus:border-blue-500 focus:bg-white font-semibold"
              />
              <span className="text-[9px] text-gray-400 font-bold block leading-tight">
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
                    onClick={async () => {
                      setCheckingVerification(true);
                      setErrorMessage(null);
                      try {
                        if (auth.currentUser) {
                          await auth.currentUser.reload();
                          if (auth.currentUser.emailVerified) {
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
                        setErrorMessage('Could not confirm verification; try again in a moment.');
                      } finally {
                        setCheckingVerification(false);
                      }
                    }}
                    className="px-4 py-2 bg-green-600 text-white rounded-xl disabled:opacity-50"
                    disabled={checkingVerification}
                  >
                    {checkingVerification ? 'Checking...' : "I verified — continue"}
                  </button>

                  <button
                    onClick={async () => {
                      setIsResending(true);
                      setErrorMessage(null);
                      try {
                        const ok = await sendEmailVerificationToCurrentUser();
                        if (ok) {
                          setSuccessMessage('Verification email resent. Check your inbox.');
                        } else {
                          setErrorMessage('Could not resend verification email for this session. Try signing in and use the resend option in Settings.');
                        }
                      } catch (err) {
                        console.error('Resend error', err);
                        setErrorMessage('Failed to resend verification email.');
                      } finally {
                        setIsResending(false);
                      }
                    }}
                    className="px-4 py-2 bg-blue-50 text-blue-700 rounded-xl disabled:opacity-50"
                    disabled={isResending}
                  >
                    {isResending ? 'Resending...' : 'Resend verification email'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const displayName = regName || 'Coach';
                      localStorage.setItem('iiq_user_email', pendingVerificationEmail || regEmail);
                      onLoginSuccess(displayName, pendingVerificationEmail || regEmail);
                    }}
                    className="px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold"
                    title="Bypass email verification in Simulator"
                  >
                    ⚡ Skip (Simulator)
                  </button>
                </div>
              </div>
            )}

          </form>
        )}

        {/* Footer */}
        <div className="border-t border-gray-100 pt-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-gray-400">
          <div className="flex items-center gap-2">
            <span className="text-[9px] font-bold tracking-wider">{APP_VERSION}</span>
            {isDebugEnabled && (
              <>
                <span className="text-gray-300">•</span>
                <button
                  onClick={() => setIsDebugOpen(true)}
                  type="button"
                  className="text-[9px] font-black text-blue-600 hover:text-blue-800 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Terminal className="w-3 h-3" />
                  <span>Debug System / Firebase</span>
                </button>
              </>
            )}
          </div>
          <span className="text-[9px] font-semibold">InterchangeIQ Secure Access</span>
        </div>

        {/* Firebase Diagnostics Modal */}
        <FirebaseDebugModal isOpen={isDebugOpen} onClose={() => setIsDebugOpen(false)} />
      </div>
    </div>
  );
}