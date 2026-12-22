import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Drill, TrainingState, ApiKeySettings, TeamProfile, UserProfile, FieldViewMode, DiagramSpec
} from './types';
import {
  DEFAULT_DRILLS, APP_VERSION, DEMO_TEAM_ID
} from './constants';
import { auth, db, ensureFirebaseAuthSession } from './lib/firebase';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { doc, getDoc, collection, onSnapshot, setDoc } from 'firebase/firestore';

import TrainingScreen from './components/TrainingScreen';
import LoginScreen from './components/LoginScreen';
import ConfirmModal from './components/ConfirmModal';

import {
  Trophy, CalendarDays, LayoutGrid, Sparkles, BookOpen, Clock, Users,
  Play, Pause, RotateCcw, Volume2, VolumeX, Printer, Download, Share2,
  Plus, Check, ChevronRight, LogOut, Lock, ShieldCheck, Dumbbell, Compass,
  Layers, ArrowLeft, Target, Award, ListFilter, HelpCircle, FileText, CheckCircle2
} from 'lucide-react';

interface TrainingPlannerAppProps {
  onSwitchApp?: (app: 'chooser' | 'app' | 'portal' | 'training') => void;
}

// Helper functions to serialize/deserialize Drill steps for Firestore
const sanitizeDrillList = (drillsList: any[]) => {
  return (drillsList || []).map((drill: any) => ({
    id: drill.id || '',
    title: drill.title || '',
    cat: drill.cat || 'General',
    mins: Number(drill.mins) || 10,
    players: drill.players || 'Custom',
    overview: drill.overview || '',
    coachingNote: drill.coachingNote || '',
    drillType: drill.drillType || 'standard',
    focusPoints: Array.isArray(drill.focusPoints) ? drill.focusPoints : [],
    equipment: Array.isArray(drill.equipment) ? drill.equipment : [],
    diagram: drill.diagram || null,
    steps: (drill.steps || []).map((step: any) => {
      if (Array.isArray(step)) {
        return {
          title: step[0] || '',
          content: step[1] || ''
        };
      } else if (step && typeof step === 'object') {
        return {
          title: step.title || '',
          content: step.content || ''
        };
      }
      return { title: '', content: '' };
    })
  }));
};

const parseDrillList = (drillsList: any[]) => {
  return (drillsList || []).map((d: any) => ({
    id: d.id,
    title: d.title || '',
    cat: d.cat || 'General',
    mins: Number(d.mins) || 10,
    players: d.players || 'Custom',
    overview: d.overview || '',
    coachingNote: d.coachingNote || undefined,
    drillType: d.drillType || undefined,
    focusPoints: Array.isArray(d.focusPoints) ? d.focusPoints : undefined,
    equipment: Array.isArray(d.equipment) ? d.equipment : undefined,
    diagram: d.diagram || undefined,
    steps: Array.isArray(d.steps)
      ? d.steps.map((step: any) => {
          if (Array.isArray(step)) {
            return [step[0] || '', step[1] || ''] as [string, string];
          } else if (step && typeof step === 'object') {
            return [step.title || '', step.content || ''] as [string, string];
          }
          return ['', ''] as [string, string];
        })
      : [['Step', '']]
  }));
};

