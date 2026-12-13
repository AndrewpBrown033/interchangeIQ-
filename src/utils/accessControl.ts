import { UserProfile, TeamProfile } from '../types';

export type PortalId = 'app' | 'training' | 'portal';

export interface PortalDefinition {
  id: PortalId;
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  badge: string;
  color: string;
  governedFeatures: {
    key: string;
    label: string;
    description: string;
  }[];
}

export const PORTAL_DEFINITIONS: Record<PortalId, PortalDefinition> = {
  app: {
    id: 'app',
    name: 'Game Management',
    shortName: 'Match Day',
    tagline: 'Matchday Tactics & Live Rotations',
    description: 'Magnetic whiteboard lineups, live player rotation timers, live scoring, AFL Junior rules, and squad operations.',
    badge: 'Match Day',
    color: 'blue',
    governedFeatures: [
      { key: 'lineup', label: 'Lineups & Rotations', description: 'Visual field lineup magnetic board and live rotation timer' },
      { key: 'scoring', label: 'Live Scoring & Scoreboard', description: 'AFL match score tracking and quarter by quarter breakdown' },
      { key: 'rules', label: 'Junior AFL Rules', description: 'Equal game time rules and junior match regulations' },
      { key: 'team', label: 'Team Squad Roster', description: 'Player roster management and position assignments' },
    ],
  },
  training: {
    id: 'training',
    name: 'Training Planner',
    shortName: 'Tactical Studio',
    tagline: 'Tactical Drill Studio & Session Plans',
    description: 'Interactive pitch diagrams, animated loop paths, drill library, session plans, player growth, and skill testing rubrics.',
    badge: 'Tactical Studio',
    color: 'indigo',
    governedFeatures: [
      { key: 'training_drills', label: 'Drill Studio & Library', description: 'Interactive field whiteboard, cone/ball/player animations, and drill repository' },
      { key: 'growth', label: 'Player Growth Metrics', description: 'Year-on-year developmental tracking, time trials, and combine history' },
      { key: 'skill_testing', label: 'Skill Testing & Rubrics', description: 'Combine test snapshots, kicking/marking rubrics, and positional suitability' },
      { key: 'practice_timer', label: 'Live Practice Timer', description: 'On-field practice session timer with audible bells and drill guidance' },
    ],
  },
  portal: {
    id: 'portal',
    name: 'Team Portal',
    shortName: 'Squad Hub',
    tagline: 'Community, Chat & Match Calendar',
    description: 'Community hub for coaches, players, and parents. Match attendance RSVPs, call-outs, and channel messaging.',
    badge: 'Players & Squad',
    color: 'emerald',
    governedFeatures: [
      { key: 'chat', label: 'Team Chat Channels', description: 'Real-time discussion channels for coaches, players, and parents' },
      { key: 'calendar', label: 'Match & Training Calendar', description: 'Event scheduling and attendance tracking' },
      { key: 'rsvp', label: 'Attendance RSVPs', description: 'Live availability confirmations for match days and training sessions' },
      { key: 'tasks', label: 'Call-Outs & Coach Tasks', description: 'Action items, snack roster assignments, and squad call-outs' },
    ],
  },
};

/**
 * Gets default portal access for a given role name
 */
export function getDefaultPortalsForRole(role?: string): PortalId[] {
  if (!role) return ['portal'];
  const r = role.toLowerCase().trim();
  if (r === 'admin') {
    return ['app', 'training', 'portal'];
  }
  if (r.includes('head coach') || r === 'coach' || r.includes('assistant coach')) {
    return ['app', 'training', 'portal'];
  }
  if (r === 'manager') {
    return ['app', 'portal'];
  }
  if (r === 'player' || r === 'parent' || r === 'provisional') {
    return ['portal'];
  }
  return ['app', 'training', 'portal'];
}

/**
 * Resolves the effective allowed portals for a user profile
 */
export function getUserAllowedPortals(user?: UserProfile | null): PortalId[] {
  if (!user) {
    // Check localStorage fallback for offline or quick cached sessions
    try {
      const cached = localStorage.getItem('iiq_user_allowed_portals');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return ['app', 'training', 'portal'];
  }

  // Admin always has universal access to all portals
  if (user.role === 'Admin') {
    return ['app', 'training', 'portal'];
  }

  // If explicit allowedPortals array exists on user profile, use it
  if (Array.isArray(user.allowedPortals) && user.allowedPortals.length > 0) {
    return user.allowedPortals;
  }

  // Fallback to role-based default
  return getDefaultPortalsForRole(user.role);
}

/**
 * Checks if a user has access to a specific portal
 */
export function hasPortalAccess(portalId: PortalId, user?: UserProfile | null, team?: TeamProfile | null): boolean {
  if (!portalId) return false;
  
  // Admin has universal override
  if (user?.role === 'Admin') return true;

  const allowedPortals = getUserAllowedPortals(user);
  if (!allowedPortals.includes(portalId)) {
    return false;
  }

  // If team explicitly disables a portal, check team configuration (if applicable)
  if (team && Array.isArray(team.allowedPortals) && team.allowedPortals.length > 0) {
    if (!team.allowedPortals.includes(portalId)) {
      return false;
    }
  }

  return true;
}

export type GovernedFeatureKey = 
  | 'chat' 
  | 'growth' 
  | 'training' 
  | 'skill_testing' 
  | 'jarvis'
  | 'practice_timer'
  | 'calendar'
  | 'tasks';

/**
 * Checks if a specific sub-feature is unlocked based on portal and feature access permissions
 */
export function hasFeatureAccess(
  feature: GovernedFeatureKey,
  user?: UserProfile | null,
  team?: TeamProfile | null
): boolean {
  if (user?.role === 'Admin') return true;

  // 1. Check required portal access
  switch (feature) {
    case 'chat':
    case 'calendar':
    case 'tasks':
      if (!hasPortalAccess('portal', user, team)) return false;
      break;
    case 'growth':
    case 'training':
    case 'skill_testing':
    case 'practice_timer':
      if (!hasPortalAccess('training', user, team)) return false;
      break;
    default:
      break;
  }

  // 2. Check team-level feature flags (if present)
  if (team) {
    if (feature === 'training' && team.showTraining === false) return false;
    if (feature === 'growth' && team.showPlayerGrowth === false) return false;
    if (feature === 'jarvis' && team.showJarvis === false) return false;
  }

  // 3. Check user-level allowedFeatures override (if present)
  if (user?.allowedFeatures) {
    if (feature === 'training' && !user.allowedFeatures.includes('training')) return false;
    if (feature === 'growth' && !user.allowedFeatures.includes('growth')) return false;
    if (feature === 'jarvis' && !user.allowedFeatures.includes('jarvis')) return false;
    if (feature === 'skill_testing' && !user.allowedFeatures.includes('training') && !user.allowedFeatures.includes('growth')) {
      // Skill testing requires training access
      return false;
    }
  }

  return true;
}
