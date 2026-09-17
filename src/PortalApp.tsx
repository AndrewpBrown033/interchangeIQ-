import React, { useEffect, useMemo, useState } from 'react';
import { 
  CalendarDays, 
  Check, 
  LogOut, 
  MessageSquare, 
  Plus, 
  ShieldCheck, 
  Users, 
  X, 
  LayoutGrid, 
  Trophy, 
  MapPin, 
  Clock, 
  UserCheck, 
  Sparkles, 
  AlertCircle,
  ChevronRight,
  Send,
  Pin,
  ListTodo,
  BookOpen
} from 'lucide-react';
import { addDoc, collection, doc, getDoc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { auth, db, ensureFirebaseAuthSession } from './lib/firebase';
import LoginScreen from './components/LoginScreen';
import ChatChannelsView from './components/ChatChannelsView';
import TeamCalendarView from './components/TeamCalendarView';
import TeamTasksView from './components/TeamTasksView';
import { Player, TeamProfile, UserProfile, TeamTask, isCoachRole } from './types';

type PortalEvent = { 
  id: string; 
  title: string; 
  type: string; 
  startsAt: string; 
  location?: string; 
  createdBy?: string;
  notes?: string;
  rsvps?: Record<string, RSVP>;
};

type PortalPost = { 
  id: string; 
  title: string; 
  body: string; 
  authorName: string; 
  createdAt?: any; 
  pinned?: boolean; 
  authorUid?: string;
};

type RSVP = 'going' | 'maybe' | 'unavailable';

interface PortalAppProps {
  onSwitchApp?: (app: 'chooser' | 'app' | 'portal' | 'training') => void;
}

export default function PortalApp({ onSwitchApp }: PortalAppProps) {
  const [currentUser, setCurrentUser] = useState<User | null>(() => auth.currentUser);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return localStorage.getItem('iiq_authenticated') === 'true';
  });
  const [userName, setUserName] = useState<string>(() => {
    return localStorage.getItem('iiq_username') || 'Team Member';
  });
  const [userEmail, setUserEmail] = useState<string>(() => {
    return localStorage.getItem('iiq_user_email') || '';
  });
  const [isDebugEnabled] = useState<boolean>(() => {
    return localStorage.getItem('iiq_debug_enabled') === 'true';
  });

  const [userRole, setUserRole] = useState<string>('Member');
  const [userAssignedTeamIds, setUserAssignedTeamIds] = useState<string[]>([]);
  const [teams, setTeams] = useState<TeamProfile[]>([]);
  const [activeTeamId, setActiveTeamId] = useState<string>('');
  const [players, setPlayers] = useState<Player[]>([]);
  const [posts, setPosts] = useState<PortalPost[]>([]);
  const [events, setEvents] = useState<PortalEvent[]>([]);
  const [tasks, setTasks] = useState<TeamTask[]>([]);
  const [rsvps, setRsvps] = useState<Record<string, RSVP>>({});
  const [loadingProfile, setLoadingProfile] = useState<boolean>(true);
  const [activePortalTab, setActivePortalTab] = useState<'overview' | 'tasks' | 'calendar' | 'chat'>('overview');
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const [selectedChatChannelId, setSelectedChatChannelId] = useState<string>('');
  const [registeredUsers, setRegisteredUsers] = useState<UserProfile[]>([]);

  // Forms
  const [showPostForm, setShowPostForm] = useState(false);
  const [showEventForm, setShowEventForm] = useState(false);
  const [postTitle, setPostTitle] = useState('');
  const [postBody, setPostBody] = useState('');
  const [postPinned, setPostPinned] = useState(false);
  const [eventTitle, setEventTitle] = useState('');
  const [eventType, setEventType] = useState('Training');
  const [eventDate, setEventDate] = useState('');
  const [eventLocation, setEventLocation] = useState('');
  const [eventNotes, setEventNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Listen to Firebase Auth state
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

  // Fetch user profile from Firestore once authenticated
  useEffect(() => {
    if (!currentUser) {
      setLoadingProfile(false);
      return;
    }

    setLoadingProfile(true);
    const userDocRef = doc(db, 'users', currentUser.uid);
    getDoc(userDocRef)
      .then((snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data();
          if (data.name) {
            setUserName(data.name);
            localStorage.setItem('iiq_username', data.name);
          }
          if (data.role) setUserRole(data.role);
          const teamIds = Array.isArray(data.teamIds) ? data.teamIds : [];
          setUserAssignedTeamIds(teamIds);
        }
      })
      .catch((err) => {
        console.warn('Could not fetch user profile from Firestore:', err);
      })
      .finally(() => {
        setLoadingProfile(false);
      });
  }, [currentUser]);

  // Subscribe to registered users directory
  useEffect(() => {
    if (!currentUser && !isAuthenticated) return;
    const unsubscribe = onSnapshot(
      collection(db, 'users'),
      (snapshot) => {
        const list: UserProfile[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          if (data && data.uid) {
            list.push({
              uid: data.uid,
              email: data.email || '',
              name: data.name || '',
              role: data.role || 'Member',
              teamIds: Array.isArray(data.teamIds) ? data.teamIds : [],
              status: data.status || 'Active',
            });
          }
        });
        setRegisteredUsers(list);
      },
      (err) => {
        console.warn('Could not fetch users for portal chat:', err);
      }
    );
    return () => unsubscribe();
  }, [currentUser, isAuthenticated]);

  // Subscribe to Teams collection
  useEffect(() => {
    if (!currentUser && !isAuthenticated) return;

    const unsubscribe = onSnapshot(
      collection(db, 'teams'),
      (snapshot) => {
        const allTeams = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as TeamProfile));
        const isAdmin = userRole === 'Admin';
        
        const filtered = allTeams.filter((t) => {
          if (isAdmin) return true;
          if (userAssignedTeamIds.length > 0) return userAssignedTeamIds.includes(t.id);
          return true; // Fallback to let them see active teams
        });

        setTeams(filtered);
        setActiveTeamId((current) => {
          if (current && filtered.some((t) => t.id === current)) return current;
          return filtered[0]?.id || '';
        });
      },
      (err) => {
        console.warn('Could not fetch teams for portal:', err);
        // Fallback to local storage teams if offline
        try {
          const saved = localStorage.getItem('iiq_teams');
          if (saved) {
            const parsed = JSON.parse(saved);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setTeams(parsed);
              setActiveTeamId(parsed[0].id);
            }
          }
        } catch {
          // ignore
        }
      }
    );

    return () => unsubscribe();
  }, [currentUser, isAuthenticated, userRole, userAssignedTeamIds]);

  const activeTeam = useMemo(() => {
    return teams.find((t) => t.id === activeTeamId) || teams[0];
  }, [teams, activeTeamId]);

  const canManage = useMemo(() => {
    return ['Admin', 'Coach', 'Head Coach', 'Assistant Coach', 'Team Manager'].includes(userRole);
  }, [userRole]);

  // Real-time listener for Posts, Events, and Roster for active team
  useEffect(() => {
    if (!activeTeamId || !currentUser) return;

    const teamRef = doc(db, 'teams', activeTeamId);
    const portalRef = doc(db, 'portalTeams', activeTeamId);

    const unsubTeam = onSnapshot(
      teamRef,
      (snap) => {
        if (snap.exists() && Array.isArray(snap.data().players)) {
          setPlayers(snap.data().players as Player[]);
        } else {
          setPlayers([]);
        }
      },
      () => setPlayers([])
    );

    const unsubPosts = onSnapshot(
      query(collection(portalRef, 'posts'), orderBy('createdAt', 'desc')),
      (snap) => {
        setPosts(snap.docs.map((d) => ({ id: d.id, ...d.data() } as PortalPost)));
      },
      () => setPosts([])
    );

    const unsubEvents = onSnapshot(
      query(collection(portalRef, 'events'), orderBy('startsAt', 'asc')),
      (snap) => {
        const evs = snap.docs.map((d) => ({ id: d.id, ...d.data() } as PortalEvent));
        setEvents(evs);
        const myRsvps: Record<string, RSVP> = {};
        evs.forEach((ev) => {
          if (ev.rsvps && currentUser.uid && ev.rsvps[currentUser.uid]) {
            myRsvps[ev.id] = ev.rsvps[currentUser.uid];
          }
        });
        setRsvps(myRsvps);
      },
      () => setEvents([])
    );

    const unsubTasks = onSnapshot(
      query(collection(portalRef, 'tasks'), orderBy('createdAt', 'desc')),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          teamId: activeTeamId,
          title: d.data().title || '',
          description: d.data().description || '',
          type: d.data().type || 'chat_callout',
          channelName: d.data().channelName || 'general',
          channelId: d.data().channelId || '',
          authorName: d.data().authorName || '',
          dueDate: d.data().dueDate || '',
          completed: Boolean(d.data().completed),
          createdAt: d.data().createdAt || Date.now(),
          createdBy: d.data().createdBy || ''
        } as TeamTask));
        setTasks(list);
      },
      () => setTasks([])
    );

    return () => {
      unsubTeam();
      unsubPosts();
      unsubEvents();
      unsubTasks();
    };
  }, [activeTeamId, currentUser]);

  // Listen for unread messages across all visible channels for active team
  useEffect(() => {
    if (!activeTeamId || !currentUser) {
      setUnreadChatCount(0);
      return;
    }

    const channelsColRef = collection(db, 'portalTeams', activeTeamId, 'channels');
    const unsubscribeChannels = onSnapshot(channelsColRef, (snapshot) => {
      const channelCounts: Record<string, number> = {};
      const unsubs: (() => void)[] = [];

      snapshot.docs.forEach((docSnap) => {
        const chData = docSnap.data();
        const chId = docSnap.id;

        // Coach-only filtering
        if (chData.type === 'coach_only' && !isCoachRole(userRole)) {
          return;
        }
        // Assigned users filtering
        if (chData.assignedUserIds && chData.assignedUserIds.length > 0) {
          if (!chData.assignedUserIds.includes(currentUser.uid) && !isCoachRole(userRole)) {
            return;
          }
        }

        const lastRead = Number(localStorage.getItem(`iiq_chat_read_${activeTeamId}_${chId}`) || 0);
        const msgsColRef = collection(db, 'portalTeams', activeTeamId, 'channels', chId, 'messages');
        const q = query(msgsColRef, orderBy('createdAt', 'desc'), limit(20));

        const unsub = onSnapshot(q, (msgSnap) => {
          let count = 0;
          msgSnap.docs.forEach((mDoc) => {
            const m = mDoc.data();
            const cTime = typeof m.createdAt === 'number' ? m.createdAt : (m.createdAt?.toMillis ? m.createdAt.toMillis() : 0);
            if (cTime > lastRead && m.authorUid !== currentUser.uid) {
              count++;
            }
          });
          channelCounts[chId] = count;
          const sum = Object.values(channelCounts).reduce((a, b) => a + b, 0);
          setUnreadChatCount(sum);
        }, (err) => {
          console.warn('Channel unread count error:', err);
        });
        unsubs.push(unsub);
      });

      return () => {
        unsubs.forEach((u) => u());
      };
    });

    return () => {
      unsubscribeChannels();
    };
  }, [activeTeamId, currentUser, userRole, activePortalTab]);

  // Calculate pending attendance & call-outs
  const pendingAttendanceCount = useMemo(() => {
    const now = Date.now();
    return events.filter((ev) => {
      if (!ev.startsAt) return false;
      const t = new Date(ev.startsAt).getTime();
      // Only consider upcoming or within last 12h
      if (t < now - 12 * 60 * 60 * 1000) return false;
      const myRsvp = rsvps[ev.id];
      return !myRsvp;
    }).length;
  }, [events, rsvps]);

  const pendingTasksCount = useMemo(() => {
    let ackIds: string[] = [];
    try {
      ackIds = JSON.parse(localStorage.getItem(`iiq_ack_tasks_${currentUser?.uid}_${activeTeamId}`) || '[]');
    } catch {
      // ignore
    }
    const activeCallouts = tasks.filter((t) => !t.completed && !ackIds.includes(t.id)).length;
    return pendingAttendanceCount + activeCallouts;
  }, [tasks, pendingAttendanceCount, currentUser, activeTeamId]);

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
    localStorage.removeItem('iiq_authenticated');
    setIsAuthenticated(false);
    setCurrentUser(null);
  };

  const handleSavePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeamId || !currentUser || !postTitle.trim() || !postBody.trim()) return;
    setIsSubmitting(true);
    try {
      await addDoc(collection(db, 'portalTeams', activeTeamId, 'posts'), {
        title: postTitle.trim(),
        body: postBody.trim(),
        authorName: userName,
        authorUid: currentUser.uid,
        createdAt: serverTimestamp(),
        pinned: postPinned
      });
      setPostTitle('');
      setPostBody('');
      setPostPinned(false);
      setShowPostForm(false);
    } catch (err) {
      console.error('Failed to post announcement:', err);
      alert('Could not publish announcement. Please check permissions.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeamId || !currentUser || !eventTitle.trim() || !eventDate) return;
    setIsSubmitting(true);
    try {
      await addDoc(collection(db, 'portalTeams', activeTeamId, 'events'), {
        title: eventTitle.trim(),
        type: eventType,
        startsAt: eventDate,
        location: eventLocation.trim(),
        notes: eventNotes.trim(),
        createdBy: currentUser.uid,
        rsvps: {}
      });
      setEventTitle('');
      setEventDate('');
      setEventLocation('');
      setEventNotes('');
      setShowEventForm(false);
    } catch (err) {
      console.error('Failed to schedule event:', err);
      alert('Could not schedule event. Please check permissions.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRespondRSVP = async (event: PortalEvent, response: RSVP) => {
    if (!activeTeamId || !currentUser) return;
    try {
      setRsvps((prev) => ({ ...prev, [event.id]: response }));
      const eventDocRef = doc(db, 'portalTeams', activeTeamId, 'events', event.id);
      await setDoc(eventDocRef, {
        rsvps: {
          [currentUser.uid]: response
        }
      }, { merge: true });
    } catch (err) {
      console.error('Failed to submit RSVP:', err);
    }
  };

  // If not authenticated, show the identical LoginScreen
  if (!isAuthenticated && !currentUser) {
    return (
      <LoginScreen
        defaultUserName={userName}
        isDebugEnabled={isDebugEnabled}
        onBackToChooser={() => onSwitchApp?.('chooser')}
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
              console.warn('Firebase Auth sync error on portal login:', err);
            });
          }
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)] flex flex-col">
      {/* Top Header */}
      <header className="bg-white border-b border-[var(--line)] sticky top-0 z-30 shadow-2xs">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          {/* Brand & Team info */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-[var(--blue)] overflow-hidden shrink-0 shadow-xs">
              {activeTeam?.logoUrl || activeTeam?.iconUrl ? (
                <img src={activeTeam.logoUrl || activeTeam.iconUrl} alt={activeTeam?.name || 'Squad'} className="w-full h-full object-contain" />
              ) : (
                <ShieldCheck className="w-6 h-6 text-blue-600" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[10px] uppercase font-black tracking-wider text-[var(--muted)]">InterchangeIQ Portal</span>
                <span className="text-[10px] font-black px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 uppercase">Live</span>
              </div>
              <h1 className="text-sm sm:text-base font-black text-[var(--navy)] truncate">
                {activeTeam?.name || 'My Squad'}
              </h1>
            </div>
          </div>

          {/* Action buttons & Switcher */}
          <div className="flex items-center gap-2 sm:gap-3">
            {teams.length > 1 && (
              <select
                value={activeTeamId}
                onChange={(e) => setActiveTeamId(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-black text-slate-700 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer max-w-[130px] sm:max-w-[200px]"
              >
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            )}

            {/* Quick Switch to Game Management */}
            <button
              onClick={() => onSwitchApp ? onSwitchApp('app') : window.location.href = '/app'}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 hover:bg-blue-100 text-blue-700 text-xs font-black transition cursor-pointer"
              title="Open Game Management"
            >
              <Trophy className="w-3.5 h-3.5 text-blue-600" />
              <span>Game Management</span>
            </button>

            {/* Quick Switch to Training Planner */}
            <button
              onClick={() => onSwitchApp ? onSwitchApp('training') : window.location.href = '/training'}
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-indigo-700 text-xs font-black transition cursor-pointer"
              title="Open Training Planner"
            >
              <BookOpen className="w-3.5 h-3.5 text-indigo-600" />
              <span>Training Planner</span>
            </button>

            {/* Back to Apps selection */}
            <button
              onClick={() => onSwitchApp ? onSwitchApp('chooser') : window.location.href = '/'}
              className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition cursor-pointer"
              title="All Apps"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>

            {/* User badge & Logout */}
            <div className="h-6 w-px bg-slate-200 hidden sm:block" />
            
            <div className="hidden md:flex items-center gap-2 pl-1 text-right">
              <div>
                <span className="text-xs font-black text-slate-800 block leading-tight">{userName}</span>
                <span className="text-[10px] text-slate-400 font-semibold">{userRole || 'Member'}</span>
              </div>
            </div>

            <button
              onClick={handleLogout}
              title="Sign out"
              className="p-2 rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-600 transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-6xl w-full mx-auto p-4 lg:p-6 space-y-6 flex-1">
        {/* Welcome Banner */}
        <section className="bg-gradient-to-r from-[var(--navy)] via-[#102A43] to-indigo-900 text-white p-6 sm:p-8 rounded-3xl shadow-lg relative overflow-hidden">
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs uppercase tracking-widest font-black text-indigo-300">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Squad Hub & Community</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-white">
                Welcome back, {userName}
              </h2>
              <p className="text-xs sm:text-sm text-indigo-100/90 font-medium max-w-xl">
                Stay updated on upcoming matches, training sessions, team notices, and submit player availability.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 md:pt-0">
              <button
                onClick={() => onSwitchApp ? onSwitchApp('app') : window.location.href = '/app'}
                className="px-4 py-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl text-xs font-black flex items-center gap-2 transition cursor-pointer"
              >
                <Trophy className="w-4 h-4 text-amber-300" />
                <span>Open Game Day & Lineups</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* Consolidated Portal Screen Navigation & Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Main View Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-100/90 rounded-2xl border border-slate-200/80">
            <button
              onClick={() => setActivePortalTab('overview')}
              className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition cursor-pointer ${
                activePortalTab === 'overview'
                  ? 'bg-white text-[var(--navy)] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-4 h-4 text-blue-600" />
              <span>Squad Bulletin</span>
            </button>

            <button
              onClick={() => setActivePortalTab('tasks')}
              className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition cursor-pointer ${
                activePortalTab === 'tasks'
                  ? 'bg-white text-[var(--navy)] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ListTodo className="w-4 h-4 text-amber-600" />
              <span>Tasks & Call-Outs</span>
              {pendingTasksCount > 0 && (
                <span className="text-[10px] font-black px-1.5 py-0.2 rounded-full bg-rose-500 text-white animate-pulse">
                  {pendingTasksCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setActivePortalTab('calendar')}
              className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition cursor-pointer ${
                activePortalTab === 'calendar'
                  ? 'bg-white text-[var(--navy)] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CalendarDays className="w-4 h-4 text-emerald-600" />
              <span>Upcoming Calendar</span>
              {events.length > 0 && (
                <span className="text-[10px] font-black px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800">
                  {events.length}
                </span>
              )}
            </button>

            <button
              onClick={() => setActivePortalTab('chat')}
              className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition cursor-pointer ${
                activePortalTab === 'chat'
                  ? 'bg-white text-[var(--navy)] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageSquare className="w-4 h-4 text-indigo-600" />
              <span>Team Chat</span>
              {unreadChatCount > 0 ? (
                <span className="text-[10px] font-black px-1.5 py-0.2 rounded-full bg-rose-500 text-white animate-pulse">
                  {unreadChatCount}
                </span>
              ) : (
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
              )}
            </button>
          </div>

          {/* Quick Actions (Game Day & Coach Notice/Event Triggers) */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => onSwitchApp ? onSwitchApp('app') : window.location.href = '/app'}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black flex items-center gap-1.5 transition shadow-xs cursor-pointer"
            >
              <Trophy className="w-4 h-4 text-amber-300" />
              <span>Game Day & Lineups</span>
            </button>

            {canManage && (
              <>
                <button
                  onClick={() => {
                    if (activePortalTab !== 'overview') setActivePortalTab('overview');
                    setShowPostForm(true);
                    window.scrollTo({ top: 340, behavior: 'smooth' });
                  }}
                  className="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-black flex items-center gap-1.5 transition shadow-2xs cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-blue-600" />
                  <span>Notice</span>
                </button>

                <button
                  onClick={() => {
                    if (activePortalTab !== 'overview') setActivePortalTab('overview');
                    setShowEventForm(true);
                    window.scrollTo({ top: 340, behavior: 'smooth' });
                  }}
                  className="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-black flex items-center gap-1.5 transition shadow-2xs cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-emerald-600" />
                  <span>Event</span>
                </button>
              </>
            )}
          </div>
        </div>

        {activePortalTab === 'calendar' ? (
          /* CALENDAR TAB SCREEN: Dedicated Interactive Month & Agenda Calendar */
          <TeamCalendarView
            teamId={activeTeamId}
            teamName={activeTeam?.name || 'My Squad'}
            events={events}
            currentUserUid={currentUser?.uid || ''}
            userName={userName}
            userRole={userRole}
            onRespondRSVP={handleRespondRSVP}
            rsvps={rsvps}
          />
        ) : activePortalTab === 'tasks' ? (
          /* TASKS TAB SCREEN: Calendar Game/Training Appointments & Chat Channel Call-Outs */
          <TeamTasksView
            teamId={activeTeamId}
            teamName={activeTeam?.name || 'My Squad'}
            events={events}
            tasks={tasks}
            currentUserUid={currentUser?.uid || ''}
            userName={userName}
            userRole={userRole}
            registeredUsers={registeredUsers}
            rsvps={rsvps}
            onRespondRSVP={handleRespondRSVP}
            onNavigateToChat={(channelId) => {
              if (channelId) setSelectedChatChannelId(channelId);
              setActivePortalTab('chat');
            }}
          />
        ) : activePortalTab === 'chat' ? (
          /* CHAT TAB SCREEN: Dedicated Full-Screen Team Chat Channels */
          <div className="w-full space-y-4">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center font-black shadow-2xs">
                  <MessageSquare className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-[var(--navy)] uppercase tracking-wider">
                    Team Chat Channels
                  </h3>
                  <p className="text-xs text-slate-400 font-semibold">
                    Public squad grounds for players and parents, plus private coach-only channels
                  </p>
                </div>
              </div>

              <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-black">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>Real-Time Active</span>
              </span>
            </div>

            <ChatChannelsView
              teamId={activeTeamId}
              teamName={activeTeam?.name || 'My Squad'}
              currentUserUid={currentUser?.uid || ''}
              userName={userName}
              userEmail={userEmail}
              userRole={userRole}
              registeredUsers={registeredUsers}
              initialChannelId={selectedChatChannelId}
              onUnreadCountChange={setUnreadChatCount}
            />
          </div>
        ) : (
          /* OVERVIEW SCREEN: Bulletin & Schedule, with pending action items strip */
          <div className="space-y-6">
            {/* Pending Tasks Alert Strip */}
            {pendingTasksCount > 0 && (
              <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center font-black shadow-xs shrink-0">
                    <ListTodo className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-black text-amber-950">Action Items Pending ({pendingTasksCount})</h4>
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-200 text-amber-900">
                        Response Needed
                      </span>
                    </div>
                    <p className="text-xs text-amber-800 font-medium">
                      {pendingAttendanceCount > 0
                        ? `You have ${pendingAttendanceCount} match/training appointments waiting for your attendance confirmation.`
                        : `You have squad call-outs and action items from your coaches.`}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setActivePortalTab('tasks')}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 transition cursor-pointer self-start sm:self-auto shrink-0 shadow-xs"
                >
                  <span>Review Tasks & RSVPs</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* 2 Column Hub: Left = Announcements, Right = Schedule & Attendance */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Announcements & Bulletin */}
              <section className="lg:col-span-2 bg-white rounded-3xl border border-[var(--line)] shadow-xs overflow-hidden flex flex-col">
                <div className="p-4 sm:p-5 border-b border-[var(--line)] flex items-center justify-between bg-slate-50/50">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                      <MessageSquare className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-black text-[var(--navy)]">Team Bulletin & Notices</h3>
                      <p className="text-[11px] text-slate-400 font-semibold">Important updates from coaching staff</p>
                    </div>
                  </div>

                  {canManage && (
                    <button
                      onClick={() => setShowPostForm(!showPostForm)}
                      className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center gap-1.5 transition shadow-xs cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Post Notice</span>
                    </button>
                  )}
                </div>

            {/* Post Notice Form */}
            {showPostForm && (
              <form onSubmit={handleSavePost} className="p-4 sm:p-5 bg-blue-50/40 border-b border-[var(--line)] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-blue-900 uppercase tracking-wider">New Announcement</span>
                  <button type="button" onClick={() => setShowPostForm(false)} className="text-slate-400 hover:text-slate-600">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={postTitle}
                  onChange={(e) => setPostTitle(e.target.value)}
                  placeholder="Announcement Title (e.g. Venue Change for Saturday Game)"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-bold bg-white text-slate-900 outline-none focus:ring-2 focus:ring-blue-500"
                />
                <textarea
                  required
                  rows={4}
                  value={postBody}
                  onChange={(e) => setPostBody(e.target.value)}
                  placeholder="Write the full message details here..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white text-slate-900 outline-none focus:ring-2 focus:ring-blue-500"
                />
                <div className="flex items-center justify-between pt-1">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={postPinned}
                      onChange={(e) => setPostPinned(e.target.checked)}
                      className="rounded text-blue-600 focus:ring-blue-500"
                    />
                    <span>Pin to top of bulletin</span>
                  </label>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPostForm(false)}
                      className="px-3 py-1.5 text-xs font-bold text-slate-500 hover:bg-slate-200/60 rounded-xl"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{isSubmitting ? 'Posting...' : 'Publish'}</span>
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Posts List */}
            <div className="divide-y divide-slate-100 flex-1">
              {posts.length > 0 ? (
                posts.map((post) => (
                  <article key={post.id} className="p-4 sm:p-5 hover:bg-slate-50/50 transition">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          {post.pinned && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                              <Pin className="w-2.5 h-2.5" /> Pinned
                            </span>
                          )}
                          <span className="text-[11px] font-black text-slate-400">
                            {post.authorName}
                          </span>
                        </div>
                        <h4 className="text-base font-black text-[var(--navy)]">{post.title}</h4>
                      </div>
                    </div>
                    <p className="text-sm text-slate-600 mt-2 whitespace-pre-wrap leading-relaxed">
                      {post.body}
                    </p>
                  </article>
                ))
              ) : (
                <div className="p-12 text-center space-y-2">
                  <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-500 flex items-center justify-center mx-auto">
                    <MessageSquare className="w-6 h-6" />
                  </div>
                  <h4 className="text-sm font-black text-slate-700">No Announcements Yet</h4>
                  <p className="text-xs text-slate-400 max-w-sm mx-auto">
                    Notices and messages published by coaches or managers will appear here.
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* Schedule & Attendance */}
          <section className="bg-white rounded-3xl border border-[var(--line)] shadow-xs overflow-hidden flex flex-col">
            <div className="p-4 sm:p-5 border-b border-[var(--line)] flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <CalendarDays className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-[var(--navy)]">Upcoming Schedule</h3>
                  <p className="text-[11px] text-slate-400 font-semibold">Games, training & RSVPs</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setActivePortalTab('calendar')}
                  className="text-xs font-black text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1.5 rounded-xl border border-emerald-200 flex items-center gap-1 transition cursor-pointer"
                  title="View Full Events Calendar"
                >
                  <span>Full Calendar &rarr;</span>
                </button>
                {canManage && (
                  <button
                    onClick={() => setShowEventForm(!showEventForm)}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5 transition shadow-xs cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add</span>
                  </button>
                )}
              </div>
            </div>

            {/* Add Event Form */}
            {showEventForm && (
              <form onSubmit={handleSaveEvent} className="p-4 sm:p-5 bg-emerald-50/40 border-b border-[var(--line)] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-emerald-900 uppercase tracking-wider">Schedule Event</span>
                  <button type="button" onClick={() => setShowEventForm(false)} className="text-slate-400 hover:text-slate-600">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  placeholder="Event Title (e.g. Round 4 vs Tigers)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold bg-white text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={eventType}
                    onChange={(e) => setEventType(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold bg-white text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="Training">Training</option>
                    <option value="Match Day">Match Day</option>
                    <option value="Team Meeting">Team Meeting</option>
                    <option value="Social Event">Social Event</option>
                  </select>
                  <input
                    type="datetime-local"
                    required
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <input
                  type="text"
                  value={eventLocation}
                  onChange={(e) => setEventLocation(e.target.value)}
                  placeholder="Location / Ground (e.g. Oval 2, Main Park)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowEventForm(false)}
                    className="px-3 py-1.5 text-xs font-bold text-slate-500 hover:bg-slate-200/60 rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black shadow-sm disabled:opacity-50 cursor-pointer"
                  >
                    {isSubmitting ? 'Saving...' : 'Save to Schedule'}
                  </button>
                </div>
              </form>
            )}

            {/* Events List */}
            <div className="divide-y divide-slate-100 flex-1">
              {events.length > 0 ? (
                events.map((event) => {
                  const myRsvp = rsvps[event.id];
                  return (
                    <article key={event.id} className="p-4 sm:p-5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                            {event.type}
                          </span>
                          <h4 className="text-sm font-black text-[var(--navy)] mt-1">{event.title}</h4>
                        </div>
                      </div>

                      <div className="space-y-1 text-xs text-slate-500 font-medium">
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>
                            {new Date(event.startsAt).toLocaleString([], {
                              weekday: 'short',
                              month: 'short',
                              day: 'numeric',
                              hour: 'numeric',
                              minute: '2-digit'
                            })}
                          </span>
                        </div>
                        {event.location && (
                          <div className="flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{event.location}</span>
                          </div>
                        )}
                      </div>

                      {/* RSVP Buttons */}
                      <div className="pt-2 border-t border-slate-100">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">
                          Your Availability:
                        </span>
                        <div className="grid grid-cols-3 gap-1.5">
                          <button
                            onClick={() => handleRespondRSVP(event, 'going')}
                            className={`py-1.5 px-2 rounded-xl text-[11px] font-black flex items-center justify-center gap-1 transition cursor-pointer ${
                              myRsvp === 'going'
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            }`}
                          >
                            <Check className="w-3 h-3" />
                            <span>Going</span>
                          </button>
                          <button
                            onClick={() => handleRespondRSVP(event, 'maybe')}
                            className={`py-1.5 px-2 rounded-xl text-[11px] font-black flex items-center justify-center gap-1 transition cursor-pointer ${
                              myRsvp === 'maybe'
                                ? 'bg-amber-500 text-white shadow-xs'
                                : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                            }`}
                          >
                            <span>Maybe</span>
                          </button>
                          <button
                            onClick={() => handleRespondRSVP(event, 'unavailable')}
                            className={`py-1.5 px-2 rounded-xl text-[11px] font-black flex items-center justify-center gap-1 transition cursor-pointer ${
                              myRsvp === 'unavailable'
                                ? 'bg-rose-600 text-white shadow-xs'
                                : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                            }`}
                          >
                            <X className="w-3 h-3" />
                            <span>Can&apos;t</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })
              ) : (
                <div className="p-12 text-center space-y-2">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                    <CalendarDays className="w-6 h-6" />
                  </div>
                  <h4 className="text-sm font-black text-slate-700">No Upcoming Events</h4>
                  <p className="text-xs text-slate-400 max-w-xs mx-auto">
                    Upcoming games and training sessions will be listed here.
                  </p>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
      )}
      </main>
    </div>
  );
}
