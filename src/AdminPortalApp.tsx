import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Lock,
  LogOut,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  Trophy,
  BookOpen,
  UserPlus,
  Users,
  X,
  AlertCircle,
  Database,
  RefreshCw,
  KeyRound,
  Landmark,
  Edit3,
  Mail,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, sendPasswordReset } from './lib/firebase';
import { useAuthSession } from './hooks/useAuthSession';
import {
  buildOwnerAdminSyncPayload,
  getRoleRank,
  isAdminRole,
  isPendingStatus,
  parseFirestoreUserDoc,
  resolveCurrentUserProfile,
  type ParsedUserRecord,
} from './utils/userRole';
import {
  buildSelfMigrationPatch,
  computeLegacyUserMigrationPlan,
  type RawUserSnapshotEntry,
} from './utils/userMigration';
import { getDefaultPortalsForRole, getUserAllowedPortals, type PortalId } from './utils/accessControl';
import { DEMO_TEAM, DEMO_TEAM_ID, PLAYING_TEMPLATES } from './constants';
import type { TeamProfile, UserProfile } from './types';
import ConfirmModal from './components/ConfirmModal';
import LoginScreen from './components/LoginScreen';
import TeamEditModal from './components/TeamEditModal';

interface AdminPortalAppProps {
  onSwitchApp?: (app: 'chooser' | 'app' | 'training' | 'admin') => void;
}

type FilterTab = 'all' | 'requests' | 'provisional' | 'coaches' | 'admins';

const ROLE_OPTIONS = [
  'Provisional',
  'Coach',
  'Head Coach',
  'Assistant Coach',
  'Manager',
  'Player',
  'Parent',
  'Admin',
] as const;

