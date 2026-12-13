import React, { useState, useEffect, useRef } from 'react';
import {
  Player, Score, Rotation, Plan, LineupTemplate, GameInfo, GameHistory,
  Drill, TrainingState, AuditLogEntry, TeamProfile, UserProfile, SkillAssessment, ApiKeySettings, NotificationSettings
} from './types';
import { DEFAULT_PLAYERS, DEFAULT_DRILLS, DEFAULT_GROWTH_RECORDS, APP_VERSION, normalizeLineup, normalizePlayers, DEMO_TEAM, DEMO_TEAM_ID, DEMO_TEAM_SAMPLE_PLAYERS, DEMO_TEAM_SAMPLE_LINEUP, DEMO_TEAM_SAMPLE_SAVED_LINEUPS, DEMO_TEAM_SAMPLE_HISTORY, DEMO_TEAM_SAMPLE_GROWTH_RECORDS } from './constants';

// Firebase Integrations
import { auth, db, signInAnonymously, signInWithEmailAndPassword, createUserWithEmailAndPassword, onAuthStateChanged, ensureFirebaseAuthSession, User } from './lib/firebase';
import { doc, setDoc, getDoc, onSnapshot, collection, deleteDoc, getDocs, query, orderBy, limit } from 'firebase/firestore';
import { hasFeatureAccess, hasPortalAccess } from './utils/accessControl';

// Screens imports
import SummaryScreen from './components/SummaryScreen';
import ConfirmModal from './components/ConfirmModal';
import JarvisScreen from './components/JarvisScreen';
import GameDayScreen from './components/GameDayScreen';
import RotationsScreen from './components/RotationsScreen';
import TeamScreen from './components/TeamScreen';
import PlayerDirectoryScreen from './components/PlayerDirectoryScreen';
import PlayerGrowthScreen from './components/PlayerGrowthScreen';
import HistoryScreen from './components/HistoryScreen';
import ScoringScreen from './components/ScoringScreen';
import TrainingScreen from './components/TrainingScreen';
import AdminScreen from './components/AdminScreen';
import SettingsScreen from './components/SettingsScreen';
import LoginScreen from './components/LoginScreen';
import JuniorRulesScreen from './components/JuniorRulesScreen';
import TimeoutScreen from './components/TimeoutScreen';
import { FirebaseDebugModal } from './components/FirebaseDebug';
import ChatChannelsView from './components/ChatChannelsView';

// Lucide Icons
import {
  LayoutDashboard, Play, RefreshCw, Users, History, BarChart3,
  BookOpen, Shield, ShieldCheck, Settings, Menu, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, X, Download, Lock, LogOut, TrendingUp, ShieldAlert, Bot, Landmark, Terminal, ArrowLeft,
  Sparkles, CheckCircle2, Cloud, CloudOff, Loader2, UserSearch, CalendarDays, LayoutGrid, MessageSquare, Search
} from 'lucide-react';

// Helper functions to serialize/deserialize Drill steps to avoid nested arrays in Firestore
// (Firestore rejects arrays-of-arrays, so `steps: [string, string][]` has to be converted to
// `{ title, content }[]` on the way up and back again on the way down. Every OTHER field on a
// Drill — including `diagram` (the Tactical Drill Studio's player/arrow/cone/ball layout),
// `coachingNote`, `drillType`, `focusPoints`, and `equipment` — must be preserved as-is through
// both directions, or it silently gets dropped before ever reaching Firestore and other devices
// will never see it.)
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

