import React, { useEffect, useMemo, useState } from 'react';
import { Eye, Pause, Play, RotateCcw } from 'lucide-react';
import type { AflSpeedDrillSpec } from '../data/aflSpeedDrills';

interface SpeedDrillAnimationProps {
  drill: AflSpeedDrillSpec;
}

interface Pt {
  x: number;
  y: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutQuad(t: number): number {
  const x = clamp01(t);
  return 1 - (1 - x) * (1 - x);
}

function easeInQuad(t: number): number {
  const x = clamp01(t);
  return x * x;
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function quadBezier(p0: Pt, p1: Pt, p2: Pt, t: number): Pt {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
  };
}

function renderCone(x: number, y: number, key: string, color = '#F97316') {
  return (
    <g key={key}>
      <ellipse cx={x} cy={y + 8} rx={9} ry={3.2} fill="rgba(0,0,0,0.45)" />
      <polygon points={`${x - 7},${y + 7} ${x},${y - 9} ${x + 7},${y + 7}`} fill={color} stroke="#0F172A" strokeWidth={1.2} />
      <line x1={x - 3} y1={y - 1} x2={x + 3} y2={y - 1} stroke="#FDE68A" strokeWidth={1.8} strokeLinecap="round" />
    </g>
  );
}

function renderGate(x: number, yTop: number, yBot: number, label: string, active: boolean, key: string) {
  return (
    <g key={key}>
      <line
        x1={x}
        y1={yTop}
        x2={x}
        y2={yBot}
        stroke={active ? '#34D399' : 'rgba(148,163,184,0.38)'}
        strokeWidth={active ? 2.5 : 1.5}
        strokeDasharray={active ? '0' : '5 4'}
      />
      <circle cx={x} cy={yTop} r={5.5} fill={active ? '#34D399' : '#334155'} stroke="#0F172A" strokeWidth={1.5} />
      <circle cx={x} cy={yBot} r={5.5} fill={active ? '#34D399' : '#334155'} stroke="#0F172A" strokeWidth={1.5} />
      <text
        x={x}
        y={yTop - 10}
        textAnchor="middle"
        fill={active ? '#6EE7B7' : '#94A3B8'}
        fontSize={10}
        fontWeight={800}
        fontFamily="monospace"
      >
        {label}
      </text>
    </g>
  );
}

function renderRunnerToken(
  pos: Pt,
  opts: {
    label: string;
    color: string;
    ringColor: string;
    stridePhase: number; // radians
    leaningForward?: number; // -15..25 deg
    speedRatio?: number; // 0..1
    key?: string;
  }
) {
  const { label, color, ringColor, stridePhase, leaningForward = 0, speedRatio = 0.8, key } = opts;
  const armSwing = Math.sin(stridePhase) * (6 + speedRatio * 6);
  const legSwing = Math.sin(stridePhase) * (7 + speedRatio * 7);
  const haloR = 19 + Math.abs(Math.sin(stridePhase)) * 5 * speedRatio;

  return (
    <g key={key} transform={`translate(${pos.x}, ${pos.y})`}>
      {/* Dynamic Sprint Energy Halo */}
      <circle
        r={haloR}
        fill="none"
        stroke={ringColor}
        strokeWidth={1.8}
        strokeOpacity={0.25 + speedRatio * 0.45}
      />

      {/* Stride motion blur lines behind runner */}
      {speedRatio > 0.35 && (
        <g opacity={0.35 + speedRatio * 0.4}>
          <line x1={-28} y1={-4} x2={-17} y2={-4} stroke={ringColor} strokeWidth={2} strokeLinecap="round" />
          <line x1={-34} y1={2} x2={-19} y2={2} stroke={ringColor} strokeWidth={1.6} strokeLinecap="round" />
          <line x1={-24} y1={7} x2={-16} y2={7} stroke={ringColor} strokeWidth={1.4} strokeLinecap="round" />
        </g>
      )}

      {/* Animated Legs & Arms silhouette inside token frame */}
      <g transform={`rotate(${leaningForward})`}>
        <line x1={-3} y1={8} x2={-3 - legSwing} y2={16} stroke={ringColor} strokeWidth={3} strokeLinecap="round" />
        <line x1={3} y1={8} x2={3 + legSwing} y2={16} stroke="#E2E8F0" strokeWidth={3} strokeLinecap="round" />
        <line x1={-9} y1={-2} x2={-13 + armSwing * 0.6} y2={5} stroke="#CBD5E1" strokeWidth={2.5} strokeLinecap="round" />
        <line x1={9} y1={-2} x2={13 - armSwing * 0.6} y2={5} stroke={ringColor} strokeWidth={2.5} strokeLinecap="round" />
      </g>

      {/* Player Token Body */}
      <circle r={13.5} fill={color} stroke="#0F172A" strokeWidth={2.4} />
      <circle r={13.5} fill="none" stroke="#FFFFFF" strokeWidth={1.2} strokeOpacity={0.6} />
      <text
        x={0}
        y={4}
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize={10.5}
        fontWeight={900}
        fontFamily="monospace"
      >
        {label}
      </text>
    </g>
  );
}

export default function SpeedDrillAnimation({ drill }: SpeedDrillAnimationProps) {
  const prefersReducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    []
  );

