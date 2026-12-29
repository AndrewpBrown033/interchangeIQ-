import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BookOpen,
  Bot,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Compass,
  FolderOpen,
  History,
  Landmark,
  LayoutDashboard,
  LayoutGrid,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  MoreHorizontal,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  Trophy,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  updateDoc,
} from 'firebase/firestore';

import { db } from './lib/firebase';
import { acceptInvite } from './lib/acceptInvite';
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
import { parseDrillList, sanitizeDrillList } from './utils/drillSerialization';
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
  acknowledgePendingWatchHeartRates,
  addWatchHeartRateListener,
  getPendingWatchHeartRates,
} from './utils/lockScreenTimer';
import { applyWatchHeartRateSummaryEventsToLogs } from './utils/heartRateSession';
import {
  AGE_GROUPS,
  APP_VERSION,
  DEFAULT_DRILLS,
  DEFAULT_GROWTH_RECORDS,
  DEFAULT_PLAYERS,
  DEMO_TEAM,
  DEMO_TEAM_ID,
  DEMO_TEAM_SAMPLE_GROWTH_RECORDS,
  DEMO_TEAM_SAMPLE_HISTORY,
  DEMO_TEAM_SAMPLE_LINEUP,
  DEMO_TEAM_SAMPLE_PLAYERS,
  DEMO_TEAM_SAMPLE_SAVED_LINEUPS,
  PLAYING_TEMPLATES,
  getDefaultTemplateForAgeGroup,
  normalizeLineup,
  normalizePlayers,
  sanitizeTeamPlansAndRotations,
} from './constants';
import type {
  ApiKeySettings,
  AuditLogEntry,
  Drill,
  GameHistory,
  GameInfo,
  LineupTemplate,
  NotificationSettings,
  Plan,
  Player,
  Rotation,
  Score,
  SkillAssessment,
  TeamProfile,
  TrainingSessionLog,
  TrainingState,
  UserProfile,
} from './types';

import LoginScreen from './components/LoginScreen';
import TimeoutScreen from './components/TimeoutScreen';
import SummaryScreen from './components/SummaryScreen';
import GameDayScreen from './components/GameDayScreen';
import RotationsScreen from './components/RotationsScreen';
import TeamScreen from './components/TeamScreen';
import PlayerDirectoryScreen from './components/PlayerDirectoryScreen';
import ScoringScreen from './components/ScoringScreen';
import HistoryScreen from './components/HistoryScreen';
import TrainingScreen from './components/TrainingScreen';
import PlayerGrowthScreen from './components/PlayerGrowthScreen';
import JuniorRulesScreen from './components/JuniorRulesScreen';
import JarvisScreen from './components/JarvisScreen';
import ChatChannelsView from './components/ChatChannelsView';
import AdminScreen from './components/AdminScreen';
import SettingsScreen from './components/SettingsScreen';
import ConfirmModal from './components/ConfirmModal';
import { FirebaseDebugModal } from './components/FirebaseDebug';
import { getAppDisplayName, getAppFlavor, isStandaloneFlavor } from './utils/appFlavor';
import { isIPhoneDevice } from './utils/deviceDetection';

interface AppProps {
  onSwitchApp?: (app: 'chooser' | 'app' | 'training') => void;
}

interface TeamDocumentData {
  players: Player[];
  lineup: Record<string, string>;
  savedLineups: LineupTemplate[];
  rotations: Rotation[];
  plans: Plan[];
  activePlanIds: string[];
  score: Score;
  gameInfo: GameInfo;
  history: GameHistory[];
  growthRecords: SkillAssessment[];
}

const createEmptyScore = (): Score => ({
  quarter: 1,
  home: {
    goals: 0,
    behinds: 0,
    quarters: [
      { g: 0, b: 0 },
      { g: 0, b: 0 },
      { g: 0, b: 0 },
      { g: 0, b: 0 },
    ],
  },
  away: {
    goals: 0,
    behinds: 0,
    quarters: [
      { g: 0, b: 0 },
      { g: 0, b: 0 },
      { g: 0, b: 0 },
      { g: 0, b: 0 },
    ],
  },
});

const createDefaultGameInfo = (teamName = 'Opposition'): GameInfo => ({
  team: teamName,
  opponent: teamName,
  round: 'Round 1',
  date: new Date().toISOString().split('T')[0],
  time: '10:00',
  ageGroup: '',
  playingTemplateId: '',
});

function createDefaultTeamData(teamId: string, teamProfile?: TeamProfile): TeamDocumentData {
  const isDemo = teamId === DEMO_TEAM_ID || teamProfile?.isDemo === true;
  if (isDemo) {
    const sanitized = sanitizeTeamPlansAndRotations(
      [{ id: `plan-${DEMO_TEAM_ID}-q1`, name: 'Q1 Rotation', teamId: DEMO_TEAM_ID }],
      [],
      DEMO_TEAM_SAMPLE_PLAYERS,
      DEMO_TEAM_ID
    );
    return {
      players: normalizePlayers(DEMO_TEAM_SAMPLE_PLAYERS),
      lineup: normalizeLineup(DEMO_TEAM_SAMPLE_LINEUP),
      savedLineups: DEMO_TEAM_SAMPLE_SAVED_LINEUPS,
      rotations: sanitized.rotations,
      plans: sanitized.plans,
      activePlanIds: sanitized.activePlanIds,
      score: createEmptyScore(),
      gameInfo: {
        ...createDefaultGameInfo('Northern Eagles'),
        round: 'Round 4',
        ageGroup: teamProfile?.ageGroup || 'Under 16',
        playingTemplateId: teamProfile?.defaultPlayingTemplateId || '18-a-side',
      },
      history: DEMO_TEAM_SAMPLE_HISTORY,
      growthRecords: DEMO_TEAM_SAMPLE_GROWTH_RECORDS,
    };
  }

  const seededPlayers = normalizePlayers(DEFAULT_PLAYERS).map((p) => ({
    ...p,
    teamIds: [teamId],
  }));
  const sanitized = sanitizeTeamPlansAndRotations(
    [{ id: `plan-${teamId}-q1`, name: 'Q1 Rotation', teamId }],
    [],
    seededPlayers,
    teamId
  );

  return {
    players: seededPlayers,
    lineup: {},
    savedLineups: [],
    rotations: sanitized.rotations,
    plans: sanitized.plans,
    activePlanIds: sanitized.activePlanIds,
    score: createEmptyScore(),
    gameInfo: {
      ...createDefaultGameInfo('Opposition'),
      ageGroup: teamProfile?.ageGroup || '',
      playingTemplateId:
        teamProfile?.defaultPlayingTemplateId ||
        (teamProfile?.ageGroup ? getDefaultTemplateForAgeGroup(teamProfile.ageGroup) : ''),
    },
    history: [],
    growthRecords: DEFAULT_GROWTH_RECORDS,
  };
}

function loadCachedTeamData(teamId: string, teamProfile?: TeamProfile): TeamDocumentData {
  const fallback = createDefaultTeamData(teamId, teamProfile);
  try {
    const raw = localStorage.getItem(`iiq_team_data_${teamId}`);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const players: Player[] = Array.isArray(parsed.players)
      ? normalizePlayers<Player>(parsed.players)
      : fallback.players;
    const sanitized = sanitizeTeamPlansAndRotations(
      parsed.plans,
      parsed.rotations,
      players,
      teamId
    );
    return {
      players,
      lineup: parsed.lineup ? normalizeLineup(parsed.lineup) : fallback.lineup,
      savedLineups: Array.isArray(parsed.savedLineups) ? parsed.savedLineups : fallback.savedLineups,
      rotations: sanitized.rotations,
      plans: sanitized.plans,
      activePlanIds:
        Array.isArray(parsed.activePlanIds) && parsed.activePlanIds.length > 0
          ? parsed.activePlanIds.filter((id: string) => sanitized.plans.some((p) => p.id === id))
          : sanitized.activePlanIds,
      score: parsed.score || fallback.score,
      gameInfo: parsed.gameInfo || fallback.gameInfo,
      history: Array.isArray(parsed.history) ? parsed.history : fallback.history,
      growthRecords: Array.isArray(parsed.growthRecords)
        ? parsed.growthRecords
        : fallback.growthRecords,
    };
  } catch {
    return fallback;
  }
}

function saveCachedTeamData(teamId: string, data: TeamDocumentData) {
  try {
    localStorage.setItem(`iiq_team_data_${teamId}`, JSON.stringify(data));
  } catch {
    // ignore storage quota failures
  }
}

function parseTeamDataFromDoc(
  teamId: string,
  docData: Record<string, any>,
  teamProfile?: TeamProfile
): TeamDocumentData {
  const fallback = loadCachedTeamData(teamId, teamProfile);
  const rawPlayers = Array.isArray(docData.players) && docData.players.length > 0
    ? docData.players
    : fallback.players;
  const players: Player[] = normalizePlayers<Player>(rawPlayers);
  const sanitized = sanitizeTeamPlansAndRotations(
    Array.isArray(docData.plans) ? docData.plans : fallback.plans,
    Array.isArray(docData.rotations) ? docData.rotations : fallback.rotations,
    players,
    teamId
  );

  return {
    players,
    lineup: docData.lineup ? normalizeLineup(docData.lineup) : fallback.lineup,
    savedLineups: Array.isArray(docData.savedLineups) ? docData.savedLineups : fallback.savedLineups,
    rotations: sanitized.rotations,
    plans: sanitized.plans,
    activePlanIds:
      Array.isArray(docData.activePlanIds) && docData.activePlanIds.length > 0
        ? docData.activePlanIds.filter((id: string) => sanitized.plans.some((p) => p.id === id))
        : sanitized.activePlanIds,
    score: docData.score || fallback.score,
    gameInfo: docData.gameInfo || fallback.gameInfo,
    history: Array.isArray(docData.history) ? docData.history : fallback.history,
    growthRecords: Array.isArray(docData.growthRecords)
      ? docData.growthRecords
      : fallback.growthRecords,
  };
}

interface NavItem {
  id: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  section: 'Match Day' | 'Squad & Growth' | 'Club & Tools';
  badge?: number;
}

