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
  // Live in-memory roster for the currently active team.
  activeTeamPlayers: Player[];
  subscribePlayersForTeam: (teamId: string, onPlayers: (players: Player[]) => void) => () => void;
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
  subscribePlayersForTeam,
}: PlayerDirectoryScreenProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [entries, setEntries] = useState<DirectoryEntry[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [teamFilter, setTeamFilter] = useState<string>('All');
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [teamPlayers, setTeamPlayers] = useState<Record<string, Player[]>>({});

  const visibleTeams = useMemo(
    () => teams.filter((t) => userTeamIds.includes(t.id)),
    [teams, userTeamIds]
  );

  useEffect(() => {
    let cancelled = false;

    const subscriptions: (() => void)[] = [];
    let remainingSnapshots = visibleTeams.length;
    setIsLoading(visibleTeams.length > 0);

    const receiveRoster = (teamId: string, nextPlayers: Player[]) => {
      setTeamPlayers((previous) => ({ ...previous, [teamId]: nextPlayers }));
      remainingSnapshots -= 1;
      if (remainingSnapshots <= 0 && !cancelled) setIsLoading(false);
    };

    for (const team of visibleTeams) {
      if (team.id === activeTeamId) {
        receiveRoster(team.id, activeTeamPlayers);
      } else {
        subscriptions.push(subscribePlayersForTeam(team.id, (nextPlayers) => receiveRoster(team.id, nextPlayers)));
      }
    }

    if (visibleTeams.length === 0) {
      setEntries([]);
      setIsLoading(false);
    }

    return () => {
      cancelled = true;
      subscriptions.forEach((unsubscribe) => unsubscribe());
    };
  }, [visibleTeams.map((t) => t.id).join(','), activeTeamId, activeTeamPlayers, refreshTick]);

  useEffect(() => {
    const byId = new Map<string, DirectoryEntry>();
    for (const team of visibleTeams) {
      for (const player of teamPlayers[team.id] || []) {
        const existing = byId.get(player.id);
        if (existing) {
          if (!existing.teamIds.includes(team.id)) existing.teamIds.push(team.id);
        } else {
          byId.set(player.id, { player, teamIds: [team.id] });
        }
      }
    }
    setEntries(Array.from(byId.values()));
  }, [visibleTeams, teamPlayers]);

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

  const selectedSquadRows = selectedEntry
    ? selectedEntry.teamIds.map((teamId) => ({
        teamId,
        player: teamPlayers[teamId]?.find((player) => player.id === selectedEntry.player.id) || selectedEntry.player,
      }))
    : [];

  const teamName = (id: string) => teams.find((t) => t.id === id)?.name || 'Unknown Team';
  const activeTeam = teams.find((team) => team.id === activeTeamId);

  if (visibleTeams.length === 0) {
    return (
      <div className="p-6 text-center text-sm text-gray-500 font-semibold">
        You're not currently assigned to any teams, so there are no players to look up.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {!selectedEntry && (
        <>
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-5 rounded-2xl border border-slate-800 shadow-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-slate-800/80 border border-slate-700/80 flex items-center justify-center text-blue-400 shrink-0 overflow-hidden p-1 shadow-sm">
            {activeTeam?.logoUrl || activeTeam?.iconUrl ? (
              <img src={activeTeam.logoUrl || activeTeam.iconUrl} alt={activeTeam.name} className="w-full h-full object-contain" />
            ) : (
              <ShieldCheck className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-black text-white tracking-tight">Player Lookup</h1>
            <p className="text-xs text-slate-300 font-semibold">Search players across the squads you coach.</p>
          </div>
        </div>
        <button
          onClick={() => setRefreshTick((n) => n + 1)}
          className="flex items-center gap-1.5 px-3.5 py-1.5 bg-blue-600/80 hover:bg-blue-500 text-white font-extrabold text-xs rounded-xl border border-blue-400/40 shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>
      </div>

      <div className="bg-white p-4 rounded-2xl border border-[var(--line)] shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-black text-[var(--navy)] tracking-tight">Player Directory ({entries.length})</h2>
            <p className="text-xs text-[var(--muted)] font-semibold mt-1">Click any player card to view their full profile across your assigned squads.</p>
          </div>
        </div>
      </div>

      <div className="bg-white border border-[var(--line)] rounded-2xl p-3 shadow-xs flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, nickname, or number..."
            className="w-full pl-9 pr-3 py-2.5 border border-gray-200 bg-white rounded-xl text-sm font-bold text-[var(--ink)] placeholder:text-slate-500 focus:outline-none"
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
        <div className="flex items-center justify-center gap-2 py-12 text-sm font-bold text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading your players...
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="p-6 text-center text-sm text-slate-600 font-semibold">
          No players match your search.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {filteredEntries.map(({ player, teamIds }) => (
            <button
              key={player.id}
              onClick={() => setSelectedPlayerId(player.id)}
              className="text-left p-3.5 bg-white border border-[var(--line)] rounded-2xl hover:border-blue-300 hover:shadow-md transition-all flex items-center gap-3 cursor-pointer"
            >
              <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-800 font-black font-mono tabular-nums flex items-center justify-center shrink-0">
                {player.number || '-'}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-black text-[var(--ink)] truncate">
                  {player.name}
                  {player.nick && <span className="text-slate-600 font-bold"> "{player.nick}"</span>}
                </p>
                <div className="flex flex-wrap gap-1 mt-1">
                  {teamIds.map((tid) => (
                    <span
                      key={tid}
                      className={`text-[11px] font-black uppercase px-1.5 py-0.5 rounded ${
                        tid === activeTeamId
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-slate-100 text-slate-700'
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
        </>
      )}

      {/* Read-only player profile */}
      {selectedEntry && (
        <div className="w-full border-t-4 border-[var(--blue)] p-0 sm:p-1 space-y-6">
          <div className="w-full space-y-6">
            <div className="bg-gradient-to-r from-[var(--navy)] via-[#102A43] to-indigo-900 p-4 rounded-2xl border border-indigo-800 shadow-md space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setSelectedPlayerId(null)}
                    className="px-4 py-2 bg-white/10 hover:bg-white/15 text-white font-black text-xs rounded-xl shadow-xs transition flex items-center gap-2 cursor-pointer shrink-0 border border-white/15"
                  >
                    <span className="text-[var(--green)]">←</span>
                    <span>Back to Player Lookup</span>
                  </button>

                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-base text-white shadow-xs shrink-0 ${
                      selectedEntry.player.primaryZone === 'FWD' ? 'bg-[#E5484D]' :
                      selectedEntry.player.primaryZone === 'DEF' ? 'bg-[#16a765]' :
                      selectedEntry.player.primaryZone === 'RUCK' ? 'bg-[#8B5CF6]' : 'bg-[#4C6FFF]'
                    }`}>
                      #{selectedEntry.player.number || '-'}
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-lg font-black text-white leading-tight truncate">
                        {selectedEntry.player.name}{' '}
                        {selectedEntry.player.nick && <span className="text-[var(--amber)] text-xs font-bold">({selectedEntry.player.nick})</span>}
                      </h2>
                      <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                        <span className="px-2 py-0.5 text-[11px] font-black rounded uppercase border bg-blue-500/20 text-blue-200 border-blue-400/30">
                          {selectedEntry.player.primaryZone || 'Squad'} Zone
                        </span>
                        <span className={`px-2 py-0.5 text-[11px] font-black rounded-md uppercase border ${
                          selectedEntry.player.status === 'available' ? 'bg-green-500/20 text-emerald-200 border-emerald-400/30' :
                          selectedEntry.player.status === 'injured' ? 'bg-red-500/20 text-red-200 border-red-400/30' :
                          selectedEntry.player.status === 'other_team' ? 'bg-purple-500/20 text-purple-200 border-purple-400/30' : 'bg-amber-500/20 text-[var(--amber)] border-[var(--amber)]/30'
                        }`}>
                          {selectedEntry.player.status === 'other_team' ? 'Playing for Opponent' : selectedEntry.player.status}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-indigo-100 text-xs font-extrabold">
                  <ShieldCheck className="w-4 h-4 text-[var(--green)]" />
                  Read-only squad profile
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7 space-y-6">
                <div className="bg-white rounded-2xl border border-[var(--line)] shadow-xs overflow-hidden">
                  <div className="flex items-center justify-between px-5 py-3.5 bg-gradient-to-r from-[var(--navy)] via-[#102A43] to-indigo-900">
                    <div className="flex items-center gap-2">
                      <UserSearch className="w-4 h-4 text-[var(--amber)]" />
                      <h3 className="text-sm font-black text-white uppercase tracking-wider">Physical Details & Bio</h3>
                    </div>
                    <span className="text-[11px] font-black uppercase text-indigo-200">Read-only</span>
                  </div>
                  <div className="p-5 space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {[
                        ['Height', selectedEntry.player.heightCm ? `${selectedEntry.player.heightCm}cm` : '—'],
                        ['Weight', selectedEntry.player.weightKg ? `${selectedEntry.player.weightKg}kg` : '—'],
                        ['Preferred Foot', selectedEntry.player.preferredFoot || 'Right'],
                        ['Gender & Age', `${selectedEntry.player.gender || '—'} ${selectedEntry.player.ageGroup || '—'}`],
                      ].map(([label, value]) => (
                        <div key={label} className="bg-slate-50 border border-slate-200/80 p-3 rounded-xl text-center">
                          <span className="text-[11px] font-extrabold text-slate-600 uppercase block">{label}</span>
                          <span className="text-sm font-black text-slate-900 mt-1 block">{value}</span>
                        </div>
                      ))}
                    </div>

                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                      <span className="text-[11px] font-black uppercase text-slate-600 tracking-wider block">Preferred Positions & Primary Zone</span>
                      <div className="flex flex-wrap gap-1.5">
                        {(selectedEntry.player.positions || []).length > 0 ? selectedEntry.player.positions!.map((pos) => {
                          const normalized = normalizePosition(pos);
                          return <span key={pos} className="px-2.5 py-1 bg-white border border-blue-200 text-blue-900 rounded-lg text-xs font-black shadow-2xs"><span className="bg-blue-600 text-white px-1.5 py-0.5 rounded text-[11px] mr-1.5">{normalized}</span>{POSITION_FULL_NAMES[normalized] || normalized}</span>;
                        }) : <span className="text-xs text-slate-600 italic">No positions recorded.</span>}
                      </div>
                    </div>

                    <div className="p-3.5 bg-blue-50/70 border border-blue-200/80 rounded-xl">
                      <span className="text-[11px] font-black uppercase text-blue-800 tracking-wider block">Squad Selection Status</span>
                      <p className="text-xs text-amber-800 font-bold mt-1 capitalize">{selectedEntry.player.status === 'other_team' ? 'Playing for another team' : selectedEntry.player.status}</p>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[11px] font-black uppercase text-slate-600 tracking-wider block">Coaching Notes</span>
                      <p className="text-xs text-gray-700 font-medium bg-slate-50 p-3 rounded-xl border border-gray-200 italic leading-relaxed">
                        {selectedEntry.player.note ? `"${selectedEntry.player.note}"` : 'No notes logged for this player.'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-[var(--line)] shadow-xs overflow-hidden">
                  <div className="flex items-center justify-between px-5 py-3.5 bg-gradient-to-r from-[var(--navy)] via-[#102A43] to-indigo-900">
                    <div className="flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-[var(--amber)]" /><h3 className="text-sm font-black text-white uppercase tracking-wider">Squad View</h3></div>
                  </div>
                  <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {selectedSquadRows.map(({ teamId, player }) => (
                      <div key={teamId} className="bg-slate-50 border border-slate-200/80 p-3 rounded-xl">
                        <div className="flex items-center justify-between gap-3"><span className="text-xs font-black text-slate-900 truncate">{teamName(teamId)}</span><span className="text-[11px] font-black uppercase text-slate-600">{player.status}</span></div>
                        <div className="grid grid-cols-2 gap-2 mt-2 text-[11px] font-bold text-slate-600"><span>On field: {Math.floor((player.active || 0) / 60)}m</span><span>Bench: {Math.floor((player.bench || 0) / 60)}m</span></div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 space-y-6">
                <div className="bg-white rounded-2xl border border-[var(--line)] shadow-xs overflow-hidden">
                  <div className="flex items-center justify-between px-5 py-3.5 bg-gradient-to-r from-[var(--navy)] via-[#102A43] to-indigo-900"><div className="flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-[var(--amber)]" /><h3 className="text-sm font-black text-white uppercase tracking-wider">Core Skill Attributes</h3></div></div>
                  <div className="p-5 space-y-3">
                    {[
                      ['Kick Accuracy', selectedEntry.player.kickAccuracyRating ?? 0, 'bg-emerald-500', 'text-emerald-700'],
                      ['Kick Distance', Math.min(10, Math.round((selectedEntry.player.kickDistanceMeters || 0) / 6)), 'bg-blue-500', 'text-blue-700'],
                      ['Opposite Foot', selectedEntry.player.oppositeFootRating ?? 0, 'bg-indigo-500', 'text-indigo-700'],
                      ['Handball', selectedEntry.player.handballRating ?? 0, 'bg-emerald-500', 'text-emerald-700'],
                      ['Marking', selectedEntry.player.markingRating ?? 0, 'bg-purple-500', 'text-purple-700'],
                      ['Tackling', selectedEntry.player.tacklingRating ?? 0, 'bg-amber-500', 'text-amber-700'],
                      ['Game Sense', selectedEntry.player.gameSenseRating ?? 0, 'bg-indigo-600', 'text-indigo-700'],
                      ['Fitness', selectedEntry.player.fitnessRating ?? 0, 'bg-green-600', 'text-green-700'],
                    ].map(([label, value, bar, text]) => (
                      <div key={label}>
                        <div className="flex justify-between text-xs font-extrabold text-slate-800 mb-1"><span>{label}</span><span className={String(text)}>{label === 'Kick Distance' ? `${selectedEntry.player.kickDistanceMeters || 0}m` : `${value}/10`}</span></div>
                        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden"><div className={`h-full ${String(bar)} rounded-full`} style={{ width: `${Math.max(0, Math.min(100, Number(value) * 10))}%` }} /></div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-[var(--line)] shadow-xs overflow-hidden">
                  <div className="flex items-center gap-2 px-5 py-3.5 bg-gradient-to-r from-[var(--navy)] via-[#102A43] to-indigo-900"><UserSearch className="w-4 h-4 text-[var(--amber)]" /><h3 className="text-sm font-black text-white uppercase tracking-wider">Positional Rubric Skills</h3></div>
                  <div className="p-5 grid grid-cols-2 gap-3 text-xs font-bold text-slate-800">
                    {[
                      ['Spoiling', selectedEntry.player.spoilingRating], ['Overhead Mark', selectedEntry.player.overheadMarkingRating],
                      ['Crumbing', selectedEntry.player.crumbingRating], ['Pressure Acts', selectedEntry.player.pressureActsRating],
                      ['Ruck Tap', selectedEntry.player.ruckTapRating], ['Leading Timing', selectedEntry.player.leadingTimingRating],
                      ['Snap Goal', selectedEntry.player.snapGoalRating], ['Def Transition', selectedEntry.player.defensiveTransitionRating],
                    ].map(([label, value]) => <div key={label} className="bg-slate-50 p-2.5 rounded-xl border border-slate-200/80"><span className="text-[11px] text-slate-600 uppercase block font-extrabold">{label}</span><span className="text-sm font-black font-mono tabular-nums text-slate-900">{value ?? 0}/10</span></div>)}
                  </div>
                </div>
              </div>
            </div>

            <p className="text-[11px] text-slate-600 font-semibold text-center pt-1">
              This is a read-only view. Edit details from each team's own Team View.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
