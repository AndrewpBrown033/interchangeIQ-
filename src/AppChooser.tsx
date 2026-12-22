import React, { useEffect, useState } from 'react';
import { CalendarDays, ShieldCheck, Trophy, Users, LogOut, ArrowRight, UserCheck, Sparkles, BookOpen, Clock, Activity, Lock, Compass } from 'lucide-react';
import { auth, ensureFirebaseAuthSession } from './lib/firebase';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import LoginScreen from './components/LoginScreen';

interface AppChooserProps {
  onSelectApp: (app: 'app' | 'portal' | 'training') => void;
}

export default function AppChooser({ onSelectApp }: AppChooserProps) {
  const [currentUser, setCurrentUser] = useState<User | null>(() => auth.currentUser);
  const [cachedName, setCachedName] = useState(() => localStorage.getItem('iiq_username') || '');
  const [cachedEmail, setCachedEmail] = useState(() => localStorage.getItem('iiq_user_email') || '');
  const [isAuth, setIsAuth] = useState(() => localStorage.getItem('iiq_authenticated') === 'true');
  const [showLoginModal, setShowLoginModal] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      if (user) {
        setIsAuth(true);
        if (user.email) {
          setCachedEmail(user.email);
          localStorage.setItem('iiq_user_email', user.email);
        }
        if (user.displayName) {
          setCachedName(user.displayName);
          localStorage.setItem('iiq_username', user.displayName);
        }
      } else {
        const localAuth = localStorage.getItem('iiq_authenticated') === 'true';
        setIsAuth(localAuth);
      }
    });
    return () => unsubscribe();
  }, []);

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
    localStorage.removeItem('iiq_authenticated');
    setIsAuth(false);
    setCurrentUser(null);
  };

  const displayName = cachedName || currentUser?.displayName || cachedEmail.split('@')[0] || 'Coach';
  const displayEmail = cachedEmail || currentUser?.email || '';

  if (showLoginModal) {
    return (
      <LoginScreen
        defaultUserName={displayName}
        onBackToChooser={() => setShowLoginModal(false)}
        onLoginSuccess={(name, email) => {
          setCachedName(name);
          setCachedEmail(email);
          localStorage.setItem('iiq_username', name);
          if (email) {
            localStorage.setItem('iiq_user_email', email);
          }
          localStorage.setItem('iiq_authenticated', 'true');
          setIsAuth(true);
          setShowLoginModal(false);
          if (email) {
            ensureFirebaseAuthSession(email).catch((err) => {
              console.warn('Firebase Auth sync error:', err);
            });
          }
        }}
      />
    );
  }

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

        {isAuth ? (
          <div className="flex items-center gap-2.5 bg-white border border-slate-200 px-3 py-1.5 rounded-xl">
            <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center text-xs font-extrabold">
              {displayName.slice(0, 2).toUpperCase()}
            </div>
            <div className="hidden sm:block text-left text-xs leading-tight pr-1">
              <span className="font-bold text-slate-900 block truncate max-w-[140px]">{displayName}</span>
              {displayEmail && <span className="text-[11px] text-slate-600 block truncate max-w-[140px]">{displayEmail}</span>}
            </div>
            <button
              onClick={handleLogout}
              title="Sign Out"
              className="p-1.5 hover:bg-rose-50 hover:text-rose-700 text-slate-600 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button
            onClick={() => setShowLoginModal(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold transition cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Sign In / Register</span>
          </button>
        )}
      </header>

      {/* Main Center Content */}
      <main className="max-w-6xl w-full mx-auto my-auto py-8 sm:py-12 space-y-8">
        <div className="text-center space-y-2.5 max-w-2xl mx-auto">
          <p className="text-xs font-extrabold uppercase tracking-widest text-blue-700">
            Coaching Workspace Suite
          </p>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-slate-900 tracking-tight leading-tight">
            Choose your portal
          </h2>
          <p className="text-sm sm:text-base text-slate-600 font-medium leading-relaxed">
            Sign in once for matchday operations, training & strength design, and squad communications.
          </p>
        </div>

        {/* 3 App Selection Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 lg:gap-6">
          {/* Card 1: Game Management */}
          <div
            onClick={() => onSelectApp('app')}
            className="group bg-white border border-slate-200 hover:border-blue-400 rounded-2xl p-6 flex flex-col justify-between transition-all duration-200 cursor-pointer text-left shadow-xs hover:shadow-md"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-11 h-11 rounded-xl bg-blue-600 flex items-center justify-center text-white">
                  <Trophy className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-blue-700">
                  Match Day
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
                <span>Open Game Management</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </button>
            </div>
          </div>

          {/* Card 2: Training Planner */}
          <div
            onClick={() => onSelectApp('training')}
            className="group bg-white border border-slate-200 hover:border-indigo-400 rounded-2xl p-6 flex flex-col justify-between transition-all duration-200 cursor-pointer text-left shadow-xs hover:shadow-md"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-11 h-11 rounded-xl bg-indigo-600 flex items-center justify-center text-white">
                  <BookOpen className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-700">
                  Training & Strength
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
                <span>Open Training Planner</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </button>
            </div>
          </div>

          {/* Card 3: Team Portal */}
          <div
            onClick={() => onSelectApp('portal')}
            className="group bg-white border border-slate-200 hover:border-emerald-400 rounded-2xl p-6 flex flex-col justify-between transition-all duration-200 cursor-pointer text-left shadow-xs hover:shadow-md"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-11 h-11 rounded-xl bg-emerald-600 flex items-center justify-center text-white">
                  <CalendarDays className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">
                  Players & Squad
                </span>
              </div>

              <div>
                <h3 className="text-xl font-extrabold text-slate-900 group-hover:text-emerald-700 transition-colors">
                  Team Portal
                </h3>
                <p className="text-xs text-slate-600 mt-1.5 font-medium leading-relaxed">
                  Squad hub for players and parents — schedules, RSVPs, tasks, and real-time chat channels.
                </p>
              </div>

              <ul className="divide-y divide-slate-100 border-t border-slate-100 pt-1">
                {[
                  { icon: Users, label: 'Message Board & Chat' },
                  { icon: CalendarDays, label: 'Training & Match Calendar' },
                  { icon: UserCheck, label: 'RSVP & Call-Outs' },
                ].map((item, idx) => (
                  <li key={idx} className="flex items-center gap-2.5 py-2 text-slate-700 text-xs font-semibold">
                    <item.icon className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-4 mt-4 border-t border-slate-100">
              <button
                type="button"
                className="w-full py-2.5 px-4 bg-slate-900 group-hover:bg-emerald-600 text-white rounded-xl text-xs font-extrabold transition-colors cursor-pointer flex items-center justify-between"
              >
                <span>Open Team Portal</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </button>
            </div>
          </div>
        </div>
      </main>

      <footer className="max-w-6xl w-full mx-auto text-center py-4 border-t border-slate-200 text-xs text-slate-600 font-medium">
        InterchangeIQ &bull; Australian Rules Football Coaching, Matchday Management & Training Design
      </footer>
    </div>
  );
}
