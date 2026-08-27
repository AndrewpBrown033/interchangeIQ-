import React, { useState, useMemo } from 'react';
import { Player, Rotation, Plan } from '../types';
import { POSITION_FULL_NAMES } from '../constants';
import { RefreshCw, Clock, Users, ShieldAlert, Sparkles, Layers, ArrowRight, X } from 'lucide-react';

export interface ThreeWayGroupEditData {
  groupId?: string;
  p1Id?: string;
  p2Id?: string;
  p3Id?: string;
  intervalMinutes?: number;
  quarterLength?: number;
  selectedQuarters?: number[];
  planId?: string;
}

interface ThreeWayRotationModalProps {
  isOpen: boolean;
  onClose: () => void;
  players: Player[];
  lineup: Record<string, string>;
  plans: Plan[];
  currentPlanId: string;
  onUpdatePlans: (plans: Plan[]) => void;
  rotations: Rotation[];
  onUpdateRotations: (rotations: Rotation[]) => void;
  editingGroupData?: ThreeWayGroupEditData | null;
  teamName?: string;
  activeTeamId?: string | null;
}

export default function ThreeWayRotationModal({
  isOpen,
  onClose,
  players,
  lineup,
  plans,
  currentPlanId,
  onUpdatePlans,
  rotations,
  onUpdateRotations,
  editingGroupData,
  teamName = 'Active Squad',
  activeTeamId,
}: ThreeWayRotationModalProps) {
  // Scoped plans for the active team
  const scopedPlans = useMemo(() => {
    return plans.filter((p) => !p.teamId || !activeTeamId || p.teamId === activeTeamId);
  }, [plans, activeTeamId]);

  // Filter available players strictly from the active team squad
  const availablePlayers = players.filter((p) => p.status === 'available');
  const onFieldIds = new Set(Object.values(lineup));
  const fieldPlayers = availablePlayers.filter((p) => onFieldIds.has(p.id));
  const benchPlayers = availablePlayers.filter((p) => !onFieldIds.has(p.id));

  // Helper to resolve player's position from Game Day starting lineup template
  const getPlayerPosLabel = (playerId: string) => {
    const slotKey = Object.keys(lineup).find((k) => lineup[k] === playerId);
    if (slotKey) {
      const fullName = POSITION_FULL_NAMES[slotKey] || slotKey;
      return {
        slotKey,
        fullName,
        isOnField: true,
        text: `${slotKey} (${fullName})`,
      };
    }
    const p = players.find((pl) => pl.id === playerId);
    const zones = p?.positions?.length ? p.positions.join('/') : (p?.primaryZone || 'Bench');
    return {
      slotKey: null,
      fullName: `Bench (${zones})`,
      isOnField: false,
      text: `Bench (${zones})`,
    };
  };

  // Default player selections
  const [p1Id, setP1Id] = React.useState<string>(
    editingGroupData?.p1Id || fieldPlayers[0]?.id || availablePlayers[0]?.id || ''
  );
  const [p2Id, setP2Id] = React.useState<string>(
    editingGroupData?.p2Id || fieldPlayers[1]?.id || availablePlayers[1]?.id || ''
  );
  const [p3Id, setP3Id] = React.useState<string>(
    editingGroupData?.p3Id || benchPlayers[0]?.id || availablePlayers[2]?.id || ''
  );

  // Setup options
  const [intervalMinutes, setIntervalMinutes] = React.useState<number>(
    editingGroupData?.intervalMinutes || 5
  );
  const [quarterLength, setQuarterLength] = React.useState<number>(
    editingGroupData?.quarterLength || 20
  );
  const [selectedQuarters, setSelectedQuarters] = React.useState<number[]>(
    editingGroupData?.selectedQuarters || [1, 2, 3, 4]
  );
  const [targetPlanOption, setTargetPlanOption] = React.useState<'new' | 'current'>(
    scopedPlans.length > 0 ? 'current' : 'new'
  );
  const [selectedExistingPlanId, setSelectedExistingPlanId] = React.useState<string>(
    editingGroupData?.planId || currentPlanId || scopedPlans[0]?.id || ''
  );
  const [newPlanName, setNewPlanName] = React.useState<string>('5-Min 3-Way Rotation Plan');
  const [replaceExisting, setReplaceExisting] = React.useState<boolean>(
    editingGroupData?.groupId ? false : true
  );
  const [validationError, setValidationError] = React.useState<string>('');
  const [isSavingPlan, setIsSavingPlan] = React.useState<boolean>(false);
  const [isPlanSaved, setIsPlanSaved] = React.useState<boolean>(false);

  // Synchronize player selection with valid team roster
  React.useEffect(() => {
    if (isOpen && availablePlayers.length > 0) {
      const validIds = new Set(availablePlayers.map((p) => p.id));
      if (!p1Id || !validIds.has(p1Id)) {
        setP1Id(fieldPlayers[0]?.id || availablePlayers[0]?.id || '');
      }
      if (!p2Id || !validIds.has(p2Id)) {
        setP2Id(fieldPlayers[1]?.id || availablePlayers[1]?.id || '');
      }
      if (!p3Id || !validIds.has(p3Id)) {
        setP3Id(benchPlayers[0]?.id || availablePlayers[2]?.id || '');
      }
    }
  }, [isOpen, players]);

  React.useEffect(() => {
    if (editingGroupData) {
      if (editingGroupData.p1Id) setP1Id(editingGroupData.p1Id);
      if (editingGroupData.p2Id) setP2Id(editingGroupData.p2Id);
      if (editingGroupData.p3Id) setP3Id(editingGroupData.p3Id);
      if (editingGroupData.intervalMinutes) setIntervalMinutes(editingGroupData.intervalMinutes);
      if (editingGroupData.quarterLength) setQuarterLength(editingGroupData.quarterLength);
      if (editingGroupData.selectedQuarters?.length) setSelectedQuarters(editingGroupData.selectedQuarters);
      if (editingGroupData.planId) {
        setTargetPlanOption('current');
        setSelectedExistingPlanId(editingGroupData.planId);
      }
    }
  }, [editingGroupData]);

  const p1 = players.find((p) => p.id === p1Id);
  const p2 = players.find((p) => p.id === p2Id);
  const p3 = players.find((p) => p.id === p3Id);

  const p1Pos = p1 ? getPlayerPosLabel(p1.id) : null;
  const p2Pos = p2 ? getPlayerPosLabel(p2.id) : null;
  const p3Pos = p3 ? getPlayerPosLabel(p3.id) : null;

  // Auto pick smart default players
  const handleAutoPick = () => {
    if (fieldPlayers.length >= 2) {
      setP1Id(fieldPlayers[0].id);
      setP2Id(fieldPlayers[1].id);
    } else if (availablePlayers.length >= 2) {
      setP1Id(availablePlayers[0].id);
      setP2Id(availablePlayers[1].id);
    }

    if (benchPlayers.length >= 1) {
      setP3Id(benchPlayers[0].id);
    } else if (availablePlayers.length >= 3) {
      const remaining = availablePlayers.filter((p) => p.id !== p1Id && p.id !== p2Id);
      if (remaining[0]) setP3Id(remaining[0].id);
    }
  };

  // Generate sequence preview
  const previewSchedule = useMemo(() => {
    if (!p1 || !p2 || !p3) return [];
    if (p1Id === p2Id || p1Id === p3Id || p2Id === p3Id) return [];

    const p1PosLabel = getPlayerPosLabel(p1.id);
    const p2PosLabel = getPlayerPosLabel(p2.id);
    const p3PosLabel = getPlayerPosLabel(p3.id);

    // Initial positions for the 3 slots in the cycle
    const spot1Name = p1PosLabel.isOnField ? p1PosLabel.slotKey! : 'Bench';
    const spot2Name = p2PosLabel.isOnField ? p2PosLabel.slotKey! : 'Bench';
    const spot3Name = p3PosLabel.isOnField ? p3PosLabel.slotKey! : 'Bench';

    const spots = [spot1Name, spot2Name, spot3Name];

    const scheduleByQuarter: {
      quarter: number;
      minute: number;
      outP: Player;
      inP: Player;
      out: string;
      inn: string;
      type: 'bench' | 'onfield';
      note: string;
      outSlot?: string;
      inSlot?: string;
    }[] = [];

    // For each quarter, calculate 3-way rotation steps
    selectedQuarters.forEach((q) => {
      let step = 0;
      for (let min = intervalMinutes; min <= quarterLength; min += intervalMinutes) {
        step += 1;

        // Player 1 goes from spots[(0 + step - 1) % 3] -> spots[(0 + step) % 3]
        // Player 2 goes from spots[(1 + step - 1) % 3] -> spots[(1 + step) % 3]
        // Player 3 goes from spots[(2 + step - 1) % 3] -> spots[(2 + step) % 3]

        const p1From = spots[(0 + step - 1) % 3];
        const p1To = spots[(0 + step) % 3];

        const p2From = spots[(1 + step - 1) % 3];
        const p2To = spots[(1 + step) % 3];

        const p3From = spots[(2 + step - 1) % 3];
        const p3To = spots[(2 + step) % 3];

        // Determine if any move involves bench
        const hasBenchSpot = spots.includes('Bench');

        let outP = p1;
        let inP = p2;
        let type: 'bench' | 'onfield' = 'onfield';
        let outText = `FROM #${p1.number} ${p1.name} (${p1From}➔${p1To})`;
        let innText = `TO #${p2.number} ${p2.name} (${p2From}➔${p2To})`;
        let outSlot = p1From !== 'Bench' ? p1From : undefined;
        let inSlot = p1To !== 'Bench' ? p1To : undefined;

        if (hasBenchSpot) {
          type = 'bench';
          // Find player who goes to bench (from field slot -> Bench)
          if (p1To === 'Bench') {
            outP = p1;
          } else if (p2To === 'Bench') {
            outP = p2;
          } else if (p3To === 'Bench') {
            outP = p3;
          }

          // Find player who comes off bench (Bench -> field slot)
          if (p1From === 'Bench') {
            inP = p1;
          } else if (p2From === 'Bench') {
            inP = p2;
          } else if (p3From === 'Bench') {
            inP = p3;
          }

          const outPFrom = outP.id === p1.id ? p1From : outP.id === p2.id ? p2From : p3From;
          const inPTo = inP.id === p1.id ? p1To : inP.id === p2.id ? p2To : p3To;

          outText = `OFF #${outP.number} ${outP.name} (${outPFrom})`;
          innText = `ON #${inP.number} ${inP.name} (${inPTo})`;
          outSlot = outPFrom !== 'Bench' ? outPFrom : undefined;
          inSlot = inPTo !== 'Bench' ? inPTo : undefined;
        }

        const noteText = `#${p1.number} ${p1.name} (${p1From}➔${p1To}), #${p2.number} ${p2.name} (${p2From}➔${p2To}), #${p3.number} ${p3.name} (${p3From}➔${p3To})`;

        scheduleByQuarter.push({
          quarter: q,
          minute: min,
          outP,
          inP,
          out: outText,
          inn: innText,
          type,
          note: noteText,
          outSlot,
          inSlot,
        });
      }
    });

    return scheduleByQuarter;
  }, [p1, p2, p3, p1Id, p2Id, p3Id, intervalMinutes, quarterLength, selectedQuarters, lineup]);

  if (!isOpen) return null;

  const handleGenerate = () => {
    if (!p1 || !p2 || !p3) {
      setValidationError('Please select 3 valid players.');
      return;
    }
    if (p1Id === p2Id || p1Id === p3Id || p2Id === p3Id) {
      setValidationError('All 3 players in the rotation set must be different.');
      return;
    }
    if (selectedQuarters.length === 0) {
      setValidationError('Please select at least one quarter.');
      return;
    }
    if (intervalMinutes < 1) {
      setValidationError('Interval must be at least 1 minute.');
      return;
    }

    setValidationError('');

    let planIdToUse = selectedExistingPlanId;

    if (targetPlanOption === 'new' || !scopedPlans.some((p) => p.id === planIdToUse)) {
      const generatedPlanId = `plan-${Date.now()}`;
      const name = newPlanName.trim() || '3-Way Rotation Plan';
      const newPlan: Plan = { id: generatedPlanId, name, teamId: activeTeamId || undefined };
      onUpdatePlans([...scopedPlans, newPlan]);
      planIdToUse = generatedPlanId;
    }

    const groupIdToUse = editingGroupData?.groupId || `group-3way-${Date.now()}`;

    // Convert preview schedule to Rotation objects
    const newRotations: Rotation[] = previewSchedule.map((item) => ({
      id: `rot-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      planId: planIdToUse,
      teamId: activeTeamId || undefined,
      quarter: item.quarter,
      minute: item.minute,
      type: item.type,
      outId: item.outP.id,
      inId: item.inP.id,
      out: `#${item.outP.number} ${item.outP.name}`,
      inn: `#${item.inP.number} ${item.inP.name}`,
      note: item.note,
      applied: false,
      status: 'scheduled',
      groupId: groupIdToUse,
      groupType: '3-way',
      groupP1Id: p1.id,
      groupP2Id: p2.id,
      groupP3Id: p3.id,
      groupInterval: intervalMinutes,
      outSlot: item.outSlot,
      inSlot: item.inSlot,
    }));

    setIsSavingPlan(true);
    if (editingGroupData?.groupId) {
      // Remove previous group rotations across plans/same plan and replace with updated set
      const otherRotations = rotations.filter((r) => r.groupId !== editingGroupData.groupId);
      onUpdateRotations([...otherRotations, ...newRotations]);
    } else if (replaceExisting) {
      const otherRotations = rotations.filter((r) => r.planId !== planIdToUse);
      onUpdateRotations([...otherRotations, ...newRotations]);
    } else {
      onUpdateRotations([...rotations, ...newRotations]);
    }

    setIsSavingPlan(false);
    setIsPlanSaved(true);
    setTimeout(() => {
      onClose();
      setIsPlanSaved(false);
    }, 350);
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-[2500] flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-2xl border border-[var(--line)] shadow-2xl overflow-hidden my-auto flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center font-black">
              <RefreshCw className="w-5 h-5 animate-spin-slow" />
            </div>
            <div>
              <div className="flex items-center gap-2 mb-0.5">
                <span className="text-[10px] font-extrabold uppercase text-amber-400 bg-slate-800 px-2 py-0.5 rounded-full border border-slate-700">
                  {teamName} Roster
                </span>
              </div>
              <h3 className="font-black text-base tracking-tight text-white flex items-center gap-2">
                <span>{editingGroupData ? 'Edit 3-Way Rotation Group' : '3-Way Set Rotation Generator'}</span>
                <span className="px-2 py-0.5 text-[9px] font-black uppercase bg-amber-500 text-black rounded-md">
                  {intervalMinutes}-Min Cycle
                </span>
              </h3>
              <p className="text-xs text-slate-300 font-medium">
                {editingGroupData
                  ? 'Modify players, cycle interval, or active quarters for this 3-way set'
                  : 'Continuous 3-player rotation between 2 field positions & 1 bench spot'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg transition hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Content */}
        <div className="p-5 space-y-5 overflow-y-auto flex-1 text-xs font-semibold text-gray-700">
          {validationError && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl flex items-center gap-2 font-bold text-xs">
              <ShieldAlert className="w-4 h-4 shrink-0 text-red-600" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Section 1: Player Selection */}
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="text-xs font-black uppercase tracking-wider text-[var(--navy)] flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[var(--blue)]" />
                <span>Select 3 Players for Rotation Group</span>
              </label>
              <button
                type="button"
                onClick={handleAutoPick}
                className="px-2.5 py-1 text-[11px] font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition cursor-pointer flex items-center gap-1 self-start sm:self-auto"
              >
                <Sparkles className="w-3 h-3" />
                <span>Auto-Select First 3</span>
              </button>
            </div>

            {/* Starting Lineup Template Banner */}
            <div className="bg-blue-50/80 border border-blue-200 p-2.5 rounded-xl flex items-center justify-between text-xs text-blue-950 shadow-2xs">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-blue-600 shrink-0" />
                <div>
                  <span className="font-extrabold text-blue-900">Game Day Position Template: </span>
                  <span className="font-semibold text-blue-800">
                    {Object.keys(lineup).length} positions mapped on field
                  </span>
                </div>
              </div>
              <span className="text-[10px] font-black uppercase tracking-wider bg-blue-200/80 text-blue-900 px-2 py-0.5 rounded-md shrink-0">
                Active Lineup
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Player 1 (Player A) */}
              <div>
                <label className="block mb-1 text-[10px] font-black uppercase text-indigo-700">
                  Player A (1st Spot)
                </label>
                <select
                  value={p1Id}
                  onChange={(e) => setP1Id(e.target.value)}
                  className="w-full p-2.5 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                >
                  <option value="">Select Player A</option>
                  {availablePlayers.map((p) => {
                    const pos = getPlayerPosLabel(p.id);
                    return (
                      <option key={`p1-${p.id}`} value={p.id}>
                        #{p.number} {p.name} {pos.isOnField ? `— ${pos.slotKey} (${pos.fullName})` : `— Bench`}
                      </option>
                    );
                  })}
                </select>
                {p1 && p1Pos && (
                  <div className="mt-1.5 p-2 bg-slate-100 border border-slate-200 rounded-lg text-[11px] font-bold text-slate-900 flex items-center justify-between shadow-2xs">
                    <span className="truncate pr-1">
                      📍 {p1Pos.isOnField ? `${p1Pos.slotKey} - ${p1Pos.fullName}` : p1Pos.text}
                    </span>
                    <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded shrink-0 ${p1Pos.isOnField ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-amber-100 text-amber-800 border border-amber-300'}`}>
                      {p1Pos.isOnField ? `Field (${p1Pos.slotKey})` : 'Bench'}
                    </span>
                  </div>
                )}
              </div>

              {/* Player 2 (Player B) */}
              <div>
                <label className="block mb-1 text-[10px] font-black uppercase text-indigo-700">
                  Player B (2nd Spot)
                </label>
                <select
                  value={p2Id}
                  onChange={(e) => setP2Id(e.target.value)}
                  className="w-full p-2.5 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                >
                  <option value="">Select Player B</option>
                  {availablePlayers.map((p) => {
                    const pos = getPlayerPosLabel(p.id);
                    return (
                      <option key={`p2-${p.id}`} value={p.id}>
                        #{p.number} {p.name} {pos.isOnField ? `— ${pos.slotKey} (${pos.fullName})` : `— Bench`}
                      </option>
                    );
                  })}
                </select>
                {p2 && p2Pos && (
                  <div className="mt-1.5 p-2 bg-slate-100 border border-slate-200 rounded-lg text-[11px] font-bold text-slate-900 flex items-center justify-between shadow-2xs">
                    <span className="truncate pr-1">
                      📍 {p2Pos.isOnField ? `${p2Pos.slotKey} - ${p2Pos.fullName}` : p2Pos.text}
                    </span>
                    <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded shrink-0 ${p2Pos.isOnField ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-amber-100 text-amber-800 border border-amber-300'}`}>
                      {p2Pos.isOnField ? `Field (${p2Pos.slotKey})` : 'Bench'}
                    </span>
                  </div>
                )}
              </div>

              {/* Player 3 (Player C) */}
              <div>
                <label className="block mb-1 text-[10px] font-black uppercase text-indigo-700">
                  Player C (3rd Spot)
                </label>
                <select
                  value={p3Id}
                  onChange={(e) => setP3Id(e.target.value)}
                  className="w-full p-2.5 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                >
                  <option value="">Select Player C</option>
                  {availablePlayers.map((p) => {
                    const pos = getPlayerPosLabel(p.id);
                    return (
                      <option key={`p3-${p.id}`} value={p.id}>
                        #{p.number} {p.name} {pos.isOnField ? `— ${pos.slotKey} (${pos.fullName})` : `— Bench`}
                      </option>
                    );
                  })}
                </select>
                {p3 && p3Pos && (
                  <div className="mt-1.5 p-2 bg-slate-100 border border-slate-200 rounded-lg text-[11px] font-bold text-slate-900 flex items-center justify-between shadow-2xs">
                    <span className="truncate pr-1">
                      📍 {p3Pos.isOnField ? `${p3Pos.slotKey} - ${p3Pos.fullName}` : p3Pos.text}
                    </span>
                    <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded shrink-0 ${p3Pos.isOnField ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-amber-100 text-amber-800 border border-amber-300'}`}>
                      {p3Pos.isOnField ? `Field (${p3Pos.slotKey})` : 'Bench'}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {p1 && p2 && p3 && (p1Id === p2Id || p1Id === p3Id || p2Id === p3Id) && (
              <p className="text-[11px] font-bold text-amber-600 bg-amber-50 p-2 rounded-lg border border-amber-200">
                ⚠️ Warning: Please pick 3 different players.
              </p>
            )}

            {/* Clear Rotation Movement Definition Box */}
            {p1 && p2 && p3 && p1Pos && p2Pos && p3Pos && p1Id !== p2Id && p1Id !== p3Id && p2Id !== p3Id && (
              <div className="bg-slate-900 text-white p-4 rounded-xl border border-indigo-500/40 space-y-3 shadow-md">
                <div className="flex items-center justify-between flex-wrap gap-2 border-b border-indigo-500/30 pb-2">
                  <div className="flex items-center gap-2">
                    <RefreshCw className="w-4 h-4 text-amber-400" />
                    <span className="font-black text-xs text-amber-300 uppercase tracking-wide">
                      Rotation Movement Definition
                    </span>
                  </div>
                  <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-indigo-500/30 text-indigo-200 border border-indigo-400/30">
                    Rotates Every {intervalMinutes} Mins
                  </span>
                </div>

                <p className="text-slate-300 text-xs font-semibold">
                  At each <b className="text-amber-300 font-bold">{intervalMinutes}-minute interval</b>, players move in a continuous 3-way rotation:
                </p>

                <div className="space-y-2 text-xs font-medium">
                  <div className="flex items-start gap-2 bg-slate-800/90 p-2.5 rounded-lg border border-slate-700/80">
                    <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-black flex items-center justify-center shrink-0 border border-emerald-500/30">1</span>
                    <div>
                      <b className="text-white font-black">#{p1.number} {p1.name}</b> is moving from{' '}
                      <span className="text-emerald-300 font-bold">{p1Pos.isOnField ? `${p1Pos.slotKey} (${p1Pos.fullName})` : 'Bench'}</span> to{' '}
                      <span className="text-emerald-300 font-bold">{p2Pos.isOnField ? `${p2Pos.slotKey} (${p2Pos.fullName})` : 'Bench'}</span>.
                    </div>
                  </div>

                  <div className="flex items-start gap-2 bg-slate-800/90 p-2.5 rounded-lg border border-slate-700/80">
                    <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-black flex items-center justify-center shrink-0 border border-emerald-500/30">2</span>
                    <div>
                      <b className="text-white font-black">#{p2.number} {p2.name}</b> is moving from{' '}
                      <span className="text-emerald-300 font-bold">{p2Pos.isOnField ? `${p2Pos.slotKey} (${p2Pos.fullName})` : 'Bench'}</span> to{' '}
                      <span className="text-emerald-300 font-bold">{p3Pos.isOnField ? `${p3Pos.slotKey} (${p3Pos.fullName})` : 'Bench'}</span>.
                    </div>
                  </div>

                  <div className="flex items-start gap-2 bg-slate-800/90 p-2.5 rounded-lg border border-slate-700/80">
                    <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-400 text-[10px] font-black flex items-center justify-center shrink-0 border border-amber-500/30">3</span>
                    <div>
                      <b className="text-white font-black">#{p3.number} {p3.name}</b>{' '}
                      <span className="text-slate-400 font-normal">
                        ({p3Pos.isOnField ? `currently on field at ${p3Pos.slotKey}` : 'currently on bench'})
                      </span>{' '}
                      is moving from{' '}
                      <span className="text-amber-300 font-bold">{p3Pos.isOnField ? `${p3Pos.slotKey} (${p3Pos.fullName})` : 'Bench'}</span> to{' '}
                      <span className="text-amber-300 font-bold">{p1Pos.isOnField ? `${p1Pos.slotKey} (${p1Pos.fullName})` : 'Bench'}</span>.
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Section 2: Timing & Quarters Config */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Interval Selection */}
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2">
              <label className="text-[10px] font-black uppercase text-gray-500 tracking-wider flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-blue-600" />
                <span>Rotation Interval (Minutes)</span>
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="1"
                  max="15"
                  value={intervalMinutes}
                  onChange={(e) => setIntervalMinutes(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  className="w-20 p-2 text-center bg-white border border-gray-300 rounded-xl text-sm font-extrabold focus:outline-none"
                />
                <span className="text-xs font-bold text-gray-500">mins</span>
                <div className="flex gap-1 ml-auto">
                  {[3, 4, 5, 6].map((m) => (
                    <button
                      key={`preset-${m}`}
                      type="button"
                      onClick={() => setIntervalMinutes(m)}
                      className={`px-2 py-1 text-[10px] font-black rounded-lg border cursor-pointer ${
                        intervalMinutes === m
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-100'
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Quarter Duration */}
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2">
              <label className="text-[10px] font-black uppercase text-gray-500 tracking-wider">
                Quarter Duration (Minutes)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="10"
                  max="30"
                  value={quarterLength}
                  onChange={(e) => setQuarterLength(Math.max(5, parseInt(e.target.value, 10) || 20))}
                  className="w-20 p-2 text-center bg-white border border-gray-300 rounded-xl text-sm font-extrabold focus:outline-none"
                />
                <span className="text-xs font-bold text-gray-500">mins</span>
                <div className="flex gap-1 ml-auto">
                  {[15, 20, 25].map((qM) => (
                    <button
                      key={`ql-${qM}`}
                      type="button"
                      onClick={() => setQuarterLength(qM)}
                      className={`px-2 py-1 text-[10px] font-black rounded-lg border cursor-pointer ${
                        quarterLength === qM
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-100'
                      }`}
                    >
                      {qM}m
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Section 3: Select Quarters */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-black uppercase text-gray-500 tracking-wider">
              Apply to Quarters
            </label>
            <div className="grid grid-cols-4 gap-2">
              {[1, 2, 3, 4].map((q) => {
                const selected = selectedQuarters.includes(q);
                return (
                  <button
                    key={`q-btn-${q}`}
                    type="button"
                    onClick={() => {
                      if (selected) {
                        if (selectedQuarters.length > 1) {
                          setSelectedQuarters(selectedQuarters.filter((item) => item !== q));
                        }
                      } else {
                        setSelectedQuarters([...selectedQuarters, q].sort());
                      }
                    }}
                    className={`py-2 text-xs font-black rounded-xl border transition cursor-pointer ${
                      selected
                        ? 'bg-[var(--navy)] text-white border-[var(--navy)] shadow-xs'
                        : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    Quarter {q}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 4: Target Plan Destination */}
          <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-3">
            <label className="text-[10px] font-black uppercase text-gray-500 tracking-wider flex items-center gap-1">
              <Layers className="w-3.5 h-3.5 text-blue-600" />
              <span>Rotation Plan Destination</span>
            </label>

            <div className="flex gap-3">
              <label className="flex items-center gap-2 cursor-pointer font-bold text-xs text-gray-800">
                <input
                  type="radio"
                  name="planOpt"
                  checked={targetPlanOption === 'current'}
                  onChange={() => setTargetPlanOption('current')}
                  className="accent-blue-600 cursor-pointer"
                />
                <span>Add to Existing Plan</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer font-bold text-xs text-gray-800">
                <input
                  type="radio"
                  name="planOpt"
                  checked={targetPlanOption === 'new'}
                  onChange={() => setTargetPlanOption('new')}
                  className="accent-blue-600 cursor-pointer"
                />
                <span>Create New Plan</span>
              </label>
            </div>

            {targetPlanOption === 'current' ? (
              <div className="space-y-2">
                <select
                  value={selectedExistingPlanId}
                  onChange={(e) => setSelectedExistingPlanId(e.target.value)}
                  className="w-full p-2.5 bg-white border border-gray-300 rounded-xl text-xs font-bold text-gray-900 focus:outline-none cursor-pointer"
                >
                  {scopedPlans.map((p) => (
                    <option key={`target-p-${p.id}`} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-2 text-[11px] font-semibold text-gray-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={replaceExisting}
                    onChange={(e) => setReplaceExisting(e.target.checked)}
                    className="accent-blue-600 cursor-pointer"
                  />
                  <span>Clear previous rotations in this plan before adding new 3-way cycle</span>
                </label>
              </div>
            ) : (
              <div>
                <input
                  type="text"
                  value={newPlanName}
                  onChange={(e) => setNewPlanName(e.target.value)}
                  placeholder="Plan name..."
                  className="w-full p-2.5 bg-white border border-gray-300 rounded-xl text-xs font-bold text-gray-900 focus:outline-none"
                />
              </div>
            )}
          </div>

          {/* Section 5: Step-by-Step Preview Schedule */}
          {p1 && p2 && p3 && previewSchedule.length > 0 && (
            <div className="space-y-2 border-t border-gray-100 pt-3">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-black uppercase text-gray-500 tracking-wider">
                  Timeline Preview ({previewSchedule.length} Swaps Across {selectedQuarters.length} Quarters)
                </label>
                <span className="text-[10px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full">
                  Every {intervalMinutes} Mins
                </span>
              </div>

              <div className="max-h-40 overflow-y-auto space-y-1.5 p-2 bg-slate-900 rounded-xl border border-slate-800">
                {previewSchedule.slice(0, 8).map((item, idx) => (
                  <div
                    key={`prev-${idx}`}
                    className="flex items-center justify-between bg-slate-800/90 px-3 py-1.5 rounded-lg text-[11px] font-bold border border-slate-700 text-slate-200"
                  >
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 bg-amber-400 text-slate-950 font-black rounded text-[9px]">
                        Q{item.quarter} {item.minute}m
                      </span>
                      <span className="text-red-300 font-extrabold flex items-center gap-1">
                        <span className="text-[9px]">↓</span> #{item.outP.number} {item.outP.name}
                      </span>
                      <ArrowRight className="w-3 h-3 text-slate-500" />
                      <span className="text-emerald-300 font-extrabold flex items-center gap-1">
                        <span className="text-[9px]">↑</span> #{item.inP.number} {item.inP.name}
                      </span>
                    </div>
                    <span className="text-[9px] text-slate-400 hidden sm:inline">Bench Interchange</span>
                  </div>
                ))}
                {previewSchedule.length > 8 && (
                  <p className="text-[10px] text-center text-slate-400 font-semibold py-1">
                    + {previewSchedule.length - 8} more scheduled interchanges
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
          <p className="text-[10px] font-bold text-slate-500">
            {p1 && p2 && p3
              ? `Rotating #${p1.number}, #${p2.number}, and #${p3.number}`
              : 'Select 3 players to preview cycle'}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-gray-600 hover:bg-gray-200 rounded-xl transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleGenerate}
              disabled={isSavingPlan}
              className={`px-5 py-2 text-xs font-black rounded-xl transition shadow-sm flex items-center gap-1.5 cursor-pointer ${
                isPlanSaved
                  ? 'bg-emerald-600 text-white'
                  : 'bg-amber-500 hover:bg-amber-600 text-slate-950'
              }`}
            >
              <RefreshCw className={`w-4 h-4 ${isSavingPlan ? 'animate-spin' : ''}`} />
              <span>{isSavingPlan ? 'Saving Schedule...' : isPlanSaved ? 'Saved! ✓' : 'Generate 3-Way Plan'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
