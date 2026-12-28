import React from 'react';
import { Drill, DiagramSpec, DiagramBadge, FieldViewMode } from '../types';

interface TrainingDiagramCanvasProps {
  drill: Drill;
  stepIndex: number;
  isPaused: boolean;
  animSpeed?: number;
  isThumbnail?: boolean;
  fieldView: FieldViewMode;
  lengthM: number;
  widthM: number;
  showDimensionLines: boolean;
  scalePlayers?: boolean;
  onUpdateDiagram?: (newSpec: DiagramSpec) => void;
  onRemoveElement?: (type: 'player' | 'cone' | 'arrow', identifier: string | number) => void;
  // When set, the canvas is in "click to place" mode: the next click on the field drops a new
  // element of this type at the clicked location, instead of the old behaviour of always
  // dropping new players/cones dead-center on top of whatever was already there.
  placementTool?: 'player' | 'cone' | 'ball' | null;
  onPlaceElement?: (tool: 'player' | 'cone' | 'ball', x: number, y: number) => void;
  boardTheme?: 'blueprint' | 'turf';
}

export default function TrainingDiagramCanvas({
  drill,
  stepIndex,
  isPaused,
  animSpeed = 1,
  isThumbnail = false,
  fieldView,
  lengthM,
  widthM,
  showDimensionLines,
  scalePlayers = true,
  onUpdateDiagram,
  onRemoveElement,
  placementTool = null,
  onPlaceElement,
  boardTheme = 'turf',
}: TrainingDiagramCanvasProps) {
  const isBlueprint = boardTheme === 'blueprint';
  const speed = animSpeed || 1;
  const baseDuration =
    drill.diagram?.loopPaths && drill.diagram.loopPaths.length > 0
      ? drill.diagram.loopPaths[0].durationSec || 4.5
      : 6;
  const animDur = `${(baseDuration / speed).toFixed(2)}s`;

  const baseSpec: DiagramSpec = drill.diagram || {
    players: [
      { label: 'A', x: 250, y: 180 },
      { label: 'B', x: 650, y: 180 },
      { label: 'C', x: 450, y: 380 },
    ],
    arrows: [{ path: 'M 250 180 L 650 180 L 450 380 Z', color: '#F59E0B', dash: '8 6' }],
    ballPositions: [{ x: 250, y: 180 }, { x: 650, y: 180 }, { x: 450, y: 380 }],
  };

  // While a drag is in progress we track the in-progress layout purely in local component
  // state (draftSpec) instead of pushing it up to the parent on every pointer-move. The parent
  // update (and the Firestore write it triggers) only fires once, on pointer-up. Without this,
  // a single drag gesture fired a full-document cloud write on every pixel of movement, which
  // flooded Firestore and made it likely the very last position of a drag never actually made
  // it to the server before the write queue backed up or the screen was navigated away from.
  const [draftSpec, setDraftSpec] = React.useState<DiagramSpec | null>(null);
  const spec: DiagramSpec = draftSpec || baseSpec;

  const isDrillAbc = drill.id === 'drill-abc-loop';
  const isDiamond = drill.id === 'five-person-diamond';

  // Base nominal dimensions for scaling
  const baseLength = drill.diagram?.dimensions?.lengthM || (isDrillAbc ? 30 : isDiamond ? 25 : 40);
  const baseWidth = drill.diagram?.dimensions?.widthM || (isDrillAbc ? 20 : isDiamond ? 25 : 30);

  const scaleX = scalePlayers ? Math.max(0.6, Math.min(1.4, lengthM / baseLength)) : 1;
  const scaleY = scalePlayers ? Math.max(0.6, Math.min(1.4, widthM / baseWidth)) : 1;

  // Center of the canvas
  const cx0 = 450;
  const cy0 = 260;

  const [dragState, setDragState] = React.useState<{
    type: 'player' | 'cone' | 'ball';
    id: string | number;
  } | null>(null);

  // Once the parent's real diagram data (drill.diagram) reflects a new value — e.g. after our
  // own commit-on-pointer-up round-trips back down, the active drill is switched, or an AI-
  // generated diagram lands — drop the local draft so we go back to trusting the parent's copy.
  React.useEffect(() => {
    if (!dragState) {
      setDraftSpec(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drill.id, drill.diagram]);

  // Shared screen-coordinate -> field-coordinate conversion, used by both dragging an existing
  // element and clicking to place a brand new one.
  const svgPointFromEvent = (e: { clientX: number; clientY: number; currentTarget: EventTarget }) => {
    const svg = (e.currentTarget as Element).closest('svg') as SVGSVGElement | null;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    let svgX = ((e.clientX - rect.left) / rect.width) * 900;
    let svgY = ((e.clientY - rect.top) / rect.height) * 520;
    svgX = Math.round(Math.max(40, Math.min(860, svgX)));
    svgY = Math.round(Math.max(40, Math.min(480, svgY)));
    const rawX = scalePlayers ? Math.round(cx0 + (svgX - cx0) / scaleX) : svgX;
    const rawY = scalePlayers ? Math.round(cy0 + (svgY - cy0) / scaleY) : svgY;
    return { x: rawX, y: rawY };
  };

  const handlePointerDown = (
    e: React.PointerEvent,
    type: 'player' | 'cone' | 'ball',
    identifier: string | number
  ) => {
    if (!onUpdateDiagram) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragState({
      type,
      id: identifier,
    });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragState || !onUpdateDiagram) return;
    e.stopPropagation();

    const point = svgPointFromEvent(e);
    if (!point) return;
    const { x: rawX, y: rawY } = point;

    const newSpec = { ...spec };

    if (dragState.type === 'player') {
      newSpec.players = (newSpec.players || []).map((p) =>
        p.label === dragState.id ? { ...p, x: rawX, y: rawY } : p
      );
    } else if (dragState.type === 'cone') {
      newSpec.cones = (newSpec.cones || []).map((c, idx) =>
        idx === dragState.id ? { ...c, x: rawX, y: rawY } : c
      );
    } else if (dragState.type === 'ball') {
      const idx = typeof dragState.id === 'number' ? dragState.id : 0;
      const positions = [...(newSpec.ballPositions || [])];
      while (positions.length <= idx) {
        positions.push({ x: 450, y: 260 });
      }
      positions[idx] = { x: rawX, y: rawY };
      newSpec.ballPositions = positions;
    }

    // Local-only during the drag — no parent update, no Firestore write yet. The canvas still
    // re-renders live because `spec` reads from `draftSpec` above.
    setDraftSpec(newSpec);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (!dragState) return;
    e.stopPropagation();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch (_err) {}
    // Commit exactly once, with the final position, now that the drag has ended.
    if (draftSpec && onUpdateDiagram) {
      onUpdateDiagram(draftSpec);
    }
    setDragState(null);
  };

  const handleCanvasClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!placementTool || !onPlaceElement) return;
    const point = svgPointFromEvent(e);
    if (!point) return;
    onPlaceElement(placementTool, point.x, point.y);
  };

  // Transform coordinates around center based on dimension scaling
  const tx = (x: number) => {
    if (!scalePlayers) return x;
    return Math.round(cx0 + (x - cx0) * scaleX);
  };
  const ty = (y: number) => {
    if (!scalePlayers) return y;
    return Math.round(cy0 + (y - cy0) * scaleY);
  };

  const transformSvgPath = (pathStr: string): string => {
    if (!scalePlayers || (Math.abs(scaleX - 1) < 0.001 && Math.abs(scaleY - 1) < 0.001)) {
      return pathStr;
    }
    const tokens = pathStr.match(/[a-zA-Z]|-?\d*\.?\d+/g);
    if (!tokens) return pathStr;

    const out: string[] = [];
    let cmd = 'M';
    let argIdx = 0;

    for (const tok of tokens) {
      if (/^[a-zA-Z]$/.test(tok)) {
        cmd = tok;
        argIdx = 0;
        out.push(tok);
        continue;
      }
      const num = parseFloat(tok);
      if (Number.isNaN(num)) {
        out.push(tok);
        continue;
      }
      // Leave relative lowercase commands unmodified
      if (cmd === cmd.toLowerCase()) {
        out.push(tok);
        continue;
      }
      if (cmd === 'H') {
        out.push(String(tx(num)));
      } else if (cmd === 'V') {
        out.push(String(ty(num)));
      } else if (cmd === 'A') {
        const mod = argIdx % 7;
        if (mod === 0) out.push(String(Math.round(num * scaleX)));
        else if (mod === 1) out.push(String(Math.round(num * scaleY)));
        else if (mod === 5) out.push(String(tx(num)));
        else if (mod === 6) out.push(String(ty(num)));
        else out.push(tok);
      } else {
        out.push(argIdx % 2 === 0 ? String(tx(num)) : String(ty(num)));
      }
      argIdx += 1;
    }

    return out.join(' ');
  };

  // Dimensions bounding box in SVG pixels
  const baseBoxW = isDrillAbc ? 520 : isDiamond ? 560 : 540;
  const baseBoxH = isDrillAbc ? 280 : isDiamond ? 340 : 300;
  const boxW = Math.round(baseBoxW * (scalePlayers ? Math.min(1.45, Math.max(0.55, lengthM / baseLength)) : 1));
  const boxH = Math.round(baseBoxH * (scalePlayers ? Math.min(1.45, Math.max(0.55, widthM / baseWidth)) : 1));
  const boxX = Math.round(cx0 - boxW / 2);
  const boxY = Math.round(cy0 - boxH / 2);

  // Scaled player positions for specific drills
  const pA = { x: tx(isDrillAbc ? 220 : 330), y: ty(isDrillAbc ? 140 : 110) };
  const pB = { x: tx(isDrillAbc ? 450 : 570), y: ty(isDrillAbc ? 140 : 110) };
  const pC = { x: tx(isDrillAbc ? 680 : 710), y: ty(isDrillAbc ? 140 : 270) };
  const pD = { x: tx(isDrillAbc ? 220 : 190), y: ty(isDrillAbc ? 380 : 270) };
  const pE = { x: tx(isDrillAbc ? 450 : 450), y: ty(isDrillAbc ? 380 : 410) };
  const pF = { x: tx(isDrillAbc ? 680 : 450), y: ty(isDrillAbc ? 380 : 410) };

  // Computed Dynamic Leg Distances in Meters
  const straightDistM = ((widthM * 240) / (baseWidth * 12)).toFixed(1);
  const diagDistM = (
    Math.sqrt(
      Math.pow((lengthM * (isDrillAbc ? 230 : 220)) / (baseLength * 10), 2) +
        Math.pow((widthM * 240) / (baseWidth * 10), 2)
    ) / 1.2
  ).toFixed(1);

  const diamondSideDistM = (
    Math.sqrt(Math.pow((lengthM * 0.45), 2) + Math.pow((widthM * 0.5), 2))
  ).toFixed(1);

  const fieldDefs = (
    <defs>
      <pattern id={`iiqBlueprintGrid-${drill.id}-${isThumbnail ? 't' : 'f'}`} width="24" height="24" patternUnits="userSpaceOnUse">
        <path d="M 24 0 L 0 0 0 24" fill="none" stroke="rgba(148,163,184,0.08)" strokeWidth="1" />
      </pattern>

      {/* Glow and Drop Shadows */}
      <filter id={`iiqShadow-${drill.id}-${isThumbnail ? 't' : 'f'}`} x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#020617" floodOpacity="0.6" />
      </filter>
      <filter id={`iiqGlowGold-${drill.id}`} x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="3" result="blur" />
        <feComposite in="SourceGraphic" in2="blur" operator="over" />
      </filter>
      <filter id={`iiqGlowBlue-${drill.id}`} x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="3" result="blur" />
        <feComposite in="SourceGraphic" in2="blur" operator="over" />
      </filter>
      <filter id={`iiqGlowCyan-${drill.id}`} x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="2.5" result="blur" />
        <feComposite in="SourceGraphic" in2="blur" operator="over" />
      </filter>

      {/* Arrow Markers */}
      <marker id={`arrow-gold-${drill.id}`} markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto">
        <path d="M0,1 L10,5 L0,9 z" fill="#F59E0B" />
      </marker>
      <marker id={`arrow-blue-${drill.id}`} markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto">
        <path d="M0,1 L10,5 L0,9 z" fill="#38BDF8" />
      </marker>
      <marker id={`arrow-emerald-${drill.id}`} markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto">
        <path d="M0,1 L10,5 L0,9 z" fill="#34D399" />
      </marker>
      <marker id={`arrow-lime-${drill.id}`} markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto">
        <path d="M0,1 L10,5 L0,9 z" fill="#84CC16" />
      </marker>
      <marker id={`arrow-purple-${drill.id}`} markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto">
        <path d="M0,1 L10,5 L0,9 z" fill="#A855F7" />
      </marker>
      <marker id={`arrow-red-${drill.id}`} markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto">
        <path d="M0,1 L10,5 L0,9 z" fill="#EF4444" />
      </marker>
      <marker id={`arrow-dim-${drill.id}`} markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto">
        <path d="M1,1 L7,4 L1,7 z" fill="#38BDF8" />
      </marker>
      <marker id={`arrow-dim-start-${drill.id}`} markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto">
        <path d="M7,1 L1,4 L7,7 z" fill="#38BDF8" />
      </marker>

      {/* Gradients */}
      <radialGradient id={`ballGradGold-${drill.id}`} cx="35%" cy="35%" r="65%">
        <stop offset="0%" stopColor="#FFFBEB" />
        <stop offset="40%" stopColor="#FBBF24" />
        <stop offset="85%" stopColor="#D97706" />
        <stop offset="100%" stopColor="#78350F" />
      </radialGradient>

      <radialGradient id={`ballGradBlue-${drill.id}`} cx="35%" cy="35%" r="65%">
        <stop offset="0%" stopColor="#F0F9FF" />
        <stop offset="40%" stopColor="#38BDF8" />
        <stop offset="85%" stopColor="#0284C7" />
        <stop offset="100%" stopColor="#0C4A6E" />
      </radialGradient>

      <radialGradient id={`ballGradClassic-${drill.id}`} cx="35%" cy="35%" r="65%">
        <stop offset="0%" stopColor="#FB923C" />
        <stop offset="35%" stopColor="#DC2626" />
        <stop offset="75%" stopColor="#991B1B" />
        <stop offset="100%" stopColor="#450A0A" />
      </radialGradient>
    </defs>
  );

  // 1. FULL AFL OVAL (160m x 135m)
  const renderFullAussieField = () => {
    const stripes = [];
    if (!isBlueprint) {
      for (let i = -7; i < 16; i++) {
        stripes.push(
          <path
            key={i}
            d={`M${i * 150} 0 L${i * 150 + 90} 0 L${i * 150 - 170} 520 L${i * 150 - 260} 520 Z`}
            fill={i % 2 === 0 ? 'rgba(132, 204, 22, 0.08)' : 'rgba(4, 47, 18, 0.16)'}
          />
        );
      }
    }
    const lineStroke = isBlueprint ? 'rgba(56, 189, 248, 0.42)' : 'rgba(240, 253, 244, 0.5)';
    const subStroke = isBlueprint ? 'rgba(148, 163, 184, 0.35)' : 'rgba(240, 253, 244, 0.35)';
    return (
      <g>
        <rect width="900" height="520" fill={isBlueprint ? '#0B1324' : '#2F8A3C'} />
        {isBlueprint ? (
          <rect width="900" height="520" fill={`url(#iiqBlueprintGrid-${drill.id}-${isThumbnail ? 't' : 'f'})`} />
        ) : (
          stripes
        )}

        {/* Outer Boundary Oval */}
        <ellipse cx="450" cy="260" rx="420" ry="235" fill="none" stroke={lineStroke} strokeWidth="3" />

        {/* 50m Arcs */}
        <path d="M 170 120 C 270 200, 270 320, 170 400" fill="none" stroke={isBlueprint ? 'rgba(251,191,36,0.45)' : subStroke} strokeWidth="2.5" strokeDasharray="6 6" />
        <path d="M 730 120 C 630 200, 630 320, 730 400" fill="none" stroke={isBlueprint ? 'rgba(251,191,36,0.45)' : subStroke} strokeWidth="2.5" strokeDasharray="6 6" />

        {/* 50m Arc Indicators */}
        <text x="215" y="265" textAnchor="middle" fill={isBlueprint ? 'rgba(251,191,36,0.55)' : 'rgba(255,255,255,0.3)'} fontSize="10.5" fontWeight="800" fontFamily="monospace" transform="rotate(-90 215 265)">50m ARC</text>
        <text x="685" y="265" textAnchor="middle" fill={isBlueprint ? 'rgba(251,191,36,0.55)' : 'rgba(255,255,255,0.3)'} fontSize="10.5" fontWeight="800" fontFamily="monospace" transform="rotate(90 685 265)">50m ARC</text>

        {/* Center Square & Circle */}
        <rect x="320" y="130" width="260" height="260" fill="none" stroke={subStroke} strokeWidth="2" />
        <circle cx="450" cy="260" r="48" fill="none" stroke={lineStroke} strokeWidth="2.5" />
        <line x1="450" y1="212" x2="450" y2="308" stroke={subStroke} strokeWidth="2" />

        {/* Center Square Text */}
        <text x="450" y="148" textAnchor="middle" fill={isBlueprint ? 'rgba(148,163,184,0.55)' : 'rgba(255,255,255,0.35)'} fontSize="10" fontWeight="800" fontFamily="monospace" letterSpacing="1">50m × 50m CENTRE SQUARE</text>

        {/* Left Goal Square & Posts */}
        <rect x="30" y="225" width="45" height="70" fill="none" stroke={subStroke} strokeWidth="2" />
        <circle cx="28" cy="240" r="3" fill="#fff" />
        <circle cx="28" cy="253" r="4.5" fill="#fff" />
        <circle cx="28" cy="267" r="4.5" fill="#fff" />
        <circle cx="28" cy="280" r="3" fill="#fff" />

        {/* Right Goal Square & Posts */}
        <rect x="825" y="225" width="45" height="70" fill="none" stroke={subStroke} strokeWidth="2" />
        <circle cx="872" cy="240" r="3" fill="#fff" />
        <circle cx="872" cy="253" r="4.5" fill="#fff" />
        <circle cx="872" cy="267" r="4.5" fill="#fff" />
        <circle cx="872" cy="280" r="3" fill="#fff" />

        {/* Field Perspective Label */}
        {!isThumbnail && (
          <g>
            <rect x="25" y="20" width="196" height="22" rx="6" fill={isBlueprint ? 'rgba(15,23,42,0.85)' : 'rgba(0,0,0,0.5)'} stroke={isBlueprint ? '#334155' : 'none'} strokeWidth="1" />
            <text x="123" y="34" textAnchor="middle" fill={isBlueprint ? '#38BDF8' : '#A3E635'} fontSize="10" fontWeight="800" fontFamily="monospace" letterSpacing="0.4">
              FULL GROUND · 160m × 135m
            </text>
          </g>
        )}
      </g>
    );
  };

  // 2. HALF FIELD (FORWARD 50 / DEFENSIVE 50 - 85m x 120m)
  const renderHalfField = () => {
    const stripes = [];
    if (!isBlueprint) {
      for (let i = -4; i < 16; i++) {
        stripes.push(
          <path
            key={i}
            d={`M${i * 150} 0 L${i * 150 + 90} 0 L${i * 150 - 170} 520 L${i * 150 - 260} 520 Z`}
            fill={i % 2 === 0 ? 'rgba(132, 204, 22, 0.08)' : 'rgba(4, 47, 18, 0.16)'}
          />
        );
      }
    }
    const wingLine = isBlueprint ? 'rgba(148,163,184,0.35)' : 'rgba(255,255,255,0.4)';
    const boundaryLine = isBlueprint ? 'rgba(56,189,248,0.42)' : 'rgba(240, 253, 244, 0.45)';
    return (
      <g>
        <rect width="900" height="520" fill={isBlueprint ? '#0B1324' : '#2F8A3C'} />
        {isBlueprint ? (
          <rect width="900" height="520" fill={`url(#iiqBlueprintGrid-${drill.id}-${isThumbnail ? 't' : 'f'})`} />
        ) : (
          stripes
        )}

        {/* Center Corridor Wing Line (Left side) */}
        <line x1="80" y1="20" x2="80" y2="500" stroke={wingLine} strokeWidth="2.5" strokeDasharray="8 6" />
        <text x="95" y="50" fill={isBlueprint ? 'rgba(148,163,184,0.6)' : 'rgba(255,255,255,0.5)'} fontSize="10.5" fontWeight="800" fontFamily="monospace" letterSpacing="1">CENTRE WING / MIDFIELD</text>

        {/* Half Centre Square Boundary */}
        <rect x="20" y="110" width="160" height="300" fill="rgba(56,189,248,0.03)" stroke={wingLine} strokeWidth="2" strokeDasharray="6 4" />
        <path d="M 80 200 A 60 60 0 0 1 80 320" fill="none" stroke={wingLine} strokeWidth="2.5" />

        {/* Forward 50m Arc (Majestic Sweeping Curve) */}
        <path
          d="M 380 40 C 560 140, 560 380, 380 480"
          fill="none"
          stroke="#FBBF24"
          strokeWidth="3"
          strokeDasharray="8 6"
        />
        <g transform="translate(485, 260) rotate(90)">
          <rect x="-48" y="-12" width="96" height="24" rx="8" fill="#0F172A" stroke="#FBBF24" strokeWidth="1.8" />
          <text x="0" y="4" textAnchor="middle" fill="#FBBF24" fontSize="10.5" fontWeight="800" fontFamily="monospace">50m ARC</text>
        </g>

        {/* Forward Pocket & Flank Boundaries */}
        <path d="M 80 40 Q 600 40 820 180" fill="none" stroke={boundaryLine} strokeWidth="2.8" />
        <path d="M 80 480 Q 600 480 820 340" fill="none" stroke={boundaryLine} strokeWidth="2.8" />

        {/* Hot Spot / Drop Zone Circle */}
        <circle cx="620" cy="260" r="50" fill="rgba(245, 158, 11, 0.08)" stroke="rgba(245, 158, 11, 0.45)" strokeWidth="2" strokeDasharray="6 4" />
        <text x="620" y="264" textAnchor="middle" fill={isBlueprint ? 'rgba(251,191,36,0.65)' : 'rgba(255,255,255,0.4)'} fontSize="10" fontWeight="800" fontFamily="monospace" letterSpacing="1">HOT SPOT</text>

        {/* Goal Square & Goal Posts (Right) */}
        <rect x="730" y="210" width="80" height="100" fill="rgba(56,189,248,0.05)" stroke={boundaryLine} strokeWidth="2.5" />
        <text x="770" y="265" textAnchor="middle" fill={isBlueprint ? 'rgba(148,163,184,0.6)' : 'rgba(255,255,255,0.35)'} fontSize="9" fontWeight="800" fontFamily="monospace">GOAL SQ</text>
        <circle cx="810" cy="225" r="4" fill="#fff" />
        <circle cx="810" cy="248" r="6" fill="#fff" stroke="#D97706" strokeWidth="1.5" />
        <circle cx="810" cy="272" r="6" fill="#fff" stroke="#D97706" strokeWidth="1.5" />
        <circle cx="810" cy="295" r="4" fill="#fff" />

        {/* Field Perspective Label */}
        {!isThumbnail && (
          <g>
            <rect x="25" y="20" width="210" height="22" rx="6" fill={isBlueprint ? 'rgba(15,23,42,0.85)' : 'rgba(0,0,0,0.5)'} stroke={isBlueprint ? '#334155' : 'none'} strokeWidth="1" />
            <text x="130" y="34" textAnchor="middle" fill="#38BDF8" fontSize="10" fontWeight="800" fontFamily="monospace" letterSpacing="0.4">
              HALF GROUND · FORWARD 50
            </text>
          </g>
        )}
      </g>
    );
  };

  // 3. CENTRE SQUARE ZOOM (50m x 50m)
  const renderCentreSquareField = () => {
    const gridLines = [];
    for (let x = 60; x <= 840; x += 60) {
      gridLines.push(<line key={`cgx-${x}`} x1={x} y1="30" x2={x} y2="490" stroke={isBlueprint ? 'rgba(148,163,184,0.08)' : 'rgba(255,255,255,0.05)'} strokeWidth="1" />);
    }
    for (let y = 30; y <= 490; y += 46) {
      gridLines.push(<line key={`cgy-${y}`} x1="60" y1={y} x2="840" y2={y} stroke={isBlueprint ? 'rgba(148,163,184,0.08)' : 'rgba(255,255,255,0.05)'} strokeWidth="1" />);
    }

    return (
      <g>
        <rect width="900" height="520" fill={isBlueprint ? '#0B1324' : '#1E4B18'} />
        {isBlueprint && (
          <rect width="900" height="520" fill={`url(#iiqBlueprintGrid-${drill.id}-${isThumbnail ? 't' : 'f'})`} />
        )}
        {gridLines}

        {/* Outer Centre Square Frame (50m x 50m) */}
        <rect x="70" y="35" width="760" height="450" rx="8" fill={isBlueprint ? 'rgba(56,189,248,0.02)' : 'rgba(255,255,255,0.02)'} stroke={isBlueprint ? 'rgba(56,189,248,0.45)' : '#FBBF24'} strokeWidth="2.5" strokeDasharray="12 8" />

        {/* Corner Brackets for 50m Frame */}
        <path d="M 70 65 L 70 35 L 100 35" fill="none" stroke={isBlueprint ? '#38BDF8' : '#F59E0B'} strokeWidth="4" />
        <path d="M 800 35 L 830 35 L 830 65" fill="none" stroke={isBlueprint ? '#38BDF8' : '#F59E0B'} strokeWidth="4" />
        <path d="M 70 455 L 70 485 L 100 485" fill="none" stroke={isBlueprint ? '#38BDF8' : '#F59E0B'} strokeWidth="4" />
        <path d="M 800 485 L 830 485 L 830 455" fill="none" stroke={isBlueprint ? '#38BDF8' : '#F59E0B'} strokeWidth="4" />

        {/* Outer 10m Ruck Circle */}
        <circle cx="450" cy="260" r="140" fill="none" stroke={isBlueprint ? 'rgba(148,163,184,0.28)' : 'rgba(240, 253, 244, 0.35)'} strokeWidth="2" strokeDasharray="8 6" />
        <text x="450" y="110" textAnchor="middle" fill={isBlueprint ? 'rgba(148,163,184,0.55)' : 'rgba(255,255,255,0.3)'} fontSize="10" fontWeight="800" fontFamily="monospace" letterSpacing="1">10m OUTER RUCK CIRCLE</text>

        {/* Inner 3m Bounce Circle */}
        <circle cx="450" cy="260" r="55" fill="rgba(245, 158, 11, 0.08)" stroke="#FBBF24" strokeWidth="2" />
        <line x1="450" y1="180" x2="450" y2="340" stroke={isBlueprint ? 'rgba(226,232,240,0.3)' : 'rgba(255,255,255,0.4)'} strokeWidth="2" />
        <line x1="395" y1="260" x2="505" y2="260" stroke="#FBBF24" strokeWidth="2" />

        {/* Corridor Dashed Run Lines */}
        <line x1="250" y1="35" x2="250" y2="485" stroke={isBlueprint ? 'rgba(148,163,184,0.16)' : 'rgba(255,255,255,0.12)'} strokeWidth="2" strokeDasharray="6 6" />
        <line x1="650" y1="35" x2="650" y2="485" stroke={isBlueprint ? 'rgba(148,163,184,0.16)' : 'rgba(255,255,255,0.12)'} strokeWidth="2" strokeDasharray="6 6" />

        {/* Field Perspective Label */}
        {!isThumbnail && (
          <g>
            <rect x="25" y="20" width="218" height="22" rx="6" fill={isBlueprint ? 'rgba(15,23,42,0.85)' : 'rgba(0,0,0,0.5)'} stroke={isBlueprint ? '#334155' : 'none'} strokeWidth="1" />
            <text x="134" y="34" textAnchor="middle" fill="#FBBF24" fontSize="10" fontWeight="800" fontFamily="monospace" letterSpacing="0.4">
              AFL CENTRE SQUARE · 50m × 50m
            </text>
          </g>
        )}
      </g>
    );
  };

  // 4. TACTICAL GRID FIELD
  const renderGridField = () => {
    const gridLines = [];
    for (let x = 0; x <= 900; x += 50) {
      gridLines.push(<line key={`gx-${x}`} x1={x} y1="0" x2={x} y2="520" stroke={isBlueprint ? 'rgba(148,163,184,0.12)' : 'rgba(255,255,255,0.08)'} strokeWidth="1" />);
    }
    for (let y = 0; y <= 520; y += 40) {
      gridLines.push(<line key={`gy-${y}`} x1="0" y1={y} x2="900" y2={y} stroke={isBlueprint ? 'rgba(148,163,184,0.12)' : 'rgba(255,255,255,0.08)'} strokeWidth="1" />);
    }
    return (
      <g>
        <rect width="900" height="520" fill={isBlueprint ? '#0B1324' : '#142C13'} />
        {gridLines}
        <rect x="25" y="20" width="850" height="480" rx="12" fill="none" stroke={isBlueprint ? 'rgba(56,189,248,0.4)' : 'rgba(255,255,255,0.3)'} strokeWidth="2" />
        {!isThumbnail && (
          <g>
            <rect x="25" y="20" width="176" height="22" rx="6" fill={isBlueprint ? 'rgba(15,23,42,0.85)' : 'rgba(0,0,0,0.5)'} stroke={isBlueprint ? '#334155' : 'none'} strokeWidth="1" />
            <text x="113" y="34" textAnchor="middle" fill={isBlueprint ? '#34D399' : '#A3E635'} fontSize="10" fontWeight="800" fontFamily="monospace" letterSpacing="0.4">
              TACTICAL METRIC GRID
            </text>
          </g>
        )}
      </g>
    );
  };

  // 5. SOCCER FIELD
  const renderSoccerField = () => {
    const stroke = isBlueprint ? 'rgba(56,189,248,0.5)' : 'rgba(255,255,255,0.6)';
    return (
      <g>
        <rect width="900" height="520" fill={isBlueprint ? '#0B1324' : '#1B4D1B'} />
        {isBlueprint && (
          <rect width="900" height="520" fill={`url(#iiqBlueprintGrid-${drill.id}-${isThumbnail ? 't' : 'f'})`} />
        )}
        <rect x="60" y="50" width="780" height="420" fill="none" stroke={stroke} strokeWidth="2.5" />
        <line x1="450" y1="50" x2="450" y2="470" stroke={stroke} strokeWidth="2.5" />
        <circle cx="450" cy="260" r="55" fill="none" stroke={stroke} strokeWidth="2.5" />
        <rect x="60" y="170" width="110" height="180" fill="none" stroke={stroke} strokeWidth="2.5" />
        <rect x="730" y="170" width="110" height="180" fill="none" stroke={stroke} strokeWidth="2.5" />
      </g>
    );
  };

  const renderPlayer = (p: { label: string; x: number; y: number; kind?: string }) => {
    const isOpp = p.kind === 'opp';
    const isCoach = p.kind === 'coach';
    const isPivot = p.label === 'E' && drill.id === 'five-person-diamond';

    const px = tx(p.x);
    const py = ty(p.y);

    // Unified StrengthMovementDiagram palette: sky highlight for own team, coral-red for opp, amber for coach/pivot
    const accent = isOpp ? '#F87171' : isCoach || isPivot ? '#FBBF24' : '#38BDF8';
    const badgeStroke = isOpp ? '#F87171' : isCoach || isPivot ? '#FBBF24' : '#38BDF8';
    const facing = isOpp ? -1 : 1; // Opponents face left toward ball carrier; own team faces right

    // Articulated athletic rig coordinates centered around (px, py)
    const head = { x: px + facing * 2, y: py - 15 };
    const neck = { x: px + facing * 1, y: py - 9 };
    const shoulder = { x: px + facing * 0.5, y: py - 6 };
    const hip = { x: px - facing * 1.5, y: py + 6 };

    const backKnee = { x: px - facing * 6, y: py + 14 };
    const backAnkle = { x: px - facing * 9, y: py + 23 };
    const backElbow = { x: px - facing * 6, y: py - 2 };
    const backHand = { x: px - facing * 10, y: py + 3 };

    const frontKnee = { x: px + facing * 5, y: py + 13 };
    const frontAnkle = { x: px + facing * 8, y: py + 23 };
    const frontElbow = { x: px + facing * 6, y: py - 1 };
    const frontHand = { x: px + facing * 11, y: py - 5 };

    const joints = [shoulder, hip, frontKnee, frontAnkle];

    return (
      <g
        key={`${p.label}-${p.x}-${p.y}`}
        filter={`url(#iiqShadow-${drill.id}-${isThumbnail ? 't' : 'f'})`}
        className={onUpdateDiagram ? 'cursor-grab active:cursor-grabbing hover:brightness-110' : ''}
        onPointerDown={onUpdateDiagram ? (e) => handlePointerDown(e, 'player', p.label) : undefined}
        onPointerMove={onUpdateDiagram ? handlePointerMove : undefined}
        onPointerUp={onUpdateDiagram ? handlePointerUp : undefined}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={onRemoveElement ? (e) => { e.stopPropagation(); onRemoveElement('player', p.label); } : undefined}
      >
        {onRemoveElement && <title>{`Player ${p.label} (Drag to move · Double-click to remove)`}</title>}

        {/* Ground depth shadow */}
        <ellipse cx={px} cy={py + 24} rx="14" ry="4.5" fill="rgba(2, 6, 23, 0.55)" />

        {/* Subtle athletic stance halo */}
        <circle
          cx={px}
          cy={py + 3}
          r={isPivot ? 25 : 20}
          fill={isOpp ? 'rgba(248,113,113,0.08)' : isCoach || isPivot ? 'rgba(251,191,36,0.09)' : 'rgba(56,189,248,0.08)'}
          stroke={accent}
          strokeWidth={isPivot ? 2 : 1}
          strokeDasharray={isPivot ? '4 3' : '2 3'}
          opacity={isPivot ? 0.9 : 0.45}
          className={isPivot && !isPaused ? 'animate-spin' : ''}
          style={isPivot ? { transformOrigin: `${px}px ${py + 3}px` } : undefined}
        />

        {/* Back / Far Leg (dimmer depth shading matching StrengthMovementDiagram) */}
        <g stroke="#475569" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <line x1={hip.x} y1={hip.y} x2={backKnee.x} y2={backKnee.y} />
          <line x1={backKnee.x} y1={backKnee.y} x2={backAnkle.x} y2={backAnkle.y} />
        </g>

        {/* Back Arm */}
        <g stroke="#64748B" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <line x1={shoulder.x} y1={shoulder.y} x2={backElbow.x} y2={backElbow.y} />
          <line x1={backElbow.x} y1={backElbow.y} x2={backHand.x} y2={backHand.y} />
        </g>

        {/* Torso & Neck */}
        <g stroke="#E2E8F0" strokeWidth="5.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <line x1={hip.x} y1={hip.y} x2={shoulder.x} y2={shoulder.y} />
          <line x1={shoulder.x} y1={shoulder.y} x2={neck.x} y2={neck.y} strokeWidth="3.8" />
        </g>

        {/* Athlete Head + Ponytail Silhouette Accent */}
        <circle cx={head.x} cy={head.y} r="5.8" fill="#E2E8F0" stroke="#0B1324" strokeWidth="1.5" />
        <path
          d={`M ${head.x - facing * 4.5} ${head.y - 1.5} Q ${head.x - facing * 10} ${head.y + 2} ${head.x - facing * 8} ${head.y + 7.5}`}
          fill="none"
          stroke={accent}
          strokeWidth="2.2"
          strokeLinecap="round"
        />

        {/* Front / Drive Leg (bright accent highlight) */}
        <g stroke={accent} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <line x1={hip.x} y1={hip.y} x2={frontKnee.x} y2={frontKnee.y} />
          <line x1={frontKnee.x} y1={frontKnee.y} x2={frontAnkle.x} y2={frontAnkle.y} />
        </g>

        {/* Front Arm */}
        <g stroke="#F8FAFC" strokeWidth="3.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <line x1={shoulder.x} y1={shoulder.y} x2={frontElbow.x} y2={frontElbow.y} />
          <line x1={frontElbow.x} y1={frontElbow.y} x2={frontHand.x} y2={frontHand.y} />
        </g>

        {/* Gold-ringed Biomechanical Joint Markers */}
        {joints.map((j, idx) => (
          <circle key={idx} cx={j.x} cy={j.y} r="2.2" fill="#0B1324" stroke="#FBBF24" strokeWidth="1.4" />
        ))}

        {/* Jersey / Station Monospace HUD Badge */}
        {(() => {
          const labelStr = String(p.label || '');
          const isLong = labelStr.length > 2;
          const badgeWidth = isLong ? Math.max(22, Math.min(76, labelStr.length * 6.5 + 10)) : 22;
          const badgeHeight = 20;
          const badgeCenterX = px + facing * 17;
          const badgeCenterY = py - 18;
          const badgeX = badgeCenterX - badgeWidth / 2;
          const badgeY = badgeCenterY - badgeHeight / 2;
          const fontSize = labelStr.length > 7 ? 8 : labelStr.length > 4 ? 9 : labelStr.length > 2 ? 10 : 11;

          return (
            <g>
              {isLong ? (
                <rect
                  x={badgeX}
                  y={badgeY}
                  width={badgeWidth}
                  height={badgeHeight}
                  rx="8"
                  fill="#0B1324"
                  stroke={badgeStroke}
                  strokeWidth="1.8"
                />
              ) : (
                <circle cx={badgeCenterX} cy={badgeCenterY} r="10.5" fill="#0B1324" stroke={badgeStroke} strokeWidth="1.8" />
              )}
              <text
                x={badgeCenterX}
                y={badgeCenterY + (fontSize >= 11 ? 3.8 : 3.2)}
                textAnchor="middle"
                fontSize={fontSize}
                fontWeight="800"
                fill="#F8FAFC"
                fontFamily="monospace"
                letterSpacing={labelStr.length > 6 ? '-0.4px' : '0px'}
              >
                {labelStr}
              </text>
            </g>
          );
        })()}
      </g>
    );
  };

  const renderNumberedBadge = (b: DiagramBadge, idx: number) => {
    const isReset = b.isReset;
    const isDiamondDual = drill.id === 'five-person-diamond';
    const bx = tx(b.x);
    const by = ty(b.y);

    return (
      <g key={`badge-${idx}-${b.x}-${b.y}`} filter={`url(#iiqShadow-${drill.id}-${isThumbnail ? 't' : 'f'})`}>
        {isReset ? (
          <g>
            <rect
              x={bx - 48}
              y={by - 12}
              width="96"
              height="24"
              rx="8"
              fill="#0B1324"
              stroke="#EF4444"
              strokeWidth="1.8"
            />
            <text
              x={bx}
              y={by + 4}
              textAnchor="middle"
              fontSize="10"
              fontWeight="800"
              fill="#FCA5A5"
              fontFamily="monospace"
            >
              {b.label ? `${b.label} (${straightDistM}m)` : `RESET (${straightDistM}m)`}
            </text>
          </g>
        ) : isDiamondDual ? (
          <g>
            <rect
              x={bx - 48}
              y={by - 12}
              width="96"
              height="24"
              rx="8"
              fill="#0B1324"
              stroke={
                b.num === 2 && b.label?.includes('LH')
                  ? '#F59E0B'
                  : b.num === 2 && b.label?.includes('RH')
                  ? '#38BDF8'
                  : '#94A3B8'
              }
              strokeWidth="1.8"
            />
            <text
              x={bx}
              y={by + 4}
              textAnchor="middle"
              fontSize="10"
              fontWeight="800"
              fill="#F8FAFC"
              fontFamily="monospace"
            >
              {b.label ? `${b.label} ${diamondSideDistM}m` : `#${b.num}`}
            </text>
          </g>
        ) : (
          <g>
            <circle cx={bx} cy={by} r="13" fill="#0B1324" stroke="#FBBF24" strokeWidth="2" />
            <text
              x={bx}
              y={by + 4}
              textAnchor="middle"
              fontSize="11"
              fontWeight="800"
              fill="#FBBF24"
              fontFamily="monospace"
            >
              {b.num}
            </text>
          </g>
        )}
      </g>
    );
  };

  // Dynamic Dimension Reticle & Distance Lines (reflects dimensions on the pitch!)
  const renderDimensionReticle = () => {
    if (!showDimensionLines || isThumbnail) return null;

    const pad = 35;
    const rX = boxX + boxW + pad;
    const tY = boxY - pad;

    return (
      <g className="transition-all duration-300 pointer-events-none">
        {/* Dynamic Drill Boundary Box */}
        <rect
          x={boxX}
          y={boxY}
          width={boxW}
          height={boxH}
          rx="14"
          fill="rgba(56, 189, 248, 0.03)"
          stroke="rgba(56, 189, 248, 0.38)"
          strokeWidth="1.8"
          strokeDasharray="8 6"
        />

        {/* L-Corner Reticle Brackets */}
        <path d={`M ${boxX + 18} ${boxY} L ${boxX} ${boxY} L ${boxX} ${boxY + 18}`} fill="none" stroke="#38BDF8" strokeWidth="3" />
        <path d={`M ${boxX + boxW - 18} ${boxY} L ${boxX + boxW} ${boxY} L ${boxX + boxW} ${boxY + 18}`} fill="none" stroke="#38BDF8" strokeWidth="3" />
        <path d={`M ${boxX + 18} ${boxY + boxH} L ${boxX} ${boxY + boxH} L ${boxX} ${boxY + boxH - 18}`} fill="none" stroke="#38BDF8" strokeWidth="3" />
        <path d={`M ${boxX + boxW - 18} ${boxY + boxH} L ${boxX + boxW} ${boxY + boxH} L ${boxX + boxW} ${boxY + boxH - 18}`} fill="none" stroke="#38BDF8" strokeWidth="3" />

        {/* Top Horizontal Dimension Span Line */}
        <line
          x1={boxX}
          y1={tY + 10}
          x2={boxX + boxW}
          y2={tY + 10}
          stroke="#38BDF8"
          strokeWidth="2"
          strokeDasharray="4 2"
          markerStart={`url(#arrow-dim-start-${drill.id})`}
          markerEnd={`url(#arrow-dim-${drill.id})`}
        />
        <line x1={boxX} y1={tY} x2={boxX} y2={tY + 20} stroke="#38BDF8" strokeWidth="2" />
        <line x1={boxX + boxW} y1={tY} x2={boxX + boxW} y2={tY + 20} stroke="#38BDF8" strokeWidth="2" />

        {/* Top Dimension Badge */}
        <g transform={`translate(${cx0}, ${tY + 10})`}>
          <rect x="-66" y="-12" width="132" height="24" rx="8" fill="#0B1324" stroke="#38BDF8" strokeWidth="1.8" />
          <text x="0" y="4" textAnchor="middle" fill="#38BDF8" fontSize="10.5" fontWeight="800" fontFamily="monospace">
            ↔ {lengthM}m LENGTH
          </text>
        </g>

        {/* Right Vertical Dimension Span Line */}
        <line
          x1={rX - 10}
          y1={boxY}
          x2={rX - 10}
          y2={boxY + boxH}
          stroke="#38BDF8"
          strokeWidth="2"
          strokeDasharray="4 2"
          markerStart={`url(#arrow-dim-start-${drill.id})`}
          markerEnd={`url(#arrow-dim-${drill.id})`}
        />
        <line x1={rX - 20} y1={boxY} x2={rX} y2={boxY} stroke="#38BDF8" strokeWidth="2" />
        <line x1={rX - 20} y1={boxY + boxH} x2={rX} y2={boxY + boxH} stroke="#38BDF8" strokeWidth="2" />

        {/* Right Dimension Badge */}
        <g transform={`translate(${rX - 10}, ${cy0}) rotate(90)`}>
          <rect x="-62" y="-12" width="124" height="24" rx="8" fill="#0B1324" stroke="#38BDF8" strokeWidth="1.8" />
          <text x="0" y="4" textAnchor="middle" fill="#38BDF8" fontSize="10.5" fontWeight="800" fontFamily="monospace">
            ↕ {widthM}m WIDTH
          </text>
        </g>

        {/* Scale Metric Legend */}
        <g transform="translate(30, 485)">
          <rect x="0" y="-14" width="164" height="24" rx="8" fill="rgba(11, 19, 36, 0.9)" stroke="#334155" strokeWidth="1.2" />
          <line x1="12" y1="-2" x2="52" y2="-2" stroke="#FBBF24" strokeWidth="3" strokeLinecap="round" />
          <line x1="12" y1="-6" x2="12" y2="2" stroke="#FBBF24" strokeWidth="2" />
          <line x1="52" y1="-6" x2="52" y2="2" stroke="#FBBF24" strokeWidth="2" />
          <text x="60" y="2" fill="#E2E8F0" fontSize="10" fontWeight="800" fontFamily="monospace">
            = {(lengthM > 60 ? 20 : 10)}m SCALE
          </text>
        </g>
      </g>
    );
  };

  return (
    <svg
      viewBox="0 0 900 520"
      preserveAspectRatio="xMidYMid meet"
      className={`w-full h-full select-none touch-none ${isPaused ? 'motion-paused' : ''} ${placementTool ? 'cursor-crosshair' : ''}`}
      onClick={handleCanvasClick}
    >
      {fieldDefs}

      {/* Field Backdrop Base */}
      {spec.surface === 'soccer'
        ? renderSoccerField()
        : fieldView === 'grid'
        ? renderGridField()
        : fieldView === 'half'
        ? renderHalfField()
        : fieldView === 'centre_square'
        ? renderCentreSquareField()
        : renderFullAussieField()}

      {/* Dynamic Dimension Overlays & Reticle */}
      {renderDimensionReticle()}

      {/* Zones and Circles */}
      {(spec.zones || []).map((z, i) => (
        <g key={`zone-${i}`}>
          <rect
            x={tx(z.x)}
            y={ty(z.y)}
            width={z.width * scaleX}
            height={z.height * scaleY}
            rx="12"
            fill={isBlueprint ? 'rgba(56, 189, 248, 0.05)' : 'rgba(255,255,255,0.08)'}
            stroke={isBlueprint ? 'rgba(56, 189, 248, 0.45)' : '#E2E8F0'}
            strokeWidth="2"
            strokeDasharray="8 6"
          />
          {z.label && (
            <text
              x={tx(z.x + z.width / 2)}
              y={ty(z.y) - 10}
              textAnchor="middle"
              fill={isBlueprint ? '#94A3B8' : '#FFFFFF'}
              fontSize="11"
              fontWeight="800"
              fontFamily="monospace"
              letterSpacing="0.8"
            >
              {z.label}
            </text>
          )}
        </g>
      ))}

      {spec.contestCircle && (
        <g>
          <circle
            cx={tx(spec.contestCircle.x)}
            cy={ty(spec.contestCircle.y)}
            r={spec.contestCircle.r * Math.min(scaleX, scaleY)}
            fill="rgba(251, 191, 36, 0.1)"
            stroke={spec.contestCircle.color || '#FBBF24'}
            strokeWidth="2.2"
            strokeDasharray="6 4"
          />
          {spec.contestCircle.label && (
            <text
              x={tx(spec.contestCircle.x)}
              y={ty(spec.contestCircle.y) - spec.contestCircle.r * Math.min(scaleX, scaleY) - 8}
              textAnchor="middle"
              fill="#FBBF24"
              fontSize="10.5"
              fontWeight="800"
              fontFamily="monospace"
            >
              {spec.contestCircle.label}
            </text>
          )}
        </g>
      )}

      {/* Cones / Markers (Blueprint Cone Aesthetic matching StrengthMovementDiagram) */}
      {(spec.cones || []).map((c, i) => {
        const cx = tx(c.x);
        const cy = ty(c.y);
        return (
          <g
            key={`cone-${i}`}
            filter={`url(#iiqShadow-${drill.id}-${isThumbnail ? 't' : 'f'})`}
            className={onUpdateDiagram ? 'cursor-grab active:cursor-grabbing hover:brightness-110' : ''}
            onPointerDown={onUpdateDiagram ? (e) => handlePointerDown(e, 'cone', i) : undefined}
            onPointerMove={onUpdateDiagram ? handlePointerMove : undefined}
            onPointerUp={onUpdateDiagram ? handlePointerUp : undefined}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={onRemoveElement ? (e) => { e.stopPropagation(); onRemoveElement('cone', i); } : undefined}
          >
            {onRemoveElement && <title>{`Cone ${i + 1} (Drag to move · Double-click to remove)`}</title>}
            <ellipse cx={cx} cy={cy + 9} rx="10" ry="3.5" fill="#0B1324" stroke="#475569" strokeWidth="1" />
            <polygon points={`${cx - 8},${cy + 8} ${cx},${cy - 10} ${cx + 8},${cy + 8}`} fill="#F97316" stroke="#0B1324" strokeWidth="1.2" />
            <line x1={cx - 3.5} y1={cy - 1} x2={cx + 3.5} y2={cy - 1} stroke="#FBBF24" strokeWidth="2" strokeLinecap="round" />
          </g>
        );
      })}

      {/* CASE 1: DRILL ABC - CONTINUOUS LOOP TRACER */}
      {isDrillAbc && (
        <g>
          {/* Straight Reset Route 1: A -> D */}
          <path
            d={`M ${pA.x} ${pA.y} L ${pD.x} ${pD.y}`}
            fill="none"
            stroke="#EF4444"
            strokeWidth="6"
            strokeDasharray="6 4"
            strokeLinecap="round"
            className={isPaused ? '' : 'iiq-route'}
          />
          {/* Diagonal: D -> B */}
          <path
            d={`M ${pD.x} ${pD.y} L ${pB.x} ${pB.y}`}
            fill="none"
            stroke="#38BDF8"
            strokeWidth="5"
            strokeDasharray="8 6"
            strokeLinecap="round"
            className={isPaused ? '' : 'iiq-route'}
          />
          {/* Diagonal: B -> F */}
          <path
            d={`M ${pB.x} ${pB.y} L ${pF.x} ${pF.y}`}
            fill="none"
            stroke="#38BDF8"
            strokeWidth="5"
            strokeDasharray="8 6"
            strokeLinecap="round"
            className={isPaused ? '' : 'iiq-route'}
          />
          {/* Straight Reset Route 2: F -> C */}
          <path
            d={`M ${pF.x} ${pF.y} L ${pC.x} ${pC.y}`}
            fill="none"
            stroke="#EF4444"
            strokeWidth="6"
            strokeDasharray="6 4"
            strokeLinecap="round"
            className={isPaused ? '' : 'iiq-route'}
          />
          {/* Diagonal: C -> E */}
          <path
            d={`M ${pC.x} ${pC.y} L ${pE.x} ${pE.y}`}
            fill="none"
            stroke="#38BDF8"
            strokeWidth="5"
            strokeDasharray="8 6"
            strokeLinecap="round"
            className={isPaused ? '' : 'iiq-route'}
          />
          {/* Diagonal: E -> A (Loop Complete) */}
          <path
            d={`M ${pE.x} ${pE.y} L ${pA.x} ${pA.y}`}
            fill="none"
            stroke="#38BDF8"
            strokeWidth="5"
            strokeDasharray="8 6"
            strokeLinecap="round"
            className={isPaused ? '' : 'iiq-route'}
          />

          {/* Single Continuous Animated Ball for ABC */}
          <g>
            <animateMotion
              dur={animDur}
              repeatCount="indefinite"
              path={`M ${pA.x} ${pA.y} L ${pD.x} ${pD.y} L ${pB.x} ${pB.y} L ${pF.x} ${pF.y} L ${pC.x} ${pC.y} L ${pE.x} ${pE.y} Z`}
            />
            <circle r="18" fill="rgba(245, 158, 11, 0.45)" filter={`url(#iiqGlowGold-${drill.id})`} />
            <ellipse rx="11" ry="7" fill={`url(#ballGradGold-${drill.id})`} stroke="#451A03" strokeWidth="1.8" />
            <path d="M-7 0 H7 M0 -4 V4" stroke="#FFFFFF" strokeWidth="1.3" />
          </g>
        </g>
      )}

      {/* CASE 2: 5-PERSON DIAMOND - DUAL SYNCHRONIZED LOOPS */}
      {isDiamond && (
        <g>
          {/* Amber Loop (A -> E -> D -> A) */}
          <path
            d={`M ${pA.x} ${pA.y} L ${pE.x} ${pE.y} L ${pD.x} ${pD.y} Z`}
            fill="none"
            stroke="#F59E0B"
            strokeWidth="5.5"
            strokeDasharray="9 6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={isPaused ? '' : 'iiq-route'}
          />
          {/* Sky Blue Loop (B -> E -> C -> B) */}
          <path
            d={`M ${pB.x} ${pB.y} L ${pE.x} ${pE.y} L ${pC.x} ${pC.y} Z`}
            fill="none"
            stroke="#0284C7"
            strokeWidth="5.5"
            strokeDasharray="9 6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={isPaused ? '' : 'iiq-route'}
          />

          {/* Simultaneous Animated Amber Ball */}
          <g>
            <animateMotion
              dur={animDur}
              repeatCount="indefinite"
              path={`M ${pA.x} ${pA.y} L ${pE.x} ${pE.y} L ${pD.x} ${pD.y} Z`}
            />
            <circle r="18" fill="rgba(245, 158, 11, 0.45)" filter={`url(#iiqGlowGold-${drill.id})`} />
            <ellipse rx="10" ry="6" fill={`url(#ballGradGold-${drill.id})`} stroke="#78350F" strokeWidth="1.6" />
            <path d="M-6 0 H6 M0 -3.5 V3.5" stroke="#FFFFFF" strokeWidth="1.2" />
          </g>

          {/* Simultaneous Animated Sky Blue Ball */}
          <g>
            <animateMotion
              dur={animDur}
              repeatCount="indefinite"
              path={`M ${pB.x} ${pB.y} L ${pE.x} ${pE.y} L ${pC.x} ${pC.y} Z`}
            />
            <circle r="18" fill="rgba(56, 189, 248, 0.45)" filter={`url(#iiqGlowBlue-${drill.id})`} />
            <ellipse rx="10" ry="6" fill={`url(#ballGradBlue-${drill.id})`} stroke="#0C4A6E" strokeWidth="1.6" />
            <path d="M-6 0 H6 M0 -3.5 V3.5" stroke="#FFFFFF" strokeWidth="1.2" />
          </g>
        </g>
      )}

      {/* CASE 3: Standard Arrows from Spec for other drills */}
      {!isDrillAbc &&
        !isDiamond &&
        (spec.arrows || []).map((a, i) => {
          const markerId =
            a.color === '#F59E0B' || a.color === '#FBBF24' ? `arrow-gold-${drill.id}` :
            a.color === '#38BDF8' ? `arrow-blue-${drill.id}` :
            a.color === '#34D399' || a.color === '#10B981' ? `arrow-emerald-${drill.id}` :
            a.color === '#A855F7' || a.color === '#8B5CF6' || a.color === '#9333EA' ? `arrow-purple-${drill.id}` :
            a.color === '#EF4444' || a.color === '#F87171' ? `arrow-red-${drill.id}` :
            `arrow-lime-${drill.id}`;
          return (
            <path
              key={`arrow-${i}`}
              d={transformSvgPath(a.path)}
              fill="none"
              stroke={a.color || '#34D399'}
              strokeWidth="4.2"
              strokeDasharray={a.dash || (a.color === '#111827' ? '1 6' : '')}
              strokeLinecap="round"
              strokeLinejoin="round"
              className={isPaused ? '' : 'iiq-route'}
              markerEnd={a.color === '#111827' ? undefined : `url(#${markerId})`}
            />
          );
        })}

      {/* Ball Movement Trail: a faint dotted line connecting the ball's position across every
      step of the drill, so the overall path the ball takes through the sequence is visible
      at a glance (not just the marker for the currently-viewed step). */}
      {!isDrillAbc && !isDiamond && (spec.ballPositions || []).length > 1 && (
        <polyline
          points={(spec.ballPositions || []).map((b) => `${tx(b.x)},${ty(b.y)}`).join(' ')}
          fill="none"
          stroke={isBlueprint ? '#94A3B8' : '#111827'}
          strokeWidth="2"
          strokeDasharray="1 7"
          strokeLinecap="round"
          opacity={isBlueprint ? '0.65' : '0.45'}
        />
      )}

      {/* Universal Animated Ball / Runner Tracer for all other drills */}
      {!isDrillAbc && !isDiamond && (() => {
        const arrows = spec.arrows || [];
        const activeArrow = arrows.length > 0 ? arrows[stepIndex % arrows.length] : null;
        const fallbackPath = (spec.ballPositions || []).length > 1
          ? (spec.ballPositions || []).map((b, idx) => `${idx === 0 ? 'M' : 'L'} ${tx(b.x)} ${ty(b.y)}`).join(' ')
          : arrows.length > 0
          ? arrows.map((a, idx) => `${idx === 0 ? 'M' : 'L'} ${a.path.replace(/^[A-Za-z]\s*/, '')}`).join(' ')
          : 'M 300 260 L 600 260 Z';

        const motionPath = transformSvgPath(activeArrow ? activeArrow.path : fallbackPath);
        const isRunnerDrill = drill.cat === 'Speed & Agility' || drill.cat === 'Running' || drill.id.includes('speed') || drill.id.includes('chase');

        return (
          <g>
            <animateMotion
              dur={animDur}
              repeatCount="indefinite"
              path={motionPath}
              rotate="auto"
            />
            {isRunnerDrill ? (
              <g className={isPaused ? '' : 'iiq-footy'}>
                <circle r="16" fill="rgba(56, 189, 248, 0.35)" filter={`url(#iiqGlowBlue-${drill.id})`} />
                <circle r="9" fill="#0284C7" stroke="#F8FAFC" strokeWidth="2" />
                <polygon points="12,0 4,-5 4,5" fill="#38BDF8" />
              </g>
            ) : (
              <g className={isPaused ? '' : 'iiq-footy'} filter={`url(#iiqShadow-${drill.id}-${isThumbnail ? 't' : 'f'})`}>
                <circle r="17" fill="rgba(251, 191, 36, 0.35)" filter={`url(#iiqGlowGold-${drill.id})`} />
                <ellipse rx="11" ry="6.5" fill={`url(#ballGradClassic-${drill.id})`} stroke="#FCA5A5" strokeWidth="1.5" />
                <path d="M-6 0 H6 M-4 -2.5 V2.5 M0 -3.5 V3.5 M4 -2.5 V2.5" stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" />
              </g>
            )}
          </g>
        );
      })()}

      {/* Players */}
      {(spec.players || []).map((p) => renderPlayer(p))}

      {/* Numbered Waypoint Badges */}
      {(spec.numberedBadges || []).map((b, i) => renderNumberedBadge(b, i))}
      {spec.loopPaths &&
        spec.loopPaths.flatMap((lp) => lp.badges || []).map((b, i) => renderNumberedBadge(b, i + 100))}
    </svg>
  );
}