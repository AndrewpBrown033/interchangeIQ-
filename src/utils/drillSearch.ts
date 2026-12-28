import type { Drill } from '../types';

export function matchesDrillSearch(drill: Drill, rawQuery: string): boolean {
  const trimmed = rawQuery.trim().toLowerCase();
  if (!trimmed) return true;

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;

  const haystack = [
    drill.title,
    drill.cat,
    drill.overview,
    drill.coachingNote,
    drill.players,
    ...(drill.focusPoints || []),
    ...(drill.equipment || []),
    ...(drill.steps || []).flatMap(([stepTitle, stepContent]) => [stepTitle, stepContent]),
    drill.mins ? `${drill.mins}m ${drill.mins} min` : '',
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return tokens.every((token) => haystack.includes(token));
}

export function filterDrills(
  drills: Drill[],
  options: {
    query?: string;
    category?: string;
  }
): Drill[] {
  const category = options.category || 'All';
  const query = options.query || '';

  return drills.filter((drill) => {
    const matchesCategory = category === 'All' || (drill.cat || 'General') === category;
    if (!matchesCategory) return false;
    return matchesDrillSearch(drill, query);
  });
}
