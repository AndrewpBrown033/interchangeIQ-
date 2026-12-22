import React from 'react';
import { Player, GameInfo, TeamProfile } from '../types';
import { ShieldCheck, UserX, Users, Trophy, History, TrendingUp, Landmark, Check, BookOpen, Bot, AlertTriangle } from 'lucide-react';

interface SummaryScreenProps {
  players: Player[];
  gameInfo: GameInfo;
  historyCount: number;
  cloudRoom: string;
  userName: string;
  role: string;
  email: string;
  onNavigate: (tabId: string) => void;
  onStartNewGame: () => void;
  teams?: TeamProfile[];
  activeTeamId?: string | null;
  onSelectTeam?: (teamId: string) => void;
  isTrainingEnabled?: boolean;
  isGrowthEnabled?: boolean;
  isJarvisEnabled?: boolean;
}

export default function SummaryScreen({
  players,
  gameInfo,
  historyCount,
  cloudRoom,
  userName,
  role,
  email,
  onNavigate,
  onStartNewGame,
  teams = [],
  activeTeamId = null,
  onSelectTeam,
  isTrainingEnabled = true,
  isGrowthEnabled = true,
  isJarvisEnabled = true,
}: SummaryScreenProps) {
  const availablePlayers = players.filter((p) => p.status === 'available');
  const injuredPlayers = players.filter((p) => p.status === 'injured');
  const awayPlayers = players.filter((p) => p.status === 'away');

  const getGreeting = () => {
    const hours = new Date().getHours();
    if (hours < 12) return 'Good morning';
    if (hours < 18) return 'Good afternoon';
    return 'Good evening';
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-white p-6 rounded-2xl border border-[var(--line)] shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black text-[var(--navy)] tracking-tight">
            {getGreeting()}, {userName || email || 'Coach'}
          </h2>
          <p className="text-xs text-[var(--muted)] font-semibold mt-1">
            Welcome back to InterchangeIQ — managing {cloudRoom || 'your squad'}
          </p>
        </div>
        <button
          onClick={onStartNewGame}
          className="bg-[var(--green)] text-white px-4 py-2.5 rounded-xl font-bold text-xs hover:opacity-95 transition shadow-sm cursor-pointer"
        >
          New Game Line Up
        </button>
      </div>

      {/* Squad / Team Select Toggle Tab Bar */}
      {teams && teams.length > 0 && onSelectTeam && (() => {
        const activeSquads = teams.filter((t) => !t.isInactive);
        if (activeSquads.length === 0) return null;
        
        return (
          <div className="bg-white p-5 rounded-2xl border border-[var(--line)] shadow-sm space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-blue-900 text-white rounded-lg shadow-2xs">
                  <Landmark className="w-4 h-4" />
                </div>
                <span className="text-xs font-black tracking-wider uppercase text-[var(--navy)]">Select Active Squad</span>
              </div>
              <span className="text-xs font-bold text-[var(--muted)]">
                {activeSquads.length} Active {activeSquads.length === 1 ? 'Squad' : 'Squads'}
              </span>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
              {activeSquads.map((t) => {
                const isActive = t.id === activeTeamId;
                const teamLogo = t.logoUrl || t.iconUrl;
                return (
                  <button
                    key={`summary-team-tab-${t.id}`}
                    onClick={() => onSelectTeam(t.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer shrink-0 flex items-center gap-2 border ${
                      isActive
                        ? 'bg-blue-900 hover:bg-blue-950 text-white border-blue-950 shadow-sm'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {isActive && <Check className="w-3.5 h-3.5 stroke-[3] text-blue-300 shrink-0" />}
                    {teamLogo ? (
                      <img src={teamLogo} alt={t.name} className="w-4 h-4 object-contain rounded shrink-0 bg-white/20 p-0.5" />
                    ) : null}
                    <span>{t.name}</span>
                    {t.jumperUrl && (
                      <img src={t.jumperUrl} alt="Jumper" className="w-4 h-4 object-contain rounded border border-slate-300 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* Stats Bento Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Available */}
        <div
          onClick={() => onNavigate('team')}
          className="bg-white p-5 rounded-2xl border border-[var(--line)] hover:border-[var(--green)]/60 cursor-pointer transition shadow-sm relative overflow-hidden group"
        >
          <div className="flex justify-between items-start">
            <h3 className="text-xs font-extrabold text-slate-600 uppercase tracking-wider group-hover:text-[var(--green)] transition">Available</h3>
            <div className="p-2 bg-green-50 text-green-600 rounded-xl group-hover:bg-green-100 transition">
              <ShieldCheck className="w-5 h-5" />
            </div>
          </div>
          <div className="text-4xl font-black font-mono tabular-nums text-[var(--green)] mt-2">
            {availablePlayers.length}
          </div>
          <p className="text-xs text-[var(--muted)] font-semibold mt-1">Ready for selection</p>
        </div>

        {/* Unavailable */}
        <div
          onClick={() => onNavigate('team')}
          className="bg-white p-5 rounded-2xl border border-[var(--line)] hover:border-[var(--red)]/60 cursor-pointer transition shadow-sm relative overflow-hidden group"
        >
          <div className="flex justify-between items-start">
            <h3 className="text-xs font-extrabold text-slate-600 uppercase tracking-wider group-hover:text-[var(--red)] transition">Unavailable</h3>
            <div className="p-2 bg-red-50 text-red-500 rounded-xl group-hover:bg-red-100 transition">
              <UserX className="w-5 h-5" />
            </div>
          </div>
          <div className="text-4xl font-black font-mono tabular-nums text-[var(--red)] mt-2">
            {injuredPlayers.length + awayPlayers.length}
          </div>
          <p className="text-xs text-[var(--muted)] font-semibold mt-1">
            {injuredPlayers.length} injured · {awayPlayers.length} away
          </p>
        </div>

        {/* Total Squad */}
        <div
          onClick={() => onNavigate('team')}
          className="bg-white p-5 rounded-2xl border border-[var(--line)] hover:border-[var(--blue)]/60 cursor-pointer transition shadow-sm relative overflow-hidden group"
        >
          <div className="flex justify-between items-start">
            <h3 className="text-xs font-extrabold text-slate-600 uppercase tracking-wider group-hover:text-[var(--blue)] transition">Squad Size</h3>
            <div className="p-2 bg-blue-50 text-[var(--blue)] rounded-xl group-hover:bg-blue-100 transition">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="text-4xl font-black font-mono tabular-nums text-[var(--navy)] mt-2">
            {players.length}
          </div>
          <p className="text-xs text-[var(--muted)] font-semibold mt-1">Registered players</p>
        </div>
      </div>

      {/* Main Grid: Game Details, Modules & History */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {/* Current Match */}
        <div
          onClick={() => onNavigate('lineup')}
          className="bg-white p-6 rounded-2xl border border-[var(--line)] hover:border-blue-300 cursor-pointer transition shadow-sm space-y-4 group flex flex-col justify-between"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-blue-50 text-blue-600 rounded-xl group-hover:bg-blue-100 transition">
                <Trophy className="w-5 h-5" />
              </div>
              <h3 className="text-base font-black text-[var(--navy)] group-hover:text-blue-900 transition">Current Match Details</h3>
            </div>
            <div className="bg-[#FAFBFF] p-4 rounded-xl border border-blue-100/60">
              {gameInfo.round || gameInfo.team ? (
                <div className="space-y-1">
                  <span className="text-[11px] font-black tracking-widest text-[var(--blue)] uppercase">
                    {gameInfo.round || 'Active Round'}
                  </span>
                  <p className="text-lg font-black text-[var(--ink)]">
                    {gameInfo.team ? `${gameInfo.team}${gameInfo.opponent ? ` vs ${gameInfo.opponent}` : ''}` : (gameInfo.opponent ? `vs ${gameInfo.opponent}` : 'Match Setup')}
                  </p>
                  <p className="text-xs text-[var(--muted)] font-semibold">
                    Date: {gameInfo.date}{gameInfo.time ? ` @ ${gameInfo.time}` : ''}
                  </p>
                </div>
              ) : (
                <p className="text-sm text-[var(--muted)] font-bold">No active game. Start one below!</p>
              )}
            </div>
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onNavigate('lineup');
            }}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl transition cursor-pointer mt-2 shadow-xs"
          >
            Open Current Match
          </button>
        </div>

        {/* Training Module */}
        {isTrainingEnabled && (
          <div
            onClick={() => onNavigate('training')}
            className="bg-white p-6 rounded-2xl border border-[var(--line)] hover:border-orange-300 cursor-pointer transition shadow-sm space-y-4 flex flex-col justify-between group"
          >
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-orange-50 text-orange-600 rounded-xl group-hover:bg-orange-100 transition">
                  <BookOpen className="w-5 h-5" />
                </div>
                <h3 className="text-base font-black text-[var(--navy)] group-hover:text-orange-950 transition">Training & Tactical Drills</h3>
              </div>
              <p className="text-sm text-orange-950 font-extrabold">
                Drill Library & Session Builder
              </p>
              <p className="text-xs text-[var(--muted)] font-semibold leading-relaxed">
                Build tactical training plans, manage drill catalog, create practice sessions, and share field exercises.
              </p>
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onNavigate('training');
              }}
              className="w-full py-2.5 bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs rounded-xl transition cursor-pointer mt-2 shadow-xs"
            >
              Open Training Module
            </button>
          </div>
        )}

        {/* Player Growth & Progression */}
        {isGrowthEnabled && (
          <div
            onClick={() => onNavigate('growth')}
            className="bg-white p-6 rounded-2xl border border-[var(--line)] hover:border-emerald-300 cursor-pointer transition shadow-sm space-y-4 flex flex-col justify-between group"
          >
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl group-hover:bg-emerald-100 transition">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <h3 className="text-base font-black text-[var(--navy)] group-hover:text-emerald-950 transition">Player Growth & Skill Testing</h3>
              </div>
              <p className="text-sm text-emerald-900 font-extrabold">
                AFL Girls Year-on-Year Progression
              </p>
              <p className="text-xs text-[var(--muted)] font-semibold leading-relaxed">
                Record 2km time trials, aerobic fitness ratings, dominant kick distance, and non-preferred foot mastery.
              </p>
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onNavigate('growth');
              }}
              className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition cursor-pointer mt-2 shadow-xs"
            >
              View Player Growth & Assessments
            </button>
          </div>
        )}

        {/* JARVIS AI Assistant */}
        {isJarvisEnabled && (
          <div
            onClick={() => onNavigate('jarvis')}
            className="bg-white p-6 rounded-2xl border border-[var(--line)] hover:border-purple-300 cursor-pointer transition shadow-sm space-y-4 flex flex-col justify-between group"
          >
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-purple-50 text-purple-600 rounded-xl group-hover:bg-purple-100 transition">
                  <Bot className="w-5 h-5" />
                </div>
                <h3 className="text-base font-black text-[var(--navy)] group-hover:text-purple-950 transition">JARVIS AI Assistant</h3>
              </div>
              <p className="text-sm text-purple-950 font-extrabold">
                Tactical AI Recommendations
              </p>
              <p className="text-xs text-[var(--muted)] font-semibold leading-relaxed">
                AI-driven rotation strategies, player workload balance analysis, match recommendations, and session generation.
              </p>
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onNavigate('jarvis');
              }}
              className="w-full py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl transition cursor-pointer mt-2 shadow-xs"
            >
              Launch JARVIS AI
            </button>
          </div>
        )}

        {/* Junior Rules */}
        <div
          onClick={() => onNavigate('rules')}
          className="bg-white p-6 rounded-2xl border border-[var(--line)] hover:border-amber-300 cursor-pointer transition shadow-sm space-y-4 flex flex-col justify-between group"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-amber-50 text-amber-600 rounded-xl group-hover:bg-amber-100 transition">
                <BookOpen className="w-5 h-5" />
              </div>
              <h3 className="text-base font-black text-[var(--navy)] group-hover:text-amber-950 transition">Junior Rules</h3>
            </div>
            <p className="text-sm text-amber-900 font-extrabold">
              Official AFL Junior Rules & Guidelines
            </p>
            <p className="text-xs text-[var(--muted)] font-semibold leading-relaxed">
              Age-group modifications, wristbands, zone rules, tackling restrictions, and official match day handbook.
            </p>
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onNavigate('rules');
            }}
            className="w-full py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-xl transition cursor-pointer mt-2 shadow-xs"
          >
            Open Junior Rules
          </button>
        </div>

        {/* Saved Game History */}
        <div
          onClick={() => onNavigate('history')}
          className="bg-white p-6 rounded-2xl border border-[var(--line)] hover:border-slate-300 cursor-pointer transition shadow-sm space-y-4 flex flex-col justify-between group"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-slate-100 text-slate-700 rounded-xl group-hover:bg-slate-200 transition">
                <History className="w-5 h-5" />
              </div>
              <h3 className="text-base font-black text-[var(--navy)] group-hover:text-slate-900 transition">Game History</h3>
            </div>
            <p className="text-sm text-slate-800 font-extrabold">
              Saved Matches ({historyCount})
            </p>
            <p className="text-xs text-[var(--muted)] font-semibold leading-relaxed">
              Historical performance, quarters scoreboards, applied rotations, and detailed player usage statistics.
            </p>
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onNavigate('history');
            }}
            className="w-full py-2.5 bg-slate-700 hover:bg-slate-800 text-white font-bold text-xs rounded-xl transition cursor-pointer mt-2 shadow-xs"
          >
            Open Match History
          </button>
        </div>
      </div>
    </div>
  );
}
