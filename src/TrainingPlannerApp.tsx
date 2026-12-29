import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Drill,
  TrainingState,
  ApiKeySettings,
  TeamProfile,
  Player,
  SkillAssessment,
  TrainingSessionLog,
  TrainingCalendarEvent,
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
import { fetchSharedDrillById } from './utils/sharedDrillsDb';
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
import {
  canManageTrainingEvents,
  loadLocalTrainingEvents,
  mergeTrainingEvents,
  saveLocalTrainingEvents,
} from './utils/trainingEvents';
import {
  acknowledgePendingWatchHeartRates,
  addLockScreenTimerCommandListener,
  addWatchHeartRateListener,
  buildWatchDrillRotationQueue,
  computeRemainingSecondsFromTarget,
  computeTargetEndTimeMs,
  formatCountdownClock,
  formatLockScreenSubtitle,
  getPendingWatchHeartRates,
  isLockScreenTimerSupported,
  startLockScreenTimer,
  stopLockScreenTimer,
  syncWatchDrillRotation,
  updateLockScreenTimer,
} from './utils/lockScreenTimer';
import { applyWatchHeartRateSummaryEventsToLogs } from './utils/heartRateSession';
import { isIPhoneDevice } from './utils/deviceDetection';
import { getAppDisplayName, getAppFlavor, isStandaloneFlavor } from './utils/appFlavor';
import { db } from './lib/firebase';
import { doc, collection, onSnapshot, getDoc, setDoc, deleteDoc, updateDoc } from 'firebase/firestore';
import { useAuthSession } from './hooks/useAuthSession';
import { usePortalAccess } from './hooks/usePortalAccess';
import {
  buildOwnerAdminSyncPayload,
  findPendingInviteForUser,
  isAdminRole,
  parseFirestoreUserDoc,
  resolveCurrentUserProfile,
  type ParsedUserRecord,
} from './utils/userRole';
import { buildSelfMigrationPatch } from './utils/userMigration';

import TrainingScreen from './components/TrainingScreen';
import TrainingWelcomeScreen, { type CreateTrainingEventInput } from './components/TrainingWelcomeScreen';
import MobileFieldSession from './components/MobileFieldSession';
import LiveTrainingModal from './components/LiveTrainingModal';
import LoginScreen from './components/LoginScreen';
import TimeoutScreen from './components/TimeoutScreen';
import ConfirmModal from './components/ConfirmModal';

