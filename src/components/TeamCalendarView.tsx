import React, { useState, useMemo } from 'react';
import { 
  Calendar as CalendarIcon, 
  CalendarDays, 
  ChevronLeft, 
  ChevronRight, 
  Clock, 
  MapPin, 
  Plus, 
  Check, 
  X, 
  Filter, 
  Trophy, 
  Zap, 
  Users, 
  Sparkles, 
  AlertCircle, 
  Trash2, 
  List, 
  Grid3X3,
  CalendarCheck
} from 'lucide-react';
import { doc, addDoc, updateDoc, deleteDoc, collection } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { isCoachRole } from '../types';

export type RSVP = 'going' | 'maybe' | 'unavailable';

export interface PortalEvent {
  id: string;
  title: string;
  type: string;
  startsAt: string; // ISO string or datetime-local
  location?: string;
  notes?: string;
  createdBy?: string;
  rsvps?: Record<string, RSVP>;
}

interface TeamCalendarViewProps {
  teamId: string;
  teamName: string;
  events: PortalEvent[];
  currentUserUid: string;
  userName: string;
  userRole?: string;
  onRespondRSVP: (event: PortalEvent, response: RSVP) => void;
  rsvps: Record<string, RSVP>;
}

export default function TeamCalendarView({
  teamId,
  teamName,
  events,
  currentUserUid,
  userName,
  userRole = 'Member',
  onRespondRSVP,
  rsvps
}: TeamCalendarViewProps) {
  const isCoach = isCoachRole(userRole);

  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  const [selectedDateStr, setSelectedDateStr] = useState<string>(() => {
    const today = new Date();
    return today.toISOString().split('T')[0];
  });
  const [viewMode, setViewMode] = useState<'month' | 'agenda'>('month');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>('All');
  
  // Modal state
  const [showScheduleModal, setShowScheduleModal] = useState<boolean>(false);
  const [modalTitle, setModalTitle] = useState<string>('');
  const [modalType, setModalType] = useState<string>('Training');
  const [modalDate, setModalDate] = useState<string>('');
  const [modalLocation, setModalLocation] = useState<string>('');
  const [modalNotes, setModalNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');

  // Helpers for calendar computation
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const handlePrevMonth = () => {
    setCurrentDate(new Date(year, month - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate(new Date(year, month + 1, 1));
  };

  const handleToday = () => {
    const now = new Date();
    setCurrentDate(new Date(now.getFullYear(), now.getMonth(), 1));
    setSelectedDateStr(now.toISOString().split('T')[0]);
  };

  // Filter events by type
  const filteredEvents = useMemo(() => {
    if (selectedTypeFilter === 'All') return events;
    return events.filter(e => e.type.toLowerCase() === selectedTypeFilter.toLowerCase());
  }, [events, selectedTypeFilter]);

  // Map events by date (YYYY-MM-DD)
  const eventsByDate = useMemo(() => {
    const map: Record<string, PortalEvent[]> = {};
    filteredEvents.forEach(e => {
      if (!e.startsAt) return;
      const dateKey = e.startsAt.split('T')[0];
      if (!map[dateKey]) map[dateKey] = [];
      map[dateKey].push(e);
    });
    return map;
  }, [filteredEvents]);

  // Calendar matrix calculation
  const calendarDays = useMemo(() => {
    const firstDayIndex = new Date(year, month, 1).getDay(); // 0 is Sunday
    // Convert so Monday is 0: (day + 6) % 7
    const adjustedFirstDay = (firstDayIndex + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const daysInPrevMonth = new Date(year, month, 0).getDate();

    const days: Array<{
      dateStr: string;
      dayNumber: number;
      isCurrentMonth: boolean;
      isToday: boolean;
      events: PortalEvent[];
    }> = [];

    const todayStr = new Date().toISOString().split('T')[0];

    // Previous month filler days
    for (let i = adjustedFirstDay - 1; i >= 0; i--) {
      const prevDate = new Date(year, month - 1, daysInPrevMonth - i);
      const dStr = prevDate.toISOString().split('T')[0];
      days.push({
        dateStr: dStr,
        dayNumber: daysInPrevMonth - i,
        isCurrentMonth: false,
        isToday: dStr === todayStr,
        events: eventsByDate[dStr] || []
      });
    }

    // Current month days
    for (let d = 1; d <= daysInMonth; d++) {
      const dateObj = new Date(year, month, d);
      // Format YYYY-MM-DD
      const mm = String(month + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      const dStr = `${year}-${mm}-${dd}`;
      days.push({
        dateStr: dStr,
        dayNumber: d,
        isCurrentMonth: true,
        isToday: dStr === todayStr,
        events: eventsByDate[dStr] || []
      });
    }

    // Next month filler days to complete grid (up to 35 or 42)
    const remaining = (7 - (days.length % 7)) % 7;
    for (let n = 1; n <= remaining; n++) {
      const nextDate = new Date(year, month + 1, n);
      const dStr = nextDate.toISOString().split('T')[0];
      days.push({
        dateStr: dStr,
        dayNumber: n,
        isCurrentMonth: false,
        isToday: dStr === todayStr,
        events: eventsByDate[dStr] || []
      });
    }

    return days;
  }, [year, month, eventsByDate]);

  // Selected date events
  const selectedDateEvents = useMemo(() => {
    return eventsByDate[selectedDateStr] || [];
  }, [eventsByDate, selectedDateStr]);

  // Upcoming events sorted for agenda view
  const upcomingEvents = useMemo(() => {
    return [...filteredEvents].sort((a, b) => {
      return new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime();
    });
  }, [filteredEvents]);

  // Schedule event submission
  const handleScheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalTitle.trim() || !modalDate || !teamId) {
      setErrorMessage('Please provide an event title and date/time.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage('');

    try {
      const eventData = {
        title: modalTitle.trim(),
        type: modalType,
        startsAt: modalDate,
        location: modalLocation.trim(),
        notes: modalNotes.trim(),
        createdBy: currentUserUid,
        createdAt: Date.now(),
        rsvps: {}
      };

      await addDoc(collection(db, 'portalTeams', teamId, 'events'), eventData);

      // Reset form
      setModalTitle('');
      setModalType('Training');
      setModalDate('');
      setModalLocation('');
      setModalNotes('');
      setShowScheduleModal(false);
    } catch (err: any) {
      console.error('Failed to create calendar event:', err);
      setErrorMessage('Could not schedule event. Please check team permissions.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Delete event handler (Coaches / Admins)
  const handleDeleteEvent = async (eventId: string) => {
    if (!confirm('Are you sure you want to remove this event from the team schedule?')) return;
    try {
      await deleteDoc(doc(db, 'portalTeams', teamId, 'events', eventId));
    } catch (err) {
      console.error('Failed to delete event:', err);
      alert('Could not delete event.');
    }
  };

  // Color & Icon helper for event types
  const getEventBadge = (type: string) => {
    const t = type.toLowerCase();
    if (t.includes('match') || t.includes('game')) {
      return {
        bg: 'bg-blue-600 text-white',
        border: 'border-blue-500',
        lightBg: 'bg-blue-50 text-blue-800 border-blue-200',
        pill: 'bg-blue-600',
        icon: Trophy,
        label: 'Match Day'
      };
    }
    if (t.includes('training') || t.includes('drill')) {
      return {
        bg: 'bg-emerald-600 text-white',
        border: 'border-emerald-500',
        lightBg: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        pill: 'bg-emerald-600',
        icon: Zap,
        label: 'Training'
      };
    }
    if (t.includes('meeting')) {
      return {
        bg: 'bg-amber-600 text-white',
        border: 'border-amber-500',
        lightBg: 'bg-amber-50 text-amber-800 border-amber-200',
        pill: 'bg-amber-600',
        icon: Users,
        label: 'Meeting'
      };
    }
    return {
      bg: 'bg-purple-600 text-white',
      border: 'border-purple-500',
      lightBg: 'bg-purple-50 text-purple-800 border-purple-200',
      pill: 'bg-purple-600',
      icon: Sparkles,
      label: type
    };
  };

  return (
    <div className="w-full space-y-6">
      {/* Top Controls Bar */}
      <div className="bg-white rounded-3xl border border-[var(--line)] shadow-xs p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Month Navigation & Title */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shadow-2xs">
            <CalendarDays className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-lg sm:text-xl font-black text-[var(--navy)]">
                {monthNames[month]} {year}
              </h3>
              <button
                onClick={handleToday}
                className="px-2.5 py-1 text-[11px] font-black text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg border border-blue-200 transition cursor-pointer"
              >
                Today
              </button>
            </div>
            <p className="text-xs text-slate-600 font-semibold">
              {teamName} &bull; {filteredEvents.length} scheduled event{filteredEvents.length === 1 ? '' : 's'}
            </p>
          </div>

          <div className="flex items-center gap-1 pl-2">
            <button
              onClick={handlePrevMonth}
              title="Previous Month"
              className="p-2 rounded-xl hover:bg-slate-100 text-slate-600 transition cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={handleNextMonth}
              title="Next Month"
              className="p-2 rounded-xl hover:bg-slate-100 text-slate-600 transition cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Right Actions: Filter, View Mode, Schedule Button */}
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          {/* Type Filter Pills */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            {['All', 'Match Day', 'Training', 'Meeting', 'Social'].map((type) => (
              <button
                key={type}
                onClick={() => setSelectedTypeFilter(type)}
                className={`px-2.5 py-1 text-[11px] font-black rounded-lg transition cursor-pointer ${
                  selectedTypeFilter.toLowerCase() === type.toLowerCase()
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {type}
              </button>
            ))}
          </div>

          {/* View Mode Toggle */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            <button
              onClick={() => setViewMode('month')}
              title="Month Grid"
              className={`p-1.5 rounded-lg transition cursor-pointer ${
                viewMode === 'month' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Grid3X3 className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('agenda')}
              title="Agenda List"
              className={`p-1.5 rounded-lg transition cursor-pointer ${
                viewMode === 'agenda' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>

          {/* Schedule Event Button */}
          {isCoach && (
            <button
              onClick={() => {
                setModalDate(selectedDateStr ? `${selectedDateStr}T17:00` : '');
                setShowScheduleModal(true);
              }}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center gap-1.5 shadow-xs transition cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Schedule Event</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content Area: Month Grid or Agenda List */}
      {viewMode === 'month' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Calendar Grid (2 Cols on large screens) */}
          <div className="lg:col-span-2 bg-white rounded-3xl border border-[var(--line)] shadow-xs overflow-hidden p-4 sm:p-5">
            {/* Weekday Headers */}
            <div className="grid grid-cols-7 gap-1 text-center pb-3 border-b border-slate-100 mb-2">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => (
                <span key={day} className="text-xs font-black uppercase tracking-wider text-slate-600">
                  {day}
                </span>
              ))}
            </div>

            {/* Days Cells Grid */}
            <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
              {calendarDays.map((cell) => {
                const isSelected = cell.dateStr === selectedDateStr;
                const hasEvents = cell.events.length > 0;

                return (
                  <div
                    key={cell.dateStr}
                    onClick={() => setSelectedDateStr(cell.dateStr)}
                    className={`min-h-[72px] sm:min-h-[92px] p-1.5 sm:p-2 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between ${
                      isSelected
                        ? 'border-blue-500 bg-blue-50/50 ring-2 ring-blue-400/30'
                        : cell.isCurrentMonth
                        ? 'border-slate-100 bg-slate-50/40 hover:bg-slate-100/70 hover:border-slate-300'
                        : 'border-transparent bg-slate-50/30 text-slate-500 opacity-70'
                    }`}
                  >
                    {/* Day Number and Today Badge */}
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-xs font-black inline-flex items-center justify-center w-6 h-6 rounded-full ${
                          cell.isToday
                            ? 'bg-blue-600 text-white shadow-2xs'
                            : isSelected
                            ? 'text-blue-900 font-extrabold'
                            : cell.isCurrentMonth
                            ? 'text-slate-800'
                            : 'text-slate-500'
                        }`}
                      >
                        {cell.dayNumber}
                      </span>

                      {hasEvents && (
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-500 hidden sm:block" />
                      )}
                    </div>

                    {/* Event indicators / pills inside day cell */}
                    <div className="space-y-1 mt-1">
                      {cell.events.slice(0, 2).map((ev) => {
                        const badge = getEventBadge(ev.type);
                        return (
                          <div
                            key={ev.id}
                            className={`px-1.5 py-0.5 rounded text-[11px] font-bold truncate leading-tight flex items-center gap-1 ${badge.lightBg}`}
                            title={`${ev.title} (${ev.type})`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${badge.pill} shrink-0`} />
                            <span className="truncate">{ev.title}</span>
                          </div>
                        );
                      })}

                      {cell.events.length > 2 && (
                        <span className="text-[11px] font-bold text-slate-600 block text-right pr-1">
                          +{cell.events.length - 2} more
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Side Panel: Selected Date Agenda Details */}
          <div className="bg-white rounded-3xl border border-[var(--line)] shadow-xs overflow-hidden flex flex-col">
            <div className="p-4 sm:p-5 border-b border-[var(--line)] bg-slate-50/50 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-600">
                  Daily Agenda
                </span>
                <h4 className="text-sm sm:text-base font-black text-[var(--navy)]">
                  {new Date(`${selectedDateStr}T12:00:00`).toLocaleDateString(undefined, {
                    weekday: 'long',
                    month: 'short',
                    day: 'numeric'
                  })}
                </h4>
              </div>

              {isCoach && (
                <button
                  onClick={() => {
                    setModalDate(`${selectedDateStr}T17:00`);
                    setShowScheduleModal(true);
                  }}
                  className="p-1.5 rounded-xl bg-blue-50 text-blue-600 hover:bg-blue-100 transition cursor-pointer"
                  title="Add Event on this day"
                >
                  <Plus className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* List of events on selected date */}
            <div className="p-4 sm:p-5 space-y-4 flex-1 overflow-y-auto max-h-[550px]">
              {selectedDateEvents.length > 0 ? (
                selectedDateEvents.map((ev) => {
                  const badge = getEventBadge(ev.type);
                  const Icon = badge.icon;
                  const myRsvp = rsvps[ev.id];
                  const goingCount = Object.values(ev.rsvps || {}).filter(r => r === 'going').length;
                  const maybeCount = Object.values(ev.rsvps || {}).filter(r => r === 'maybe').length;
                  const cantCount = Object.values(ev.rsvps || {}).filter(r => r === 'unavailable').length;

                  return (
                    <div
                      key={ev.id}
                      className="p-4 rounded-2xl border border-slate-200 bg-slate-50/40 space-y-3 hover:border-slate-300 transition"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${badge.lightBg}`}>
                            <Icon className="w-4 h-4" />
                          </div>
                          <div>
                            <span className="text-[11px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700">
                              {badge.label}
                            </span>
                            <h5 className="text-sm font-black text-[var(--navy)] mt-0.5">{ev.title}</h5>
                          </div>
                        </div>

                        {isCoach && (
                          <button
                            onClick={() => handleDeleteEvent(ev.id)}
                            className="text-slate-500 hover:text-red-600 p-1 rounded-lg transition cursor-pointer"
                            title="Delete Event"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {/* Time & Location */}
                      <div className="space-y-1.5 text-xs text-slate-700 font-medium">
                        <div className="flex items-center gap-2">
                          <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <span>
                            {new Date(ev.startsAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                          </span>
                        </div>
                        {ev.location && (
                          <div className="flex items-center gap-2">
                            <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            <span className="truncate">{ev.location}</span>
                          </div>
                        )}
                      </div>

                      {ev.notes && (
                        <p className="text-xs text-slate-700 bg-white p-2.5 rounded-xl border border-slate-200/70 leading-relaxed font-normal">
                          {ev.notes}
                        </p>
                      )}

                      {/* Attendance Tally */}
                      <div className="flex items-center gap-2 text-[11px] font-bold text-slate-600 pt-1">
                        <span className="text-emerald-700 font-black">{goingCount} Going</span>
                        <span>&bull;</span>
                        <span className="text-amber-700 font-black">{maybeCount} Maybe</span>
                        <span>&bull;</span>
                        <span className="text-rose-700 font-black">{cantCount} Can&apos;t</span>
                      </div>

                      {/* Interactive RSVP Buttons */}
                      <div className="pt-2 border-t border-slate-200">
                        <span className="text-[11px] font-black text-slate-600 uppercase tracking-wider block mb-1.5">
                          My Availability:
                        </span>
                        <div className="grid grid-cols-3 gap-1.5">
                          <button
                            onClick={() => onRespondRSVP(ev, 'going')}
                            className={`py-1.5 px-2 rounded-xl text-xs font-black flex items-center justify-center gap-1 transition cursor-pointer ${
                              myRsvp === 'going'
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Going</span>
                          </button>
                          <button
                            onClick={() => onRespondRSVP(ev, 'maybe')}
                            className={`py-1.5 px-2 rounded-xl text-xs font-black flex items-center justify-center gap-1 transition cursor-pointer ${
                              myRsvp === 'maybe'
                                ? 'bg-amber-500 text-white shadow-xs'
                                : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                            }`}
                          >
                            <span>Maybe</span>
                          </button>
                          <button
                            onClick={() => onRespondRSVP(ev, 'unavailable')}
                            className={`py-1.5 px-2 rounded-xl text-xs font-black flex items-center justify-center gap-1 transition cursor-pointer ${
                              myRsvp === 'unavailable'
                                ? 'bg-rose-600 text-white shadow-xs'
                                : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                            }`}
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Can&apos;t</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="text-center py-12 space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                    <CalendarCheck className="w-6 h-6" />
                  </div>
                  <div>
                    <h5 className="text-sm font-black text-slate-800">No Events Scheduled</h5>
                    <p className="text-xs text-slate-600 max-w-xs mx-auto mt-1">
                      No training or matches set for this day.
                    </p>
                  </div>
                  {isCoach && (
                    <button
                      onClick={() => {
                        setModalDate(`${selectedDateStr}T17:00`);
                        setShowScheduleModal(true);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-50 text-blue-600 text-xs font-black hover:bg-blue-100 transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Schedule on this day</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Agenda View: Full List of upcoming events */
        <div className="bg-white rounded-3xl border border-[var(--line)] shadow-xs p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h4 className="text-base font-black text-[var(--navy)]">Team Event Timeline</h4>
              <p className="text-xs text-slate-600 font-semibold">Chronological view of all matches, training sessions, and gatherings</p>
            </div>
            <span className="text-xs font-black px-2.5 py-1 bg-blue-50 text-blue-700 rounded-lg">
              {upcomingEvents.length} Total Events
            </span>
          </div>

          <div className="space-y-3 divide-y divide-slate-100">
            {upcomingEvents.length > 0 ? (
              upcomingEvents.map((ev) => {
                const badge = getEventBadge(ev.type);
                const Icon = badge.icon;
                const myRsvp = rsvps[ev.id];
                const dateObj = new Date(ev.startsAt);
                const isPast = dateObj.getTime() < Date.now();

                return (
                  <div key={ev.id} className="pt-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="text-center p-2.5 rounded-2xl bg-slate-100 shrink-0 min-w-[56px]">
                        <span className="text-[11px] font-black uppercase tracking-wider text-slate-600 block">
                          {dateObj.toLocaleDateString(undefined, { month: 'short' })}
                        </span>
                        <span className="text-lg font-black font-mono tabular-nums text-slate-900 leading-none block mt-0.5">
                          {dateObj.getDate()}
                        </span>
                      </div>

                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className={`text-[11px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full ${badge.lightBg}`}>
                            {badge.label}
                          </span>
                          {isPast && (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                              Completed
                            </span>
                          )}
                        </div>

                        <h5 className="text-sm sm:text-base font-black text-[var(--navy)] truncate">
                          {ev.title}
                        </h5>

                        <div className="flex items-center gap-3 text-xs text-slate-600 flex-wrap">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-slate-500" />
                            {dateObj.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                          </span>
                          {ev.location && (
                            <span className="flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-slate-500" />
                              {ev.location}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* RSVP Action */}
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 p-1 rounded-xl">
                        <button
                          onClick={() => onRespondRSVP(ev, 'going')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-black transition cursor-pointer ${
                            myRsvp === 'going' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          Going
                        </button>
                        <button
                          onClick={() => onRespondRSVP(ev, 'maybe')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-black transition cursor-pointer ${
                            myRsvp === 'maybe' ? 'bg-amber-500 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          Maybe
                        </button>
                        <button
                          onClick={() => onRespondRSVP(ev, 'unavailable')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-black transition cursor-pointer ${
                            myRsvp === 'unavailable' ? 'bg-rose-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          Can&apos;t
                        </button>
                      </div>

                      {isCoach && (
                        <button
                          onClick={() => handleDeleteEvent(ev.id)}
                          className="p-2 text-slate-500 hover:text-red-600 rounded-lg hover:bg-red-50 transition cursor-pointer"
                          title="Delete Event"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="py-12 text-center text-slate-600 text-xs font-semibold">
                No events found matching your filter criteria.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Schedule Event Modal */}
      {showScheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <CalendarIcon className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-sm font-black text-slate-900">Schedule Team Event</h4>
                  <p className="text-[11px] text-slate-600 font-semibold">{teamName}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowScheduleModal(false)}
                className="text-slate-500 hover:text-slate-800 p-1 rounded-lg cursor-pointer"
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

            <form onSubmit={handleScheduleSubmit} className="space-y-3">
              <div>
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 block mb-1">
                  Event Title *
                </label>
                <input
                  type="text"
                  required
                  value={modalTitle}
                  onChange={(e) => setModalTitle(e.target.value)}
                  placeholder="e.g. Round 5 vs Northern Tigers"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-900 bg-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 block mb-1">
                    Event Type
                  </label>
                  <select
                    value={modalType}
                    onChange={(e) => setModalType(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-900 bg-white outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="Training">Training</option>
                    <option value="Match Day">Match Day</option>
                    <option value="Team Meeting">Team Meeting</option>
                    <option value="Social Event">Social Event</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 block mb-1">
                    Date & Time *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={modalDate}
                    onChange={(e) => setModalDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-900 bg-white outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 block mb-1">
                  Ground / Location
                </label>
                <input
                  type="text"
                  value={modalLocation}
                  onChange={(e) => setModalLocation(e.target.value)}
                  placeholder="e.g. Oval 2, St Kilda Reserve"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-900 bg-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 block mb-1">
                  Notes & Details (Optional)
                </label>
                <textarea
                  value={modalNotes}
                  onChange={(e) => setModalNotes(e.target.value)}
                  rows={2}
                  placeholder="e.g. Arrive 45 mins prior for warm up. Bring clash jumper."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-900 bg-white outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowScheduleModal(false)}
                  className="px-3 py-1.5 text-xs font-bold text-slate-500 hover:bg-slate-100 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? 'Saving...' : 'Add to Schedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
