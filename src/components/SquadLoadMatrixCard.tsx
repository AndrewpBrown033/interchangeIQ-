import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { Drill, Player, TrainingSessionLog, TrainingState } from '../types';

interface SquadLoadMatrixCardProps {
  players: Player[];
  trainingLogs: TrainingSessionLog[];
  drills: Drill[];
  trainingState: TrainingState;
}

export default function SquadLoadMatrixCard({
  players,
  trainingLogs,
  drills,
  trainingState,
}: SquadLoadMatrixCardProps) {
  const [search, setSearch] = useState('');

  const activePlan = useMemo(
    () =>
      trainingState.plans.find((p) => p.id === trainingState.activePlanId) ||
      trainingState.plans[0] ||
      null,
    [trainingState.plans, trainingState.activePlanId]
  );

  const planTotalMins = useMemo(() => {
    if (!activePlan) return 0;
    return activePlan.drills.reduce((sum, id) => {
      const found = drills.find((d) => d.id === id);
      return sum + (found?.mins || 0);
    }, 0);
  }, [activePlan, drills]);

  const categoryLoad = useMemo(() => {
    const groups: Record<string, number> = {};
    const targetDrills = activePlan
      ? activePlan.drills
          .map((id) => drills.find((d) => d.id === id))
          .filter((d): d is Drill => Boolean(d))
      : drills.slice(0, 6);

    targetDrills.forEach((d) => {
      const cat = d.cat || 'General';
      groups[cat] = (groups[cat] || 0) + (d.mins || 10);
    });

    const entries = Object.entries(groups).map(([label, mins]) => ({ label, mins }));
    const maxMins = Math.max(1, ...entries.map((e) => e.mins));
    return entries.map((e) => ({
      ...e,
      pct: Math.round((e.mins / maxMins) * 100),
    }));
  }, [activePlan, drills]);

  const playerRowData = useMemo(() => {
    const entriesByPlayer: Record<string, number> = {};
    const bestSprintByPlayer: Record<string, string> = {};
    const bestLeapByPlayer: Record<string, string> = {};
    const bestYoyoByPlayer: Record<string, string> = {};

    trainingLogs.forEach((log) => {
      log.entries.forEach((entry) => {
        const pid = entry.playerId;
        if (!pid) return;
        entriesByPlayer[pid] = (entriesByPlayer[pid] || 0) + 1;
        if (entry.activityKey === 'sprint_20m' && entry.value) {
          const cur = parseFloat(bestSprintByPlayer[pid] || '');
          const next = parseFloat(entry.value);
          if (!Number.isFinite(cur) || (Number.isFinite(next) && next < cur)) {
            bestSprintByPlayer[pid] = `${entry.value}${entry.unit || 's'}`;
          }
        } else if (
          (entry.activityKey === 'vert_standing' || entry.activityKey === 'vert_running') &&
          entry.value
        ) {
          const cur = parseFloat(bestLeapByPlayer[pid] || '');
          const next = parseFloat(entry.value);
          if (!Number.isFinite(cur) || (Number.isFinite(next) && next > cur)) {
            bestLeapByPlayer[pid] = `${entry.value} cm`;
          }
        } else if ((entry.activityKey === 'yoyo' || entry.activityKey === 'beep_test') && entry.value) {
          bestYoyoByPlayer[pid] = entry.value;
        }
      });
    });

    return players
      .filter((p) => {
        const q = search.trim().toLowerCase();
        if (!q) return true;
        return p.name.toLowerCase().includes(q) || String(p.number).includes(q);
      })
      .map((p) => ({
        id: p.id,
        number: p.number,
        name: p.name,
        sprint20m: bestSprintByPlayer[p.id] || '—',
        vertCm: bestLeapByPlayer[p.id] || '—',
        yoyo: bestYoyoByPlayer[p.id] || '—',
        checksLogged: entriesByPlayer[p.id] || 0,
      }));
  }, [players, trainingLogs, search]);

  return (
    <section className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
            Desktop Squad Analytics
          </div>
          <h3 className="text-lg font-black text-slate-900 mt-0.5">
            Session Focus Balance &amp; Athlete Testing Matrix
          </h3>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-600 font-bold">
          {activePlan ? `${activePlan.name} · ${planTotalMins}m` : `${drills.length} drills`} ·{' '}
          {trainingLogs.length} session logs
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 5 cols: Drill Category Load Balance */}
        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-extrabold text-slate-900">
              Active Plan Category Breakdown
            </h4>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {planTotalMins}m total
            </span>
          </div>

          <div className="border border-slate-200 rounded-2xl p-4 space-y-3">
            {categoryLoad.length === 0 ? (
              <p className="text-xs text-slate-500 font-medium">
                Add drills to your active session plan to inspect workload balance.
              </p>
            ) : (
              categoryLoad.map((row) => (
                <div key={row.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800">{row.label}</span>
                    <span className="font-mono tabular-nums text-slate-600">{row.mins}m</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-600"
                      style={{ width: `${row.pct}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right 7 cols: Searchable Tabular Matrix */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-extrabold text-slate-900">
              Squad Speed, Leap &amp; Field Checks ({playerRowData.length})
            </h4>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter # or athlete..."
                className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="border border-slate-200 rounded-2xl overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-600 uppercase tracking-wider">
                  <th className="py-2.5 px-3">Player</th>
                  <th className="py-2.5 px-3 text-right">20m Sprint</th>
                  <th className="py-2.5 px-3 text-right">Vert Leap</th>
                  <th className="py-2.5 px-3 text-right">Yo-Yo</th>
                  <th className="py-2.5 px-3 text-right">Field Checks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {playerRowData.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500 font-medium">
                      No matching athletes found.
                    </td>
                  </tr>
                ) : (
                  playerRowData.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-3 font-bold text-slate-900 whitespace-nowrap">
                        #{row.number} {row.name}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                        {row.sprint20m}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                        {row.vertCm}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {row.yoyo}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-emerald-700">
                        {row.checksLogged}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