import {
  Trophy, CalendarDays, LayoutGrid, Sparkles, BookOpen, Clock, Users,
  Play, Pause, RotateCcw, Volume2, VolumeX, Printer, Download, Share2,
  Plus, Check, ChevronRight, LogOut, Lock, ShieldCheck, Dumbbell, Compass,
  Layers, ArrowLeft, Target, Award, ListFilter, HelpCircle, FileText, CheckCircle2,
  Home, Square, Footprints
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
    userEmail,
    completeLogin,
    logout,
  } = useAuthSession();
  const [isTimedOut, setIsTimedOut] = useState<boolean>(false);
  const [currentUserProfile, setCurrentUserProfile] = useState<UserProfile | null>(null);
  const [pendingInviteRole, setPendingInviteRole] = useState<string | null>(null);
  const [usersSnapshotHealthy, setUsersSnapshotHealthy] = useState<boolean>(false);
  const ownerSyncAttemptedUidRef = useRef<string | null>(null);
  const selfMigrationAttemptedUidRef = useRef<string | null>(null);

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

  // Welcome Screen & Calendar Events State
  const [showWelcomeScreen, setShowWelcomeScreen] = useState<boolean>(true);
  const [trainingEvents, setTrainingEvents] = useState<TrainingCalendarEvent[]>(() =>
    loadLocalTrainingEvents(activeTeamId)
  );
  const [liveRecorderTrigger, setLiveRecorderTrigger] = useState<number>(0);
  const [sharedDrillFocusId] = useState<string | null>(() => {
    try {
      return new URLSearchParams(window.location.search).get('sharedDrill');
    } catch {
      return null;
    }
  });

  // Quick Practice Timer modal & Lock Screen state
  const [showPracticeClock, setShowPracticeClock] = useState<boolean>(false);
  const [practiceTimerSessionActive, setPracticeTimerSessionActive] = useState<boolean>(false);
  const [practiceTotalSeconds, setPracticeTotalSeconds] = useState<number>(600);
  const [practiceSecondsLeft, setPracticeSecondsLeft] = useState<number>(600);
  const [practiceTimerRunning, setPracticeTimerRunning] = useState<boolean>(false);
  const [practiceTimerTitle, setPracticeTimerTitle] = useState<string>('Practice Drill');
  const [practiceTimerSubtitle, setPracticeTimerSubtitle] = useState<string>('InterchangeIQ Training');
  const [soundMuted, setSoundMuted] = useState<boolean>(false);
  const practiceTargetEndMsRef = useRef<number | null>(null);
  const lockScreenSupported = useMemo(() => isLockScreenTimerSupported(), []);

  // iPhone-only Live Session default mode (explicitly excludes iPads and desktop)
  const isIPhone = useMemo(() => isIPhoneDevice(), []);
  const [iphoneMode, setIphoneMode] = useState<'live' | 'plan'>('live');
  const [mobileSessionTab, setMobileSessionTab] = useState<'drill' | 'log' | 'plan'>('drill');
  const [mobileAutoStartTimerKey, setMobileAutoStartTimerKey] = useState<number>(0);
  const [selectedWelcomeEvent, setSelectedWelcomeEvent] = useState<TrainingCalendarEvent | null>(null);
  const [showAdvancedIphoneRecorder, setShowAdvancedIphoneRecorder] = useState<boolean>(false);
  const [advancedIphoneCategory, setAdvancedIphoneCategory] = useState<
    'running' | 'jumping' | 'drill' | 'note' | undefined
  >(undefined);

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

  // Subscribe to Users collection in Firestore (shared case-insensitive matcher across both portals)
  useEffect(() => {
    if (!isAuthenticated || !currentUser || currentUser.isAnonymous) {
      setCurrentUserProfile(null);
      setPendingInviteRole(null);
      setUsersSnapshotHealthy(false);
      return;
    }
    let active = true;

    const unsub = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        if (!active) return;
        const records: ParsedUserRecord[] = [];
        let ownRawData: Record<string, unknown> | null = null;
        let ownParsed: ParsedUserRecord | null = null;
        snap.forEach((docSnap) => {
          const raw = docSnap.data() as Record<string, unknown>;
          const parsed = parseFirestoreUserDoc(
            docSnap.id,
            raw,
            currentUser.displayName || 'Coach'
          );
          records.push(parsed);
          if (docSnap.id === currentUser.uid) {
            ownRawData = raw;
            ownParsed = parsed;
          }
        });
        const resolved = resolveCurrentUserProfile(records, currentUser, userEmail);
        const invite = findPendingInviteForUser(records, currentUser, userEmail);
        setCurrentUserProfile(resolved);
        setPendingInviteRole(invite?.role || null);
        setUsersSnapshotHealthy(true);

        const ownerPayload = buildOwnerAdminSyncPayload(records, currentUser, userName);
        if (ownerPayload && ownerSyncAttemptedUidRef.current !== currentUser.uid) {
          ownerSyncAttemptedUidRef.current = currentUser.uid;
          setDoc(doc(db, 'users', currentUser.uid), ownerPayload, { merge: true }).catch(() => {});
        } else if (ownRawData && ownParsed) {
          const selfPatch = buildSelfMigrationPatch(
            { docId: currentUser.uid, raw: ownRawData, parsed: ownParsed },
            currentUser
          );
          if (selfPatch && selfMigrationAttemptedUidRef.current !== currentUser.uid) {
            selfMigrationAttemptedUidRef.current = currentUser.uid;
            updateDoc(doc(db, 'users', currentUser.uid), selfPatch).catch(() => {});
          }
        }
      },
      async (err) => {
        console.warn('Training Planner users snapshot warning:', err.message);
        try {
          const ownSnap = await getDoc(doc(db, 'users', currentUser.uid));
          if (!active) return;
          const fallbackRecords = ownSnap.exists()
            ? [
                parseFirestoreUserDoc(
                  ownSnap.id,
                  ownSnap.data() as Record<string, unknown>,
                  currentUser.displayName || 'Coach'
                ),
              ]
            : [];
          const resolved = resolveCurrentUserProfile(fallbackRecords, currentUser, userEmail);
          if (resolved) {
            setCurrentUserProfile(resolved);
            setUsersSnapshotHealthy(true);
          }
        } catch {
          const resolved = resolveCurrentUserProfile([], currentUser, userEmail);
          if (resolved) setCurrentUserProfile(resolved);
        }
      }
    );
    return () => {
      active = false;
      unsub();
    };
  }, [isAuthenticated, currentUser, userEmail, userName]);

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

    if (isAdminRole(currentUserProfile?.role)) {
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

  const handledSharedDrillRef = useRef<string | null>(null);
  useEffect(() => {
    if (!sharedDrillFocusId) return;
    const key = `${sharedDrillFocusId}:${currentUser?.uid || 'anon'}`;
    if (handledSharedDrillRef.current === key) return;
    handledSharedDrillRef.current = key;

    let cancelled = false;
    void fetchSharedDrillById(sharedDrillFocusId).then((fetched) => {
      if (cancelled || !fetched) return;
      if (!drills.some((d) => d.id === fetched.id)) {
        handleUpdateDrills([...drills, fetched]);
      }
      const openInRunning =
        Boolean(fetched.runningConfig) ||
        /(beep|shuttle|running|sprint|conditioning|interval)/i.test(
          `${fetched.cat} ${fetched.title}`
        );
      setShowWelcomeScreen(false);
      handleUpdateTrainingState({
        ...trainingState,
        view: openInRunning ? 'running' : 'viewer',
        activeId: fetched.id,
        step: 0,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [sharedDrillFocusId, currentUser?.uid]);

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

  // Sync Calendar Training Events for active team (Firestore portalTeams/{teamId}/events + local cache)
  useEffect(() => {
    const tid = activeTeamId || DEMO_TEAM_ID;
    const cached = loadLocalTrainingEvents(tid);
    setTrainingEvents(cached);

    if (!isAuthenticated || !currentUser || currentUser.isAnonymous || !tid) {
      return;
    }

    const eventsCol = collection(db, 'portalTeams', tid, 'events');
    const unsub = onSnapshot(
      eventsCol,
      (snapshot) => {
        const remote = snapshot.docs.map((d) => ({
          id: d.id,
          teamId: tid,
          ...(d.data() as Omit<TrainingCalendarEvent, 'id' | 'teamId'>),
        })) as TrainingCalendarEvent[];
        const merged = mergeTrainingEvents(remote, loadLocalTrainingEvents(tid));
        setTrainingEvents(merged);
        saveLocalTrainingEvents(tid, merged);
      },
      (err) => {
        console.warn('Training events snapshot fallback:', err?.message || err);
      }
    );
    return () => unsub();
  }, [activeTeamId, isAuthenticated, currentUser]);

  const canSetupCalendarEvents = useMemo(
    () => canManageTrainingEvents(currentUserProfile),
    [currentUserProfile]
  );

  const handleCreateTrainingEvent = async (input: CreateTrainingEventInput) => {
    const tid = activeTeamId || DEMO_TEAM_ID;
    const now = Date.now();
    const id = `tevent-${now}-${Math.random().toString(36).slice(2, 6)}`;
    const newEvent: TrainingCalendarEvent = {
      id,
      teamId: tid,
      title: input.title,
      date: input.date,
      startTime: input.startTime,
      durationMins: input.durationMins,
      location: input.location,
      planId: input.planId,
      notes: input.notes,
      type: input.type,
      createdBy: currentUser?.uid || 'coach',
      createdByName: userName || currentUserProfile?.name || 'Coach',
      createdAt: now,
    };

    const nextList = mergeTrainingEvents([newEvent], trainingEvents);
    setTrainingEvents(nextList);
    saveLocalTrainingEvents(tid, nextList);

    if (currentUser && !currentUser.isAnonymous && tid) {
      const payload = {
        teamId: tid,
        title: newEvent.title,
        date: newEvent.date,
        startTime: newEvent.startTime,
        durationMins: newEvent.durationMins,
        ...(newEvent.location ? { location: newEvent.location } : {}),
        ...(newEvent.planId ? { planId: newEvent.planId } : {}),
        ...(newEvent.notes ? { notes: newEvent.notes } : {}),
        type: newEvent.type,
        createdBy: newEvent.createdBy,
        createdByName: newEvent.createdByName,
        createdAt: newEvent.createdAt,
      };
      setDoc(doc(db, 'portalTeams', tid, 'events', id), payload).catch((err) => {
        console.warn('Could not sync training event to Firestore:', err);
      });
    }
  };

  const handleBatchScheduleEvents = async (eventsToSchedule: TrainingCalendarEvent[]) => {
    const tid = activeTeamId || DEMO_TEAM_ID;
    if (eventsToSchedule.length === 0) return;

    const normalized = eventsToSchedule.map((ev) => ({
      ...ev,
      teamId: tid,
      createdBy: currentUser?.uid || ev.createdBy || 'coach',
      createdByName: userName || currentUserProfile?.name || ev.createdByName || 'Coach',
    }));

    const nextList = mergeTrainingEvents(normalized, trainingEvents);
    setTrainingEvents(nextList);
    saveLocalTrainingEvents(tid, nextList);

    if (currentUser && !currentUser.isAnonymous && tid) {
      await Promise.all(
        normalized.map((ev) =>
          setDoc(
            doc(db, 'portalTeams', tid, 'events', ev.id),
            {
              teamId: tid,
              title: ev.title,
              date: ev.date,
              startTime: ev.startTime,
              durationMins: ev.durationMins,
              ...(ev.location ? { location: ev.location } : {}),
              ...(ev.planId ? { planId: ev.planId } : {}),
              ...(ev.drillId ? { drillId: ev.drillId } : {}),
              ...(ev.focus ? { focus: ev.focus } : {}),
              ...(ev.notes ? { notes: ev.notes } : {}),
              type: ev.type || 'training',
              createdBy: ev.createdBy,
              createdByName: ev.createdByName,
              createdAt: ev.createdAt,
            },
            { merge: true }
          ).catch(() => {})
        )
      );
    }
  };

  const handleDeleteTrainingEvent = async (eventId: string) => {
    const tid = activeTeamId || DEMO_TEAM_ID;
    const nextList = trainingEvents.filter((e) => e.id !== eventId);
    setTrainingEvents(nextList);
    saveLocalTrainingEvents(tid, nextList);

    if (currentUser && !currentUser.isAnonymous && tid) {
      deleteDoc(doc(db, 'portalTeams', tid, 'events', eventId)).catch((err) => {
        console.warn('Could not delete training event from Firestore:', err);
      });
    }
  };

  // Switch Active Team
  const handleSelectTeam = (id: string) => {
    setActiveTeamId(id);
    localStorage.setItem('iiq_active_team_id', id);
  };

  const activeDrill = drills.find(d => d.id === trainingState.activeId) || drills[0];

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

  const launchPracticeTimer = (opts: {
    title: string;
    subtitle?: string;
    seconds: number;
    autoStart?: boolean;
  }) => {
    const safeSeconds = Math.max(60, Math.round(opts.seconds || 600));
    const shouldStart = opts.autoStart !== false;
    const label = opts.title || 'Practice Drill';
    const sub = opts.subtitle || activeTeamProfile?.name || 'InterchangeIQ Training';

    setPracticeTimerTitle(label);
    setPracticeTimerSubtitle(sub);
    setPracticeTotalSeconds(safeSeconds);
    setPracticeSecondsLeft(safeSeconds);
    setPracticeTimerSessionActive(true);
    setShowPracticeClock(true);

    if (shouldStart) {
      practiceTargetEndMsRef.current = computeTargetEndTimeMs(safeSeconds);
      setPracticeTimerRunning(true);
      void startLockScreenTimer({
        title: label,
        subtitle: formatLockScreenSubtitle(true, sub),
        totalSeconds: safeSeconds,
        remainingSeconds: safeSeconds,
        running: true,
      });
    } else {
      practiceTargetEndMsRef.current = null;
      setPracticeTimerRunning(false);
    }
  };

  const pauseOrResumePracticeTimer = (forceRunning?: boolean) => {
    const nextRunning = typeof forceRunning === 'boolean' ? forceRunning : !practiceTimerRunning;
    if (nextRunning) {
      const startSec = practiceSecondsLeft > 0 ? practiceSecondsLeft : practiceTotalSeconds;
      if (practiceSecondsLeft <= 0) {
        setPracticeSecondsLeft(practiceTotalSeconds);
      }
      practiceTargetEndMsRef.current = computeTargetEndTimeMs(startSec);
      setPracticeTimerSessionActive(true);
      setPracticeTimerRunning(true);
      void startLockScreenTimer({
        title: practiceTimerTitle || activeDrill?.title || 'Practice Drill',
        subtitle: formatLockScreenSubtitle(true, practiceTimerSubtitle),
        totalSeconds: practiceTotalSeconds,
        remainingSeconds: startSec,
        running: true,
      });
    } else {
      let currentRemaining = practiceSecondsLeft;
      if (practiceTargetEndMsRef.current !== null) {
        currentRemaining = computeRemainingSecondsFromTarget(practiceTargetEndMsRef.current);
        setPracticeSecondsLeft(currentRemaining);
      }
      practiceTargetEndMsRef.current = null;
      setPracticeTimerRunning(false);
      void updateLockScreenTimer({
        title: practiceTimerTitle || activeDrill?.title || 'Practice Drill',
        subtitle: formatLockScreenSubtitle(false, practiceTimerSubtitle),
        totalSeconds: practiceTotalSeconds,
        remainingSeconds: currentRemaining,
        running: false,
      });
    }
  };

  const endPracticeTimer = (closeModal = true) => {
    practiceTargetEndMsRef.current = null;
    setPracticeTimerRunning(false);
    setPracticeTimerSessionActive(false);
    setPracticeSecondsLeft(practiceTotalSeconds);
    if (closeModal) setShowPracticeClock(false);
    void stopLockScreenTimer();
  };

  // Practice Timer Wall-Clock Tick (accurate even after iPhone screen locks)
  useEffect(() => {
    if (!practiceTimerRunning) return;

    if (practiceTargetEndMsRef.current === null) {
      practiceTargetEndMsRef.current = computeTargetEndTimeMs(practiceSecondsLeft);
    }

    const syncTick = () => {
      if (practiceTargetEndMsRef.current === null) return;
      const nextRemaining = computeRemainingSecondsFromTarget(practiceTargetEndMsRef.current);
      setPracticeSecondsLeft(nextRemaining);
      if (nextRemaining <= 0) {
        practiceTargetEndMsRef.current = null;
        setPracticeTimerRunning(false);
        setPracticeTimerSessionActive(false);
        playBuzzerSound();
        void stopLockScreenTimer();
      }
    };

    syncTick();
    const interval = window.setInterval(syncTick, 500);
    return () => window.clearInterval(interval);
  }, [practiceTimerRunning]);

  // Keep Apple Watch drill rotation catalog synced automatically across Training Planner
  const activePlanForWatch = useMemo(
    () =>
      trainingState.plans.find((p) => p.id === trainingState.activePlanId) ||
      trainingState.plans[0] ||
      null,
    [trainingState.plans, trainingState.activePlanId]
  );

  const watchRotationDrills = useMemo(() => {
    if (activePlanForWatch && activePlanForWatch.drills.length > 0) {
      const mapped = activePlanForWatch.drills
        .map((id) => drills.find((d) => d.id === id))
        .filter((d): d is Drill => Boolean(d));
      if (mapped.length > 0) return mapped;
    }
    return drills;
  }, [activePlanForWatch, drills]);

  useEffect(() => {
    const queue = buildWatchDrillRotationQueue(watchRotationDrills, {
      alertTimerSeconds: 300,
      alertTimerTitle: 'Alert Timer Drill',
    });
    let savedPlayerId = '';
    try {
      savedPlayerId = localStorage.getItem(`iiq_running_player_${activeTeamId || 'default'}`) || '';
    } catch {}
    const linkedPlayer = savedPlayerId ? teamPlayers.find((p) => p.id === savedPlayerId) : undefined;
    void syncWatchDrillRotation(queue, activePlanForWatch?.name || activeTeamProfile?.name || 'Session Rotation', {
      planId: activePlanForWatch?.id,
      playerId: linkedPlayer?.id,
      playerName: linkedPlayer?.name,
      playerNumber: linkedPlayer?.number,
    });
  }, [watchRotationDrills, activePlanForWatch?.id, activePlanForWatch?.name, activeTeamProfile?.name, activeTeamId, teamPlayers]);

  // App-root deferred Watch HR sync: drains saved offline Watch sessions as soon as the app opens or returns to foreground
  const trainingLogsRef = useRef<TrainingSessionLog[]>(trainingLogs);
  trainingLogsRef.current = trainingLogs;

  useEffect(() => {
    let cancelled = false;
    const drainRootWatchSessions = async () => {
      const pending = await getPendingWatchHeartRates();
      if (cancelled || pending.length === 0) return;

      let savedPlayerId = '';
      try {
        savedPlayerId = localStorage.getItem(`iiq_running_player_${activeTeamId || 'default'}`) || '';
      } catch {}
      const fallbackPlayer =
        (savedPlayerId ? teamPlayers.find((p) => p.id === savedPlayerId) : undefined) ||
        (teamPlayers.length === 1 ? teamPlayers[0] : undefined);

      const { nextLogs, savedSessionCount, acknowledgedSessionIds } =
        applyWatchHeartRateSummaryEventsToLogs({
          events: pending,
          trainingLogs: trainingLogsRef.current,
          players: teamPlayers,
          fallbackPlayer,
          teamId: activeTeamId || DEMO_TEAM_ID,
          teamName: activeTeamProfile?.name,
          coachName: userName,
          fallbackPlanId: activePlanForWatch?.id,
          fallbackPlanName: activePlanForWatch?.name,
        });

      if (savedSessionCount > 0 && nextLogs !== trainingLogsRef.current) {
        handleSaveTrainingLogs(nextLogs);
      }
      if (acknowledgedSessionIds.length > 0) {
        await acknowledgePendingWatchHeartRates(acknowledgedSessionIds);
      }
    };

    void drainRootWatchSessions();
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void drainRootWatchSessions();
      }
    };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);

    const unsubLiveSummary = addWatchHeartRateListener((ev) => {
      if (ev.eventType !== 'heartRateSessionSummary') return;
      let savedPlayerId = '';
      try {
        savedPlayerId = localStorage.getItem(`iiq_running_player_${activeTeamId || 'default'}`) || '';
      } catch {}
      const fallbackPlayer =
        (savedPlayerId ? teamPlayers.find((p) => p.id === savedPlayerId) : undefined) ||
        (teamPlayers.length === 1 ? teamPlayers[0] : undefined);

      const { nextLogs, savedSessionCount, acknowledgedSessionIds } =
        applyWatchHeartRateSummaryEventsToLogs({
          events: [ev],
          trainingLogs: trainingLogsRef.current,
          players: teamPlayers,
          fallbackPlayer,
          teamId: activeTeamId || DEMO_TEAM_ID,
          teamName: activeTeamProfile?.name,
          coachName: userName,
          fallbackPlanId: activePlanForWatch?.id,
          fallbackPlanName: activePlanForWatch?.name,
        });

      if (savedSessionCount > 0 && nextLogs !== trainingLogsRef.current) {
        handleSaveTrainingLogs(nextLogs);
      }
      if (acknowledgedSessionIds.length > 0) {
        void acknowledgePendingWatchHeartRates(acknowledgedSessionIds);
      }
    });

    return () => {
      cancelled = true;
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
      unsubLiveSummary();
    };
  }, [activeTeamId, activeTeamProfile?.name, teamPlayers, userName, activePlanForWatch?.id, activePlanForWatch?.name]);

  // Listen to iPhone Lock Screen & Apple Watch remote controls (Pause / Play / Toggle / End / Rotation)
  useEffect(() => {
    if (!practiceTimerSessionActive && watchRotationDrills.length === 0) return;
    return addLockScreenTimerCommandListener((command, detail) => {
      if (command === 'selectDrill') {
        const targetId = detail?.drillId || '';
        const matched = watchRotationDrills.find((d) => d.id === targetId) || drills.find((d) => d.id === targetId);
        if (matched) {
          setTrainingState((prev) => ({ ...prev, activeId: matched.id, step: 0 }));
          launchPracticeTimer({
            title: matched.title,
            subtitle: matched.cat || activeTeamProfile?.name,
            seconds: Math.max(60, (matched.mins || 10) * 60),
            autoStart: true,
          });
        } else if (detail?.durationSeconds) {
          launchPracticeTimer({
            title: detail.title || 'Alert Timer Drill',
            subtitle: 'Alert Timer Drill',
            seconds: Math.max(15, Math.round(detail.durationSeconds)),
            autoStart: true,
          });
        }
        return;
      }

      if (command === 'nextDrill' && watchRotationDrills.length > 0) {
        const curIdx = watchRotationDrills.findIndex((d) => d.id === trainingState.activeId);
        const nextDrill = watchRotationDrills[(Math.max(0, curIdx) + 1) % watchRotationDrills.length];
        if (nextDrill) {
          setTrainingState((prev) => ({ ...prev, activeId: nextDrill.id, step: 0 }));
          launchPracticeTimer({
            title: nextDrill.title,
            subtitle: nextDrill.cat || activeTeamProfile?.name,
            seconds: Math.max(60, (nextDrill.mins || 10) * 60),
            autoStart: true,
          });
        }
        return;
      }

      if (!practiceTimerSessionActive) return;

      if (command === 'pause') {
        pauseOrResumePracticeTimer(false);
      } else if (command === 'play') {
        pauseOrResumePracticeTimer(true);
      } else if (command === 'toggle') {
        pauseOrResumePracticeTimer();
      } else if (command === 'end') {
        endPracticeTimer(true);
      }
    });
  }, [
    practiceTimerSessionActive,
    practiceTimerRunning,
    practiceSecondsLeft,
    practiceTotalSeconds,
    practiceTimerTitle,
    practiceTimerSubtitle,
    watchRotationDrills,
    drills,
    trainingState.activeId,
    activeTeamProfile?.name,
  ]);

  const handleLogout = async () => {
    endPracticeTimer(true);
    setIsTimedOut(false);
    setShowWelcomeScreen(true);
    setCurrentUserProfile(null);
    await logout();
  };

  const handleTimeoutSignInAgain = () => {
    setIsTimedOut(false);
    handleLogout();
  };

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

  if (usersSnapshotHealthy && currentUserProfile && !canAccess('training')) {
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
            {pendingInviteRole && (
              <p className="text-xs text-blue-800 font-bold bg-blue-50 border border-blue-200 rounded-xl py-2 px-3">
                You have a pending {pendingInviteRole} invitation. Open Game Management to accept it.
              </p>
            )}
            {(currentUserProfile.email || currentUser?.email) && (
              <p className="text-xs text-slate-700 font-bold bg-slate-50 border border-slate-200 rounded-xl py-2 px-3 break-all">
                Signed in as: {currentUserProfile.email || currentUser?.email}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-2.5">
            {(canAccess('app') || pendingInviteRole) && effectiveSwitchApp && (
              <button
                onClick={() => effectiveSwitchApp('app')}
                className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black shadow-sm cursor-pointer transition"
              >
                {pendingInviteRole ? 'Open Game Management to Accept Invite' : 'Open Game Management'}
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
              Sign Out / Switch Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleWelcomeStartFromEvent = (event: TrainingCalendarEvent, mode: 'session' | 'timer') => {
    setSelectedWelcomeEvent(event);
    const linkedPlan = event.planId
      ? trainingState.plans.find((p) => p.id === event.planId)
      : undefined;
    const firstDrillId = linkedPlan?.drills[0] || event.drillId || activeDrill?.id || drills[0]?.id || '';
    const firstDrill = drills.find((d) => d.id === firstDrillId);

    handleUpdateTrainingState({
      ...trainingState,
      ...(linkedPlan ? { activePlanId: linkedPlan.id } : {}),
      ...(firstDrillId ? { activeId: firstDrillId, step: 0 } : {}),
      view: isIPhone ? 'plans' : 'viewer',
    });

    if (mode === 'timer') {
      if (isIPhone) {
        setMobileSessionTab('drill');
        setMobileAutoStartTimerKey((k) => k + 1);
        setShowWelcomeScreen(false);
        setShowAdvancedIphoneRecorder(false);
        setIphoneMode('live');
        return;
      }
      const mins = firstDrill?.mins || event.durationMins || 10;
      launchPracticeTimer({
        title: firstDrill ? firstDrill.title : event.title,
        subtitle: event.title,
        seconds: mins * 60,
        autoStart: true,
      });
      setShowWelcomeScreen(false);
      return;
    }

    setShowWelcomeScreen(false);
    setShowAdvancedIphoneRecorder(false);
    if (isIPhone) {
      setMobileSessionTab('drill');
      setIphoneMode('live');
    } else {
      setLiveRecorderTrigger((c) => c + 1);
    }
  };

  const handleWelcomeSelectPlan = (planId: string, mode: 'session' | 'studio' | 'timer') => {
    const chosenPlan = trainingState.plans.find((p) => p.id === planId);
    const firstDrillId = chosenPlan?.drills[0] || trainingState.activeId;
    const firstDrill = drills.find((d) => d.id === firstDrillId);

    handleUpdateTrainingState({
      ...trainingState,
      activePlanId: planId,
      ...(firstDrillId ? { activeId: firstDrillId, step: 0 } : {}),
      view: mode === 'studio' ? 'viewer' : 'plans',
    });

    if (mode === 'timer') {
      if (isIPhone) {
        setMobileSessionTab('drill');
        setMobileAutoStartTimerKey((k) => k + 1);
        setShowWelcomeScreen(false);
        setIphoneMode('live');
        return;
      }
      launchPracticeTimer({
        title: firstDrill?.title || chosenPlan?.name || 'Training Plan Drill',
        subtitle: chosenPlan?.name || 'Training Plan',
        seconds: (firstDrill?.mins || 10) * 60,
        autoStart: true,
      });
      setShowWelcomeScreen(false);
      return;
    }

    setShowWelcomeScreen(false);
    if (isIPhone) {
      setMobileSessionTab('drill');
      setIphoneMode(mode === 'session' ? 'live' : 'plan');
    }
  };

  const handleWelcomeQuickOpen = (target: 'live' | 'studio' | 'library' | 'plans' | 'strength' | 'timeline' | 'running') => {
    setShowWelcomeScreen(false);
    if (target === 'live') {
      if (isIPhone) {
        setMobileSessionTab('drill');
        setIphoneMode('live');
      } else {
        setLiveRecorderTrigger((c) => c + 1);
      }
      return;
    }
    const viewMap: Record<'studio' | 'library' | 'plans' | 'strength' | 'timeline' | 'running', TrainingState['view']> = {
      studio: 'viewer',
      library: 'library',
      plans: 'plans',
      strength: 'strength',
      timeline: 'timeline',
      running: 'running',
    };
    handleUpdateTrainingState({ ...trainingState, view: viewMap[target] });
    if (isIPhone) {
      setIphoneMode('plan');
    }
  };

  const handleOpenMobileTab = (tab: 'drill' | 'log', autoStartTimer = false) => {
    setMobileSessionTab(tab);
    if (autoStartTimer) {
      setMobileAutoStartTimerKey((k) => k + 1);
    }
    setShowWelcomeScreen(false);
    setShowAdvancedIphoneRecorder(false);
    setIphoneMode('live');
  };

  const iphoneHeaderSlot = isIPhone ? (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => setShowWelcomeScreen(true)}
        title="Training Welcome & Calendar"
        className="w-10 h-10 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 flex items-center justify-center cursor-pointer"
      >
        <Home className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => {
          if (practiceTimerSessionActive) {
            setShowPracticeClock(true);
          } else {
            launchPracticeTimer({
              title: activeDrill?.title || 'Practice Drill',
              subtitle: activeTeamProfile?.name || 'Training Timer',
              seconds: (activeDrill?.mins || 10) * 60,
              autoStart: false,
            });
          }
        }}
        title="Drill & Lock-Screen Timer"
        className={`w-10 h-10 rounded-xl flex items-center justify-center cursor-pointer ${
          practiceTimerRunning
            ? 'bg-amber-400 text-slate-950 animate-pulse'
            : 'bg-amber-50 hover:bg-amber-100 text-amber-800'
        }`}
      >
        <Clock className="w-4 h-4" />
      </button>
      {teams.length > 1 && (
        <select
          value={activeTeamId}
          onChange={(e) => handleSelectTeam(e.target.value)}
          className="bg-slate-100 border border-slate-200 rounded-xl px-2 min-h-[40px] text-xs font-bold text-slate-800 outline-none max-w-[100px] truncate cursor-pointer"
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
      {showWelcomeScreen ? (
        <TrainingWelcomeScreen
          appDisplayName={appDisplayName}
          userName={currentUserProfile?.name || userName}
          teamName={activeTeamProfile?.name}
          teams={teams}
          activeTeamId={activeTeamId}
          onSelectTeam={handleSelectTeam}
          drills={drills}
          trainingState={trainingState}
          events={trainingEvents}
          canManageEvents={canSetupCalendarEvents}
          onCreateEvent={handleCreateTrainingEvent}
          onDeleteEvent={handleDeleteTrainingEvent}
          onStartFromEvent={handleWelcomeStartFromEvent}
          onSelectPlan={handleWelcomeSelectPlan}
          onQuickOpen={handleWelcomeQuickOpen}
          onOpenMobileTab={isIPhone ? handleOpenMobileTab : undefined}
          onSwitchApp={effectiveSwitchApp}
          onLogout={handleLogout}
          isIPhone={isIPhone}
          activeTimerSummary={
            practiceTimerSessionActive
              ? {
                  title: practiceTimerTitle,
                  remainingText: formatCountdownClock(practiceSecondsLeft),
                  running: practiceTimerRunning,
                  onOpen: () => setShowPracticeClock(true),
                }
              : null
          }
        />
      ) : (
        <>
          {/* Top Header (hidden on iPhone to show only Live Session Recording / Plan Update screens) */}
          {!isIPhone && (
          <header className="bg-white/95 backdrop-blur-md border-b border-slate-200 sticky top-0 z-40 px-3 sm:px-6 py-2.5">
            <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              
              {/* Logo & Workspace Title */}
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setShowWelcomeScreen(true)}
                  title="Back to Training Welcome & Calendar"
                  className={`w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 cursor-pointer transition ${
                    standalone ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-slate-900 hover:bg-slate-800'
                  }`}
                >
                  <Home className="w-4 h-4" />
                </button>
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
              onClick={() => handleUpdateTrainingState({ ...trainingState, view: 'running' })}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer whitespace-nowrap shrink-0 ${
                trainingState.view === 'running'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-950 hover:bg-white/70'
              }`}
            >
              <Footprints className="w-3.5 h-3.5" />
              <span>Running</span>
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
                if (practiceTimerSessionActive) {
                  setShowPracticeClock(true);
                } else {
                  launchPracticeTimer({
                    title: activeDrill?.title || 'Practice Drill',
                    subtitle: activeTeamProfile?.name || 'Training Timer',
                    seconds: (activeDrill?.mins || 10) * 60,
                    autoStart: false,
                  });
                }
              }}
              title="Launch Practice Timer"
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
                practiceTimerRunning
                  ? 'bg-amber-400 text-slate-950 border-amber-500'
                  : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
              }`}
            >
              <Clock className={`w-3.5 h-3.5 ${practiceTimerRunning ? 'text-slate-950' : 'text-amber-700'}`} />
              <span className="hidden sm:inline">
                {practiceTimerSessionActive ? formatCountdownClock(practiceSecondsLeft) : 'Timer'}
              </span>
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
            onClick={() => handleUpdateTrainingState({ ...trainingState, view: 'running' })}
            className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-extrabold text-center transition whitespace-nowrap cursor-pointer ${
              trainingState.view === 'running'
                ? 'bg-slate-900 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            Running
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

      {/* Main Content Area: Simple Guided iPhone Field Session vs Detailed Laptop Studio */}
      <main
        className={
          isIPhone
            ? iphoneMode === 'live'
              ? 'flex-1 w-full'
              : 'flex-1 w-full max-w-3xl mx-auto px-3 pb-6 pt-[max(0.75rem,env(safe-area-inset-top))]'
            : 'flex-1 max-w-[1440px] w-full mx-auto p-3 sm:p-5 lg:p-6'
        }
      >
        {isIPhone && iphoneMode === 'live' ? (
          <>
            <MobileFieldSession
              drills={drills}
              trainingState={trainingState}
              onUpdateTrainingState={handleUpdateTrainingState}
              players={teamPlayers}
              teamId={activeTeamId}
              teamName={activeTeamProfile?.name}
              coachName={userName}
              trainingLogs={trainingLogs}
              onSaveTrainingLogs={handleSaveTrainingLogs}
              onSyncPlayerCombine={handleSyncPlayerCombine}
              activeEvent={selectedWelcomeEvent}
              initialTab={mobileSessionTab}
              autoStartTimerKey={mobileAutoStartTimerKey}
              onBackToWelcome={() => setShowWelcomeScreen(true)}
              onOpenPlanEditor={() => {
                handleUpdateTrainingState({ ...trainingState, view: 'plans' });
                setIphoneMode('plan');
              }}
              onOpenAdvancedRecorder={(category) => {
                setAdvancedIphoneCategory(category);
                setShowAdvancedIphoneRecorder(true);
              }}
            />
            {showAdvancedIphoneRecorder && (
              <LiveTrainingModal
                isOpen={true}
                inlineScreen={false}
                onClose={() => setShowAdvancedIphoneRecorder(false)}
                teamId={activeTeamId}
                teamName={activeTeamProfile?.name}
                coachName={userName}
                players={teamPlayers}
                drills={drills}
                trainingState={trainingState}
                logs={trainingLogs}
                onSaveLogs={handleSaveTrainingLogs}
                onSyncPlayerCombine={handleSyncPlayerCombine}
                initialContext={
                  advancedIphoneCategory ? { category: advancedIphoneCategory } : undefined
                }
              />
            )}
          </>
        ) : (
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
            upcomingEvents={trainingEvents}
            onScheduleCalendarEvents={handleBatchScheduleEvents}
            liveRecorderTrigger={liveRecorderTrigger}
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
            authorUid={currentUser?.uid}
            initialSharedDrillId={sharedDrillFocusId}
          />
        )}
      </main>

      {/* Footer (desktop & iPad only) */}
      {!isIPhone && (
        <footer className="bg-white border-t border-slate-200 py-3.5 text-center text-xs text-slate-600 font-medium">
          InterchangeIQ Training Planner &bull; Tactical Drills, Strength & Athlete Progression
        </footer>
      )}
        </>
      )}

      {/* Practice Timer On-Screen Modal / HUD (Accessible from Welcome & Studio) */}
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
                  onClick={() => setShowPracticeClock(false)}
                  title="Minimize Timer"
                  className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Drill Info */}
            <div className="space-y-1">
              <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                {practiceTimerSubtitle || 'Current Drill'}
              </span>
              <h3 className="text-2xl font-black text-white">
                {practiceTimerTitle || activeDrill?.title || 'Tactical Drill'}
              </h3>
              {activeDrill && (
                <p className="text-xs text-sky-300 font-semibold">
                  {activeDrill.cat} &bull; {activeDrill.players}
                </p>
              )}
            </div>

            {/* Digital Timer Display */}
            <div className="py-6 bg-slate-950 rounded-2xl border border-slate-800 shadow-inner space-y-2">
              <div className="text-6xl sm:text-7xl font-mono tabular-nums font-black text-amber-400 tracking-wider">
                {formatCountdownClock(practiceSecondsLeft)}
              </div>
              <span className="text-xs font-bold text-slate-300 uppercase tracking-widest block">
                {practiceTimerRunning ? 'Drill in progress' : 'Timer paused'}
              </span>
              {lockScreenSupported && practiceTimerSessionActive && (
                <span className="text-[11px] font-bold text-emerald-400 block">
                  Visible on iPhone Lock Screen · Tap ⏸ to Pause or ⏭ to End
                </span>
              )}
            </div>

            {/* Controls: Pause / Resume, Reset, End */}
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                onClick={() => pauseOrResumePracticeTimer()}
                className={`px-5 py-3 rounded-2xl font-black text-sm flex items-center gap-2 shadow-lg transition cursor-pointer ${
                  practiceTimerRunning
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                    : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                }`}
              >
                {practiceTimerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{practiceTimerRunning ? 'Pause' : 'Start / Resume'}</span>
              </button>

              <button
                onClick={() => {
                  const resetSec = practiceTotalSeconds || (activeDrill?.mins || 10) * 60;
                  practiceTargetEndMsRef.current = null;
                  setPracticeTimerRunning(false);
                  setPracticeSecondsLeft(resetSec);
                  if (practiceTimerSessionActive) {
                    void updateLockScreenTimer({
                      title: practiceTimerTitle,
                      subtitle: formatLockScreenSubtitle(false, practiceTimerSubtitle),
                      totalSeconds: resetSec,
                      remainingSeconds: resetSec,
                      running: false,
                    });
                  }
                }}
                className="px-4 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-black text-sm flex items-center gap-2 transition cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reset</span>
              </button>

              <button
                onClick={() => endPracticeTimer(true)}
                className="px-4 py-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-black text-sm flex items-center gap-2 transition cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>End</span>
              </button>
            </div>

            {/* Quick Drill Rotation & Alert Timer Preset Strip */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-3 space-y-2.5 text-left">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-sky-400">
                  Quick Alert Timer &amp; Rotation
                </span>
                {watchRotationDrills.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      const curIdx = watchRotationDrills.findIndex((d) => d.id === trainingState.activeId);
                      const nextDrill = watchRotationDrills[(Math.max(0, curIdx) + 1) % watchRotationDrills.length];
                      if (!nextDrill) return;
                      setTrainingState((prev) => ({ ...prev, activeId: nextDrill.id, step: 0 }));
                      launchPracticeTimer({
                        title: nextDrill.title,
                        subtitle: nextDrill.cat || activeTeamProfile?.name,
                        seconds: Math.max(60, (nextDrill.mins || 10) * 60),
                        autoStart: true,
                      });
                    }}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-[11px] font-extrabold flex items-center gap-1 cursor-pointer"
                  >
                    <span>Next Drill</span>
                    <ChevronRight className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-5 gap-1.5">
                {[
                  { label: '1m Alert', sec: 60 },
                  { label: '2m Alert', sec: 120 },
                  { label: '3m Alert', sec: 180 },
                  { label: '5m Alert', sec: 300 },
                  { label: '10m Alert', sec: 600 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      practiceTargetEndMsRef.current = computeTargetEndTimeMs(preset.sec);
                      setPracticeTimerTitle('Alert Timer Drill');
                      setPracticeTimerSubtitle('Alert at end of block');
                      setPracticeTotalSeconds(preset.sec);
                      setPracticeSecondsLeft(preset.sec);
                      setPracticeTimerSessionActive(true);
                      setPracticeTimerRunning(true);
                      void startLockScreenTimer({
                        title: 'Alert Timer Drill',
                        subtitle: formatLockScreenSubtitle(true, 'Alert Timer Drill'),
                        totalSeconds: preset.sec,
                        remainingSeconds: preset.sec,
                        running: true,
                        drillId: 'watch-alert-timer',
                      });
                    }}
                    className="py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] font-bold transition cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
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
    </div>
  );
}
