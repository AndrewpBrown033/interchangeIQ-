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
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)] flex flex-col justify-between p-4 sm:p-6 lg:p-10 selection:bg-blue-100 selection:text-blue-900 relative overflow-hidden">
      {/* Soft ambient blobs */}
      <div className="pointer-events-none absolute -top-32 -left-24 w-[28rem] h-[28rem] rounded-full bg-blue-400/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -right-20 w-[32rem] h-[32rem] rounded-full bg-emerald-400/10 blur-3xl" />
      <div className="pointer-events-none absolute top-1/3 right-1/4 w-64 h-64 rounded-full bg-indigo-300/10 blur-3xl" />

      {/* Top Bar Header */}
      <header className="relative z-10 max-w-6xl w-full mx-auto flex items-center justify-between gap-4 py-2">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-white border border-blue-100 flex items-center justify-center text-blue-600 shadow-sm">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-black tracking-tight text-[var(--navy)] flex items-center gap-2">
              InterchangeIQ
              <span className="text-[10px] font-black uppercase tracking-wider bg-blue-50 text-blue-700 border border-blue-100 px-2 py-0.5 rounded-md">
                Suite
              </span>
            </h1>
            <p className="text-xs text-[var(--muted)] font-semibold hidden sm:block">
              AFL Coaching, Match Operations & Training Design
            </p>
          </div>
        </div>

        {isAuth ? (
          <div className="flex items-center gap-2 bg-white border border-[var(--line)] px-3 py-1.5 rounded-xl shadow-sm">
            <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center text-xs font-black">
              {displayName.slice(0, 2).toUpperCase()}
            </div>
            <div className="hidden sm:block text-left text-xs leading-tight pr-1">
              <span className="font-bold text-[var(--ink)] block truncate max-w-[140px]">{displayName}</span>
              {displayEmail && <span className="text-[10px] text-[var(--muted)] block truncate max-w-[140px]">{displayEmail}</span>}
            </div>
            <button
              onClick={handleLogout}
              title="Sign Out"
              className="p-1.5 hover:bg-red-50 hover:text-red-600 text-[var(--muted)] rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button
            onClick={() => setShowLoginModal(true)}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[var(--blue)] hover:brightness-110 text-white text-xs font-black shadow-md shadow-blue-500/20 transition cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Sign In / Register</span>
          </button>
        )}
      </header>

      {/* Main Center Content */}
      <main className="relative z-10 max-w-6xl w-full mx-auto my-auto py-6 sm:py-10 space-y-8">
        <div className="text-center space-y-3 max-w-2xl mx-auto">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-blue-100 text-blue-700 text-xs font-black uppercase tracking-wider shadow-sm">
            <Sparkles className="w-3.5 h-3.5 text-blue-500" />
            <span>Unified Coaching Ecosystem</span>
          </div>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black text-[var(--navy)] tracking-tight leading-tight">
            Choose your portal to get started
          </h2>
          <p className="text-sm sm:text-base text-[var(--muted)] font-medium leading-relaxed">
            Sign in once to access matchday operations, squad communications, and tactical drill design.
          </p>
        </div>

        {/* 3 App Selection Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 lg:gap-6 pt-2">

          {/* Card 1: Game Management */}
          <div
            onClick={() => onSelectApp('app')}
            className="group relative bg-white border border-[var(--line)] hover:border-blue-300 rounded-3xl p-6 flex flex-col justify-between shadow-[var(--shadow)] hover:shadow-lg hover:shadow-blue-500/10 transition-all duration-300 cursor-pointer text-left transform hover:-translate-y-1"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-500 to-indigo-500 flex items-center justify-center text-white shadow-md shadow-blue-500/25 group-hover:scale-105 transition-transform">
                  <Trophy className="w-6 h-6" />
                </div>
                <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-100">
                  Match Day
                </span>
              </div>

              <div>
                <h3 className="text-xl font-black text-[var(--navy)] group-hover:text-blue-600 transition-colors">
                  Game Management
                </h3>
                <p className="text-xs text-[var(--muted)] mt-2 font-medium leading-relaxed">
                  Magnetic whiteboard lineups, live rotation timers, scoring, junior rules, and player growth tracking.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-1.5 pt-1">
                {[
                  { icon: Clock, label: 'Lineups & Rotations' },
                  { icon: Activity, label: 'Player Development' },
                  { icon: ShieldCheck, label: 'Scoring & Game History' },
                ].map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2 bg-slate-50 border border-slate-100 px-2.5 py-1.5 rounded-xl text-slate-600 text-xs font-semibold">
                    <item.icon className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-5 mt-5 border-t border-slate-100 flex items-center justify-between">
              <span className="text-xs font-black text-blue-600 group-hover:text-blue-700 flex items-center gap-1.5 transition-colors">
                Launch Game Day
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </span>
              <button
                type="button"
                className="px-3.5 py-1.5 bg-blue-600 group-hover:bg-blue-500 text-white rounded-xl text-xs font-black shadow-md shadow-blue-500/20 transition-colors cursor-pointer"
              >
                Open
              </button>
            </div>
          </div>

          {/* Card 2: Training Planner */}
          <div
            onClick={() => onSelectApp('training')}
            className="group relative bg-white border border-[var(--line)] hover:border-indigo-300 rounded-3xl p-6 flex flex-col justify-between shadow-[var(--shadow)] hover:shadow-lg hover:shadow-indigo-500/10 transition-all duration-300 cursor-pointer text-left transform hover:-translate-y-1 ring-2 ring-indigo-100"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-indigo-500 to-violet-500 flex items-center justify-center text-white shadow-md shadow-indigo-500/25 group-hover:scale-105 transition-transform">
                  <BookOpen className="w-6 h-6" />
                </div>
                <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-indigo-500" />
                  Tactical Studio
                </span>
              </div>

              <div>
                <h3 className="text-xl font-black text-[var(--navy)] group-hover:text-indigo-600 transition-colors">
                  Training Planner
                </h3>
                <p className="text-xs text-[var(--muted)] mt-2 font-medium leading-relaxed">
                  Tactical drill studio, animated diagrams, session plan builder, and live practice timers.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-1.5 pt-1">
                {[
                  { icon: Compass, label: 'Tactical Drill Studio' },
                  { icon: BookOpen, label: 'Drill Library & Creator' },
                  { icon: Clock, label: 'Session Builder & Timer' },
                ].map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2 bg-slate-50 border border-slate-100 px-2.5 py-1.5 rounded-xl text-slate-600 text-xs font-semibold">
                    <item.icon className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-5 mt-5 border-t border-slate-100 flex items-center justify-between">
              <span className="text-xs font-black text-indigo-600 group-hover:text-indigo-700 flex items-center gap-1.5 transition-colors">
                Launch Planner
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </span>
              <button
                type="button"
                className="px-3.5 py-1.5 bg-indigo-600 group-hover:bg-indigo-500 text-white rounded-xl text-xs font-black shadow-md shadow-indigo-500/20 transition-colors cursor-pointer"
              >
                Open
              </button>
            </div>
          </div>

          {/* Card 3: Team Portal */}
          <div
            onClick={() => onSelectApp('portal')}
            className="group relative bg-white border border-[var(--line)] hover:border-emerald-300 rounded-3xl p-6 flex flex-col justify-between shadow-[var(--shadow)] hover:shadow-lg hover:shadow-emerald-500/10 transition-all duration-300 cursor-pointer text-left transform hover:-translate-y-1"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-500 flex items-center justify-center text-white shadow-md shadow-emerald-500/25 group-hover:scale-105 transition-transform">
                  <CalendarDays className="w-6 h-6" />
                </div>
                <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-100">
                  Players & Squad
                </span>
              </div>

              <div>
                <h3 className="text-xl font-black text-[var(--navy)] group-hover:text-emerald-600 transition-colors">
                  Team Portal
                </h3>
                <p className="text-xs text-[var(--muted)] mt-2 font-medium leading-relaxed">
                  Squad hub for players and parents — schedules, RSVPs, tasks, and real-time chat channels.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-1.5 pt-1">
                {[
                  { icon: Users, label: 'Message Board & Chat' },
                  { icon: CalendarDays, label: 'Training & Match Calendar' },
                  { icon: UserCheck, label: 'RSVP & Call-Outs' },
                ].map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2 bg-slate-50 border border-slate-100 px-2.5 py-1.5 rounded-xl text-slate-600 text-xs font-semibold">
                    <item.icon className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-5 mt-5 border-t border-slate-100 flex items-center justify-between">
              <span className="text-xs font-black text-emerald-600 group-hover:text-emerald-700 flex items-center gap-1.5 transition-colors">
                Launch Team Portal
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </span>
              <button
                type="button"
                className="px-3.5 py-1.5 bg-emerald-600 group-hover:bg-emerald-500 text-white rounded-xl text-xs font-black shadow-md shadow-emerald-500/20 transition-colors cursor-pointer"
              >
                Open
              </button>
            </div>
          </div>

        </div>
      </main>

      <footer className="relative z-10 max-w-6xl w-full mx-auto text-center py-4 border-t border-[var(--line)] text-[11px] text-[var(--muted)] font-semibold">
        InterchangeIQ &bull; Australian Rules Football Coaching, Matchday Management & Training Design
      </footer>
    </div>
  );
}
