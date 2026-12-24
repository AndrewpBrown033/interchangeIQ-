import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Drill,
  TrainingState,
  ApiKeySettings,
  TeamProfile,
  Player,
  SkillAssessment,
  TrainingSessionLog,
  UserProfile,
} from './types';
import {
  DEFAULT_DRILLS,
  APP_VERSION,
  DEMO_TEAM,
  DEMO_TEAM_ID,
  DEMO_TEAM_SAMPLE_PLAYERS,
  normalizePlayers,
} from './constants';
import { sanitizeDrillList } from './utils/drillSerialization';
import {
  DRILL_LIBRARY_VERSION,
  loadInitialTeamDrills,
  loadSyncedTrainingState,
  resolveSynchronizedDrills,
} from './utils/drillMigration';
import {
  LiveCombineSyncPayload,
  loadLocalTrainingLogs,
  saveLocalTrainingLogs,
  upsertLiveCombineAssessment,
} from './utils/trainingLogSync';
import { isIPhoneDevice } from './utils/deviceDetection';
import { getAppDisplayName, getAppFlavor, isStandaloneFlavor } from './utils/appFlavor';
import { db } from './lib/firebase';
import { doc, collection, onSnapshot, setDoc } from 'firebase/firestore';
import { useAuthSession } from './hooks/useAuthSession';
import { usePortalAccess } from './hooks/usePortalAccess';

import TrainingScreen from './components/TrainingScreen';
import LoginScreen from './components/LoginScreen';
import TimeoutScreen from './components/TimeoutScreen';
import ConfirmModal from './components/ConfirmModal';

import {
  Trophy, CalendarDays, LayoutGrid, Sparkles, BookOpen, Clock, Users,
  Play, Pause, RotateCcw, Volume2, VolumeX, Printer, Download, Share2,
  Plus, Check, ChevronRight, LogOut, Lock, ShieldCheck, Dumbbell, Compass,
  Layers, ArrowLeft, Target, Award, ListFilter, HelpCircle, FileText, CheckCircle2
} from 'lucide-react';

interface TrainingPlannerAppProps {
  onSwitchApp?: (app: 'chooser' | 'app' | 'training') => void;
}

