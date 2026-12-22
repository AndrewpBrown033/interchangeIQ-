import React, { useState, useMemo } from 'react';
import { 
  CheckCircle2, 
  Clock, 
  CalendarDays, 
  MessageSquare, 
  AlertCircle, 
  Plus, 
  X, 
  Check, 
  ChevronRight, 
  Trophy, 
  Zap, 
  Users, 
  MapPin, 
  Filter, 
  ArrowUpRight,
  Sparkles,
  ListTodo,
  CheckCheck
} from 'lucide-react';
import { addDoc, collection, doc, updateDoc, deleteDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { TeamTask, isCoachRole, UserProfile } from '../types';
import { PortalEvent, RSVP } from './TeamCalendarView';

interface TeamTasksViewProps {
  teamId: string;
  teamName: string;
  events: PortalEvent[];
  tasks: TeamTask[];
  currentUserUid: string;
  userName: string;
  userRole?: string;
  registeredUsers?: UserProfile[];
  rsvps: Record<string, RSVP>;
  onRespondRSVP: (event: PortalEvent, response: RSVP) => void;
  onNavigateToChat: (channelId?: string) => void;
}

export default function TeamTasksView({
  teamId,
  teamName,
  events,
  tasks,
  currentUserUid,
  userName,
  userRole = 'Member',
  registeredUsers = [],
  rsvps,
  onRespondRSVP,
  onNavigateToChat
}: TeamTasksViewProps) {
  const isCoach = isCoachRole(userRole);

  const [activeFilter, setActiveFilter] = useState<'all' | 'attendance' | 'callouts' | 'completed'>('all');
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [modalTitle, setModalTitle] = useState<string>('');
  const [modalDescription, setModalDescription] = useState<string>('');
  const [modalType, setModalType] = useState<'chat_callout' | 'coach_assignment'>('chat_callout');
  const [modalChannelName, setModalChannelName] = useState<string>('general');
  const [modalDueDate, setModalDueDate] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');

  // Local storage state for acknowledged tasks
  const [acknowledgedTaskIds, setAcknowledgedTaskIds] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem(`iiq_ack_tasks_${currentUserUid}_${teamId}`);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  const toggleAcknowledgeTask = (taskId: string) => {
    const next = acknowledgedTaskIds.includes(taskId)
      ? acknowledgedTaskIds.filter((id) => id !== taskId)
      : [...acknowledgedTaskIds, taskId];
    setAcknowledgedTaskIds(next);
    try {
      localStorage.setItem(`iiq_ack_tasks_${currentUserUid}_${teamId}`, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  // Convert upcoming events into Attendance Confirmation Tasks
  const attendanceTasks = useMemo(() => {
    const now = Date.now();
    // Sort upcoming events (or recent events within 2 days)
    return events
      .filter((ev) => {
        if (!ev.startsAt) return false;
        const time = new Date(ev.startsAt).getTime();
        // Include events from 1 day ago up to 30 days ahead
        return time > now - 24 * 60 * 60 * 1000;
      })
      .map((ev) => {
        const myRsvp = rsvps[ev.id];
        const isResponded = Boolean(myRsvp);
        const isMatch = (ev.type || '').toLowerCase().includes('match') || (ev.type || '').toLowerCase().includes('game');
        
        return {
          id: `attendance_${ev.id}`,
          originalEvent: ev,
          teamId,
          title: `Attendance: ${ev.title}`,
          description: ev.notes || (isMatch ? 'Please confirm your match day squad availability.' : 'Please confirm your attendance for this training drill session.'),
          type: isMatch ? ('attendance_match' as const) : ('attendance_training' as const),
          eventDate: ev.startsAt,
          eventLocation: ev.location,
          currentRsvp: myRsvp || 'none',
          completed: Boolean(isResponded),
          createdAt: new Date(ev.startsAt).getTime()
        };
      });
  }, [events, rsvps, teamId]);

  // Combine database tasks with dynamic attendance tasks
  const allTasks = useMemo(() => {
    // DB tasks
    const formattedDbTasks = tasks.map((t) => ({
      ...t,
      completed: t.completed || acknowledgedTaskIds.includes(t.id)
    }));

    return [...attendanceTasks, ...formattedDbTasks].sort((a, b) => {
      // Uncompleted tasks first
      if (a.completed !== b.completed) {
        return a.completed ? 1 : -1;
      }
      return (a.createdAt || 0) - (b.createdAt || 0);
    });
  }, [attendanceTasks, tasks, acknowledgedTaskIds]);

  // Filtered tasks
  const filteredTasks = useMemo(() => {
    return allTasks.filter((t) => {
      if (activeFilter === 'completed') {
        return t.completed;
      }
      if (activeFilter === 'attendance') {
        return !t.completed && (t.type === 'attendance_match' || t.type === 'attendance_training');
      }
      if (activeFilter === 'callouts') {
        return !t.completed && (t.type === 'chat_callout' || t.type === 'coach_assignment');
      }
      // 'all' shows pending tasks first, or all
      return true;
    });
  }, [allTasks, activeFilter]);

  // Counts for summary metric pills
  const pendingAttendanceCount = attendanceTasks.filter((t) => !t.completed).length;
  const pendingCalloutCount = tasks.filter((t) => !t.completed && !acknowledgedTaskIds.includes(t.id)).length;
  const totalPendingCount = pendingAttendanceCount + pendingCalloutCount;
  const completedCount = allTasks.filter((t) => t.completed).length;

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalTitle.trim() || !teamId) {
      setErrorMessage('Please provide a title for the task/call-out.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage('');

    try {
      const taskData: Omit<TeamTask, 'id'> = {
        teamId,
        title: modalTitle.trim(),
        description: modalDescription.trim(),
        type: modalType,
        channelName: modalChannelName.trim() || 'general',
        authorName: userName,
        dueDate: modalDueDate,
        completed: false,
        createdAt: Date.now(),
        createdBy: currentUserUid
      };

      await addDoc(collection(db, 'portalTeams', teamId, 'tasks'), taskData);

      setModalTitle('');
      setModalDescription('');
      setModalType('chat_callout');
      setModalDueDate('');
      setShowCreateModal(false);
    } catch (err: any) {
      console.error('Failed to create task:', err);
      setErrorMessage('Could not save task. Please verify team permissions.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteDbTask = async (taskId: string) => {
    if (!confirm('Are you sure you want to remove this call-out / task?')) return;
    try {
      await deleteDoc(doc(db, 'portalTeams', teamId, 'tasks', taskId));
    } catch (err) {
      console.error('Failed to delete task:', err);
      alert('Could not remove task.');
    }
  };

  return (
    <div className="w-full space-y-6">
      {/* Top Banner & Summary Cards */}
      <div className="bg-white rounded-3xl border border-[var(--line)] shadow-xs p-5 sm:p-6 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shadow-2xs">
              <ListTodo className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-display text-xl font-black text-[var(--navy)]">Team Action Items & Tasks</h3>
                {totalPendingCount > 0 ? (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-rose-500 text-white">
                    {totalPendingCount} Action Required
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-emerald-100 text-emerald-800">
                    All Caught Up
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 font-semibold">
                Confirm match & training appointments, and review squad chat call-outs for {teamName}
              </p>
            </div>
          </div>

          {/* Coach Add Task Button */}
          {isCoach && (
            <button
              onClick={() => setShowCreateModal(true)}
              className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black flex items-center gap-1.5 shadow-xs transition cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>New Squad Call-Out</span>
            </button>
          )}
        </div>

        {/* 4 Stats Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div 
            onClick={() => setActiveFilter('all')}
            className={`p-3.5 rounded-2xl border transition cursor-pointer ${
              activeFilter === 'all' ? 'border-blue-500 bg-blue-50/50 shadow-2xs' : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100'
            }`}
          >
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-600 block">
              Total Action Items
            </span>
            <span className="text-2xl font-black text-[var(--navy)] mt-0.5 block font-mono tabular-nums">
              {allTasks.length}
            </span>
          </div>

          <div 
            onClick={() => setActiveFilter('attendance')}
            className={`p-3.5 rounded-2xl border transition cursor-pointer ${
              activeFilter === 'attendance' ? 'border-emerald-500 bg-emerald-50/50 shadow-2xs' : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-emerald-800 block">
                Attendance Pending
              </span>
              <CalendarDays className="w-3.5 h-3.5 text-emerald-600" />
            </div>
            <span className="text-2xl font-black text-emerald-900 mt-0.5 block font-mono tabular-nums">
              {pendingAttendanceCount}
            </span>
          </div>

          <div 
            onClick={() => setActiveFilter('callouts')}
            className={`p-3.5 rounded-2xl border transition cursor-pointer ${
              activeFilter === 'callouts' ? 'border-amber-500 bg-amber-50/50 shadow-2xs' : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-amber-800 block">
                Chat Call-Outs
              </span>
              <MessageSquare className="w-3.5 h-3.5 text-amber-600" />
            </div>
            <span className="text-2xl font-black text-amber-900 mt-0.5 block font-mono tabular-nums">
              {pendingCalloutCount}
            </span>
          </div>

          <div 
            onClick={() => setActiveFilter('completed')}
            className={`p-3.5 rounded-2xl border transition cursor-pointer ${
              activeFilter === 'completed' ? 'border-purple-500 bg-purple-50/50 shadow-2xs' : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-600 block">
                Completed
              </span>
              <CheckCheck className="w-3.5 h-3.5 text-purple-600" />
            </div>
            <span className="text-2xl font-black text-slate-800 mt-0.5 block font-mono tabular-nums">
              {completedCount}
            </span>
          </div>
        </div>

        {/* Filter Navigation Tabs */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-2xl w-fit flex-wrap">
          <button
            onClick={() => setActiveFilter('all')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition cursor-pointer ${
              activeFilter === 'all'
                ? 'bg-white text-[var(--navy)] shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Items ({allTasks.length})
          </button>
          <button
            onClick={() => setActiveFilter('attendance')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${
              activeFilter === 'attendance'
                ? 'bg-white text-emerald-800 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>Attendance RSVPs</span>
            {pendingAttendanceCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-100 text-emerald-800 font-black">
                {pendingAttendanceCount}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveFilter('callouts')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${
              activeFilter === 'callouts'
                ? 'bg-white text-amber-800 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>Chat Call-Outs</span>
            {pendingCalloutCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-amber-100 text-amber-800 font-black">
                {pendingCalloutCount}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveFilter('completed')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition cursor-pointer ${
              activeFilter === 'completed'
                ? 'bg-white text-[var(--navy)] shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Completed ({completedCount})
          </button>
        </div>
      </div>

      {/* Task List Cards */}
      <div className="space-y-3">
        {filteredTasks.length > 0 ? (
          filteredTasks.map((item: any) => {
            const isAttendance = item.type === 'attendance_match' || item.type === 'attendance_training';
            const isMatch = item.type === 'attendance_match';
            const originalEvent = item.originalEvent as PortalEvent | undefined;

            return (
              <div
                key={item.id}
                className={`bg-white rounded-3xl border transition p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                  item.completed
                    ? 'border-slate-200/80 bg-slate-50/40 opacity-85'
                    : isAttendance
                    ? 'border-emerald-200/90 shadow-2xs'
                    : 'border-amber-200/90 shadow-2xs'
                }`}
              >
                {/* Left: Task Information */}
                <div className="flex items-start gap-3.5 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                      isMatch
                        ? 'bg-blue-50 text-blue-600 border border-blue-200'
                        : isAttendance
                        ? 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                        : 'bg-amber-50 text-amber-600 border border-amber-200'
                    }`}
                  >
                    {isMatch ? (
                      <Trophy className="w-5 h-5" />
                    ) : isAttendance ? (
                      <Zap className="w-5 h-5" />
                    ) : (
                      <MessageSquare className="w-5 h-5" />
                    )}
                  </div>

                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`text-[11px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full ${
                          isMatch
                            ? 'bg-blue-100 text-blue-800'
                            : isAttendance
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {isMatch
                          ? 'Match Day Appointment'
                          : isAttendance
                          ? 'Training Appointment'
                          : `Chat Call-Out • #${item.channelName || 'general'}`}
                      </span>

                      {!item.completed ? (
                        <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-600" />
                          <span>Action Required</span>
                        </span>
                      ) : (
                        <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 flex items-center gap-1">
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span>
                            {isAttendance ? `Availability: ${item.currentRsvp}` : 'Acknowledged'}
                          </span>
                        </span>
                      )}
                    </div>

                    <h4 className="font-display text-sm sm:text-base font-black text-[var(--navy)]">
                      {item.title}
                    </h4>

                    {item.description && (
                      <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
                        {item.description}
                      </p>
                    )}

                    {/* Metadata details: Date, Venue, Author */}
                    <div className="flex items-center gap-3 text-xs text-slate-600 flex-wrap pt-1">
                      {item.eventDate && (
                        <span className="flex items-center gap-1 text-slate-700 font-bold">
                          <Clock className="w-3.5 h-3.5 text-slate-500" />
                          <span>
                            {new Date(item.eventDate).toLocaleString([], {
                              weekday: 'short',
                              month: 'short',
                              day: 'numeric',
                              hour: 'numeric',
                              minute: '2-digit'
                            })}
                          </span>
                        </span>
                      )}

                      {item.eventLocation && (
                        <span className="flex items-center gap-1 text-slate-600">
                          <MapPin className="w-3.5 h-3.5 text-slate-500" />
                          <span className="truncate">{item.eventLocation}</span>
                        </span>
                      )}

                      {item.authorName && (
                        <span className="text-[11px] font-semibold text-slate-500">
                          Posted by: {item.authorName}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right: Interactive Action Buttons */}
                <div className="flex items-center gap-2 self-start md:self-center shrink-0 pt-2 md:pt-0">
                  {isAttendance && originalEvent ? (
                    /* Instant RSVP Buttons */
                    <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 p-1.5 rounded-2xl">
                      <button
                        onClick={() => onRespondRSVP(originalEvent, 'going')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1 transition cursor-pointer ${
                          item.currentRsvp === 'going'
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'text-emerald-700 hover:bg-emerald-100/70'
                        }`}
                        title="Confirm Attending"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Going</span>
                      </button>

                      <button
                        onClick={() => onRespondRSVP(originalEvent, 'maybe')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer ${
                          item.currentRsvp === 'maybe'
                            ? 'bg-amber-500 text-white shadow-xs'
                            : 'text-amber-700 hover:bg-amber-100/70'
                        }`}
                        title="Tentative Availability"
                      >
                        <span>Maybe</span>
                      </button>

                      <button
                        onClick={() => onRespondRSVP(originalEvent, 'unavailable')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1 transition cursor-pointer ${
                          item.currentRsvp === 'unavailable'
                            ? 'bg-rose-600 text-white shadow-xs'
                            : 'text-rose-700 hover:bg-rose-100/70'
                        }`}
                        title="Cannot Attend"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Can&apos;t</span>
                      </button>
                    </div>
                  ) : (
                    /* Chat Call-Out Actions: Jump to Chat & Acknowledge */
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => onNavigateToChat(item.channelId)}
                        className="px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-black flex items-center gap-1.5 border border-indigo-200 transition cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Open Chat</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>

                      <button
                        onClick={() => toggleAcknowledgeTask(item.id)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition cursor-pointer border ${
                          item.completed
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200 shadow-2xs'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>{item.completed ? 'Done' : 'Mark Acknowledged'}</span>
                      </button>

                      {isCoach && !isAttendance && (
                        <button
                          onClick={() => handleDeleteDbTask(item.id)}
                          className="p-2 text-slate-500 hover:text-red-600 transition rounded-lg cursor-pointer"
                          title="Remove Call-Out"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        ) : (
          <div className="bg-white rounded-3xl border border-[var(--line)] shadow-xs p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-display text-sm font-black text-slate-800">No Action Items Found</h4>
              <p className="text-xs text-slate-600 max-w-xs mx-auto mt-1">
                You have confirmed all appointments and responded to active squad call-outs.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* New Task / Call-Out Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-black">
                  <Plus className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-display text-sm font-black text-slate-900">Create Squad Call-Out</h4>
                  <p className="text-[11px] text-slate-600 font-semibold">{teamName}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-slate-500 hover:text-slate-700 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {errorMessage && (
              <div className="p-3 rounded-xl bg-red-50 text-red-700 text-xs font-semibold border border-red-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleCreateTask} className="space-y-3">
              <div>
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 block mb-1">
                  Call-Out Title *
                </label>
                <input
                  type="text"
                  required
                  value={modalTitle}
                  onChange={(e) => setModalTitle(e.target.value)}
                  placeholder="e.g. Bring alternative clash jumpers, Confirm medical forms"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-900 placeholder:text-slate-400 bg-white outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 block mb-1">
                    Type
                  </label>
                  <select
                    value={modalType}
                    onChange={(e) => setModalType(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-900 bg-white outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="chat_callout">Chat Call-Out</option>
                    <option value="coach_assignment">Squad Action Item</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 block mb-1">
                    Related Channel
                  </label>
                  <input
                    type="text"
                    value={modalChannelName}
                    onChange={(e) => setModalChannelName(e.target.value)}
                    placeholder="general, match-day, etc."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-900 placeholder:text-slate-400 bg-white outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 block mb-1">
                  Instructions & Details
                </label>
                <textarea
                  value={modalDescription}
                  onChange={(e) => setModalDescription(e.target.value)}
                  rows={2}
                  placeholder="e.g. All midfielders review the stoppage sheet before Thursday training."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-900 placeholder:text-slate-400 bg-white outline-none focus:ring-2 focus:ring-amber-500 resize-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 block mb-1">
                  Due By (Optional)
                </label>
                <input
                  type="date"
                  value={modalDueDate}
                  onChange={(e) => setModalDueDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-900 bg-white outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-black shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? 'Posting...' : 'Post Call-Out'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
