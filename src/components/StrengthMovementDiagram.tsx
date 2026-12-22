import React, { useEffect, useState } from 'react';
import { Play, Pause, Eye, RotateCcw } from 'lucide-react';
import { MovementDiagramId, StrengthExercise } from '../data/girlsStrengthPrograms';

type DiagramPhaseMode = 'auto' | 'load' | 'drive';

interface StrengthMovementDiagramProps {
  exercise: StrengthExercise;
  phaseMode: DiagramPhaseMode;
  isPaused: boolean;
  showVectors: boolean;
  onTogglePause: () => void;
  onChangePhaseMode: (mode: DiagramPhaseMode) => void;
  onToggleVectors: () => void;
}

interface Pt {
  x: number;
  y: number;
}

interface RigPose {
  head: Pt;
  neck: Pt;
  shoulder: Pt;
  hip: Pt;
  // Front / primary leg
  frontKnee: Pt;
  frontAnkle: Pt;
  frontToe: Pt;
  // Back / secondary leg
  backKnee: Pt;
  backAnkle: Pt;
  backToe: Pt;
  // Arms
  frontElbow: Pt;
  frontHand: Pt;
  backElbow: Pt;
  backHand: Pt;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpPt(a: Pt, b: Pt, t: number): Pt {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

function lerpPose(a: RigPose, b: RigPose, t: number): RigPose {
  return {
    head: lerpPt(a.head, b.head, t),
    neck: lerpPt(a.neck, b.neck, t),
    shoulder: lerpPt(a.shoulder, b.shoulder, t),
    hip: lerpPt(a.hip, b.hip, t),
    frontKnee: lerpPt(a.frontKnee, b.frontKnee, t),
    frontAnkle: lerpPt(a.frontAnkle, b.frontAnkle, t),
    frontToe: lerpPt(a.frontToe, b.frontToe, t),
    backKnee: lerpPt(a.backKnee, b.backKnee, t),
    backAnkle: lerpPt(a.backAnkle, b.backAnkle, t),
    backToe: lerpPt(a.backToe, b.backToe, t),
    frontElbow: lerpPt(a.frontElbow, b.frontElbow, t),
    frontHand: lerpPt(a.frontHand, b.frontHand, t),
    backElbow: lerpPt(a.backElbow, b.backElbow, t),
    backHand: lerpPt(a.backHand, b.backHand, t),
  };
}

function easeInOutCubic(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

const RIG_POSES: Record<MovementDiagramId, { load: RigPose; drive: RigPose }> = {
  wall_sprint_drive: {
    load: {
      head: { x: 406, y: 120 },
      neck: { x: 392, y: 138 },
      shoulder: { x: 386, y: 146 },
      hip: { x: 332, y: 204 },
      frontKnee: { x: 378, y: 186 },
      frontAnkle: { x: 368, y: 230 },
      frontToe: { x: 384, y: 226 },
      backKnee: { x: 304, y: 242 },
      backAnkle: { x: 268, y: 280 },
      backToe: { x: 282, y: 284 },
      frontElbow: { x: 422, y: 146 },
      frontHand: { x: 458, y: 142 },
      backElbow: { x: 420, y: 156 },
      backHand: { x: 458, y: 152 },
    },
    drive: {
      head: { x: 406, y: 120 },
      neck: { x: 392, y: 138 },
      shoulder: { x: 386, y: 146 },
      hip: { x: 332, y: 204 },
      frontKnee: { x: 304, y: 242 },
      frontAnkle: { x: 268, y: 280 },
      frontToe: { x: 282, y: 284 },
      backKnee: { x: 382, y: 184 },
      backAnkle: { x: 372, y: 228 },
      backToe: { x: 388, y: 224 },
      frontElbow: { x: 422, y: 146 },
      frontHand: { x: 458, y: 142 },
      backElbow: { x: 420, y: 156 },
      backHand: { x: 458, y: 152 },
    },
  },
  broad_jump_stick: {
    load: {
      head: { x: 206, y: 156 },
      neck: { x: 194, y: 170 },
      shoulder: { x: 188, y: 178 },
      hip: { x: 144, y: 214 },
      frontKnee: { x: 186, y: 238 },
      frontAnkle: { x: 162, y: 280 },
      frontToe: { x: 180, y: 284 },
      backKnee: { x: 178, y: 240 },
      backAnkle: { x: 156, y: 280 },
      backToe: { x: 174, y: 284 },
      frontElbow: { x: 144, y: 198 },
      frontHand: { x: 112, y: 214 },
      backElbow: { x: 140, y: 202 },
      backHand: { x: 108, y: 218 },
    },
    drive: {
      head: { x: 456, y: 152 },
      neck: { x: 446, y: 168 },
      shoulder: { x: 440, y: 176 },
      hip: { x: 404, y: 212 },
      frontKnee: { x: 444, y: 238 },
      frontAnkle: { x: 426, y: 280 },
      frontToe: { x: 444, y: 284 },
      backKnee: { x: 438, y: 240 },
      backAnkle: { x: 420, y: 280 },
      backToe: { x: 438, y: 284 },
      frontElbow: { x: 472, y: 176 },
      frontHand: { x: 498, y: 164 },
      backElbow: { x: 468, y: 182 },
      backHand: { x: 494, y: 170 },
    },
  },
  goblet_squat: {
    load: {
      head: { x: 326, y: 142 },
      neck: { x: 320, y: 160 },
      shoulder: { x: 318, y: 170 },
      hip: { x: 284, y: 224 },
      frontKnee: { x: 344, y: 228 },
      frontAnkle: { x: 312, y: 280 },
      frontToe: { x: 334, y: 284 },
      backKnee: { x: 336, y: 230 },
      backAnkle: { x: 306, y: 280 },
      backToe: { x: 328, y: 284 },
      frontElbow: { x: 340, y: 204 },
      frontHand: { x: 356, y: 180 },
      backElbow: { x: 334, y: 206 },
      backHand: { x: 352, y: 182 },
    },
    drive: {
      head: { x: 322, y: 86 },
      neck: { x: 318, y: 104 },
      shoulder: { x: 316, y: 114 },
      hip: { x: 312, y: 172 },
      frontKnee: { x: 318, y: 226 },
      frontAnkle: { x: 312, y: 280 },
      frontToe: { x: 334, y: 284 },
      backKnee: { x: 312, y: 226 },
      backAnkle: { x: 306, y: 280 },
      backToe: { x: 328, y: 284 },
      frontElbow: { x: 332, y: 146 },
      frontHand: { x: 346, y: 126 },
      backElbow: { x: 326, y: 148 },
      backHand: { x: 342, y: 128 },
    },
  },
  trap_bar_deadlift: {
    load: {
      head: { x: 334, y: 138 },
      neck: { x: 324, y: 154 },
      shoulder: { x: 318, y: 162 },
      hip: { x: 274, y: 204 },
      frontKnee: { x: 326, y: 230 },
      frontAnkle: { x: 312, y: 280 },
      frontToe: { x: 334, y: 284 },
      backKnee: { x: 320, y: 232 },
      backAnkle: { x: 306, y: 280 },
      backToe: { x: 328, y: 284 },
      frontElbow: { x: 318, y: 194 },
      frontHand: { x: 318, y: 226 },
      backElbow: { x: 312, y: 196 },
      backHand: { x: 312, y: 226 },
    },
    drive: {
      head: { x: 320, y: 84 },
      neck: { x: 316, y: 102 },
      shoulder: { x: 314, y: 112 },
      hip: { x: 312, y: 170 },
      frontKnee: { x: 316, y: 226 },
      frontAnkle: { x: 312, y: 280 },
      frontToe: { x: 334, y: 284 },
      backKnee: { x: 310, y: 226 },
      backAnkle: { x: 306, y: 280 },
      backToe: { x: 328, y: 284 },
      frontElbow: { x: 314, y: 148 },
      frontHand: { x: 314, y: 184 },
      backElbow: { x: 308, y: 148 },
      backHand: { x: 308, y: 184 },
    },
  },
  rdl_hinge: {
    load: {
      head: { x: 368, y: 146 },
      neck: { x: 352, y: 154 },
      shoulder: { x: 342, y: 160 },
      hip: { x: 266, y: 182 },
      frontKnee: { x: 308, y: 230 },
      frontAnkle: { x: 312, y: 280 },
      frontToe: { x: 334, y: 284 },
      backKnee: { x: 302, y: 232 },
      backAnkle: { x: 306, y: 280 },
      backToe: { x: 328, y: 284 },
      frontElbow: { x: 342, y: 194 },
      frontHand: { x: 342, y: 228 },
      backElbow: { x: 336, y: 196 },
      backHand: { x: 336, y: 228 },
    },
    drive: {
      head: { x: 320, y: 84 },
      neck: { x: 316, y: 102 },
      shoulder: { x: 314, y: 112 },
      hip: { x: 312, y: 170 },
      frontKnee: { x: 316, y: 226 },
      frontAnkle: { x: 312, y: 280 },
      frontToe: { x: 334, y: 284 },
      backKnee: { x: 310, y: 226 },
      backAnkle: { x: 306, y: 280 },
      backToe: { x: 328, y: 284 },
      frontElbow: { x: 318, y: 148 },
      frontHand: { x: 320, y: 186 },
      backElbow: { x: 312, y: 148 },
      backHand: { x: 314, y: 186 },
    },
  },
  split_squat: {
    load: {
      head: { x: 320, y: 132 },
      neck: { x: 314, y: 150 },
      shoulder: { x: 310, y: 160 },
      hip: { x: 294, y: 218 },
      frontKnee: { x: 358, y: 222 },
      frontAnkle: { x: 362, y: 280 },
      frontToe: { x: 382, y: 284 },
      backKnee: { x: 274, y: 264 },
      backAnkle: { x: 216, y: 242 },
      backToe: { x: 204, y: 252 },
      frontElbow: { x: 312, y: 196 },
      frontHand: { x: 312, y: 232 },
      backElbow: { x: 304, y: 198 },
      backHand: { x: 304, y: 234 },
    },
    drive: {
      head: { x: 318, y: 92 },
      neck: { x: 314, y: 110 },
      shoulder: { x: 312, y: 120 },
      hip: { x: 308, y: 176 },
      frontKnee: { x: 344, y: 228 },
      frontAnkle: { x: 362, y: 280 },
      frontToe: { x: 382, y: 284 },
      backKnee: { x: 266, y: 226 },
      backAnkle: { x: 216, y: 242 },
      backToe: { x: 204, y: 252 },
      frontElbow: { x: 314, y: 156 },
      frontHand: { x: 316, y: 192 },
      backElbow: { x: 306, y: 158 },
      backHand: { x: 308, y: 194 },
    },
  },
  cmj_vertical_leap: {
    load: {
      head: { x: 332, y: 138 },
      neck: { x: 322, y: 154 },
      shoulder: { x: 316, y: 162 },
      hip: { x: 284, y: 212 },
      frontKnee: { x: 334, y: 232 },
      frontAnkle: { x: 312, y: 280 },
      frontToe: { x: 332, y: 284 },
      backKnee: { x: 328, y: 234 },
      backAnkle: { x: 306, y: 280 },
      backToe: { x: 326, y: 284 },
      frontElbow: { x: 274, y: 184 },
      frontHand: { x: 244, y: 198 },
      backElbow: { x: 270, y: 188 },
      backHand: { x: 240, y: 202 },
    },
    drive: {
      head: { x: 318, y: 54 },
      neck: { x: 318, y: 72 },
      shoulder: { x: 318, y: 82 },
      hip: { x: 316, y: 136 },
      frontKnee: { x: 318, y: 184 },
      frontAnkle: { x: 314, y: 228 },
      frontToe: { x: 324, y: 240 },
      backKnee: { x: 312, y: 184 },
      backAnkle: { x: 308, y: 228 },
      backToe: { x: 318, y: 240 },
      frontElbow: { x: 328, y: 54 },
      frontHand: { x: 338, y: 34 },
      backElbow: { x: 310, y: 56 },
      backHand: { x: 320, y: 36 },
    },
  },
  box_jump_landing: {
    load: {
      head: { x: 256, y: 144 },
      neck: { x: 246, y: 160 },
      shoulder: { x: 242, y: 168 },
      hip: { x: 208, y: 214 },
      frontKnee: { x: 256, y: 234 },
      frontAnkle: { x: 234, y: 280 },
      frontToe: { x: 254, y: 284 },
      backKnee: { x: 250, y: 236 },
      backAnkle: { x: 228, y: 280 },
      backToe: { x: 248, y: 284 },
      frontElbow: { x: 202, y: 192 },
      frontHand: { x: 174, y: 206 },
      backElbow: { x: 198, y: 196 },
      backHand: { x: 170, y: 210 },
    },
    drive: {
      head: { x: 432, y: 80 },
      neck: { x: 424, y: 96 },
      shoulder: { x: 420, y: 104 },
      hip: { x: 392, y: 146 },
      frontKnee: { x: 434, y: 168 },
      frontAnkle: { x: 416, y: 212 },
      frontToe: { x: 436, y: 214 },
      backKnee: { x: 428, y: 170 },
      backAnkle: { x: 410, y: 212 },
      backToe: { x: 430, y: 214 },
      frontElbow: { x: 452, y: 112 },
      frontHand: { x: 478, y: 106 },
      backElbow: { x: 448, y: 116 },
      backHand: { x: 474, y: 110 },
    },
  },
  pogo_elastic_hop: {
    load: {
      head: { x: 318, y: 88 },
      neck: { x: 316, y: 106 },
      shoulder: { x: 316, y: 116 },
      hip: { x: 310, y: 174 },
      frontKnee: { x: 322, y: 226 },
      frontAnkle: { x: 312, y: 274 },
      frontToe: { x: 332, y: 282 },
      backKnee: { x: 316, y: 226 },
      backAnkle: { x: 306, y: 274 },
      backToe: { x: 326, y: 282 },
      frontElbow: { x: 302, y: 148 },
      frontHand: { x: 330, y: 146 },
      backElbow: { x: 298, y: 150 },
      backHand: { x: 326, y: 148 },
    },
    drive: {
      head: { x: 320, y: 48 },
      neck: { x: 318, y: 66 },
      shoulder: { x: 318, y: 76 },
      hip: { x: 316, y: 132 },
      frontKnee: { x: 318, y: 184 },
      frontAnkle: { x: 314, y: 230 },
      frontToe: { x: 326, y: 242 },
      backKnee: { x: 312, y: 184 },
      backAnkle: { x: 308, y: 230 },
      backToe: { x: 320, y: 242 },
      frontElbow: { x: 304, y: 104 },
      frontHand: { x: 338, y: 94 },
      backElbow: { x: 298, y: 106 },
      backHand: { x: 332, y: 96 },
    },
  },
  banded_sprint_start: {
    load: {
      head: { x: 316, y: 144 },
      neck: { x: 302, y: 156 },
      shoulder: { x: 294, y: 162 },
      hip: { x: 248, y: 198 },
      frontKnee: { x: 294, y: 232 },
      frontAnkle: { x: 272, y: 280 },
      frontToe: { x: 290, y: 284 },
      backKnee: { x: 234, y: 238 },
      backAnkle: { x: 204, y: 278 },
      backToe: { x: 218, y: 284 },
      frontElbow: { x: 324, y: 174 },
      frontHand: { x: 344, y: 154 },
      backElbow: { x: 266, y: 182 },
      backHand: { x: 242, y: 174 },
    },
    drive: {
      head: { x: 424, y: 132 },
      neck: { x: 408, y: 144 },
      shoulder: { x: 400, y: 150 },
      hip: { x: 346, y: 188 },
      frontKnee: { x: 394, y: 186 },
      frontAnkle: { x: 382, y: 230 },
      frontToe: { x: 398, y: 226 },
      backKnee: { x: 308, y: 232 },
      backAnkle: { x: 268, y: 278 },
      backToe: { x: 282, y: 284 },
      frontElbow: { x: 432, y: 152 },
      frontHand: { x: 454, y: 132 },
      backElbow: { x: 368, y: 174 },
      backHand: { x: 342, y: 176 },
    },
  },
  hip_thrust_bridge: {
    load: {
      head: { x: 228, y: 196 },
      neck: { x: 242, y: 210 },
      shoulder: { x: 252, y: 216 },
      hip: { x: 306, y: 258 },
      frontKnee: { x: 362, y: 218 },
      frontAnkle: { x: 374, y: 280 },
      frontToe: { x: 394, y: 284 },
      backKnee: { x: 356, y: 220 },
      backAnkle: { x: 368, y: 280 },
      backToe: { x: 388, y: 284 },
      frontElbow: { x: 274, y: 236 },
      frontHand: { x: 304, y: 246 },
      backElbow: { x: 270, y: 238 },
      backHand: { x: 300, y: 248 },
    },
    drive: {
      head: { x: 224, y: 190 },
      neck: { x: 242, y: 204 },
      shoulder: { x: 252, y: 212 },
      hip: { x: 314, y: 212 },
      frontKnee: { x: 372, y: 212 },
      frontAnkle: { x: 374, y: 280 },
      frontToe: { x: 394, y: 284 },
      backKnee: { x: 366, y: 214 },
      backAnkle: { x: 368, y: 280 },
      backToe: { x: 388, y: 284 },
      frontElbow: { x: 282, y: 216 },
      frontHand: { x: 314, y: 202 },
      backElbow: { x: 278, y: 218 },
      backHand: { x: 310, y: 204 },
    },
  },
  db_push_press: {
    load: {
      head: { x: 322, y: 108 },
      neck: { x: 318, y: 126 },
      shoulder: { x: 316, y: 136 },
      hip: { x: 304, y: 194 },
      frontKnee: { x: 332, y: 234 },
      frontAnkle: { x: 312, y: 280 },
      frontToe: { x: 334, y: 284 },
      backKnee: { x: 326, y: 236 },
      backAnkle: { x: 306, y: 280 },
      backToe: { x: 328, y: 284 },
      frontElbow: { x: 336, y: 158 },
      frontHand: { x: 332, y: 130 },
      backElbow: { x: 330, y: 160 },
      backHand: { x: 326, y: 132 },
    },
    drive: {
      head: { x: 318, y: 80 },
      neck: { x: 316, y: 98 },
      shoulder: { x: 316, y: 108 },
      hip: { x: 312, y: 166 },
      frontKnee: { x: 316, y: 222 },
      frontAnkle: { x: 312, y: 276 },
      frontToe: { x: 330, y: 284 },
      backKnee: { x: 310, y: 222 },
      backAnkle: { x: 306, y: 276 },
      backToe: { x: 324, y: 284 },
      frontElbow: { x: 320, y: 82 },
      frontHand: { x: 322, y: 54 },
      backElbow: { x: 310, y: 84 },
      backHand: { x: 312, y: 56 },
    },
  },
  marking_jump_catch: {
    load: {
      head: { x: 266, y: 138 },
      neck: { x: 258, y: 154 },
      shoulder: { x: 254, y: 162 },
      hip: { x: 226, y: 208 },
      frontKnee: { x: 274, y: 230 },
      frontAnkle: { x: 256, y: 280 },
      frontToe: { x: 276, y: 284 },
      backKnee: { x: 236, y: 236 },
      backAnkle: { x: 202, y: 276 },
      backToe: { x: 218, y: 284 },
      frontElbow: { x: 218, y: 186 },
      frontHand: { x: 188, y: 198 },
      backElbow: { x: 214, y: 190 },
      backHand: { x: 184, y: 202 },
    },
    drive: {
      head: { x: 342, y: 74 },
      neck: { x: 342, y: 92 },
      shoulder: { x: 342, y: 102 },
      hip: { x: 338, y: 156 },
      frontKnee: { x: 368, y: 180 },
      frontAnkle: { x: 356, y: 222 },
      frontToe: { x: 368, y: 232 },
      backKnee: { x: 328, y: 200 },
      backAnkle: { x: 320, y: 240 },
      backToe: { x: 330, y: 250 },
      frontElbow: { x: 354, y: 66 },
      frontHand: { x: 364, y: 40 },
      backElbow: { x: 336, y: 68 },
      backHand: { x: 348, y: 42 },
    },
  },
  skater_bound_cut: {
    load: {
      head: { x: 206, y: 146 },
      neck: { x: 202, y: 164 },
      shoulder: { x: 202, y: 172 },
      hip: { x: 188, y: 218 },
      frontKnee: { x: 224, y: 236 },
      frontAnkle: { x: 204, y: 280 },
      frontToe: { x: 224, y: 284 },
      backKnee: { x: 170, y: 248 },
      backAnkle: { x: 148, y: 268 },
      backToe: { x: 162, y: 274 },
      frontElbow: { x: 232, y: 184 },
      frontHand: { x: 258, y: 174 },
      backElbow: { x: 176, y: 194 },
      backHand: { x: 158, y: 212 },
    },
    drive: {
      head: { x: 432, y: 122 },
      neck: { x: 426, y: 140 },
      shoulder: { x: 424, y: 148 },
      hip: { x: 416, y: 198 },
      frontKnee: { x: 444, y: 234 },
      frontAnkle: { x: 426, y: 280 },
      frontToe: { x: 446, y: 284 },
      backKnee: { x: 384, y: 236 },
      backAnkle: { x: 356, y: 256 },
      backToe: { x: 368, y: 266 },
      frontElbow: { x: 404, y: 168 },
      frontHand: { x: 434, y: 160 },
      backElbow: { x: 446, y: 168 },
      backHand: { x: 468, y: 182 },
    },
  },
  single_leg_bound: {
    load: {
      head: { x: 214, y: 112 },
      neck: { x: 204, y: 128 },
      shoulder: { x: 198, y: 138 },
      hip: { x: 176, y: 192 },
      frontKnee: { x: 218, y: 196 },
      frontAnkle: { x: 206, y: 236 },
      frontToe: { x: 222, y: 234 },
      backKnee: { x: 168, y: 238 },
      backAnkle: { x: 148, y: 280 },
      backToe: { x: 166, y: 284 },
      frontElbow: { x: 228, y: 146 },
      frontHand: { x: 248, y: 126 },
      backElbow: { x: 164, y: 158 },
      backHand: { x: 140, y: 172 },
    },
    drive: {
      head: { x: 398, y: 80 },
      neck: { x: 388, y: 96 },
      shoulder: { x: 384, y: 106 },
      hip: { x: 362, y: 156 },
      frontKnee: { x: 418, y: 156 },
      frontAnkle: { x: 412, y: 202 },
      frontToe: { x: 428, y: 198 },
      backKnee: { x: 320, y: 196 },
      backAnkle: { x: 282, y: 228 },
      backToe: { x: 290, y: 238 },
      frontElbow: { x: 356, y: 128 },
      frontHand: { x: 332, y: 140 },
      backElbow: { x: 418, y: 112 },
      backHand: { x: 440, y: 92 },
    },
  },
  depth_drop_rebound: {
    load: {
      head: { x: 208, y: 66 },
      neck: { x: 204, y: 84 },
      shoulder: { x: 202, y: 92 },
      hip: { x: 198, y: 144 },
      frontKnee: { x: 208, y: 186 },
      frontAnkle: { x: 204, y: 224 },
      frontToe: { x: 222, y: 228 },
      backKnee: { x: 200, y: 188 },
      backAnkle: { x: 198, y: 224 },
      backToe: { x: 216, y: 228 },
      frontElbow: { x: 208, y: 118 },
      frontHand: { x: 228, y: 122 },
      backElbow: { x: 202, y: 120 },
      backHand: { x: 222, y: 124 },
    },
    drive: {
      head: { x: 360, y: 64 },
      neck: { x: 358, y: 82 },
      shoulder: { x: 358, y: 92 },
      hip: { x: 354, y: 146 },
      frontKnee: { x: 362, y: 190 },
      frontAnkle: { x: 356, y: 232 },
      frontToe: { x: 368, y: 242 },
      backKnee: { x: 354, y: 190 },
      backAnkle: { x: 348, y: 232 },
      backToe: { x: 360, y: 242 },
      frontElbow: { x: 368, y: 62 },
      frontHand: { x: 376, y: 38 },
      backElbow: { x: 350, y: 64 },
      backHand: { x: 358, y: 40 },
    },
  },
};

export const StrengthMovementDiagram: React.FC<StrengthMovementDiagramProps> = ({
  exercise,
  phaseMode,
  isPaused,
  showVectors,
  onTogglePause,
  onChangePhaseMode,
  onToggleVectors,
}) => {
  const [rawPhase, setRawPhase] = useState<number>(0);

  // Smooth ping-pong animation loop with holds at Load (0) and Drive (1)
  useEffect(() => {
    if (phaseMode === 'load') {
      setRawPhase(0);
      return;
    }
    if (phaseMode === 'drive') {
      setRawPhase(1);
      return;
    }
    if (isPaused) return;

    let rafId = 0;
    const startTime = performance.now();
    const cycleMs = 3400; // 0..0.22 dwell load -> 0.22..0.52 drive up -> 0.52..0.76 dwell peak -> 0.76..1.0 return

    const tick = (now: number) => {
      const elapsed = (now - startTime) % cycleMs;
      const p = elapsed / cycleMs;
      let t = 0;
      if (p < 0.22) {
        t = 0;
      } else if (p < 0.52) {
        t = easeInOutCubic((p - 0.22) / 0.3);
      } else if (p < 0.76) {
        t = 1;
      } else {
        t = 1 - easeInOutCubic((p - 0.76) / 0.24);
      }
      setRawPhase(t);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [phaseMode, isPaused, exercise.id]);

  const activeT = phaseMode === 'load' ? 0 : phaseMode === 'drive' ? 1 : rawPhase;
  const isDriveActive = activeT >= 0.5;
  const rig = RIG_POSES[exercise.diagramId];
  const pose = lerpPose(rig.load, rig.drive, activeT);

  const renderDumbbell = (center: Pt, radius = 6, color = '#94A3B8') => (
    <g>
      <rect x={center.x - 10} y={center.y - 2.5} width={20} height={5} rx={2} fill="#CBD5E1" />
      <rect x={center.x - 11} y={center.y - radius} width={5} height={radius * 2} rx={1.5} fill={color} stroke="#0F172A" strokeWidth={1} />
      <rect x={center.x + 6} y={center.y - radius} width={5} height={radius * 2} rx={1.5} fill={color} stroke="#0F172A" strokeWidth={1} />
    </g>
  );

  const renderBarbellSide = (hand: Pt, plateRadius = 19) => (
    <g>
      <circle cx={hand.x} cy={hand.y} r={plateRadius} fill="#1E293B" stroke="#38BDF8" strokeWidth={2.5} />
      <circle cx={hand.x} cy={hand.y} r={plateRadius * 0.45} fill="#0F172A" stroke="#64748B" strokeWidth={1.5} />
      <circle cx={hand.x} cy={hand.y} r={4} fill="#E2E8F0" />
    </g>
  );

  return (
    <div className="bg-[#0B1324] rounded-3xl border border-slate-800 overflow-hidden shadow-lg">
      {/* Top Stage Header */}
      <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-sky-400 whitespace-nowrap">
            Biomechanics Stage
          </span>
          <span className="text-slate-600">·</span>
          <span className="text-xs font-bold text-slate-200 truncate">
            {isDriveActive ? `Phase 2: ${exercise.phase2Label}` : `Phase 1: ${exercise.phase1Label}`}
          </span>
        </div>
        <span className="text-[11px] font-mono tabular-nums text-amber-300 font-semibold whitespace-nowrap">
          {exercise.angleCallout}
        </span>
      </div>

      {/* Main Blueprint SVG Canvas */}
      <div className="relative w-full aspect-[16/9] min-h-[280px] max-h-[440px] select-none">
        <svg viewBox="0 0 640 340" className="w-full h-full block" role="img" aria-label={`${exercise.name} biomechanical diagram`}>
          <defs>
            <pattern id="strengthBlueprintGrid" width="24" height="24" patternUnits="userSpaceOnUse">
              <path d="M 24 0 L 0 0 0 24" fill="none" stroke="rgba(148,163,184,0.08)" strokeWidth="1" />
            </pattern>
            <marker id="vecArrowEmerald" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L7,3 L0,6 Z" fill="#34D399" />
            </marker>
            <marker id="vecArrowAmber" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L7,3 L0,6 Z" fill="#FBBF24" />
            </marker>
            <marker id="vecArrowSky" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L7,3 L0,6 Z" fill="#38BDF8" />
            </marker>
          </defs>

          {/* Background Grid */}
          <rect width="640" height="340" fill="#0B1324" />
          <rect width="640" height="340" fill="url(#strengthBlueprintGrid)" />

          {/* Floor Line & Depth Zone */}
          <line x1="36" y1="286" x2="604" y2="286" stroke="#334155" strokeWidth="2" />
          <line x1="36" y1="288" x2="604" y2="288" stroke="rgba(56,189,248,0.18)" strokeWidth="4" />

          {/* Context Equipment Behind Athlete */}
          {exercise.diagramId === 'wall_sprint_drive' && (
            <g>
              <rect x="462" y="42" width="22" height="244" fill="#1E293B" stroke="#475569" strokeWidth="1.5" />
              <line x1="462" y1="42" x2="462" y2="286" stroke="#38BDF8" strokeWidth="2" />
              <text x="473" y="34" textAnchor="middle" fill="#94A3B8" fontSize="10" fontWeight="700" fontFamily="monospace">WALL</text>
              {/* 45° Angle reference line */}
              <line x1="268" y1="284" x2="424" y2="128" stroke="rgba(251,191,36,0.35)" strokeWidth="1.5" strokeDasharray="5 4" />
              <text x="242" y="274" fill="#FBBF24" fontSize="10" fontWeight="700" fontFamily="monospace">45°</text>
            </g>
          )}

          {exercise.diagramId === 'broad_jump_stick' && (
            <g>
              {/* Start & Landing Cones */}
              <polygon points="154,286 164,264 174,286" fill="#F97316" />
              <polygon points="414,286 424,264 434,286" fill="#34D399" />
              <line x1="164" y1="298" x2="424" y2="298" stroke="#64748B" strokeWidth="1.5" strokeDasharray="3 3" />
              <text x="294" y="312" textAnchor="middle" fill="#94A3B8" fontSize="10" fontFamily="monospace">MAX HORIZONTAL PROJECTION</text>
              {showVectors && (
                <path
                  d="M 150 206 Q 290 88 418 202"
                  fill="none"
                  stroke="#34D399"
                  strokeWidth="2"
                  strokeDasharray="6 4"
                  markerEnd="url(#vecArrowEmerald)"
                />
              )}
            </g>
          )}

          {exercise.diagramId === 'box_jump_landing' && (
            <g>
              <rect x="364" y="214" width="114" height="72" rx="4" fill="#1E293B" stroke="#475569" strokeWidth="2" />
              <rect x="364" y="214" width="114" height="8" rx="2" fill="#38BDF8" opacity="0.45" />
              <text x="421" y="256" textAnchor="middle" fill="#CBD5E1" fontSize="11" fontWeight="700" fontFamily="monospace">PLYO BOX</text>
              <text x="421" y="270" textAnchor="middle" fill="#94A3B8" fontSize="9.5" fontFamily="monospace">35–50 cm · STEP DOWN</text>
              {showVectors && (
                <path
                  d="M 220 204 Q 315 62 404 142"
                  fill="none"
                  stroke="#FBBF24"
                  strokeWidth="2"
                  strokeDasharray="5 4"
                  markerEnd="url(#vecArrowAmber)"
                />
              )}
            </g>
          )}

          {exercise.diagramId === 'cmj_vertical_leap' && (
            <g>
              {/* Overhead Vertical Leap Marker */}
              <line x1="354" y1="22" x2="354" y2="286" stroke="rgba(148,163,184,0.22)" strokeWidth="1.5" strokeDasharray="4 4" />
              <rect x="342" y="24" width="54" height="10" rx="2" fill="#34D399" opacity="0.85" />
              <text x="404" y="33" fill="#34D399" fontSize="10" fontWeight="700" fontFamily="monospace">PEAK REACH</text>
              {[80, 140, 200].map((yTick) => (
                <line key={yTick} x1="348" y1={yTick} x2="360" y2={yTick} stroke="#475569" strokeWidth="1.5" />
              ))}
            </g>
          )}

          {exercise.diagramId === 'pogo_elastic_hop' && (
            <g>
              <polygon points="246,286 254,268 262,286" fill="#F97316" />
              <polygon points="374,286 382,268 390,286" fill="#F97316" />
              {/* Spring graphic under ankles */}
              <path
                d={`M ${pose.frontAnkle.x} ${pose.frontAnkle.y + 8} l -5 5 l 10 5 l -10 5 l 10 5`}
                fill="none"
                stroke="#34D399"
                strokeWidth="1.8"
                opacity={isDriveActive ? 0.45 : 0.95}
              />
              <text x="318" y="308" textAnchor="middle" fill="#38BDF8" fontSize="10" fontFamily="monospace">
                STIFF ANKLE SPRING (&lt; 200 ms)
              </text>
            </g>
          )}

          {exercise.diagramId === 'banded_sprint_start' && (
            <g>
              <rect x="84" y="138" width="12" height="148" rx="2" fill="#334155" />
              <line x1="96" y1="194" x2={pose.hip.x} y2={pose.hip.y} stroke="#F97316" strokeWidth="3.5" strokeDasharray={isDriveActive ? 'none' : '8 3'} />
              <text x="90" y="130" textAnchor="middle" fill="#94A3B8" fontSize="9.5" fontFamily="monospace">ANCHOR</text>
              <text x={(96 + pose.hip.x) / 2} y="182" textAnchor="middle" fill="#FB923C" fontSize="9.5" fontWeight="700" fontFamily="monospace">BAND TENSION</text>
            </g>
          )}

          {exercise.diagramId === 'split_squat' && (
            <g>
              <rect x="176" y="248" width="66" height="38" rx="3" fill="#1E293B" stroke="#475569" strokeWidth="2" />
              <text x="209" y="271" textAnchor="middle" fill="#94A3B8" fontSize="9.5" fontFamily="monospace">STEP / BENCH</text>
            </g>
          )}

          {exercise.diagramId === 'hip_thrust_bridge' && (
            <g>
              <rect x="176" y="218" width="76" height="68" rx="4" fill="#1E293B" stroke="#475569" strokeWidth="2" />
              <text x="214" y="256" textAnchor="middle" fill="#94A3B8" fontSize="9.5" fontFamily="monospace">BENCH</text>
            </g>
          )}

          {exercise.diagramId === 'trap_bar_deadlift' && (
            <g>
              {/* Trap bar frame behind & around legs */}
              <line
                x1={pose.frontHand.x - 42}
                y1={pose.frontHand.y}
                x2={pose.frontHand.x + 42}
                y2={pose.frontHand.y}
                stroke="#64748B"
                strokeWidth="4"
                strokeLinecap="round"
              />
            </g>
          )}

          {exercise.diagramId === 'marking_jump_catch' && (
            <g>
              {/* Approach marker line & overhead contested ball target */}
              <polygon points="246,286 254,268 262,286" fill="#F97316" />
              <line x1="356" y1="24" x2="356" y2="286" stroke="rgba(148,163,184,0.18)" strokeWidth="1.5" strokeDasharray="4 4" />
              {/* Sherrin-style oval AFL football at peak catch height */}
              <g transform={`translate(${isDriveActive ? 356 : 368}, ${isDriveActive ? 34 : 46}) rotate(-18)`}>
                <ellipse cx="0" cy="0" rx="19" ry="11.5" fill="#DC2626" stroke="#FCA5A5" strokeWidth="1.6" />
                <line x1="-8" y1="0" x2="8" y2="0" stroke="#FFF7ED" strokeWidth="1.6" />
                <line x1="-4" y1="-3" x2="-4" y2="3" stroke="#FFF7ED" strokeWidth="1.2" />
                <line x1="0" y1="-3" x2="0" y2="3" stroke="#FFF7ED" strokeWidth="1.2" />
                <line x1="4" y1="-3" x2="4" y2="3" stroke="#FFF7ED" strokeWidth="1.2" />
              </g>
              <text x="390" y="34" fill="#FBBF24" fontSize="10" fontWeight="700" fontFamily="monospace">
                HIGH-POINT MARK
              </text>
              {showVectors && (
                <path
                  d="M 248 206 Q 294 98 338 112"
                  fill="none"
                  stroke="#34D399"
                  strokeWidth="2"
                  strokeDasharray="5 4"
                  markerEnd="url(#vecArrowEmerald)"
                />
              )}
            </g>
          )}

          {exercise.diagramId === 'skater_bound_cut' && (
            <g>
              <polygon points="196,286 204,264 212,286" fill="#F97316" />
              <polygon points="418,286 426,264 434,286" fill="#34D399" />
              <line x1="204" y1="298" x2="426" y2="298" stroke="#64748B" strokeWidth="1.5" strokeDasharray="3 3" />
              <text x="315" y="312" textAnchor="middle" fill="#94A3B8" fontSize="10" fontFamily="monospace">
                LATERAL BOUND · STACKED STICK LANDING
              </text>
              {showVectors && (
                <path
                  d="M 206 196 Q 316 116 414 186"
                  fill="none"
                  stroke="#FBBF24"
                  strokeWidth="2.2"
                  strokeDasharray="6 4"
                  markerEnd="url(#vecArrowAmber)"
                />
              )}
            </g>
          )}

          {exercise.diagramId === 'single_leg_bound' && (
            <g>
              {/* Low collapsible mini-hurdles */}
              {[228, 304, 380, 456].map((hx) => (
                <g key={hx}>
                  <line x1={hx} y1="262" x2={hx} y2="286" stroke="#F97316" strokeWidth="3" strokeLinecap="round" />
                  <line x1={hx - 8} y1="262" x2={hx + 8} y2="262" stroke="#FBBF24" strokeWidth="2.5" strokeLinecap="round" />
                </g>
              ))}
              <text x="342" y="308" textAnchor="middle" fill="#38BDF8" fontSize="10" fontFamily="monospace">
                SINGLE-LEG BOUND · ELASTIC FLIGHT OVER HURDLES
              </text>
              {showVectors && (
                <path
                  d="M 184 196 Q 278 104 374 166"
                  fill="none"
                  stroke="#34D399"
                  strokeWidth="2"
                  strokeDasharray="6 4"
                  markerEnd="url(#vecArrowEmerald)"
                />
              )}
            </g>
          )}

          {exercise.diagramId === 'depth_drop_rebound' && (
            <g>
              <rect x="148" y="228" width="96" height="58" rx="4" fill="#1E293B" stroke="#475569" strokeWidth="2" />
              <rect x="148" y="228" width="96" height="7" rx="2" fill="#FBBF24" opacity="0.55" />
              <text x="196" y="256" textAnchor="middle" fill="#CBD5E1" fontSize="10.5" fontWeight="700" fontFamily="monospace">DROP STEP</text>
              <text x="196" y="270" textAnchor="middle" fill="#94A3B8" fontSize="9" fontFamily="monospace">20–35 cm</text>
              {showVectors && (
                <path
                  d="M 224 194 Q 276 236 336 276"
                  fill="none"
                  stroke="#FBBF24"
                  strokeWidth="2"
                  strokeDasharray="4 3"
                  markerEnd="url(#vecArrowAmber)"
                />
              )}
            </g>
          )}

          {/* Back / Far Leg (dimmer depth shading) */}
          <g stroke="#475569" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <line x1={pose.hip.x} y1={pose.hip.y} x2={pose.backKnee.x} y2={pose.backKnee.y} />
            <line x1={pose.backKnee.x} y1={pose.backKnee.y} x2={pose.backAnkle.x} y2={pose.backAnkle.y} />
            <line x1={pose.backAnkle.x} y1={pose.backAnkle.y} x2={pose.backToe.x} y2={pose.backToe.y} strokeWidth="7" />
          </g>

          {/* Back Arm */}
          <g stroke="#64748B" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <line x1={pose.shoulder.x} y1={pose.shoulder.y} x2={pose.backElbow.x} y2={pose.backElbow.y} />
            <line x1={pose.backElbow.x} y1={pose.backElbow.y} x2={pose.backHand.x} y2={pose.backHand.y} />
          </g>

          {/* Torso & Neck */}
          <g stroke="#E2E8F0" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <line x1={pose.hip.x} y1={pose.hip.y} x2={pose.shoulder.x} y2={pose.shoulder.y} />
            <line x1={pose.shoulder.x} y1={pose.shoulder.y} x2={pose.neck.x} y2={pose.neck.y} strokeWidth="7" />
          </g>

          {/* Athlete Head + Ponytail Silhouette Accent */}
          <circle cx={pose.head.x} cy={pose.head.y} r="13" fill="#E2E8F0" stroke="#0F172A" strokeWidth="2" />
          <path
            d={`M ${pose.head.x - 10} ${pose.head.y - 3} Q ${pose.head.x - 21} ${pose.head.y + 4} ${pose.head.x - 17} ${pose.head.y + 15}`}
            fill="none"
            stroke="#38BDF8"
            strokeWidth="3.5"
            strokeLinecap="round"
          />

          {/* Front / Near Leg (bright highlight) */}
          <g stroke="#38BDF8" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <line x1={pose.hip.x} y1={pose.hip.y} x2={pose.frontKnee.x} y2={pose.frontKnee.y} />
            <line x1={pose.frontKnee.x} y1={pose.frontKnee.y} x2={pose.frontAnkle.x} y2={pose.frontAnkle.y} />
            <line x1={pose.frontAnkle.x} y1={pose.frontAnkle.y} x2={pose.frontToe.x} y2={pose.frontToe.y} strokeWidth="7.5" />
          </g>

          {/* Joint Markers */}
          {[pose.shoulder, pose.hip, pose.frontKnee, pose.frontAnkle].map((j, idx) => (
            <circle key={idx} cx={j.x} cy={j.y} r="4.5" fill="#0B1324" stroke="#FBBF24" strokeWidth="2" />
          ))}

          {/* Front Arm */}
          <g stroke="#F8FAFC" strokeWidth="7.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <line x1={pose.shoulder.x} y1={pose.shoulder.y} x2={pose.frontElbow.x} y2={pose.frontElbow.y} />
            <line x1={pose.frontElbow.x} y1={pose.frontElbow.y} x2={pose.frontHand.x} y2={pose.frontHand.y} />
          </g>

          {/* Equipment Overlays In Hands / Hips */}
          {exercise.diagramId === 'goblet_squat' && (
            <g>
              <rect
                x={pose.frontHand.x - 8}
                y={pose.frontHand.y - 10}
                width="16"
                height="20"
                rx="4"
                fill="#F59E0B"
                stroke="#0F172A"
                strokeWidth="1.5"
              />
              <text x={pose.frontHand.x + 15} y={pose.frontHand.y + 3} fill="#FBBF24" fontSize="9.5" fontWeight="700" fontFamily="monospace">
                GOBLET DB/KB
              </text>
            </g>
          )}

          {exercise.diagramId === 'trap_bar_deadlift' && (
            <g>
              {renderBarbellSide({ x: pose.frontHand.x - 42, y: pose.frontHand.y }, 16)}
              {renderBarbellSide({ x: pose.frontHand.x + 42, y: pose.frontHand.y }, 16)}
              <line
                x1={pose.frontHand.x - 26}
                y1={pose.frontHand.y}
                x2={pose.frontHand.x + 26}
                y2={pose.frontHand.y}
                stroke="#E2E8F0"
                strokeWidth="4"
              />
            </g>
          )}

          {exercise.diagramId === 'rdl_hinge' && (
            <g>
              {renderDumbbell(pose.frontHand, 8, '#38BDF8')}
              {renderDumbbell(pose.backHand, 7, '#64748B')}
            </g>
          )}

          {(exercise.diagramId === 'split_squat' || exercise.diagramId === 'db_push_press') && (
            <g>
              {renderDumbbell(pose.frontHand, 7, '#F59E0B')}
              {renderDumbbell(pose.backHand, 6, '#94A3B8')}
            </g>
          )}

          {exercise.diagramId === 'hip_thrust_bridge' && (
            <g>
              {renderBarbellSide(pose.hip, 17)}
            </g>
          )}

          {/* Ground Reaction Force & Coaching Vectors */}
          {showVectors && (
            <g>
              {(exercise.diagramId === 'goblet_squat' ||
                exercise.diagramId === 'trap_bar_deadlift' ||
                exercise.diagramId === 'cmj_vertical_leap' ||
                exercise.diagramId === 'pogo_elastic_hop' ||
                exercise.diagramId === 'db_push_press' ||
                exercise.diagramId === 'split_squat' ||
                exercise.diagramId === 'marking_jump_catch' ||
                exercise.diagramId === 'depth_drop_rebound') && (
                <g>
                  <line
                    x1={pose.frontAnkle.x}
                    y1={284}
                    x2={pose.frontAnkle.x}
                    y2={isDriveActive ? 228 : 254}
                    stroke="#34D399"
                    strokeWidth="2.5"
                    markerEnd="url(#vecArrowEmerald)"
                  />
                  <text
                    x={pose.frontAnkle.x + 12}
                    y={266}
                    fill="#34D399"
                    fontSize="10"
                    fontWeight="700"
                    fontFamily="monospace"
                  >
                    {exercise.diagramId === 'depth_drop_rebound'
                      ? 'REBOUND GRF ↑'
                      : exercise.diagramId === 'marking_jump_catch'
                      ? 'MARKING LEAP ↑'
                      : 'VERTICAL GRF ↑'}
                  </text>
                </g>
              )}

              {(exercise.diagramId === 'wall_sprint_drive' || exercise.diagramId === 'banded_sprint_start') && (
                <g>
                  <line
                    x1={pose.hip.x - 10}
                    y1={pose.hip.y - 18}
                    x2={pose.hip.x + 48}
                    y2={pose.hip.y - 60}
                    stroke="#34D399"
                    strokeWidth="2.5"
                    markerEnd="url(#vecArrowEmerald)"
                  />
                  <text
                    x={pose.hip.x + 4}
                    y={pose.hip.y - 54}
                    fill="#34D399"
                    fontSize="10"
                    fontWeight="700"
                    fontFamily="monospace"
                  >
                    FORWARD DRIVE ↗
                  </text>
                </g>
              )}

              {exercise.diagramId === 'rdl_hinge' && (
                <g>
                  <line
                    x1={pose.hip.x}
                    y1={pose.hip.y - 24}
                    x2={isDriveActive ? 324 : 244}
                    y2={pose.hip.y - 24}
                    stroke="#FBBF24"
                    strokeWidth="2.5"
                    markerEnd="url(#vecArrowAmber)"
                  />
                  <text x={246} y={pose.hip.y - 34} fill="#FBBF24" fontSize="10" fontWeight="700" fontFamily="monospace">
                    {isDriveActive ? 'SNAP HIPS FORWARD →' : '← PUSH HIPS BACK'}
                  </text>
                </g>
              )}

              {exercise.diagramId === 'hip_thrust_bridge' && (
                <g>
                  <line
                    x1={pose.hip.x}
                    y1={276}
                    x2={pose.hip.x}
                    y2={228}
                    stroke="#34D399"
                    strokeWidth="2.5"
                    markerEnd="url(#vecArrowEmerald)"
                  />
                  <text x={pose.hip.x + 14} y={258} fill="#34D399" fontSize="10" fontWeight="700" fontFamily="monospace">
                    GLUTE LOCK ↑
                  </text>
                </g>
              )}
            </g>
          )}

          {/* Optional Frontal-Plane Knee Alignment Check Inset (ACL / Knee-Valgus Safety) */}
          {exercise.showKneeCheck && (
            <g transform="translate(494, 16)">
              <rect width="132" height="94" rx="10" fill="rgba(15,23,42,0.92)" stroke="#334155" strokeWidth="1.2" />
              <text x="66" y="16" textAnchor="middle" fill="#E2E8F0" fontSize="8.5" fontWeight="700" fontFamily="monospace">
                KNEE ALIGNMENT CHECK
              </text>

              {/* Left = Good Neutral */}
              <text x="34" y="30" textAnchor="middle" fill="#34D399" fontSize="8" fontWeight="700" fontFamily="monospace">
                ✓ STACKED
              </text>
              <line x1="23" y1="38" x2="23" y2="76" stroke="#34D399" strokeWidth="2.5" />
              <line x1="45" y1="38" x2="45" y2="76" stroke="#34D399" strokeWidth="2.5" />
              <circle cx="23" cy="56" r="2.8" fill="#34D399" />
              <circle cx="45" cy="56" r="2.8" fill="#34D399" />

              {/* Divider */}
              <line x1="66" y1="26" x2="66" y2="82" stroke="#334155" strokeWidth="1" />

              {/* Right = Valgus Warning */}
              <text x="99" y="30" textAnchor="middle" fill="#F87171" fontSize="8" fontWeight="700" fontFamily="monospace">
                ✕ INWARD
              </text>
              <polyline points="86,38 95,56 86,76" fill="none" stroke="#F87171" strokeWidth="2.5" />
              <polyline points="112,38 103,56 112,76" fill="none" stroke="#F87171" strokeWidth="2.5" />
              <circle cx="95" cy="56" r="2.8" fill="#F87171" />
              <circle cx="103" cy="56" r="2.8" fill="#F87171" />
            </g>
          )}
        </svg>
      </div>

      {/* Stage Transport & Inspection Controls */}
      <div className="px-4 py-2.5 bg-slate-900 border-t border-slate-800 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              if (phaseMode !== 'auto') {
                onChangePhaseMode('auto');
              } else {
                onTogglePause();
              }
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-black transition cursor-pointer whitespace-nowrap"
          >
            {phaseMode === 'auto' && !isPaused ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{phaseMode === 'auto' && !isPaused ? 'Pause' : 'Animate'}</span>
          </button>

          <button
            type="button"
            onClick={() => onChangePhaseMode('load')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
              phaseMode === 'load'
                ? 'bg-amber-400 text-slate-950'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            1 · {exercise.phase1Label}
          </button>

          <button
            type="button"
            onClick={() => onChangePhaseMode('drive')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
              phaseMode === 'drive'
                ? 'bg-emerald-400 text-slate-950'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            2 · {exercise.phase2Label}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleVectors}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
              showVectors
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Force Vectors</span>
          </button>
          {phaseMode !== 'auto' && (
            <button
              type="button"
              onClick={() => onChangePhaseMode('auto')}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700 text-xs font-bold transition cursor-pointer whitespace-nowrap"
              title="Resume Continuous Loop"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Loop</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default StrengthMovementDiagram;