export default function TrainingPlannerApp({ onSwitchApp }: TrainingPlannerAppProps) {
  // Authentication State
  const [currentUser, setCurrentUser] = useState<User | null>(() => auth.currentUser);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return localStorage.getItem('iiq_authenticated') === 'true';
  });
  const [userName, setUserName] = useState<string>(() => {
    return localStorage.getItem('iiq_username') || 'Coach';
  });
  const [userEmail, setUserEmail] = useState<string>(() => {
    return localStorage.getItem('iiq_user_email') || '';
  });
  const [userRole, setUserRole] = useState<string>('Coach');
  const [showLoginModal, setShowLoginModal] = useState<boolean>(false);

  // Teams & Squads State
  const [teams, setTeams] = useState<TeamProfile[]>([]);
  const [activeTeamId, setActiveTeamId] = useState<string>(() => {
    return localStorage.getItem('iiq_active_team_id') || DEMO_TEAM_ID;
  });

  // API Key Settings for AI Drill Generation
  const [apiKeys, setApiKeys] = useState<ApiKeySettings>(() => {
    try {
      const saved = localStorage.getItem('iiq_api_keys');
      if (saved) return JSON.parse(saved);
    } catch (_e) {}
    return {
      anthropicApiKey: '',
      geminiApiKey: '',
      openrouterApiKey: '',
      claudeEnabled: true,
      geminiEnabled: true,
      openrouterEnabled: true
    };
  });

  // Drills & Training State
  const [drills, setDrills] = useState<Drill[]>(() => {
    try {
      const saved = localStorage.getItem('iiq_drills');
      const parsed = saved ? JSON.parse(saved) : null;
      if (Array.isArray(parsed) && parsed.length > 0) return parseDrillList(parsed);
    } catch (e) {
      console.warn("Failed to parse drills from storage:", e);
    }
    return DEFAULT_DRILLS;
  });

  const [trainingState, setTrainingState] = useState<TrainingState>(() => {
    try {
      const saved = localStorage.getItem('iiq_training_state');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (e) {
      console.warn("Failed to parse training state:", e);
    }
    return {
      view: 'viewer', // Open Tactical Drill Studio by default
      filter: 'All',
      activeId: DEFAULT_DRILLS[0]?.id || 'd1',
      step: 0,
      motionPaused: false,
      plans: [
        {
          id: 'tp_standard_60',
          name: '60-Min Game Readiness & Clearance Session',
          drills: ['d1', 'd3', 'd4', 'd2']
        },
        {
          id: 'tp_warmup_30',
          name: '30-Min Dynamic Skills & Corridor Warmup',
          drills: ['d1', 'd2']
        }
      ],
      activePlanId: 'tp_standard_60'
    };
  });

  // Quick Practice Timer modal state
  const [showPracticeClock, setShowPracticeClock] = useState<boolean>(false);
  const [practiceSecondsLeft, setPracticeSecondsLeft] = useState<number>(600);
  const [practiceTimerRunning, setPracticeTimerRunning] = useState<boolean>(false);
  const [soundMuted, setSoundMuted] = useState<boolean>(false);

  // Active Team Memo
  const activeTeamProfile = useMemo(() => {
    return teams.find(t => t.id === activeTeamId) || teams[0] || null;
  }, [teams, activeTeamId]);

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      if (user) {
        setIsAuthenticated(true);
        localStorage.setItem('iiq_authenticated', 'true');
        if (user.email) {
          setUserEmail(user.email);
          localStorage.setItem('iiq_user_email', user.email);
        }
        if (user.displayName) {
          setUserName(user.displayName);
          localStorage.setItem('iiq_username', user.displayName);
        }
      }
    });
    return () => unsubscribe();
  }, []);

  // Subscribe to Teams
  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, 'teams'),
      (snapshot) => {
        const list = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as TeamProfile));
        if (list.length > 0) {
          setTeams(list);
          if (!activeTeamId || !list.some(t => t.id === activeTeamId)) {
            setActiveTeamId(list[0].id);
          }
        }
      },
      (err) => {
        console.warn('Teams listener fallback:', err);
        try {
          const saved = localStorage.getItem('iiq_teams');
          if (saved) {
            const parsed = JSON.parse(saved);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setTeams(parsed);
              if (!activeTeamId) setActiveTeamId(parsed[0].id);
            }
          }
        } catch {}
      }
    );
    return () => unsubscribe();
  }, []);

  // Save Drills handler with cloud & local sync
  const handleUpdateDrills = (updatedDrills: Drill[]) => {
    setDrills(updatedDrills);
    const sanitized = sanitizeDrillList(updatedDrills);
    try {
      localStorage.setItem('iiq_drills', JSON.stringify(sanitized));
    } catch (_e) {}

    // Save to Firestore team drills or global drills
    if (activeTeamId) {
      try {
        setDoc(doc(db, 'teams', activeTeamId), { drills: sanitized }, { merge: true }).catch((err) => {
          console.warn('Could not sync drills to Firestore team:', err);
        });
      } catch {}
    }
  };

  // Save Training State handler
  const handleUpdateTrainingState = (newState: TrainingState) => {
    setTrainingState(newState);
    try {
      localStorage.setItem('iiq_training_state', JSON.stringify(newState));
    } catch (_e) {}
  };

  // Switch Active Team
  const handleSelectTeam = (id: string) => {
    setActiveTeamId(id);
    localStorage.setItem('iiq_active_team_id', id);
  };

  // Practice Timer Tick
  useEffect(() => {
    let interval: any = null;
    if (practiceTimerRunning && practiceSecondsLeft > 0) {
      interval = setInterval(() => {
        setPracticeSecondsLeft(prev => {
          if (prev <= 1) {
            setPracticeTimerRunning(false);
            playBuzzerSound();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [practiceTimerRunning, practiceSecondsLeft]);

  const playBuzzerSound = () => {
    if (soundMuted) return;
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(220, ctx.currentTime + 0.6);
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.6);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.6);
    } catch (_e) {}
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch {}
    localStorage.removeItem('iiq_authenticated');
    setIsAuthenticated(false);
    setCurrentUser(null);
  };

  const activeDrill = drills.find(d => d.id === trainingState.activeId) || drills[0];

  const handlePrintSession = () => {
    window.print();
  };

  if (showLoginModal) {
    return (
      <LoginScreen
        defaultUserName={userName}
        onBackToChooser={() => setShowLoginModal(false)}
        onLoginSuccess={(name, email) => {
          setUserName(name);
          setUserEmail(email);
          localStorage.setItem('iiq_username', name);
          if (email) localStorage.setItem('iiq_user_email', email);
          localStorage.setItem('iiq_authenticated', 'true');
          setIsAuthenticated(true);
          setShowLoginModal(false);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)] flex flex-col selection:bg-indigo-100 selection:text-indigo-900">
      {/* Top Header */}
      <header className="bg-white/95 backdrop-blur-md border-b border-[var(--line)] sticky top-0 z-40 px-3 sm:px-6 py-2.5 shadow-sm">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          
          {/* Logo & Portal Identity */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-600 flex items-center justify-center text-white shadow-md shrink-0 border border-indigo-400/30">
              <BookOpen className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs sm:text-sm font-black text-[var(--navy)] tracking-tight flex items-center gap-1.5">
                  Training Planner
                  <span className="text-[10px] font-black uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-100 px-2 py-0.2 rounded-md">
                    Portal
                  </span>
                </span>
                <span className="text-[10px] text-[var(--muted)] font-bold hidden md:inline">
                  {APP_VERSION}
                </span>
              </div>
              <p className="text-[11px] text-[var(--muted)] font-medium truncate hidden sm:block">
                Tactical Drill Studio & Practice Session Designer
              </p>
            </div>
          </div>

          {/* Center Tabs: Studio / Library / Session Plans / Strength */}
          <div className="hidden lg:flex flex-wrap items-center bg-slate-50 border border-[var(--line)] p-1 rounded-2xl">
            <button
              onClick={() => handleUpdateTrainingState({ ...trainingState, view: 'viewer' })}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-black transition cursor-pointer whitespace-nowrap shrink-0 ${
                trainingState.view === 'viewer'
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Tactical Studio</span>
            </button>

            <button
              onClick={() => handleUpdateTrainingState({ ...trainingState, view: 'library' })}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-black transition cursor-pointer whitespace-nowrap shrink-0 ${
                trainingState.view === 'library'
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Drill Library ({drills.length})</span>
            </button>

            <button
              onClick={() => handleUpdateTrainingState({ ...trainingState, view: 'plans' })}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-black transition cursor-pointer whitespace-nowrap shrink-0 ${
                trainingState.view === 'plans'
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Session Plans</span>
            </button>

            <button
              onClick={() => handleUpdateTrainingState({ ...trainingState, view: 'strength' })}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer whitespace-nowrap shrink-0 ${
                trainingState.view === 'strength'
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Dumbbell className="w-3.5 h-3.5" />
              <span>Strength</span>
            </button>

            <button
              onClick={() => handleUpdateTrainingState({ ...trainingState, view: 'timeline' })}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer whitespace-nowrap shrink-0 ${
                trainingState.view === 'timeline'
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Timeline</span>
            </button>
          </div>

          {/* Right Action Bar & Workspace Switchers */}
          <div className="flex items-center gap-2">
            {/* Squad Switcher */}
            {teams.length > 1 && (
              <select
                value={activeTeamId}
                onChange={(e) => handleSelectTeam(e.target.value)}
                className="bg-white border border-[var(--line)] rounded-xl px-2.5 py-1.5 text-xs font-black text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer max-w-[120px] sm:max-w-[160px]"
                title="Select Target Squad"
              >
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            )}

            {/* Practice Stopwatch Launcher */}
            <button
              onClick={() => {
                if (activeDrill) {
                  setPracticeSecondsLeft((activeDrill.mins || 10) * 60);
                }
                setShowPracticeClock(true);
              }}
              title="Launch Practice Timer"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 text-xs font-black transition cursor-pointer shadow-xs"
            >
              <Clock className="w-3.5 h-3.5 text-amber-600" />
              <span className="hidden sm:inline">Practice Timer</span>
            </button>

            {/* Print / Export */}
            <button
              onClick={handlePrintSession}
              title="Print Session Cards for Clipboard"
              className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer hidden md:flex items-center"
            >
              <Printer className="w-4 h-4" />
            </button>

            {/* Quick Switch to Game Management */}
            <button
              onClick={() => onSwitchApp ? onSwitchApp('app') : window.location.href = '/app'}
              className="hidden xl:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-xs font-black transition cursor-pointer"
              title="Open Match Day Game Management"
            >
              <Trophy className="w-3.5 h-3.5 text-blue-600" />
              <span>Game Day</span>
            </button>

            {/* Quick Switch to Team Portal */}
            <button
              onClick={() => onSwitchApp ? onSwitchApp('portal') : window.location.href = '/portal'}
              className="hidden xl:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 text-xs font-black transition cursor-pointer"
              title="Open Team Portal"
            >
              <CalendarDays className="w-3.5 h-3.5 text-emerald-600" />
              <span>Team Portal</span>
            </button>

            {/* Back to All Apps */}
            <button
              onClick={() => onSwitchApp ? onSwitchApp('chooser') : window.location.href = '/'}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              title="Workspace Chooser"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>

            {/* User Profile / Auth */}
            {isAuthenticated ? (
              <div className="flex items-center gap-1.5 pl-1">
                <div
                  className="w-7 h-7 rounded-lg bg-indigo-600/30 border border-indigo-400/30 text-indigo-300 flex items-center justify-center text-xs font-black"
                  title={userName}
                >
                  {userName.slice(0, 2).toUpperCase()}
                </div>
                <button
                  onClick={handleLogout}
                  title="Sign Out"
                  className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => setShowLoginModal(true)}
                className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer shadow-md"
              >
                Sign In
              </button>
            )}
          </div>
        </div>

        {/* Mobile Sub-Navigation Bar */}
        <div className="flex lg:hidden items-center justify-between gap-1 pt-2.5 mt-2 border-t border-slate-800/80 overflow-x-auto scrollbar-none">
          <button
            onClick={() => handleUpdateTrainingState({ ...trainingState, view: 'viewer' })}
            className={`flex-1 py-1.5 px-2 rounded-xl text-xs font-black text-center transition whitespace-nowrap ${
              trainingState.view === 'viewer'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:bg-slate-800'
            }`}
          >
            Studio
          </button>
          <button
            onClick={() => handleUpdateTrainingState({ ...trainingState, view: 'library' })}
            className={`flex-1 py-1.5 px-2 rounded-xl text-xs font-black text-center transition whitespace-nowrap ${
              trainingState.view === 'library'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:bg-slate-800'
            }`}
          >
            Drills ({drills.length})
          </button>
          <button
            onClick={() => handleUpdateTrainingState({ ...trainingState, view: 'plans' })}
            className={`flex-1 py-1.5 px-2 rounded-xl text-xs font-black text-center transition whitespace-nowrap ${
              trainingState.view === 'plans'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:bg-slate-800'
            }`}
          >
            Plans
          </button>
          <button
            onClick={() => handleUpdateTrainingState({ ...trainingState, view: 'strength' })}
            className={`flex-1 py-1.5 px-2 rounded-xl text-xs font-black text-center transition whitespace-nowrap ${
              trainingState.view === 'strength'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:bg-slate-800'
            }`}
          >
            Strength
          </button>
          <button
            onClick={() => handleUpdateTrainingState({ ...trainingState, view: 'timeline' })}
            className={`flex-1 py-1.5 px-2 rounded-xl text-xs font-black text-center transition whitespace-nowrap ${
              trainingState.view === 'timeline'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:bg-slate-800'
            }`}
          >
            Timeline
          </button>
        </div>
      </header>

      {/* Main Content Area: Core Tactical Drill Studio Engine */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-3 sm:p-5 lg:p-6">
        <TrainingScreen
          drills={drills}
          onUpdateDrills={handleUpdateDrills}
          trainingState={trainingState}
          onUpdateTrainingState={handleUpdateTrainingState}
          onNavigateToJarvis={() => {
            if (onSwitchApp) onSwitchApp('app');
          }}
          apiKeys={apiKeys}
        />
      </main>

      {/* Practice Timer On-Screen Modal / HUD */}
      {showPracticeClock && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl space-y-6 text-center">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-indigo-400 font-black text-xs uppercase tracking-wider">
                <Clock className="w-4 h-4" />
                <span>Live Practice Clock</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setSoundMuted(!soundMuted)}
                  title={soundMuted ? 'Unmute Whistle' : 'Mute Whistle'}
                  className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white"
                >
                  {soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <button
                  onClick={() => {
                    setShowPracticeClock(false);
                    setPracticeTimerRunning(false);
                  }}
                  className="p-2 rounded-xl bg-slate-800 text-slate-400 hover:text-white"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Drill Info */}
            <div className="space-y-1">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Current Drill</span>
              <h3 className="text-2xl font-black text-white">{activeDrill?.title || 'Tactical Drill'}</h3>
              <p className="text-xs text-indigo-300 font-semibold">{activeDrill?.cat} &bull; {activeDrill?.players} players</p>
            </div>

            {/* Digital Timer Display */}
            <div className="py-6 bg-slate-950 rounded-2xl border border-slate-800 shadow-inner">
              <div className="text-6xl sm:text-7xl font-mono font-black text-amber-600 tracking-wider">
                {Math.floor(practiceSecondsLeft / 60).toString().padStart(2, '0')}:
                {(practiceSecondsLeft % 60).toString().padStart(2, '0')}
              </div>
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-widest block mt-2">
                {practiceTimerRunning ? 'Drill in progress' : 'Timer paused'}
              </span>
            </div>

            {/* Controls */}
            <div className="flex items-center justify-center gap-3">
              <button
                onClick={() => setPracticeTimerRunning(!practiceTimerRunning)}
                className={`px-6 py-3 rounded-2xl font-black text-sm flex items-center gap-2 shadow-lg transition cursor-pointer ${
                  practiceTimerRunning
                    ? 'bg-amber-600 hover:bg-amber-500 text-white'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                }`}
              >
                {practiceTimerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{practiceTimerRunning ? 'Pause Drill' : 'Start Drill'}</span>
              </button>

              <button
                onClick={() => {
                  setPracticeTimerRunning(false);
                  setPracticeSecondsLeft((activeDrill?.mins || 10) * 60);
                }}
                className="px-4 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-black text-sm flex items-center gap-2 transition cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reset</span>
              </button>
            </div>

            {/* Coaching Quick Notes */}
            {activeDrill?.coachingNote && (
              <div className="bg-slate-800/60 border border-slate-700/60 p-3.5 rounded-2xl text-left">
                <span className="text-[10px] font-black uppercase tracking-wider text-indigo-400 block mb-1">
                  Key Coaching Cue
                </span>
                <p className="text-xs text-slate-300 font-medium leading-relaxed">
                  {activeDrill.coachingNote}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="bg-slate-950 border-t border-slate-800/80 py-3 text-center text-xs text-slate-500 font-medium">
        InterchangeIQ Training Planner &bull; Tactical Drill Studio & Practice Session Hub &bull; {APP_VERSION}
      </footer>
    </div>
  );
}
