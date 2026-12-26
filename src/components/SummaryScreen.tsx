import React, { useMemo } from 'react';
import {
  BookOpen,
  Bot,
  Calendar,
  Check,
  ChevronRight,
  Clock,
  History,
  Layers,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import type { GameInfo, Player, Rotation, Score, TeamProfile } from '../types';
import { PLAYING_TEMPLATES } from '../constants';
import { isIPhoneDevice } from '../utils/deviceDetection';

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
  score?: Score;
  lineup?: Record<string, string>;
  rotations?: Rotation[];
  activeTeamProfile?: TeamProfile;
  isIPhone?: boolean;
}

function getFriendlyGreeting(): string {
  const hours = new Date().getHours();
  if (hours < 12) return 'Good morning';
  if (hours < 18) return 'Good afternoon';
  return 'Good evening';
}

function formatScorePoints(goals: number, behinds: number): number {
  return goals * 6 + behinds;
}

export default function SummaryScreen({
  players,
  gameInfo,
  historyCount,
  cloudRoom,
  userName,
  email,
  onNavigate,
  onStartNewGame,
  teams = [],
  activeTeamId = null,
  onSelectTeam,
  isTrainingEnabled = true,
  isGrowthEnabled = true,
  isJarvisEnabled = true,
  score,
  lineup = {},
  rotations = [],
  activeTeamProfile,
  isIPhone: isIPhoneProp,
}: SummaryScreenProps) {
  const isIPhone = useMemo(() => isIPhoneProp ?? isIPhoneDevice(), [isIPhoneProp]);

  const greeting = getFriendlyGreeting();
  const firstName = useMemo(() => {
    const clean = (userName || email || '').trim();
    if (!clean) return 'Coach';
    if (clean.includes('@')) return clean.split('@')[0];
    return clean.split(/\s+/)[0] || 'Coach';
  }, [userName, email]);

  const availablePlayers = players.filter((p) => p.status === 'available');
  const injuredPlayers = players.filter((p) => p.status === 'injured');
  const awayPlayers = players.filter((p) => p.status === 'away');
  const otherTeamPlayers = players.filter((p) => p.status === 'other_team');
  const unavailableCount = injuredPlayers.length + awayPlayers.length + otherTeamPlayers.length;

  const filledPositions = Object.values(lineup).filter(Boolean).length;
  const templateId =
    gameInfo.playingTemplateId || activeTeamProfile?.defaultPlayingTemplateId || '18-a-side';
  const templateInfo = PLAYING_TEMPLATES[templateId] || PLAYING_TEMPLATES['18-a-side'];
  const targetFieldCount = templateInfo?.teamSize || 18;

  const pendingRotationsCount = rotations.filter((r) => !r.applied).length;
  const activeSquads = teams.filter((t) => !t.isInactive);

  const homePoints = score ? formatScorePoints(score.home.goals, score.home.behinds) : 0;
  const awayPoints = score ? formatScorePoints(score.away.goals, score.away.behinds) : 0;
  const hasScoreActivity = Boolean(
    score && (homePoints > 0 || awayPoints > 0 || score.quarter > 1)
  );

  const matchupTitle = useMemo(() => {
    if (gameInfo.opponent && gameInfo.team && gameInfo.opponent !== gameInfo.team) {
      return `${gameInfo.team} vs ${gameInfo.opponent}`;
    }
    if (gameInfo.opponent) return `vs ${gameInfo.opponent}`;
    if (gameInfo.team) return `vs ${gameInfo.team}`;
    return 'Match Day Lineup';
  }, [gameInfo.opponent, gameInfo.team]);

  const matchSubline = [
    gameInfo.round || 'Match Day',
    gameInfo.date || null,
    gameInfo.time || null,
    templateInfo?.shortLabel || null,
  ]
    .filter(Boolean)
    .join(' · ');

  if (isIPhone) {
    return (
      <div className="space-y-4 max-w-md mx-auto">
        {/* Clean Mobile Greeting & Team Pill Switcher */}
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-blue-700 truncate">
              {cloudRoom || 'Match Operations'}
            </div>
            <h1 className="text-xl font-extrabold text-slate-900 tracking-tight truncate">
              {greeting}, {firstName}
            </h1>
          </div>
          {activeSquads.length > 1 && onSelectTeam && (
            <select
              value={activeTeamId || ''}
              onChange={(e) => onSelectTeam(e.target.value)}
              className="bg-white border border-slate-200 rounded-xl px-2.5 min-h-[40px] text-xs font-bold text-slate-800 max-w-[130px] truncate cursor-pointer"
              aria-label="Select Active Squad"
            >
              {activeSquads.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* SINGLE FOCAL HERO: NEXT / LIVE MATCH */}
        <section className="rounded-3xl bg-slate-900 text-white p-5 space-y-4 shadow-sm">
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-sky-400">
              {matchSubline}
            </div>
            <h2 className="text-xl font-extrabold leading-snug text-white">
              {matchupTitle}
            </h2>
            <p className="text-xs text-slate-300 font-mono tabular-nums">
              {filledPositions}/{targetFieldCount} on field · {availablePlayers.length} available
              {hasScoreActivity && score ? ` · Q${score.quarter} ${homePoints}–${awayPoints}` : ''}
            </p>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              onClick={() => onNavigate('lineup')}
              className="w-full min-h-[48px] rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-extrabold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>{hasScoreActivity ? 'Resume Live Match' : 'Open Live Match Day'}</span>
            </button>

            <button
              type="button"
              onClick={onStartNewGame}
              className="w-full min-h-[42px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-sky-400" />
              <span>New Match Setup</span>
            </button>
          </div>
        </section>

        {/* Clean Unboxed Hairline Navigation List */}
        <section className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 px-4">
          <button
            type="button"
            onClick={() => onNavigate('rotations')}
            className="w-full py-3.5 flex items-center justify-between text-left cursor-pointer min-h-[56px]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                <RefreshCw className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-extrabold text-slate-900 truncate">
                  Rotations &amp; Plans
                </div>
                <div className="text-xs text-slate-500 font-mono tabular-nums truncate">
                  {pendingRotationsCount} queued interchange{pendingRotationsCount === 1 ? '' : 's'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('scoring')}
            className="w-full py-3.5 flex items-center justify-between text-left cursor-pointer min-h-[56px]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                <Trophy className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-extrabold text-slate-900 truncate">
                  Match Scoreboard
                </div>
                <div className="text-xs text-slate-500 font-mono tabular-nums truncate">
                  {score
                    ? `Q${score.quarter} · ${homePoints} (${score.home.goals}.${score.home.behinds}) vs ${awayPoints} (${score.away.goals}.${score.away.behinds})`
                    : 'Goals, behinds & quarters'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('team')}
            className="w-full py-3.5 flex items-center justify-between text-left cursor-pointer min-h-[56px]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-extrabold text-slate-900 truncate">
                  Squad &amp; Availability
                </div>
                <div className="text-xs text-slate-500 font-mono tabular-nums truncate">
                  {availablePlayers.length} available · {unavailableCount} unavailable
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="w-full py-3.5 flex items-center justify-between text-left cursor-pointer min-h-[56px]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <History className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-extrabold text-slate-900 truncate">
                  Match History
                </div>
                <div className="text-xs text-slate-500 font-mono tabular-nums truncate">
                  {historyCount} saved match{historyCount === 1 ? '' : 'es'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('rules')}
            className="w-full py-3.5 flex items-center justify-between text-left cursor-pointer min-h-[56px]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-extrabold text-slate-900 truncate">
                  Junior AFL Rules
                </div>
                <div className="text-xs text-slate-500 truncate">
                  Age rules &amp; zone restrictions
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          {isJarvisEnabled && (
            <button
              type="button"
              onClick={() => onNavigate('jarvis')}
              className="w-full py-3.5 flex items-center justify-between text-left cursor-pointer min-h-[56px]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-purple-50 text-purple-700 flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-slate-900 truncate">
                    Jarvis Tactical AI
                  </div>
                  <div className="text-xs text-slate-500 truncate">
                    Rotation &amp; lineup recommendations
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Friendly Match Day Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-blue-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="text-xs font-extrabold text-sky-300 uppercase tracking-wider">
              {new Date().toLocaleDateString(undefined, {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              })}
              {cloudRoom ? ` · ${cloudRoom}` : ''}
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              {greeting}, {firstName}!
            </h1>
            <p className="text-sm text-slate-200 font-medium leading-relaxed">
              {matchupTitle} ({matchSubline}). Manage live field rotations, bench minutes, and quarter scoring from one place.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('lineup')}
              className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black flex items-center gap-2 shadow-sm transition cursor-pointer whitespace-nowrap"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>{hasScoreActivity ? 'Resume Live Match' : 'Open Live Match Day'}</span>
            </button>
            <button
              type="button"
              onClick={onStartNewGame}
              className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 text-white border border-white/15 text-xs font-black flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-sky-300" />
              <span>New Match Setup</span>
            </button>
          </div>
        </div>
      </section>

      {/* Clean Squad Switcher Strip (if multiple active squads) */}
      {activeSquads.length > 1 && onSelectTeam && (
        <section className="bg-white rounded-2xl border border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-extrabold text-slate-700 uppercase tracking-wider shrink-0">
            Active Squad
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            {activeSquads.map((t) => {
              const isActive = t.id === activeTeamId;
              const teamLogo = t.logoUrl || t.iconUrl;
              return (
                <button
                  key={`summary-team-tab-${t.id}`}
                  type="button"
                  onClick={() => onSelectTeam(t.id)}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer shrink-0 flex items-center gap-2 border ${
                    isActive
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  {isActive && <Check className="w-3.5 h-3.5 stroke-[3] text-sky-400 shrink-0" />}
                  {teamLogo && (
                    <img
                      src={teamLogo}
                      alt={t.name}
                      className="w-4 h-4 object-contain rounded shrink-0 bg-white/20 p-0.5"
                    />
                  )}
                  <span>{t.name}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Two-Column Match Day Hub */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT (7 Cols): Match Readiness & Lineup Overview */}
        <section className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-[11px] font-black uppercase tracking-wider text-blue-700 flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5" />
                <span>Upcoming Matchday</span>
              </div>
              <h2 className="text-xl font-black text-slate-900 mt-0.5">{matchupTitle}</h2>
              <p className="text-xs text-slate-500 font-semibold mt-0.5 flex items-center gap-2">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>{matchSubline}</span>
              </p>
            </div>

            {score && (
              <div className="text-right">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Quarter {score.quarter}
                </div>
                <div className="text-2xl font-black font-mono tabular-nums text-slate-900">
                  {homePoints} <span className="text-slate-300 font-normal">–</span> {awayPoints}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500">
                  {score.home.goals}.{score.home.behinds} vs {score.away.goals}.{score.away.behinds}
                </div>
              </div>
            )}
          </div>

          {/* Unboxed 3-Metric Hairline Strip */}
          <div className="grid grid-cols-3 divide-x divide-slate-200 border-y border-slate-200 py-4">
            <button
              type="button"
              onClick={() => onNavigate('team')}
              className="px-2 sm:px-4 text-left hover:bg-slate-50/70 rounded-l-xl py-1 transition cursor-pointer"
            >
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Available
              </div>
              <div className="text-2xl sm:text-3xl font-black font-mono tabular-nums text-emerald-600 mt-0.5">
                {availablePlayers.length}
              </div>
              <div className="text-[11px] text-slate-500 font-medium">
                {players.length} on roster
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('lineup')}
              className="px-3 sm:px-4 text-left hover:bg-slate-50/70 py-1 transition cursor-pointer"
            >
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Field Filled
              </div>
              <div className="text-2xl sm:text-3xl font-black font-mono tabular-nums text-blue-700 mt-0.5">
                {filledPositions}
                <span className="text-base text-slate-400 font-bold">/{targetFieldCount}</span>
              </div>
              <div className="text-[11px] text-slate-500 font-medium">
                {templateInfo?.shortLabel || 'Field'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('team')}
              className="px-3 sm:px-4 text-left hover:bg-slate-50/70 rounded-r-xl py-1 transition cursor-pointer"
            >
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Unavailable
              </div>
              <div className="text-2xl sm:text-3xl font-black font-mono tabular-nums text-slate-800 mt-0.5">
                {unavailableCount}
              </div>
              <div className="text-[11px] text-slate-500 font-medium">
                {injuredPlayers.length} inj · {awayPlayers.length} away
              </div>
            </button>
          </div>

          {/* Primary Match Actions Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('lineup')}
              className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Live Oval &amp; Clock</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('rotations')}
              className="min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-extrabold flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-indigo-600" />
              <span>Rotations ({pendingRotationsCount})</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('scoring')}
              className="min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-extrabold flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Trophy className="w-3.5 h-3.5 text-blue-600" />
              <span>Scoreboard</span>
            </button>
          </div>
        </section>

        {/* RIGHT (5 Cols): Clean Hairline Club & Coaching Tools */}
        <section className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-6 space-y-2">
          <div className="pb-2">
            <div className="text-[11px] font-black uppercase tracking-wider text-slate-500">
              Coaching Workspace
            </div>
            <h2 className="text-lg font-black text-slate-900 mt-0.5">Squad &amp; Match Tools</h2>
          </div>

          <div className="divide-y divide-slate-100">
            <button
              type="button"
              onClick={() => onNavigate('team')}
              className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 -mx-2 px-2 rounded-xl transition cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-slate-900 truncate">
                    Squad &amp; Availability
                  </div>
                  <div className="text-xs text-slate-500 truncate">
                    Jumper numbers, positions &amp; status
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 -mx-2 px-2 rounded-xl transition cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                  <History className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-slate-900 truncate">
                    Saved Match History
                  </div>
                  <div className="text-xs text-slate-500 font-mono tabular-nums truncate">
                    {historyCount} completed game{historyCount === 1 ? '' : 's'}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            {isGrowthEnabled && (
              <button
                type="button"
                onClick={() => onNavigate('growth')}
                className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 -mx-2 px-2 rounded-xl transition cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                    <TrendingUp className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-slate-900 truncate">
                      Player Growth &amp; Testing
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      2km trials, kicking &amp; progression
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            )}

            {isTrainingEnabled && (
              <button
                type="button"
                onClick={() => onNavigate('training')}
                className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 -mx-2 px-2 rounded-xl transition cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-orange-50 text-orange-700 flex items-center justify-center shrink-0">
                    <Layers className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-slate-900 truncate">
                      Training Drills &amp; Plans
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      Session plans &amp; drill whiteboard
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavigate('rules')}
              className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 -mx-2 px-2 rounded-xl transition cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                  <BookOpen className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-slate-900 truncate">
                    Junior AFL Rules
                  </div>
                  <div className="text-xs text-slate-500 truncate">
                    Zone limits &amp; match guidelines
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            {isJarvisEnabled && (
              <button
                type="button"
                onClick={() => onNavigate('jarvis')}
                className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 -mx-2 px-2 rounded-xl transition cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center shrink-0">
                    <Bot className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-slate-900 truncate">
                      Jarvis Tactical AI
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      Rotation strategy &amp; load balance
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
