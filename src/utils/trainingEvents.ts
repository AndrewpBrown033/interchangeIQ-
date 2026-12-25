import {
  Drill,
  TrainingCalendarEvent,
  TrainingState,
  UserProfile,
  isCoachRole,
} from '../types';

const STORAGE_KEY_PREFIX = 'iiq_training_events_';

export function getTodayDateStr(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getFriendlyGreeting(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function canManageTrainingEvents(userProfile?: UserProfile | null): boolean {
  if (!userProfile) return true;
  return isCoachRole(userProfile.role);
}

export function calculatePlanTotalMins(
  plan: TrainingState['plans'][number] | undefined | null,
  drills: Drill[]
): number {
  if (!plan || !Array.isArray(plan.drills)) return 0;
  return plan.drills.reduce((sum, drillId) => {
    const found = drills.find((d) => d.id === drillId);
    return sum + (found?.mins || 0);
  }, 0);
}

export function formatTime12h(timeStr?: string): string {
  if (!timeStr || !timeStr.includes(':')) return timeStr || 'TBD';
  const [hRaw, mRaw] = timeStr.split(':');
  const h = parseInt(hRaw, 10);
  const m = parseInt(mRaw, 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return timeStr;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function formatEventDateLabel(dateStr: string, todayStr = getTodayDateStr()): string {
  if (!dateStr) return 'Unscheduled';
  if (dateStr === todayStr) return 'Today';

  const base = new Date(`${todayStr}T00:00:00`);
  const target = new Date(`${dateStr}T00:00:00`);
  if (!Number.isNaN(base.getTime()) && !Number.isNaN(target.getTime())) {
    const diffDays = Math.round((target.getTime() - base.getTime()) / (24 * 60 * 60 * 1000));
    if (diffDays === 1) return 'Tomorrow';
    if (diffDays === -1) return 'Yesterday';
    return target.toLocaleDateString(undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
  }
  return dateStr;
}

export function sortEventsChronologically(events: TrainingCalendarEvent[]): TrainingCalendarEvent[] {
  return [...events].sort((a, b) => {
    const keyA = `${a.date || '9999-99-99'}T${a.startTime || '00:00'}`;
    const keyB = `${b.date || '9999-99-99'}T${b.startTime || '00:00'}`;
    if (keyA !== keyB) return keyA.localeCompare(keyB);
    return (a.createdAt || 0) - (b.createdAt || 0);
  });
}

export function getUpcomingTrainingEvents(
  events: TrainingCalendarEvent[],
  referenceDateStr = getTodayDateStr()
): {
  upcoming: TrainingCalendarEvent[];
  past: TrainingCalendarEvent[];
} {
  const sorted = sortEventsChronologically(events);
  const upcoming: TrainingCalendarEvent[] = [];
  const past: TrainingCalendarEvent[] = [];

  for (const ev of sorted) {
    if (!ev.date || ev.date >= referenceDateStr) {
      upcoming.push(ev);
    } else {
      past.push(ev);
    }
  }

  return { upcoming, past: past.reverse() };
}

export function mergeTrainingEvents(
  remoteEvents: TrainingCalendarEvent[],
  localEvents: TrainingCalendarEvent[]
): TrainingCalendarEvent[] {
  const map = new Map<string, TrainingCalendarEvent>();
  for (const ev of localEvents) {
    if (ev && ev.id) map.set(ev.id, ev);
  }
  for (const ev of remoteEvents) {
    if (ev && ev.id) map.set(ev.id, ev);
  }
  return sortEventsChronologically(Array.from(map.values()));
}

export function loadLocalTrainingEvents(teamId?: string): TrainingCalendarEvent[] {
  if (!teamId) return [];
  try {
    const raw = localStorage.getItem(`${STORAGE_KEY_PREFIX}${teamId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortEventsChronologically(parsed.filter((item) => item && typeof item.id === 'string'));
  } catch {
    return [];
  }
}

export function saveLocalTrainingEvents(teamId: string | undefined, events: TrainingCalendarEvent[]): void {
  if (!teamId) return;
  try {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}${teamId}`, JSON.stringify(events));
  } catch {
    // Ignore storage quota errors
  }
}
