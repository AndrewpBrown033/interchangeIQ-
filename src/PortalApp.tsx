import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Check, LogOut, MessageSquare, Plus, ShieldCheck, Users, X } from 'lucide-react';
import { addDoc, collection, doc, getDoc, onSnapshot, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { auth, db } from './lib/firebase';
import LoginScreen from './components/LoginScreen';
import { Player, TeamProfile } from './types';

type PortalEvent = { id: string; title: string; type: string; startsAt: string; location?: string; createdBy?: string };
type PortalPost = { id: string; title: string; body: string; authorName: string; createdAt?: number; pinned?: boolean };
type RSVP = 'going' | 'maybe' | 'unavailable';

export default function PortalApp() {
  const [user, setUser] = useState<User | null>(null);
  const [userName, setUserName] = useState('');
  const [userRole, setUserRole] = useState('');
  const [teams, setTeams] = useState<TeamProfile[]>([]);
  const [activeTeamId, setActiveTeamId] = useState('');
  const [players, setPlayers] = useState<Player[]>([]);
  const [posts, setPosts] = useState<PortalPost[]>([]);
  const [events, setEvents] = useState<PortalEvent[]>([]);
  const [rsvps, setRsvps] = useState<Record<string, RSVP>>({});
  const [showPostForm, setShowPostForm] = useState(false);
  const [showEventForm, setShowEventForm] = useState(false);
  const [postTitle, setPostTitle] = useState('');
  const [postBody, setPostBody] = useState('');
  const [eventTitle, setEventTitle] = useState('');
  const [eventType, setEventType] = useState('training');
  const [eventDate, setEventDate] = useState('');
  const [eventLocation, setEventLocation] = useState('');

  useEffect(() => onAuthStateChanged(auth, (nextUser) => setUser(nextUser)), []);

  useEffect(() => {
    if (!user) return;
    getDoc(doc(db, 'users', user.uid)).then((snapshot) => {
      const profile = snapshot.exists() ? snapshot.data() : {};
      setUserName(profile.name || user.displayName || user.email?.split('@')[0] || 'Team member');
      setUserRole(profile.role || '');
      const teamIds = Array.isArray(profile.teamIds) ? profile.teamIds : [];
      if (!teamIds.length) return;
      onSnapshot(collection(db, 'teams'), (teamSnapshot) => {
        const allowed = teamSnapshot.docs
          .map((item) => ({ id: item.id, ...item.data() } as TeamProfile))
          .filter((team) => teamIds.includes(team.id));
        setTeams(allowed);
        setActiveTeamId((current) => current && allowed.some((team) => team.id === current) ? current : allowed[0]?.id || '');
      });
    }).catch(() => setTeams([]));
  }, [user]);

  const activeTeam = teams.find((team) => team.id === activeTeamId);
  const canManage = ['Admin', 'Coach', 'Head Coach'].includes(userRole);

  useEffect(() => {
    if (!activeTeamId || !user) return;
    const teamRef = doc(db, 'teams', activeTeamId);
    const portalRef = doc(db, 'portalTeams', activeTeamId);
    const unsubs = [
      onSnapshot(teamRef, (snapshot) => setPlayers(snapshot.exists() && Array.isArray(snapshot.data().players) ? snapshot.data().players as Player[] : []), () => setPlayers([])),
      onSnapshot(query(collection(portalRef, 'posts'), orderBy('createdAt', 'desc')), (snapshot) => setPosts(snapshot.docs.map((item) => ({ id: item.id, ...item.data() } as PortalPost))), () => setPosts([])),
      onSnapshot(query(collection(portalRef, 'events'), orderBy('startsAt', 'asc')), (snapshot) => setEvents(snapshot.docs.map((item) => ({ id: item.id, ...item.data() } as PortalEvent))), () => setEvents([])),
      onSnapshot(collection(portalRef, 'events'), (snapshot) => {
        const next: Record<string, RSVP> = {};
        snapshot.docs.forEach((item) => { const value = item.data().rsvps?.[user.uid]; if (value) next[item.id] = value; });
        setRsvps(next);
      }, () => setRsvps({})),
    ];
    return () => unsubs.forEach((unsubscribe) => unsubscribe());
  }, [activeTeamId, user]);

  const savePost = async () => {
    if (!activeTeamId || !user || !postTitle.trim() || !postBody.trim()) return;
    await addDoc(collection(db, 'portalTeams', activeTeamId, 'posts'), { title: postTitle.trim(), body: postBody.trim(), authorName: userName, authorUid: user.uid, createdAt: serverTimestamp(), pinned: false });
    setPostTitle(''); setPostBody(''); setShowPostForm(false);
  };

  const saveEvent = async () => {
    if (!activeTeamId || !user || !eventTitle.trim() || !eventDate) return;
    await addDoc(collection(db, 'portalTeams', activeTeamId, 'events'), { title: eventTitle.trim(), type: eventType, startsAt: eventDate, location: eventLocation.trim(), createdBy: user.uid, rsvps: {} });
    setEventTitle(''); setEventDate(''); setEventLocation(''); setShowEventForm(false);
  };

  const respond = async (event: PortalEvent, response: RSVP) => {
    if (!activeTeamId || !user) return;
    await setDoc(doc(db, 'portalTeams', activeTeamId, 'events', event.id), { rsvps: { [user.uid]: response } }, { merge: true });
  };

  if (!user) return <LoginScreen defaultUserName="Team member" onLoginSuccess={(name) => setUserName(name)} />;
  if (!activeTeam) return <div className="min-h-screen bg-[var(--bg)] p-6 flex items-center justify-center"><div className="bg-white rounded-2xl border border-[var(--line)] p-8 text-center max-w-md"><Users className="w-10 h-10 text-[var(--blue)] mx-auto mb-3" /><h1 className="text-xl font-black text-[var(--navy)]">No portal team access</h1><p className="text-sm text-slate-500 mt-2">Ask a team administrator to add your account to a team.</p></div></div>;

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      <header className="bg-white border-b border-[var(--line)] sticky top-0 z-20"><div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3"><div className="flex items-center gap-3"><div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center overflow-hidden">{activeTeam.logoUrl || activeTeam.iconUrl ? <img src={activeTeam.logoUrl || activeTeam.iconUrl} alt={activeTeam.name} className="w-full h-full object-contain" /> : <ShieldCheck className="w-5 h-5 text-[var(--blue)]" />}</div><div><p className="text-[10px] uppercase tracking-widest font-black text-[var(--muted)]">InterchangeIQ Portal</p><h1 className="text-sm font-black text-[var(--navy)]">{activeTeam.name}</h1></div></div><div className="flex items-center gap-2"><select value={activeTeamId} onChange={(event) => setActiveTeamId(event.target.value)} className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-black">{teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select><button onClick={() => signOut(auth)} title="Sign out" className="p-2 rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600"><LogOut className="w-4 h-4" /></button></div></div></header>
      <main className="max-w-6xl mx-auto p-4 lg:p-6 space-y-6">
        <section className="bg-gradient-to-r from-[var(--navy)] via-[#102A43] to-indigo-900 text-white p-6 rounded-2xl shadow-md"><p className="text-xs uppercase tracking-widest font-black text-indigo-200">Team home</p><h2 className="text-2xl font-black mt-1">Welcome, {userName}</h2><p className="text-sm text-indigo-100 mt-1">Stay connected with your team, schedule, and attendance.</p></section>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <section className="lg:col-span-2 bg-white rounded-2xl border border-[var(--line)] shadow-sm overflow-hidden"><div className="p-4 border-b border-[var(--line)] flex items-center justify-between"><div className="flex items-center gap-2"><MessageSquare className="w-5 h-5 text-[var(--blue)]" /><h2 className="text-sm font-black uppercase tracking-wider">Message Board</h2></div>{canManage && <button onClick={() => setShowPostForm(!showPostForm)} className="p-2 rounded-lg bg-blue-50 text-blue-700"><Plus className="w-4 h-4" /></button>}</div>{showPostForm && <div className="p-4 bg-slate-50 border-b border-[var(--line)] space-y-2"><input value={postTitle} onChange={(event) => setPostTitle(event.target.value)} placeholder="Announcement title" className="w-full p-2.5 rounded-xl border border-slate-200 text-sm font-bold" /><textarea value={postBody} onChange={(event) => setPostBody(event.target.value)} placeholder="Write an update..." rows={3} className="w-full p-2.5 rounded-xl border border-slate-200 text-sm" /><button onClick={savePost} className="px-3 py-2 bg-[var(--blue)] text-white rounded-xl text-xs font-black">Post update</button></div>}<div className="divide-y divide-slate-100">{posts.length ? posts.slice(0, 8).map((post) => <article key={post.id} className="p-4"><p className="text-[10px] uppercase font-black text-slate-400">{post.authorName}</p><h3 className="font-black mt-1">{post.title}</h3><p className="text-sm text-slate-600 mt-1 whitespace-pre-wrap">{post.body}</p></article>) : <p className="p-8 text-center text-sm text-slate-400">No announcements yet.</p>}</div></section>
          <section className="bg-white rounded-2xl border border-[var(--line)] shadow-sm overflow-hidden"><div className="p-4 border-b border-[var(--line)] flex items-center justify-between"><div className="flex items-center gap-2"><CalendarDays className="w-5 h-5 text-[var(--green)]" /><h2 className="text-sm font-black uppercase tracking-wider">Schedule</h2></div>{canManage && <button onClick={() => setShowEventForm(!showEventForm)} className="p-2 rounded-lg bg-emerald-50 text-emerald-700"><Plus className="w-4 h-4" /></button>}</div>{showEventForm && <div className="p-4 bg-slate-50 border-b border-[var(--line)] space-y-2"><input value={eventTitle} onChange={(event) => setEventTitle(event.target.value)} placeholder="Training or game title" className="w-full p-2.5 rounded-xl border border-slate-200 text-sm font-bold" /><input type="datetime-local" value={eventDate} onChange={(event) => setEventDate(event.target.value)} className="w-full p-2.5 rounded-xl border border-slate-200 text-sm" /><input value={eventLocation} onChange={(event) => setEventLocation(event.target.value)} placeholder="Location" className="w-full p-2.5 rounded-xl border border-slate-200 text-sm" /><button onClick={saveEvent} className="w-full px-3 py-2 bg-emerald-600 text-white rounded-xl text-xs font-black">Save event</button></div>}<div className="divide-y divide-slate-100">{events.slice(0, 6).map((event) => <article key={event.id} className="p-4"><p className="text-[10px] uppercase font-black text-emerald-700">{event.type}</p><h3 className="font-black mt-1">{event.title}</h3><p className="text-xs text-slate-500 mt-1">{new Date(event.startsAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</p>{event.location && <p className="text-xs text-slate-500 mt-1">{event.location}</p>}<div className="flex gap-1.5 mt-3"><button onClick={() => respond(event, 'going')} className={`px-2 py-1 rounded-lg text-[10px] font-black ${rsvps[event.id] === 'going' ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-700'}`}><Check className="w-3 h-3 inline mr-1" />Going</button><button onClick={() => respond(event, 'maybe')} className={`px-2 py-1 rounded-lg text-[10px] font-black ${rsvps[event.id] === 'maybe' ? 'bg-amber-500 text-white' : 'bg-amber-50 text-amber-700'}`}>Maybe</button><button onClick={() => respond(event, 'unavailable')} className={`px-2 py-1 rounded-lg text-[10px] font-black ${rsvps[event.id] === 'unavailable' ? 'bg-red-600 text-white' : 'bg-red-50 text-red-700'}`}><X className="w-3 h-3 inline mr-1" />Can&apos;t</button></div></article>)}</div></section>
        </div>
      </main>
    </div>
  );
}
