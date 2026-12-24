import type { User } from 'firebase/auth';
import type { TeamProfile, UserProfile } from '../types';
import { hasPortalAccess, type PortalId } from './accessControl';

export interface AuthUserLike {
  uid?: string | null;
  email?: string | null;
  displayName?: string | null;
  isAnonymous?: boolean | null;
  emailVerified?: boolean | null;
}

/**
 * A user is only considered authenticated for portal entry if they have a
 * real, non-anonymous, email-verified Firebase Auth session.
 */
export function isVerifiedFirebaseUser(user: AuthUserLike | User | null | undefined): boolean {
  if (!user) return false;
  if (user.isAnonymous) return false;
  if (user.emailVerified !== true) return false;
  return true;
}

/**
 * Enforces that no portal (`app` or `training`) can be opened unless the user
 * is authenticated AND passes role/team portal access checks.
 */
export function canOpenPortal(
  isAuthenticated: boolean,
  portalId: PortalId,
  user?: UserProfile | null,
  team?: TeamProfile | null
): boolean {
  if (!isAuthenticated) return false;
  return hasPortalAccess(portalId, user, team);
}

export type ChooserClickResolution =
  | { action: 'open'; target: PortalId }
  | { action: 'require_auth'; pendingTarget: PortalId };

/**
 * Determines whether clicking a portal card in AppChooser can open the portal
 * directly or must require sign-in first.
 */
export function resolveChooserPortalClick(
  target: PortalId,
  isAuthenticated: boolean
): ChooserClickResolution {
  if (isAuthenticated) {
    return { action: 'open', target };
  }
  return { action: 'require_auth', pendingTarget: target };
}
