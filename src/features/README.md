# Feature modularization guide

Several screens are still large monolithic files (`App.tsx`, `GameDayScreen.tsx`, `TeamScreen.tsx`, `AdminScreen.tsx`, `PlayerGrowthScreen.tsx`). Prefer extracting in this order:

## Done / available now

| Module | Purpose |
|--------|---------|
| `src/utils/accessControl.ts` | Portal & feature permissions |
| `src/utils/drillSerialization.ts` | Drill steps sanitize/parse for Firestore |
| `src/utils/rotationHelpers.ts` | Sort/group/validate rotations |
| `src/utils/interchangeIQRubric.ts` | Combine & height grading |
| `src/utils/aflPositionalRubric.ts` | Positional suitability |
| `src/hooks/useLocalStorageState.ts` | localStorage-backed state |
| `src/hooks/usePortalAccess.ts` | React wrapper for access control |
| `src/lib/acceptInvite.ts` | Server-side invite acceptance client |

## Suggested next extractions

1. **Game day** → `src/features/gameday/`
   - `useMatchClock.ts`, `useLineupBoard.ts`, `useLiveScore.ts`
   - Split `GameDayScreen.tsx` into lineup board / rotation queue / score strip components

2. **Team roster** → `src/features/team/`
   - `useRoster.ts`, player card / CSV import pieces from `TeamScreen.tsx`

3. **App shell state** → hooks in `src/hooks/`
   - Replace repeated `localStorage.getItem('iiq_*')` blocks in `App.tsx` with `useLocalStorageState`
   - Replace invite confirm body with `acceptInvite()` from `src/lib/acceptInvite.ts`

## Rules of thumb

- Pure functions → `src/utils/`
- Stateful React logic → `src/hooks/` or `src/features/<name>/`
- Keep Firestore path strings and security-sensitive role assignment **out of the client** when possible (see `/api/accept-invite`)