export default function App({ onSwitchApp }: AppProps) {
  const appFlavor = getAppFlavor();
  const appDisplayName = getAppDisplayName(appFlavor);
  const standalone = isStandaloneFlavor(appFlavor);
  const effectiveSwitchApp = standalone ? undefined : onSwitchApp;

  // Authentication & Session State (verified Firebase Auth session only)
  const {
    currentUser,
    authReady,
    isAuthenticated,
    userName,
    userEmail,
    setUserName,
    completeLogin,
    logout,
  } = useAuthSession();
  const [isTimedOut, setIsTimedOut] = useState<boolean>(false);

  // Navigation & Layout State
  const [activeTab, setActiveTab] = useState<string>(() => {
    const saved = localStorage.getItem('iiq_active_tab');
    if (saved === 'gameday') return 'lineup';
    return saved || 'summary';
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(
    () => localStorage.getItem('iiq_sidebar_collapsed') === 'true'
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [mobileMenuSearch, setMobileMenuSearch] = useState<string>('');
  const [autoOpenScan, setAutoOpenScan] = useState<boolean>(false);
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const isIPhone = useMemo(() => isIPhoneDevice(), []);

  // Teams & Users State
  const [teams, setTeams] = useState<TeamProfile[]>(() => {
    try {
      const saved = localStorage.getItem('iiq_teams');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return [DEMO_TEAM];
  });
  const [activeTeamId, setActiveTeamId] = useState<string | null>(
    () => localStorage.getItem('iiq_active_team_id') || DEMO_TEAM_ID
  );
  const [pendingTeamSwitchId, setPendingTeamSwitchId] = useState<string | null>(null);

  const [users, setUsers] = useState<UserProfile[]>(() => {
    try {
      const saved = localStorage.getItem('iiq_users');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [usersSyncedFromCloud, setUsersSyncedFromCloud] = useState<boolean>(false);
  const [usersSnapshotHealthy, setUsersSnapshotHealthy] = useState<boolean>(false);
  const ownerSyncAttemptedUidRef = useRef<string | null>(null);
  const selfMigrationAttemptedUidRef = useRef<string | null>(null);

  // Active Team Operational Data
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const initialTeamId = activeTeamId || DEMO_TEAM_ID;
  const initialDataRef = useRef<TeamDocumentData | null>(null);
  if (!initialDataRef.current) {
    initialDataRef.current = loadCachedTeamData(initialTeamId);
  }

  const [players, setPlayers] = useState<Player[]>(initialDataRef.current.players);
  const [lineup, setLineup] = useState<Record<string, string>>(initialDataRef.current.lineup);
  const [savedLineups, setSavedLineups] = useState<LineupTemplate[]>(
    initialDataRef.current.savedLineups
  );
  const [rotations, setRotations] = useState<Rotation[]>(initialDataRef.current.rotations);
  const [plans, setPlans] = useState<Plan[]>(initialDataRef.current.plans);
  const [activePlanIds, setActivePlanIds] = useState<string[]>(
    initialDataRef.current.activePlanIds
  );
  const [score, setScore] = useState<Score>(initialDataRef.current.score);
  const [gameInfo, setGameInfo] = useState<GameInfo>(initialDataRef.current.gameInfo);
  const [history, setHistory] = useState<GameHistory[]>(initialDataRef.current.history);
  const [growthRecords, setGrowthRecords] = useState<SkillAssessment[]>(
    initialDataRef.current.growthRecords
  );

  // Drills, Live Training Logs & Training Planner State
  const [drills, setDrills] = useState<Drill[]>(() => loadInitialTeamDrills());
  const [trainingLogs, setTrainingLogs] = useState<TrainingSessionLog[]>(() =>
    loadLocalTrainingLogs(initialTeamId)
  );
  const upgradedFirestoreDrillsRef = useRef<Record<string, boolean>>({});

  const [trainingState, setTrainingState] = useState<TrainingState>(() =>
    loadSyncedTrainingState(drills)
  );

  // App Preferences, Keys, Notifications, Audit Logs, Debug
  const [apiKeys, setApiKeys] = useState<ApiKeySettings>(() => {
    try {
      const saved = localStorage.getItem('iiq_api_keys');
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return {
      anthropicApiKey: '',
      geminiApiKey: '',
      openrouterApiKey: '',
      claudeEnabled: true,
      geminiEnabled: true,
      openrouterEnabled: true,
    };
  });

  const [notificationSettings, setNotificationSettings] = useState<NotificationSettings>(() => {
    try {
      const saved = localStorage.getItem('iiq_notification_settings');
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return { emailEnabled: true, pulseEnabled: true, pushEnabled: false };
  });

  const [currentTheme, setCurrentTheme] = useState<string>(
    () => localStorage.getItem('iiq_theme') || 'default'
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(
    () => localStorage.getItem('iiq_sound_enabled') !== 'false'
  );
  const [soundVolume, setSoundVolume] = useState<number>(() => {
    const raw = parseFloat(localStorage.getItem('iiq_sound_volume') || '0.7');
    return isNaN(raw) ? 0.7 : raw;
  });
  const [soundTone, setSoundTone] = useState<string>(
    () => localStorage.getItem('iiq_sound_tone') || 'acoustic'
  );
  const [hapticEnabled, setHapticEnabled] = useState<boolean>(
    () => localStorage.getItem('iiq_haptic_enabled') !== 'false'
  );
  const [hapticPattern, setHapticPattern] = useState<string>(
    () => localStorage.getItem('iiq_haptic_pattern') || 'pulse'
  );

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() => {
    try {
      const saved = localStorage.getItem('iiq_audit_logs');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });

  const [isDebugEnabled, setIsDebugEnabled] = useState<boolean>(
    () => localStorage.getItem('iiq_debug_enabled') === 'true'
  );
  const [isDebugModalOpen, setIsDebugModalOpen] = useState<boolean>(false);

  // Modals State (Save Lineup, Load Lineup, New Game, Invite Acceptance)
  const [showSaveLineupModal, setShowSaveLineupModal] = useState<boolean>(false);
  const [saveLineupName, setSaveLineupName] = useState<string>('');
  const [showLoadLineupModal, setShowLoadLineupModal] = useState<boolean>(false);
  const [showNewGameModal, setShowNewGameModal] = useState<boolean>(false);
  const [newGameOpponent, setNewGameOpponent] = useState<string>('Opposition');
  const [newGameRound, setNewGameRound] = useState<string>('Round 1');
  const [newGameDate, setNewGameDate] = useState<string>(() =>
    new Date().toISOString().split('T')[0]
  );
  const [newGameTime, setNewGameTime] = useState<string>('10:00');
  const [newGameAgeGroup, setNewGameAgeGroup] = useState<string>('');
  const [newGameTemplateId, setNewGameTemplateId] = useState<string>('');
  const [newGameResetTimers, setNewGameResetTimers] = useState<boolean>(true);
  const [newGameClearLineup, setNewGameClearLineup] = useState<boolean>(false);

  // Invite Handling
  const [inviteCodeFromUrl, setInviteCodeFromUrl] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('invite');
    if (code) {
      sessionStorage.setItem('iiq_pending_invite_code', code);
      return code;
    }
    return sessionStorage.getItem('iiq_pending_invite_code');
  });
  const [inviteAcceptName, setInviteAcceptName] = useState<string>(userName || '');
  const [isAcceptingInvite, setIsAcceptingInvite] = useState<boolean>(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [dismissedInviteIds, setDismissedInviteIds] = useState<Record<string, boolean>>({});
  const [sharedDrillFocusId] = useState<string | null>(() => {
    try {
      return new URLSearchParams(window.location.search).get('sharedDrill');
    } catch {
      return null;
    }
  });

  // Keep refs of latest team state for partial Firestore writes & local timer ticks
  const teamDataRef = useRef<TeamDocumentData>({
    players,
    lineup,
    savedLineups,
    rotations,
    plans,
    activePlanIds,
    score,
    gameInfo,
    history,
    growthRecords,
  });
  useEffect(() => {
    teamDataRef.current = {
      players,
      lineup,
      savedLineups,
      rotations,
      plans,
      activePlanIds,
      score,
      gameInfo,
      history,
      growthRecords,
    };
  }, [
    players,
    lineup,
    savedLineups,
    rotations,
    plans,
    activePlanIds,
    score,
    gameInfo,
    history,
    growthRecords,
  ]);

  // Apply CSS Theme Attribute
  useEffect(() => {
    if (currentTheme && currentTheme !== 'default') {
      document.documentElement.setAttribute('data-theme', currentTheme);
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    try {
      localStorage.setItem('iiq_theme', currentTheme);
    } catch {
      // ignore
    }
  }, [currentTheme]);

  // Helper to append an audit log entry
  const appendAuditLog = useCallback(
    (action: string, actor?: string) => {
      setAuditLogs((prev) => {
        const next: AuditLogEntry[] = [
          { ts: Date.now(), user: actor || userName || userEmail || 'Coach', action },
          ...prev.slice(0, 199),
        ];
        try {
          localStorage.setItem('iiq_audit_logs', JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    },
    [userName, userEmail]
  );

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

  // Subscribe to Users collection in Firestore (only when authenticated)
  useEffect(() => {
    if (!isAuthenticated || !currentUser || currentUser.isAnonymous) {
      setUsersSnapshotHealthy(false);
      return;
    }
    let active = true;
    const unsub = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        if (!active) return;
        const list: ParsedUserRecord[] = [];
        let ownRawData: Record<string, unknown> | null = null;
        let ownParsed: ParsedUserRecord | null = null;
        snap.forEach((docSnap) => {
          const raw = docSnap.data() as Record<string, unknown>;
          const parsed = parseFirestoreUserDoc(docSnap.id, raw, 'Member');
          list.push(parsed);
          if (docSnap.id === currentUser.uid) {
            ownRawData = raw;
            ownParsed = parsed;
          }
        });
        setUsers(list);
        setUsersSyncedFromCloud(true);
        setUsersSnapshotHealthy(true);
        if (ownRawData && ownParsed) {
          const selfPatch = buildSelfMigrationPatch(
            { docId: currentUser.uid, raw: ownRawData, parsed: ownParsed },
            currentUser
          );
          if (selfPatch && selfMigrationAttemptedUidRef.current !== currentUser.uid) {
            selfMigrationAttemptedUidRef.current = currentUser.uid;
            updateDoc(doc(db, 'users', currentUser.uid), selfPatch).catch(() => {});
          }
        }
        try {
          localStorage.setItem('iiq_users', JSON.stringify(list));
        } catch {
          // ignore
        }
      },
      async (err) => {
        console.warn('Users snapshot warning:', err.message);
        try {
          const ownSnap = await getDoc(doc(db, 'users', currentUser.uid));
          if (!active) return;
          if (ownSnap.exists()) {
            const ownRecord = parseFirestoreUserDoc(
              ownSnap.id,
              ownSnap.data() as Record<string, unknown>,
              currentUser.displayName || 'Member'
            );
            setUsers((prev) => {
              const filtered = prev.filter((u) => u.uid !== ownRecord.uid);
              return [...filtered, ownRecord];
            });
            setUsersSnapshotHealthy(true);
          }
        } catch {
          // Keep usersSnapshotHealthy false so we never bootstrap Provisional on a failed read
        } finally {
          if (active) setUsersSyncedFromCloud(true);
        }
      }
    );
    return () => {
      active = false;
      unsub();
    };
  }, [isAuthenticated, currentUser]);

  // Current User Profile & Role Resolution (shared case-insensitive matcher across both portals)
  const currentUserProfile = useMemo<UserProfile | null>(() => {
    return resolveCurrentUserProfile(users as Array<UserProfile & { docId?: string }>, currentUser, userEmail);
  }, [users, currentUser, userEmail]);

  // Pending Invitation matching URL ?invite=CODE or any verified auth/provider email
  const pendingInvite = useMemo<UserProfile | null>(() => {
    return findPendingInviteForUser(
      users as Array<UserProfile & { docId?: string }>,
      currentUser,
      userEmail,
      inviteCodeFromUrl,
      dismissedInviteIds
    );
  }, [users, inviteCodeFromUrl, userEmail, currentUser, dismissedInviteIds]);

  // Bootstrap user profile doc on first cloud sign-in (or sync verified owner admin to Admin)
  useEffect(() => {
    if (!currentUser || currentUser.isAnonymous || !usersSnapshotHealthy) return;

    const ownerAdminPayload = buildOwnerAdminSyncPayload(
      users as Array<UserProfile & { docId?: string }>,
      currentUser,
      userName
    );
    if (ownerAdminPayload) {
      if (ownerSyncAttemptedUidRef.current !== currentUser.uid) {
        ownerSyncAttemptedUidRef.current = currentUser.uid;
        setDoc(doc(db, 'users', currentUser.uid), ownerAdminPayload, { merge: true }).catch(() => {
          // Rules may restrict until deployed; in-memory profile still resolves as Admin
        });
      }
      return;
    }

    if (currentUserProfile || pendingInvite) return;

    const emailLower = (currentUser.email || userEmail || '').trim().toLowerCase();
    if (!emailLower) return;

    const bootstrapDoc: UserProfile = {
      uid: currentUser.uid,
      email: emailLower,
      name: userName || currentUser.displayName || emailLower.split('@')[0],
      role: 'Provisional',
      teamIds: [],
      status: 'Active',
    };

    setDoc(doc(db, 'users', currentUser.uid), bootstrapDoc, { merge: true }).catch(() => {
      // Rules may restrict if already created or mismatch; safe to ignore
    });
  }, [currentUser, usersSnapshotHealthy, users, currentUserProfile, pendingInvite, userEmail, userName]);

  const effectiveRole = useMemo(() => {
    if (currentUserProfile?.role) return currentUserProfile.role;
    if (isAuthenticated && (!usersSnapshotHealthy || users.length === 0)) return 'Coach';
    return 'Provisional';
  }, [currentUserProfile, users.length, isAuthenticated, usersSnapshotHealthy]);

  const effectiveTeamIds = useMemo<string[]>(() => {
    if (isAdminRole(effectiveRole)) {
      const ids = new Set<string>(teams.map((t) => t.id));
      (currentUserProfile?.teamIds || []).forEach((id) => ids.add(id));
      ids.add(DEMO_TEAM_ID);
      return Array.from(ids);
    }
    if (currentUserProfile?.teamIds && currentUserProfile.teamIds.length > 0) {
      return currentUserProfile.teamIds;
    }
    return [DEMO_TEAM_ID];
  }, [effectiveRole, currentUserProfile, teams]);

  useEffect(() => {
    if (pendingInvite && !inviteAcceptName) {
      setInviteAcceptName(pendingInvite.name || userName || '');
    }
  }, [pendingInvite, userName, inviteAcceptName]);

  // Subscribe to Teams Collection in Firestore
  // Note: security rules restrict /teams/{teamId} reads to (teamId in myTeamIds() || isAdmin()),
  // so collection-wide onSnapshot succeeds for Admins, while non-admin users read per teamId.
  useEffect(() => {
    if (!isAuthenticated || !currentUser || currentUser.isAnonymous) return;

    if (effectiveRole === 'Admin') {
      const unsub = onSnapshot(
        collection(db, 'teams'),
        (snap) => {
          const list: TeamProfile[] = [];
          snap.forEach((docSnap) => {
            const data = docSnap.data();
            list.push({
              id: docSnap.id,
              name: data.name || docSnap.id,
              createdAt: data.createdAt || 0,
              showTraining: data.showTraining,
              showPlayerGrowth: data.showPlayerGrowth,
              showJarvis: data.showJarvis,
              isInactive: data.isInactive,
              isDemo: docSnap.id === DEMO_TEAM_ID ? true : data.isDemo,
              logoUrl: data.logoUrl,
              jumperUrl: data.jumperUrl,
              iconUrl: data.iconUrl,
              ageGroup: data.ageGroup,
              defaultPlayingTemplateId: data.defaultPlayingTemplateId,
              allowedPortals: data.allowedPortals,
            });
          });
          if (!list.some((t) => t.id === DEMO_TEAM_ID)) {
            list.push(DEMO_TEAM);
          }
          setTeams(list);
          try {
            localStorage.setItem('iiq_teams', JSON.stringify(list));
          } catch {
            // ignore
          }
        },
        (err) => {
          console.warn('Teams collection listener notice:', err.message);
        }
      );
      return () => unsub();
    }

    // Non-admin: listen individually to each assigned team doc
    const assignedIds = Array.from(new Set(currentUserProfile?.teamIds || []));
    if (assignedIds.length === 0) {
      setTeams((prev) => (prev.some((t) => t.id === DEMO_TEAM_ID) ? prev : [DEMO_TEAM]));
      return;
    }

    const teamMap = new Map<string, TeamProfile>();
    const unsubs = assignedIds.map((tid) =>
      onSnapshot(
        doc(db, 'teams', tid),
        (docSnap) => {
          if (docSnap.exists()) {
            const data = docSnap.data();
            teamMap.set(docSnap.id, {
              id: docSnap.id,
              name: data.name || docSnap.id,
              createdAt: data.createdAt || 0,
              showTraining: data.showTraining,
              showPlayerGrowth: data.showPlayerGrowth,
              showJarvis: data.showJarvis,
              isInactive: data.isInactive,
              isDemo: docSnap.id === DEMO_TEAM_ID ? true : data.isDemo,
              logoUrl: data.logoUrl,
              jumperUrl: data.jumperUrl,
              iconUrl: data.iconUrl,
              ageGroup: data.ageGroup,
              defaultPlayingTemplateId: data.defaultPlayingTemplateId,
              allowedPortals: data.allowedPortals,
            });
          } else if (tid === DEMO_TEAM_ID) {
            teamMap.set(DEMO_TEAM_ID, DEMO_TEAM);
          }
          const merged = Array.from(teamMap.values());
          setTeams(merged.length > 0 ? merged : [DEMO_TEAM]);
        },
        () => {
          // Ignore individual permission errors
        }
      )
    );

    return () => unsubs.forEach((u) => u());
  }, [currentUser, effectiveRole, currentUserProfile?.teamIds?.join(',')]);

  const visibleTeams = useMemo<TeamProfile[]>(() => {
    if (effectiveRole === 'Admin') {
      return teams.some((t) => t.id === DEMO_TEAM_ID) ? teams : [...teams, DEMO_TEAM];
    }
    const filtered = teams.filter((t) => effectiveTeamIds.includes(t.id));
    if (filtered.length > 0) return filtered;
    return [DEMO_TEAM];
  }, [teams, effectiveRole, effectiveTeamIds]);

  // Keep activeTeamId valid within visibleTeams once cloud users have synced
  useEffect(() => {
    if (!usersSyncedFromCloud) return;
    if (visibleTeams.length === 0) return;
    if (!activeTeamId || !visibleTeams.some((t) => t.id === activeTeamId)) {
      const preferred =
        visibleTeams.find((t) => !t.isInactive && !t.isDemo)?.id ||
        visibleTeams.find((t) => !t.isInactive)?.id ||
        visibleTeams[0].id;
      setActiveTeamId(preferred);
      localStorage.setItem('iiq_active_team_id', preferred);
    }
  }, [visibleTeams, activeTeamId, usersSyncedFromCloud]);

  const activeTeamProfile = useMemo<TeamProfile | undefined>(() => {
    return (
      visibleTeams.find((t) => t.id === activeTeamId) ||
      teams.find((t) => t.id === activeTeamId) ||
      visibleTeams[0]
    );
  }, [visibleTeams, teams, activeTeamId]);

  // Apply loaded TeamDocumentData into state
  const applyTeamDataToState = useCallback((data: TeamDocumentData) => {
    setPlayers(data.players);
    setLineup(data.lineup);
    setSavedLineups(data.savedLineups);
    setRotations(data.rotations);
    setPlans(data.plans);
    setActivePlanIds(data.activePlanIds);
    setScore(data.score);
    setGameInfo(data.gameInfo);
    setHistory(data.history);
    setGrowthRecords(data.growthRecords);
    setSelectedPlayerId(null);
  }, []);

  // Load & subscribe to the active team's Firestore document
  useEffect(() => {
    const tid = activeTeamId || DEMO_TEAM_ID;
    const teamProfile = teams.find((t) => t.id === tid);
    const localSnapshot = loadCachedTeamData(tid, teamProfile);
    applyTeamDataToState(localSnapshot);
    setTrainingLogs(loadLocalTrainingLogs(tid));

    if (!isAuthenticated || !currentUser || currentUser.isAnonymous) return;

    const canReadFromFirestore =
      effectiveRole === 'Admin' ||
      (currentUserProfile?.teamIds || []).includes(tid);
    if (!canReadFromFirestore) return;

    const unsub = onSnapshot(
      doc(db, 'teams', tid),
      (docSnap) => {
        if (docSnap.exists()) {
          const docData = docSnap.data();
          const parsed = parseTeamDataFromDoc(tid, docData, teamProfile);
          saveCachedTeamData(tid, parsed);
          applyTeamDataToState(parsed);

          if (Array.isArray(docData.trainingLogs)) {
            setTrainingLogs(docData.trainingLogs);
            saveLocalTrainingLogs(tid, docData.trainingLogs);
          }

          if (Array.isArray(docData.drills) && docData.drills.length > 0) {
            const { drills: resolvedDrills, upgraded } = resolveSynchronizedDrills(docData.drills);
            try {
              localStorage.setItem('iiq_drills', JSON.stringify(resolvedDrills));
              localStorage.setItem('iiq_drills_version', DRILL_LIBRARY_VERSION);
            } catch {
              // ignore
            }
            setDrills(resolvedDrills);
            setTrainingState((prev) => {
              const valid = new Set(resolvedDrills.map((d) => d.id));
              if (valid.has(prev.activeId)) return prev;
              return { ...prev, activeId: resolvedDrills[0]?.id || '' };
            });

            if (upgraded && !upgradedFirestoreDrillsRef.current[tid]) {
              upgradedFirestoreDrillsRef.current[tid] = true;
              setDoc(
                doc(db, 'teams', tid),
                { drills: sanitizeDrillList(resolvedDrills), updatedAt: Date.now() },
                { merge: true }
              ).catch(() => {});
            }
          }
        }
      },
      (err) => {
        console.warn(`Active team (${tid}) snapshot warning:`, err.message);
      }
    );

    return () => unsub();
  }, [activeTeamId, currentUser, effectiveRole, currentUserProfile?.teamIds?.join(','), applyTeamDataToState]);

  // Portal & Feature Access Control
  const { allowedPortals, canAccess, canUse } = usePortalAccess(
    currentUserProfile,
    activeTeamProfile
  );

  useEffect(() => {
    if (currentUserProfile) {
      try {
        localStorage.setItem('iiq_user_allowed_portals', JSON.stringify(allowedPortals));
      } catch {
        // ignore
      }
    }
  }, [currentUserProfile, allowedPortals]);

  // Unread Chat Count Listener (non-blocking)
  useEffect(() => {
    const tid = activeTeamId || DEMO_TEAM_ID;
    if (!currentUser || !tid || !canUse('chat')) {
      setUnreadChatCount(0);
      return;
    }

    const canReadPortal =
      effectiveRole === 'Admin' ||
      (currentUserProfile?.teamIds || []).includes(tid);
    if (!canReadPortal) {
      setUnreadChatCount(0);
      return;
    }

    const unsub = onSnapshot(
      collection(db, 'portalTeams', tid, 'channels'),
      (snap) => {
        let total = 0;
        snap.forEach((docSnap) => {
          const data = docSnap.data();
          if (typeof data.unreadCount === 'number') total += data.unreadCount;
        });
        setUnreadChatCount(total);
      },
      () => {
        setUnreadChatCount(0);
      }
    );
    return () => unsub();
  }, [currentUser, activeTeamId, effectiveRole, currentUserProfile?.teamIds?.join(','), canUse]);

  // Persist changes for the active team both locally and in Firestore
  const persistActiveTeamPatch = useCallback(
    (patch: Partial<TeamDocumentData> & { drills?: any }) => {
      const tid = activeTeamId || DEMO_TEAM_ID;
      const merged: TeamDocumentData = {
        ...teamDataRef.current,
        ...patch,
      };
      teamDataRef.current = merged;
      saveCachedTeamData(tid, merged);

      if (!currentUser) return;
      const canWriteTeam =
        effectiveRole === 'Admin' ||
        (currentUserProfile?.teamIds || []).includes(tid);
      if (!canWriteTeam) return;

      setDoc(
        doc(db, 'teams', tid),
        {
          ...patch,
          updatedAt: Date.now(),
        },
        { merge: true }
      ).catch((err) => {
        console.warn('Firestore team save warning:', err.message);
      });
    },
    [activeTeamId, currentUser, effectiveRole, currentUserProfile?.teamIds]
  );

  // Team State Updaters passed to Child Components
  const handleUpdatePlayersLocal = useCallback(
    (nextPlayers: Player[]) => {
      const norm = normalizePlayers(nextPlayers);
      setPlayers(norm);
      const tid = activeTeamId || DEMO_TEAM_ID;
      saveCachedTeamData(tid, { ...teamDataRef.current, players: norm });
    },
    [activeTeamId]
  );

  const handleUpdatePlayers = useCallback(
    (nextPlayers: Player[]) => {
      const norm = normalizePlayers(nextPlayers);
      setPlayers(norm);
      persistActiveTeamPatch({ players: norm });
    },
    [persistActiveTeamPatch]
  );

  const handleUpdateLineup = useCallback(
    (nextLineup: Record<string, string>) => {
      const norm = normalizeLineup(nextLineup);
      setLineup(norm);
      persistActiveTeamPatch({ lineup: norm });
    },
    [persistActiveTeamPatch]
  );

  const handleUpdateSavedLineups = useCallback(
    (nextSaved: LineupTemplate[]) => {
      setSavedLineups(nextSaved);
      persistActiveTeamPatch({ savedLineups: nextSaved });
    },
    [persistActiveTeamPatch]
  );

  const handleUpdateRotations = useCallback(
    (nextRotations: Rotation[]) => {
      const tid = activeTeamId || DEMO_TEAM_ID;
      const sanitized = sanitizeTeamPlansAndRotations(
        teamDataRef.current.plans,
        nextRotations,
        teamDataRef.current.players,
        tid
      );
      setRotations(sanitized.rotations);
      persistActiveTeamPatch({ rotations: sanitized.rotations });
    },
    [activeTeamId, persistActiveTeamPatch]
  );

  const handleUpdatePlans = useCallback(
    (nextPlans: Plan[]) => {
      const tid = activeTeamId || DEMO_TEAM_ID;
      const sanitized = sanitizeTeamPlansAndRotations(
        nextPlans,
        teamDataRef.current.rotations,
        teamDataRef.current.players,
        tid
      );
      setPlans(sanitized.plans);
      setActivePlanIds((prev) => {
        const filtered = prev.filter((id) => sanitized.plans.some((p) => p.id === id));
        return filtered.length > 0 ? filtered : sanitized.activePlanIds;
      });
      persistActiveTeamPatch({ plans: sanitized.plans });
    },
    [activeTeamId, persistActiveTeamPatch]
  );

  const handleTogglePlanRunning = useCallback(
    (planId: string) => {
      setActivePlanIds((prev) => {
        const next = prev.includes(planId)
          ? prev.filter((id) => id !== planId)
          : [...prev, planId];
        persistActiveTeamPatch({ activePlanIds: next });
        return next;
      });
    },
    [persistActiveTeamPatch]
  );

  const handleUpdateScore = useCallback(
    (nextScore: Score) => {
      setScore(nextScore);
      persistActiveTeamPatch({ score: nextScore });
    },
    [persistActiveTeamPatch]
  );

  const handleUpdateGameInfo = useCallback(
    (nextInfo: GameInfo) => {
      setGameInfo(nextInfo);
      persistActiveTeamPatch({ gameInfo: nextInfo });
    },
    [persistActiveTeamPatch]
  );

  const handleUpdateHistory = useCallback(
    (nextHistory: GameHistory[]) => {
      setHistory(nextHistory);
      persistActiveTeamPatch({ history: nextHistory });
    },
    [persistActiveTeamPatch]
  );

  const handleUpdateGrowthRecords = useCallback(
    (nextRecords: SkillAssessment[]) => {
      setGrowthRecords(nextRecords);
      persistActiveTeamPatch({ growthRecords: nextRecords });
    },
    [persistActiveTeamPatch]
  );

  const handleUpdateDrills = useCallback(
    (nextDrills: Drill[]) => {
      setDrills(nextDrills);
      try {
        localStorage.setItem('iiq_drills', JSON.stringify(nextDrills));
        localStorage.setItem('iiq_drills_version', DRILL_LIBRARY_VERSION);
      } catch {
        // ignore
      }
      persistActiveTeamPatch({ drills: sanitizeDrillList(nextDrills) });
    },
    [persistActiveTeamPatch]
  );

  const handleUpdateTrainingState = useCallback((nextState: TrainingState) => {
    setTrainingState(nextState);
    try {
      localStorage.setItem('iiq_training_state', JSON.stringify(nextState));
    } catch {
      // ignore
    }
  }, []);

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
      handleUpdateTrainingState({
        ...trainingState,
        view: openInRunning ? 'running' : 'viewer',
        activeId: fetched.id,
        step: 0,
      });
      setActiveTab('training');
    });
    return () => {
      cancelled = true;
    };
  }, [sharedDrillFocusId, currentUser?.uid, drills, handleUpdateDrills, handleUpdateTrainingState, trainingState]);

  const handleUpdateTrainingLogs = useCallback(
    (nextLogs: TrainingSessionLog[]) => {
      const tid = activeTeamId || DEMO_TEAM_ID;
      setTrainingLogs(nextLogs);
      saveLocalTrainingLogs(tid, nextLogs);
      if (!currentUser) return;
      const canWriteTeam =
        effectiveRole === 'Admin' ||
        (currentUserProfile?.teamIds || []).includes(tid);
      if (!canWriteTeam) return;
      setDoc(
        doc(db, 'teams', tid),
        { trainingLogs: nextLogs, updatedAt: Date.now() },
        { merge: true }
      ).catch((err) => {
        console.warn('Firestore training logs save warning:', err.message);
      });
    },
    [activeTeamId, currentUser, effectiveRole, currentUserProfile?.teamIds]
  );

  // App-root deferred Watch HR sync: drains saved offline Watch sessions as soon as the app opens or returns to foreground
  const trainingLogsRef = useRef<TrainingSessionLog[]>(trainingLogs);
  trainingLogsRef.current = trainingLogs;

  const activeTrainingPlanForWatch = useMemo(
    () =>
      trainingState.plans.find((p) => p.id === trainingState.activePlanId) ||
      trainingState.plans[0] ||
      null,
    [trainingState.plans, trainingState.activePlanId]
  );

  useEffect(() => {
    let cancelled = false;
    const resolveFallbackPlayer = (): Player | undefined => {
      let savedPlayerId = '';
      try {
        savedPlayerId = localStorage.getItem(`iiq_running_player_${activeTeamId || 'default'}`) || '';
      } catch {
        // ignore
      }
      return (
        (savedPlayerId ? players.find((p) => p.id === savedPlayerId) : undefined) ||
        (players.length === 1 ? players[0] : undefined)
      );
    };

    const drainRootWatchSessions = async () => {
      const pending = await getPendingWatchHeartRates();
      if (cancelled || pending.length === 0) return;

      const { nextLogs, savedSessionCount, acknowledgedSessionIds } =
        applyWatchHeartRateSummaryEventsToLogs({
          events: pending,
          trainingLogs: trainingLogsRef.current,
          players,
          fallbackPlayer: resolveFallbackPlayer(),
          teamId: activeTeamId || DEMO_TEAM_ID,
          teamName: activeTeamProfile?.name,
          coachName: userName,
          fallbackPlanId: activeTrainingPlanForWatch?.id,
          fallbackPlanName: activeTrainingPlanForWatch?.name,
        });

      if (savedSessionCount > 0 && nextLogs !== trainingLogsRef.current) {
        handleUpdateTrainingLogs(nextLogs);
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
      const { nextLogs, savedSessionCount, acknowledgedSessionIds } =
        applyWatchHeartRateSummaryEventsToLogs({
          events: [ev],
          trainingLogs: trainingLogsRef.current,
          players,
          fallbackPlayer: resolveFallbackPlayer(),
          teamId: activeTeamId || DEMO_TEAM_ID,
          teamName: activeTeamProfile?.name,
          coachName: userName,
          fallbackPlanId: activeTrainingPlanForWatch?.id,
          fallbackPlanName: activeTrainingPlanForWatch?.name,
        });

      if (savedSessionCount > 0 && nextLogs !== trainingLogsRef.current) {
        handleUpdateTrainingLogs(nextLogs);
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
  }, [
    activeTeamId,
    activeTeamProfile?.name,
    players,
    userName,
    activeTrainingPlanForWatch?.id,
    activeTrainingPlanForWatch?.name,
    handleUpdateTrainingLogs,
  ]);

  const handleSyncPlayerCombineFromTraining = useCallback(
    (payload: LiveCombineSyncPayload) => {
      const nextRecords = upsertLiveCombineAssessment(
        teamDataRef.current.growthRecords,
        teamDataRef.current.players,
        payload
      );
      handleUpdateGrowthRecords(nextRecords);
    },
    [handleUpdateGrowthRecords]
  );

  // Multi-team player alignment sync
  const handleSyncPlayerAcrossTeams = useCallback(
    async (player: Player, finalTeamIds: string[], previousTeamIds: string[] = []) => {
      const currentTid = activeTeamId || DEMO_TEAM_ID;
      const otherTargets = finalTeamIds.filter((id) => id !== currentTid);
      const removedTargets = previousTeamIds.filter(
        (id) => id !== currentTid && !finalTeamIds.includes(id)
      );

      for (const tid of otherTargets) {
        const cached = loadCachedTeamData(tid, teams.find((t) => t.id === tid));
        const exists = cached.players.some((p) => p.id === player.id);
        const nextList = exists
          ? cached.players.map((p) => (p.id === player.id ? { ...player, teamIds: finalTeamIds } : p))
          : [...cached.players, { ...player, teamIds: finalTeamIds }];
        saveCachedTeamData(tid, { ...cached, players: nextList });

        if (currentUser) {
          try {
            const snap = await getDoc(doc(db, 'teams', tid));
            const existingPlayers: Player[] = snap.exists() && Array.isArray(snap.data().players)
              ? snap.data().players
              : nextList;
            const updatedPlayers = existingPlayers.some((p) => p.id === player.id)
              ? existingPlayers.map((p) =>
                  p.id === player.id ? { ...player, teamIds: finalTeamIds } : p
                )
              : [...existingPlayers, { ...player, teamIds: finalTeamIds }];
            await setDoc(doc(db, 'teams', tid), { players: updatedPlayers }, { merge: true });
          } catch {
            // ignore if permissions restrict cross-team write
          }
        }
      }

      for (const tid of removedTargets) {
        const cached = loadCachedTeamData(tid, teams.find((t) => t.id === tid));
        const filtered = cached.players.filter((p) => p.id !== player.id);
        saveCachedTeamData(tid, { ...cached, players: filtered });

        if (currentUser) {
          try {
            const snap = await getDoc(doc(db, 'teams', tid));
            if (snap.exists() && Array.isArray(snap.data().players)) {
              const filteredCloud = snap
                .data()
                .players.filter((p: Player) => p.id !== player.id);
              await setDoc(doc(db, 'teams', tid), { players: filteredCloud }, { merge: true });
            }
          } catch {
            // ignore
          }
        }
      }
    },
    [activeTeamId, teams, currentUser]
  );

  // Subscribe helper for PlayerDirectoryScreen
  const subscribePlayersForTeam = useCallback(
    (teamId: string, onPlayers: (list: Player[]) => void) => {
      const teamProfile = teams.find((t) => t.id === teamId);
      onPlayers(loadCachedTeamData(teamId, teamProfile).players);

      if (!currentUser) return () => {};
      const canRead =
        effectiveRole === 'Admin' ||
        (currentUserProfile?.teamIds || []).includes(teamId);
      if (!canRead) return () => {};

      return onSnapshot(
        doc(db, 'teams', teamId),
        (docSnap) => {
          if (docSnap.exists() && Array.isArray(docSnap.data().players)) {
            onPlayers(normalizePlayers<Player>(docSnap.data().players));
          }
        },
        () => {
          // ignore permission errors on unsubscribed/restricted teams
        }
      );
    },
    [teams, currentUser, effectiveRole, currentUserProfile?.teamIds]
  );

  // Save Game / Complete Game Handlers
  const handleSaveGameToHistory = useCallback(() => {
    const slotByPlayerId = new Map<string, string>();
    Object.entries(teamDataRef.current.lineup || {}).forEach(([slot, pid]) => {
      if (pid) slotByPlayerId.set(pid, slot);
    });

    const entry: GameHistory = {
      id: `game-${Date.now()}`,
      team: teamDataRef.current.gameInfo.team || teamDataRef.current.gameInfo.opponent || 'Opposition',
      round: teamDataRef.current.gameInfo.round || 'Match',
      date: teamDataRef.current.gameInfo.date || new Date().toISOString().split('T')[0],
      score: JSON.parse(JSON.stringify(teamDataRef.current.score)),
      rotations: [...teamDataRef.current.rotations],
      lineup: { ...teamDataRef.current.lineup },
      players: teamDataRef.current.players
        .filter((p) => p.status === 'available' || p.active > 0 || p.bench > 0)
        .map((p) => ({
          id: p.id,
          name: p.name,
          nick: p.nick,
          number: p.number,
          active: p.active,
          bench: p.bench,
          slot: slotByPlayerId.get(p.id) || 'BENCH',
        })),
    };

    const nextHistory = [entry, ...teamDataRef.current.history];
    handleUpdateHistory(nextHistory);
    appendAuditLog(`Saved match report (${entry.round} vs ${entry.team})`);
  }, [handleUpdateHistory, appendAuditLog]);

  const handleCompleteGame = useCallback(() => {
    handleSaveGameToHistory();
    const resetPlayers = teamDataRef.current.players.map((p) => ({
      ...p,
      active: 0,
      bench: 0,
      slotTimes: {},
    }));
    const resetRotations = teamDataRef.current.rotations.map((r) => ({
      ...r,
      applied: false,
      status: 'scheduled' as const,
    }));
    const emptyScore = createEmptyScore();
    setPlayers(resetPlayers);
    setRotations(resetRotations);
    setScore(emptyScore);
    persistActiveTeamPatch({
      players: resetPlayers,
      rotations: resetRotations,
      score: emptyScore,
    });
    appendAuditLog('Completed match and archived game report to History');
  }, [handleSaveGameToHistory, persistActiveTeamPatch, appendAuditLog]);

  // Admin & Team CRUD Handlers
  const handleUpdateTeams = useCallback(
    (nextTeams: TeamProfile[]) => {
      setTeams(nextTeams);
      try {
        localStorage.setItem('iiq_teams', JSON.stringify(nextTeams));
      } catch {
        // ignore
      }

      if (!currentUser) return;
      nextTeams.forEach((team) => {
        if (team.id === DEMO_TEAM_ID && effectiveRole !== 'Admin') return;
        const canWrite =
          effectiveRole === 'Admin' ||
          (currentUserProfile?.teamIds || []).includes(team.id) ||
          !teams.some((existing) => existing.id === team.id);
        if (!canWrite) return;

        setDoc(
          doc(db, 'teams', team.id),
          {
            name: team.name,
            createdAt: team.createdAt || Date.now(),
            showTraining: team.showTraining !== false,
            showPlayerGrowth: team.showPlayerGrowth !== false,
            showJarvis: team.showJarvis !== false,
            isInactive: !!team.isInactive,
            isDemo: team.id === DEMO_TEAM_ID ? true : !!team.isDemo,
            logoUrl: team.logoUrl || '',
            jumperUrl: team.jumperUrl || '',
            iconUrl: team.iconUrl || '',
            ageGroup: team.ageGroup || '',
            defaultPlayingTemplateId: team.defaultPlayingTemplateId || '',
            ...(Array.isArray(team.allowedPortals) ? { allowedPortals: team.allowedPortals } : {}),
          },
          { merge: true }
        ).catch((err) => {
          console.warn(`Save team ${team.name} warning:`, err.message);
        });
      });
      appendAuditLog('Updated squad directory / club settings');
    },
    [currentUser, effectiveRole, currentUserProfile?.teamIds, teams, appendAuditLog]
  );

  const handleDeleteTeam = useCallback(
    (teamId: string) => {
      if (teamId === DEMO_TEAM_ID) return;
      const next = teams.filter((t) => t.id !== teamId);
      setTeams(next);
      try {
        localStorage.setItem('iiq_teams', JSON.stringify(next));
        localStorage.removeItem(`iiq_team_data_${teamId}`);
      } catch {
        // ignore
      }
      if (currentUser) {
        deleteDoc(doc(db, 'teams', teamId)).catch((err) => {
          console.warn('Delete team warning:', err.message);
        });
      }
      if (activeTeamId === teamId) {
        const fallbackId = next[0]?.id || DEMO_TEAM_ID;
        setActiveTeamId(fallbackId);
        localStorage.setItem('iiq_active_team_id', fallbackId);
      }
      appendAuditLog(`Deleted team (${teamId})`);
    },
    [teams, currentUser, activeTeamId, appendAuditLog]
  );

  const handleUpdateUsers = useCallback(
    (nextUsers: UserProfile[]) => {
      const prevMap = new Map(users.map((u) => [u.uid, u]));
      const nextMap = new Map(nextUsers.map((u) => [u.uid, u]));

      setUsers(nextUsers);
      try {
        localStorage.setItem('iiq_users', JSON.stringify(nextUsers));
      } catch {
        // ignore
      }

      if (!currentUser) return;

      // Write added/changed user docs
      nextUsers.forEach((u) => {
        const prev = prevMap.get(u.uid);
        if (!prev || JSON.stringify(prev) !== JSON.stringify(u)) {
          setDoc(doc(db, 'users', u.uid), u, { merge: true }).catch((err) => {
            console.warn(`Update user (${u.email}) warning:`, err.message);
          });
        }
      });

      // Delete removed user docs
      users.forEach((u) => {
        if (!nextMap.has(u.uid)) {
          deleteDoc(doc(db, 'users', u.uid)).catch((err) => {
            console.warn(`Delete user (${u.email}) warning:`, err.message);
          });
        }
      });

      appendAuditLog('Updated user roster / permissions');
    },
    [users, currentUser, appendAuditLog]
  );

  const handleForceSyncTeams = useCallback(async () => {
    try {
      const snap = await getDocs(collection(db, 'teams'));
      const synced: TeamProfile[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        synced.push({
          id: docSnap.id,
          name: d.name || docSnap.id,
          createdAt: d.createdAt || 0,
          showTraining: d.showTraining,
          showPlayerGrowth: d.showPlayerGrowth,
          showJarvis: d.showJarvis,
          isInactive: d.isInactive,
          isDemo: docSnap.id === DEMO_TEAM_ID ? true : d.isDemo,
          logoUrl: d.logoUrl,
          jumperUrl: d.jumperUrl,
          iconUrl: d.iconUrl,
          ageGroup: d.ageGroup,
          defaultPlayingTemplateId: d.defaultPlayingTemplateId,
          allowedPortals: d.allowedPortals,
        });
      });
      if (!synced.some((t) => t.id === DEMO_TEAM_ID)) synced.push(DEMO_TEAM);
      setTeams(synced);
      localStorage.setItem('iiq_teams', JSON.stringify(synced));
      return {
        success: true,
        teamCount: synced.length,
        message: `Synced ${synced.length} team(s) from Firestore.`,
      };
    } catch (err: any) {
      return {
        success: false,
        teamCount: teams.length,
        message: err.message || 'Could not query all teams from Firestore.',
      };
    }
  }, [teams.length]);

  const handlePerformLoginSync = useCallback(
    async (source?: string) => {
      const res = await handleForceSyncTeams();
      appendAuditLog(`Triggered cloud sync (${source || 'manual'})`);
      return res;
    },
    [handleForceSyncTeams, appendAuditLog]
  );

  // Settings & Preference Handlers
  const handleUpdateApiKeys = useCallback((nextKeys: ApiKeySettings) => {
    setApiKeys(nextKeys);
    try {
      localStorage.setItem('iiq_api_keys', JSON.stringify(nextKeys));
    } catch {
      // ignore
    }
  }, []);

  const handleUpdateNotificationSettings = useCallback((next: NotificationSettings) => {
    setNotificationSettings(next);
    try {
      localStorage.setItem('iiq_notification_settings', JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  const handleChangeTheme = useCallback(
    (themeId: string) => {
      setCurrentTheme(themeId);
      appendAuditLog(`Changed colour theme to ${themeId}`);
    },
    [appendAuditLog]
  );

  const handleChangeUserName = useCallback(
    (name: string) => {
      setUserName(name);
      try {
        localStorage.setItem('iiq_username', name);
      } catch {
        // ignore
      }
      if (currentUser && !currentUser.isAnonymous) {
        setDoc(doc(db, 'users', currentUser.uid), { name }, { merge: true }).catch(() => {});
      }
      appendAuditLog(`Updated display name to ${name}`);
    },
    [currentUser, appendAuditLog]
  );

  const handleChangeSoundEnabled = useCallback((enabled: boolean) => {
    setSoundEnabled(enabled);
    localStorage.setItem('iiq_sound_enabled', String(enabled));
  }, []);

  const handleChangeSoundVolume = useCallback((volume: number) => {
    setSoundVolume(volume);
    localStorage.setItem('iiq_sound_volume', String(volume));
  }, []);

  const handleChangeSoundTone = useCallback((tone: string) => {
    setSoundTone(tone);
    localStorage.setItem('iiq_sound_tone', tone);
  }, []);

  const handleChangeHapticEnabled = useCallback((enabled: boolean) => {
    setHapticEnabled(enabled);
    localStorage.setItem('iiq_haptic_enabled', String(enabled));
  }, []);

  const handleChangeHapticPattern = useCallback((pattern: string) => {
    setHapticPattern(pattern);
    localStorage.setItem('iiq_haptic_pattern', pattern);
  }, []);

  const handleToggleDebug = useCallback((enabled: boolean) => {
    setIsDebugEnabled(enabled);
    localStorage.setItem('iiq_debug_enabled', String(enabled));
  }, []);

  const handleExportData = useCallback(() => {
    const payload = {
      version: APP_VERSION,
      exportedAt: new Date().toISOString(),
      activeTeamId,
      teamName: activeTeamProfile?.name,
      data: teamDataRef.current,
      drills,
      trainingState,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `interchangeiq-${(activeTeamProfile?.name || 'backup').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    appendAuditLog('Exported JSON squad backup');
  }, [activeTeamId, activeTeamProfile?.name, drills, trainingState, appendAuditLog]);

  const handleImportData = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || '{}'));
          const payload = parsed.data || parsed;
          const tid = activeTeamId || DEMO_TEAM_ID;
          const nextPlayers: Player[] = Array.isArray(payload.players)
            ? normalizePlayers<Player>(payload.players)
            : teamDataRef.current.players;
          const sanitized = sanitizeTeamPlansAndRotations(
            payload.plans || teamDataRef.current.plans,
            payload.rotations || teamDataRef.current.rotations,
            nextPlayers,
            tid
          );
          const imported: TeamDocumentData = {
            players: nextPlayers,
            lineup: payload.lineup ? normalizeLineup(payload.lineup) : teamDataRef.current.lineup,
            savedLineups: Array.isArray(payload.savedLineups)
              ? payload.savedLineups
              : teamDataRef.current.savedLineups,
            rotations: sanitized.rotations,
            plans: sanitized.plans,
            activePlanIds: sanitized.activePlanIds,
            score: payload.score || teamDataRef.current.score,
            gameInfo: payload.gameInfo || teamDataRef.current.gameInfo,
            history: Array.isArray(payload.history) ? payload.history : teamDataRef.current.history,
            growthRecords: Array.isArray(payload.growthRecords)
              ? payload.growthRecords
              : teamDataRef.current.growthRecords,
          };
          applyTeamDataToState(imported);
          persistActiveTeamPatch(imported);
          if (Array.isArray(parsed.drills) && parsed.drills.length > 0) {
            handleUpdateDrills(parseDrillList(parsed.drills) as Drill[]);
          }
          appendAuditLog('Imported JSON squad backup');
        } catch (err) {
          console.error('Import JSON error:', err);
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    },
    [activeTeamId, applyTeamDataToState, persistActiveTeamPatch, handleUpdateDrills, appendAuditLog]
  );

  // Team Switching Handlers
  const handleSelectTeamImmediate = useCallback((teamId: string) => {
    setActiveTeamId(teamId);
    try {
      localStorage.setItem('iiq_active_team_id', teamId);
    } catch {
      // ignore
    }
  }, []);

  const handleRequestTeamSwitch = useCallback(
    (teamId: string) => {
      if (!teamId || teamId === activeTeamId) return;
      setPendingTeamSwitchId(teamId);
    },
    [activeTeamId]
  );

  const confirmTeamSwitch = useCallback(() => {
    if (!pendingTeamSwitchId) return;
    const targetName =
      teams.find((t) => t.id === pendingTeamSwitchId)?.name || pendingTeamSwitchId;
    handleSelectTeamImmediate(pendingTeamSwitchId);
    setPendingTeamSwitchId(null);
    setMobileMenuOpen(false);
    appendAuditLog(`Switched active squad to ${targetName}`);
  }, [pendingTeamSwitchId, teams, handleSelectTeamImmediate, appendAuditLog]);

  // Tab Navigation (normalizes 'gameday' alias -> 'lineup')
  const handleSelectTab = useCallback((tabId: string) => {
    const normalized = tabId === 'gameday' ? 'lineup' : tabId;
    setActiveTab(normalized);
    try {
      localStorage.setItem('iiq_active_tab', normalized);
    } catch {
      // ignore
    }
    setMobileMenuOpen(false);
  }, []);

  // Auth Actions
  const handleLoginSuccess = useCallback(
    (name: string, email: string) => {
      const ok = completeLogin(name, email);
      if (ok) {
        setIsTimedOut(false);
        appendAuditLog('Signed in to InterchangeIQ', name);
      }
    },
    [completeLogin, appendAuditLog]
  );

  const handleLogout = useCallback(async () => {
    setIsTimedOut(false);
    setMobileMenuOpen(false);
    await logout();
  }, [logout]);

  const handleTimeoutSignInAgain = useCallback(() => {
    setIsTimedOut(false);
    handleLogout();
  }, [handleLogout]);

  // Accept Invite Handler (calls server-side Cloud Function POST /api/accept-invite)
  const handleAcceptInviteConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingInvite) return;
    if (!inviteAcceptName.trim()) {
      setInviteError('Please enter your display name.');
      return;
    }

    setInviteError(null);
    setIsAcceptingInvite(true);
    try {
      const result = await acceptInvite({
        inviteId: pendingInvite.uid,
        name: inviteAcceptName.trim(),
      });
      setUserName(result.name);
      localStorage.setItem('iiq_username', result.name);
      if (result.teamIds && result.teamIds.length > 0) {
        const firstReal = result.teamIds.find((id) => id !== DEMO_TEAM_ID) || result.teamIds[0];
        handleSelectTeamImmediate(firstReal);
      }
      sessionStorage.removeItem('iiq_pending_invite_code');
      setInviteCodeFromUrl(null);
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('invite');
        window.history.replaceState({}, '', url.pathname + url.search);
      } catch {
        // ignore
      }
      appendAuditLog(`Accepted team invitation as ${result.role}`, result.name);
    } catch (err: any) {
      setInviteError(err.message || 'Could not accept invitation. Please try again.');
    } finally {
      setIsAcceptingInvite(false);
    }
  };

  // Modal Handlers (Save Lineup / Load Lineup / New Game)
  const handleConfirmSaveLineup = (e: React.FormEvent) => {
    e.preventDefault();
    const name = saveLineupName.trim() || `${gameInfo.round || 'Match'} Lineup`;
    const newTemplate: LineupTemplate = {
      id: `lineup-${Date.now()}`,
      name,
      slots: { ...lineup },
    };
    handleUpdateSavedLineups([newTemplate, ...savedLineups]);
    setSaveLineupName('');
    setShowSaveLineupModal(false);
    appendAuditLog(`Saved lineup template "${name}"`);
  };

  const handleConfirmNewGame = (e: React.FormEvent) => {
    e.preventDefault();
    const opp = newGameOpponent.trim() || 'Opposition';
    const nextInfo: GameInfo = {
      ...gameInfo,
      team: opp,
      opponent: opp,
      round: newGameRound.trim() || 'Round 1',
      date: newGameDate || new Date().toISOString().split('T')[0],
      time: newGameTime || '10:00',
      ageGroup: newGameAgeGroup || gameInfo.ageGroup,
      playingTemplateId: newGameTemplateId || gameInfo.playingTemplateId,
    };

    const nextScore = newGameResetTimers ? createEmptyScore() : score;
    const nextPlayers = newGameResetTimers
      ? players.map((p) => ({ ...p, active: 0, bench: 0, slotTimes: {} }))
      : players;
    const nextLineup = newGameClearLineup ? {} : lineup;
    const nextRotations = newGameResetTimers
      ? rotations.map((r) => ({ ...r, applied: false, status: 'scheduled' as const }))
      : rotations;

    setGameInfo(nextInfo);
    setScore(nextScore);
    setPlayers(nextPlayers);
    setLineup(nextLineup);
    setRotations(nextRotations);
    persistActiveTeamPatch({
      gameInfo: nextInfo,
      score: nextScore,
      players: nextPlayers,
      lineup: nextLineup,
      rotations: nextRotations,
    });
    setShowNewGameModal(false);
    handleSelectTab('lineup');
    appendAuditLog(`Started new game setup (${nextInfo.round} vs ${opp})`);
  };

  // Pre-populate New Game form when opening
  useEffect(() => {
    if (showNewGameModal) {
      setNewGameOpponent(gameInfo.team || gameInfo.opponent || 'Opposition');
      setNewGameRound(gameInfo.round || 'Round 1');
      setNewGameDate(gameInfo.date || new Date().toISOString().split('T')[0]);
      setNewGameTime(gameInfo.time || '10:00');
      setNewGameAgeGroup(gameInfo.ageGroup || activeTeamProfile?.ageGroup || '');
      setNewGameTemplateId(
        gameInfo.playingTemplateId || activeTeamProfile?.defaultPlayingTemplateId || ''
      );
    }
  }, [showNewGameModal, gameInfo, activeTeamProfile]);

  // Sidebar Navigation Items filtered by Role & Feature Access
  const navItems = useMemo<NavItem[]>(() => {
    const isAdminOrCoach =
      effectiveRole === 'Admin' ||
      effectiveRole === 'Coach' ||
      effectiveRole === 'Head Coach' ||
      effectiveRole === 'Assistant Coach' ||
      effectiveRole === 'Manager';

    const items: NavItem[] = [
      { id: 'summary', label: 'Dashboard Summary', shortLabel: 'Summary', icon: LayoutDashboard, section: 'Match Day' },
      { id: 'lineup', label: 'Game Day Field', shortLabel: 'Game Day', icon: Play, section: 'Match Day' },
      { id: 'rotations', label: 'Rotations & Plans', shortLabel: 'Rotations', icon: RefreshCw, section: 'Match Day' },
      { id: 'scoring', label: 'Match Scoring', shortLabel: 'Scoring', icon: Trophy, section: 'Match Day' },
      { id: 'team', label: 'Team Roster & Squad', shortLabel: 'Squad', icon: Users, section: 'Squad & Growth' },
      { id: 'directory', label: 'Player Lookup', shortLabel: 'Lookup', icon: Search, section: 'Squad & Growth' },
      ...(canUse('growth')
        ? [{ id: 'growth', label: 'Player Growth', shortLabel: 'Growth', icon: TrendingUp, section: 'Squad & Growth' as const }]
        : []),
      ...(canUse('training')
        ? [{ id: 'training', label: 'Training & Drills', shortLabel: 'Training', icon: BookOpen, section: 'Squad & Growth' as const }]
        : []),
      { id: 'history', label: 'Game History', shortLabel: 'History', icon: History, section: 'Club & Tools' },
      { id: 'rules', label: 'Junior AFL Rules', shortLabel: 'Rules', icon: ShieldCheck, section: 'Club & Tools' },
      ...(canUse('chat')
        ? [{ id: 'chat', label: 'Team Chat', shortLabel: 'Chat', icon: MessageSquare, section: 'Club & Tools' as const, badge: unreadChatCount }]
        : []),
      ...(canUse('jarvis')
        ? [{ id: 'jarvis', label: 'Jarvis Tactical AI', shortLabel: 'Jarvis', icon: Bot, section: 'Club & Tools' as const }]
        : []),
      ...(isAdminOrCoach
        ? [{ id: 'admin', label: 'Club Admin & Roles', shortLabel: 'Admin', icon: Shield, section: 'Club & Tools' as const }]
        : []),
      { id: 'settings', label: 'App Settings', shortLabel: 'Settings', icon: Settings, section: 'Club & Tools' },
    ];
    return items;
  }, [effectiveRole, canUse, canAccess, unreadChatCount]);

  // Keep activeTab valid if a feature is toggled off
  useEffect(() => {
    if (navItems.length > 0 && !navItems.some((item) => item.id === activeTab)) {
      setActiveTab(navItems[0].id);
    }
  }, [navItems, activeTab]);

  const filteredMobileNavItems = useMemo(() => {
    const q = mobileMenuSearch.trim().toLowerCase();
    if (!q) return navItems;
    return navItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.shortLabel.toLowerCase().includes(q) ||
        item.section.toLowerCase().includes(q)
    );
  }, [navItems, mobileMenuSearch]);

  const currentNavItem = navItems.find((n) => n.id === activeTab) || navItems[0];

  const mobilePrimaryTabIds = ['summary', 'lineup', 'rotations', 'team'];
  const activeSecondaryTab = !mobilePrimaryTabIds.includes(activeTab) ? currentNavItem : null;

  // Render Auth Loading / Unauthenticated / Timeout States
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm px-6 py-5 flex items-center gap-3 text-slate-700">
          <ShieldCheck className="w-5 h-5 text-blue-600 animate-pulse" />
          <span className="text-xs font-extrabold tracking-wide">Verifying session...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <LoginScreen
        onLoginSuccess={handleLoginSuccess}
        defaultUserName={userName}
        isDebugEnabled={isDebugEnabled}
        portal="gameday"
        onBackToChooser={effectiveSwitchApp ? () => effectiveSwitchApp('chooser') : undefined}
      />
    );
  }

  if (isTimedOut) {
    return (
      <TimeoutScreen
        onSignInAgain={handleTimeoutSignInAgain}
        onBiometricUnlock={() => setIsTimedOut(false)}
        isDebugEnabled={isDebugEnabled}
        userName={userName}
        portal="gameday"
      />
    );
  }

  // Restricted Portal View (e.g., Provisional/Players/Parents restricted from Game Management)
  // Wait for cloud profile sync and allow pending invite acceptance before restricting.
  if (usersSnapshotHealthy && !pendingInvite && !canAccess('app')) {
    const signedInEmail = (userEmail || currentUser?.email || '').trim();
    return (
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-[var(--line)] shadow-xl p-6 sm:p-8 text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
            <Lock className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-black text-[var(--navy)]">Game Management Restricted</h2>
            <p className="text-xs text-[var(--muted)] font-semibold leading-relaxed">
              Your account ({effectiveRole}) does not currently have access to the match-day coaching console.
            </p>
            {signedInEmail && (
              <p className="text-xs text-slate-600 font-bold bg-slate-50 border border-slate-200 rounded-xl py-2 px-3 break-all">
                Signed in as: {signedInEmail}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-2.5">
            {canAccess('training') && effectiveSwitchApp && (
              <button
                onClick={() => effectiveSwitchApp('training')}
                className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black shadow-sm cursor-pointer transition"
              >
                Open Training Planner
              </button>
            )}
            {effectiveSwitchApp && (
              <button
                onClick={() => effectiveSwitchApp('chooser')}
                className="w-full py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold cursor-pointer transition"
              >
                Switch App Portal
              </button>
            )}
            <button
              onClick={handleLogout}
              className="w-full py-2 text-xs font-bold text-red-600 hover:underline cursor-pointer"
            >
              Sign Out / Switch Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  const navSections: ('Match Day' | 'Squad & Growth' | 'Club & Tools')[] = [
    'Match Day',
    'Squad & Growth',
    'Club & Tools',
  ];

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)] flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-white border-r border-[var(--line)] sticky top-0 h-screen transition-all duration-200 ios-sidebar z-30 ${
          sidebarCollapsed ? 'w-20' : 'w-64'
        }`}
      >
        {/* Brand Header */}
        <div className="px-4 pt-4 pb-3 border-b border-[var(--line)] flex items-center justify-between gap-2 shrink-0">
          {!sidebarCollapsed && (
            effectiveSwitchApp ? (
              <button
                type="button"
                onClick={() => effectiveSwitchApp('chooser')}
                className="flex items-center gap-2.5 text-left group cursor-pointer min-w-0"
                title="Back to InterchangeIQ App Chooser"
              >
                <div className="w-9 h-9 rounded-xl bg-[var(--navy)] text-white flex items-center justify-center shadow-sm shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-black text-[var(--navy)] tracking-tight truncate group-hover:text-[var(--blue)] transition-colors">
                    {appDisplayName}
                  </div>
                  <div className="text-[10px] font-bold text-[var(--muted)] uppercase tracking-wider">
                    Match Operations {APP_VERSION}
                  </div>
                </div>
              </button>
            ) : (
              <div className="flex items-center gap-2.5 text-left min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[var(--navy)] text-white flex items-center justify-center shadow-sm shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-black text-[var(--navy)] tracking-tight truncate">
                    {appDisplayName}
                  </div>
                  <div className="text-[10px] font-bold text-[var(--muted)] uppercase tracking-wider">
                    Match Operations {APP_VERSION}
                  </div>
                </div>
              </div>
            )
          )}
          <button
            type="button"
            onClick={() => {
              const next = !sidebarCollapsed;
              setSidebarCollapsed(next);
              localStorage.setItem('iiq_sidebar_collapsed', String(next));
            }}
            className="p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer mx-auto lg:mx-0"
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {/* Active Squad Selector (Desktop) */}
        {!sidebarCollapsed && (
          <div className="px-3 py-3 border-b border-[var(--line)] shrink-0 space-y-2">
            <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 px-1 block">
              Active Squad
            </label>
            <div className="relative">
              <select
                value={activeTeamId || ''}
                onChange={(e) => handleRequestTeamSwitch(e.target.value)}
                className="w-full appearance-none bg-slate-50 hover:bg-slate-100 border border-[var(--line)] rounded-xl pl-3 pr-8 py-2 text-xs font-extrabold text-[var(--navy)] focus:outline-none focus:border-[var(--blue)] cursor-pointer transition"
              >
                {visibleTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                    {t.isDemo ? ' (Demo)' : t.isInactive ? ' (Archived)' : ''}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            {effectiveSwitchApp && canAccess('training') && (
              <div className="grid grid-cols-1 gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => effectiveSwitchApp('training')}
                  className="px-2 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200/80 text-[11px] font-extrabold flex items-center justify-center gap-1 cursor-pointer transition"
                >
                  <Compass className="w-3 h-3" />
                  <span>Training Studio</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Scrollable Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
          {navSections.map((section) => {
            const sectionItems = navItems.filter((item) => item.section === section);
            if (sectionItems.length === 0) return null;
            return (
              <div key={section} className="space-y-1">
                {!sidebarCollapsed && (
                  <div className="px-2.5 pb-1 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                    {section}
                  </div>
                )}
                {sectionItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectTab(item.id)}
                      title={sidebarCollapsed ? item.label : undefined}
                      className={`w-full flex items-center ${
                        sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-3'
                      } py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                        isActive
                          ? 'bg-[var(--navy)] text-white shadow-sm'
                          : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {!sidebarCollapsed && item.badge && item.badge > 0 ? (
                        <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-black">
                          {item.badge}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {/* Pinned Desktop Footer User Card */}
        <div className="p-3 border-t border-[var(--line)] shrink-0">
          {!sidebarCollapsed ? (
            <div className="flex items-center justify-between gap-2 bg-gray-50 border border-[var(--line)] rounded-xl p-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[var(--blue)] text-white flex items-center justify-center text-xs font-black shrink-0">
                  {(userName || 'CO').slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-[var(--navy)] truncate">{userName}</div>
                  <div className="text-[10px] font-bold text-[var(--muted)] truncate">{effectiveRole}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign Out"
                className="p-1.5 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer transition"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleLogout}
              title="Sign Out"
              className="w-full p-2 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-xl flex justify-center cursor-pointer transition"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </aside>

      {/* Mobile / Tablet Sticky Header (< lg) — Hidden when MobileGameDaySession provides its own live match header */}
      {!(isIPhone && activeTab === 'lineup') && (
        <header className="lg:hidden sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 ios-header px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="tap-target p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 flex items-center justify-center relative cursor-pointer transition"
            >
              <Menu className="w-5 h-5" />
              {unreadChatCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-red-500" />
              )}
            </button>

            <div className="min-w-0">
              <div className="text-xs font-black text-slate-900 truncate flex items-center gap-1.5">
                <span>{currentNavItem?.shortLabel || appDisplayName}</span>
                <span className="text-[10px] font-bold text-slate-400">·</span>
                <span className="text-[11px] font-bold text-blue-600 truncate">
                  {activeTeamProfile?.name || 'Squad'}
                </span>
              </div>
              <div className="text-[10px] font-semibold text-slate-500 truncate">
                {gameInfo.round || 'Match Day'} vs {gameInfo.opponent || gameInfo.team || 'Opposition'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="min-h-[40px] px-3 rounded-xl bg-slate-900 text-white text-xs font-extrabold flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
          >
            <span>Menu</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        </header>
      )}

      {/* Mobile Slide-Out Drawer (100dvh, Pinned Header & Footer, Smoothly Scrollable Menu) */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-80 max-w-[86vw] h-[100dvh] bg-white border-r border-[var(--line)] shadow-2xl flex flex-col">
            {/* Pinned Drawer Header & Search */}
            <div className="p-4 pt-[max(1rem,env(safe-area-inset-top))] border-b border-[var(--line)] space-y-3 shrink-0 bg-white">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[var(--navy)] text-white flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-black text-[var(--navy)] truncate">{appDisplayName}</div>
                    <div className="text-[10px] font-bold text-[var(--muted)] uppercase">
                      Quick Navigation
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="tap-target p-2 rounded-xl text-gray-500 hover:bg-gray-100 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Mobile Menu Filter Search */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={mobileMenuSearch}
                  onChange={(e) => setMobileMenuSearch(e.target.value)}
                  placeholder="Jump to screen..."
                  className="w-full pl-8 pr-8 py-2 bg-gray-50 border border-[var(--line)] rounded-xl text-xs font-semibold text-[var(--ink)] focus:outline-none focus:border-[var(--blue)]"
                />
                {mobileMenuSearch && (
                  <button
                    type="button"
                    onClick={() => setMobileMenuSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Active Team Switcher */}
              <div className="relative">
                <select
                  value={activeTeamId || ''}
                  onChange={(e) => handleRequestTeamSwitch(e.target.value)}
                  className="w-full appearance-none bg-gray-50 border border-[var(--line)] rounded-xl pl-3 pr-8 py-2 text-xs font-extrabold text-[var(--navy)] focus:outline-none focus:border-[var(--blue)]"
                >
                  {visibleTeams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                      {t.isDemo ? ' (Demo)' : t.isInactive ? ' (Archived)' : ''}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-gray-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* Scrollable Middle Navigation Region */}
            <div
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-3 space-y-4"
              style={{ WebkitOverflowScrolling: 'touch' }}
            >
              {navSections.map((section) => {
                const sectionItems = filteredMobileNavItems.filter((item) => item.section === section);
                if (sectionItems.length === 0) return null;
                return (
                  <div key={section} className="space-y-1">
                    <div className="px-2.5 pb-1 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                      {section}
                    </div>
                    {sectionItems.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectTab(item.id)}
                          className={`w-full flex items-center justify-between px-3 py-3 rounded-xl text-xs font-bold transition cursor-pointer ${
                            isActive
                              ? 'bg-[var(--navy)] text-white shadow-sm'
                              : 'text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <span className="flex items-center gap-3">
                            <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                            <span>{item.label}</span>
                          </span>
                          {item.badge && item.badge > 0 ? (
                            <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-black">
                              {item.badge}
                            </span>
                          ) : (
                            isActive && <Check className="w-4 h-4 text-white" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}

              {filteredMobileNavItems.length === 0 && (
                <div className="text-center py-6 text-xs text-slate-600 font-semibold">
                  No screens match "{mobileMenuSearch}".
                </div>
              )}

              {effectiveSwitchApp && (
                <div className="pt-2 border-t border-[var(--line)] space-y-1.5">
                  <div className="px-2.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                    Switch Workspace
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {canAccess('training') && (
                      <button
                        type="button"
                        onClick={() => {
                          setMobileMenuOpen(false);
                          effectiveSwitchApp('training');
                        }}
                        className="w-full px-3 py-2.5 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200/70 text-xs font-black flex items-center gap-2 cursor-pointer"
                      >
                        <Compass className="w-4 h-4" />
                        <span>Open Training Planner Studio</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        effectiveSwitchApp('chooser');
                      }}
                      className="w-full px-3 py-2.5 rounded-xl bg-gray-100 text-gray-700 text-xs font-bold flex items-center gap-2 cursor-pointer"
                    >
                      <LayoutGrid className="w-4 h-4" />
                      <span>All InterchangeIQ Apps</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Pinned Drawer Footer */}
            <div className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-[var(--line)] bg-gray-50 shrink-0 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[var(--blue)] text-white flex items-center justify-center text-xs font-black shrink-0">
                  {(userName || 'CO').slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-[var(--navy)] truncate">{userName}</div>
                  <div className="text-[10px] font-bold text-[var(--muted)] truncate">{effectiveRole}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="px-3 py-2 rounded-xl bg-white border border-gray-200 text-red-600 text-xs font-black flex items-center gap-1.5 shadow-2xs cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <main
        className={`flex-1 min-w-0 ${
          isIPhone && activeTab === 'lineup'
            ? 'p-0 pb-0'
            : 'p-3 sm:p-5 lg:p-6 pb-24 lg:pb-8 ios-main'
        }`}
      >
        <div className={isIPhone && activeTab === 'lineup' ? 'w-full' : 'max-w-7xl mx-auto'}>
          {activeTab === 'summary' && (
            <SummaryScreen
              players={players}
              gameInfo={gameInfo}
              score={score}
              lineup={lineup}
              rotations={rotations}
              historyCount={history.length}
              cloudRoom={activeTeamProfile?.name || 'Demo Team'}
              userName={userName}
              role={effectiveRole}
              email={userEmail}
              onNavigate={handleSelectTab}
              onStartNewGame={() => setShowNewGameModal(true)}
              teams={visibleTeams}
              activeTeamId={activeTeamId}
              activeTeamProfile={activeTeamProfile}
              onSelectTeam={handleRequestTeamSwitch}
              isTrainingEnabled={canUse('training')}
              isGrowthEnabled={canUse('growth')}
              isJarvisEnabled={canUse('jarvis')}
              isIPhone={isIPhone}
            />
          )}

          {activeTab === 'lineup' && (
            <GameDayScreen
              players={players}
              onUpdatePlayers={handleUpdatePlayers}
              onUpdatePlayersLocal={handleUpdatePlayersLocal}
              lineup={lineup}
              onUpdateLineup={handleUpdateLineup}
              apiKeys={apiKeys}
              onUpdateApiKeys={handleUpdateApiKeys}
              isDebugEnabled={isDebugEnabled}
              score={score}
              onUpdateScore={handleUpdateScore}
              gameInfo={gameInfo}
              onUpdateGameInfo={handleUpdateGameInfo}
              rotations={rotations}
              onUpdateRotations={handleUpdateRotations}
              plans={plans}
              onUpdatePlans={handleUpdatePlans}
              activePlanIds={activePlanIds}
              onTogglePlanRunning={handleTogglePlanRunning}
              onCompleteGame={handleCompleteGame}
              onSaveGameToHistory={handleSaveGameToHistory}
              onOpenLoadLineup={() => setShowLoadLineupModal(true)}
              onOpenNewGame={() => setShowNewGameModal(true)}
              onSaveLineup={() => {
                setSaveLineupName(`${gameInfo.round || 'Match'} Lineup`);
                setShowSaveLineupModal(true);
              }}
              onSelectPlayerId={setSelectedPlayerId}
              onNavigate={handleSelectTab}
              soundEnabled={soundEnabled}
              soundVolume={soundVolume}
              soundTone={soundTone}
              hapticEnabled={hapticEnabled}
              hapticPattern={hapticPattern}
              activeTeamProfile={activeTeamProfile}
              teams={visibleTeams}
              activeTeamId={activeTeamId}
              autoOpenScan={autoOpenScan}
              onClearAutoOpenScan={() => setAutoOpenScan(false)}
            />
          )}

          {activeTab === 'rotations' && (
            <RotationsScreen
              players={players}
              rotations={rotations}
              onUpdateRotations={handleUpdateRotations}
              plans={plans}
              onUpdatePlans={handleUpdatePlans}
              activePlanIds={activePlanIds}
              onTogglePlanRunning={handleTogglePlanRunning}
              lineup={lineup}
              onUpdateLineup={handleUpdateLineup}
              onNavigate={handleSelectTab}
              teams={visibleTeams}
              activeTeamId={activeTeamId}
              onSelectTeam={handleRequestTeamSwitch}
            />
          )}

          {activeTab === 'scoring' && (
            <ScoringScreen
              score={score}
              onUpdateScore={handleUpdateScore}
              gameInfo={gameInfo}
              onUpdateGameInfo={handleUpdateGameInfo}
            />
          )}

          {activeTab === 'team' && (
            <TeamScreen
              players={players}
              onUpdatePlayers={handleUpdatePlayers}
              selectedPlayerId={selectedPlayerId}
              onSelectPlayerId={setSelectedPlayerId}
              lineup={lineup}
              onUpdateLineup={handleUpdateLineup}
              savedLineups={savedLineups}
              history={history}
              growthRecords={growthRecords}
              onUpdateGrowthRecords={handleUpdateGrowthRecords}
              apiKeys={apiKeys}
              teamName={activeTeamProfile?.name}
              isInactive={activeTeamProfile?.isInactive}
              onNavigateTab={handleSelectTab}
              teams={visibleTeams}
              activeTeamId={activeTeamId}
              onUpdateTeams={handleUpdateTeams}
              userTeamIds={effectiveTeamIds}
              hasTrainingAccess={canUse('skill_testing') || canUse('training')}
              onSyncPlayerToTeams={handleSyncPlayerAcrossTeams}
            />
          )}

          {activeTab === 'directory' && (
            <PlayerDirectoryScreen
              teams={visibleTeams}
              userTeamIds={effectiveTeamIds}
              activeTeamId={activeTeamId}
              activeTeamPlayers={players}
              subscribePlayersForTeam={subscribePlayersForTeam}
            />
          )}

          {activeTab === 'growth' && (
            <PlayerGrowthScreen
              players={players}
              growthRecords={growthRecords}
              onUpdateGrowthRecords={handleUpdateGrowthRecords}
              selectedPlayerId={selectedPlayerId}
              onSelectPlayerId={setSelectedPlayerId}
            />
          )}

          {activeTab === 'training' && (
            <TrainingScreen
              drills={drills}
              onUpdateDrills={handleUpdateDrills}
              trainingState={trainingState}
              onUpdateTrainingState={handleUpdateTrainingState}
              onNavigateToJarvis={() => handleSelectTab('jarvis')}
              apiKeys={apiKeys}
              players={players}
              teamId={activeTeamId || DEMO_TEAM_ID}
              teamName={activeTeamProfile?.name}
              coachName={userName}
              trainingLogs={trainingLogs}
              onSaveTrainingLogs={handleUpdateTrainingLogs}
              onSyncPlayerCombine={handleSyncPlayerCombineFromTraining}
              authorUid={currentUser?.uid}
              initialSharedDrillId={sharedDrillFocusId}
            />
          )}

          {activeTab === 'history' && (
            <HistoryScreen history={history} onUpdateHistory={handleUpdateHistory} />
          )}

          {activeTab === 'rules' && <JuniorRulesScreen activeTeamProfile={activeTeamProfile} />}

          {activeTab === 'chat' && (
            <ChatChannelsView
              teamId={activeTeamId || DEMO_TEAM_ID}
              teamName={activeTeamProfile?.name || 'Demo Team'}
              currentUserUid={currentUser?.uid || userEmail || 'local-user'}
              userName={userName}
              userEmail={userEmail}
              userRole={effectiveRole}
              registeredUsers={users}
              onUnreadCountChange={setUnreadChatCount}
            />
          )}

          {activeTab === 'jarvis' && (
            <JarvisScreen
              players={players}
              onUpdatePlayers={handleUpdatePlayers}
              lineup={lineup}
              onUpdateLineup={handleUpdateLineup}
              rotations={rotations}
              onUpdateRotations={handleUpdateRotations}
              drills={drills}
              growthRecords={growthRecords}
              trainingState={trainingState}
              onUpdateTrainingState={handleUpdateTrainingState}
              onNavigateTab={handleSelectTab}
              apiKeys={apiKeys}
            />
          )}

          {activeTab === 'admin' && (
            <AdminScreen
              teams={teams}
              onUpdateTeams={handleUpdateTeams}
              onDeleteTeam={handleDeleteTeam}
              users={users}
              onUpdateUsers={handleUpdateUsers}
              activeTeamId={activeTeamId}
              onSelectTeam={handleSelectTeamImmediate}
              currentUserRole={effectiveRole}
              onNavigateTab={handleSelectTab}
              players={players}
              onUpdatePlayers={handleUpdatePlayers}
              savedLineups={savedLineups}
              history={history}
              lineup={lineup}
              onForceSyncTeams={handleForceSyncTeams}
              isDebugEnabled={isDebugEnabled}
              onToggleDebug={handleToggleDebug}
              onOpenDebugModal={() => setIsDebugModalOpen(true)}
              apiKeys={apiKeys}
              onUpdateApiKeys={handleUpdateApiKeys}
              notificationSettings={notificationSettings}
              onUpdateNotificationSettings={handleUpdateNotificationSettings}
              onPerformLoginSync={handlePerformLoginSync}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsScreen
              currentTheme={currentTheme}
              onChangeTheme={handleChangeTheme}
              userName={userName}
              onChangeUserName={handleChangeUserName}
              onExportData={handleExportData}
              onImportData={handleImportData}
              auditLogs={auditLogs}
              onClearLogs={() => {
                setAuditLogs([]);
                localStorage.removeItem('iiq_audit_logs');
              }}
              onLockSystem={handleLogout}
              onSimulateTimeout={() => setIsTimedOut(true)}
              soundEnabled={soundEnabled}
              onChangeSoundEnabled={handleChangeSoundEnabled}
              soundVolume={soundVolume}
              onChangeSoundVolume={handleChangeSoundVolume}
              soundTone={soundTone}
              onChangeSoundTone={handleChangeSoundTone}
              hapticEnabled={hapticEnabled}
              onChangeHapticEnabled={handleChangeHapticEnabled}
              hapticPattern={hapticPattern}
              onChangeHapticPattern={handleChangeHapticPattern}
              players={players}
              onUpdatePlayers={handleUpdatePlayers}
              onUpdateLineup={handleUpdateLineup}
              teams={visibleTeams}
              activeTeamId={activeTeamId}
              onSelectTeam={handleRequestTeamSwitch}
              onNavigateTab={handleSelectTab}
              currentUserRole={effectiveRole}
              userTeamIds={effectiveTeamIds}
              onUpdateTeams={handleUpdateTeams}
              onPerformLoginSync={handlePerformLoginSync}
            />
          )}
        </div>
      </main>

      {/* Mobile Bottom 5-Button Sticky Navigation Bar (< lg) — Hidden during iPhone live MobileGameDaySession */}
      {!(isIPhone && activeTab === 'lineup') && (
        <nav
          aria-label="Mobile quick navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-1 pb-[env(safe-area-inset-bottom,0px)]"
        >
          <div className="grid grid-cols-5 items-center max-w-xl mx-auto">
            {[
              { id: 'summary', label: 'Home', icon: LayoutDashboard },
              { id: 'lineup', label: 'Game Day', icon: Play },
              { id: 'rotations', label: 'Rotations', icon: RefreshCw },
              { id: 'team', label: 'Squad', icon: Users },
            ].map((btn) => {
              const Icon = btn.icon;
              const isActive = activeTab === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => handleSelectTab(btn.id)}
                  className={`flex flex-col items-center justify-center min-h-[48px] py-2 px-1 gap-0.5 text-[11px] font-extrabold transition cursor-pointer ${
                    isActive ? 'text-blue-600' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="truncate max-w-full">{btn.label}</span>
                </button>
              );
            })}

            {/* 5th Button: More / Active Secondary Screen */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className={`flex flex-col items-center justify-center min-h-[48px] py-2 px-1 gap-0.5 text-[11px] font-extrabold transition relative cursor-pointer ${
                activeSecondaryTab ? 'text-blue-600' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {activeSecondaryTab ? (
                <>
                  <activeSecondaryTab.icon className="w-4 h-4" />
                  <span className="truncate max-w-full">{activeSecondaryTab.shortLabel}</span>
                </>
              ) : (
                <>
                  <MoreHorizontal className="w-4 h-4" />
                  <span>More</span>
                </>
              )}
              {unreadChatCount > 0 && (
                <span className="absolute top-1.5 right-3 w-2 h-2 rounded-full bg-red-500" />
              )}
            </button>
          </div>
        </nav>
      )}

      {/* Team Switch Confirmation Modal */}
      <ConfirmModal
        open={!!pendingTeamSwitchId}
        title="Switch Active Squad?"
        message={`Switch to "${
          teams.find((t) => t.id === pendingTeamSwitchId)?.name || 'Selected Squad'
        }"? Your current squad's lineups, timers, and rotations remain safely saved.`}
        confirmLabel="Switch Squad"
        onCancel={() => setPendingTeamSwitchId(null)}
        onConfirm={confirmTeamSwitch}
      />

      {/* Save Lineup Template Modal */}
      {showSaveLineupModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-[1500] flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmSaveLineup}
            className="bg-white rounded-2xl w-full max-w-sm border border-[var(--line)] shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-gray-100 pb-2">
              <h3 className="text-sm font-black text-[var(--navy)] flex items-center gap-2">
                <Save className="w-4 h-4 text-[var(--blue)]" />
                <span>Save Lineup Template</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowSaveLineupModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block mb-1">
                Lineup Name
              </label>
              <input
                type="text"
                autoFocus
                value={saveLineupName}
                onChange={(e) => setSaveLineupName(e.target.value)}
                placeholder="e.g. Round 5 Best 18"
                className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs font-bold focus:outline-none focus:border-[var(--blue)]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSaveLineupModal(false)}
                className="px-4 py-2 text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-black text-white bg-[var(--blue)] hover:opacity-90 rounded-xl cursor-pointer"
              >
                Save Lineup
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Load Saved Lineup Modal */}
      {showLoadLineupModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-[1500] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md border border-[var(--line)] shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-2">
              <h3 className="text-sm font-black text-[var(--navy)] flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-[var(--blue)]" />
                <span>Load Saved Lineup</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowLoadLineupModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {savedLineups.length === 0 ? (
              <p className="text-xs text-slate-600 font-semibold py-6 text-center">
                No saved lineups yet for this squad. Arrange your field and tap Save Lineup first.
              </p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {savedLineups.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="flex items-center justify-between gap-2 p-3 rounded-xl border border-gray-200 hover:border-[var(--blue)] bg-gray-50/70 transition"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-black text-[var(--navy)] truncate">{tpl.name}</div>
                      <div className="text-[11px] font-semibold text-slate-600">
                        {Object.values(tpl.slots || {}).filter(Boolean).length} assigned positions
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          handleUpdateLineup(tpl.slots || {});
                          setShowLoadLineupModal(false);
                          appendAuditLog(`Loaded lineup "${tpl.name}"`);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[var(--blue)] text-white text-[11px] font-black cursor-pointer"
                      >
                        Apply
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateSavedLineups(savedLineups.filter((item) => item.id !== tpl.id))
                        }
                        title="Delete saved lineup"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowLoadLineupModal(false)}
                className="px-4 py-2 text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-xl cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Game Setup Modal */}
      {showNewGameModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-[1500] flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmNewGame}
            className="bg-white rounded-2xl w-full max-w-md border border-[var(--line)] shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-gray-100 pb-2">
              <h3 className="text-sm font-black text-[var(--navy)] flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[var(--green)]" />
                <span>New Game Matchup Setup</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowNewGameModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-black text-slate-600 uppercase tracking-wider block mb-1">
                  Opponent
                </label>
                <input
                  type="text"
                  value={newGameOpponent}
                  onChange={(e) => setNewGameOpponent(e.target.value)}
                  placeholder="Opposition Club"
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs font-bold"
                />
              </div>
              <div>
                <label className="text-[11px] font-black text-slate-600 uppercase tracking-wider block mb-1">
                  Round / Title
                </label>
                <input
                  type="text"
                  value={newGameRound}
                  onChange={(e) => setNewGameRound(e.target.value)}
                  placeholder="Round 1"
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs font-bold"
                />
              </div>
              <div>
                <label className="text-[11px] font-black text-slate-600 uppercase tracking-wider block mb-1">
                  Match Date
                </label>
                <input
                  type="date"
                  value={newGameDate}
                  onChange={(e) => setNewGameDate(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs font-bold"
                />
              </div>
              <div>
                <label className="text-[11px] font-black text-slate-600 uppercase tracking-wider block mb-1">
                  Start Time
                </label>
                <input
                  type="time"
                  value={newGameTime}
                  onChange={(e) => setNewGameTime(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs font-bold"
                />
              </div>
              <div>
                <label className="text-[11px] font-black text-slate-600 uppercase tracking-wider block mb-1">
                  Age Group
                </label>
                <select
                  value={newGameAgeGroup}
                  onChange={(e) => {
                    const ag = e.target.value;
                    setNewGameAgeGroup(ag);
                    if (ag) setNewGameTemplateId(getDefaultTemplateForAgeGroup(ag));
                  }}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs font-bold bg-white"
                >
                  <option value="">Use Squad Default</option>
                  {AGE_GROUPS.map((ag) => (
                    <option key={ag} value={ag}>
                      {ag}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-black text-slate-600 uppercase tracking-wider block mb-1">
                  Field Format
                </label>
                <select
                  value={newGameTemplateId}
                  onChange={(e) => setNewGameTemplateId(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs font-bold bg-white"
                >
                  <option value="">Use Squad Default</option>
                  {Object.values(PLAYING_TEMPLATES).map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2 text-xs font-bold text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newGameResetTimers}
                  onChange={(e) => setNewGameResetTimers(e.target.checked)}
                  className="w-4 h-4 rounded text-[var(--blue)]"
                />
                <span>Reset player timers, scoreboard & rotation status to 0</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-bold text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newGameClearLineup}
                  onChange={(e) => setNewGameClearLineup(e.target.checked)}
                  className="w-4 h-4 rounded text-[var(--blue)]"
                />
                <span>Clear existing field positions</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowNewGameModal(false)}
                className="px-4 py-2 text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-black text-white bg-[var(--green)] hover:opacity-90 rounded-xl cursor-pointer"
              >
                Start Match Setup
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Pending Team Invitation Acceptance Modal (Server-Side via acceptInvite) */}
      {pendingInvite && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-[1800] flex items-center justify-center p-4">
          <form
            onSubmit={handleAcceptInviteConfirm}
            className="bg-white rounded-3xl w-full max-w-md border border-[var(--line)] shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-[var(--navy)]">Team Invitation</h3>
                  <p className="text-[11px] font-semibold text-gray-500">
                    Role: <span className="font-bold text-blue-600">{pendingInvite.role}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDismissedInviteIds((prev) => ({ ...prev, [pendingInvite.uid]: true }))
                }
                className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-700 font-semibold leading-relaxed">
              You have been invited to join{' '}
              <span className="font-black text-[var(--navy)]">
                {pendingInvite.teamIds
                  ?.map((tid) => teams.find((t) => t.id === tid)?.name || tid)
                  .join(', ') || 'InterchangeIQ'}
              </span>
              . Confirm your name below to activate your access.
            </p>

            <div>
              <label className="text-[11px] font-black text-slate-600 uppercase tracking-wider block mb-1">
                Display Name
              </label>
              <input
                type="text"
                value={inviteAcceptName}
                onChange={(e) => setInviteAcceptName(e.target.value)}
                required
                className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs font-bold focus:outline-none focus:border-[var(--blue)]"
              />
            </div>

            {inviteError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{inviteError}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  setDismissedInviteIds((prev) => ({ ...prev, [pendingInvite.uid]: true }))
                }
                className="px-4 py-2 text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-xl cursor-pointer"
              >
                Later
              </button>
              <button
                type="submit"
                disabled={isAcceptingInvite}
                className="px-4 py-2 text-xs font-black text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-xl cursor-pointer"
              >
                {isAcceptingInvite ? 'Activating...' : 'Accept Invitation'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Firebase Diagnostics Modal */}
      <FirebaseDebugModal
        isOpen={isDebugModalOpen}
        onClose={() => setIsDebugModalOpen(false)}
      />
    </div>
  );
}