  const [isPlaying, setIsPlaying] = useState<boolean>(() => !prefersReducedMotion);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1);
  const [showVectors, setShowVectors] = useState<boolean>(true);
  const [progress, setProgress] = useState<number>(0);

  // Reset cleanly whenever switching drill
  useEffect(() => {
    setProgress(0);
    if (!prefersReducedMotion) setIsPlaying(true);
  }, [drill.id, prefersReducedMotion]);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();
    const cycleMs = 4600;

    const tick = (now: number) => {
      const dt = Math.min(80, now - lastTs);
      lastTs = now;
      setProgress((prev) => (prev + (dt * speedMultiplier) / cycleMs) % 1);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, speedMultiplier]);

  const activePhase = useMemo(() => {
    return (
      drill.phases.find((p) => progress >= p.range[0] && progress <= p.range[1]) ||
      drill.phases[0]
    );
  }, [drill.phases, progress]);

  const stridePhase = progress * Math.PI * 18;

  // Render tailored SVG drill choreography per drill type
  const renderChoreography = () => {
    switch (drill.animationKind) {
      case 'falling_start': {
        // 0..0.22 lean build, 0.22..1.0 explosive acceleration x: 105 -> 555
        const runT = progress < 0.22 ? 0 : easeInQuad((progress - 0.22) / 0.78);
        const runnerX = lerp(105, 555, runT);
        const runnerX2 = lerp(105, 535, clamp01(runT * 0.96));
        const lean = progress < 0.22 ? lerp(4, 24, progress / 0.22) : lerp(24, 6, runT);
        const speedRatio = progress < 0.22 ? 0.15 : lerp(0.5, 1, runT);
        const passed10 = runnerX >= 330;
        const passed20 = runnerX >= 540;

        return (
          <g>
            {/* Lanes */}
            <rect x={85} y={100} width={480} height={70} rx={8} fill="rgba(16,185,129,0.06)" stroke="rgba(52,211,153,0.22)" />
            <rect x={85} y={190} width={480} height={70} rx={8} fill="rgba(56,189,248,0.06)" stroke="rgba(56,189,248,0.22)" />
            {renderGate(105, 92, 268, '0m START', true, 'fs-g0')}
            {renderGate(330, 92, 268, '10m SPLIT', passed10, 'fs-g10')}
            {renderGate(540, 92, 268, '20m GATE', passed20, 'fs-g20')}

            {showVectors && (
              <g>
                <line x1={120} y1={135} x2={540} y2={135} stroke="#34D399" strokeWidth={2.5} strokeDasharray="7 5" markerEnd="url(#spdArrowEmerald)" />
                <line x1={120} y1={225} x2={540} y2={225} stroke="#38BDF8" strokeWidth={2.5} strokeDasharray="7 5" markerEnd="url(#spdArrowSky)" />
                <text x={215} y={120} fill="#6EE7B7" fontSize={10} fontWeight={700} fontFamily="monospace">
                  45° SHIN DRIVE
                </text>
              </g>
            )}

            {renderRunnerToken({ x: runnerX, y: 135 }, { label: 'A1', color: '#059669', ringColor: '#34D399', stridePhase, leaningForward: lean, speedRatio, key: 'fs-a1' })}
            {renderRunnerToken({ x: runnerX2, y: 225 }, { label: 'A2', color: '#0284C7', ringColor: '#38BDF8', stridePhase: stridePhase + 1.2, leaningForward: lean, speedRatio, key: 'fs-a2' })}
          </g>
        );
      }

      case 'flying_20': {
        // 0..0.44 build up (90 -> 285), 0.44..0.80 fly zone (285 -> 500), 0.80..1.0 decel (500 -> 575)
        let x = 90;
        let speedRatio = 0.4;
        if (progress < 0.44) {
          const t = easeInQuad(progress / 0.44);
          x = lerp(90, 285, t);
          speedRatio = lerp(0.3, 0.85, progress / 0.44);
        } else if (progress < 0.8) {
          const t = (progress - 0.44) / 0.36;
          x = lerp(285, 500, t);
          speedRatio = 1;
        } else {
          const t = easeOutQuad((progress - 0.8) / 0.2);
          x = lerp(500, 575, t);
          speedRatio = lerp(0.9, 0.25, t);
        }
        const inFly = x >= 285 && x <= 500;

        return (
          <g>
            <rect x={90} y={118} width={195} height={116} rx={8} fill="rgba(245,158,11,0.08)" stroke="rgba(245,158,11,0.3)" />
            <text x={187} y={142} textAnchor="middle" fill="#FCD34D" fontSize={10} fontWeight={800} fontFamily="monospace">
              20M BUILD-UP (85%)
            </text>

            <rect
              x={285}
              y={118}
              width={215}
              height={116}
              rx={8}
              fill={inFly ? 'rgba(16,185,129,0.18)' : 'rgba(16,185,129,0.08)'}
              stroke="#34D399"
              strokeWidth={inFly ? 2.4 : 1.3}
            />
            <text x={392} y={142} textAnchor="middle" fill="#6EE7B7" fontSize={10} fontWeight={800} fontFamily="monospace">
              20M FLY ZONE (100% MAX)
            </text>

            <rect x={500} y={118} width={85} height={116} rx={8} fill="rgba(148,163,184,0.06)" stroke="rgba(148,163,184,0.25)" />
            <text x={542} y={142} textAnchor="middle" fill="#94A3B8" fontSize={9.5} fontWeight={700} fontFamily="monospace">
              DECEL
            </text>

            {renderGate(90, 114, 240, '0m', true, 'fl-0')}
            {renderGate(285, 114, 240, '20m IN', x >= 285, 'fl-20')}
            {renderGate(500, 114, 240, '40m OUT', x >= 500, 'fl-40')}

            {showVectors && (
              <g>
                <line x1={96} y1={180} x2={280} y2={180} stroke="#FBBF24" strokeWidth={2.5} strokeDasharray="6 4" />
                <line x1={285} y1={180} x2={495} y2={180} stroke="#34D399" strokeWidth={3.5} markerEnd="url(#spdArrowEmerald)" />
              </g>
            )}

            {renderRunnerToken({ x, y: 180 }, { label: 'W', color: inFly ? '#059669' : '#D97706', ringColor: inFly ? '#34D399' : '#FBBF24', stridePhase, leaningForward: inFly ? 4 : 14, speedRatio, key: 'fl-run' })}
          </g>
        );
      }

      case 'curved_wing_arc': {
        const p0 = { x: 105, y: 262 };
        const p1 = { x: 315, y: 65 };
        const p2 = { x: 545, y: 122 };
        const t = easeInOutCubic(progress);
        const pos = quadBezier(p0, p1, p2, t);
        const ballStart = { x: 515, y: 255 };
        const ballT = clamp01((progress - 0.55) / 0.35);
        const ballPos = {
          x: lerp(ballStart.x, p2.x - 10, ballT),
          y: lerp(ballStart.y, p2.y + 5, ballT) - Math.sin(ballT * Math.PI) * 34,
        };

        return (
          <g>
            {/* Outer Oval Boundary Arc */}
            <path d="M 65 290 Q 320 25 595 100" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth={2} strokeDasharray="8 6" />
            <text x={320} y={56} textAnchor="middle" fill="#94A3B8" fontSize={10} fontWeight={800} fontFamily="monospace">
              BOUNDARY WING ARC (40M LEAD)
            </text>

            <path d={`M ${p0.x} ${p0.y} Q ${p1.x} ${p1.y} ${p2.x} ${p2.y}`} fill="none" stroke="#34D399" strokeWidth={3} strokeDasharray="8 5" markerEnd="url(#spdArrowEmerald)" />

            {[0.15, 0.4, 0.65, 0.9].map((ct, idx) => {
              const cp = quadBezier(p0, p1, p2, ct);
              return renderCone(cp.x, cp.y + 18, `arc-c-${idx}`);
            })}

            {showVectors && (
              <path
                d={`M ${ballStart.x} ${ballStart.y} L ${p2.x - 8} ${p2.y + 8}`}
                fill="none"
                stroke="#FBBF24"
                strokeWidth={2}
                strokeDasharray="5 4"
                markerEnd="url(#spdArrowAmber)"
              />
            )}

            {/* Kicker Coach */}
            <circle cx={ballStart.x} cy={ballStart.y} r={12} fill="#334155" stroke="#94A3B8" strokeWidth={2} />
            <text x={ballStart.x} y={ballStart.y + 4} textAnchor="middle" fill="#F8FAFC" fontSize={10} fontWeight={800} fontFamily="monospace">
              C
            </text>

            {/* Lead Runner */}
            {renderRunnerToken(pos, { label: 'W', color: '#059669', ringColor: '#34D399', stridePhase, leaningForward: -10, speedRatio: 0.95, key: 'arc-w' })}

            {/* Sherrin Pass */}
            <ellipse cx={ballPos.x} cy={ballPos.y} rx={8} ry={5} fill="#D97706" stroke="#FEF3C7" strokeWidth={1.3} />
          </g>
        );
      }

      case 'partner_chase': {
        // Attacker starts 10m ahead (215), Chaser reacts at 0.14 from 105
        const attT = progress < 0.08 ? 0 : easeOutQuad((progress - 0.08) / 0.92);
        const chaserT = progress < 0.18 ? 0 : easeOutQuad((progress - 0.18) / 0.82);
        const attX = lerp(225, 555, attT);
        const chaserX = lerp(100, 520, chaserT);

        return (
          <g>
            <rect x={85} y={115} width={485} height={130} rx={10} fill="rgba(255,255,255,0.03)" stroke="rgba(148,163,184,0.22)" />
            {renderGate(100, 108, 250, 'CHASER 0m', true, 'pc-0')}
            {renderGate(225, 108, 250, 'LEAD +10m', progress >= 0.08, 'pc-10')}
            {renderGate(545, 108, 250, '35m FINISH', attX >= 545, 'pc-35')}

            {showVectors && (
              <g>
                <line x1={225} y1={155} x2={545} y2={155} stroke="#34D399" strokeWidth={2.4} strokeDasharray="7 5" markerEnd="url(#spdArrowEmerald)" />
                <line x1={100} y1={205} x2={530} y2={205} stroke="#F59E0B" strokeWidth={2.4} strokeDasharray="7 5" markerEnd="url(#spdArrowAmber)" />
                <text x={162} y={102} textAnchor="middle" fill="#FCD34D" fontSize={9.5} fontWeight={800} fontFamily="monospace">
                  10M GAP
                </text>
              </g>
            )}

            {renderRunnerToken({ x: attX, y: 155 }, { label: 'FWD', color: '#059669', ringColor: '#34D399', stridePhase, leaningForward: 10, speedRatio: 0.95, key: 'pc-att' })}
            {renderRunnerToken({ x: chaserX, y: 205 }, { label: 'DEF', color: '#D97706', ringColor: '#FBBF24', stridePhase: stridePhase + 0.9, leaningForward: 14, speedRatio: 1, key: 'pc-def' })}
          </g>
        );
      }

      case 'pivot_180_shuttle': {
        // 0..0.40 out (110 -> 510), 0.40..0.55 low plant pause, 0.55..1.0 return (510 -> 110)
        let pos: Pt;
        let lean = 14;
        let isPlant = false;
        if (progress < 0.4) {
          const t = easeInOutCubic(progress / 0.4);
          pos = { x: lerp(115, 515, t), y: 152 };
        } else if (progress < 0.56) {
          isPlant = true;
          const pt = (progress - 0.4) / 0.16;
          pos = { x: 515, y: lerp(152, 206, pt) };
          lean = 0;
        } else {
          const t = easeInQuad((progress - 0.56) / 0.44);
          pos = { x: lerp(515, 115, t), y: 206 };
          lean = -16;
        }

        return (
          <g>
            {renderGate(115, 108, 250, 'START / FINISH', true, 'pv-0')}
            {renderGate(515, 108, 250, '15m PIVOT LINE', isPlant, 'pv-15')}

            {renderCone(515, 178, 'pv-turn-c')}

            {showVectors && (
              <g>
                <line x1={130} y1={152} x2={505} y2={152} stroke="#38BDF8" strokeWidth={2.5} strokeDasharray="7 5" markerEnd="url(#spdArrowSky)" />
                <line x1={505} y1={206} x2={130} y2={206} stroke="#34D399" strokeWidth={2.8} strokeDasharray="7 5" markerEnd="url(#spdArrowEmerald)" />
              </g>
            )}

            {isPlant && (
              <g transform="translate(515, 179)">
                <circle r={30} fill="rgba(251,191,36,0.16)" stroke="#FBBF24" strokeWidth={2} strokeDasharray="4 3" />
                <text x={38} y={4} fill="#FCD34D" fontSize={10} fontWeight={800} fontFamily="monospace">
                  180° PLANT
                </text>
              </g>
            )}

            {renderRunnerToken(pos, { label: 'A', color: progress >= 0.56 ? '#059669' : '#0284C7', ringColor: progress >= 0.56 ? '#34D399' : '#38BDF8', stridePhase, leaningForward: lean, speedRatio: isPlant ? 0.2 : 0.95, key: 'pv-run' })}
          </g>
        );
      }

      case 't_drill_box': {
        // Vertical 10m (120,180 -> 390,180), Up 5m (390,180 -> 390,78), Cross 10m (390,78 -> 390,282), Back mid (390,282 -> 390,180), Return (390,180 -> 120,180)
        let pos: Pt;
        if (progress < 0.24) {
          const t = easeInOutCubic(progress / 0.24);
          pos = { x: lerp(120, 395, t), y: 180 };
        } else if (progress < 0.4) {
          const t = easeInOutCubic((progress - 0.24) / 0.16);
          pos = { x: 395, y: lerp(180, 78, t) };
        } else if (progress < 0.66) {
          const t = easeInOutCubic((progress - 0.4) / 0.26);
          pos = { x: lerp(395, 395, t), y: lerp(78, 282, t) };
        } else if (progress < 0.82) {
          const t = easeInOutCubic((progress - 0.66) / 0.16);
          pos = { x: 395, y: lerp(282, 180, t) };
        } else {
          const t = easeInOutCubic((progress - 0.82) / 0.18);
          pos = { x: lerp(395, 120, t), y: 180 };
        }

        return (
          <g>
            {/* T-Path */}
            <line x1={120} y1={180} x2={395} y2={180} stroke="#38BDF8" strokeWidth={2.6} strokeDasharray="7 5" />
            <line x1={395} y1={78} x2={395} y2={282} stroke="#34D399" strokeWidth={3} strokeDasharray="7 5" />

            {renderCone(120, 180, 'td-1')}
            {renderCone(395, 180, 'td-2')}
            {renderCone(395, 78, 'td-3')}
            {renderCone(395, 282, 'td-4')}

            <text x={255} y={165} textAnchor="middle" fill="#7DD3FC" fontSize={10} fontWeight={800} fontFamily="monospace">
              10M VERTICAL SPRINT
            </text>
            <text x={465} y={84} fill="#6EE7B7" fontSize={10} fontWeight={800} fontFamily="monospace">
              5M LEFT CUT
            </text>
            <text x={465} y={286} fill="#6EE7B7" fontSize={10} fontWeight={800} fontFamily="monospace">
              5M RIGHT CUT
            </text>

            {renderRunnerToken(pos, { label: 'A', color: '#059669', ringColor: '#34D399', stridePhase, leaningForward: 8, speedRatio: 0.9, key: 'td-run' })}
          </g>
        );
      }

      case 'reactive_gate_break': {
        // 0..0.38 approach (105 -> 270), 0.38..0.50 coach flashes signal, 0.50..1.0 cut up to (525, 88)
        let pos: Pt;
        const signalActive = progress >= 0.36;
        if (progress < 0.38) {
          const t = easeInOutCubic(progress / 0.38);
          pos = { x: lerp(105, 270, t), y: 180 };
        } else if (progress < 0.5) {
          pos = { x: 270, y: 180 };
        } else {
          const t = easeInQuad((progress - 0.5) / 0.5);
          pos = { x: lerp(270, 525, t), y: lerp(180, 90, t) };
        }

        return (
          <g>
            {renderCone(105, 180, 'rg-start')}
            {renderCone(270, 180, 'rg-dec')}
            {renderGate(525, 58, 122, 'GATE A (LIVE)', signalActive, 'rg-ga')}
            {renderGate(525, 238, 302, 'GATE B', false, 'rg-gb')}

            <line x1={115} y1={180} x2={265} y2={180} stroke="#FBBF24" strokeWidth={2.5} strokeDasharray="6 4" />
            <line x1={275} y1={174} x2={518} y2={92} stroke="#34D399" strokeWidth={3} strokeDasharray={signalActive ? '0' : '7 5'} markerEnd="url(#spdArrowEmerald)" />
            <line x1={275} y1={186} x2={518} y2={268} stroke="rgba(148,163,184,0.35)" strokeWidth={2} strokeDasharray="7 5" />

            {/* Coach Trigger Beacon */}
            <g transform="translate(565, 180)">
              <circle r={18} fill={signalActive ? 'rgba(52,211,153,0.22)' : '#1E293B'} stroke={signalActive ? '#34D399' : '#64748B'} strokeWidth={2} />
              <text x={0} y={4} textAnchor="middle" fill="#FFFFFF" fontSize={10} fontWeight={800} fontFamily="monospace">
                C
              </text>
              <text x={0} y={32} textAnchor="middle" fill={signalActive ? '#6EE7B7' : '#94A3B8'} fontSize={9.5} fontWeight={800} fontFamily="monospace">
                {signalActive ? 'GO LEFT!' : 'WATCH CUE'}
              </text>
            </g>

            {renderRunnerToken(pos, { label: 'A', color: '#059669', ringColor: signalActive ? '#34D399' : '#FBBF24', stridePhase, leaningForward: 10, speedRatio: progress < 0.5 ? 0.6 : 1, key: 'rg-run' })}
          </g>
        );
      }

      case 'plyo_bound_sprint': {
        // 3 bounds across 95 -> 305 (progress 0..0.54), then sprint 305 -> 565 (0.54..1.0)
        let pos: Pt;
        if (progress < 0.54) {
          const bt = progress / 0.54; // 0..1 across 3 hops
          const hopIdx = Math.min(2, Math.floor(bt * 3));
          const localT = bt * 3 - hopIdx;
          const xStart = 95 + hopIdx * 70;
          const xEnd = xStart + 70;
          pos = {
            x: lerp(xStart, xEnd, localT),
            y: 206 - Math.sin(localT * Math.PI) * 52,
          };
        } else {
          const st = easeInQuad((progress - 0.54) / 0.46);
          pos = { x: lerp(305, 565, st), y: 206 };
        }

        return (
          <g>
            {/* Floor Line */}
            <line x1={80} y1={224} x2={580} y2={224} stroke="#334155" strokeWidth={2} />

            {/* 3 Elastic Bound Arcs */}
            {[0, 1, 2].map((i) => {
              const x1 = 95 + i * 70;
              const x2 = x1 + 70;
              return (
                <g key={`pb-arc-${i}`}>
                  <path
                    d={`M ${x1} 206 Q ${(x1 + x2) / 2} 122 ${x2} 206`}
                    fill="none"
                    stroke="#FBBF24"
                    strokeWidth={2.2}
                    strokeDasharray="5 4"
                  />
                  {renderCone(x1, 218, `pb-c-${i}`)}
                </g>
              );
            })}
            {renderCone(305, 218, 'pb-c-3')}
            {renderGate(565, 118, 224, '30m SPRINT', progress > 0.92, 'pb-g30')}

            <line x1={305} y1={206} x2={558} y2={206} stroke="#34D399" strokeWidth={3} markerEnd="url(#spdArrowEmerald)" />

            <text x={200} y={108} textAnchor="middle" fill="#FCD34D" fontSize={10} fontWeight={800} fontFamily="monospace">
              3x ELASTIC BOUNDS
            </text>
            <text x={435} y={182} textAnchor="middle" fill="#6EE7B7" fontSize={10} fontWeight={800} fontFamily="monospace">
              20M MAX SPRINT
            </text>

            {renderRunnerToken(pos, { label: 'A', color: progress < 0.54 ? '#D97706' : '#059669', ringColor: progress < 0.54 ? '#FBBF24' : '#34D399', stridePhase, leaningForward: 14, speedRatio: 0.95, key: 'pb-run' })}
          </g>
        );
      }

      case 'sled_drive_release': {
        // 0..0.48 partner/sled drive 145 -> 305, 0.48 release tether, 0.48..1.0 free burst 305 -> 565
        const isResisted = progress < 0.48;
        let runnerX: number;
        let partnerX: number;
        if (isResisted) {
          const t = easeInOutCubic(progress / 0.48);
          runnerX = lerp(165, 305, t);
          partnerX = runnerX - 54;
        } else {
          const t = easeInQuad((progress - 0.48) / 0.52);
          runnerX = lerp(305, 565, t);
          partnerX = 251;
        }

        return (
          <g>
            <rect x={95} y={120} width={210} height={116} rx={8} fill="rgba(245,158,11,0.08)" stroke="rgba(245,158,11,0.3)" />
            <text x={200} y={142} textAnchor="middle" fill="#FCD34D" fontSize={10} fontWeight={800} fontFamily="monospace">
              RESISTED DRIVE (10M)
            </text>
            <rect x={305} y={120} width={265} height={116} rx={8} fill="rgba(16,185,129,0.08)" stroke="rgba(52,211,153,0.35)" />
            <text x={438} y={142} textAnchor="middle" fill="#6EE7B7" fontSize={10} fontWeight={800} fontFamily="monospace">
              FREE OVERSPEED (15M)
            </text>

            {renderGate(305, 114, 244, 'RELEASE', !isResisted, 'sl-rel')}
            {renderGate(560, 114, 244, '25m FINISH', runnerX >= 550, 'sl-end')}

            {/* Tether line when resisted */}
            {isResisted && (
              <line x1={partnerX + 12} y1={182} x2={runnerX - 12} y2={182} stroke="#FBBF24" strokeWidth={3} strokeDasharray="3 3" />
            )}

            {/* Anchor partner */}
            {renderRunnerToken({ x: partnerX, y: 182 }, { label: 'P', color: '#475569', ringColor: '#94A3B8', stridePhase: isResisted ? stridePhase : 0, leaningForward: isResisted ? -8 : 0, speedRatio: isResisted ? 0.35 : 0, key: 'sl-part' })}

            {/* Sprinter */}
            {renderRunnerToken({ x: runnerX, y: 182 }, { label: 'A', color: isResisted ? '#D97706' : '#059669', ringColor: isResisted ? '#FBBF24' : '#34D399', stridePhase, leaningForward: isResisted ? 24 : 10, speedRatio: isResisted ? 0.65 : 1, key: 'sl-run' })}
          </g>
        );
      }

      case 'stoppage_repeat_burst': {
        // 0..0.24 curve pickup inside stoppage circle (115,215 -> 205,180), 0.24..0.78 burst exit to 555,120, 0.78..1.0 loop recovery
        let pos: Pt;
        const ballPicked = progress >= 0.2;
        if (progress < 0.24) {
          const t = easeInOutCubic(progress / 0.24);
          pos = { x: lerp(115, 205, t), y: lerp(218, 178, t) };
        } else if (progress < 0.78) {
          const t = easeInQuad((progress - 0.24) / 0.54);
          pos = quadBezier({ x: 205, y: 178 }, { x: 375, y: 158 }, { x: 550, y: 118 }, t);
        } else {
          const t = easeOutQuad((progress - 0.78) / 0.22);
          pos = { x: lerp(550, 115, t), y: lerp(118, 218, t) };
        }

        return (
          <g>
            {/* Stoppage Contest Circle */}
            <circle cx={195} cy={182} r={54} fill="rgba(251,191,36,0.09)" stroke="#FBBF24" strokeWidth={2} strokeDasharray="6 4" />
            <text x={195} y={118} textAnchor="middle" fill="#FCD34D" fontSize={10} fontWeight={800} fontFamily="monospace">
              STOPPAGE ZONE
            </text>

            {/* 50m Arc Exit Line */}
            <path d="M 520 58 Q 570 180 515 292" fill="none" stroke="#34D399" strokeWidth={2.5} strokeDasharray="8 6" />
            <text x={552} y={76} textAnchor="middle" fill="#6EE7B7" fontSize={10} fontWeight={800} fontFamily="monospace">
              50M ARC
            </text>

            <path d="M 205 178 Q 375 158 545 119" fill="none" stroke="#34D399" strokeWidth={3} strokeDasharray="7 5" markerEnd="url(#spdArrowEmerald)" />
            <path d="M 545 128 L 125 224" fill="none" stroke="rgba(148,163,184,0.35)" strokeWidth={1.8} strokeDasharray="4 5" />

            {/* Ball inside stoppage until gathered */}
            {!ballPicked ? (
              <ellipse cx={205} cy={178} rx={9} ry={5.5} fill="#D97706" stroke="#FEF3C7" strokeWidth={1.4} />
            ) : (
              <ellipse cx={pos.x + 12} cy={pos.y - 8} rx={7} ry={4.2} fill="#D97706" stroke="#FEF3C7" strokeWidth={1.2} />
            )}

            {renderRunnerToken(pos, { label: 'M', color: progress < 0.78 ? '#059669' : '#475569', ringColor: progress < 0.78 ? '#34D399' : '#94A3B8', stridePhase, leaningForward: progress < 0.78 ? 14 : 0, speedRatio: progress < 0.78 ? 1 : 0.45, key: 'st-run' })}
          </g>
        );
      }
    }
  };

  return (
    <div className="bg-[#0B1324] rounded-2xl border border-slate-800 overflow-hidden">
      {/* Header Bar */}
      <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-mono tabular-nums font-bold text-emerald-400 whitespace-nowrap">
            {String(drill.number).padStart(2, '0')} · {drill.distanceLabel}
          </span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="text-xs font-bold text-slate-200 truncate">
            {activePhase?.label || drill.shortTitle}
          </span>
        </div>
        <span className="text-xs font-mono tabular-nums text-amber-300 font-semibold truncate">
          {activePhase?.cue}
        </span>
      </div>

      {/* Animated SVG Canvas */}
      <div className="relative w-full aspect-[16/9] min-h-[250px] max-h-[380px] select-none">
        <svg
          viewBox="0 0 640 340"
          className="w-full h-full block"
          role="img"
          aria-label={`${drill.title} animated field drill`}
        >
          <defs>
            <pattern id={`spdGrid-${drill.id}`} width="24" height="24" patternUnits="userSpaceOnUse">
              <path d="M 24 0 L 0 0 0 24" fill="none" stroke="rgba(148,163,184,0.08)" strokeWidth="1" />
            </pattern>
            <marker id="spdArrowEmerald" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L7,3 L0,6 Z" fill="#34D399" />
            </marker>
            <marker id="spdArrowAmber" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L7,3 L0,6 Z" fill="#FBBF24" />
            </marker>
            <marker id="spdArrowSky" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L7,3 L0,6 Z" fill="#38BDF8" />
            </marker>
          </defs>

          <rect width="640" height="340" fill="#0B1324" />
          <rect width="640" height="340" fill={`url(#spdGrid-${drill.id})`} />

          {/* Faint Turf Yard Lines */}
          {[140, 260, 380, 500].map((lx) => (
            <line key={lx} x1={lx} y1={28} x2={lx} y2={312} stroke="rgba(148,163,184,0.06)" strokeWidth={1} />
          ))}

          {renderChoreography()}
        </svg>
      </div>

      {/* Phase Scrubber & Playback Controls */}
      <div className="px-4 py-3 bg-slate-900 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {drill.phases.map((phase, idx) => {
            const isPhaseActive = progress >= phase.range[0] && progress <= phase.range[1];
            return (
              <button
                key={phase.label}
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setProgress((phase.range[0] + phase.range[1]) / 2);
                }}
                className={`min-h-[34px] px-2.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                  isPhaseActive
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {idx + 1}. {phase.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="min-h-[36px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlaying ? 'Pause' : 'Animate'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setProgress(0);
              setIsPlaying(true);
            }}
            title="Restart Animation"
            className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setSpeedMultiplier((s) => (s === 1 ? 1.5 : s === 1.5 ? 0.75 : 1))}
            className="min-h-[36px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-mono tabular-nums text-xs font-bold cursor-pointer whitespace-nowrap"
            title="Cycle playback speed"
          >
            {speedMultiplier}x
          </button>

          <button
            type="button"
            onClick={() => setShowVectors((v) => !v)}
            className={`min-h-[36px] px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              showVectors ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40' : 'bg-slate-800 text-slate-400'
            }`}
            title="Toggle path & force vectors"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Paths</span>
          </button>
        </div>
      </div>
    </div>
  );
}