function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i++) {
      out += chars[bytes[i] % chars.length];
    }
    return out;
  }
  for (let i = 0; i < 8; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export default function AdminPortalApp({ onSwitchApp }: AdminPortalAppProps) {
  const {
    currentUser,
    authReady,
    isAuthenticated,
    userName,
    userEmail,
    completeLogin,
    logout,
  } = useAuthSession();

  const [users, setUsers] = useState<ParsedUserRecord[]>([]);
  const [rawUserEntries, setRawUserEntries] = useState<RawUserSnapshotEntry[]>([]);
  const [usersSnapshotHealthy, setUsersSnapshotHealthy] = useState<boolean>(false);
  const [teams, setTeams] = useState<TeamProfile[]>([]);
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [adminView, setAdminView] = useState<'users' | 'teams'>('users');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [teamSearchQuery, setTeamSearchQuery] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [savingDocId, setSavingDocId] = useState<string | null>(null);
  const [resettingPasswordDocId, setResettingPasswordDocId] = useState<string | null>(null);
  const [resetTarget, setResetTarget] = useState<ParsedUserRecord | null>(null);
  const [passwordResetNotice, setPasswordResetNotice] = useState<{
    docId: string;
    status: 'ok' | 'error';
    text: string;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ParsedUserRecord | null>(null);
  const [editingTeamProfile, setEditingTeamProfile] = useState<TeamProfile | null | 'NEW'>(null);
  const [deleteTeamTarget, setDeleteTeamTarget] = useState<TeamProfile | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isMigratingDb, setIsMigratingDb] = useState<boolean>(false);
  const ownerSyncAttemptedUidRef = useRef<string | null>(null);
  const selfMigrationAttemptedUidRef = useRef<string | null>(null);

  // Add User Request / Invite Modal State
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [newName, setNewName] = useState<string>('');
  const [newEmail, setNewEmail] = useState<string>('');
  const [newRole, setNewRole] = useState<string>('Coach');
  const [newStatus, setNewStatus] = useState<'Pending' | 'Active'>('Pending');
  const [newTeamIds, setNewTeamIds] = useState<string[]>([]);
  const [newPortals, setNewPortals] = useState<PortalId[]>(['app', 'training']);
  const [addError, setAddError] = useState<string>('');
  const [isCreating, setIsCreating] = useState<boolean>(false);

  const showNotice = (type: 'ok' | 'error', text: string) => {
    setStatusMessage({ type, text });
    window.setTimeout(() => {
      setStatusMessage((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  };

  // Subscribe to Firestore users
  useEffect(() => {
    if (!isAuthenticated || !currentUser || currentUser.isAnonymous) {
      setUsers([]);
      setUsersSnapshotHealthy(false);
      return;
    }
    let active = true;
    const unsub = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        if (!active) return;
        const list: ParsedUserRecord[] = [];
        const entries: RawUserSnapshotEntry[] = [];
        snap.forEach((docSnap) => {
          const raw = docSnap.data() as Record<string, unknown>;
          const parsed = parseFirestoreUserDoc(docSnap.id, raw, 'Member');
          list.push(parsed);
          entries.push({ docId: docSnap.id, raw, parsed });
        });
        list.sort((a, b) => {
          const pendingDiff = Number(isPendingStatus(b.status)) - Number(isPendingStatus(a.status));
          if (pendingDiff !== 0) return pendingDiff;
          const rankDiff = getRoleRank(b.role) - getRoleRank(a.role);
          if (rankDiff !== 0) return rankDiff;
          return (a.name || a.email).localeCompare(b.name || b.email);
        });
        setUsers(list);
        setRawUserEntries(entries);
        setUsersSnapshotHealthy(true);

        const ownerPayload = buildOwnerAdminSyncPayload(list, currentUser, userName);
        if (ownerPayload && ownerSyncAttemptedUidRef.current !== currentUser.uid) {
          ownerSyncAttemptedUidRef.current = currentUser.uid;
          setDoc(doc(db, 'users', currentUser.uid), ownerPayload, { merge: true }).catch(() => {});
        } else {
          const selfEntry = entries.find((e) => e.docId === currentUser.uid);
          const selfPatch = buildSelfMigrationPatch(selfEntry, currentUser);
          if (selfPatch && selfMigrationAttemptedUidRef.current !== currentUser.uid) {
            selfMigrationAttemptedUidRef.current = currentUser.uid;
            updateDoc(doc(db, 'users', currentUser.uid), selfPatch).catch(() => {});
          }
        }
      },
      async (err) => {
        console.warn('Admin portal users listener error:', err.message);
        try {
          const ownSnap = await getDoc(doc(db, 'users', currentUser.uid));
          if (!active) return;
          if (ownSnap.exists()) {
            const ownRecord = parseFirestoreUserDoc(
              ownSnap.id,
              ownSnap.data() as Record<string, unknown>,
              currentUser.displayName || 'Member'
            );
            setUsers([ownRecord]);
            setUsersSnapshotHealthy(true);
          }
        } catch {
          // keep usersSnapshotHealthy false
        }
      }
    );
    return () => {
      active = false;
      unsub();
    };
  }, [isAuthenticated, currentUser]);

  const currentUserProfile = useMemo<UserProfile | null>(() => {
    return resolveCurrentUserProfile(users, currentUser, userEmail);
  }, [users, currentUser, userEmail]);

  const isAdmin = isAdminRole(currentUserProfile?.role);

  // Subscribe to Firestore teams once Admin status is confirmed
  useEffect(() => {
    if (!isAuthenticated || !currentUser || !isAdmin) return;
    const unsub = onSnapshot(
      collection(db, 'teams'),
      (snap) => {
        const list: TeamProfile[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          list.push({
            id: docSnap.id,
            name: d.name || docSnap.id,
            createdAt: d.createdAt || 0,
            isDemo: docSnap.id === DEMO_TEAM_ID ? true : d.isDemo,
            isInactive: d.isInactive,
            ageGroup: d.ageGroup,
            defaultPlayingTemplateId: d.defaultPlayingTemplateId,
            logoUrl: d.logoUrl,
            iconUrl: d.iconUrl,
            jumperUrl: d.jumperUrl,
            showTraining: d.showTraining,
            showPlayerGrowth: d.showPlayerGrowth,
            showJarvis: d.showJarvis,
            allowedPortals: d.allowedPortals,
          });
        });
        if (!list.some((t) => t.id === DEMO_TEAM_ID)) {
          list.push(DEMO_TEAM);
        }
        list.sort((a, b) => {
          if (a.isDemo !== b.isDemo) return a.isDemo ? 1 : -1;
          return a.name.localeCompare(b.name);
        });
        setTeams(list);
      },
      (err) => {
        console.warn('Admin portal teams listener error:', err.message);
      }
    );
    return () => unsub();
  }, [isAuthenticated, currentUser, isAdmin]);

  const realTeams = useMemo(() => teams.filter((t) => !t.isDemo && !t.isInactive), [teams]);

  const stats = useMemo(() => {
    const pending = users.filter((u) => isPendingStatus(u.status)).length;
    const provisional = users.filter(
      (u) => !isPendingStatus(u.status) && u.role === 'Provisional'
    ).length;
    const admins = users.filter((u) => !isPendingStatus(u.status) && isAdminRole(u.role)).length;
    const coaches = users.filter(
      (u) =>
        !isPendingStatus(u.status) &&
        ['Coach', 'Head Coach', 'Assistant Coach', 'Manager'].includes(u.role)
    ).length;
    return {
      total: users.length,
      pending,
      provisional,
      admins,
      coaches,
      teams: realTeams.length,
    };
  }, [users, realTeams.length]);

  const migrationPlan = useMemo(
    () => computeLegacyUserMigrationPlan(rawUserEntries),
    [rawUserEntries]
  );

  const handleRunDbMigration = async () => {
    if (isMigratingDb || migrationPlan.totalAffectedDocs === 0) return;
    setIsMigratingDb(true);
    try {
      let batch = writeBatch(db);
      let countInBatch = 0;

      const commitChunkIfFull = async () => {
        if (countInBatch >= 400) {
          await batch.commit();
          batch = writeBatch(db);
          countInBatch = 0;
        }
      };

      for (const up of migrationPlan.updates) {
        batch.set(doc(db, 'users', up.docId), up.patch, { merge: true });
        countInBatch++;
        await commitChunkIfFull();
      }
      for (const del of migrationPlan.deletes) {
        batch.delete(doc(db, 'users', del.docId));
        countInBatch++;
        await commitChunkIfFull();
      }
      if (countInBatch > 0) {
        await batch.commit();
      }
      showNotice(
        'ok',
        `Migrated ${migrationPlan.updates.length} record${migrationPlan.updates.length === 1 ? '' : 's'} and merged ${migrationPlan.deletes.length} duplicate${migrationPlan.deletes.length === 1 ? '' : 's'} in interchangeiq.`
      );
    } catch (err: any) {
      showNotice(
        'error',
        err?.message || 'Could not apply Firestore migration. Ensure updated firestore.rules are deployed to interchangeiq.'
      );
    } finally {
      setIsMigratingDb(false);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (filterTab === 'requests' && !isPendingStatus(u.status)) return false;
      if (
        filterTab === 'provisional' &&
        (isPendingStatus(u.status) || u.role !== 'Provisional')
      ) {
        return false;
      }
      if (
        filterTab === 'coaches' &&
        (isPendingStatus(u.status) ||
          !['Coach', 'Head Coach', 'Assistant Coach', 'Manager'].includes(u.role))
      ) {
        return false;
      }
      if (filterTab === 'admins' && !isAdminRole(u.role)) return false;

      if (!q) return true;
      return (
        (u.name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.role || '').toLowerCase().includes(q)
      );
    });
  }, [users, filterTab, searchQuery]);

  const updateUserRecord = async (record: ParsedUserRecord, patch: Partial<UserProfile>, label: string) => {
    setSavingDocId(record.docId);
    try {
      await updateDoc(doc(db, 'users', record.docId), patch);
      showNotice('ok', `Updated ${label} for ${record.name || record.email}.`);
    } catch (err: any) {
      showNotice('error', err?.message || 'Could not update user in Firestore.');
    } finally {
      setSavingDocId(null);
    }
  };

  const handleRoleChange = (record: ParsedUserRecord, nextRole: string) => {
    const nextPortals =
      nextRole === 'Admin'
        ? (['app', 'training'] as PortalId[])
        : nextRole === 'Provisional' || nextRole === 'Player' || nextRole === 'Parent'
          ? []
          : getDefaultPortalsForRole(nextRole);
    void updateUserRecord(record, { role: nextRole, allowedPortals: nextPortals }, 'role');
  };

  const handleTogglePortal = (record: ParsedUserRecord, portal: PortalId) => {
    if (isAdminRole(record.role)) return;
    const current = getUserAllowedPortals(record);
    const exists = current.includes(portal);
    const next = exists ? current.filter((p) => p !== portal) : [...current, portal];
    void updateUserRecord(record, { allowedPortals: next }, 'portal access');
  };

  const handleToggleTeam = (record: ParsedUserRecord, teamId: string) => {
    const current = Array.isArray(record.teamIds) ? record.teamIds : [];
    const exists = current.includes(teamId);
    const next = exists ? current.filter((id) => id !== teamId) : [...current, teamId];
    void updateUserRecord(record, { teamIds: next }, 'team assignment');
  };

  const handleApproveUser = (record: ParsedUserRecord) => {
    const nextRole = record.role === 'Provisional' ? 'Coach' : record.role;
    const currentPortals = getUserAllowedPortals(record);
    const nextPortals =
      currentPortals.length > 0
        ? currentPortals
        : getDefaultPortalsForRole(nextRole).length > 0
          ? getDefaultPortalsForRole(nextRole)
          : (['app', 'training'] as PortalId[]);
    void updateUserRecord(
      record,
      { status: 'Active', role: nextRole, allowedPortals: nextPortals },
      'approval'
    );
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setSavingDocId(target.docId);
    try {
      await deleteDoc(doc(db, 'users', target.docId));
      showNotice('ok', `Removed ${target.name || target.email}.`);
    } catch (err: any) {
      showNotice('error', err?.message || 'Could not remove user from Firestore.');
    } finally {
      setSavingDocId(null);
    }
  };

  const handleResetPasswordConfirm = async () => {
    if (!resetTarget) return;
    const target = resetTarget;
    setResetTarget(null);
    const email = (target.email || '').trim();
    if (!email) {
      showNotice('error', 'No email address found for this user.');
      return;
    }

    setResettingPasswordDocId(target.docId);
    setPasswordResetNotice(null);
    try {
      const result = await sendPasswordReset(email, { name: target.name });
      if (result.ok) {
        const msg =
          result.transport && result.transport !== 'firebase'
            ? `Password reset email dispatched via ${result.transport} to ${email}.`
            : `Password reset email sent via Firebase Auth to ${email}. Ask them to check their inbox and spam folder.`;
        setPasswordResetNotice({ docId: target.docId, status: 'ok', text: msg });
        showNotice('ok', `Password reset sent to ${email}.`);
      } else {
        const errMsg = result.error || 'Password reset email delivery failed.';
        setPasswordResetNotice({ docId: target.docId, status: 'error', text: errMsg });
        showNotice('error', errMsg);
      }
    } catch (err: any) {
      const errMsg = err?.message || 'Could not send password reset email.';
      setPasswordResetNotice({ docId: target.docId, status: 'error', text: errMsg });
      showNotice('error', errMsg);
    } finally {
      setResettingPasswordDocId(null);
    }
  };

  const handleSaveTeamProfile = async (savedTeam: TeamProfile) => {
    const isNew = !teams.some((t) => t.id === savedTeam.id);
    try {
      await setDoc(
        doc(db, 'teams', savedTeam.id),
        {
          name: savedTeam.name,
          createdAt: savedTeam.createdAt || Date.now(),
          showTraining: savedTeam.showTraining !== false,
          showPlayerGrowth: savedTeam.showPlayerGrowth !== false,
          showJarvis: savedTeam.showJarvis !== false,
          isInactive: !!savedTeam.isInactive,
          isDemo: savedTeam.id === DEMO_TEAM_ID ? true : !!savedTeam.isDemo,
          logoUrl: savedTeam.logoUrl || '',
          jumperUrl: savedTeam.jumperUrl || '',
          iconUrl: savedTeam.iconUrl || '',
          ageGroup: savedTeam.ageGroup || '',
          defaultPlayingTemplateId: savedTeam.defaultPlayingTemplateId || '',
          ...(Array.isArray(savedTeam.allowedPortals)
            ? { allowedPortals: savedTeam.allowedPortals }
            : {}),
        },
        { merge: true }
      );
      showNotice(
        'ok',
        isNew
          ? `Created team "${savedTeam.name}". Assign coaches from the Users tab when ready.`
          : `Updated team "${savedTeam.name}".`
      );
    } catch (err: any) {
      showNotice('error', err?.message || 'Could not save team in Firestore.');
    } finally {
      setEditingTeamProfile(null);
    }
  };

  const handleToggleTeamStatus = async (team: TeamProfile) => {
    if (team.id === DEMO_TEAM_ID || team.isDemo) return;
    try {
      await setDoc(
        doc(db, 'teams', team.id),
        { isInactive: !team.isInactive },
        { merge: true }
      );
      showNotice(
        'ok',
        team.isInactive ? `Reactivated ${team.name}.` : `Marked ${team.name} as inactive.`
      );
    } catch (err: any) {
      showNotice('error', err?.message || 'Could not update team status.');
    }
  };

  const handleDeleteTeamConfirm = async () => {
    if (!deleteTeamTarget) return;
    const target = deleteTeamTarget;
    setDeleteTeamTarget(null);
    if (target.id === DEMO_TEAM_ID || target.isDemo) return;
    try {
      await deleteDoc(doc(db, 'teams', target.id));
      showNotice('ok', `Removed team "${target.name}".`);
    } catch (err: any) {
      showNotice('error', err?.message || 'Could not remove team from Firestore.');
    }
  };

  const filteredTeams = useMemo(() => {
    const q = teamSearchQuery.trim().toLowerCase();
    return teams.filter((t) => !q || t.name.toLowerCase().includes(q) || (t.ageGroup || '').toLowerCase().includes(q));
  }, [teams, teamSearchQuery]);

  const handleCopyInviteLink = async (record: ParsedUserRecord) => {
    const code = record.inviteCode || record.docId;
    const link = `${window.location.origin}/?invite=${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedId(record.docId);
      showNotice('ok', 'Invite link copied.');
      window.setTimeout(() => setCopiedId((prev) => (prev === record.docId ? null : prev)), 2000);
    } catch {
      showNotice('error', 'Could not copy invite link.');
    }
  };

  const handleAddRoleSelect = (role: string) => {
    setNewRole(role);
    setNewPortals(getDefaultPortalsForRole(role));
  };

  const handleCreateUserRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError('');
    const emailLower = newEmail.trim().toLowerCase();
    const displayName = newName.trim() || emailLower.split('@')[0];

    if (!emailLower || !emailLower.includes('@')) {
      setAddError('Enter a valid email address.');
      return;
    }

    const exists = users.some((u) => (u.email || '').trim().toLowerCase() === emailLower);
    if (exists) {
      setAddError('A user or request with this email already exists.');
      return;
    }

    setIsCreating(true);
    try {
      const inviteCode = generateInviteCode();
      const docId = `invite_${Date.now()}_${inviteCode.toLowerCase()}`;
      const payload: UserProfile = {
        uid: docId,
        email: emailLower,
        name: displayName,
        role: newRole,
        teamIds: newTeamIds,
        status: newStatus,
        allowedPortals: newRole === 'Admin' ? ['app', 'training'] : newPortals,
        invitedBy: userName || currentUser?.email || 'Admin',
        invitedAt: Date.now(),
        ...(newStatus === 'Pending' ? { inviteCode } : {}),
      };
      await setDoc(doc(db, 'users', docId), payload);
      setShowAddModal(false);
      setNewName('');
      setNewEmail('');
      setNewRole('Coach');
      setNewStatus('Pending');
      setNewTeamIds([]);
      setNewPortals(['app', 'training']);
      showNotice(
        'ok',
        newStatus === 'Pending'
          ? `Added user request for ${emailLower}.`
          : `Added active user profile for ${emailLower}.`
      );
    } catch (err: any) {
      setAddError(err?.message || 'Failed to save user request.');
    } finally {
      setIsCreating(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm px-6 py-5 flex items-center gap-3 text-slate-700">
          <ShieldCheck className="w-5 h-5 text-slate-900 animate-pulse" />
          <span className="text-xs font-extrabold tracking-wide">Verifying session...</span>
        </div>
      </div>
    );
  }

  // Never disclose Admin Portal on the login screen
  if (!isAuthenticated) {
    return (
      <LoginScreen
        defaultUserName={userName}
        onBackToChooser={onSwitchApp ? () => onSwitchApp('chooser') : undefined}
        onLoginSuccess={(name, email) => {
          completeLogin(name, email);
        }}
      />
    );
  }

  if (!usersSnapshotHealthy) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm px-6 py-5 flex items-center gap-3 text-slate-700">
          <Shield className="w-5 h-5 text-emerald-600 animate-pulse" />
          <span className="text-xs font-extrabold tracking-wide">Loading permissions...</span>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    const signedInEmail = (userEmail || currentUser?.email || '').trim();
    return (
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-xl p-6 sm:p-8 text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700">
            <Lock className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-black text-slate-900">Access Restricted</h2>
            <p className="text-xs text-slate-600 font-semibold leading-relaxed">
              Your account ({currentUserProfile?.role || 'Provisional'}) does not have administrator access.
            </p>
            {signedInEmail && (
              <p className="text-xs text-slate-700 font-bold bg-slate-50 border border-slate-200 rounded-xl py-2 px-3 break-all">
                Signed in as: {signedInEmail}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-2.5">
            {onSwitchApp && (
              <button
                type="button"
                onClick={() => onSwitchApp('chooser')}
                className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-extrabold cursor-pointer transition"
              >
                Back to Workspaces
              </button>
            )}
            <button
              type="button"
              onClick={logout}
              className="w-full py-2 text-xs font-bold text-rose-600 hover:underline cursor-pointer"
            >
              Sign Out / Switch Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)] flex flex-col">
      {/* Top Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {onSwitchApp && (
              <button
                type="button"
                onClick={() => onSwitchApp('chooser')}
                className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer shrink-0"
                title="Back to Portal Selection"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="w-9 h-9 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
              <Shield className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 truncate">
                Admin Portal
              </h1>
              <p className="text-[11px] text-slate-500 font-medium truncate">
                User Requests, Roles, Teams & Portal Access
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setEditingTeamProfile('NEW')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-900 text-xs font-extrabold cursor-pointer transition whitespace-nowrap"
            >
              <Landmark className="w-3.5 h-3.5 text-emerald-700" />
              <span>New Team</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAddError('');
                setShowAddModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold cursor-pointer transition whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add Request</span>
            </button>
            <button
              type="button"
              onClick={logout}
              title="Sign Out"
              className="p-2 rounded-xl border border-slate-200 hover:bg-rose-50 hover:text-rose-700 text-slate-600 cursor-pointer transition"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6 flex-1">
        {/* Status Toast */}
        {statusMessage && (
          <div
            className={`flex items-center gap-2 px-4 py-3 rounded-xl text-xs font-bold border ${
              statusMessage.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {statusMessage.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{statusMessage.text}</span>
          </div>
        )}

        {/* Summary KPI Strip */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Total Users', value: stats.total, tone: 'text-slate-900' },
            { label: 'Pending Requests', value: stats.pending, tone: 'text-amber-700' },
            { label: 'Provisional', value: stats.provisional, tone: 'text-orange-700' },
            { label: 'Teams', value: stats.teams, tone: 'text-emerald-700' },
          ].map((item) => (
            <div
              key={item.label}
              className="bg-white border border-slate-200 rounded-2xl px-4 py-3.5"
            >
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {item.label}
              </p>
              <p className={`text-2xl font-extrabold mt-1 ${item.tone}`}>{item.value}</p>
            </div>
          ))}
        </section>

        {/* Legacy DB Migration Prompt (visible only when unmigrated records exist in interchangeiq) */}
        {migrationPlan.totalAffectedDocs > 0 && (
          <section className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                <Database className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-extrabold text-slate-900">
                  InterchangeIQ Database Migration Available
                </p>
                <p className="text-[11px] text-slate-700 font-medium mt-0.5">
                  {migrationPlan.updates.length} record{migrationPlan.updates.length === 1 ? '' : 's'} to normalize/upgrade and {migrationPlan.deletes.length} duplicate{migrationPlan.deletes.length === 1 ? '' : 's'} to merge cleanly into primary UID profiles.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRunDbMigration}
              disabled={isMigratingDb}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-extrabold cursor-pointer transition whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isMigratingDb ? 'animate-spin' : ''}`} />
              <span>{isMigratingDb ? 'Migrating...' : 'Run DB Migration'}</span>
            </button>
          </section>
        )}

        {/* Primary Section Switcher: Users & Requests vs Teams & Club Setup */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAdminView('users')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition whitespace-nowrap ${
                adminView === 'users'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Users & Access ({stats.total})</span>
            </button>
            <button
              type="button"
              onClick={() => setAdminView('teams')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition whitespace-nowrap ${
                adminView === 'teams'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Landmark className="w-3.5 h-3.5" />
              <span>Teams & Setup ({stats.teams})</span>
            </button>
          </div>

          {adminView === 'teams' ? (
            <button
              type="button"
              onClick={() => setEditingTeamProfile('NEW')}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold cursor-pointer transition whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Set Up New Team</span>
            </button>
          ) : (
            <span className="text-[11px] font-semibold text-slate-500 px-2">
              Manage accounts, password resets, team assignments, and portal access.
            </span>
          )}
        </section>

        {adminView === 'users' && (
          <>
        {/* Controls: Filter Tabs + Search */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            {(
              [
                { id: 'all', label: `All (${stats.total})` },
                { id: 'requests', label: `Requests (${stats.pending})` },
                { id: 'provisional', label: `Provisional (${stats.provisional})` },
                { id: 'coaches', label: `Coaches (${stats.coaches})` },
                { id: 'admins', label: `Admins (${stats.admins})` },
              ] as Array<{ id: FilterTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition ${
                  filterTab === tab.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, email, role..."
              className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>
        </section>

        {/* User List */}
        <section className="space-y-3">
          {filteredUsers.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
              <Users className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-extrabold text-slate-800">No matching users</p>
              <p className="text-xs text-slate-500">
                Try another filter or add a new user request.
              </p>
            </div>
          ) : (
            filteredUsers.map((record) => {
              const isPending = isPendingStatus(record.status);
              const recordIsAdmin = isAdminRole(record.role);
              const activePortals = recordIsAdmin
                ? (['app', 'training'] as PortalId[])
                : getUserAllowedPortals(record);
              const isSelf =
                record.docId === currentUser?.uid ||
                record.uid === currentUser?.uid;
              const isBusy = savingDocId === record.docId;

              return (
                <div
                  key={record.docId}
                  className={`bg-white border rounded-2xl p-4 sm:p-5 space-y-4 transition ${
                    isPending
                      ? 'border-amber-300 bg-amber-50/20'
                      : record.role === 'Provisional'
                        ? 'border-orange-200'
                        : 'border-slate-200'
                  } ${isBusy ? 'opacity-70' : ''}`}
                >
                  {/* Row Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center text-xs font-extrabold shrink-0">
                        {(record.name || record.email || '?').slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-extrabold text-slate-900 truncate">
                            {record.name || record.email}
                          </h3>
                          {isPending && (
                            <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-100 text-amber-800">
                              Pending Request
                            </span>
                          )}
                          {!isPending && record.role === 'Provisional' && (
                            <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md bg-orange-100 text-orange-800">
                              Provisional
                            </span>
                          )}
                          {recordIsAdmin && (
                            <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800">
                              Admin
                            </span>
                          )}
                          {isSelf && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                              You
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 font-medium break-all mt-0.5">
                          {record.email}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {(isPending || record.role === 'Provisional') && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleApproveUser(record)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold cursor-pointer transition disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Approve</span>
                        </button>
                      )}
                      {isPending && (
                        <button
                          type="button"
                          onClick={() => handleCopyInviteLink(record)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer transition"
                        >
                          {copiedId === record.docId ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedId === record.docId ? 'Copied' : 'Invite Link'}</span>
                        </button>
                      )}
                      {Boolean(record.email) && (
                        <button
                          type="button"
                          disabled={isBusy || resettingPasswordDocId === record.docId}
                          onClick={() => setResetTarget(record)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-800 text-xs font-bold cursor-pointer transition disabled:opacity-50"
                          title={`Send password reset email to ${record.email}`}
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>
                            {resettingPasswordDocId === record.docId
                              ? 'Sending...'
                              : 'Reset Password'}
                          </span>
                        </button>
                      )}
                      {!isSelf && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setDeleteTarget(record)}
                          title="Remove User"
                          className="p-2 rounded-xl border border-slate-200 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-slate-500 cursor-pointer transition disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {passwordResetNotice && passwordResetNotice.docId === record.docId && (
                    <div
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs font-bold ${
                        passwordResetNotice.status === 'ok'
                          ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Mail className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{passwordResetNotice.text}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPasswordResetNotice(null)}
                        className="p-0.5 rounded hover:bg-black/5 cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {/* Role + Portal Access + Teams Grid */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-slate-100">
                    {/* Role */}
                    <div className="lg:col-span-3 space-y-1.5">
                      <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 block">
                        Role
                      </label>
                      <select
                        value={ROLE_OPTIONS.includes(record.role as any) ? record.role : 'Coach'}
                        disabled={isBusy}
                        onChange={(e) => handleRoleChange(record, e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 cursor-pointer"
                      >
                        {ROLE_OPTIONS.map((roleOpt) => (
                          <option key={roleOpt} value={roleOpt}>
                            {roleOpt}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Portal Access Toggles (drive AppChooser / single-portal routing) */}
                    <div className="lg:col-span-4 space-y-1.5">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 block">
                        Portal Access
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {(
                          [
                            { id: 'app' as PortalId, label: 'Game Management', icon: Trophy },
                            { id: 'training' as PortalId, label: 'Training Planner', icon: BookOpen },
                          ] as const
                        ).map((portal) => {
                          const enabled = activePortals.includes(portal.id);
                          const Icon = portal.icon;
                          return (
                            <button
                              key={portal.id}
                              type="button"
                              disabled={recordIsAdmin || isBusy}
                              onClick={() => handleTogglePortal(record, portal.id)}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                                enabled
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'
                              } ${recordIsAdmin ? 'cursor-default opacity-90' : 'cursor-pointer'}`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                              <span>{portal.label}</span>
                            </button>
                          );
                        })}
                      </div>
                      {!recordIsAdmin && activePortals.length === 1 && (
                        <p className="text-[10px] text-slate-500 font-semibold">
                          Opens directly to their single assigned portal.
                        </p>
                      )}
                      {recordIsAdmin && (
                        <p className="text-[10px] text-emerald-700 font-semibold">
                          Admins always see Game Management, Training Planner, and Admin Portal.
                        </p>
                      )}
                    </div>

                    {/* Team Assignment */}
                    <div className="lg:col-span-5 space-y-1.5">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 block">
                        Assigned Teams
                      </span>
                      {realTeams.length === 0 ? (
                        <p className="text-xs text-slate-400 font-medium py-1.5">
                          No club teams created yet.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {realTeams.map((team) => {
                            const assigned = (record.teamIds || []).includes(team.id);
                            return (
                              <button
                                key={team.id}
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleToggleTeam(record, team.id)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                                  assigned
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                    : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'
                                }`}
                              >
                                {assigned && <Check className="w-3 h-3" />}
                                <span>{team.name}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </section>
          </>
        )}

        {adminView === 'teams' && (
          <section className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">Club Teams & Squad Setup</h2>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  Create new teams, configure age groups and field templates, and manage club branding. Newly created teams sync to Game Management and Training Planner automatically.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative w-full sm:w-56">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={teamSearchQuery}
                    onChange={(e) => setTeamSearchQuery(e.target.value)}
                    placeholder="Search teams..."
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>

            {filteredTeams.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
                <Landmark className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-extrabold text-slate-800">No matching teams</p>
                <button
                  type="button"
                  onClick={() => setEditingTeamProfile('NEW')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold cursor-pointer transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Set Up New Team</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredTeams.map((team) => {
                  const isDemo = team.id === DEMO_TEAM_ID || Boolean(team.isDemo);
                  const assignedCount = users.filter((u) => (u.teamIds || []).includes(team.id)).length;
                  const templateName = team.defaultPlayingTemplateId
                    ? PLAYING_TEMPLATES[team.defaultPlayingTemplateId]?.name || team.defaultPlayingTemplateId
                    : 'Default Format';

                  return (
                    <div
                      key={team.id}
                      className={`bg-white border rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 ${
                        team.isInactive ? 'border-amber-200 bg-amber-50/20' : 'border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden p-1">
                            {team.logoUrl || team.iconUrl ? (
                              <img
                                src={team.logoUrl || team.iconUrl}
                                alt={team.name}
                                className="w-full h-full object-contain"
                              />
                            ) : (
                              <Landmark className="w-5 h-5 text-slate-500" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-sm font-extrabold text-slate-900 truncate">
                                {team.name}
                              </h3>
                              {isDemo && (
                                <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-100 text-amber-800">
                                  Demo
                                </span>
                              )}
                              {team.isInactive && (
                                <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                                  Inactive
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 font-medium mt-0.5">
                              {team.ageGroup || 'All Ages'} · {templateName} · {assignedCount} member{assignedCount === 1 ? '' : 's'}
                            </p>
                          </div>
                        </div>

                        {team.jumperUrl && (
                          <img
                            src={team.jumperUrl}
                            alt={`${team.name} jumper`}
                            className="w-8 h-9 object-contain rounded-lg border border-slate-200 bg-slate-50 p-0.5 shrink-0"
                          />
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                        <span className="text-[10px] font-mono text-slate-400 truncate max-w-[150px]">
                          {team.id}
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingTeamProfile(team)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer transition"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-slate-600" />
                            <span>Edit Setup</span>
                          </button>
                          {!isDemo && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleToggleTeamStatus(team)}
                                className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition ${
                                  team.isInactive
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                                    : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                                }`}
                              >
                                {team.isInactive ? 'Reactivate' : 'End Season'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTeamTarget(team)}
                                title="Delete Team"
                                className="p-2 rounded-xl border border-slate-200 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-slate-500 cursor-pointer transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Add User Request Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <Plus className="w-4 h-4" />
                </div>
                <h2 className="text-base font-extrabold text-slate-900">Add User Request</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateUserRequest} className="p-6 space-y-4">
              {addError && (
                <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
                  {addError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600">Full Name</label>
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Alex Smith"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600">Email Address</label>
                  <input
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="coach@club.com"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600">Role</label>
                  <select
                    value={newRole}
                    onChange={(e) => handleAddRoleSelect(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  >
                    {ROLE_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600">Status</label>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value as 'Pending' | 'Active')}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  >
                    <option value="Pending">Pending Request / Invite</option>
                    <option value="Active">Pre-Approved (Active)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-600 block">
                  Portal Access
                </label>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'app' as PortalId, label: 'Game Management', icon: Trophy },
                      { id: 'training' as PortalId, label: 'Training Planner', icon: BookOpen },
                    ] as const
                  ).map((portal) => {
                    const checked = newRole === 'Admin' || newPortals.includes(portal.id);
                    const Icon = portal.icon;
                    return (
                      <button
                        key={portal.id}
                        type="button"
                        disabled={newRole === 'Admin'}
                        onClick={() =>
                          setNewPortals((prev) =>
                            prev.includes(portal.id)
                              ? prev.filter((p) => p !== portal.id)
                              : [...prev, portal.id]
                          )
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition ${
                          checked
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200'
                        } ${newRole === 'Admin' ? 'cursor-default opacity-90' : 'cursor-pointer'}`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{portal.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-600 block">
                  Assign Teams
                </label>
                {realTeams.length === 0 ? (
                  <p className="text-xs text-slate-400">No club teams available yet.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {realTeams.map((team) => {
                      const selected = newTeamIds.includes(team.id);
                      return (
                        <button
                          key={team.id}
                          type="button"
                          onClick={() =>
                            setNewTeamIds((prev) =>
                              prev.includes(team.id)
                                ? prev.filter((id) => id !== team.id)
                                : [...prev, team.id]
                            )
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                            selected
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                              : 'bg-white text-slate-600 border-slate-200'
                          }`}
                        >
                          {selected && <Check className="w-3 h-3" />}
                          <span>{team.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                >
                  {isCreating ? 'Saving...' : 'Save User Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete User Confirmation Modal */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Remove User"
        message={
          deleteTarget
            ? `Are you sure you want to remove ${deleteTarget.name || deleteTarget.email} from Firestore users?`
            : ''
        }
        confirmLabel="Remove"
        onConfirm={() => void handleDeleteConfirm()}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Password Reset Confirmation Modal */}
      <ConfirmModal
        open={Boolean(resetTarget)}
        title="Send Password Reset"
        message={
          resetTarget
            ? isPendingStatus(resetTarget.status)
              ? `Send a password reset email to ${resetTarget.email}? Note: this user is still Pending an invite—if they haven't created a login yet, share their Invite Link instead.`
              : `Send a secure password reset email to ${resetTarget.email}?`
            : ''
        }
        confirmLabel="Send Reset Email"
        onConfirm={() => void handleResetPasswordConfirm()}
        onCancel={() => setResetTarget(null)}
      />

      {/* Delete Team Confirmation Modal */}
      <ConfirmModal
        open={Boolean(deleteTeamTarget)}
        title="Remove Team"
        message={
          deleteTeamTarget
            ? `Are you sure you want to remove ${deleteTeamTarget.name} from club teams?`
            : ''
        }
        confirmLabel="Remove Team"
        onConfirm={() => void handleDeleteTeamConfirm()}
        onCancel={() => setDeleteTeamTarget(null)}
      />

      {/* Create / Edit Team Modal */}
      {editingTeamProfile !== null && (
        <TeamEditModal
          team={editingTeamProfile === 'NEW' ? null : editingTeamProfile}
          onClose={() => setEditingTeamProfile(null)}
          onSave={(team) => {
            void handleSaveTeamProfile(team);
          }}
        />
      )}
    </div>
  );
}
