import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  ShieldCheck,
  Trophy,
  LogOut,
  ArrowRight,
  BookOpen,
  Clock,
  Activity,
  Lock,
  Compass,
  Shield,
  Users,
  Settings,
} from 'lucide-react';
import { collection, doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from './lib/firebase';
import LoginScreen from './components/LoginScreen';
import { useAuthSession } from './hooks/useAuthSession';
import { resolveChooserPortalClick } from './utils/authGate';
import { hasPortalAccess } from './utils/accessControl';
import {
  buildOwnerAdminSyncPayload,
  findPendingInviteForUser,
  isAdminRole,
  parseFirestoreUserDoc,
  resolveCurrentUserProfile,
  type ParsedUserRecord,
} from './utils/userRole';
import type { UserProfile } from './types';

interface AppChooserProps {
  onSelectApp: (app: 'app' | 'training' | 'admin', options?: { replace?: boolean }) => void;
}

export default function AppChooser({ onSelectApp }: AppChooserProps) {
  const {
    currentUser,
    authReady,
    isAuthenticated,
    userName,
    userEmail,
    completeLogin,
    logout,
  } = useAuthSession();

  const [showLoginModal, setShowLoginModal] = useState(false);
  const [pendingTargetApp, setPendingTargetApp] = useState<'app' | 'training' | null>(null);
  const [users, setUsers] = useState<ParsedUserRecord[]>([]);
  const [usersLoaded, setUsersLoaded] = useState(false);
  const autoRedirectedRef = useRef(false);
  const ownerSyncAttemptedUidRef = useRef<string | null>(null);

  // Load Firestore user records when signed in so portal visibility & single-portal auto-open are authoritative
  useEffect(() => {
    if (!authReady || !isAuthenticated || !currentUser || currentUser.isAnonymous) {
      setUsers([]);
      setUsersLoaded(false);
      autoRedirectedRef.current = false;
      return;
    }

    let active = true;
    const unsub = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        if (!active) return;
        const list: ParsedUserRecord[] = [];
        snap.forEach((docSnap) => {
          list.push(
            parseFirestoreUserDoc(docSnap.id, docSnap.data() as Record<string, unknown>, 'Member')
          );
        });
        setUsers(list);
        setUsersLoaded(true);

        const ownerPayload = buildOwnerAdminSyncPayload(list, currentUser, userName);
        if (ownerPayload && ownerSyncAttemptedUidRef.current !== currentUser.uid) {
          ownerSyncAttemptedUidRef.current = currentUser.uid;
          setDoc(doc(db, 'users', currentUser.uid), ownerPayload, { merge: true }).catch(() => {});
        }
      },
      async () => {
        try {
          const ownSnap = await getDoc(doc(db, 'users', currentUser.uid));
          if (!active) return;
          if (ownSnap.exists()) {
            setUsers([
              parseFirestoreUserDoc(
                ownSnap.id,
                ownSnap.data() as Record<string, unknown>,
                currentUser.displayName || 'Member'
              ),
            ]);
          }
        } catch {
          // leave users empty if offline
        } finally {
          if (active) setUsersLoaded(true);
        }
      }
    );
    return () => {
      active = false;
      unsub();
    };
  }, [authReady, isAuthenticated, currentUser]);

  const currentUserProfile = useMemo<UserProfile | null>(() => {
    if (!isAuthenticated || !currentUser) return null;
    return resolveCurrentUserProfile(users, currentUser, userEmail);
  }, [isAuthenticated, currentUser, users, userEmail]);

  const pendingInvite = useMemo<UserProfile | null>(() => {
    if (!isAuthenticated || !currentUser) return null;
    return findPendingInviteForUser(users, currentUser, userEmail);
  }, [isAuthenticated, currentUser, users, userEmail]);

  const isAdmin = isAuthenticated && isAdminRole(currentUserProfile?.role);
  const canOpenGame = !isAuthenticated || hasPortalAccess('app', currentUserProfile);
  const canOpenTraining = !isAuthenticated || hasPortalAccess('training', currentUserProfile);

  // Portals actually accessible to the authenticated user (drives both cards and single-portal bypass)
  const accessibleTargets = useMemo<Array<'app' | 'training' | 'admin'>>(() => {
    if (!isAuthenticated) return ['app', 'training'];
    const list: Array<'app' | 'training' | 'admin'> = [];
    if (hasPortalAccess('app', currentUserProfile)) list.push('app');
    if (hasPortalAccess('training', currentUserProfile)) list.push('training');
    if (isAdmin) list.push('admin');
    return list;
  }, [isAuthenticated, currentUserProfile, isAdmin]);

  // If the signed-in user only has ONE portal, skip the selector page completely
  useEffect(() => {
    if (!isAuthenticated || !usersLoaded || showLoginModal || autoRedirectedRef.current) return;
    if (pendingInvite && accessibleTargets.length === 0) {
      autoRedirectedRef.current = true;
      onSelectApp('app', { replace: true });
      return;
    }
    if (accessibleTargets.length === 1) {
      autoRedirectedRef.current = true;
      onSelectApp(accessibleTargets[0], { replace: true });
    }
  }, [isAuthenticated, usersLoaded, showLoginModal, accessibleTargets, pendingInvite, onSelectApp]);

  const handlePortalCardClick = (target: 'app' | 'training') => {
    if (!authReady) {
      setPendingTargetApp(target);
      setShowLoginModal(true);
      return;
    }
    const resolution = resolveChooserPortalClick(target, isAuthenticated);
    if (resolution.action === 'open') {
      onSelectApp(resolution.target);
      return;
    }
    setPendingTargetApp(resolution.pendingTarget);
    setShowLoginModal(true);
  };

  const displayName = userName || currentUser?.displayName || userEmail.split('@')[0] || 'Coach';
  const displayEmail = userEmail || currentUser?.email || '';

  if (showLoginModal) {
    return (
      <LoginScreen
        defaultUserName={displayName}
        onBackToChooser={() => {
          setPendingTargetApp(null);
          setShowLoginModal(false);
        }}
        onLoginSuccess={(name, email) => {
          const ok = completeLogin(name, email);
          setShowLoginModal(false);
          const nextApp = pendingTargetApp;
          setPendingTargetApp(null);
          if (ok && nextApp) {
            onSelectApp(nextApp);
          }
        }}
      />
    );
  }

  // While resolving signed-in user's portals, avoid flashing selector cards (especially for single-portal users)
  if (
    isAuthenticated &&
    (!usersLoaded || accessibleTargets.length === 1)
  ) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm px-6 py-5 flex items-center gap-3 text-slate-700">
          <ShieldCheck className="w-5 h-5 text-blue-600 animate-pulse" />
          <span className="text-xs font-extrabold tracking-wide">Opening your workspace...</span>
        </div>
      </div>
    );
  }

  const showGameCard = !isAuthenticated || canOpenGame;
  const showTrainingCard = !isAuthenticated || canOpenTraining;
  const showAdminCard = isAuthenticated && isAdmin;
  const visibleCardCount =
    Number(showGameCard) + Number(showTrainingCard) + Number(showAdminCard);

  const gridClass =
    visibleCardCount >= 3
      ? 'grid-cols-1 md:grid-cols-3 max-w-6xl'
      : visibleCardCount === 2
        ? 'grid-cols-1 md:grid-cols-2 max-w-4xl'
        : 'grid-cols-1 max-w-lg';

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)] flex flex-col justify-between p-4 sm:p-6 lg:p-10 selection:bg-blue-100 selection:text-blue-900">
      {/* Top Bar Header */}
      <header className="max-w-6xl w-full mx-auto flex items-center justify-between gap-4 py-2">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
              InterchangeIQ
            </h1>
            <p className="text-xs text-slate-600 font-medium hidden sm:block">
              AFL Coaching, Match Operations & Training Design
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {isAuthenticated ? (
            <div className="flex items-center gap-2.5 bg-white border border-slate-200 px-3 py-1.5 rounded-xl">
              <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center text-xs font-extrabold">
                {displayName.slice(0, 2).toUpperCase()}
              </div>
              <div className="hidden sm:block text-left text-xs leading-tight pr-1">
                <span className="font-bold text-slate-900 block truncate max-w-[140px]">{displayName}</span>
                {displayEmail && (
                  <span className="text-[11px] text-slate-600 block truncate max-w-[140px]">
                    {displayEmail}
                  </span>
                )}
              </div>
              <button
                onClick={logout}
                title="Sign Out"
                className="p-1.5 hover:bg-rose-50 hover:text-rose-700 text-slate-600 rounded-lg transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              onClick={() => {
                setPendingTargetApp(null);
                setShowLoginModal(true);
              }}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Sign In / Register</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Center Content */}
      <main className="max-w-6xl w-full mx-auto my-auto py-8 sm:py-12 space-y-8">
        <div className="text-center space-y-2.5 max-w-2xl mx-auto">
          <p className="text-xs font-extrabold uppercase tracking-widest text-blue-700">
            Coaching Workspace Suite
          </p>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-slate-900 tracking-tight leading-tight">
            {isAuthenticated && visibleCardCount === 0
              ? 'Access pending approval'
              : 'Choose your workspace'}
          </h2>
          <p className="text-sm sm:text-base text-slate-600 font-medium leading-relaxed">
            {isAuthenticated
              ? visibleCardCount === 0
                ? 'Your account does not have any portals enabled yet. Contact a club administrator to be assigned a team and portal.'
                : 'Select a coaching workspace below to continue.'
              : 'Sign in with a verified account to open Game Management or Training Planner.'}
          </p>
        </div>

        {isAuthenticated && visibleCardCount === 0 ? (
          <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4 shadow-xs">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <p className="text-sm font-extrabold text-slate-900">
                Role: {currentUserProfile?.role || 'Provisional'}
              </p>
              {displayEmail && (
                <p className="text-xs text-slate-600 font-semibold break-all">{displayEmail}</p>
              )}
            </div>
            <button
              type="button"
              onClick={logout}
              className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-extrabold cursor-pointer transition"
            >
              Sign Out / Switch Account
            </button>
          </div>
        ) : (
          <div className={`grid gap-6 mx-auto ${gridClass}`}>
            {/* Card 1: Game Management */}
            {showGameCard && (
              <div
                onClick={() => handlePortalCardClick('app')}
                className="group bg-white border border-slate-200 hover:border-blue-400 rounded-2xl p-6 flex flex-col justify-between transition-all duration-200 cursor-pointer text-left shadow-xs hover:shadow-md"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="w-11 h-11 rounded-xl bg-blue-600 flex items-center justify-center text-white">
                      <Trophy className="w-5 h-5" />
                    </div>
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-blue-700">
                      {isAuthenticated ? 'Match Day' : 'Sign In Required'}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-xl font-extrabold text-slate-900 group-hover:text-blue-700 transition-colors">
                      Game Management
                    </h3>
                    <p className="text-xs text-slate-600 mt-1.5 font-medium leading-relaxed">
                      Magnetic whiteboard lineups, live rotation timers, scoring, junior rules, and player growth tracking.
                    </p>
                  </div>

                  <ul className="divide-y divide-slate-100 border-t border-slate-100 pt-1">
                    {[
                      { icon: Clock, label: 'Lineups & Rotations' },
                      { icon: Activity, label: 'Player Development' },
                      { icon: ShieldCheck, label: 'Scoring & Game History' },
                    ].map((item, idx) => (
                      <li key={idx} className="flex items-center gap-2.5 py-2 text-slate-700 text-xs font-semibold">
                        <item.icon className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-4 mt-4 border-t border-slate-100">
                  <button
                    type="button"
                    className="w-full py-2.5 px-4 bg-slate-900 group-hover:bg-blue-600 text-white rounded-xl text-xs font-extrabold transition-colors cursor-pointer flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      {!isAuthenticated && <Lock className="w-3.5 h-3.5" />}
                      <span>{isAuthenticated ? 'Open Game Management' : 'Sign In to Open Game Management'}</span>
                    </span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                  </button>
                </div>
              </div>
            )}

            {/* Card 2: Training Planner */}
            {showTrainingCard && (
              <div
                onClick={() => handlePortalCardClick('training')}
                className="group bg-white border border-slate-200 hover:border-indigo-400 rounded-2xl p-6 flex flex-col justify-between transition-all duration-200 cursor-pointer text-left shadow-xs hover:shadow-md"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="w-11 h-11 rounded-xl bg-indigo-600 flex items-center justify-center text-white">
                      <BookOpen className="w-5 h-5" />
                    </div>
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-700">
                      {isAuthenticated ? 'Training & Strength' : 'Sign In Required'}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-xl font-extrabold text-slate-900 group-hover:text-indigo-700 transition-colors">
                      Training Planner
                    </h3>
                    <p className="text-xs text-slate-600 mt-1.5 font-medium leading-relaxed">
                      Football drill studio, girls U/12–U/16 speed & leap strength programs, AFL plyometrics, and timelines.
                    </p>
                  </div>

                  <ul className="divide-y divide-slate-100 border-t border-slate-100 pt-1">
                    {[
                      { icon: Compass, label: 'Tactical Drill Studio' },
                      { icon: BookOpen, label: 'Strength & AFL Plyometrics' },
                      { icon: CalendarDays, label: 'Weekly & 6-Week Timeline' },
                    ].map((item, idx) => (
                      <li key={idx} className="flex items-center gap-2.5 py-2 text-slate-700 text-xs font-semibold">
                        <item.icon className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-4 mt-4 border-t border-slate-100">
                  <button
                    type="button"
                    className="w-full py-2.5 px-4 bg-slate-900 group-hover:bg-indigo-600 text-white rounded-xl text-xs font-extrabold transition-colors cursor-pointer flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      {!isAuthenticated && <Lock className="w-3.5 h-3.5" />}
                      <span>{isAuthenticated ? 'Open Training Planner' : 'Sign In to Open Training Planner'}</span>
                    </span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                  </button>
                </div>
              </div>
            )}

            {/* Card 3: Admin Portal (visible ONLY to signed-in Admins — never on login/signed-out views) */}
            {showAdminCard && (
              <div
                onClick={() => onSelectApp('admin')}
                className="group bg-white border border-emerald-200 hover:border-emerald-500 rounded-2xl p-6 flex flex-col justify-between transition-all duration-200 cursor-pointer text-left shadow-xs hover:shadow-md"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="w-11 h-11 rounded-xl bg-emerald-700 flex items-center justify-center text-white">
                      <Shield className="w-5 h-5" />
                    </div>
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">
                      Admin Only
                    </span>
                  </div>

                  <div>
                    <h3 className="text-xl font-extrabold text-slate-900 group-hover:text-emerald-700 transition-colors">
                      Admin Portal
                    </h3>
                    <p className="text-xs text-slate-600 mt-1.5 font-medium leading-relaxed">
                      Add user requests, approve accounts, assign teams, and control portal access across the suite.
                    </p>
                  </div>

                  <ul className="divide-y divide-slate-100 border-t border-slate-100 pt-1">
                    {[
                      { icon: Users, label: 'User Requests & Approvals' },
                      { icon: ShieldCheck, label: 'Role & Team Assignments' },
                      { icon: Settings, label: 'Portal Access Toggles' },
                    ].map((item, idx) => (
                      <li key={idx} className="flex items-center gap-2.5 py-2 text-slate-700 text-xs font-semibold">
                        <item.icon className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-4 mt-4 border-t border-slate-100">
                  <button
                    type="button"
                    className="w-full py-2.5 px-4 bg-slate-900 group-hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold transition-colors cursor-pointer flex items-center justify-between"
                  >
                    <span>Open Admin Portal</span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      <footer className="max-w-6xl w-full mx-auto text-center py-4 border-t border-slate-200 text-xs text-slate-600 font-medium">
        InterchangeIQ &bull; Australian Rules Football Coaching, Matchday Management & Training Design
      </footer>
    </div>
  );
}
