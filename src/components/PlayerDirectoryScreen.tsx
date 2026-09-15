import React, { useEffect, useMemo, useState } from 'react';
import { Player, TeamProfile } from '../types';
import { POSITION_FULL_NAMES, normalizePosition } from '../constants';
import { Search, UserSearch, X, Loader2, ShieldCheck, RefreshCw } from 'lucide-react';

interface PlayerDirectoryScreenProps {
  teams: TeamProfile[];
  // The signed-in coach's own team assignments — this screen NEVER fetches
  // or displays a team outside this list, so a player who isn't on one of
  // your teams is never even requested, let alone shown.
  userTeamIds: string[];
  activeTeamId?: string | null;
  // Live in-memory roster for the currently active team, used instead of a
  // fresh fetch so any unsaved edits still show up immediately.
  activeTeamPlayers: Player[];
  fetchPlayersForTeam: (teamId: string) => Promise<Player[]>;
}

interface DirectoryEntry {
  player: Player;
  teamIds: string[]; // every team (within userTeamIds) this player appears on
}

export default function PlayerDirectoryScreen({
  teams,
  userTeamIds,
  activeTeamId,
  activeTeamPlayers,
  fetchPlayersForTeam,
}: PlayerDirectoryScreenProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [entries, setEntries] = useState<DirectoryEntry[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [teamFilter, setTeamFilter] = useState<string>('All');
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const visibleTeams = useMemo(
    () => teams.filter((t) => userTeamIds.includes(t.id)),
    [teams, userTeamIds]
  );

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setIsLoading(true);
      const byId = new Map<string, DirectoryEntry>();

      for (const team of visibleTeams) {
        // Reuse the live roster for whichever team is currently active
        // instead of re-fetching it, so unsaved edits aren't lost.
        const teamPlayers = team.id === activeTeamId
          ? activeTeamPlayers
          : await fetchPlayersForTeam(team.id);

        for (const p of teamPlayers) {
          const existing = byId.get(p.id);
          if (existing) {
            if (!existing.teamIds.includes(team.id)) existing.teamIds.push(team.id);
          } else {
            byId.set(p.id, { player: p, teamIds: [team.id] });
          }
        }
      }

      if (!cancelled) {
        setEntries(Array.from(byId.values()));
        setIsLoading(false);
      }
    };

    if (visibleTeams.length > 0) {
      load();
    } else {
      setEntries([]);
      setIsLoading(false);
    }

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleTeams.map((t) => t.id).join(','), activeTeamId, activeTeamPlayers, refreshTick]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries
      .filter((e) => (teamFilter === 'All' ? true : e.teamIds.includes(teamFilter)))
      .filter((e) => {
        if (!q) return true;
        return (
          e.player.name.toLowerCase().includes(q) ||
          (e.player.nick || '').toLowerCase().includes(q) ||
          (e.player.number || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.player.name.localeCompare(b.player.name));
  }, [entries, searchQuery, teamFilter]);

  const selectedEntry = selectedPlayerId ? entries.find((e) => e.player.id === selectedPlayerId) || null : null;

  const teamName = (id: string) => teams.find((t) => t.id === id)?.name || 'Unknown Team';

  if (visibleTeams.length === 0) {
    return (
      <div className="p-6 text-center text-sm text-gray-500 font-semibold">
        You're not currently assigned to any teams, so there are no players to look up.
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-4xl mx-auto">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-black text-[var(--navy)] flex items-center gap-2">
            <UserSearch className="w-5 h-5 text-purple-600" />
            Player Lookup
          </h1>
          <p className="text-xs text-gray-500 font-semibold mt-0.5">
            Every player aligned to a team you coach — across{' '}
            {visibleTeams.length} team{visibleTeams.length === 1 ? '' : 's'}.
          </p>
        </div>
        <button
          onClick={() => setRefreshTick((n) => n + 1)}
          className="flex items-center gap-1.5 text-xs font-black text-purple-700 hover:underline shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, nickname, or number..."
            className="w-full pl-9 pr-3 py-2.5 border border-gray-200 bg-white rounded-xl text-sm font-bold text-[var(--ink)] focus:outline-none"
          />
        </div>
        <select
          value={teamFilter}
          onChange={(e) => setTeamFilter(e.target.value)}
          className="p-2.5 border border-gray-200 bg-white rounded-xl text-sm font-bold text-[var(--ink)] focus:outline-none"
        >
          <option value="All">All My Teams</option>
          {visibleTeams.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-sm font-bold text-gray-400">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading your players...
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="p-6 text-center text-sm text-gray-500 font-semibold">
          No players match your search.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {filteredEntries.map(({ player, teamIds }) => (
            <button
              key={player.id}
              onClick={() => setSelectedPlayerId(player.id)}
              className="text-left p-3.5 bg-white border border-gray-200 rounded-2xl hover:border-purple-300 hover:shadow-md transition-all flex items-center gap-3"
            >
              <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-800 font-black flex items-center justify-center shrink-0">
                {player.number || '-'}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-black text-[var(--ink)] truncate">
                  {player.name}
                  {player.nick && <span className="text-gray-400 font-bold"> "{player.nick}"</span>}
                </p>
                <div className="flex flex-wrap gap-1 mt-1">
                  {teamIds.map((tid) => (
                    <span
                      key={tid}
                      className={`text-[10px] font-black uppercase px-1.5 py-0.5 rounded ${
                        tid === activeTeamId
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-purple-100 text-purple-800'
                      }`}
                    >
                      {teamName(tid)}
                    </span>
                  ))}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Read-only player profile */}
      {selectedEntry && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-[2000] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md border border-[var(--line)] shadow-2xl p-5 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 pb-2">
              <h3 className="text-sm font-black text-[var(--navy)] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-purple-600" />
                Player Profile
              </h3>
              <button onClick={() => setSelectedPlayerId(null)} className="text-gray-400 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center gap-3">
              <div className="w-14 h-14 rounded-2xl bg-purple-100 text-purple-800 font-black text-xl flex items-center justify-center shrink-0">
                {selectedEntry.player.number || '-'}
              </div>
              <div>
                <p className="text-base font-black text-[var(--ink)]">{selectedEntry.player.name}</p>
                {selectedEntry.player.nick && (
                  <p className="text-xs text-gray-500 font-bold">"{selectedEntry.player.nick}"</p>
                )}
              </div>
            </div>

            <div>
              <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider block mb-1">
                Plays For
              </span>
              <div className="flex flex-wrap gap-1.5">
                {selectedEntry.teamIds.map((tid) => (
                  <span
                    key={tid}
                    className={`text-xs font-black px-2 py-1 rounded-lg ${
                      tid === activeTeamId
                        ? 'bg-blue-100 text-blue-800'
                        : 'bg-purple-100 text-purple-800'
                    }`}
                  >
                    {teamName(tid)}
                  </span>
                ))}
              </div>
            </div>

            <div>
              <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider block mb-1">
                Positions & Primary Zone
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(selectedEntry.player.positions || []).length > 0 ? (
                  selectedEntry.player.positions!.map((pos) => {
                    const normPos = normalizePosition(pos);
                    return (
                      <span
                        key={pos}
                        className="px-2.5 py-1 bg-slate-50 border border-slate-200 text-slate-900 rounded-lg text-xs font-black"
                      >
                        {normPos} · {POSITION_FULL_NAMES[normPos] || normPos}
                      </span>
                    );
                  })
                ) : (
                  <span className="text-xs text-gray-400 italic">No positions recorded.</span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs font-bold text-slate-700">
              <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                <span className="block text-[9px] font-black uppercase text-slate-400">Height / Weight</span>
                {selectedEntry.player.heightCm ? `${selectedEntry.player.heightCm}cm` : '—'} / {selectedEntry.player.weightKg ? `${selectedEntry.player.weightKg}kg` : '—'}
              </div>
              <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                <span className="block text-[9px] font-black uppercase text-slate-400">Preferred Foot</span>
                {selectedEntry.player.preferredFoot || '—'}
              </div>
              <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                <span className="block text-[9px] font-black uppercase text-slate-400">Gender / Age Group</span>
                {selectedEntry.player.gender || '—'} / {selectedEntry.player.ageGroup || '—'}
              </div>
              <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                <span className="block text-[9px] font-black uppercase text-slate-400">Status</span>
                {selectedEntry.player.status}
              </div>
            </div>

            {selectedEntry.player.note && (
              <div>
                <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider block mb-1">
                  Coaching Notes
                </span>
                <p className="text-xs text-gray-700 font-medium bg-slate-50 p-3 rounded-xl border border-gray-200 italic leading-relaxed">
                  "{selectedEntry.player.note}"
                </p>
              </div>
            )}

            <p className="text-[10px] text-gray-400 font-semibold text-center pt-1">
              This is a read-only view. Edit details from each team's own Team View.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
