import React, { useEffect, useState } from 'react';
import { CalendarDays, ChevronRight, ShieldCheck, Trophy, Users, LogOut, ArrowRight, UserCheck, Sparkles, BookOpen, Clock, Activity, LogIn, Lock, Compass, Dumbbell, Target } from 'lucide-react';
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
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-[#0B1528] to-slate-950 text-white flex flex-col justify-between p-4 sm:p-6 lg:p-10 selection:bg-blue-600 selection:text-white">
      {/* Top Bar Header */}
      <header className="max-w-6xl w-full mx-auto flex items-center justify-between gap-4 py-2">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-blue-600/20 border border-blue-400/30 flex items-center justify-center text-blue-400 shadow-md">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-black tracking-tight text-white flex items-center gap-2">
              InterchangeIQ
              <span className="text-[10px] font-black uppercase tracking-wider bg-blue-500/20 text-blue-300 border border-blue-400/30 px-2 py-0.5 rounded-md">
                Suite
              </span>
            </h1>
            <p className="text-xs text-slate-400 font-semibold hidden sm:block">
              AFL Coaching, Match Operations & Training Design Platform
            </p>
          </div>
        </div>

        {isAuth ? (
          <div className="flex items-center gap-2 bg-slate-800/80 border border-slate-700/80 px-3 py-1.5 rounded-xl shadow-xs">
            <div className="w-7 h-7 rounded-lg bg-blue-600/30 text-blue-300 flex items-center justify-center text-xs font-black">
              {displayName.slice(0, 2).toUpperCase()}
            </div>
            <div className="hidden sm:block text-left text-xs leading-tight pr-1">
              <span className="font-bold text-slate-200 block truncate max-w-[140px]">{displayName}</span>
              {displayEmail && <span className="text-[10px] text-slate-400 block truncate max-w-[140px]">{displayEmail}</span>}
            </div>
            <button
              onClick={handleLogout}
              title="Sign Out"
              className="p-1.5 hover:bg-red-500/20 hover:text-red-400 text-slate-400 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button
            onClick={() => setShowLoginModal(true)}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black shadow-md transition-colors cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Sign In / Register</span>
          </button>
        )}
      </header>

      {/* Main Center Content */}
      <main className="max-w-6xl w-full mx-auto my-auto py-6 sm:py-10 space-y-8">
        <div className="text-center space-y-3 max-w-2xl mx-auto">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-400/20 text-blue-300 text-xs font-black uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5 text-blue-400" />
            <span>Unified Coaching Ecosystem</span>
          </div>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black text-white tracking-tight leading-tight">
            Choose your portal to get started
          </h2>
          <p className="text-sm sm:text-base text-slate-400 font-medium leading-relaxed">
            InterchangeIQ uses unified authentication. Sign in once to seamlessly access matchday operations, squad communications, and tactical drill design.
          </p>
        </div>

        {/* 3 App Selection Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 lg:gap-6 pt-2">
          
          {/* Card 1: Game Management */}
          <div
            onClick={() => onSelectApp('app')}
            className="group relative bg-gradient-to-b from-slate-800/90 to-slate-900/95 border border-slate-700/80 hover:border-blue-500 rounded-3xl p-6 flex flex-col justify-between shadow-xl hover:shadow-2xl hover:shadow-blue-950/40 transition-all duration-300 cursor-pointer text-left transform hover:-translate-y-1"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-lg group-hover:scale-105 transition-transform">
                  <Trophy className="w-6 h-6" />
                </div>
                <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-blue-500/15 text-blue-300 border border-blue-400/30">
                  Match Day
                </span>
              </div>

              <div>
                <h3 className="text-xl font-black text-white group-hover:text-blue-400 transition-colors flex items-center gap-2">
                  <span>Game Management</span>
                </h3>
                <p className="text-xs text-slate-300 mt-2 font-medium leading-relaxed">
                  Magnetic whiteboard lineups, live player rotation timers, live scoring, AFL Junior rules, and player growth tracking.
                </p>
              </div>

              {/* Feature Pills */}
              <div className="grid grid-cols-1 gap-1.5 pt-1">
                {[
                  { icon: Clock, label: 'Lineups & Rotations' },
                  { icon: Activity, label: 'Player Development' },
                  { icon: ShieldCheck, label: 'Scoring & Game History' },
                ].map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2 bg-slate-800/60 border border-slate-700/60 px-2.5 py-1.5 rounded-xl text-slate-300 text-xs font-semibold">
                    <item.icon className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-5 mt-5 border-t border-slate-700/60 flex items-center justify-between">
              <span className="text-xs font-black text-blue-400 group-hover:text-blue-300 flex items-center gap-1.5 transition-colors">
                Launch Game Day
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </span>
              <button
                type="button"
                className="px-3.5 py-1.5 bg-blue-600 group-hover:bg-blue-500 text-white rounded-xl text-xs font-black shadow-md transition-colors cursor-pointer"
              >
                Open
              </button>
            </div>
          </div>

          {/* Card 2: Training Planner (New 3rd Portal) */}
          <div
            onClick={() => onSelectApp('training')}
            className="group relative bg-gradient-to-b from-slate-800/90 to-slate-900/95 border border-slate-700/80 hover:border-indigo-500 rounded-3xl p-6 flex flex-col justify-between shadow-xl hover:shadow-2xl hover:shadow-indigo-950/40 transition-all duration-300 cursor-pointer text-left transform hover:-translate-y-1 ring-1 ring-indigo-500/30"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-600 flex items-center justify-center text-white shadow-lg group-hover:scale-105 transition-transform">
                  <BookOpen className="w-6 h-6" />
                </div>
                <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-400/30 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-indigo-400" />
                  Tactical Studio
                </span>
              </div>

              <div>
                <h3 className="text-xl font-black text-white group-hover:text-indigo-400 transition-colors flex items-center gap-2">
                  <span>Training Planner</span>
                </h3>
                <p className="text-xs text-slate-300 mt-2 font-medium leading-relaxed">
                  Dedicated Tactical Drill Studio, animated player/ball/cone diagrams, session plan builder, and live practice timers.
                </p>
              </div>

              {/* Feature Pills */}
              <div className="grid grid-cols-1 gap-1.5 pt-1">
                {[
                  { icon: Compass, label: 'Tactical Drill Studio' },
                  { icon: BookOpen, label: 'Drill Library & Creator' },
                  { icon: Clock, label: 'Session Builder & Timer' },
                ].map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2 bg-slate-800/60 border border-slate-700/60 px-2.5 py-1.5 rounded-xl text-slate-300 text-xs font-semibold">
                    <item.icon className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-5 mt-5 border-t border-slate-700/60 flex items-center justify-between">
              <span className="text-xs font-black text-indigo-400 group-hover:text-indigo-300 flex items-center gap-1.5 transition-colors">
                Launch Planner
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </span>
              <button
                type="button"
                className="px-3.5 py-1.5 bg-indigo-600 group-hover:bg-indigo-500 text-white rounded-xl text-xs font-black shadow-md transition-colors cursor-pointer"
              >
                Open
              </button>
            </div>
          </div>

          {/* Card 3: Team Portal */}
          <div
            onClick={() => onSelectApp('portal')}
            className="group relative bg-gradient-to-b from-slate-800/90 to-slate-900/95 border border-slate-700/80 hover:border-emerald-500 rounded-3xl p-6 flex flex-col justify-between shadow-xl hover:shadow-2xl hover:shadow-emerald-950/40 transition-all duration-300 cursor-pointer text-left transform hover:-translate-y-1"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-600 flex items-center justify-center text-white shadow-lg group-hover:scale-105 transition-transform">
                  <CalendarDays className="w-6 h-6" />
                </div>
                <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                  Players & Squad
                </span>
              </div>

              <div>
                <h3 className="text-xl font-black text-white group-hover:text-emerald-400 transition-colors flex items-center gap-2">
                  <span>Team Portal</span>
                </h3>
                <p className="text-xs text-slate-300 mt-2 font-medium leading-relaxed">
                  Community and squad hub for players and parents. Match schedules, attendance RSVPs, and real-time chat channels.
                </p>
              </div>

              {/* Feature Pills */}
              <div className="grid grid-cols-1 gap-1.5 pt-1">
                {[
                  { icon: Users, label: 'Message Board & Chat' },
                  { icon: CalendarDays, label: 'Training & Match Calendar' },
                  { icon: UserCheck, label: 'RSVP & Call-Outs' },
                ].map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2 bg-slate-800/60 border border-slate-700/60 px-2.5 py-1.5 rounded-xl text-slate-300 text-xs font-semibold">
                    <item.icon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-5 mt-5 border-t border-slate-700/60 flex items-center justify-between">
              <span className="text-xs font-black text-emerald-400 group-hover:text-emerald-300 flex items-center gap-1.5 transition-colors">
                Launch Team Portal
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </span>
              <button
                type="button"
                className="px-3.5 py-1.5 bg-emerald-600 group-hover:bg-emerald-500 text-white rounded-xl text-xs font-black shadow-md transition-colors cursor-pointer"
              >
                Open
              </button>
            </div>
          </div>

        </div>
      </main>

      {/* Footer info */}
      <footer className="max-w-6xl w-full mx-auto text-center py-4 border-t border-slate-800/80 text-[11px] text-slate-500 font-semibold">
        InterchangeIQ &bull; Australian Rules Football Coaching, Matchday Management & Training Design Platform
      </footer>
    </div>
  );
}
