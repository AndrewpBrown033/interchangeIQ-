import React, { useEffect, useState } from 'react';
import { CalendarDays, ChevronRight, ShieldCheck, Trophy, Users, LogOut, ArrowRight, UserCheck, Sparkles, BookOpen, Clock, Activity, LogIn, Lock } from 'lucide-react';
import { auth, ensureFirebaseAuthSession } from './lib/firebase';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import LoginScreen from './components/LoginScreen';

interface AppChooserProps {
  onSelectApp: (app: 'app' | 'portal') => void;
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
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between gap-4 py-2">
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
              AFL Coaching & Team Operations Platform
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
      <main className="max-w-5xl w-full mx-auto my-auto py-8 sm:py-12 space-y-8">
        <div className="text-center space-y-3 max-w-2xl mx-auto">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-400/20 text-blue-300 text-xs font-black uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5 text-blue-400" />
            <span>Select Workspace Application</span>
          </div>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black text-white tracking-tight leading-tight">
            Choose where you want to start
          </h2>
          <p className="text-sm sm:text-base text-slate-400 font-medium leading-relaxed">
            InterchangeIQ uses unified authentication. Sign in once to seamlessly access both coaching game management and team communication portals.
          </p>
        </div>

        {/* 2 App Selection Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 lg:gap-6 pt-2">
          {/* Card 1: Game Management */}
          <div
            onClick={() => onSelectApp('app')}
            className="group relative bg-gradient-to-b from-slate-800/90 to-slate-900/95 border border-slate-700/80 hover:border-blue-500 rounded-3xl p-6 sm:p-8 flex flex-col justify-between shadow-xl hover:shadow-2xl hover:shadow-blue-950/40 transition-all duration-300 cursor-pointer text-left transform hover:-translate-y-1"
          >
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-lg group-hover:scale-105 transition-transform">
                  <Trophy className="w-7 h-7" />
                </div>
                <span className="text-[11px] font-black uppercase tracking-wider px-3 py-1 rounded-full bg-blue-500/15 text-blue-300 border border-blue-400/30">
                  Coaches & Admins
                </span>
              </div>

              <div>
                <h3 className="text-2xl font-black text-white group-hover:text-blue-400 transition-colors flex items-center gap-2">
                  <span>Game Management</span>
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 mt-2 font-medium leading-relaxed">
                  Full matchday suite with magnetic board lineups, live player rotation timers, scoring, AFL Junior rules, tactical drills, and player growth tracking.
                </p>
              </div>

              {/* Feature Pills */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                {[
                  { icon: Clock, label: 'Lineups & Rotations' },
                  { icon: Activity, label: 'Player Development' },
                  { icon: BookOpen, label: 'Tactical Drill Studio' },
                  { icon: ShieldCheck, label: 'Match Day & History' },
                ].map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2 bg-slate-800/60 border border-slate-700/60 px-2.5 py-1.5 rounded-xl text-slate-300 text-xs font-semibold">
                    <item.icon className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-6 mt-6 border-t border-slate-700/60 flex items-center justify-between">
              <span className="text-xs font-black text-blue-400 group-hover:text-blue-300 flex items-center gap-1.5 transition-colors">
                Launch Game Management
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </span>
              <button
                type="button"
                className="px-4 py-2 bg-blue-600 group-hover:bg-blue-500 text-white rounded-xl text-xs font-black shadow-md transition-colors cursor-pointer"
              >
                Open App
              </button>
            </div>
          </div>

          {/* Card 2: Team Portal */}
          <div
            onClick={() => onSelectApp('portal')}
            className="group relative bg-gradient-to-b from-slate-800/90 to-slate-900/95 border border-slate-700/80 hover:border-emerald-500 rounded-3xl p-6 sm:p-8 flex flex-col justify-between shadow-xl hover:shadow-2xl hover:shadow-emerald-950/40 transition-all duration-300 cursor-pointer text-left transform hover:-translate-y-1"
          >
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-600 flex items-center justify-center text-white shadow-lg group-hover:scale-105 transition-transform">
                  <CalendarDays className="w-7 h-7" />
                </div>
                <span className="text-[11px] font-black uppercase tracking-wider px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                  Players & Squad
                </span>
              </div>

              <div>
                <h3 className="text-2xl font-black text-white group-hover:text-emerald-400 transition-colors flex items-center gap-2">
                  <span>Team Portal</span>
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 mt-2 font-medium leading-relaxed">
                  Community and squad communications hub for players and parents. Stay up to date with match and training schedules, attendance RSVPs, and announcements.
                </p>
              </div>

              {/* Feature Pills */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                {[
                  { icon: Users, label: 'Message Board' },
                  { icon: CalendarDays, label: 'Training & Games' },
                  { icon: UserCheck, label: 'RSVP & Attendance' },
                  { icon: ShieldCheck, label: 'Squad Directory' },
                ].map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2 bg-slate-800/60 border border-slate-700/60 px-2.5 py-1.5 rounded-xl text-slate-300 text-xs font-semibold">
                    <item.icon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-6 mt-6 border-t border-slate-700/60 flex items-center justify-between">
              <span className="text-xs font-black text-emerald-400 group-hover:text-emerald-300 flex items-center gap-1.5 transition-colors">
                Launch Team Portal
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </span>
              <button
                type="button"
                className="px-4 py-2 bg-emerald-600 group-hover:bg-emerald-500 text-white rounded-xl text-xs font-black shadow-md transition-colors cursor-pointer"
              >
                Open Portal
              </button>
            </div>
          </div>
        </div>
      </main>

      {/* Footer info */}
      <footer className="max-w-5xl w-full mx-auto text-center py-4 border-t border-slate-800/80 text-[11px] text-slate-500 font-semibold">
        InterchangeIQ &bull; Australian Rules Football Coaching & Matchday Management Platform
      </footer>
    </div>
  );
}
