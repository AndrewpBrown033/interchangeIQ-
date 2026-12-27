import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { isVerifiedFirebaseUser } from '../utils/authGate';

export interface AuthSessionState {
  currentUser: User | null;
  authReady: boolean;
  isAuthenticated: boolean;
  userName: string;
  userEmail: string;
  setUserName: (name: string) => void;
  completeLogin: (name: string, email: string) => boolean;
  logout: () => Promise<void>;
}

function readStoredString(key: string, fallback = ''): string {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function writeStoredString(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

function removeStoredKey(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

/**
 * Shared Firebase Auth session hook used by AppChooser, Game Management (`App`),
 * Training Planner (`TrainingPlannerApp`), and `RootApp`.
 *
 * Never trusts stale `localStorage` flags on their own: waits for Firebase Auth
 * to initialize and verifies that `auth.currentUser` is a non-anonymous,
 * email-verified user before setting `isAuthenticated = true`.
 */
export function useAuthSession(): AuthSessionState {
  const [currentUser, setCurrentUser] = useState<User | null>(() => auth.currentUser);
  const [authReady, setAuthReady] = useState<boolean>(() =>
    isVerifiedFirebaseUser(auth.currentUser)
  );
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() =>
    isVerifiedFirebaseUser(auth.currentUser)
  );
  const [userName, setUserName] = useState<string>(() =>
    auth.currentUser?.displayName || readStoredString('iiq_username', 'Coach')
  );
  const [userEmail, setUserEmail] = useState<string>(() =>
    auth.currentUser?.email || readStoredString('iiq_user_email', '')
  );

  useEffect(() => {
    let active = true;

    const applyAuthUser = (user: User | null) => {
      if (!active) return;
      setCurrentUser(user);
      if (isVerifiedFirebaseUser(user)) {
        setIsAuthenticated(true);
        writeStoredString('iiq_authenticated', 'true');
        if (user?.email) {
          setUserEmail(user.email);
          writeStoredString('iiq_user_email', user.email);
        }
        if (user?.displayName) {
          setUserName(user.displayName);
          writeStoredString('iiq_username', user.displayName);
        }
      } else {
        setIsAuthenticated(false);
        removeStoredKey('iiq_authenticated');
      }
      setAuthReady(true);
    };

    const unsubscribe = onAuthStateChanged(auth, applyAuthUser);

    const safetyTimeout = window.setTimeout(() => {
      if (active) setAuthReady(true);
    }, 1500);

    if (typeof auth.authStateReady === 'function') {
      auth
        .authStateReady()
        .then(() => {
          applyAuthUser(auth.currentUser);
        })
        .catch(() => {
          if (active) setAuthReady(true);
        });
    } else {
      setAuthReady(true);
    }

    return () => {
      active = false;
      window.clearTimeout(safetyTimeout);
      unsubscribe();
    };
  }, []);

  const completeLogin = useCallback((name: string, email: string): boolean => {
    const firebaseUser = auth.currentUser;
    if (!isVerifiedFirebaseUser(firebaseUser)) {
      setIsAuthenticated(false);
      removeStoredKey('iiq_authenticated');
      return false;
    }

    const cleanName = name.trim() || firebaseUser?.displayName || 'Coach';
    const cleanEmail = (email || firebaseUser?.email || '').trim().toLowerCase();

    setCurrentUser(firebaseUser);
    setUserName(cleanName);
    if (cleanEmail) {
      setUserEmail(cleanEmail);
      writeStoredString('iiq_user_email', cleanEmail);
    }
    writeStoredString('iiq_username', cleanName);
    writeStoredString('iiq_authenticated', 'true');
    try {
      sessionStorage.removeItem('iiq_just_logged_out');
    } catch {
      // ignore
    }
    setIsAuthenticated(true);
    setAuthReady(true);
    return true;
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    try {
      await signOut(auth);
    } catch {
      // ignore signOut network errors and clear local session state regardless
    }
    removeStoredKey('iiq_authenticated');
    removeStoredKey('iiq_user_allowed_portals');
    removeStoredKey('iiq_users');
    removeStoredKey('iiq_teams');
    removeStoredKey('iiq_active_team_id');
    removeStoredKey('iiq_user_email');
    removeStoredKey('iiq_username');
    try {
      sessionStorage.setItem('iiq_just_logged_out', '1');
    } catch {
      // ignore
    }
    setCurrentUser(null);
    setUserEmail('');
    setUserName('Coach');
    setIsAuthenticated(false);
    setAuthReady(true);
  }, []);

  return {
    currentUser,
    authReady,
    isAuthenticated,
    userName,
    userEmail,
    setUserName,
    completeLogin,
    logout,
  };
}
