import { useMemo } from 'react';
import {
  getUserAllowedPortals,
  hasFeatureAccess,
  hasPortalAccess,
  type PortalId,
  type GovernedFeatureKey,
} from '../utils/accessControl';
import type { UserProfile, TeamProfile } from '../types';

/**
 * Convenience hook around accessControl pure helpers.
 */
export function usePortalAccess(user?: UserProfile | null, team?: TeamProfile | null) {
  const allowedPortals = useMemo(() => getUserAllowedPortals(user), [user]);

  return useMemo(
    () => ({
      allowedPortals,
      canAccess: (portal: PortalId) => hasPortalAccess(portal, user, team),
      canUse: (feature: GovernedFeatureKey) => hasFeatureAccess(feature, user, team),
      isAdmin: user?.role === 'Admin',
    }),
    [allowedPortals, user, team]
  );
}