export default function App({ onSwitchApp }: { onSwitchApp?: (app: 'chooser' | 'app' | 'portal' | 'training') => void } = {}) {
  // Navigation active tab
  const [activeTab, setActiveTab] = useState<string>('summary');
  const [previousTab, setPreviousTab] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileMenuSearch, setMobileMenuSearch] = useState('');
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);

  // Global Squad / Match stats
  const [players, setPlayers] = useState<Player[]>(() => {
    try {
      const saved = localStorage.getItem('iiq_players');
      const parsed = saved ? JSON.parse(saved) : null;
      if (Array.isArray(parsed)) return normalizePlayers(parsed);
    } catch (e) {
      console.warn("Failed to parse players:", e);
    }
    return normalizePlayers(DEFAULT_PLAYERS);
  });

  const [lineup, setLineup] = useState<Record<string, string>>(() => {
    try {
      const saved = localStorage.getItem('iiq_lineup');
      const parsed = saved ? JSON.parse(saved) : null;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return normalizeLineup(parsed);
    } catch (e) {
      console.warn("Failed to parse lineup:", e);
    }
    return {};
  });

  const [score, setScore] = useState<Score>(() => {
    try {
      const saved = localStorage.getItem('iiq_score');
      const parsed = saved ? JSON.parse(saved) : null;
      if (parsed && typeof parsed === 'object' && 'quarter' in parsed) return parsed;
    } catch (e) {
      console.warn("Failed to parse score:", e);
    }
    return {
      quarter: 1,
      home: { goals: 0, behinds: 0, quarters: [{ g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }] },
      away: { goals: 0, behinds: 0, quarters: [{ g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }] },
    };
  });

  const [gameInfo, setGameInfo] = useState<GameInfo>(() => {
    try {
      const saved = localStorage.getItem('iiq_game_info');
      const parsed = saved ? JSON.parse(saved) : null;
      if (parsed && typeof parsed === 'object') return parsed;
    } catch (e) {
      console.warn("Failed to parse gameInfo:", e);
    }
    return { team: 'QUEENSLAND', round: 'Round 1', date: new Date().toISOString().slice(0, 10) };
  });

  const [rotations, setRotations] = useState<Rotation[]>(() => {
    try {
      const saved = localStorage.getItem('iiq_rotations');
      const parsed = saved ? JSON.parse(saved) : null;
      if (Array.isArray(parsed)) return parsed;
    } catch (e) {
      console.warn("Failed to parse rotations:", e);
    }
    return [];
  });

  const [plans, setPlans] = useState<Plan[]>(() => {
    try {
      const saved = localStorage.getItem('iiq_plans');
      const parsed = saved ? JSON.parse(saved) : null;
      if (Array.isArray(parsed)) return parsed;
    } catch (e) {
      console.warn("Failed to parse plans:", e);
    }
    return [{ id: 'plan1', name: 'Q1 Rotation' }];
  });

  const [activePlanIds, setActivePlanIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('iiq_active_plan_ids');
      const parsed = saved ? JSON.parse(saved) : null;
      if (Array.isArray(parsed)) return parsed;
    } catch (e) {
      console.warn("Failed to parse activePlanIds:", e);
    }
    return ['plan1'];
  });

  const [history, setHistory] = useState<GameHistory[]>(() => {
    try {
      const saved = localStorage.getItem('iiq_history');
      const parsed = saved ? JSON.parse(saved) : null;
      if (Array.isArray(parsed)) return parsed;
    } catch (e) {
      console.warn("Failed to parse history:", e);
    }
    return [];
  });

  // Theme states
  const [currentTheme, setCurrentTheme] = useState<string>(() => {
    return localStorage.getItem('iiq_theme') || 'classic';
  });

  const [userName, setUserName] = useState<string>(() => {
    return localStorage.getItem('iiq_username') || 'Coach Andrew';
  });

  const [userEmail, setUserEmail] = useState<string>(() => {
    return localStorage.getItem('iiq_user_email') || '';
  });

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() => {
    try {
      const saved = localStorage.getItem('iiq_audit_logs');
      const parsed = saved ? JSON.parse(saved) : null;
      if (Array.isArray(parsed)) return parsed;
    } catch (e) {
      console.warn("Failed to parse auditLogs:", e);
    }
    return [];
  });

  // Training / Drills States
  const [drills, setDrills] = useState<Drill[]>(() => {
    try {
      const saved = localStorage.getItem('iiq_drills');
      const parsed = saved ? JSON.parse(saved) : null;
      if (Array.isArray(parsed)) return parsed;
    } catch (e) {
      console.warn("Failed to parse drills:", e);
    }
    return DEFAULT_DRILLS;
  });

  // Player Growth & Progression Testing Records
  const [growthRecords, setGrowthRecords] = useState<SkillAssessment[]>(() => {
    try {
      const saved = localStorage.getItem('iiq_growth_records');
      const parsed = saved ? JSON.parse(saved) : null;
      if (Array.isArray(parsed)) return parsed;
    } catch (e) {
      console.warn("Failed to parse growthRecords:", e);
    }
    return DEFAULT_GROWTH_RECORDS;
  });

  // Helper to ensure misplaced keys (e.g., OpenRouter key pasted in Claude field) are automatically auto-routed safely
  const normalizeApiKeySettings = (keys: ApiKeySettings): ApiKeySettings => {
    const result = { ...keys };
    if (result.anthropicApiKey && result.anthropicApiKey.trim().startsWith('sk-or-')) {
      if (!result.openrouterApiKey) {
        result.openrouterApiKey = result.anthropicApiKey.trim();
        result.anthropicApiKey = '';
      }
    }
    if (result.geminiApiKey && result.geminiApiKey.trim().startsWith('sk-or-')) {
      if (!result.openrouterApiKey) {
        result.openrouterApiKey = result.geminiApiKey.trim();
        result.geminiApiKey = '';
      }
    }
    if (result.openrouterApiKey && result.openrouterApiKey.trim().startsWith('sk-ant-')) {
      if (!result.anthropicApiKey) {
        result.anthropicApiKey = result.openrouterApiKey.trim();
        result.openrouterApiKey = '';
      }
    }
    return result;
  };

  // Jarvis AI Provider API Keys (entered via Admin > Jarvis Settings)
  const [apiKeys, setApiKeys] = useState<ApiKeySettings>(() => {
    try {
      const saved = localStorage.getItem('iiq_api_keys');
      const parsed = saved ? JSON.parse(saved) : null;
      if (parsed && typeof parsed === 'object') return normalizeApiKeySettings(parsed);
    } catch (e) {
      console.warn("Failed to parse apiKeys:", e);
    }
    return {};
  });

  // Notification channel + SMTP settings (entered via Admin > Notification Settings,
  // replaces editing SMTP_* values directly in the server's .env file)
  const [notificationSettings, setNotificationSettings] = useState<NotificationSettings>(() => {
    try {
      const saved = localStorage.getItem('iiq_notification_settings');
      const parsed = saved ? JSON.parse(saved) : null;
      if (parsed && typeof parsed === 'object') return parsed;
    } catch (e) {
      console.warn("Failed to parse notificationSettings:", e);
    }
    return { emailEnabled: true, pulseEnabled: true, pushEnabled: false };
  });

  const [trainingState, setTrainingState] = useState<TrainingState>(() => {
    try {
      const saved = localStorage.getItem('iiq_training_state');
      const parsed = saved ? JSON.parse(saved) : null;
      if (parsed && typeof parsed === 'object') return parsed;
    } catch (e) {
      console.warn("Failed to parse trainingState:", e);
    }
    return {
      view: 'library',
      filter: 'All',
      activeId: 'one-v-one-kick-tennis',
      step: 0,
      motionPaused: false,
      plans: [],
      activePlanId: null,
    };
  });

  // Admin database states
  const [teams, setTeams] = useState<TeamProfile[]>(() => {
    try {
      const saved = localStorage.getItem('iiq_teams');
      const parsed = saved ? JSON.parse(saved) : null;
      if (Array.isArray(parsed)) {
        const hasDemo = parsed.some((t: TeamProfile) => t.id === DEMO_TEAM_ID);
        const list = hasDemo ? parsed : [...parsed, DEMO_TEAM];
        return list.map((t: TeamProfile) => (t.id === DEMO_TEAM_ID || t.isDemo ? { ...t, name: 'Demo Team' } : t));
      }
    } catch (e) {
      console.warn("Failed to parse teams:", e);
    }
    return [{ id: 'team1', name: 'Valiants Squad', createdAt: Date.now() }, DEMO_TEAM];
  });

  const [users, setUsers] = useState<UserProfile[]>(() => {
    try {
      const saved = localStorage.getItem('iiq_users');
      const parsed = saved ? JSON.parse(saved) : null;
      if (Array.isArray(parsed)) return parsed;
    } catch (e) {
      console.warn("Failed to parse users:", e);
    }
    return [
      { uid: 'u1', email: 'coach@example.com', name: 'Coach Andrew', role: 'Admin', teamIds: ['team1'] }
    ];
  });

  const [activeTeamId, setActiveTeamId] = useState<string | null>(() => {
    return localStorage.getItem('iiq_active_team_id') || 'team1';
  });

  // Local modals triggers
  const [showLoadLineupModal, setShowLoadLineupModal] = useState(false);
  const [showNewGameModal, setShowNewGameModal] = useState(false);
  const [savedLineups, setSavedLineups] = useState<LineupTemplate[]>(() => {
    try {
      const saved = localStorage.getItem('iiq_saved_lineups');
      const parsed = saved ? JSON.parse(saved) : null;
      if (Array.isArray(parsed)) return parsed;
    } catch (e) {
      console.warn("Failed to parse savedLineups:", e);
    }
    return [];
  });

    // Load Lineup dialog states
  const [formNewGameOpponent, setFormNewGameOpponent] = useState('');
  const [formNewGameRound, setFormNewGameRound] = useState('Round 1');
  const [formNewGameDate, setFormNewGameDate] = useState(new Date().toISOString().slice(0, 10));
  const [formNewGameLineupId, setFormNewGameLineupId] = useState('');
  const [autoOpenScanLineup, setAutoOpenScanLineup] = useState(false);

  // Selected player ID for deep linking profile card
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);

  // Firebase Debugger Modal State & Admin Toggle
  const [isDebugModalOpen, setIsDebugModalOpen] = useState(false);
  const [isDebugEnabled, setIsDebugEnabled] = useState<boolean>(() => {
    return localStorage.getItem('iiq_debug_enabled') === 'true';
  });

  const handleToggleDebug = (enabled: boolean) => {
    setIsDebugEnabled(enabled);
    localStorage.setItem('iiq_debug_enabled', enabled ? 'true' : 'false');
    logAudit(`${enabled ? 'Enabled' : 'Disabled'} System Debugger via Admin Controls.`);
  };

  // Passkey Biometrics Authentication state
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return localStorage.getItem('iiq_authenticated') === 'true';
  });

  // Session Inactivity Timeout state
  const [isTimedOut, setIsTimedOut] = useState<boolean>(() => {
    return localStorage.getItem('iiq_session_timed_out') === 'true';
  });

  // Sound & Vibration State (Persisted in localStorage)
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem('iiq_sound_enabled');
    return saved !== null ? saved === 'true' : true;
  });
  const [soundVolume, setSoundVolume] = useState<number>(() => {
    const saved = localStorage.getItem('iiq_sound_volume');
    return saved !== null ? parseFloat(saved) : 0.8;
  });
  const [soundTone, setSoundTone] = useState<string>(() => {
    return localStorage.getItem('iiq_sound_tone') || 'acoustic';
  });
  const [hapticEnabled, setHapticEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem('iiq_haptic_enabled');
    return saved !== null ? saved === 'true' : true;
  });
  const [hapticPattern, setHapticPattern] = useState<string>(() => {
    return localStorage.getItem('iiq_haptic_pattern') || 'pulse';
  });

  // Firebase integration states
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [cloudConnected, setCloudConnected] = useState<boolean>(() => {
    return typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
  });
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(() => {
    const stored = localStorage.getItem('iiq_last_synced_at');
    return stored ? Number(stored) : Date.now();
  });
  const [isSyncingFromServer, setIsSyncingFromServer] = useState(false);
  const [isManualSyncing, setIsManualSyncing] = useState(false);
  const isSyncingFromServerRef = useRef(false);
  const currentTeamSyncedIdRef = useRef<string | null>(null);
  const lastPublishedSerializedRef = useRef<string>('');

  // Save Toast Feedback State with Auto-Minimise
  const [saveToast, setSaveToast] = useState<{
    id: number;
    title: string;
    details?: string;
    timestamp: number;
    type: 'saved' | 'saving' | 'error';
    isMinimised?: boolean;
  } | null>(null);

  const saveToastTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const saveToastMinimiseTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const showSaveToast = (title: string, details?: string, type: 'saved' | 'saving' | 'error' = 'saved') => {
    if (saveToastTimeoutRef.current) {
      clearTimeout(saveToastTimeoutRef.current);
    }
    if (saveToastMinimiseTimeoutRef.current) {
      clearTimeout(saveToastMinimiseTimeoutRef.current);
    }
    const now = Date.now();
    setSaveToast({
      id: now,
      title,
      details,
      timestamp: now,
      type,
      isMinimised: false,
    });

    // Auto-minimise into a sleek, compact status pill after 1.8 seconds
    saveToastMinimiseTimeoutRef.current = setTimeout(() => {
      setSaveToast((prev) => (prev && prev.id === now ? { ...prev, isMinimised: true } : prev));
    }, 1800);

    // Auto-dismiss completely after 6 seconds
    saveToastTimeoutRef.current = setTimeout(() => {
      setSaveToast(null);
    }, 6000);
  };

  const formatSyncTime = (timestamp: number | null) => {
    if (!timestamp) return 'Just now';
    const diff = Math.floor((Date.now() - timestamp) / 1000);
    if (diff < 10) return 'Just now';
    if (diff < 60) return `${diff}s ago`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };


  // Helper to generate a fresh, team-isolated squad (populated with default AFL squad template)
  const createFreshSquadForTeam = (_teamId: string): Player[] => {
    return normalizePlayers(DEFAULT_PLAYERS);
  };

  // Switch active team safely
  const handleSwitchTeam = (teamId: string) => {
    if (!teamId || teamId === activeTeamId) return;

    // Immediately lock sync ref during team transition
    isSyncingFromServerRef.current = true;
    currentTeamSyncedIdRef.current = teamId;
    setIsSyncingFromServer(true);

    const currentTeams = Array.isArray(teams) ? teams : [];
    const targetTeam = currentTeams.find(t => t.id === teamId);

    // Persist current team data to local cache before switching
    if (activeTeamId) {
      const currentCache = {
        players: players.length > 0 ? players : normalizePlayers(DEFAULT_PLAYERS),
        lineup,
        score,
        gameInfo,
        rotations,
        plans,
        activePlanIds,
        history,
        savedLineups,
        drills: sanitizeDrillList(drills),
        growthRecords,
        trainingState,
      };
      localStorage.setItem(`iiq_team_data_${activeTeamId}`, JSON.stringify(currentCache));
    }

    setActiveTeamId(teamId);
    localStorage.setItem('iiq_active_team_id', teamId);

    // Load target team cached data immediately for instant offline/responsive switching
    try {
      const cached = localStorage.getItem(`iiq_team_data_${teamId}`);
      const canonicalName = targetTeam?.name || 'My Squad';
      const defaultPlanId = `plan-${teamId}-q1`;
      const defaultPlans: Plan[] = [{ id: defaultPlanId, name: 'Q1 Rotation' }];
      const defaultScore: Score = {
        quarter: 1,
        home: { goals: 0, behinds: 0, quarters: [{ g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }] },
        away: { goals: 0, behinds: 0, quarters: [{ g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }] },
      };

      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed.players) && parsed.players.length > 0) {
          setPlayers(normalizePlayers(parsed.players));
        } else {
          setPlayers(createFreshSquadForTeam(teamId));
        }
        setLineup(parsed.lineup || {});
        setScore(parsed.score || defaultScore);
        
        // Preserve target team profile name
        const baseGameInfo = parsed.gameInfo || { round: 'Round 1', date: new Date().toISOString().slice(0, 10), opponent: '' };
        setGameInfo({ ...baseGameInfo, team: canonicalName });

        setRotations(Array.isArray(parsed.rotations) ? parsed.rotations : []);
        setPlans(Array.isArray(parsed.plans) && parsed.plans.length > 0 ? parsed.plans : defaultPlans);
        setActivePlanIds(Array.isArray(parsed.activePlanIds) ? parsed.activePlanIds : [defaultPlanId]);
        setHistory(Array.isArray(parsed.history) ? parsed.history : []);
        setSavedLineups(Array.isArray(parsed.savedLineups) ? parsed.savedLineups : []);
        setGrowthRecords(Array.isArray(parsed.growthRecords) ? parsed.growthRecords : []);
      } else {
        // First time switching to this team: isolate squad, clean slate for rotations & plans
        setPlayers(createFreshSquadForTeam(teamId));
        setLineup({});
        setScore(defaultScore);
        setGameInfo({ team: canonicalName, round: 'Round 1', date: new Date().toISOString().slice(0, 10), opponent: '' });
        setRotations([]);
        setPlans(defaultPlans);
        setActivePlanIds([defaultPlanId]);
        setHistory([]);
        setSavedLineups([]);
        setGrowthRecords([]);
      }
    } catch (e) {
      console.warn("Failed to parse cached team data:", e);
      setPlayers(createFreshSquadForTeam(teamId));
      setRotations([]);
      setPlans([{ id: `plan-${teamId}-q1`, name: 'Q1 Rotation' }]);
      setActivePlanIds([`plan-${teamId}-q1`]);
    }

    // Release sync ref after state update settles
    setTimeout(() => {
      isSyncingFromServerRef.current = false;
      setIsSyncingFromServer(false);
    }, 600);
  };

  // Confirmation gate in front of handleSwitchTeam — any team-switch action
  // triggered from the UI (Summary squad picker, Settings, Admin) goes through
  // this first, so the coach has to explicitly confirm before their active
  // team actually changes. Internal/automatic switches (e.g. auto-selecting a
  // default team on load, or re-selecting after a delete) call
  // handleSwitchTeam directly and skip this — those aren't user actions, so a
  // confirmation popup would just be a false "are you sure?" after the fact.
  const [pendingTeamSwitch, setPendingTeamSwitch] = useState<{ id: string; name: string } | null>(null);

  const requestSwitchTeam = (teamId: string) => {
    if (!teamId || teamId === activeTeamId) return;
    const team = (Array.isArray(teams) ? teams : []).find(t => t.id === teamId);
    setPendingTeamSwitch({ id: teamId, name: team?.name || 'this team' });
  };

  const confirmSwitchTeam = () => {
    if (pendingTeamSwitch) {
      handleSwitchTeam(pendingTeamSwitch.id);
    }
    setPendingTeamSwitch(null);
  };

  // Real-time Firestore teams collection subscriber with local preservation & merging
  useEffect(() => {
    const teamsRef = collection(db, 'teams');
    const unsubscribe = onSnapshot(teamsRef, (snapshot) => {
      const remoteTeams: TeamProfile[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        const teamId = data.id || docSnap.id;
        if (teamId) {
          remoteTeams.push({
            id: teamId,
            name: data.name || 'Unnamed Squad',
            createdAt: typeof data.createdAt === 'number' && data.createdAt > 0 ? data.createdAt : 0,
            isInactive: !!data.isInactive,
            // These were previously omitted here, which meant a write from
            // handleUpdateTeams (e.g. confirming a Training/Player Growth/
            // JARVIS toggle) got immediately clobbered the moment this same
            // live listener re-fired with the round-tripped snapshot — the
            // rebuilt team object was missing the field, and the toggle UI
            // treats a missing field as "on", so the confirmed change looked
            // like it silently reverted/did nothing.
            showTraining: data.showTraining !== false,
            showPlayerGrowth: data.showPlayerGrowth !== false,
            showJarvis: data.showJarvis !== false,
            isDemo: !!data.isDemo,
            logoUrl: data.logoUrl || '',
            jumperUrl: data.jumperUrl || '',
            iconUrl: data.iconUrl || '',
          });
        }
      });

      setTeams((prevTeams) => {
        // Firestore is the single source of truth for which teams EXIST. This
        // used to also merge in anything cached locally/in-memory that Firestore
        // didn't currently have, meant to preserve teams created while offline —
        // but that had no way to tell "not yet synced to the server" apart from
        // "deliberately deleted", so deleting ANY team would get silently
        // resurrected the next time this listener fired for an unrelated change
        // (e.g. deleting a second team). A deletion must always win.
        //
        // The only time we still fall back to a local cache is if this snapshot
        // is being served while genuinely offline AND we have no data at all yet
        // (e.g. first load with no network) — never to "add back" something the
        // server has just told us doesn't exist.
        const isOfflineWithNoData =
          snapshot.metadata.fromCache &&
          remoteTeams.length === 0 &&
          (!Array.isArray(prevTeams) || prevTeams.length === 0);

        let merged: TeamProfile[];
        if (isOfflineWithNoData) {
          let cachedLocalTeams: TeamProfile[] = [];
          try {
            const raw = localStorage.getItem('iiq_teams');
            if (raw) cachedLocalTeams = JSON.parse(raw);
          } catch (e) {
            console.warn("Error reading iiq_teams from localStorage:", e);
          }
          merged = Array.isArray(cachedLocalTeams) ? cachedLocalTeams : [];
        } else {
          merged = [...remoteTeams];
        }

        // Only seed a default team on a genuine first-ever launch (no team was
        // ever recorded locally). Previously this fired any time Firestore
        // returned zero real teams, which also happens right after a user
        // deletes their last remaining team — recreating a fresh "Valiants
        // Squad" (often reusing id 'team1') immediately after deletion, making
        // it look like the delete had silently failed. A legitimately empty
        // team list (user deleted everything) must be allowed to stay empty.
        const everHadTeams = localStorage.getItem('iiq_teams_bootstrapped') === '1';
        if (merged.length === 0 && !everHadTeams) {
          merged.push({ id: 'team1', name: 'Valiants Squad', createdAt: Date.now() });
        }
        if (!merged.some((t) => t.id === DEMO_TEAM_ID)) {
          merged.push(DEMO_TEAM);
        }
        merged = merged.map((t) => (t.id === DEMO_TEAM_ID || t.isDemo ? { ...t, name: 'Demo Team' } : t));
        if (merged.some((t) => t.id !== DEMO_TEAM_ID)) {
          localStorage.setItem('iiq_teams_bootstrapped', '1');
        }

        merged.sort((a, b) => {
          if ((b.createdAt || 0) !== (a.createdAt || 0)) {
            return (b.createdAt || 0) - (a.createdAt || 0);
          }
          return a.id.localeCompare(b.id);
        });

        if (JSON.stringify(prevTeams) === JSON.stringify(merged)) {
          return prevTeams;
        }
        localStorage.setItem('iiq_teams', JSON.stringify(merged));
        return merged;
      });
    }, (_error) => {
      // Quiet fallback to local teams cache when offline or initializing
    });

    return () => unsubscribe();
  }, []);

  // Ensure activeTeamId points to a valid team in teams array
  useEffect(() => {
    if (Array.isArray(teams) && teams.length > 0) {
      if (!activeTeamId) {
        handleSwitchTeam(teams[0].id);
      } else {
        const exists = teams.some(t => t.id === activeTeamId);
        if (!exists) {
          handleSwitchTeam(teams[0].id);
        }
      }
    }
  }, [teams, activeTeamId]);

  // Sync team additions/renames to Firestore.
  // IMPORTANT: this is upsert-only. It never deletes a team based on it being
  // "missing" from newTeamsList, because newTeamsList is derived from this
  // client's local `teams` state, which can be briefly stale relative to the
  // shared Firestore collection (e.g. another device just added a team and the
  // realtime listener hasn't delivered it to this tab yet). Diffing against a
  // stale local snapshot to decide what to delete was destructive — it could,
  // and did, silently delete other people's teams out of Firestore whenever a
  // client happened to act on out-of-date local state. Explicit deletion is
  // handled separately by handleDeleteTeam, which only ever removes the exact
  // team id the user chose.
  const handleUpdateTeams = async (newTeamsList: TeamProfile[]) => {
    if (!Array.isArray(newTeamsList)) return;

    const sanitizedList = newTeamsList.map((t) =>
      t.id === DEMO_TEAM_ID || t.isDemo ? { ...t, name: 'Demo Team' } : t
    );

    // Optimistically update local state + cache FIRST, so the UI reflects the
    // change immediately rather than waiting on a round-trip to Firestore.
    setTeams(sanitizedList);
    localStorage.setItem('iiq_teams', JSON.stringify(sanitizedList));

    // Upsert each team in parallel (not one-at-a-time) to Firestore (merge, never
    // overwrite the whole doc). IMPORTANT: every field that can actually change
    // from the UI must be listed here — a field that's missing from this payload
    // is silently never persisted, so the next Firestore snapshot refresh reverts
    // it back to whatever was there before, even though the local toggle looked
    // like it worked. (showTraining/showPlayerGrowth/showJarvis were missing here
    // previously, which is exactly why feature toggles kept "un-doing" themselves
    // shortly after being changed.)
    await Promise.all(
      sanitizedList.map((t) => {
        const teamDocRef = doc(db, 'teams', t.id);
        return setDoc(teamDocRef, {
          id: t.id,
          name: t.name,
          createdAt: t.createdAt || Date.now(),
          isInactive: !!t.isInactive,
          isDemo: !!t.isDemo,
          showTraining: t.showTraining !== false,
          showPlayerGrowth: t.showPlayerGrowth !== false,
          showJarvis: t.showJarvis !== false,
          logoUrl: t.logoUrl || '',
          jumperUrl: t.jumperUrl || '',
          iconUrl: t.iconUrl || '',
          updatedAt: Date.now()
        }, { merge: true }).catch(err => console.warn("Error saving team doc to Firestore:", err));
      })
    );
    showSaveToast('Team configuration saved', 'Synced to Cloud Database', 'saved');
  };

  // Explicit, single-team delete. Only ever removes the exact id the user
  // confirmed deleting — never derived by diffing arrays, so a stale local
  // team list can no longer take out an unrelated team.
  const handleDeleteTeam = async (teamId: string) => {
    if (!teamId) return;

    await deleteDoc(doc(db, 'teams', teamId)).catch(err => console.warn("Error deleting team doc from Firestore:", err));

    setTeams((prevTeams) => {
      const list = Array.isArray(prevTeams) ? prevTeams : [];
      const nextList = list.filter(t => t.id !== teamId);
      localStorage.setItem('iiq_teams', JSON.stringify(nextList));

      // If active team was deleted, select the first remaining team
      if (activeTeamId === teamId) {
        const nextActiveId = nextList.length > 0 ? nextList[0].id : null;
        if (nextActiveId) {
          handleSwitchTeam(nextActiveId);
        }
      }

      return nextList;
    });

    localStorage.removeItem(`iiq_team_data_${teamId}`);
    showSaveToast('Team removed', 'Cloud database updated', 'saved');
  };

  // Dedicated Admin Team Sync: reconciles local state with Firestore's current,
  // authoritative team list.
  //
  // This USED to also "push" every locally-known team back to Firestore first.
  // That step was redundant — every create/edit/delete already pushes its own
  // change immediately via handleUpdateTeams/handleDeleteTeam — and it was
  // actively dangerous: this function reads `teams` from its own closure at
  // call time, and if that happened to run with a stale snapshot (e.g. a
  // manual "Sync Now" click, or the automatic login-sync timer, racing against
  // an in-flight delete whose Firestore write hadn't been reflected back into
  // state yet), it would re-write a just-deleted team straight back into
  // Firestore — which is exactly why deleting one team, then a second, could
  // bring the first one back. Pulling only (never pushing here) removes that
  // risk entirely: this function can no longer create or resurrect anything,
  // only reflect whatever Firestore already, genuinely has.
  const handleForceSyncTeams = async (): Promise<{ success: boolean; teamCount: number; message: string }> => {
    try {
      setIsSyncingFromServer(true);
      isSyncingFromServerRef.current = true;

      const querySnap = await getDocs(collection(db, 'teams'));
      const remoteTeams: TeamProfile[] = [];
      querySnap.forEach((docSnap) => {
        const data = docSnap.data();
        const teamId = data.id || docSnap.id;
        if (teamId) {
          remoteTeams.push({
            id: teamId,
            name: data.name || 'Unnamed Squad',
            createdAt: data.createdAt || Date.now(),
            isInactive: !!data.isInactive,
            showTraining: data.showTraining !== false,
            showPlayerGrowth: data.showPlayerGrowth !== false,
            showJarvis: data.showJarvis !== false,
            isDemo: !!data.isDemo,
          });
        }
      });

      remoteTeams.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

      setTeams(remoteTeams);
      localStorage.setItem('iiq_teams', JSON.stringify(remoteTeams));

      setLastSyncedAt(Date.now());
      setCloudConnected(true);
      isSyncingFromServerRef.current = false;
      setIsSyncingFromServer(false);

      return {
        success: true,
        teamCount: remoteTeams.length,
        message: `Successfully synced ${remoteTeams.length} team(s) with the Cloud database! Mobile & desktop devices can now switch between all these teams.`
      };
    } catch (err: any) {
      console.warn("Error force syncing teams (local fallback active):", err);
      isSyncingFromServerRef.current = false;
      setIsSyncingFromServer(false);

      const currentTeams = Array.isArray(teams) ? teams : [];
      localStorage.setItem('iiq_teams', JSON.stringify(currentTeams));
      setLastSyncedAt(Date.now());
      setCloudConnected(false);

      return {
        success: true,
        teamCount: currentTeams.length,
        message: `Synced ${currentTeams.length} team(s) locally. Saved to persistent storage!`
      };
    }
  };

  // Manual Force Sync function
  const handleForceSync = async (overrides?: {
    players?: Player[];
    lineup?: Record<string, string>;
    score?: Score;
    gameInfo?: GameInfo;
    rotations?: Rotation[];
    plans?: Plan[];
    activePlanIds?: string[];
    history?: GameHistory[];
    savedLineups?: LineupTemplate[];
    drills?: Drill[];
    growthRecords?: SkillAssessment[];
    trainingState?: TrainingState;
  }, label?: string): Promise<boolean> => {
    if (!activeTeamId) return false;
    setIsManualSyncing(true);
    const currentTeams = Array.isArray(teams) ? teams : [];
    const teamName = currentTeams.find(t => t.id === activeTeamId)?.name || 'New Team';
    const cleanData = JSON.parse(JSON.stringify({
      id: activeTeamId,
      name: teamName,
      players: overrides?.players !== undefined ? overrides.players : (Array.isArray(players) ? players : []),
      lineup: overrides?.lineup !== undefined ? overrides.lineup : lineup,
      score: overrides?.score !== undefined ? overrides.score : score,
      gameInfo: overrides?.gameInfo !== undefined ? overrides.gameInfo : gameInfo,
      rotations: overrides?.rotations !== undefined ? overrides.rotations : rotations,
      plans: overrides?.plans !== undefined ? overrides.plans : plans,
      activePlanIds: overrides?.activePlanIds !== undefined ? overrides.activePlanIds : activePlanIds,
      history: overrides?.history !== undefined ? overrides.history : history,
      savedLineups: overrides?.savedLineups !== undefined ? overrides.savedLineups : savedLineups,
      drills: sanitizeDrillList(overrides?.drills !== undefined ? overrides.drills : drills),
      growthRecords: overrides?.growthRecords !== undefined ? overrides.growthRecords : growthRecords,
      trainingState: overrides?.trainingState !== undefined ? overrides.trainingState : trainingState,
      updatedAt: Date.now()
    }));

    // Save to local storage cache immediately
    try {
      localStorage.setItem(`iiq_team_data_${activeTeamId}`, JSON.stringify(cleanData));
    } catch (e) {
      console.warn("Error saving to local cache:", e);
    }

    const now = Date.now();
    try {
      if (!auth.currentUser) {
        try {
          await signInAnonymously(auth);
        } catch (authErr) {
          console.warn("Anonymous auth pre-check notice:", authErr);
        }
      }
      const docRef = doc(db, 'teams', activeTeamId);
      await setDoc(docRef, cleanData);
      setLastSyncedAt(now);
      localStorage.setItem('iiq_last_synced_at', now.toString());
      setCloudConnected(true);
      setIsManualSyncing(false);
      showSaveToast(label || 'Record saved', 'Synced to Cloud Database', 'saved');
      return true;
    } catch (err: any) {
      console.warn("Manual force sync cloud notice (Local storage active):", err);
      setLastSyncedAt(now);
      localStorage.setItem('iiq_last_synced_at', now.toString());
      setCloudConnected(false);
      setIsManualSyncing(false);
      showSaveToast(label || 'Cloud save failed', 'Saved locally only; other users will not see this yet', 'error');
      return false;
    }
  };

  // Wrapped instant-sync state handlers to ensure clicking any Save action saves live record immediately to Firestore
  const handleUpdatePlayers = async (nextPlayers: Player[]) => {
    setPlayers(nextPlayers);
    await handleForceSync({ players: nextPlayers }, 'Player roster updated & saved');
  };

  // Lightweight variant: updates on-screen player state only, with no
  // Firestore write and no save toast. Used by GameDayScreen's per-second
  // match clock tick so watching a live game doesn't write the whole team
  // document to the cloud once a second — see GameDayScreen's clock effect.
  const handleUpdatePlayersLocal = (nextPlayers: Player[]) => {
    setPlayers(nextPlayers);
  };

  // Pushes a linked copy of `player` into every team doc in `teamIds` other
  // than the currently active one, so a player aligned to more than one
  // squad has a matching, visible profile row on each team's roster. This
  // is a best-effort background sync — each target team's doc is fetched,
  // the player row is inserted/updated by id, and written back. It does not
  // touch the active team's own players array (that's already handled by
  // handleUpdatePlayers/onUpdatePlayers in the normal save flow).
  const syncPlayerAcrossTeams = async (player: Player, teamIds: string[], previousTeamIds: string[] = []) => {
    const targetTeamIds = new Set(teamIds.filter((id) => id && id !== activeTeamId));
    const staleTeamIds = previousTeamIds.filter((id) => id && id !== activeTeamId && !targetTeamIds.has(id));
    const teamIdsToSync = Array.from(new Set([...targetTeamIds, ...staleTeamIds]));

    for (const teamId of teamIdsToSync) {
      try {
        const teamDocRef = doc(db, 'teams', teamId);
        const snap = await getDoc(teamDocRef);
        const existingData = snap.exists() ? snap.data() : {};
        const existingPlayers: Player[] = Array.isArray(existingData.players) ? existingData.players : [];
        const alreadyThere = existingPlayers.some((p) => p.id === player.id);
        if (!targetTeamIds.has(teamId)) {
          if (!alreadyThere) continue;
          const nextPlayers = existingPlayers.filter((p) => p.id !== player.id);
          await setDoc(teamDocRef, { ...existingData, id: teamId, players: nextPlayers, updatedAt: Date.now() }, { merge: true });
          try {
            const cached = localStorage.getItem(`iiq_team_data_${teamId}`);
            const cacheObj = cached ? JSON.parse(cached) : {};
            cacheObj.players = nextPlayers;
            localStorage.setItem(`iiq_team_data_${teamId}`, JSON.stringify(cacheObj));
          } catch (e) {
            console.warn('Failed updating local cache while unlinking player from team:', teamId, e);
          }
          continue;
        }
        const linkedPlayer: Player = {
          ...player,
          // A shared player starts fresh on-field bookkeeping in the other
          // team's context — the two squads track their own game time.
          active: 0,
          bench: 0,
        };
        const nextPlayers = alreadyThere
          ? existingPlayers.map((p) => (p.id === player.id ? { ...p, ...linkedPlayer, active: p.active, bench: p.bench } : p))
          : [...existingPlayers, linkedPlayer];

        await setDoc(
          teamDocRef,
          { ...existingData, id: teamId, players: nextPlayers, updatedAt: Date.now() },
          { merge: true }
        );

        // Keep that team's local cache in step too, so if the coach switches
        // to it before the next cloud sync they still see the linked player.
        const cacheKey = `iiq_team_data_${teamId}`;
        try {
          const cached = localStorage.getItem(cacheKey);
          const cacheObj = cached ? JSON.parse(cached) : {};
          cacheObj.players = nextPlayers;
          localStorage.setItem(cacheKey, JSON.stringify(cacheObj));
        } catch (e) {
          console.warn('Failed updating local cache while linking player to team:', teamId, e);
        }
      } catch (err) {
        console.warn('Failed to sync player to team:', teamId, err);
      }
    }
  };

  // Live roster subscription for Player Lookup. Firestore rules still enforce
  // the team access check server-side; this callback only receives assigned
  // team ids selected by the directory.
  const subscribePlayersForTeam = (teamId: string, onPlayers: (nextPlayers: Player[]) => void) => {
    if (teamId === activeTeamId) {
      onPlayers(players);
      return () => {};
    }

    return onSnapshot(doc(db, 'teams', teamId), (snap) => {
      const remotePlayers = snap.exists() && Array.isArray(snap.data().players)
        ? snap.data().players
        : [];
      onPlayers(normalizePlayers(remotePlayers));
    }, (err) => {
      console.warn('Failed to subscribe to team roster:', teamId, err);
      onPlayers([]);
    });
  };

  const handleUpdateLineup = async (nextLineup: Record<string, string>) => {
    setLineup(nextLineup);
    await handleForceSync({ lineup: nextLineup }, 'Matchday lineup saved');
  };

  const handleUpdateScore = async (nextScore: Score) => {
    setScore(nextScore);
    await handleForceSync({ score: nextScore }, 'Score & quarters saved');
  };

  const handleUpdateGameInfo = async (nextGameInfo: GameInfo) => {
    setGameInfo(nextGameInfo);
    await handleForceSync({ gameInfo: nextGameInfo }, 'Match details saved');
  };

  const handleUpdateRotations = async (nextRotations: Rotation[]) => {
    setRotations(nextRotations);
    await handleForceSync({ rotations: nextRotations }, 'Rotation schedule saved');
  };

  const handleUpdatePlans = async (nextPlans: Plan[]) => {
    setPlans(nextPlans);
    await handleForceSync({ plans: nextPlans }, 'Tactical plans saved');
  };

  const handleUpdateActivePlanIds = async (nextPlanIds: string[]) => {
    setActivePlanIds(nextPlanIds);
    await handleForceSync({ activePlanIds: nextPlanIds }, 'Active plan updated & saved');
  };

  const handleUpdateHistory = async (nextHistory: GameHistory[]) => {
    setHistory(nextHistory);
    await handleForceSync({ history: nextHistory }, 'Match history updated & saved');
  };

  const handleUpdateGrowthRecords = async (nextGrowth: SkillAssessment[]) => {
    setGrowthRecords(nextGrowth);
    await handleForceSync({ growthRecords: nextGrowth }, 'Player assessments saved');
  };

  const handleUpdateDrills = async (nextDrills: Drill[]) => {
    setDrills(nextDrills);
    await handleForceSync({ drills: nextDrills }, 'Drills library saved');
  };

  const handleUpdateTrainingState = async (nextState: TrainingState) => {
    setTrainingState(nextState);
    await handleForceSync({ trainingState: nextState }, 'Training plan saved');
  };

  const handleUpdateSavedLineups = async (nextTemplates: LineupTemplate[]) => {
    setSavedLineups(nextTemplates);
    await handleForceSync({ savedLineups: nextTemplates }, 'Saved lineup templates updated');
  };

  // Automated Rule: Default Sync on Login
  const hasRunLoginSyncRef = useRef<boolean>(false);

  const performDefaultLoginSync = React.useCallback(async (triggerSource: string = 'User Login'): Promise<{ success: boolean; teamCount: number; message: string }> => {
    console.log(`[Auto Sync Rule] Performing default cloud & team sync on login (Source: ${triggerSource})...`);
    try {
      const teamsSyncResult = await handleForceSyncTeams();
      const activeTeamSyncResult = await handleForceSync();
      
      const logMsg = `[Auto Sync Rule] Default login sync completed successfully (${teamsSyncResult.teamCount} team(s) synced). Trigger: ${triggerSource}`;
      console.log(logMsg);
      
      const entry = {
        ts: Date.now(),
        user: userName || userEmail || 'Coach',
        action: `Automatic Login Sync Rule executed (${teamsSyncResult.teamCount} teams & active roster synchronized with Cloud)`
      };
      setAuditLogs((prev) => [entry, ...prev].slice(0, 200));
      return { success: true, teamCount: teamsSyncResult.teamCount, message: logMsg };
    } catch (err: any) {
      console.warn(`[Auto Sync Rule] Default login sync notice:`, err);
      return { success: false, teamCount: 0, message: err.message || 'Auto sync rule notice' };
    }
  }, [handleForceSyncTeams, handleForceSync, userName, userEmail]);

  // Automatic trigger rule when user session becomes authenticated
  useEffect(() => {
    if (isAuthenticated && !hasRunLoginSyncRef.current) {
      hasRunLoginSyncRef.current = true;
      const timer = setTimeout(() => {
        performDefaultLoginSync('Authenticated Session Initialized');
      }, 400);
      return () => clearTimeout(timer);
    } else if (!isAuthenticated) {
      hasRunLoginSyncRef.current = false;
    }
  }, [isAuthenticated, performDefaultLoginSync]);

  // Invite acceptance states
  const [pendingInviteToAccept, setPendingInviteToAccept] = useState<UserProfile | null>(null);
  const [acceptingInviteName, setAcceptingInviteName] = useState('');
  const [isAcceptingInvite, setIsAcceptingInvite] = useState(false);

  // Theme attribute controller
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', currentTheme === 'classic' ? '' : currentTheme);
    localStorage.setItem('iiq_theme', currentTheme);
  }, [currentTheme]);

  // Sync state modifications to localStorage
  useEffect(() => { localStorage.setItem('iiq_players', JSON.stringify(players)); }, [players]);
  useEffect(() => { localStorage.setItem('iiq_lineup', JSON.stringify(lineup)); }, [lineup]);
  useEffect(() => { localStorage.setItem('iiq_score', JSON.stringify(score)); }, [score]);
  useEffect(() => { localStorage.setItem('iiq_game_info', JSON.stringify(gameInfo)); }, [gameInfo]);
  useEffect(() => { localStorage.setItem('iiq_rotations', JSON.stringify(rotations)); }, [rotations]);
  useEffect(() => { localStorage.setItem('iiq_plans', JSON.stringify(plans)); }, [plans]);
  useEffect(() => { localStorage.setItem('iiq_active_plan_ids', JSON.stringify(activePlanIds)); }, [activePlanIds]);
  useEffect(() => { localStorage.setItem('iiq_history', JSON.stringify(history)); }, [history]);
  useEffect(() => { localStorage.setItem('iiq_username', userName); }, [userName]);
  useEffect(() => { if (userEmail) localStorage.setItem('iiq_user_email', userEmail); }, [userEmail]);
  useEffect(() => { localStorage.setItem('iiq_audit_logs', JSON.stringify(auditLogs)); }, [auditLogs]);
  useEffect(() => { localStorage.setItem('iiq_drills', JSON.stringify(drills)); }, [drills]);
  useEffect(() => { localStorage.setItem('iiq_growth_records', JSON.stringify(growthRecords)); }, [growthRecords]);
  useEffect(() => { localStorage.setItem('iiq_api_keys', JSON.stringify(apiKeys)); }, [apiKeys]);
  useEffect(() => { localStorage.setItem('iiq_notification_settings', JSON.stringify(notificationSettings)); }, [notificationSettings]);

  // Real-time synchronization of API Keys from Firestore 'settings/apiKeys'.
  // This ensures all devices/tabs stay in sync with cloud-saved keys and prevents loss on page refresh.
  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'settings', 'apiKeys'), (snap) => {
      if (snap.exists()) {
        const remote = snap.data() as ApiKeySettings;
        setApiKeys((prev) => {
          const merged: ApiKeySettings = normalizeApiKeySettings({
            anthropicApiKey: remote.anthropicApiKey || prev.anthropicApiKey || '',
            geminiApiKey: remote.geminiApiKey || prev.geminiApiKey || '',
            openrouterApiKey: remote.openrouterApiKey || prev.openrouterApiKey || '',
            openrouterImageApiKey: remote.openrouterImageApiKey || prev.openrouterImageApiKey || '',
            openrouterModel: remote.openrouterModel || prev.openrouterModel || '',
            openrouterImageModel: remote.openrouterImageModel || prev.openrouterImageModel || '',
            claudeEnabled: remote.claudeEnabled !== undefined ? remote.claudeEnabled : (prev.claudeEnabled !== undefined ? prev.claudeEnabled : true),
            geminiEnabled: remote.geminiEnabled !== undefined ? remote.geminiEnabled : (prev.geminiEnabled !== undefined ? prev.geminiEnabled : true),
            openrouterEnabled: remote.openrouterEnabled !== undefined ? remote.openrouterEnabled : (prev.openrouterEnabled !== undefined ? prev.openrouterEnabled : true),
            openrouterImageEnabled: remote.openrouterImageEnabled !== undefined ? remote.openrouterImageEnabled : (prev.openrouterImageEnabled !== undefined ? prev.openrouterImageEnabled : true),
            updatedAt: remote.updatedAt || prev.updatedAt || Date.now(),
            updatedBy: remote.updatedBy || prev.updatedBy || 'Cloud Database',
          });
          return merged;
        });
      }
    }, (err) => {
      console.warn('Real-time API key settings snapshot warning:', err);
    });

    return () => unsub();
  }, []);

  // Save API keys locally and push to Firestore with conflict prevention
  const handleUpdateApiKeys = async (newKeys: ApiKeySettings) => {
    let remoteKeys: ApiKeySettings = {};
    try {
      const snap = await getDoc(doc(db, 'settings', 'apiKeys'));
      if (snap.exists()) {
        remoteKeys = snap.data() as ApiKeySettings;
      }
    } catch (_e) {}

    const merged: ApiKeySettings = normalizeApiKeySettings({
      ...remoteKeys,
      ...apiKeys,
      ...newKeys,
      updatedAt: Date.now(),
      updatedBy: userEmail || 'Administrator',
    });

    // Remove any undefined keys before sending to Firestore
    const cleanPayload: Record<string, any> = {};
    Object.entries(merged).forEach(([k, v]) => {
      if (v !== undefined) {
        cleanPayload[k] = v;
      }
    });

    setApiKeys(merged);
    try {
      await setDoc(doc(db, 'settings', 'apiKeys'), cleanPayload, { merge: true });
      showSaveToast('AI API Keys & Settings saved', 'Synced to Team Cloud Database', 'saved');
    } catch (err) {
      console.warn('Error saving API keys to Firestore:', err);
      showSaveToast('AI API Keys saved locally', 'Local storage active', 'saved');
    }
  };

  // Real-time synchronization of Notification / SMTP settings from Firestore
  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'settings', 'notifications'), (snap) => {
      if (snap.exists()) {
        const remote = snap.data() as NotificationSettings;
        setNotificationSettings((prev) => ({ ...prev, ...remote }));
      }
    }, (err) => {
      console.warn('Real-time notification settings snapshot warning:', err);
    });

    return () => unsub();
  }, []);

  // Save notification/SMTP settings locally and push (best-effort) to Firestore.
  const handleUpdateNotificationSettings = async (updates: NotificationSettings) => {
    let remoteNotifs: NotificationSettings = { emailEnabled: true, pulseEnabled: true, pushEnabled: false };
    try {
      const snap = await getDoc(doc(db, 'settings', 'notifications'));
      if (snap.exists()) {
        remoteNotifs = snap.data() as NotificationSettings;
      }
    } catch (_e) {}

    const merged: NotificationSettings = {
      ...remoteNotifs,
      ...notificationSettings,
      ...updates,
      updatedAt: Date.now(),
      updatedBy: userEmail || 'Administrator',
    };
    setNotificationSettings(merged);
    try {
      await setDoc(doc(db, 'settings', 'notifications'), merged, { merge: true });
      showSaveToast('Notification Settings saved', 'Synced to Team Cloud Database', 'saved');
    } catch (err) {
      console.warn('Error saving notification settings to Firestore:', err);
      showSaveToast('Notification Settings saved locally', 'Local storage active', 'saved');
    }
  };
  useEffect(() => { localStorage.setItem('iiq_training_state', JSON.stringify(trainingState)); }, [trainingState]);
  useEffect(() => { localStorage.setItem('iiq_teams', JSON.stringify(teams)); }, [teams]);
  useEffect(() => { localStorage.setItem('iiq_users', JSON.stringify(users)); }, [users]);
  useEffect(() => { if (activeTeamId) localStorage.setItem('iiq_active_team_id', activeTeamId); }, [activeTeamId]);
  useEffect(() => { localStorage.setItem('iiq_saved_lineups', JSON.stringify(savedLineups)); }, [savedLineups]);
  useEffect(() => { if (lastSyncedAt) localStorage.setItem('iiq_last_synced_at', String(lastSyncedAt)); }, [lastSyncedAt]);

  // Auto-persist per-team isolated cache whenever active team state changes
  useEffect(() => {
    if (!activeTeamId) return;
    const teamCache = {
      players: players.length > 0 ? players : normalizePlayers(DEFAULT_PLAYERS),
      lineup,
      score,
      gameInfo,
      rotations,
      plans,
      activePlanIds,
      history,
      savedLineups,
      drills: sanitizeDrillList(drills),
      growthRecords,
      trainingState,
    };
    try {
      localStorage.setItem(`iiq_team_data_${activeTeamId}`, JSON.stringify(teamCache));
    } catch (e) {
      console.warn("Error saving team cache:", e);
    }
  }, [activeTeamId, players, lineup, score, gameInfo, rotations, plans, activePlanIds, history, savedLineups, drills, growthRecords, trainingState]);

  // NOTE: gameInfo.team is the scoreboard label on the Scoring screen for a
  // single match — it is intentionally NOT wired back into the shared team
  // roster name anymore. It previously was (via a useEffect keyed on any
  // gameInfo.team change), which meant editing that one text field, or even
  // loading a stale cached gameInfo.team during a team switch/resync, would
  // silently rewrite the team's name in the shared Firestore 'teams'
  // collection for every device. That's what caused team names to change on
  // their own. Renaming a team is now only ever done explicitly via
  // Admin > Teams (handleRenameTeam -> handleUpdateTeams), which is the single
  // source of truth for the roster name.

  // Sync sound & haptic preferences to localStorage
  useEffect(() => { localStorage.setItem('iiq_sound_enabled', String(soundEnabled)); }, [soundEnabled]);
  useEffect(() => { localStorage.setItem('iiq_sound_volume', String(soundVolume)); }, [soundVolume]);
  useEffect(() => { localStorage.setItem('iiq_sound_tone', soundTone); }, [soundTone]);
  useEffect(() => { localStorage.setItem('iiq_haptic_enabled', String(hapticEnabled)); }, [hapticEnabled]);
  useEffect(() => { localStorage.setItem('iiq_haptic_pattern', hapticPattern); }, [hapticPattern]);

  // Helper to enforce 1-account-per-email rule by deduplicating UserProfile records
  const deduplicateUserProfiles = (userList: UserProfile[]): UserProfile[] => {
    if (!Array.isArray(userList)) return [];
    const emailMap = new Map<string, UserProfile>();
    const noEmailList: UserProfile[] = [];

    for (const u of userList) {
      if (!u || !u.uid) continue;
      const normEmail = (u.email || '').trim().toLowerCase();

      if (!normEmail) {
        noEmailList.push(u);
        continue;
      }

      if (!emailMap.has(normEmail)) {
        emailMap.set(normEmail, { ...u, email: normEmail });
      } else {
        const existing = emailMap.get(normEmail)!;
        const existingIsActive = existing.status === 'Active' || !existing.status;
        const currentIsActive = u.status === 'Active' || !u.status;
        const existingIsInvite = existing.uid.startsWith('invite-');
        const currentIsInvite = u.uid.startsWith('invite-');

        let primary: UserProfile;
        let secondary: UserProfile;

        if (existingIsActive && !currentIsActive) {
          primary = existing;
          secondary = u;
        } else if (!existingIsActive && currentIsActive) {
          primary = u;
          secondary = existing;
        } else if (!existingIsInvite && currentIsInvite) {
          primary = existing;
          secondary = u;
        } else if (existingIsInvite && !currentIsInvite) {
          primary = u;
          secondary = existing;
        } else {
          primary = existing;
          secondary = u;
        }

        const mergedTeamIds = Array.from(new Set([...(primary.teamIds || []), ...(secondary.teamIds || [])]));
        const mergedAllowed = Array.from(new Set([...(primary.allowedFeatures || []), ...(secondary.allowedFeatures || [])]));

        emailMap.set(normEmail, {
          ...primary,
          email: normEmail,
          teamIds: mergedTeamIds,
          allowedFeatures: mergedAllowed.length > 0 ? mergedAllowed : primary.allowedFeatures,
        });
      }
    }

    return [...Array.from(emailMap.values()), ...noEmailList];
  };

  // Firebase auth, profile sync, and session initialization
  useEffect(() => {
    let active = true;

    const handleAuthenticatedUser = (user: User) => {
      if (!active) return;
      setCurrentUser(user);
      
      // ONLY write user profile records to Firestore for registered non-anonymous users with emails.
      if (user.email && !user.isAnonymous) {
        const normEmail = user.email.trim().toLowerCase();
        const userRef = doc(db, 'users', user.uid);

        getDoc(userRef).then((snap) => {
          if (!active) return;
          if (!snap.exists()) {
            // Check if there is an existing pending invite or profile doc with the same email to merge
            getDocs(collection(db, 'users')).then((querySnap) => {
              let duplicateDocId: string | null = null;
              let existingData: any = null;

              querySnap.forEach((docSnap) => {
                const data = docSnap.data();
                if (data && data.email && data.email.trim().toLowerCase() === normEmail && docSnap.id !== user.uid) {
                  duplicateDocId = docSnap.id;
                  existingData = data;
                }
              });

              if (duplicateDocId && existingData) {
                // Transfer existing account/invite data into the active authenticated UID
                setDoc(userRef, {
                  ...existingData,
                  uid: user.uid,
                  email: normEmail,
                  name: user.displayName || existingData.name || userName || 'Coach Andrew',
                  status: 'Active',
                }).then(() => {
                  if (duplicateDocId) {
                    deleteDoc(doc(db, 'users', duplicateDocId)).catch(() => {});
                  }
                }).catch(() => {});
              } else {
                // Create fresh profile for new users with Provisional role and temporary Demo Team
                // access so they have something to explore. The Demo Team is automatically
                // removed the moment an admin assigns them to a real team (see handleAssignTeamToUser).
                setDoc(userRef, {
                  uid: user.uid,
                  email: normEmail,
                  name: user.displayName || userName || 'New User',
                  role: 'Provisional',
                  teamIds: [DEMO_TEAM_ID],
                  allowedFeatures: [],
                  status: 'Active',
                }).catch(() => {});
              }
            }).catch(() => {});
          }
        }).catch(() => {});
      }
    };

    const unsub = onAuthStateChanged(auth, (user) => {
      if (user) {
        handleAuthenticatedUser(user);
      } else {
        const savedEmail = localStorage.getItem('iiq_user_email');
        ensureFirebaseAuthSession(savedEmail || undefined)
          .then((usr) => {
            if (active && usr) console.log('Firebase Auth Session Active:', usr.email || usr.uid);
          })
          .catch(() => {
            const fallbackUid = localStorage.getItem('iiq_fallback_uid') || `local_${Math.random().toString(36).substr(2, 9)}`;
            localStorage.setItem('iiq_fallback_uid', fallbackUid);
            
            const fallbackUser = {
              uid: fallbackUid,
              email: savedEmail || '',
              displayName: userName || 'Coach Andrew',
              isAnonymous: true,
            } as any;

            if (active) {
              setCurrentUser(fallbackUser);
            }
          });
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, [userName]);

  // Real-time Firestore users synchronization with local preservation & merging
  useEffect(() => {
    const usersRef = collection(db, 'users');
    const unsubscribe = onSnapshot(usersRef, (snapshot) => {
      const remoteUsers: UserProfile[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (data && data.uid) {
          remoteUsers.push({
            uid: data.uid,
            email: data.email || '',
            name: data.name || '',
            role: data.role || 'Coach',
            teamIds: Array.isArray(data.teamIds) ? data.teamIds : [],
            status: data.status || 'Active',
            invitedBy: data.invitedBy || '',
            invitedAt: data.invitedAt || 0,
            inviteCode: data.inviteCode || '',
          });
        }
      });

      setUsers((prevUsers) => {
        // Same principle as the teams listener above: Firestore is the single
        // source of truth for which users EXIST. Merging in anything ever seen
        // locally/in-memory made deletions impossible to keep — deleting one
        // coach, then a second, would resurrect the first the moment this
        // listener fired again for the unrelated change.
        const isOfflineWithNoData =
          snapshot.metadata.fromCache &&
          remoteUsers.length === 0 &&
          (!Array.isArray(prevUsers) || prevUsers.length === 0);

        let merged: UserProfile[];
        if (isOfflineWithNoData) {
          let cachedLocalUsers: UserProfile[] = [];
          try {
            const raw = localStorage.getItem('iiq_users');
            if (raw) cachedLocalUsers = JSON.parse(raw);
          } catch (e) {
            console.warn("Error reading iiq_users from localStorage:", e);
          }
          merged = deduplicateUserProfiles(Array.isArray(cachedLocalUsers) ? cachedLocalUsers : []);
        } else {
          merged = deduplicateUserProfiles(remoteUsers);
        }

        if (merged.length === 0) {
          merged.push({ uid: 'u1', email: 'coach@example.com', name: userName || 'Coach Andrew', role: 'Admin', teamIds: ['team1'] });
        }

        if (JSON.stringify(prevUsers) === JSON.stringify(merged)) {
          return prevUsers;
        }
        localStorage.setItem('iiq_users', JSON.stringify(merged));
        return merged;
      });
    }, (_error) => {
      // Quiet fallback when offline or initializing
    });

    return () => unsubscribe();
  }, []);

  // Check for URL ?invite=<code> parameter on mount and when users list is populated
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const inviteCode = params.get('invite');
    if (!inviteCode || !Array.isArray(users) || users.length === 0) return;

    const matchedInvite = users.find(u => u.inviteCode === inviteCode && u.status === 'Pending');
    const signedInEmail = currentUser?.email?.trim().toLowerCase();
    if (matchedInvite && signedInEmail && matchedInvite.email.trim().toLowerCase() === signedInEmail && !pendingInviteToAccept) {
      setPendingInviteToAccept(matchedInvite);
      setAcceptingInviteName(matchedInvite.name);
    }
  }, [users, pendingInviteToAccept, currentUser]);

  const handleAcceptInviteConfirm = async () => {
    if (!pendingInviteToAccept) return;
    if (!currentUser?.email || currentUser.email.trim().toLowerCase() !== pendingInviteToAccept.email.trim().toLowerCase()) {
      alert('This invitation is for a different email address. Sign in with the invited account first.');
      return;
    }
    if (!acceptingInviteName.trim()) {
      alert('Please enter your full name.');
      return;
    }

    setIsAcceptingInvite(true);
    try {
      const uid = currentUser?.uid || `local_${Math.random().toString(36).substr(2, 9)}`;
      
      // Write new active user profile to Firestore (associated with active authenticated uid)
      await setDoc(doc(db, 'users', uid), {
        uid,
        email: pendingInviteToAccept.email.trim().toLowerCase(),
        name: acceptingInviteName.trim(),
        role: pendingInviteToAccept.role,
        teamIds: pendingInviteToAccept.teamIds || [],
        inviteCode: pendingInviteToAccept.inviteCode,
        status: 'Active',
      });

      // Delete the temporary invitation record
      await deleteDoc(doc(db, 'users', pendingInviteToAccept.uid));

      // Update local settings & active user representation
      setUserName(acceptingInviteName.trim());
      localStorage.setItem('iiq_username', acceptingInviteName.trim());

      if (pendingInviteToAccept.teamIds && pendingInviteToAccept.teamIds.length > 0) {
        const assignedTeamId = pendingInviteToAccept.teamIds[0];
        setActiveTeamId(assignedTeamId);
        localStorage.setItem('iiq_active_team_id', assignedTeamId);
      }

      logAudit(`Accepted invitation as ${pendingInviteToAccept.role} (${acceptingInviteName.trim()})`);
      alert(`Welcome, ${acceptingInviteName.trim()}! Your invitation has been successfully accepted.`);

      // Clear the query parameter from address bar
      const url = new URL(window.location.href);
      url.searchParams.delete('invite');
      window.history.replaceState({}, document.title, url.toString());

      setPendingInviteToAccept(null);
    } catch (err: any) {
      console.error("Error accepting invitation:", err);
      alert(`Failed to accept invitation: ${err.message}`);
    } finally {
      setIsAcceptingInvite(false);
    }
  };

  const handleDeclineInvite = () => {
    // Clear URL param without deleting invitation
    const url = new URL(window.location.href);
    url.searchParams.delete('invite');
    window.history.replaceState({}, document.title, url.toString());
    setPendingInviteToAccept(null);
  };

  const handleUpdateUsers = async (newUsers: UserProfile[]) => {
    if (!Array.isArray(newUsers)) return;
    const cleanUsers = deduplicateUserProfiles(newUsers);

    const currentUids = new Set(cleanUsers.map(u => u.uid));
    const currentUsers = Array.isArray(users) ? users : [];
    const deletedUsers = currentUsers.filter(u => !currentUids.has(u.uid));

    // Update local state immediately so the UI reflects the change right away,
    // instead of waiting on a full round-trip to Firestore for every toggle.
    setUsers(cleanUsers);

    // Fire all Firestore writes in parallel rather than one-at-a-time — awaiting
    // each write sequentially in a loop was the main cause of toggles feeling
    // slow to save, especially with more than a couple of coaches on the roster.
    const deletions = deletedUsers.map((u) =>
      deleteDoc(doc(db, 'users', u.uid)).catch(e => console.warn("Error deleting user from Firestore:", e))
    );

    const updates = cleanUsers
      .filter((u) => {
        const oldU = currentUsers.find(old => old.uid === u.uid);
        return !oldU || JSON.stringify(oldU) !== JSON.stringify(u);
      })
      .map((u) =>
        // IMPORTANT: every field the UI can actually change must be listed here —
        // a field missing from this payload is silently never persisted, so the
        // next Firestore snapshot refresh reverts it back to whatever was there
        // before. allowedFeatures was missing here previously (and this write had
        // no { merge: true }, so it fully replaced the document each time) — that's
        // exactly why toggling one feature off, then another, kept "re-activating"
        // the first one moments later.
        setDoc(doc(db, 'users', u.uid), {
          uid: u.uid,
          email: u.email,
          name: u.name,
          role: u.role,
          teamIds: u.teamIds || [],
          status: u.status || 'Active',
          invitedBy: u.invitedBy || '',
          invitedAt: u.invitedAt || 0,
          inviteCode: u.inviteCode || '',
          allowedFeatures: u.allowedFeatures ?? null,
        }, { merge: true }).catch(e => console.warn("Error syncing user to Firestore:", e))
      );

    await Promise.all([...deletions, ...updates]);
    showSaveToast('Coach & user profile saved', 'Synced to Cloud Database', 'saved');
  };

  // Real-time Firestore document subscriber (Downstream sync)
  useEffect(() => {
    if (!activeTeamId) return;

    setCloudConnected(false);
    // Block upstream sync while changing active team
    isSyncingFromServerRef.current = true;
    setIsSyncingFromServer(true);

    const docRef = doc(db, 'teams', activeTeamId);

    const unsubscribe = onSnapshot(docRef, (docSnap) => {
      const currentTeams = Array.isArray(teams) ? teams : [];
      const isInitialLoad = currentTeamSyncedIdRef.current !== activeTeamId;
      const activeTeamObj = currentTeams.find(t => t.id === activeTeamId);

      // Attempt to read local cache as fallback for offline or unpopulated documents
      let cachedLocalData: any = null;
      let cachedLocalPlayers: Player[] = [];
      try {
        const cacheObj = localStorage.getItem(`iiq_team_data_${activeTeamId}`);
        if (cacheObj) {
          cachedLocalData = JSON.parse(cacheObj);
          if (Array.isArray(cachedLocalData.players) && cachedLocalData.players.length > 0) {
            cachedLocalPlayers = normalizePlayers(cachedLocalData.players);
          }
        }
        if (cachedLocalPlayers.length === 0) {
          const legacyPlayers = localStorage.getItem('iiq_players');
          if (legacyPlayers) {
            const parsed = JSON.parse(legacyPlayers);
            if (Array.isArray(parsed) && parsed.length > 0) {
              cachedLocalPlayers = normalizePlayers(parsed);
            }
          }
        }
      } catch (e) {
        console.warn("Failed reading local cache for players:", e);
      }

      if (docSnap.exists()) {
        const data = docSnap.data();
        
        // Mark that we are applying remote updates using ref and state (Only during initial load of this team)
        if (isInitialLoad) {
          isSyncingFromServerRef.current = true;
          setIsSyncingFromServer(true);
        }

        // The Demo Team is a sandbox every Provisional/new user lands on. If
        // its doc hasn't been seeded with the sample squad/games/lineup yet
        // (first-ever load, or a doc that was auto-created blank before this
        // sample data existed), inject the sample dataset right here — the
        // exact place this data actually gets loaded into the app — instead
        // of via a separate effect that could race this listener and lose.
        // The `sampleDataSeeded` marker (persisted below) makes this run
        // at most once per demo doc, so it never clobbers real edits.
        const isDemoUnseeded = activeTeamId === DEMO_TEAM_ID && data.sampleDataSeeded !== true;

        const remoteTeamName = data.name || data.gameInfo?.team;
        const bestTeamName = (activeTeamObj?.name && !['Unnamed Squad', 'New Team'].includes(activeTeamObj.name))
          ? activeTeamObj.name
          : ((remoteTeamName && !['Unnamed Squad', 'New Team'].includes(remoteTeamName)) ? remoteTeamName : 'My Squad');

        const activePlayers = isDemoUnseeded
          ? normalizePlayers(DEMO_TEAM_SAMPLE_PLAYERS)
          : ((data.players && Array.isArray(data.players) && data.players.length > 0)
              ? normalizePlayers(data.players)
              : (cachedLocalPlayers.length > 0
                  ? cachedLocalPlayers
                  : (players.length > 0 ? players : normalizePlayers(DEFAULT_PLAYERS))));

        const activeLineup = isDemoUnseeded
          ? normalizeLineup(DEMO_TEAM_SAMPLE_LINEUP)
          : ((data.lineup && typeof data.lineup === 'object' && !Array.isArray(data.lineup)) ? data.lineup : (cachedLocalData?.lineup || {}));
        const defaultScore: Score = {
          quarter: 1,
          home: { goals: 0, behinds: 0, quarters: [{ g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }] },
          away: { goals: 0, behinds: 0, quarters: [{ g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }] },
        };
        const activeScore = (data.score && typeof data.score === 'object' && !Array.isArray(data.score)) ? data.score : (cachedLocalData?.score || defaultScore);
        const activeGameInfo = (data.gameInfo && typeof data.gameInfo === 'object' && !Array.isArray(data.gameInfo))
          ? { ...data.gameInfo, team: data.gameInfo.team || bestTeamName }
          : (cachedLocalData?.gameInfo || { team: bestTeamName, round: 'Round 1', date: new Date().toISOString().slice(0, 10), opponent: '' });
        const activeRotations = (data.rotations && Array.isArray(data.rotations)) ? data.rotations : (cachedLocalData?.rotations || []);
        const activePlans = (data.plans && Array.isArray(data.plans)) ? data.plans : (cachedLocalData?.plans || [{ id: 'plan1', name: 'Q1 Rotation' }]);
        const activePlanIdsLoaded = (data.activePlanIds && Array.isArray(data.activePlanIds) && data.activePlanIds.some((id: string) => activePlans.some(p => p.id === id)))
          ? data.activePlanIds
          : activePlans.map((p: any) => p.id);
        const activeHistory = isDemoUnseeded
          ? DEMO_TEAM_SAMPLE_HISTORY
          : ((data.history && Array.isArray(data.history)) ? data.history : (cachedLocalData?.history || []));
        const activeSavedLineups = isDemoUnseeded
          ? DEMO_TEAM_SAMPLE_SAVED_LINEUPS
          : ((data.savedLineups && Array.isArray(data.savedLineups)) ? data.savedLineups : (cachedLocalData?.savedLineups || []));
        const activeDrills = (data.drills && Array.isArray(data.drills)) ? parseDrillList(data.drills) : (cachedLocalData?.drills || []);
        const activeGrowthRecords = (data.growthRecords && Array.isArray(data.growthRecords) && data.growthRecords.length > 0)
          ? data.growthRecords
          : (isDemoUnseeded ? DEMO_TEAM_SAMPLE_GROWTH_RECORDS : (cachedLocalData?.growthRecords || DEFAULT_GROWTH_RECORDS));
        const defaultTrainingState: TrainingState = {
          view: 'library',
          filter: 'All',
          activeId: 'one-v-one-kick-tennis',
          step: 0,
          motionPaused: false,
          plans: [],
          activePlanId: null,
        };
        const activeTrainingState = (data.trainingState && typeof data.trainingState === 'object' && !Array.isArray(data.trainingState))
          ? data.trainingState
          : (cachedLocalData?.trainingState || defaultTrainingState);

        const incomingDataToSync = {
          id: activeTeamId,
          name: bestTeamName,
          players: activePlayers,
          lineup: activeLineup,
          score: activeScore,
          gameInfo: activeGameInfo,
          rotations: activeRotations,
          plans: activePlans,
          activePlanIds: activePlanIdsLoaded,
          history: activeHistory,
          savedLineups: activeSavedLineups,
          drills: sanitizeDrillList(activeDrills),
          growthRecords: activeGrowthRecords,
          trainingState: activeTrainingState,
        };

        lastPublishedSerializedRef.current = JSON.stringify(incomingDataToSync);

        setPlayers(activePlayers);
        setLineup(activeLineup);
        setScore(activeScore);
        setGameInfo(activeGameInfo);
        setRotations(activeRotations);
        setPlans(activePlans);
        setActivePlanIds(activePlanIdsLoaded);
        setHistory(activeHistory);
        setSavedLineups(activeSavedLineups);
        setDrills(activeDrills);
        if (data.growthRecords || cachedLocalData?.growthRecords) setGrowthRecords(activeGrowthRecords);
        setTrainingState(activeTrainingState);

        // Persist the demo sample seed back to Firestore (merge, so it never
        // touches the doc's profile fields like showTraining/name) and mark
        // it seeded so this branch is a no-op on every subsequent load.
        if (isDemoUnseeded) {
          setDoc(doc(db, 'teams', DEMO_TEAM_ID), {
            ...incomingDataToSync,
            sampleDataSeeded: true,
            updatedAt: Date.now(),
          }, { merge: true }).catch((err) => console.warn('Demo team seed: cloud write notice:', err));
          try {
            localStorage.setItem(`iiq_team_data_${DEMO_TEAM_ID}`, JSON.stringify(incomingDataToSync));
          } catch (e) {
            console.warn('Demo team seed: failed to write local cache:', e);
          }
        }

        setLastSyncedAt(data.updatedAt || Date.now());
        setCloudConnected(true);

        // Mark activeTeamId as fully downloaded
        currentTeamSyncedIdRef.current = activeTeamId;

        // Reset the server-sync flag after states have processed
        if (isInitialLoad) {
          setTimeout(() => {
            isSyncingFromServerRef.current = false;
            setIsSyncingFromServer(false);
          }, 800);
        } else {
          isSyncingFromServerRef.current = false;
          setIsSyncingFromServer(false);
        }
      } else {
        // Document does not exist in Firestore yet (new team). Check local cache or use defaults!
        setCloudConnected(true);
        setLastSyncedAt(Date.now());

        const isNewDemoTeam = activeTeamId === DEMO_TEAM_ID;
        const bestTeamName = isNewDemoTeam
          ? 'Demo Team'
          : ((activeTeamObj?.name && !['Unnamed Squad', 'New Team'].includes(activeTeamObj.name)) ? activeTeamObj.name : 'My Squad');

        const freshPlayers: Player[] = isNewDemoTeam
          ? normalizePlayers(DEMO_TEAM_SAMPLE_PLAYERS)
          : ((cachedLocalPlayers.length > 0)
              ? cachedLocalPlayers
              : createFreshSquadForTeam(activeTeamId));

        const freshScore: Score = cachedLocalData?.score || {
          quarter: 1,
          home: { goals: 0, behinds: 0, quarters: [{ g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }] },
          away: { goals: 0, behinds: 0, quarters: [{ g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }] },
        };
        const freshGameInfo: GameInfo = cachedLocalData?.gameInfo || {
          team: bestTeamName,
          round: 'Round 1',
          date: new Date().toISOString().slice(0, 10),
          opponent: '',
        };
        const defaultPlanId = `plan-${activeTeamId}-q1`;
        const freshPlans = cachedLocalData?.plans || [{ id: defaultPlanId, name: 'Q1 Rotation' }];
        const freshActivePlanIds = cachedLocalData?.activePlanIds || [defaultPlanId];
        const freshTrainingState: TrainingState = cachedLocalData?.trainingState || {
          view: 'library',
          filter: 'All',
          activeId: 'one-v-one-kick-tennis',
          step: 0,
          motionPaused: false,
          plans: [],
          activePlanId: null,
        };
        const freshLineup = isNewDemoTeam ? normalizeLineup(DEMO_TEAM_SAMPLE_LINEUP) : (cachedLocalData?.lineup || {});
        const freshHistory = isNewDemoTeam ? DEMO_TEAM_SAMPLE_HISTORY : (cachedLocalData?.history || []);
        const freshSavedLineups = isNewDemoTeam ? DEMO_TEAM_SAMPLE_SAVED_LINEUPS : (cachedLocalData?.savedLineups || []);
        const freshGrowthRecords = isNewDemoTeam
          ? DEMO_TEAM_SAMPLE_GROWTH_RECORDS
          : (cachedLocalData?.growthRecords || DEFAULT_GROWTH_RECORDS);

        const initialDataToSync = {
          id: activeTeamId,
          name: bestTeamName,
          players: freshPlayers,
          lineup: freshLineup,
          score: freshScore,
          gameInfo: freshGameInfo,
          rotations: cachedLocalData?.rotations || [],
          plans: freshPlans,
          activePlanIds: freshActivePlanIds,
          history: freshHistory,
          savedLineups: freshSavedLineups,
          drills: sanitizeDrillList(drills),
          growthRecords: freshGrowthRecords,
          trainingState: freshTrainingState,
        };

        lastPublishedSerializedRef.current = JSON.stringify(initialDataToSync);

        setPlayers(freshPlayers);
        setLineup(freshLineup);
        setScore(freshScore);
        setGameInfo(freshGameInfo);
        setSavedLineups(freshSavedLineups);
        setHistory(freshHistory);
        setRotations(cachedLocalData?.rotations || []);
        setPlans(freshPlans);
        setActivePlanIds(freshActivePlanIds);
        setTrainingState(freshTrainingState);

        setDoc(docRef, {
          ...initialDataToSync,
          ...(isNewDemoTeam ? { sampleDataSeeded: true } : {}),
          updatedAt: Date.now(),
        }).catch(err => console.warn("Error creating team doc:", err.message));

        if (isNewDemoTeam) {
          try {
            localStorage.setItem(`iiq_team_data_${DEMO_TEAM_ID}`, JSON.stringify(initialDataToSync));
          } catch (e) {
            console.warn('Demo team seed: failed to write local cache:', e);
          }
        }

        currentTeamSyncedIdRef.current = activeTeamId;

        if (isInitialLoad) {
          setTimeout(() => {
            isSyncingFromServerRef.current = false;
            setIsSyncingFromServer(false);
          }, 800);
        } else {
          isSyncingFromServerRef.current = false;
          setIsSyncingFromServer(false);
        }
      }
    }, (_error) => {
      setCloudConnected(false);
      setTimeout(() => {
        isSyncingFromServerRef.current = false;
        setIsSyncingFromServer(false);
      }, 800);
    });

    return () => unsubscribe();
  }, [activeTeamId]);

  // Firestore document publisher with debounce (Upstream sync)
  useEffect(() => {
    // CRITICAL: Lock upstream publishing if server sync is active OR if activeTeamId has changed but downstream sync has not completed
    if (
      !activeTeamId ||
      isSyncingFromServer ||
      isSyncingFromServerRef.current ||
      currentTeamSyncedIdRef.current !== activeTeamId
    ) {
      return;
    }

    const currentTeams = Array.isArray(teams) ? teams : [];
    const dataToSync = {
      id: activeTeamId,
      name: currentTeams.find(t => t.id === activeTeamId)?.name || 'New Team',
      players: Array.isArray(players) ? players : [],
      lineup,
      score,
      gameInfo,
      rotations,
      plans,
      activePlanIds,
      history,
      savedLineups,
      drills: sanitizeDrillList(drills),
      growthRecords,
      trainingState,
    };

    const currentSerialized = JSON.stringify(dataToSync);

    // CRITICAL: Skip publishing if payload has not changed since last snapshot or last write
    if (lastPublishedSerializedRef.current === currentSerialized) {
      return;
    }

    const docRef = doc(db, 'teams', activeTeamId);

    const timer = setTimeout(() => {
      lastPublishedSerializedRef.current = currentSerialized;
      const cleanPayload = JSON.parse(JSON.stringify({ ...dataToSync, updatedAt: Date.now() }));
      setDoc(docRef, cleanPayload)
        .then(() => {
          setLastSyncedAt(Date.now());
          setCloudConnected(true);
        })
        .catch((err) => {
          console.warn('Firestore write deferred:', err.message);
          setCloudConnected(false);
        });
    }, 1000); // 1.0 second debounce

    return () => clearTimeout(timer);
  }, [players, lineup, score, gameInfo, rotations, plans, activePlanIds, history, savedLineups, drills, growthRecords, trainingState, activeTeamId, isSyncingFromServer]);

  // Log audit helper
  const logAudit = (action: string) => {
    const entry: AuditLogEntry = {
      ts: Date.now(),
      user: userName || 'Admin',
      action,
    };
    setAuditLogs((prev) => [entry, ...prev].slice(0, 200));
  };

  const handleLogout = (reason: string) => {
    localStorage.removeItem('iiq_authenticated');
    localStorage.removeItem('iiq_user_email');
    setUserEmail('');
    setIsAuthenticated(false);
    logAudit(reason);
  };

  // Inactivity timeout handling (10 minutes)
  useEffect(() => {
    if (!isAuthenticated || isTimedOut) return;

    let timeoutTimer: NodeJS.Timeout;

    const resetTimer = () => {
      clearTimeout(timeoutTimer);
      // 10 minutes = 10 * 60 * 1000 = 600,000 ms
      timeoutTimer = setTimeout(() => {
        localStorage.removeItem('iiq_authenticated');
        localStorage.setItem('iiq_session_timed_out', 'true');
        setIsAuthenticated(false);
        setIsTimedOut(true);
        logAudit('Session automatically terminated due to 10 minutes of complete inactivity.');
      }, 600000);
    };

    resetTimer();

    const activityEvents = [
      'mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart', 'click'
    ];

    const handleUserActivity = () => {
      resetTimer();
    };

    activityEvents.forEach(event => {
      window.addEventListener(event, handleUserActivity);
    });

    return () => {
      clearTimeout(timeoutTimer);
      activityEvents.forEach(event => {
        window.removeEventListener(event, handleUserActivity);
      });
    };
  }, [isAuthenticated, isTimedOut]);

  const TAB_ALIASES: Record<string, string> = {
    gameday: 'lineup',
    'game-day': 'lineup',
    plan: 'lineup',
  };

  const TAB_BREADCRUMBS: Record<string, { label: string; icon: string }> = {
    summary: { label: 'Summary Dashboard', icon: '📊' },
    lineup: { label: 'Game Day Scorecard & Pitch', icon: '🏉' },
    rotations: { label: 'Rotations & Plan Builder', icon: '🔄' },
    rules: { label: 'Junior AFL Rules Reference', icon: '📖' },
    jarvis: { label: 'JARVIS AI Assistant', icon: '🤖' },
    team: { label: 'Team Roster & Squad', icon: '👥' },
    chat: { label: 'Team Chat & Channels', icon: '💬' },
    directory: { label: 'Player Lookup', icon: '🔎' },
    growth: { label: 'Player Growth & Testing', icon: '📈' },
    training: { label: 'Training & Tactical Drills', icon: '📘' },
    history: { label: 'Saved Game History', icon: '📜' },
    scoring: { label: 'Scoring & Game Analytics', icon: '📊' },
    admin: { label: 'Admin & Cloud Security', icon: '🛡️' },
    settings: { label: 'Settings & Preferences', icon: '⚙️' },
  };

  // Tactical screens where the sidebar automatically collapses to provide maximum field workspace
  const AUTO_MINIMIZE_TABS = new Set(['rotations', 'lineup', 'plan', 'training', 'scoring']);

  // Click & Focus Tab Reset logic (Training button opens library view!)
  const handleSelectTab = (tabId: string) => {
    const resolvedTab = TAB_ALIASES[tabId] || tabId;
    if (activeTab !== resolvedTab) {
      setPreviousTab(activeTab);
      setActiveTab(resolvedTab);
    }
    setMobileMenuOpen(false);
    setMobileMenuSearch('');

    // Auto-minimise left menu for high-density tactical screens (rotations, gameday, training, scoring)
    if (AUTO_MINIMIZE_TABS.has(resolvedTab)) {
      setSidebarCollapsed(true);
    }

    if (resolvedTab === 'training') {
      setTrainingState((prev) => ({
        ...prev,
        view: 'library', // Always opens library view when Training tab is clicked!
      }));
    }
  };

  // Toggle running state of single plan
  const handleTogglePlanRunning = (planId: string) => {
    if (activePlanIds.includes(planId)) {
      setActivePlanIds(activePlanIds.filter((id) => id !== planId));
      logAudit(`Paused rotation plan: ${plans.find((p) => p.id === planId)?.name}`);
    } else {
      if (activePlanIds.length >= 4) {
        alert('You can run up to 4 plans at once.');
        return;
      }
      setActivePlanIds([...activePlanIds, planId]);
      logAudit(`Running rotation plan: ${plans.find((p) => p.id === planId)?.name}`);
    }
  };

  // Complete game and archive helper
  const handleCompleteGame = () => {
    if (!window.confirm('Finish this game and save it to history? All clock state & scores will be archived.')) return;

    // Build historical entry
    const archivedGame: GameHistory = {
      id: `game-${Date.now()}`,
      team: gameInfo.team || 'Opponent',
      round: gameInfo.round || 'Active Match',
      date: gameInfo.date || new Date().toISOString().slice(0, 10),
      score: { ...score },
      rotations: rotations.filter((r) => r.applied),
      lineup: { ...lineup },
      players: players.map((p) => ({
        id: p.id,
        name: p.name,
        nick: p.nick,
        number: p.number,
        active: p.active,
        bench: p.bench,
        slot: Object.keys(lineup).find((k) => lineup[k] === p.id) || '',
      })),
    };

    const nextHistory = [archivedGame, ...history];
    const nextLineup = {};
    const nextScore = {
      quarter: 1,
      home: { goals: 0, behinds: 0, quarters: [{ g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }] },
      away: { goals: 0, behinds: 0, quarters: [{ g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }] },
    };
    const nextRotations = rotations.map((r) => ({ ...r, applied: false, status: 'scheduled' as const }));
    const nextPlayers = players.map((p) => ({ ...p, active: 0, bench: 0 }));
    const activeTeamName = teams.find((t) => t.id === activeTeamId)?.name || 'My Squad';
    const nextGameInfo = { team: activeTeamName, round: 'Round 1', date: new Date().toISOString().slice(0, 10), opponent: '' };

    setHistory(nextHistory);
    setLineup(nextLineup);
    setScore(nextScore);
    setRotations(nextRotations);
    setPlayers(nextPlayers);
    setGameInfo(nextGameInfo);

    logAudit(`Archived game vs ${archivedGame.team} (${score.home.goals}.${score.home.behinds} to ${score.away.goals}.${score.away.behinds})`);

    handleForceSync({
      history: nextHistory,
      lineup: nextLineup,
      score: nextScore,
      rotations: nextRotations,
      players: nextPlayers,
      gameInfo: nextGameInfo,
    });

    setActiveTab('history');
  };

  // Quick save lineup template
  const handleSaveLineup = () => {
    const name = prompt('Save current field placements as a lineup template? Enter name:');
    if (!name || !name.trim()) return;

    const newTemplate: LineupTemplate = {
      id: `l-${Date.now()}`,
      name: name.trim(),
      slots: { ...lineup },
    };

    const nextSavedLineups = [...savedLineups, newTemplate];
    setSavedLineups(nextSavedLineups);
    logAudit(`Saved lineup template: ${newTemplate.name}`);
    handleForceSync({ savedLineups: nextSavedLineups });
    alert(`Lineup template "${newTemplate.name}" saved!`);
  };

  // Load Lineup trigger
  const handleLoadSavedLineup = (id: string) => {
    const template = savedLineups.find((l) => l.id === id);
    if (!template) return;
    const nextLineup = { ...template.slots };
    setLineup(nextLineup);
    logAudit(`Loaded lineup template: ${template.name}`);
    handleForceSync({ lineup: nextLineup });
    setShowLoadLineupModal(false);
  };

  // Delete saved lineup template
  const handleDeleteLineupTemplate = (id: string) => {
    if (!window.confirm('Delete this template?')) return;
    const nextSavedLineups = savedLineups.filter((l) => l.id !== id);
    setSavedLineups(nextSavedLineups);
    handleForceSync({ savedLineups: nextSavedLineups });
  };

  // New Game Trigger
  const handleStartNewGame = () => {
    setFormNewGameOpponent('');
    setFormNewGameRound(`Round ${history.length + 1}`);
    setFormNewGameDate(new Date().toISOString().slice(0, 10));
    setFormNewGameLineupId('');
    setAutoOpenScanLineup(false);
    setShowNewGameModal(true);
  };

  const handleConfirmNewGame = () => {
    if (!formNewGameOpponent.trim()) {
      alert('Please fill in Opponent name.');
      return;
    }

    const activeTeamName = teams.find((t) => t.id === activeTeamId)?.name || 'My Squad';

    const nextGameInfo = {
      team: activeTeamName,
      opponent: formNewGameOpponent.trim(),
      round: formNewGameRound.trim(),
      date: formNewGameDate,
    };

    // Reset timers & scores
    const nextPlayers = players.map((p) => ({ ...p, active: 0, bench: 0 }));
    const nextScore = {
      quarter: 1,
      home: { goals: 0, behinds: 0, quarters: [{ g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }] },
      away: { goals: 0, behinds: 0, quarters: [{ g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }, { g: 0, b: 0 }] },
    };
    const nextRotations = rotations.map((r) => ({ ...r, applied: false, status: 'scheduled' as const }));

    let nextLineup: Record<string, string> = {};
    if (formNewGameLineupId === 'scan') {
      setAutoOpenScanLineup(true);
    } else if (formNewGameLineupId) {
      const template = savedLineups.find((l) => l.id === formNewGameLineupId);
      if (template) {
        nextLineup = { ...template.slots };
      }
    }

    setGameInfo(nextGameInfo);
    setPlayers(nextPlayers);
    setScore(nextScore);
    setRotations(nextRotations);
    setLineup(nextLineup);

    logAudit(`Began new match vs ${formNewGameOpponent.trim()}`);

    handleForceSync({
      gameInfo: nextGameInfo,
      players: nextPlayers,
      score: nextScore,
      rotations: nextRotations,
      lineup: nextLineup,
    });

    setShowNewGameModal(false);
    setActiveTab('lineup');
  };

  // JSON Export / Import backups
  const handleExportData = () => {
    const payload = {
      players, lineup, score, gameInfo, rotations, plans, history, savedLineups, userName, drills
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `interchangeiq-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    logAudit('Downloaded full database backup file.');
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!window.confirm('Importing this file will completely overwrite all local configurations. Proceed?')) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = JSON.parse(String(event.target?.result || ''));
        if (data.players) setPlayers(data.players);
        if (data.lineup) setLineup(data.lineup);
        if (data.score) setScore(data.score);
        if (data.gameInfo) setGameInfo(data.gameInfo);
        if (data.rotations) setRotations(data.rotations);
        if (data.plans) setPlans(data.plans);
        if (data.history) setHistory(data.history);
        if (data.savedLineups) setSavedLineups(data.savedLineups);
        if (data.userName) setUserName(data.userName);
        if (data.drills) setDrills(data.drills);

        logAudit('Restored database from external JSON backup.');
        alert('Data successfully imported!');
      } catch (err: any) {
        alert(`Failed to parse backup file: ${err.message}`);
      }
    };
    reader.readAsText(file);
  };

  const activeTeamProfile = teams.find((t) => t.id === activeTeamId) || teams[0];

  // NOTE: this must never fall back to "any Admin" or "the first user" — that silently
  // hands a coach someone else's identity (and their teams) whenever the lookup misses,
  // which is what was causing coaches to see squads they weren't assigned to.
  const matchedUserProfile = users.find(
    (u) =>
      (currentUser?.uid && u.uid === currentUser.uid) ||
      (currentUser?.email && u.email.toLowerCase() === currentUser.email.toLowerCase())
  ) || null;

  const currentUserRole = matchedUserProfile?.role === 'Head Coach' ? 'Coach' : (matchedUserProfile?.role || 'Coach');

  // Role & User Feature Access Permissions Check
  // Admins have universal clearance; other users/coaches use allowedPortals and allowedFeatures
  // If user lacks 'portal' portal access, Team Chat is disabled in Game Management.
  // If user lacks 'training' portal access, Training Drills, Player Growth, and Skill Testing are disabled.
  const isChatEnabled = hasFeatureAccess('chat', matchedUserProfile, activeTeamProfile);
  const isTrainingEnabled = hasFeatureAccess('training', matchedUserProfile, activeTeamProfile) && (activeTeamProfile?.showTraining !== false);
  const isGrowthEnabled = hasFeatureAccess('growth', matchedUserProfile, activeTeamProfile) && (activeTeamProfile?.showPlayerGrowth !== false);
  const isJarvisEnabled = hasFeatureAccess('jarvis', matchedUserProfile, activeTeamProfile) && (activeTeamProfile?.showJarvis !== false);
  const isSkillTestingEnabled = hasFeatureAccess('skill_testing', matchedUserProfile, activeTeamProfile);

  // Background unread chat listener for active team
  useEffect(() => {
    if (!activeTeamId || !isChatEnabled) {
      setUnreadChatCount(0);
      return;
    }

    const channelsRef = collection(db, 'portalTeams', activeTeamId, 'channels');
    const unsubChannels = onSnapshot(channelsRef, (chanSnap) => {
      const channelIds: string[] = [];
      chanSnap.forEach((doc) => channelIds.push(doc.id));
      if (channelIds.length === 0) {
        setUnreadChatCount(0);
        return;
      }

      let totalUnread = 0;
      const unsubsMsg: (() => void)[] = [];
      channelIds.forEach((cId) => {
        const lastRead = parseInt(localStorage.getItem(`team_chat_last_read_${cId}`) || '0', 10);
        const msgsRef = collection(db, 'portalTeams', activeTeamId, 'channels', cId, 'messages');
        const q = query(msgsRef, orderBy('createdAt', 'desc'), limit(20));
        const uMsg = onSnapshot(q, (mSnap) => {
          let cUnread = 0;
          mSnap.forEach((mDoc) => {
            const data = mDoc.data();
            const createdAt = typeof data.createdAt === 'number' ? data.createdAt : (data.createdAt?.toMillis ? data.createdAt.toMillis() : 0);
            if (createdAt > lastRead && data.authorUid !== currentUser?.uid) {
              cUnread++;
            }
          });
          totalUnread += cUnread;
          setUnreadChatCount(totalUnread);
        }, () => {});
        unsubsMsg.push(uMsg);
      });

      return () => {
        unsubsMsg.forEach((u) => u());
      };
    }, () => {});

    return () => {
      unsubChannels();
    };
  }, [activeTeamId, isChatEnabled, currentUser?.uid]);

  useEffect(() => {
    if (activeTab === 'jarvis' && !isJarvisEnabled) setActiveTab('summary');
    if (activeTab === 'growth' && !isGrowthEnabled) setActiveTab('summary');
    if (activeTab === 'training' && !isTrainingEnabled) setActiveTab('summary');
    if (activeTab === 'chat' && !isChatEnabled) setActiveTab('summary');
    if (activeTab === 'directory' && (matchedUserProfile?.teamIds || []).length === 0) setActiveTab('summary');
  }, [activeTab, isJarvisEnabled, isGrowthEnabled, isTrainingEnabled, isChatEnabled, matchedUserProfile]);

  // Nav configuration
  const allNavItems = [
    { id: 'summary', label: 'Summary', icon: <LayoutDashboard className="w-5 h-5" /> },
    { id: 'lineup', label: 'Game Day', icon: <Play className="w-5 h-5 text-[var(--green)]" /> },
    { id: 'rotations', label: 'Rotations', icon: <RefreshCw className="w-5 h-5 text-[var(--cyan)]" /> },
    { id: 'rules', label: 'Junior Rules', icon: <BookOpen className="w-5 h-5 text-amber-500" /> },
    { id: 'jarvis', label: 'JARVIS AI', icon: <Bot className="w-5 h-5 text-purple-600" /> },
    { id: 'team', label: 'Team View', icon: <Users className="w-5 h-5 text-blue-600" /> },
    { id: 'chat', label: 'Team Chat', icon: <MessageSquare className="w-5 h-5 text-indigo-500" /> },
    { id: 'directory', label: 'Player Lookup', icon: <UserSearch className="w-5 h-5 text-purple-600" /> },
    { id: 'growth', label: 'Player Growth', icon: <TrendingUp className="w-5 h-5 text-emerald-500" /> },
    { id: 'history', label: 'History', icon: <History className="w-5 h-5" /> },
    { id: 'scoring', label: 'Scoring', icon: <BarChart3 className="w-5 h-5" /> },
    { id: 'admin', label: 'Admin', icon: <Shield className="w-5 h-5 text-red-400" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-5 h-5" /> },
  ];

  const navItems = allNavItems.filter((item) => {
    if (item.id === 'jarvis') return isJarvisEnabled;
    if (item.id === 'growth') return isGrowthEnabled;
    if (item.id === 'training') return isTrainingEnabled;
    if (item.id === 'chat') return isChatEnabled;
    // Only worth showing once the coach is actually assigned to more than
    // one team — with a single team it's just a duplicate of Team View.
    if (item.id === 'directory') return (matchedUserProfile?.teamIds || []).length > 0;
    return true;
  });

  const filteredNavItems = mobileMenuSearch.trim()
    ? navItems.filter((item) => item.label.toLowerCase().includes(mobileMenuSearch.toLowerCase().trim()))
    : navItems;

  if (isTimedOut) {
    return (
      <TimeoutScreen
        onSignInAgain={() => {
          localStorage.removeItem('iiq_session_timed_out');
          setIsTimedOut(false);
          setIsAuthenticated(false);
        }}
        isDebugEnabled={isDebugEnabled}
        userName={userName}
      />
    );
  }

  if (!isAuthenticated) {
    return (
      <LoginScreen
        defaultUserName={userName}
        isDebugEnabled={isDebugEnabled}
        onBackToChooser={() => onSwitchApp ? onSwitchApp('chooser') : window.location.href = '/'}
        onLoginSuccess={(name, email) => {
          setUserName(name);
          setUserEmail(email);
          localStorage.setItem('iiq_username', name);
          if (email) {
            localStorage.setItem('iiq_user_email', email);
          }
          localStorage.setItem('iiq_authenticated', 'true');
          setIsAuthenticated(true);
          
          if (email) {
            ensureFirebaseAuthSession(email).catch((err) => {
              console.warn('Firebase Auth sync error on login:', err);
            });
          }

          // Rule: Perform automatic sync on login by default
          performDefaultLoginSync('Direct Passkey Login');

          const entry = {
            ts: Date.now(),
            user: name || email || 'Admin',
            action: `Logged in with passkey as Coach: ${name} (${email || 'guest'})`
          };
          setAuditLogs((prev) => [entry, ...prev].slice(0, 200));
        }}
      />
    );
  }

  return (
    <div className={`min-h-screen bg-[var(--bg)] transition-all ps-0 overflow-x-hidden ${sidebarCollapsed ? 'lg:ps-20' : 'lg:ps-60'}`}>
      
      {/* Mobile / Tablet top navigation header */}
      <header className="flex lg:hidden items-center justify-between px-3.5 py-2.5 bg-white border-b border-[var(--line)] sticky top-0 z-40 ios-header shadow-2xs">
        <div className="flex items-center gap-2 min-w-0">
          <button
            onClick={() => setActiveTab('summary')}
            className="flex items-center gap-2 cursor-pointer focus:outline-none text-left min-w-0"
          >
            <div className="w-8 h-8 rounded-lg bg-white border border-gray-200 flex items-center justify-center text-blue-600 shadow-2xs shrink-0 overflow-hidden p-0.5">
              {activeTeamProfile?.logoUrl || activeTeamProfile?.iconUrl ? (
                <img src={activeTeamProfile.logoUrl || activeTeamProfile.iconUrl} alt={activeTeamProfile.name} className="w-full h-full object-contain" />
              ) : (
                <TrendingUp className="w-5 h-5" strokeWidth={2.5} />
              )}
            </div>
            <div className="min-w-0">
              <span className="font-black text-xs sm:text-sm tracking-tight text-[var(--navy)] block truncate max-w-[110px] sm:max-w-[160px]">
                {activeTeamProfile?.name || 'InterchangeIQ'}
              </span>
              <span className="text-[10px] text-blue-600 font-black block truncate leading-none mt-0.5">
                {allNavItems.find(i => i.id === activeTab)?.label || 'Dashboard'}
              </span>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Quick Tab Switcher Pill on Mobile */}
          <button
            onClick={() => setMobileMenuOpen(true)}
            className="flex items-center gap-1 px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-black rounded-lg transition cursor-pointer"
            title="Switch View"
          >
            <span className="truncate max-w-[80px] text-[11px]">
              {allNavItems.find(i => i.id === activeTab)?.label || 'Menu'}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-blue-600" />
          </button>

          <button
            onClick={() => onSwitchApp ? onSwitchApp('chooser') : window.location.href = '/'}
            title="Choose App"
            className="p-2 text-gray-500 hover:text-blue-600 transition shrink-0 cursor-pointer rounded-lg hover:bg-gray-100"
          >
            <LayoutGrid className="w-4.5 h-4.5" />
          </button>
          <button
            onClick={() => handleLogout('Logged out manually via mobile header.')}
            title="Log Out"
            className="p-2 text-gray-400 hover:text-red-600 transition shrink-0 cursor-pointer rounded-lg hover:bg-gray-100"
          >
            <LogOut className="w-4.5 h-4.5" />
          </button>
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-2 text-gray-700 hover:text-gray-900 cursor-pointer rounded-lg hover:bg-gray-100 relative"
            title="Open Menu"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5.5 h-5.5" />
            {unreadChatCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full animate-pulse" />
            )}
          </button>
        </div>
      </header>

      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-xs z-[55] lg:hidden transition-opacity duration-200"
          onClick={() => {
            setMobileMenuOpen(false);
            setMobileMenuSearch('');
          }}
          aria-hidden="true"
        />
      )}

      {/* Sidebar navigation */}
      <aside
        className={`fixed inset-y-0 left-0 bg-white border-r border-[var(--line)] flex flex-col z-[60] lg:z-30 transition-all duration-300 ease-out h-[100dvh] max-h-[100dvh] overflow-hidden ${
          sidebarCollapsed ? 'w-16 lg:w-20' : 'w-[85vw] max-w-xs sm:w-80 lg:w-60'
        } ${mobileMenuOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Header - Fixed/Pinned */}
        <div className="shrink-0 flex items-center justify-between p-4 border-b border-[var(--line)] bg-white">
          <button
            onClick={() => {
              setActiveTab('summary');
              setMobileMenuOpen(false);
              setMobileMenuSearch('');
            }}
            className="flex items-center gap-3 cursor-pointer text-left focus:outline-none min-w-0"
          >
            <div className="w-9 h-9 rounded-xl bg-white border border-gray-150 flex items-center justify-center text-blue-600 shadow-sm shrink-0">
              <TrendingUp className="w-5.5 h-5.5" strokeWidth={2.5} />
            </div>
            {(!sidebarCollapsed || mobileMenuOpen) && (
              <div className="min-w-0">
                <h1 className="text-sm font-black text-[var(--navy)] tracking-tight truncate">InterchangeIQ</h1>
                <span className="text-[10px] text-[var(--muted)] font-bold block truncate">making coaching easier {APP_VERSION}</span>
              </div>
            )}
          </button>

          {/* Desktop toggle collapse arrow */}
          <button
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className="hidden lg:flex p-1.5 hover:bg-gray-100 rounded-lg text-gray-400 hover:text-gray-600 transition cursor-pointer"
            title={sidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>

          {/* Mobile / Tablet close toggle */}
          <button
            onClick={() => {
              setMobileMenuOpen(false);
              setMobileMenuSearch('');
            }}
            className="flex lg:hidden p-2 hover:bg-gray-100 text-gray-500 hover:text-gray-800 rounded-xl transition cursor-pointer"
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quick Search Filter on Mobile & Expanded Desktop */}
        {(!sidebarCollapsed || mobileMenuOpen) && (
          <div className="shrink-0 px-3 pt-3 pb-1 bg-white">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={mobileMenuSearch}
                onChange={(e) => setMobileMenuSearch(e.target.value)}
                placeholder="Find feature (e.g. Scoring, Admin)..."
                className="w-full bg-gray-50 hover:bg-gray-100/80 focus:bg-white border border-gray-200 focus:border-blue-500 rounded-xl pl-8 pr-8 py-2 text-xs font-semibold text-gray-800 placeholder-gray-400 outline-none transition"
              />
              {mobileMenuSearch && (
                <button
                  onClick={() => setMobileMenuSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-gray-400 hover:text-gray-600 rounded-full"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Scrollable Middle Container with smooth touch scrolling */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-2 space-y-4">
          {/* Navigation Links */}
          <nav className="space-y-1">
            {filteredNavItems.length === 0 ? (
              <div className="py-6 text-center text-xs text-gray-400">
                No matching features found for "{mobileMenuSearch}"
              </div>
            ) : (
              filteredNavItems.map((item) => {
                const isActive = activeTab === item.id;
                const isChat = item.id === 'chat';
                return (
                  <button
                    key={item.id}
                    onClick={() => handleSelectTab(item.id)}
                    className={`w-full flex items-center gap-3.5 px-3 py-2.5 rounded-xl font-black text-xs transition relative min-h-[44px] cursor-pointer ${
                      isActive
                        ? 'bg-blue-50 text-[var(--blue)] shadow-xs'
                        : 'text-[var(--muted)] hover:bg-gray-50 hover:text-[var(--ink)] active:bg-gray-100'
                    }`}
                  >
                    <div className="relative shrink-0 flex items-center justify-center">
                      {item.icon}
                      {isChat && unreadChatCount > 0 && (
                        <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 bg-red-500 text-white text-[9px] font-black rounded-full flex items-center justify-center border-2 border-white shadow-xs animate-pulse">
                          {unreadChatCount > 99 ? '99+' : unreadChatCount}
                        </span>
                      )}
                    </div>
                    {(!sidebarCollapsed || mobileMenuOpen) && (
                      <div className="flex items-center justify-between flex-1 min-w-0">
                        <span className="truncate">{item.label}</span>
                        {isChat && unreadChatCount > 0 && (
                          <span className="px-1.5 py-0.5 bg-red-500 text-white text-[10px] font-black rounded-full">
                            {unreadChatCount}
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </nav>

          {/* Quick App Switcher */}
          <div className="pt-2 border-t border-[var(--line)] space-y-1.5">
            {(!sidebarCollapsed || mobileMenuOpen) && (
              <div className="px-3 pb-0.5 text-[10px] uppercase font-black tracking-wider text-gray-400">
                Switch Application
              </div>
            )}
            <button
              onClick={() => {
                setMobileMenuOpen(false);
                onSwitchApp ? onSwitchApp('training') : (window.location.href = '/training');
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-black text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition cursor-pointer min-h-[44px]"
              title="Open Training Planner"
            >
              <BookOpen className="w-4 h-4 shrink-0 text-indigo-600" />
              {(!sidebarCollapsed || mobileMenuOpen) && <span>Training Planner</span>}
            </button>
            <button
              onClick={() => {
                setMobileMenuOpen(false);
                onSwitchApp ? onSwitchApp('portal') : (window.location.href = '/portal');
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-black text-emerald-700 bg-emerald-50 hover:bg-emerald-100 transition cursor-pointer min-h-[44px]"
              title="Open Team Portal"
            >
              <CalendarDays className="w-4 h-4 shrink-0 text-emerald-600" />
              {(!sidebarCollapsed || mobileMenuOpen) && <span>Team Portal</span>}
            </button>
            <button
              onClick={() => {
                setMobileMenuOpen(false);
                onSwitchApp ? onSwitchApp('chooser') : (window.location.href = '/');
              }}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-[11px] font-bold text-slate-500 hover:bg-slate-100 transition cursor-pointer min-h-[40px]"
              title="Choose App"
            >
              <LayoutGrid className="w-4 h-4 shrink-0" />
              {(!sidebarCollapsed || mobileMenuOpen) && <span>All Apps</span>}
            </button>
          </div>
        </div>

        {/* User Card inside Sidebar - Pinned at bottom */}
        {sidebarCollapsed && !mobileMenuOpen ? (
          <div className="shrink-0 p-3 border-t border-[var(--line)] bg-gray-50/80 flex flex-col items-center gap-3 py-4">
            <div className="w-8 h-8 rounded-full bg-blue-100 text-[var(--blue)] flex items-center justify-center font-black text-xs" title={userName}>
              {userName ? userName.slice(0, 2).toUpperCase() : 'CO'}
            </div>
            <button
              onClick={() => handleLogout('Logged out manually via collapsed sidebar.')}
              title="Log Out"
              className="p-2 hover:bg-red-50 rounded-lg text-gray-400 hover:text-red-600 transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="shrink-0 p-4 border-t border-[var(--line)] bg-gray-50/95 flex items-center justify-between gap-2 pb-[calc(env(safe-area-inset-bottom)+12px)]">
            <div className="min-w-0">
              <b className="text-xs text-[var(--ink)] font-black block truncate">{userName}</b>
              {userEmail && <span className="text-[10px] text-blue-600 font-semibold block truncate">{userEmail}</span>}
              <span className="text-[10px] text-[var(--muted)] font-bold uppercase block tracking-wider mt-0.5">
                Coach Administrator
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => handleLogout('Locked screen manually via sidebar.')}
                title="Lock Screen"
                className="p-2 hover:bg-gray-100 rounded-lg text-gray-500 hover:text-gray-700 transition shrink-0 cursor-pointer"
              >
                <Lock className="w-4 h-4" />
              </button>
              <button
                onClick={() => handleLogout('Logged out manually via sidebar.')}
                title="Log Out"
                className="p-2 hover:bg-red-50 rounded-lg text-gray-500 hover:text-red-600 transition shrink-0 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <main className="p-4 lg:p-6 max-w-7xl mx-auto space-y-6 ios-main pb-24 lg:pb-6">
        
        {/* Global Squad & Real-Time Sync Status Bar with Integrated Breadcrumbs */}
        <div className="bg-white border border-[var(--line)] rounded-2xl p-3 sm:p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Squad Switcher & Breadcrumb Trail */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 text-[var(--blue)] flex items-center justify-center font-black text-xs shrink-0 shadow-2xs overflow-hidden p-0.5">
              {activeTeamProfile?.logoUrl || activeTeamProfile?.iconUrl ? (
                <img src={activeTeamProfile.logoUrl || activeTeamProfile.iconUrl} alt={activeTeamProfile.name || 'Team Logo'} className="w-full h-full object-contain" />
              ) : (
                <ShieldCheck className="w-5 h-5 text-blue-600" />
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-0.5">
              {/* Breadcrumb Trail */}
              <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--muted)]">
                <button
                  onClick={() => handleSelectTab('team')}
                  className="hover:text-blue-600 transition cursor-pointer shrink-0 truncate max-w-[90px] sm:max-w-none"
                  title="View Active Squad Roster"
                >
                  Active Squad
                </button>
                <span className="text-slate-300 font-normal">/</span>
                <span className="font-black text-blue-600 shrink-0 flex items-center gap-1 text-[11px] normal-case">
                  <span>{TAB_BREADCRUMBS[activeTab]?.icon}</span>
                  <span className="truncate max-w-[100px] sm:max-w-none">{TAB_BREADCRUMBS[activeTab]?.label || activeTab}</span>
                </span>
              </div>

              {/* Squad Name */}
              <div className="flex items-center gap-2">
                <span className="font-black text-sm text-[var(--navy)] truncate block">
                  {activeTeamProfile?.name || 'Unnamed Squad'}
                </span>
                {activeTeamProfile?.jumperUrl && (
                  <img src={activeTeamProfile.jumperUrl} alt="Jumper" className="w-5 h-5 object-contain rounded border border-slate-200 shrink-0" title="Team Jumper" />
                )}
              </div>
            </div>
          </div>

          {/* Action Buttons: Save Status, Back Navigation & Debugger */}
          <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-gray-100">
            {/* Interactive Cloud Sync & Save Status Badge */}
            <button
              onClick={() => handleForceSync(undefined, 'Manual Squad Sync')}
              disabled={isManualSyncing}
              title="Click to manually trigger cloud save & sync"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold transition cursor-pointer shadow-2xs active:scale-95 disabled:opacity-75"
            >
              {isManualSyncing ? (
                <Loader2 className="w-3.5 h-3.5 text-emerald-600 animate-spin" />
              ) : cloudConnected ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <CloudOff className="w-3.5 h-3.5 text-amber-600" />
              )}
              <span>
                {isManualSyncing ? 'Saving...' : `Saved ${formatSyncTime(lastSyncedAt)}`}
              </span>
            </button>

            <div className="flex items-center gap-2">
              {previousTab && previousTab !== activeTab && (
                <button
                  onClick={() => handleSelectTab(previousTab)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 rounded-xl text-xs font-black transition cursor-pointer border border-slate-200 shadow-2xs active:scale-95"
                  title={`Return to ${TAB_BREADCRUMBS[previousTab]?.label || previousTab}`}
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-slate-500" />
                  <span className="hidden sm:inline">Back to</span>
                  <span>{TAB_BREADCRUMBS[previousTab]?.label.split(' ')[0] || 'Previous'}</span>
                </button>
              )}

              {isDebugEnabled && (
                <button
                  onClick={() => setIsDebugModalOpen(true)}
                  title="Open Firebase & System Diagnostics Debugger"
                  className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 font-extrabold text-xs flex items-center gap-1.5 transition cursor-pointer border border-blue-200 shadow-2xs active:scale-95"
                >
                  <Terminal className="w-3.5 h-3.5 text-blue-600" />
                  <span className="hidden sm:inline">Debug</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Global Debugger Modal */}
        <FirebaseDebugModal isOpen={isDebugModalOpen} onClose={() => setIsDebugModalOpen(false)} />
        {activeTab === 'summary' && (
          <SummaryScreen
            players={players}
            gameInfo={gameInfo}
            historyCount={history.length}
            cloudRoom={teams.find(t => t.id === activeTeamId)?.name || 'your squad'}
            userName={userName}
            role="Admin"
            email={currentUser?.email || `${(userName || 'coach').toLowerCase().replace(/\s+/g, '.')}@interchangeiq.com`}
            onNavigate={handleSelectTab}
            onStartNewGame={handleStartNewGame}
            teams={teams}
            activeTeamId={activeTeamId}
            onSelectTeam={requestSwitchTeam}
            isTrainingEnabled={isTrainingEnabled}
            isGrowthEnabled={isGrowthEnabled}
            isJarvisEnabled={isJarvisEnabled}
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
            onSaveGameToHistory={() => {}}
            onOpenLoadLineup={() => setShowLoadLineupModal(true)}
            onOpenNewGame={handleStartNewGame}
            onSaveLineup={handleSaveLineup}
            onSelectPlayerId={setSelectedPlayerId}
            onNavigate={handleSelectTab}
            soundEnabled={soundEnabled}
            soundVolume={soundVolume}
            soundTone={soundTone}
            hapticEnabled={hapticEnabled}
            hapticPattern={hapticPattern}
            autoOpenScan={autoOpenScanLineup}
            onClearAutoOpenScan={() => setAutoOpenScanLineup(false)}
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
            teams={teams}
            activeTeamId={activeTeamId}
            onSelectTeam={requestSwitchTeam}
          />
        )}
        {activeTab === 'rules' && (
          <JuniorRulesScreen activeTeamProfile={activeTeamProfile} />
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
            teamName={teams.find(t => t.id === activeTeamId)?.name}
            isInactive={teams.find(t => t.id === activeTeamId)?.isInactive}
            onNavigateTab={handleSelectTab}
            teams={teams}
            activeTeamId={activeTeamId}
            userTeamIds={matchedUserProfile?.teamIds || []}
            onSyncPlayerToTeams={syncPlayerAcrossTeams}
            hasTrainingAccess={isSkillTestingEnabled}
          />
        )}
        {activeTab === 'chat' && (
          <div className="space-y-4">
            <ChatChannelsView
              teamId={activeTeamId}
              teamName={activeTeamProfile?.name || 'My Squad'}
              currentUserUid={currentUser?.uid || ''}
              userName={userName}
              userEmail={userEmail}
              userRole={currentUserRole}
              registeredUsers={users}
              onUnreadCountChange={setUnreadChatCount}
            />
          </div>
        )}
        {activeTab === 'directory' && (
          <PlayerDirectoryScreen
            teams={teams}
            userTeamIds={matchedUserProfile?.teamIds || []}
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
          />
        )}
        {activeTab === 'history' && (
          <HistoryScreen
            history={history}
            onUpdateHistory={handleUpdateHistory}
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
        {activeTab === 'admin' && (
          <AdminScreen
            teams={teams}
            onUpdateTeams={handleUpdateTeams}
            onDeleteTeam={handleDeleteTeam}
            users={users}
            onUpdateUsers={handleUpdateUsers}
            activeTeamId={activeTeamId}
            onSelectTeam={requestSwitchTeam}
            currentUserRole={currentUserRole}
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
            onPerformLoginSync={performDefaultLoginSync}
          />
        )}
        {activeTab === 'settings' && (
          <SettingsScreen
            currentTheme={currentTheme}
            onChangeTheme={setCurrentTheme}
            userName={userName}
            onChangeUserName={setUserName}
            onExportData={handleExportData}
            onImportData={handleImportBackup}
            auditLogs={auditLogs}
            onClearLogs={() => setAuditLogs([])}
            onPerformLoginSync={performDefaultLoginSync}
            onLockSystem={() => {
              handleLogout('Locked screen manually and logged out of session.');
            }}
            onSimulateTimeout={() => {
              localStorage.removeItem('iiq_authenticated');
              localStorage.setItem('iiq_session_timed_out', 'true');
              setIsAuthenticated(false);
              setIsTimedOut(true);
              logAudit('Simulated 10 minutes of complete inactivity to trigger session secure termination.');
            }}
            soundEnabled={soundEnabled}
            onChangeSoundEnabled={setSoundEnabled}
            soundVolume={soundVolume}
            onChangeSoundVolume={setSoundVolume}
            soundTone={soundTone}
            onChangeSoundTone={setSoundTone}
            hapticEnabled={hapticEnabled}
            onChangeHapticEnabled={setHapticEnabled}
            hapticPattern={hapticPattern}
            onChangeHapticPattern={setHapticPattern}
            players={players}
            onUpdatePlayers={setPlayers}
            onUpdateLineup={setLineup}
            teams={teams}
            activeTeamId={activeTeamId}
            onSelectTeam={requestSwitchTeam}
            currentUserRole={currentUserRole}
            userTeamIds={matchedUserProfile?.teamIds || []}
            onUpdateTeams={handleUpdateTeams}
          />
        )}
      </main>

      {/* MODAL overlay: Load Saved Lineup dialog */}
      {showLoadLineupModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-[2000] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md border border-[var(--line)] shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-2">
              <h3 className="text-sm font-black text-[var(--navy)]">Load Saved Lineup</h3>
              <button onClick={() => setShowLoadLineupModal(false)} className="p-1 text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
              {savedLineups.map((l) => (
                <div key={l.id} className="p-3 border border-gray-100 rounded-xl bg-gray-50 flex items-center justify-between">
                  <div>
                    <b className="text-xs text-[var(--ink)] block font-extrabold">{l.name}</b>
                    <span className="text-[10px] text-gray-400 font-bold">
                      {Object.keys(l.slots).length} active slots
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleLoadSavedLineup(l.id)}
                      className="px-2.5 py-1.5 text-xs font-bold bg-[var(--green)] text-white rounded-lg hover:opacity-90"
                    >
                      Load
                    </button>
                    <button
                      onClick={() => handleDeleteLineupTemplate(l.id)}
                      className="px-2.5 py-1.5 text-xs font-bold bg-red-50 text-red-600 rounded-lg hover:bg-red-100"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
              {savedLineups.length === 0 && (
                <p className="text-xs text-gray-400 font-semibold text-center py-6">
                  No saved lineups yet. Create and save one from the Game Day panel.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL overlay: Confirm Team Switch dialog */}
      <ConfirmModal
        open={!!pendingTeamSwitch}
        title="Switch Active Team?"
        message={`Switch your active squad to ${pendingTeamSwitch?.name || 'this team'}? Your current team's data will be saved first.`}
        confirmLabel="OK, Switch Team"
        onCancel={() => setPendingTeamSwitch(null)}
        onConfirm={confirmSwitchTeam}
      />

      {/* MODAL overlay: New Game Configuration dialog */}
      {showNewGameModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-[2000] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md border border-[var(--line)] shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-2">
              <h3 className="text-sm font-black text-[var(--navy)]">Began New Match</h3>
              <button onClick={() => setShowNewGameModal(false)} className="p-1 text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs font-semibold text-gray-500">
              <div>
                <label className="block mb-1 text-[10px] font-black uppercase tracking-wider text-gray-400">
                  Opposing Team *
                </label>
                <input
                  type="text"
                  value={formNewGameOpponent}
                  onChange={(e) => setFormNewGameOpponent(e.target.value)}
                  placeholder="e.g. SOUTHPORT"
                  className="w-full p-2.5 border border-gray-200 bg-white rounded-xl focus:outline-none text-sm font-bold text-[var(--ink)]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block mb-1 text-[10px] font-black uppercase tracking-wider text-gray-400">
                    Round / Match Title
                  </label>
                  <input
                    type="text"
                    value={formNewGameRound}
                    onChange={(e) => setFormNewGameRound(e.target.value)}
                    className="w-full p-2.5 border border-gray-200 bg-white rounded-xl focus:outline-none text-sm font-bold text-[var(--ink)]"
                  />
                </div>

                <div>
                  <label className="block mb-1 text-[10px] font-black uppercase tracking-wider text-gray-400">
                    Match Date
                  </label>
                  <input
                    type="date"
                    value={formNewGameDate}
                    onChange={(e) => setFormNewGameDate(e.target.value)}
                    className="w-full p-2.5 border border-gray-200 bg-white rounded-xl focus:outline-none text-sm font-bold text-[var(--ink)]"
                  />
                </div>
              </div>

              <div>
                <label className="block mb-1 text-[10px] font-black uppercase tracking-wider text-gray-400">
                  Apply Starting Lineup template
                </label>
                <select
                  value={formNewGameLineupId}
                  onChange={(e) => setFormNewGameLineupId(e.target.value)}
                  className="w-full p-2.5 border border-gray-200 bg-white rounded-xl focus:outline-none text-sm font-bold text-[var(--ink)]"
                >
                  <option value="">Start with empty field</option>
                  <option value="scan">📷 Scan & import team list with AI...</option>
                  {savedLineups.map((l) => (
                    <option key={l.id} value={l.id}>{l.name} ({Object.keys(l.slots).length} slots)</option>
                  ))}
                </select>

                {formNewGameLineupId === 'scan' && (
                  <div className="mt-2.5 p-3 bg-purple-50 rounded-xl border border-purple-100 flex items-start gap-2.5 text-[11px] text-purple-950 font-bold animate-fadeIn">
                    <Sparkles className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />
                    <span>
                      Upon starting, the Photo Scanner will open automatically to scan your team sheet, physical roster, or chalkboard lineup via Vision AI.
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-gray-100 pt-3 mt-4">
              <button
                onClick={() => setShowNewGameModal(false)}
                className="px-4 py-2 text-xs font-bold text-gray-500 hover:bg-gray-100 rounded-xl"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmNewGame}
                className="px-4 py-2 text-xs font-bold bg-[var(--green)] hover:opacity-90 text-white rounded-xl"
              >
                Start New Game
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Accept Invitation Modal Overlay */}
      {pendingInviteToAccept && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-[3000] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md border border-[var(--line)] shadow-2xl p-6 space-y-5 animate-in fade-in zoom-in-95 duration-150">
            <div className="text-center space-y-2">
              <div className="w-12 h-12 bg-blue-50 text-[var(--blue)] rounded-full flex items-center justify-center mx-auto shadow-xs text-xl">
                🏉
              </div>
              <h3 className="text-lg font-black text-[var(--navy)] tracking-tight">Accept Invitation</h3>
              <p className="text-xs text-[var(--muted)] font-semibold leading-relaxed">
                You've been invited by <b className="text-[var(--ink)]">{pendingInviteToAccept.invitedBy || 'an Administrator'}</b> to join <b>InterchangeIQ</b> as a <b>{pendingInviteToAccept.role}</b>.
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block mb-1 text-[10px] font-black uppercase tracking-wider text-gray-400">
                  Your Full Name
                </label>
                <input
                  type="text"
                  required
                  value={acceptingInviteName}
                  onChange={(e) => setAcceptingInviteName(e.target.value)}
                  placeholder="e.g. Liam Smith"
                  className="w-full p-2.5 border border-gray-200 bg-white rounded-xl focus:outline-none text-xs font-bold text-[var(--ink)]"
                />
              </div>

              <div>
                <label className="block mb-1 text-[10px] font-black uppercase tracking-wider text-gray-400">
                  Email Address
                </label>
                <input
                  type="email"
                  disabled
                  value={pendingInviteToAccept.email}
                  className="w-full p-2.5 border border-gray-150 bg-gray-50 rounded-xl text-xs font-semibold text-gray-400 focus:outline-none"
                />
              </div>

              <div className="space-y-1 pt-1">
                <span className="text-[9px] font-black uppercase text-gray-400 block">
                  Assigned Team Access
                </span>
                <div className="flex flex-wrap gap-1">
                  {pendingInviteToAccept.teamIds.length > 0 ? (
                    pendingInviteToAccept.teamIds.map((tid) => {
                      const teamName = teams.find((t) => t.id === tid)?.name || tid;
                      return (
                        <span
                          key={tid}
                          className="px-2 py-0.5 bg-blue-50 text-[var(--blue)] rounded text-[9px] font-bold"
                        >
                          {teamName}
                        </span>
                      );
                    })
                  ) : (
                    <span className="text-[9px] text-gray-400 font-bold">Universal clearance assigned</span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <button
                onClick={handleAcceptInviteConfirm}
                disabled={isAcceptingInvite}
                className="w-full py-2.5 text-xs font-black bg-[var(--blue)] text-white rounded-xl hover:opacity-90 transition shadow-xs cursor-pointer flex items-center justify-center gap-1.5"
              >
                {isAcceptingInvite ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Activating Access...</span>
                  </>
                ) : (
                  <span>Claim Invitation & Join Platform</span>
                )}
              </button>
              <button
                onClick={handleDeclineInvite}
                disabled={isAcceptingInvite}
                className="w-full py-2 text-xs font-bold text-gray-400 hover:text-gray-600 transition hover:bg-gray-50 rounded-xl cursor-pointer"
              >
                Ignore
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile / Tablet Bottom Navigation Bar */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 bg-white/95 border-t border-gray-200 z-50 flex items-center justify-around px-2 pt-2 pb-[calc(env(safe-area-inset-bottom)+8px)] shadow-[0_-4px_16px_rgba(0,0,0,0.06)] backdrop-blur-md">
        {[
          { id: 'summary', label: 'Summary', icon: <LayoutDashboard className="w-5 h-5" /> },
          { id: 'lineup', label: 'Game Day', icon: <Play className="w-5 h-5 text-[var(--green)]" /> },
          { id: 'rotations', label: 'Rotations', icon: <RefreshCw className="w-5 h-5 text-[var(--cyan)]" /> },
          { id: 'team', label: 'Squad', icon: <Users className="w-5 h-5 text-blue-600" /> },
          { id: 'more', label: 'More', icon: <Menu className="w-5 h-5" />, action: () => setMobileMenuOpen(true) }
        ].map((item) => {
          const isMore = item.id === 'more';
          const isSecondaryTab = !['summary', 'lineup', 'rotations', 'team'].includes(activeTab);
          const isActive = isMore ? isSecondaryTab : activeTab === item.id;
          
          // Display the active secondary tab's icon/label on the 5th button if coach navigated to one
          const activeSecondaryItem = isSecondaryTab && isMore ? allNavItems.find(n => n.id === activeTab) : null;
          const displayLabel = activeSecondaryItem ? activeSecondaryItem.label : item.label;
          const displayIcon = activeSecondaryItem ? activeSecondaryItem.icon : item.icon;

          return (
            <button
              key={item.id}
              onClick={isMore ? item.action : () => handleSelectTab(item.id)}
              className={`flex-1 flex flex-col items-center justify-center py-1 select-none cursor-pointer transition-all active:scale-95 ${
                isActive 
                  ? 'text-blue-600 font-extrabold' 
                  : 'text-gray-400 font-semibold hover:text-gray-600'
              }`}
            >
              <div className={`transition-transform duration-150 relative ${isActive ? 'scale-110 text-blue-600' : ''}`}>
                {displayIcon}
                {isMore && unreadChatCount > 0 && !isActive && (
                  <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-red-500 rounded-full border-2 border-white" />
                )}
              </div>
              <span className="text-[10px] mt-1 tracking-tight leading-none truncate max-w-[64px]">
                {displayLabel}
              </span>
            </button>
          );
        })}
      </div>

      {/* Floating Save Status Toast Notification with Auto-Minimise */}
      {saveToast && (
        <div
          key={saveToast.id}
          className={`fixed bottom-16 sm:bottom-6 right-4 sm:right-6 z-50 transition-all duration-300 ease-out ${
            saveToast.isMinimised
              ? 'scale-95 opacity-90 hover:opacity-100'
              : 'scale-100 opacity-100 max-w-sm'
          }`}
        >
          {saveToast.isMinimised ? (
            <div
              onClick={() => setSaveToast((prev) => (prev ? { ...prev, isMinimised: false } : null))}
              className="group flex items-center gap-2.5 px-3 py-1.5 bg-gray-900/90 hover:bg-gray-900 backdrop-blur text-white rounded-full shadow-xl border border-gray-700/80 cursor-pointer transition active:scale-95 animate-in fade-in zoom-in-95 duration-200"
              title="Click to expand save details"
            >
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
              </span>
              <span className="text-xs font-bold text-gray-200 group-hover:text-white truncate max-w-[170px] sm:max-w-[220px]">
                {saveToast.title || 'Saved & Synced'}
              </span>
              <div className="flex items-center gap-1 pl-1 text-gray-400 border-l border-gray-700/80">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSaveToast((prev) => (prev ? { ...prev, isMinimised: false } : null));
                  }}
                  className="p-0.5 hover:text-white rounded transition cursor-pointer"
                  title="Expand"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSaveToast(null);
                  }}
                  className="p-0.5 hover:text-white rounded transition cursor-pointer"
                  title="Dismiss"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3 px-4 py-3 bg-gray-900/95 backdrop-blur text-white rounded-2xl shadow-2xl border border-gray-800 animate-in fade-in slide-in-from-bottom-4 duration-200">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4.5 h-4.5 text-emerald-400" strokeWidth={2.5} />
              </div>
              <div className="space-y-0.5 text-left min-w-0 flex-1">
                <p className="text-xs font-black tracking-tight text-white truncate">{saveToast.title}</p>
                <p className="text-[10px] text-gray-400 font-semibold truncate">
                  {saveToast.details || 'Synced to cloud database'} • {new Date(saveToast.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0 ml-1">
                <button
                  type="button"
                  onClick={() => setSaveToast((prev) => (prev ? { ...prev, isMinimised: true } : null))}
                  className="p-1 hover:bg-gray-800 rounded-lg text-gray-400 hover:text-white transition cursor-pointer"
                  title="Minimise alert"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSaveToast(null)}
                  className="p-1 hover:bg-gray-800 rounded-lg text-gray-400 hover:text-white transition cursor-pointer"
                  title="Dismiss notification"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}