export default function TrainingPlannerApp({ onSwitchApp }: TrainingPlannerAppProps) {
  const appFlavor = getAppFlavor();
  const appDisplayName = getAppDisplayName(appFlavor);
  const standalone = isStandaloneFlavor(appFlavor);
  const effectiveSwitchApp = standalone ? undefined : onSwitchApp;

  // Authentication State (verified Firebase Auth session only)
  const {
    currentUser,
    authReady,
    isAuthenticated,
    userName,
    completeLogin,
    logout,
  } = useAuthSession();
  const [isTimedOut, setIsTimedOut] = useState<boolean>(false);
  const [currentUserProfile, setCurrentUserProfile] = useState<UserProfile | null>(null);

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

  // Drills, Team Roster, Growth & Training State
  const [drills, setDrills] = useState<Drill[]>(() => loadInitialTeamDrills());
  const [teamPlayers, setTeamPlayers] = useState<Player[]>(() => {
    try {
      const cached = localStorage.getItem(`iiq_team_data_${activeTeamId}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed.players) && parsed.players.length > 0) {
          return normalizePlayers(parsed.players);
        }
      }
    } catch {}
    return normalizePlayers(DEMO_TEAM_SAMPLE_PLAYERS);
  });
  const [growthRecords, setGrowthRecords] = useState<SkillAssessment[]>([]);
  const [trainingLogs, setTrainingLogs] = useState<TrainingSessionLog[]>(() =>
    loadLocalTrainingLogs(activeTeamId)
  );
  const upgradedTeamsRef = useRef<Record<string, boolean>>({});

  const [trainingState, setTrainingState] = useState<TrainingState>(() =>
    loadSyncedTrainingState(drills)
  );

  // Quick Practice Timer modal state
  const [showPracticeClock, setShowPracticeClock] = useState<boolean>(false);
  const [practiceSecondsLeft, setPracticeSecondsLeft] = useState<number>(600);
  const [practiceTimerRunning, setPracticeTimerRunning] = useState<boolean>(false);
  const [soundMuted, setSoundMuted] = useState<boolean>(false);

  // iPhone-only Live Session default mode (explicitly excludes iPads and desktop)
  const isIPhone = useMemo(() => isIPhoneDevice(), []);
  const [iphoneMode, setIphoneMode] = useState<'live' | 'plan'>('live');

  // Active Team Memo
  const activeTeamProfile = useMemo(() => {
    return teams.find(t => t.id === activeTeamId) || teams[0] || null;
  }, [teams, activeTeamId]);

  // Portal Access Control
  const { canAccess } = usePortalAccess(currentUserProfile, activeTeamProfile);

  // 10-Minute Inactivity Auto-Lock
  useEffect(() => {
    if (!isAuthenticated || isTimedOut) return;
    const TIMEOUT_MS = 10 * 60 * 1000;
    let timer = window.setTimeout(() => {
      setIsTimedOut(true);
    }, TIMEOUT_MS);

    const resetTimer = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setIsTimedOut(true);
      }, TIMEOUT_MS);
    };

    const events = ['mousemove', 'keydown', 'touchstart', 'click'] as const;
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [isAuthenticated, isTimedOut]);

  // Subscribe to current authenticated user's profile
  useEffect(() => {
    if (!isAuthenticated || !currentUser || currentUser.isAnonymous) {
      setCurrentUserProfile(null);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'users', currentUser.uid),
      (docSnap) => {
        if (!docSnap.exists()) {
          setCurrentUserProfile(null);
          return;
        }
        const data = docSnap.data() as Partial<UserProfile>;
        setCurrentUserProfile({
          uid: data.uid || docSnap.id,
          email: data.email || currentUser.email || '',
          name: data.name || currentUser.displayName || 'Coach',
          role: data.role || 'Provisional',
          teamIds: Array.isArray(data.teamIds) ? data.teamIds : [],
          status: data.status,
          allowedFeatures: Array.isArray(data.allowedFeatures) ? data.allowedFeatures : undefined,
          allowedPortals: Array.isArray(data.allowedPortals) ? data.allowedPortals : undefined,
        });
      },
      () => {
        setCurrentUserProfile(null);
      }
    );
    return () => unsub();
  }, [isAuthenticated, currentUser]);

  // Subscribe to Teams (only when authenticated)
  useEffect(() => {
    if (!isAuthenticated || !currentUser || currentUser.isAnonymous) {
      setTeams([]);
      return;
    }

    const loadCachedTeamsFallback = () => {
      try {
        const saved = localStorage.getItem('iiq_teams');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setTeams(parsed);
            if (!activeTeamId) setActiveTeamId(parsed[0].id);
            return;
          }
        }
      } catch {}
      setTeams([DEMO_TEAM]);
    };

    if (currentUserProfile?.role === 'Admin') {
      const unsubscribe = onSnapshot(
        collection(db, 'teams'),
        (snapshot) => {
          const list = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as TeamProfile));
          if (list.length > 0) {
            setTeams(list);
            if (!activeTeamId || !list.some(t => t.id === activeTeamId)) {
              setActiveTeamId(list[0].id);
            }
          }
        },
        (err) => {
          console.warn('Teams listener fallback:', err);
          loadCachedTeamsFallback();
        }
      );
      return () => unsubscribe();
    }

    const assignedIds = Array.from(new Set(currentUserProfile?.teamIds || []));
    if (assignedIds.length === 0) {
      loadCachedTeamsFallback();
      return;
    }

    const teamMap = new Map<string, TeamProfile>();
    const unsubs = assignedIds.map((tid) =>
      onSnapshot(
        doc(db, 'teams', tid),
        (docSnap) => {
          if (docSnap.exists()) {
            teamMap.set(docSnap.id, { id: docSnap.id, ...docSnap.data() } as TeamProfile);
          }
          const merged = Array.from(teamMap.values());
          if (merged.length > 0) {
            setTeams(merged);
            if (!activeTeamId || !merged.some((t) => t.id === activeTeamId)) {
              setActiveTeamId(merged[0].id);
            }
          }
        },
        () => {}
      )
    );
    return () => unsubs.forEach((u) => u());
  }, [isAuthenticated, currentUser, currentUserProfile?.role, currentUserProfile?.teamIds?.join(',')]);

  // Sync active team's roster, drills, growthRecords, and live trainingLogs (only when authenticated)
  useEffect(() => {
    if (!isAuthenticated || !currentUser || currentUser.isAnonymous) return;
    const tid = activeTeamId || DEMO_TEAM_ID;
    setTrainingLogs(loadLocalTrainingLogs(tid));
    try {
      const cached = localStorage.getItem(`iiq_team_data_${tid}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed.players) && parsed.players.length > 0) {
          setTeamPlayers(normalizePlayers(parsed.players));
        }
        if (Array.isArray(parsed.growthRecords)) {
          setGrowthRecords(parsed.growthRecords);
        }
      }
    } catch {}

    if (!tid) return;
    const unsub = onSnapshot(
      doc(db, 'teams', tid),
      (docSnap) => {
        if (!docSnap.exists()) return;
        const data = docSnap.data();
        if (Array.isArray(data.players) && data.players.length > 0) {
          setTeamPlayers(normalizePlayers(data.players));
        }
        if (Array.isArray(data.growthRecords)) {
          setGrowthRecords(data.growthRecords);
        }
        if (Array.isArray(data.trainingLogs)) {
          setTrainingLogs(data.trainingLogs);
          saveLocalTrainingLogs(tid, data.trainingLogs);
        }
        if (Array.isArray(data.drills) && data.drills.length > 0) {
          const { drills: resolved, upgraded } = resolveSynchronizedDrills(data.drills);
          setDrills(resolved);
          try {
            localStorage.setItem('iiq_drills', JSON.stringify(resolved));
            localStorage.setItem('iiq_drills_version', DRILL_LIBRARY_VERSION);
          } catch {}
          if (upgraded && !upgradedTeamsRef.current[tid]) {
            upgradedTeamsRef.current[tid] = true;
            setDoc(
              doc(db, 'teams', tid),
              { drills: sanitizeDrillList(resolved), updatedAt: Date.now() },
              { merge: true }
            ).catch(() => {});
          }
        }
      },
      (err) => {
        console.warn('TrainingPortal team snapshot warning:', err.message);
      }
    );
    return () => unsub();
  }, [activeTeamId, isAuthenticated, currentUser]);

  // Save Drills handler with cloud & local sync
  const handleUpdateDrills = (updatedDrills: Drill[]) => {
    setDrills(updatedDrills);
    const sanitized = sanitizeDrillList(updatedDrills);
    try {
      localStorage.setItem('iiq_drills', JSON.stringify(sanitized));
      localStorage.setItem('iiq_drills_version', DRILL_LIBRARY_VERSION);
    } catch (_e) {}

    // Save to Firestore team drills when signed in
    if (activeTeamId && currentUser) {
      try {
        setDoc(doc(db, 'teams', activeTeamId), { drills: sanitized, updatedAt: Date.now() }, { merge: true }).catch((err) => {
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

  // Save Live Training Session Logs
  const handleSaveTrainingLogs = (nextLogs: TrainingSessionLog[]) => {
    const tid = activeTeamId || DEMO_TEAM_ID;
    setTrainingLogs(nextLogs);
    saveLocalTrainingLogs(tid, nextLogs);
    if (currentUser && tid) {
      setDoc(
        doc(db, 'teams', tid),
        { trainingLogs: nextLogs, updatedAt: Date.now() },
        { merge: true }
      ).catch((err) => {
        console.warn('Could not sync training logs to Firestore team:', err);
      });
    }
  };

  const handleSyncPlayerCombine = (payload: LiveCombineSyncPayload) => {
    const tid = activeTeamId || DEMO_TEAM_ID;
    const nextRecords = upsertLiveCombineAssessment(growthRecords, teamPlayers, payload);
    setGrowthRecords(nextRecords);
    try {
      const cachedRaw = localStorage.getItem(`iiq_team_data_${tid}`);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        localStorage.setItem(
          `iiq_team_data_${tid}`,
          JSON.stringify({ ...cached, growthRecords: nextRecords })
        );
      }
    } catch {}
    if (currentUser && tid) {
      setDoc(
        doc(db, 'teams', tid),
        { growthRecords: nextRecords, updatedAt: Date.now() },
        { merge: true }
      ).catch((err) => {
        console.warn('Could not sync combine record to Firestore:', err);
      });
    }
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
    setIsTimedOut(false);
    setCurrentUserProfile(null);
    await logout();
  };

  const handleTimeoutSignInAgain = () => {
    setIsTimedOut(false);
    handleLogout();
  };

  const activeDrill = drills.find(d => d.id === trainingState.activeId) || drills[0];

  const handlePrintSession = () => {
    window.print();
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm px-6 py-5 flex items-center gap-3 text-slate-700">
          <ShieldCheck className="w-5 h-5 text-indigo-600 animate-pulse" />
          <span className="text-xs font-extrabold tracking-wide">Verifying session...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <LoginScreen
        defaultUserName={userName}
        portal="training"
        onBackToChooser={effectiveSwitchApp ? () => effectiveSwitchApp('chooser') : undefined}
        onLoginSuccess={(name, email) => {
          completeLogin(name, email);
          setIsTimedOut(false);
        }}
      />
    );
  }

  if (isTimedOut) {
    return (
      <TimeoutScreen
        onSignInAgain={handleTimeoutSignInAgain}
        onBiometricUnlock={() => setIsTimedOut(false)}
        userName={userName}
        portal="training"
      />
    );
  }

  if (currentUserProfile && !canAccess('training')) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-xl p-6 sm:p-8 text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
            <Lock className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-black text-slate-900">Training Planner Restricted</h2>
            <p className="text-xs text-slate-600 font-semibold leading-relaxed">
              Your account ({currentUserProfile.role}) does not currently have access to the Training Planner workspace.
            </p>
          </div>
          <div className="flex flex-col gap-2.5">
            {canAccess('app') && effectiveSwitchApp && (
              <button
                onClick={() => effectiveSwitchApp('app')}
                className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black shadow-sm cursor-pointer transition"
              >
                Open Game Management
              </button>
            )}
            {effectiveSwitchApp && (
              <button
                onClick={() => effectiveSwitchApp('chooser')}
                className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer transition"
              >
                Switch App Portal
              </button>
            )}
            <button
              onClick={handleLogout}
              className="w-full py-2 text-xs font-bold text-rose-600 hover:underline cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const iphoneHeaderSlot = isIPhone ? (
    <div className="flex items-center gap-1.5">
      {teams.length > 1 && (
        <select
          value={activeTeamId}
          onChange={(e) => handleSelectTeam(e.target.value)}
          className="bg-slate-100 border border-slate-200 rounded-xl px-2 min-h-[40px] text-xs font-bold text-slate-800 outline-none max-w-[105px] truncate cursor-pointer"
          title="Select Target Squad"
        >
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      )}
      {iphoneMode === 'plan' && effectiveSwitchApp && (
        <button
          type="button"
          onClick={() => effectiveSwitchApp('chooser')}
          title="All InterchangeIQ Apps"
          className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
        >
          <LayoutGrid className="w-4 h-4" />
        </button>
      )}
      <button
        type="button"
        onClick={handleLogout}
        title="Sign Out"
        className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 flex items-center justify-center cursor-pointer"
      >
        <LogOut className="w-4 h-4" />
      </button>
    </div>
  ) : undefined;

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)] flex flex-col selection:bg-indigo-100 selection:text-indigo-900">
      {/* Top Header (hidden on iPhone to show only Live Session Recording / Plan Update screens) */}
      {!isIPhone && (
      <header className="bg-white/95 backdrop-blur-md border-b border-slate-200 sticky top-0 z-40 px-3 sm:px-6 py-2.5">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          
          {/* Logo & Workspace Title */}
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 ${
                standalone ? 'bg-emerald-600' : 'bg-slate-900'
              }`}
            >
              <BookOpen className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight truncate">
                {standalone ? appDisplayName : 'Training Planner'}
              </h1>
              <p className="text-xs text-slate-600 font-medium truncate hidden sm:block">
                Drills, Strength & Weekly Timelines
              </p>
            </div>
          </div>

          {/* Center Tabs: Studio / Library / Session Plans / Strength / Timeline */}
          <nav className="hidden lg:flex items-center gap-1 bg-slate-100 border border-slate-200 p-1 rounded-xl">
            <button
              onClick={() => handleUpdateTrainingState({ ...trainingState, view: 'viewer' })}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer whitespace-nowrap shrink-0 ${
                trainingState.view === 'viewer'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-950 hover:bg-white/70'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Studio</span>
            </button>

            <button
              onClick={() => handleUpdateTrainingState({ ...trainingState, view: 'library' })}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer whitespace-nowrap shrink-0 ${
                trainingState.view === 'library'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-950 hover:bg-white/70'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Drills ({drills.length})</span>
            </button>

            <button
              onClick={() => handleUpdateTrainingState({ ...trainingState, view: 'plans' })}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer whitespace-nowrap shrink-0 ${
                trainingState.view === 'plans'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-950 hover:bg-white/70'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Plans</span>
            </button>

            <button
              onClick={() => handleUpdateTrainingState({ ...trainingState, view: 'strength' })}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer whitespace-nowrap shrink-0 ${
                trainingState.view === 'strength'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-950 hover:bg-white/70'
              }`}
            >
              <Dumbbell className="w-3.5 h-3.5" />
              <span>Strength</span>
            </button>

            <button
              onClick={() => handleUpdateTrainingState({ ...trainingState, view: 'timeline' })}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer whitespace-nowrap shrink-0 ${
                trainingState.view === 'timeline'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-950 hover:bg-white/70'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Timeline</span>
            </button>
          </nav>

          {/* Right Action Bar & Workspace Switchers */}
          <div className="flex items-center gap-2">
            {/* Squad Switcher */}
            {teams.length > 1 && (
              <select
                value={activeTeamId}
                onChange={(e) => handleSelectTeam(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer max-w-[120px] sm:max-w-[160px]"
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
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-extrabold transition cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5 text-amber-700" />
              <span className="hidden sm:inline">Timer</span>
            </button>

            {/* Print / Export */}
            <button
              onClick={handlePrintSession}
              title="Print Session Cards for Clipboard"
              className="p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer hidden md:flex items-center"
            >
              <Printer className="w-4 h-4" />
            </button>

            {effectiveSwitchApp && (
              <>
                {/* Quick Switch to Game Management */}
                <button
                  onClick={() => effectiveSwitchApp('app')}
                  className="hidden xl:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 text-xs font-extrabold transition cursor-pointer"
                  title="Open Match Day Game Management"
                >
                  <Trophy className="w-3.5 h-3.5 text-blue-700" />
                  <span>Game Day</span>
                </button>

                {/* Back to All Apps */}
                <button
                  onClick={() => effectiveSwitchApp('chooser')}
                  className="p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
                  title="All InterchangeIQ Apps"
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
              </>
            )}

            {/* User Profile / Auth */}
            <div className="flex items-center gap-1.5 pl-1 border-l border-slate-200">
              <div
                className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center text-xs font-extrabold"
                title={userName}
              >
                {userName.slice(0, 2).toUpperCase()}
              </div>
              <button
                onClick={handleLogout}
                title="Sign Out"
                className="p-1.5 text-slate-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Sub-Navigation Bar */}
        <div className="flex lg:hidden items-center justify-between gap-1 pt-2.5 mt-2 border-t border-slate-200 overflow-x-auto scrollbar-none">
          <button
            onClick={() => handleUpdateTrainingState({ ...trainingState, view: 'viewer' })}
            className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-extrabold text-center transition whitespace-nowrap cursor-pointer ${
              trainingState.view === 'viewer'
                ? 'bg-slate-900 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            Studio
          </button>
          <button
            onClick={() => handleUpdateTrainingState({ ...trainingState, view: 'library' })}
            className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-extrabold text-center transition whitespace-nowrap cursor-pointer ${
              trainingState.view === 'library'
                ? 'bg-slate-900 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            Drills ({drills.length})
          </button>
          <button
            onClick={() => handleUpdateTrainingState({ ...trainingState, view: 'plans' })}
            className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-extrabold text-center transition whitespace-nowrap cursor-pointer ${
              trainingState.view === 'plans'
                ? 'bg-slate-900 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            Plans
          </button>
          <button
            onClick={() => handleUpdateTrainingState({ ...trainingState, view: 'strength' })}
            className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-extrabold text-center transition whitespace-nowrap cursor-pointer ${
              trainingState.view === 'strength'
                ? 'bg-slate-900 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            Strength
          </button>
          <button
            onClick={() => handleUpdateTrainingState({ ...trainingState, view: 'timeline' })}
            className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-extrabold text-center transition whitespace-nowrap cursor-pointer ${
              trainingState.view === 'timeline'
                ? 'bg-slate-900 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            Timeline
          </button>
        </div>
      </header>
      )}

      {/* Main Content Area: Core Tactical Drill Studio Engine (or iPhone Live Session Recorder) */}
      <main
        className={
          isIPhone
            ? iphoneMode === 'live'
              ? 'flex-1 w-full'
              : 'flex-1 w-full max-w-3xl mx-auto px-3 pb-6 pt-[max(0.75rem,env(safe-area-inset-top))]'
            : 'flex-1 max-w-[1440px] w-full mx-auto p-3 sm:p-5 lg:p-6'
        }
      >
        <TrainingScreen
          drills={drills}
          onUpdateDrills={handleUpdateDrills}
          trainingState={trainingState}
          onUpdateTrainingState={handleUpdateTrainingState}
          onNavigateToJarvis={effectiveSwitchApp ? () => effectiveSwitchApp('app') : undefined}
          apiKeys={apiKeys}
          embeddedInPortal={true}
          players={teamPlayers}
          teamId={activeTeamId}
          teamName={activeTeamProfile?.name}
          coachName={userName}
          trainingLogs={trainingLogs}
          onSaveTrainingLogs={handleSaveTrainingLogs}
          onSyncPlayerCombine={handleSyncPlayerCombine}
          iphoneFocusMode={isIPhone ? iphoneMode : undefined}
          iphoneStandalone={isIPhone}
          onRequestIphonePlan={
            isIPhone
              ? () => {
                  handleUpdateTrainingState({ ...trainingState, view: 'plans' });
                  setIphoneMode('plan');
                }
              : undefined
          }
          onBackToIphoneLive={isIPhone ? () => setIphoneMode('live') : undefined}
          iphoneHeaderSlot={iphoneHeaderSlot}
        />
      </main>

      {/* Practice Timer On-Screen Modal / HUD */}
      {showPracticeClock && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl space-y-6 text-center">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sky-400 font-black text-xs uppercase tracking-wider">
                <Clock className="w-4 h-4" />
                <span>Live Practice Clock</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setSoundMuted(!soundMuted)}
                  title={soundMuted ? 'Unmute Whistle' : 'Mute Whistle'}
                  className="p-2 rounded-xl bg-slate-800 text-slate-200 hover:text-white cursor-pointer"
                >
                  {soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <button
                  onClick={() => {
                    setShowPracticeClock(false);
                    setPracticeTimerRunning(false);
                  }}
                  className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Drill Info */}
            <div className="space-y-1">
              <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">Current Drill</span>
              <h3 className="text-2xl font-black text-white">{activeDrill?.title || 'Tactical Drill'}</h3>
              <p className="text-xs text-sky-300 font-semibold">{activeDrill?.cat} &bull; {activeDrill?.players}</p>
            </div>

            {/* Digital Timer Display */}
            <div className="py-6 bg-slate-950 rounded-2xl border border-slate-800 shadow-inner">
              <div className="text-6xl sm:text-7xl font-mono tabular-nums font-black text-amber-400 tracking-wider">
                {Math.floor(practiceSecondsLeft / 60).toString().padStart(2, '0')}:
                {(practiceSecondsLeft % 60).toString().padStart(2, '0')}
              </div>
              <span className="text-xs font-bold text-slate-400 uppercase tracking-widest block mt-2">
                {practiceTimerRunning ? 'Drill in progress' : 'Timer paused'}
              </span>
            </div>

            {/* Controls */}
            <div className="flex items-center justify-center gap-3">
              <button
                onClick={() => setPracticeTimerRunning(!practiceTimerRunning)}
                className={`px-6 py-3 rounded-2xl font-black text-sm flex items-center gap-2 shadow-lg transition cursor-pointer ${
                  practiceTimerRunning
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                    : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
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
                className="px-4 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-black text-sm flex items-center gap-2 transition cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reset</span>
              </button>
            </div>

            {/* Coaching Quick Notes */}
            {activeDrill?.coachingNote && (
              <div className="bg-slate-800/80 border border-slate-700 p-3.5 rounded-2xl text-left">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-sky-400 block mb-1">
                  Key Coaching Cue
                </span>
                <p className="text-xs text-slate-200 font-medium leading-relaxed">
                  {activeDrill.coachingNote}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Footer (desktop & iPad only) */}
      {!isIPhone && (
        <footer className="bg-white border-t border-slate-200 py-3.5 text-center text-xs text-slate-600 font-medium">
          InterchangeIQ Training Planner &bull; Tactical Drills, Strength & Athlete Progression
        </footer>
      )}
    </div>
  );
}
