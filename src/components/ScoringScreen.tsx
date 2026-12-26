import React from 'react';
import { Score, GameInfo } from '../types';
import { Minus, Plus } from 'lucide-react';

interface ScoringScreenProps {
  score: Score;
  onUpdateScore: (score: Score) => void;
  gameInfo: GameInfo;
  onUpdateGameInfo: (info: GameInfo) => void;
}

export default function ScoringScreen({
  score,
  onUpdateScore,
  gameInfo,
  onUpdateGameInfo,
}: ScoringScreenProps) {
  const currentQIndex = Math.max(0, Math.min(3, score.quarter - 1));

  const handleScore = (
    side: 'home' | 'away',
    type: 'goal' | 'behind' | 'undoGoal' | 'undoBehind'
  ) => {
    const normalizeQuarters = (quarters?: Array<{ g: number; b: number }>) =>
      [0, 1, 2, 3].map((idx) => ({
        g: quarters?.[idx]?.g ?? 0,
        b: quarters?.[idx]?.b ?? 0,
      }));

    const updated: Score = {
      ...score,
      home: {
        ...score.home,
        quarters: normalizeQuarters(score.home.quarters),
      },
      away: {
        ...score.away,
        quarters: normalizeQuarters(score.away.quarters),
      },
    };
    const detail = updated[side];

    if (type === 'goal') {
      detail.goals += 1;
      detail.quarters[currentQIndex].g += 1;
    } else if (type === 'behind') {
      detail.behinds += 1;
      detail.quarters[currentQIndex].b += 1;
    } else if (type === 'undoGoal' && detail.goals > 0) {
      detail.goals -= 1;
      if (detail.quarters[currentQIndex].g > 0) {
        detail.quarters[currentQIndex].g -= 1;
      }
    } else if (type === 'undoBehind' && detail.behinds > 0) {
      detail.behinds -= 1;
      if (detail.quarters[currentQIndex].b > 0) {
        detail.quarters[currentQIndex].b -= 1;
      }
    }

    onUpdateScore(updated);
  };

  const handleSetQuarter = (q: number) => {
    onUpdateScore({ ...score, quarter: q });
  };

  const totalPoints = (goals: number, behinds: number) => goals * 6 + behinds;
  const homePoints = totalPoints(score.home.goals, score.home.behinds);
  const awayPoints = totalPoints(score.away.goals, score.away.behinds);

  return (
    <div className="space-y-6">
      {/* Clean Header & Match Metadata */}
      <section className="rounded-3xl bg-slate-900 text-white p-5 sm:p-6 space-y-4 border border-slate-800 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
              Match Scoreboard
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white mt-0.5">
              Live Goals &amp; Behinds
            </h2>
          </div>

          <div className="flex items-center gap-1 bg-slate-800 p-1 rounded-xl">
            {[1, 2, 3, 4].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => handleSetQuarter(q)}
                className={`min-h-[38px] px-3.5 rounded-lg text-xs font-black transition cursor-pointer ${
                  score.quarter === q
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Q{q}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-3 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Round / Match Title
            </label>
            <input
              type="text"
              value={gameInfo.round || ''}
              onChange={(e) => onUpdateGameInfo({ ...gameInfo, round: e.target.value })}
              className="w-full min-h-[40px] bg-slate-800 border border-slate-700 rounded-xl px-3 text-xs font-bold text-white focus:outline-none focus:border-blue-500"
              placeholder="e.g. Round 1"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Match Date
            </label>
            <input
              type="date"
              value={gameInfo.date || ''}
              onChange={(e) => onUpdateGameInfo({ ...gameInfo, date: e.target.value })}
              className="w-full min-h-[40px] bg-slate-800 border border-slate-700 rounded-xl px-3 text-xs font-bold text-white focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Match Time
            </label>
            <input
              type="time"
              value={gameInfo.time || ''}
              onChange={(e) => onUpdateGameInfo({ ...gameInfo, time: e.target.value })}
              className="w-full min-h-[40px] bg-slate-800 border border-slate-700 rounded-xl px-3 text-xs font-bold text-white focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>
      </section>

      {/* Main Two-Team Scoreboard Controls */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Home Team */}
        <section className="bg-white rounded-3xl border border-slate-200 p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-blue-700">
                Our Squad · Q{score.quarter}
              </div>
              <input
                type="text"
                value={gameInfo.team}
                onChange={(e) => onUpdateGameInfo({ ...gameInfo, team: e.target.value })}
                className="mt-1 w-full text-lg font-black text-slate-900 bg-transparent border-b border-transparent hover:border-slate-300 focus:border-blue-600 focus:outline-none py-0.5"
                placeholder="Our Team Name"
              />
              <div className="text-xs font-mono tabular-nums text-slate-500 mt-1">
                {score.home.goals} Goals · {score.home.behinds} Behinds
              </div>
            </div>
            <div className="text-5xl font-black font-mono tabular-nums text-blue-700 shrink-0">
              {homePoints}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handleScore('home', 'goal')}
                className="w-full min-h-[52px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition"
              >
                <Plus className="w-4 h-4" />
                <span>Goal (+6)</span>
              </button>
              <button
                type="button"
                onClick={() => handleScore('home', 'undoGoal')}
                className="w-full min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center gap-1 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
                <span>Undo Goal</span>
              </button>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handleScore('home', 'behind')}
                className="w-full min-h-[52px] rounded-2xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-sm flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition"
              >
                <Plus className="w-4 h-4" />
                <span>Behind (+1)</span>
              </button>
              <button
                type="button"
                onClick={() => handleScore('home', 'undoBehind')}
                className="w-full min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center gap-1 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
                <span>Undo Behind</span>
              </button>
            </div>
          </div>
        </section>

        {/* Away Team */}
        <section className="bg-white rounded-3xl border border-slate-200 p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-rose-600">
                Opposition · Q{score.quarter}
              </div>
              <input
                type="text"
                value={gameInfo.opponent || ''}
                onChange={(e) => onUpdateGameInfo({ ...gameInfo, opponent: e.target.value })}
                className="mt-1 w-full text-lg font-black text-slate-900 bg-transparent border-b border-transparent hover:border-slate-300 focus:border-blue-600 focus:outline-none py-0.5"
                placeholder="Opponent Name"
              />
              <div className="text-xs font-mono tabular-nums text-slate-500 mt-1">
                {score.away.goals} Goals · {score.away.behinds} Behinds
              </div>
            </div>
            <div className="text-5xl font-black font-mono tabular-nums text-rose-600 shrink-0">
              {awayPoints}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handleScore('away', 'goal')}
                className="w-full min-h-[52px] rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-black text-sm flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition"
              >
                <Plus className="w-4 h-4" />
                <span>Goal (+6)</span>
              </button>
              <button
                type="button"
                onClick={() => handleScore('away', 'undoGoal')}
                className="w-full min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center gap-1 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
                <span>Undo Goal</span>
              </button>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handleScore('away', 'behind')}
                className="w-full min-h-[52px] rounded-2xl bg-slate-200 hover:bg-slate-300 text-slate-900 font-black text-sm flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition"
              >
                <Plus className="w-4 h-4" />
                <span>Behind (+1)</span>
              </button>
              <button
                type="button"
                onClick={() => handleScore('away', 'undoBehind')}
                className="w-full min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center gap-1 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
                <span>Undo Behind</span>
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Quarter-by-Quarter Breakdown Table */}
      <section className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-black text-slate-900">Quarter-by-Quarter Breakdown</h3>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            Margin: {homePoints === awayPoints ? 'Level' : homePoints > awayPoints ? `+${homePoints - awayPoints}` : `${homePoints - awayPoints}`}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-5">Side</th>
                <th className="py-2.5 px-4 text-right">Q1</th>
                <th className="py-2.5 px-4 text-right">Q2</th>
                <th className="py-2.5 px-4 text-right">Q3</th>
                <th className="py-2.5 px-4 text-right">Q4</th>
                <th className="py-2.5 px-5 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs font-mono tabular-nums">
              <tr>
                <td className="py-3 px-5 font-sans font-extrabold text-slate-900">
                  {gameInfo.team || 'Our Squad'}
                </td>
                {[0, 1, 2, 3].map((idx) => {
                  const q = score.home.quarters[idx] || { g: 0, b: 0 };
                  return (
                    <td key={idx} className="py-3 px-4 text-right text-slate-700">
                      {q.g}.{q.b} ({totalPoints(q.g, q.b)})
                    </td>
                  );
                })}
                <td className="py-3 px-5 text-right font-black text-blue-700">
                  {score.home.goals}.{score.home.behinds} ({homePoints})
                </td>
              </tr>
              <tr>
                <td className="py-3 px-5 font-sans font-extrabold text-slate-900">
                  {gameInfo.opponent || 'Opposition'}
                </td>
                {[0, 1, 2, 3].map((idx) => {
                  const q = score.away.quarters[idx] || { g: 0, b: 0 };
                  return (
                    <td key={idx} className="py-3 px-4 text-right text-slate-700">
                      {q.g}.{q.b} ({totalPoints(q.g, q.b)})
                    </td>
                  );
                })}
                <td className="py-3 px-5 text-right font-black text-rose-600">
                  {score.away.goals}.{score.away.behinds} ({awayPoints})
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
