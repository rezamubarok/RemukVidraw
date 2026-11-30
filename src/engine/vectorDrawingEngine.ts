import type {
  VectorDrawingBlueprint,
  VectorPrimitive,
  VectorStepGroup,
} from '../types/project';

export interface Point2D {
  x: number;
  y: number;
}

export interface CompiledStroke {
  id: number;
  stage: 1 | 2 | 3 | 4;
  points: Point2D[];
  length: number;
  strokeColor: string;
  lineWidth: number;
  fillAfterDraw?: string;
  fillOpacity?: number;
  /** Optional glossy highlight dot drawn right after eye pupil finishes */
  highlightDot?: { cx: number; cy: number; r: number };
  zOrder: 'behind' | 'normal';
}

export interface CompiledColorFill {
  id: number;
  points: Point2D[]; // Closed polygon contour to clip coloring strokes inside!
  fillColor: string;
  opacity: number;
  zOrder: 'behind' | 'normal';
  /** Diagonal zig-zag marker sweep path clipped inside this exact shape! */
  sweepPoints: Point2D[];
  sweepLength: number;
  brushWidth: number;
}

export interface CompiledSparkle {
  cx: number;
  cy: number;
  r: number;
  color: string;
}

export interface CompiledVectorDrawing {
  canvasSize: number;
  strokes: CompiledStroke[];
  stageRanges: Record<1 | 2 | 3 | 4, { startIdx: number; endIdx: number }>;
  colorFills: CompiledColorFill[];
  sparkles: CompiledSparkle[];
}

export interface VectorPenCursor {
  tipX: number;
  tipY: number;
  angleRad: number;
  penDown: boolean;
  liftAmount: number;
  isColorMarker: boolean;
}

function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function polyLength(pts: Point2D[]): number {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i]);
  return l;
}

function sampleCircle(cx: number, cy: number, r: number, startDeg = -90, steps = 56): Point2D[] {
  const pts: Point2D[] = [];
  const rad0 = (startDeg * Math.PI) / 180;
  for (let i = 0; i <= steps; i++) {
    const a = rad0 + (i / steps) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  return pts;
}

function sampleEllipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rotDeg = 0,
  steps = 56
): Point2D[] {
  const pts: Point2D[] = [];
  const rot = (rotDeg * Math.PI) / 180;
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);
  // Start at 12 o'clock (-PI/2) and draw clockwise!
  for (let i = 0; i <= steps; i++) {
    const a = -Math.PI / 2 + (i / steps) * Math.PI * 2;
    const lx = Math.cos(a) * rx;
    const ly = Math.sin(a) * ry;
    pts.push({
      x: cx + lx * cosR - ly * sinR,
      y: cy + lx * sinR + ly * cosR,
    });
  }
  return pts;
}

function sampleArc(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
  steps = 36
): Point2D[] {
  const pts: Point2D[] = [];
  const a0 = (startDeg * Math.PI) / 180;
  const a1 = (endDeg * Math.PI) / 180;
  for (let i = 0; i <= steps; i++) {
    const a = a0 + (a1 - a0) * (i / steps);
    pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  return pts;
}

function sampleQuad(
  x1: number,
  y1: number,
  cx: number,
  cy: number,
  x2: number,
  y2: number,
  steps = 28
): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    pts.push({
      x: mt * mt * x1 + 2 * mt * t * cx + t * t * x2,
      y: mt * mt * y1 + 2 * mt * t * cy + t * t * y2,
    });
  }
  return pts;
}

function sampleCubic(
  x1: number,
  y1: number,
  cx1: number,
  cy1: number,
  cx2: number,
  cy2: number,
  x2: number,
  y2: number,
  steps = 34
): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    pts.push({
      x: mt ** 3 * x1 + 3 * mt ** 2 * t * cx1 + 3 * mt * t ** 2 * cx2 + t ** 3 * x2,
      y: mt ** 3 * y1 + 3 * mt ** 2 * t * cy1 + 3 * mt * t ** 2 * cy2 + t ** 3 * y2,
    });
  }
  return pts;
}

function sampleRoundRect(x: number, y: number, w: number, h: number, rRaw = 24): Point2D[] {
  const r = Math.max(0, Math.min(rRaw, w / 2, h / 2));
  const pts: Point2D[] = [];
  const pushArc = (cx: number, cy: number, a0: number, a1: number) => {
    const segs = 10;
    for (let i = 0; i <= segs; i++) {
      const a = a0 + (a1 - a0) * (i / segs);
      pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
  };
  // Start top-center -> clockwise
  pts.push({ x: x + w / 2, y });
  pushArc(x + w - r, y + r, -Math.PI / 2, 0);
  pushArc(x + w - r, y + h - r, 0, Math.PI / 2);
  pushArc(x + r, y + h - r, Math.PI / 2, Math.PI);
  pushArc(x + r, y + r, Math.PI, Math.PI * 1.5);
  pts.push({ x: x + w / 2, y });
  return pts;
}

function samplePolygon(
  rawPts: Array<[number, number]>,
  close = true,
  smooth = false
): Point2D[] {
  if (rawPts.length < 2) return [];
  const base: Point2D[] = rawPts.map(([x, y]) => ({ x, y }));

  if (!smooth || base.length < 3) {
    const out: Point2D[] = [];
    const count = close ? base.length : base.length - 1;
    for (let i = 0; i < count; i++) {
      const a = base[i];
      const b = base[(i + 1) % base.length];
      const segs = Math.max(4, Math.ceil(dist(a, b) / 14));
      for (let s = 0; s < segs; s++) {
        const t = s / segs;
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    out.push(close ? { ...base[0] } : { ...base[base.length - 1] });
    return out;
  }

  // Smooth rounded kawaii polygon via quadratic midpoints
  const out: Point2D[] = [];
  const n = base.length;
  if (close) {
    const firstMid = {
      x: (base[n - 1].x + base[0].x) / 2,
      y: (base[n - 1].y + base[0].y) / 2,
    };
    out.push(firstMid);
    for (let i = 0; i < n; i++) {
      const ctrl = base[i];
      const next = base[(i + 1) % n];
      const endMid = { x: (ctrl.x + next.x) / 2, y: (ctrl.y + next.y) / 2 };
      const start = out[out.length - 1];
      const seg = sampleQuad(start.x, start.y, ctrl.x, ctrl.y, endMid.x, endMid.y, 12);
      out.push(...seg.slice(1));
    }
  } else {
    out.push(base[0]);
    for (let i = 1; i < n - 1; i++) {
      const ctrl = base[i];
      const endMid =
        i === n - 2
          ? base[n - 1]
          : { x: (ctrl.x + base[i + 1].x) / 2, y: (ctrl.y + base[i + 1].y) / 2 };
      const start = out[out.length - 1];
      const seg = sampleQuad(start.x, start.y, ctrl.x, ctrl.y, endMid.x, endMid.y, 12);
      out.push(...seg.slice(1));
    }
  }
  return out;
}

/**
 * Generates diagonal zig-zag marker strokes covering the exact bounding box of a closed shape.
 */
function buildShapeMarkerSweep(contour: Point2D[]): {
  sweepPoints: Point2D[];
  sweepLength: number;
  brushWidth: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of contour) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const w = Math.max(20, maxX - minX);
  const h = Math.max(20, maxY - minY);
  const brushWidth = Math.max(42, Math.min(82, Math.round(Math.min(w, h) * 0.34)));
  const spacing = Math.max(28, Math.round(brushWidth * 0.68));
  const diag = w + h;
  const pts: Point2D[] = [];
  let dir = 1;

  for (let d = spacing * 0.4; d <= diag; d += spacing) {
    const x1 = Math.max(0, d - h);
    const y1 = d - x1;
    const x2 = Math.min(w, d);
    const y2 = d - x2;
    const pA = { x: minX + x1, y: minY + y1 };
    const pB = { x: minX + x2, y: minY + y2 };
    if (dir === 1) pts.push(pA, pB);
    else pts.push(pB, pA);
    dir *= -1;
  }

  if (pts.length < 2) {
    pts.push({ x: minX, y: (minY + maxY) / 2 }, { x: maxX, y: (minY + maxY) / 2 });
  }

  return {
    sweepPoints: pts,
    sweepLength: polyLength(pts),
    brushWidth,
  };
}

/**
 * Auto-scales & centers ALL coordinates in the compiled drawing into [130..870] x [130..870]
 * so even if Gemini draws off-center or slightly small/large, the tutorial is ALWAYS perfectly framed!
 */
function autoFitCompiledDrawing(drawing: CompiledVectorDrawing): CompiledVectorDrawing {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const inspect = (p: Point2D) => {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  };

  for (const s of drawing.strokes) s.points.forEach(inspect);
  for (const f of drawing.colorFills) f.points.forEach(inspect);

  if (!Number.isFinite(minX) || maxX - minX < 10 || maxY - minY < 10) {
    return drawing;
  }

  const targetBox = 720; // Leaves generous 140px clean sketchbook margin on all sides!
  const srcW = maxX - minX;
  const srcH = maxY - minY;
  const scale = Math.min(targetBox / srcW, targetBox / srcH);
  const srcCx = (minX + maxX) / 2;
  const srcCy = (minY + maxY) / 2;
  const dstCx = drawing.canvasSize / 2;
  const dstCy = drawing.canvasSize / 2 + 12;

  const mapPt = (p: Point2D): Point2D => ({
    x: dstCx + (p.x - srcCx) * scale,
    y: dstCy + (p.y - srcCy) * scale,
  });

  const strokes = drawing.strokes.map((s) => {
    const pts = s.points.map(mapPt);
    return {
      ...s,
      points: pts,
      length: polyLength(pts),
      lineWidth: Math.max(8, Math.min(18, Math.round(s.lineWidth * Math.min(1.25, Math.max(0.85, scale))))),
      highlightDot: s.highlightDot
        ? {
            cx: dstCx + (s.highlightDot.cx - srcCx) * scale,
            cy: dstCy + (s.highlightDot.cy - srcCy) * scale,
            r: Math.max(4, s.highlightDot.r * scale),
          }
        : undefined,
    };
  });

  const colorFills = drawing.colorFills.map((f) => {
    const pts = f.points.map(mapPt);
    const sweep = buildShapeMarkerSweep(pts);
    return {
      ...f,
      points: pts,
      ...sweep,
    };
  });

  const sparkles = drawing.sparkles.map((sp) => ({
    ...sp,
    cx: dstCx + (sp.cx - srcCx) * scale,
    cy: dstCy + (sp.cy - srcCy) * scale,
    r: Math.max(14, Math.min(34, sp.r * scale)),
  }));

  return {
    ...drawing,
    strokes,
    colorFills,
    sparkles,
  };
}

/**
 * Compiles a Gemini Text multi-step VectorDrawingBlueprint into exact sub-pixel strokes & color fills.
 */
export function compileVectorBlueprint(blueprint: VectorDrawingBlueprint): CompiledVectorDrawing {
  const strokes: CompiledStroke[] = [];
  const colorFills: CompiledColorFill[] = [];
  const sparkles: CompiledSparkle[] = [];
  const stageRanges: CompiledVectorDrawing['stageRanges'] = {
    1: { startIdx: 0, endIdx: 0 },
    2: { startIdx: 0, endIdx: 0 },
    3: { startIdx: 0, endIdx: 0 },
    4: { startIdx: 0, endIdx: 0 },
  };

  let nextStrokeId = 1;
  let nextFillId = 1;

  const pushColorFill = (
    points: Point2D[],
    fillColor: string | undefined,
    zOrder: 'behind' | 'normal' = 'normal',
    opacity = 1
  ) => {
    if (!fillColor || fillColor === 'none' || fillColor === 'transparent' || points.length < 3) {
      return;
    }
    const sweep = buildShapeMarkerSweep(points);
    colorFills.push({
      id: nextFillId++,
      points,
      fillColor,
      opacity,
      zOrder,
      ...sweep,
    });
  };

  const getGroupShapes = (stepNum: 1 | 2 | 3 | 4 | 5): VectorPrimitive[] => {
    const found = blueprint.stepGroups.find((g) => g.stepNumber === stepNum);
    return found?.shapes ?? [];
  };

  // Compile Ink Drawing Steps 1..4 in exact pedagogical order!
  for (const stage of [1, 2, 3, 4] as const) {
    const startIdx = strokes.length;
    const shapes = getGroupShapes(stage);

    for (const sh of shapes) {
      if (sh.type === 'circle') {
        const pts = sampleCircle(sh.cx, sh.cy, Math.max(4, sh.r));
        strokes.push({
          id: nextStrokeId++,
          stage,
          points: pts,
          length: polyLength(pts),
          strokeColor: sh.strokeColor || '#111827',
          lineWidth: sh.lineWidth || 13,
          zOrder: sh.zOrder || 'normal',
        });
        pushColorFill(pts, sh.fillColor, sh.zOrder || 'normal');
      } else if (sh.type === 'ellipse') {
        const pts = sampleEllipse(
          sh.cx,
          sh.cy,
          Math.max(4, sh.rx),
          Math.max(4, sh.ry),
          sh.rotationDeg || 0
        );
        strokes.push({
          id: nextStrokeId++,
          stage,
          points: pts,
          length: polyLength(pts),
          strokeColor: sh.strokeColor || '#111827',
          lineWidth: sh.lineWidth || 13,
          zOrder: sh.zOrder || 'normal',
        });
        pushColorFill(pts, sh.fillColor, sh.zOrder || 'normal');
      } else if (sh.type === 'roundRect') {
        const pts = sampleRoundRect(sh.x, sh.y, Math.max(8, sh.w), Math.max(8, sh.h), sh.r ?? 28);
        strokes.push({
          id: nextStrokeId++,
          stage,
          points: pts,
          length: polyLength(pts),
          strokeColor: sh.strokeColor || '#111827',
          lineWidth: sh.lineWidth || 13,
          zOrder: sh.zOrder || 'normal',
        });
        pushColorFill(pts, sh.fillColor, sh.zOrder || 'normal');
      } else if (sh.type === 'arc') {
        const pts = sampleArc(sh.cx, sh.cy, Math.max(4, sh.r), sh.startAngleDeg, sh.endAngleDeg);
        strokes.push({
          id: nextStrokeId++,
          stage,
          points: pts,
          length: polyLength(pts),
          strokeColor: sh.strokeColor || '#111827',
          lineWidth: sh.lineWidth || 12,
          zOrder: 'normal',
        });
      } else if (sh.type === 'line') {
        const pts = [
          { x: sh.x1, y: sh.y1 },
          { x: (sh.x1 + sh.x2) / 2, y: (sh.y1 + sh.y2) / 2 },
          { x: sh.x2, y: sh.y2 },
        ];
        strokes.push({
          id: nextStrokeId++,
          stage,
          points: pts,
          length: polyLength(pts),
          strokeColor: sh.strokeColor || '#111827',
          lineWidth: sh.lineWidth || 10,
          zOrder: 'normal',
        });
      } else if (sh.type === 'quad') {
        const pts = sampleQuad(sh.x1, sh.y1, sh.cx, sh.cy, sh.x2, sh.y2);
        if (sh.close) pts.push({ x: sh.x1, y: sh.y1 });
        strokes.push({
          id: nextStrokeId++,
          stage,
          points: pts,
          length: polyLength(pts),
          strokeColor: sh.strokeColor || '#111827',
          lineWidth: sh.lineWidth || 12,
          zOrder: sh.zOrder || 'normal',
        });
        if (sh.fillColor) {
          pushColorFill([...pts, { x: sh.x1, y: sh.y1 }], sh.fillColor, sh.zOrder || 'normal');
        }
      } else if (sh.type === 'cubic') {
        const pts = sampleCubic(sh.x1, sh.y1, sh.cx1, sh.cy1, sh.cx2, sh.cy2, sh.x2, sh.y2);
        if (sh.close) pts.push({ x: sh.x1, y: sh.y1 });
        strokes.push({
          id: nextStrokeId++,
          stage,
          points: pts,
          length: polyLength(pts),
          strokeColor: sh.strokeColor || '#111827',
          lineWidth: sh.lineWidth || 12,
          zOrder: sh.zOrder || 'normal',
        });
        if (sh.fillColor) {
          pushColorFill([...pts, { x: sh.x1, y: sh.y1 }], sh.fillColor, sh.zOrder || 'normal');
        }
      } else if (sh.type === 'polygon') {
        const pts = samplePolygon(sh.points, sh.close !== false, Boolean(sh.smooth));
        if (pts.length >= 2) {
          strokes.push({
            id: nextStrokeId++,
            stage,
            points: pts,
            length: polyLength(pts),
            strokeColor: sh.strokeColor || '#111827',
            lineWidth: sh.lineWidth || 12,
            zOrder: sh.zOrder || 'normal',
          });
          if (sh.fillColor) {
            pushColorFill(pts, sh.fillColor, sh.zOrder || 'normal');
          }
        }
      } else if (sh.type === 'kawaiiEye') {
        const r = Math.max(10, Math.min(48, sh.r));
        const pts = sampleCircle(sh.cx, sh.cy, r, -90, 32);
        strokes.push({
          id: nextStrokeId++,
          stage,
          points: pts,
          length: polyLength(pts),
          strokeColor: '#111827',
          lineWidth: 10,
          fillAfterDraw: '#111827',
          highlightDot: { cx: sh.cx - r * 0.3, cy: sh.cy - r * 0.3, r: Math.max(4, r * 0.32) },
          zOrder: 'normal',
        });
      } else if (sh.type === 'kawaiiSmile') {
        const hw = Math.max(12, sh.width / 2);
        const style = sh.style || 'happy';
        if (style === 'cat') {
          const leftHalf = sampleQuad(sh.cx - hw, sh.cy, sh.cx - hw * 0.5, sh.cy + hw * 0.75, sh.cx, sh.cy + hw * 0.1, 16);
          const rightHalf = sampleQuad(sh.cx, sh.cy + hw * 0.1, sh.cx + hw * 0.5, sh.cy + hw * 0.75, sh.cx + hw, sh.cy, 16);
          const pts = leftHalf.concat(rightHalf.slice(1));
          strokes.push({
            id: nextStrokeId++,
            stage,
            points: pts,
            length: polyLength(pts),
            strokeColor: '#111827',
            lineWidth: 11,
            zOrder: 'normal',
          });
        } else if (style === 'open') {
          const pts = [
            { x: sh.cx - hw, y: sh.cy },
            { x: sh.cx + hw, y: sh.cy },
            ...sampleQuad(sh.cx + hw, sh.cy, sh.cx, sh.cy + hw * 1.5, sh.cx - hw, sh.cy, 20).slice(1),
          ];
          strokes.push({
            id: nextStrokeId++,
            stage,
            points: pts,
            length: polyLength(pts),
            strokeColor: '#111827',
            lineWidth: 10,
            fillAfterDraw: '#FB7185',
            zOrder: 'normal',
          });
        } else {
          const depth = style === 'tiny' ? hw * 0.55 : hw * 0.95;
          const pts = sampleQuad(sh.cx - hw, sh.cy, sh.cx, sh.cy + depth, sh.cx + hw, sh.cy, 20);
          strokes.push({
            id: nextStrokeId++,
            stage,
            points: pts,
            length: polyLength(pts),
            strokeColor: '#111827',
            lineWidth: 11,
            zOrder: 'normal',
          });
        }
      } else if (sh.type === 'blush') {
        const pts = sampleEllipse(sh.cx, sh.cy, Math.max(8, sh.rx), Math.max(6, sh.ry), 0, 28);
        pushColorFill(pts, sh.color || '#FB7185', 'normal', 0.58);
      } else if (sh.type === 'sparkle') {
        sparkles.push({
          cx: sh.cx,
          cy: sh.cy,
          r: Math.max(12, sh.r),
          color: sh.color || '#FBBF24',
        });
      }
    }

    stageRanges[stage] = { startIdx, endIdx: strokes.length };
  }

  // Step 5 explicit blush & sparkles (plus any extra color accents)
  for (const sh of getGroupShapes(5)) {
    if (sh.type === 'blush') {
      const pts = sampleEllipse(sh.cx, sh.cy, Math.max(8, sh.rx), Math.max(6, sh.ry), 0, 28);
      pushColorFill(pts, sh.color || '#FB7185', 'normal', 0.6);
    } else if (sh.type === 'sparkle') {
      sparkles.push({
        cx: sh.cx,
        cy: sh.cy,
        r: Math.max(12, sh.r),
        color: sh.color || '#FBBF24',
      });
    } else if (sh.type === 'circle' && sh.fillColor) {
      pushColorFill(sampleCircle(sh.cx, sh.cy, Math.max(4, sh.r)), sh.fillColor, 'normal');
    } else if (sh.type === 'ellipse' && sh.fillColor) {
      pushColorFill(
        sampleEllipse(sh.cx, sh.cy, Math.max(4, sh.rx), Math.max(4, sh.ry), sh.rotationDeg || 0),
        sh.fillColor,
        'normal'
      );
    }
  }

  // Sort color fills so 'behind' fills paint first (ears/body before foreground paws/blush!)
  colorFills.sort((a, b) => {
    if (a.zOrder === b.zOrder) return a.id - b.id;
    return a.zOrder === 'behind' ? -1 : 1;
  });

  // Ensure Step 5 always has at least 1 pastel fill even if Gemini forgot fillColors on closed shapes
  if (colorFills.length === 0 && strokes.length > 0) {
    const firstClosed = strokes.find(
      (s) => s.points.length > 10 && dist(s.points[0], s.points[s.points.length - 1]) < 24
    );
    if (firstClosed) {
      pushColorFill(firstClosed.points, blueprint.primaryColor || '#FED7AA', 'behind', 0.95);
    }
  }

  const compiled: CompiledVectorDrawing = {
    canvasSize: 1000,
    strokes,
    stageRanges,
    colorFills,
    sparkles,
  };

  return autoFitCompiledDrawing(compiled);
}

function samplePolylineAt(
  pts: Point2D[],
  totalLen: number,
  progress01: number
): { x: number; y: number; angleRad: number; pointIndex: number } {
  if (pts.length === 0) return { x: 500, y: 500, angleRad: 0, pointIndex: 0 };
  if (pts.length === 1 || progress01 <= 0) {
    const dx = (pts[1]?.x ?? pts[0].x) - pts[0].x;
    const dy = (pts[1]?.y ?? pts[0].y) - pts[0].y;
    return { x: pts[0].x, y: pts[0].y, angleRad: Math.atan2(dy, dx), pointIndex: 0 };
  }
  if (progress01 >= 1) {
    const last = pts[pts.length - 1];
    const prev = pts[pts.length - 2];
    return {
      x: last.x,
      y: last.y,
      angleRad: Math.atan2(last.y - prev.y, last.x - prev.x),
      pointIndex: pts.length - 1,
    };
  }

  const target = totalLen * progress01;
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const seg = dist(a, b);
    if (acc + seg >= target && seg > 0.0001) {
      const lt = (target - acc) / seg;
      return {
        x: a.x + (b.x - a.x) * lt,
        y: a.y + (b.y - a.y) * lt,
        angleRad: Math.atan2(b.y - a.y, b.x - a.x),
        pointIndex: i - 1,
      };
    }
    acc += seg;
  }

  const last = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  return {
    x: last.x,
    y: last.y,
    angleRad: Math.atan2(last.y - prev.y, last.x - prev.x),
    pointIndex: pts.length - 1,
  };
}

function drawPartialStroke(
  ctx: CanvasRenderingContext2D,
  stroke: CompiledStroke,
  progress01: number
): void {
  const pts = stroke.points;
  if (pts.length < 2 || progress01 <= 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke.strokeColor;
  ctx.lineWidth = stroke.lineWidth;

  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);

  if (progress01 >= 1) {
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    if (stroke.fillAfterDraw) {
      ctx.closePath();
      ctx.fillStyle = stroke.fillAfterDraw;
      ctx.fill();
    }
    ctx.stroke();
    if (stroke.highlightDot) {
      ctx.beginPath();
      ctx.arc(stroke.highlightDot.cx, stroke.highlightDot.cy, stroke.highlightDot.r, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
    }
  } else {
    const sample = samplePolylineAt(pts, stroke.length, progress01);
    for (let i = 1; i <= sample.pointIndex; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.lineTo(sample.x, sample.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawClippedColorFill(
  ctx: CanvasRenderingContext2D,
  fill: CompiledColorFill,
  progress01: number
): void {
  if (progress01 <= 0 || fill.points.length < 3) return;
  ctx.save();
  ctx.globalAlpha = fill.opacity;

  // Clip strictly inside this shape's exact vector outline!
  ctx.beginPath();
  ctx.moveTo(fill.points[0].x, fill.points[0].y);
  for (let i = 1; i < fill.points.length; i++) {
    ctx.lineTo(fill.points[i].x, fill.points[i].y);
  }
  ctx.closePath();

  if (progress01 >= 0.99) {
    ctx.fillStyle = fill.fillColor;
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.clip();

  // Stroke the diagonal marker sweep cleanly inside the clipped shape!
  const pts = fill.sweepPoints;
  const sample = samplePolylineAt(pts, fill.sweepLength, progress01);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = fill.fillColor;
  ctx.lineWidth = fill.brushWidth;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i <= sample.pointIndex; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.lineTo(sample.x, sample.y);
  ctx.stroke();
  ctx.restore();
}

function drawVectorSparkle(ctx: CanvasRenderingContext2D, sp: CompiledSparkle, scale = 1): void {
  const r = sp.r * scale;
  if (r <= 1) return;
  ctx.save();
  ctx.fillStyle = sp.color;
  ctx.beginPath();
  ctx.moveTo(sp.cx, sp.cy - r);
  ctx.quadraticCurveTo(sp.cx, sp.cy, sp.cx + r, sp.cy);
  ctx.quadraticCurveTo(sp.cx, sp.cy, sp.cx, sp.cy + r);
  ctx.quadraticCurveTo(sp.cx, sp.cy, sp.cx - r, sp.cy);
  ctx.quadraticCurveTo(sp.cx, sp.cy, sp.cx, sp.cy - r);
  ctx.fill();
  ctx.restore();
}

/**
 * Renders the programmatic vector drawing at any stage (1..5 or 'final') into a target box on ctx,
 * returning the exact screen-space pen/marker cursor (0.0px error!).
 */
export function renderProgrammaticVectorStage(
  ctx: CanvasRenderingContext2D,
  drawing: CompiledVectorDrawing,
  mode: 'final' | 1 | 2 | 3 | 4 | 5,
  stageProgress01: number,
  boxX: number,
  boxY: number,
  boxSize: number,
  pulseTimeSec = 0
): VectorPenCursor | null {
  const scale = boxSize / drawing.canvasSize;
  const p = Math.max(0, Math.min(1, stageProgress01));

  ctx.save();
  ctx.translate(boxX, boxY);
  ctx.scale(scale, scale);

  if (mode === 'final') {
    for (const fill of drawing.colorFills) {
      drawClippedColorFill(ctx, fill, 1);
    }
    // Draw 'behind' strokes first, then 'normal' strokes on top so overlaps look clean!
    for (const s of drawing.strokes) {
      if (s.zOrder === 'behind') drawPartialStroke(ctx, s, 1);
    }
    for (const s of drawing.strokes) {
      if (s.zOrder !== 'behind') drawPartialStroke(ctx, s, 1);
    }
    drawing.sparkles.forEach((sp, idx) => {
      const pulse = 0.75 + 0.25 * Math.sin(pulseTimeSec * 8 + idx * 1.4);
      drawVectorSparkle(ctx, sp, pulse);
    });
    ctx.restore();
    return null;
  }

  if (mode === 5) {
    // === STEP 5: COLORING INSIDE EACH CLOSED SHAPE WITH PINK MARKER! ===
    const fills = drawing.colorFills;
    let cursorLocal: VectorPenCursor | null = null;

    if (fills.length > 0) {
      interface FillSpan {
        type: 'fill' | 'travel';
        fillIdx: number;
        from?: Point2D;
        to?: Point2D;
        weight: number;
      }
      const spans: FillSpan[] = [];
      for (let i = 0; i < fills.length; i++) {
        if (i > 0) {
          const prevPts = fills[i - 1].sweepPoints;
          const from = prevPts[prevPts.length - 1];
          const to = fills[i].sweepPoints[0];
          spans.push({
            type: 'travel',
            fillIdx: i,
            from,
            to,
            weight: Math.min(90, dist(from, to) * 0.25 + 20),
          });
        }
        spans.push({
          type: 'fill',
          fillIdx: i,
          weight: Math.max(40, fills[i].sweepLength),
        });
      }

      const totalW = spans.reduce((s, sp) => s + sp.weight, 0) || 1;
      const target = p * totalW;
      let acc = 0;
      let activeFillIdx = fills.length;
      let activeFillT = 1;

      for (const sp of spans) {
        if (target <= acc + sp.weight || sp === spans[spans.length - 1]) {
          const lt = Math.max(0, Math.min(1, (target - acc) / Math.max(0.001, sp.weight)));
          if (sp.type === 'travel' && sp.from && sp.to) {
            activeFillIdx = sp.fillIdx;
            activeFillT = 0;
            const ease = lt < 0.5 ? 2 * lt * lt : 1 - Math.pow(-2 * lt + 2, 2) / 2;
            cursorLocal = {
              tipX: sp.from.x + (sp.to.x - sp.from.x) * ease,
              tipY: sp.from.y + (sp.to.y - sp.from.y) * ease,
              angleRad: Math.atan2(sp.to.y - sp.from.y, sp.to.x - sp.from.x),
              penDown: false,
              liftAmount: Math.sin(lt * Math.PI),
              isColorMarker: true,
            };
          } else {
            activeFillIdx = sp.fillIdx;
            activeFillT = lt;
            const f = fills[sp.fillIdx];
            const smp = samplePolylineAt(f.sweepPoints, f.sweepLength, lt);
            cursorLocal = {
              tipX: smp.x,
              tipY: smp.y,
              angleRad: smp.angleRad,
              penDown: true,
              liftAmount: 0,
              isColorMarker: true,
            };
          }
          break;
        }
        acc += sp.weight;
      }

      for (let i = 0; i < fills.length; i++) {
        if (i < activeFillIdx) drawClippedColorFill(ctx, fills[i], 1);
        else if (i === activeFillIdx && activeFillT > 0) drawClippedColorFill(ctx, fills[i], activeFillT);
      }
    }

    // Crisp black ink lines ALWAYS remain razor-sharp on top of the marker colors!
    for (const s of drawing.strokes) {
      if (s.zOrder === 'behind') drawPartialStroke(ctx, s, 1);
    }
    for (const s of drawing.strokes) {
      if (s.zOrder !== 'behind') drawPartialStroke(ctx, s, 1);
    }

    // Pop sparkles near end of coloring!
    if (p > 0.78) {
      const spScale = Math.min(1, (p - 0.78) / 0.18);
      drawing.sparkles.forEach((sp) => drawVectorSparkle(ctx, sp, spScale));
    }

    ctx.restore();
    if (!cursorLocal) return null;
    return {
      ...cursorLocal,
      tipX: boxX + cursorLocal.tipX * scale,
      tipY: boxY + cursorLocal.tipY * scale,
    };
  }

  // === STEPS 1..4: EXACT STROKE-BY-STROKE PROGRAMMATIC DRAWING ===
  const range = drawing.stageRanges[mode];
  const slice = drawing.strokes.slice(range.startIdx, range.endIdx);

  // Subtle beginner center crosshair only during Step 1
  if (mode === 1 && p < 0.96) {
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([12, 12]);
    ctx.beginPath();
    ctx.moveTo(500, 90);
    ctx.lineTo(500, 910);
    ctx.moveTo(90, 500);
    ctx.lineTo(910, 500);
    ctx.stroke();
    ctx.restore();
  }

  let completedUpTo = range.startIdx;
  let activeStrokeIdx = -1;
  let activeStrokeT = 0;
  let cursorLocal: VectorPenCursor | null = null;

  if (slice.length > 0) {
    interface StrokeSpan {
      type: 'draw' | 'travel';
      strokeIdx: number;
      from?: Point2D;
      to?: Point2D;
      weight: number;
    }
    const spans: StrokeSpan[] = [];
    for (let i = 0; i < slice.length; i++) {
      const gIdx = range.startIdx + i;
      if (i > 0) {
        const prevPts = slice[i - 1].points;
        const from = prevPts[prevPts.length - 1];
        const to = slice[i].points[0];
        if (dist(from, to) > 8) {
          spans.push({
            type: 'travel',
            strokeIdx: gIdx,
            from,
            to,
            weight: Math.min(110, dist(from, to) * 0.26 + 24),
          });
        }
      }
      spans.push({
        type: 'draw',
        strokeIdx: gIdx,
        weight: Math.max(30, slice[i].length),
      });
    }

    const totalW = spans.reduce((s, sp) => s + sp.weight, 0) || 1;
    const target = p * totalW;
    let acc = 0;

    for (const sp of spans) {
      if (target <= acc + sp.weight || sp === spans[spans.length - 1]) {
        const lt = Math.max(0, Math.min(1, (target - acc) / Math.max(0.001, sp.weight)));
        if (sp.type === 'travel' && sp.from && sp.to) {
          completedUpTo = sp.strokeIdx;
          activeStrokeIdx = -1;
          const ease = lt < 0.5 ? 2 * lt * lt : 1 - Math.pow(-2 * lt + 2, 2) / 2;
          cursorLocal = {
            tipX: sp.from.x + (sp.to.x - sp.from.x) * ease,
            tipY: sp.from.y + (sp.to.y - sp.from.y) * ease,
            angleRad: Math.atan2(sp.to.y - sp.from.y, sp.to.x - sp.from.x),
            penDown: false,
            liftAmount: Math.sin(lt * Math.PI),
            isColorMarker: false,
          };
        } else {
          completedUpTo = sp.strokeIdx;
          activeStrokeIdx = sp.strokeIdx;
          activeStrokeT = lt;
          const st = drawing.strokes[sp.strokeIdx];
          const smp = samplePolylineAt(st.points, st.length, lt);
          cursorLocal = {
            tipX: smp.x,
            tipY: smp.y,
            angleRad: smp.angleRad,
            penDown: true,
            liftAmount: 0,
            isColorMarker: false,
          };
        }
        break;
      }
      acc += sp.weight;
    }
  } else {
    completedUpTo = range.endIdx;
  }

  // Draw completed strokes + partial active stroke cleanly
  for (let i = 0; i < completedUpTo; i++) {
    drawPartialStroke(ctx, drawing.strokes[i], 1);
  }
  if (activeStrokeIdx >= 0) {
    drawPartialStroke(ctx, drawing.strokes[activeStrokeIdx], activeStrokeT);
  }

  ctx.restore();
  if (!cursorLocal) return null;
  return {
    ...cursorLocal,
    tipX: boxX + cursorLocal.tipX * scale,
    tipY: boxY + cursorLocal.tipY * scale,
  };
}

/**
 * Renders 5 crisp thumbnail dataURLs directly from the compiled programmatic vector drawing
 * for instant display in the QuickFixPanel stage strip!
 */
export function renderBlueprintStageThumbnails(drawing: CompiledVectorDrawing): string[] {
  const size = 360;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return [];

  const urls: string[] = [];
  for (const mode of [1, 2, 3, 4, 'final'] as const) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, size, size);
    renderProgrammaticVectorStage(ctx, drawing, mode, 1, 14, 14, size - 28, 0);
    urls.push(c.toDataURL('image/png'));
  }
  return urls;
}

/**
 * Rich built-in programmatic demo blueprints for all 6 quick ideas (used in Offline Local Demo Mode
 * & as rock-solid reference templates).
 */
export function getDemoVectorBlueprint(subject: string): VectorDrawingBlueprint {
  const s = subject.toLowerCase();

  if (s.includes('frog') || s.includes('katak') || s.includes('kodok')) {
    return {
      canvasSize: 1000,
      primaryColor: '#86EFAC',
      accentColor: '#BBF7D0',
      stepGroups: [
        {
          stepNumber: 1,
          shapes: [
            { type: 'ellipse', cx: 500, cy: 520, rx: 230, ry: 185, fillColor: '#86EFAC' },
          ],
        },
        {
          stepNumber: 2,
          shapes: [
            { type: 'circle', cx: 365, cy: 335, r: 78, fillColor: '#86EFAC' },
            { type: 'circle', cx: 635, cy: 335, r: 78, fillColor: '#86EFAC' },
            { type: 'ellipse', cx: 330, cy: 675, rx: 56, ry: 34, fillColor: '#4ADE80' },
            { type: 'ellipse', cx: 670, cy: 675, rx: 56, ry: 34, fillColor: '#4ADE80' },
          ],
        },
        {
          stepNumber: 3,
          shapes: [
            { type: 'kawaiiEye', cx: 365, cy: 335, r: 30 },
            { type: 'kawaiiEye', cx: 635, cy: 335, r: 30 },
            { type: 'kawaiiSmile', cx: 500, cy: 490, width: 130, style: 'happy' },
          ],
        },
        {
          stepNumber: 4,
          shapes: [
            { type: 'ellipse', cx: 500, cy: 615, rx: 120, ry: 72, fillColor: '#DCFCE7' },
            { type: 'circle', cx: 472, cy: 445, r: 6 },
            { type: 'circle', cx: 528, cy: 445, r: 6 },
          ],
        },
        {
          stepNumber: 5,
          shapes: [
            { type: 'blush', cx: 355, cy: 485, rx: 34, ry: 18, color: '#FB7185' },
            { type: 'blush', cx: 645, cy: 485, rx: 34, ry: 18, color: '#FB7185' },
            { type: 'sparkle', cx: 230, cy: 280, r: 26, color: '#FBBF24' },
            { type: 'sparkle', cx: 770, cy: 290, r: 22, color: '#38BDF8' },
          ],
        },
      ],
    };
  }

  if (s.includes('boba') || s.includes('tea') || s.includes('cup') || s.includes('minum')) {
    return {
      canvasSize: 1000,
      primaryColor: '#FDE68A',
      accentColor: '#FBCFE8',
      stepGroups: [
        {
          stepNumber: 1,
          shapes: [
            {
              type: 'polygon',
              points: [
                [335, 360],
                [665, 360],
                [615, 760],
                [385, 760],
              ],
              smooth: true,
              close: true,
              fillColor: '#FDE68A',
            },
          ],
        },
        {
          stepNumber: 2,
          shapes: [
            { type: 'roundRect', x: 310, y: 315, w: 380, h: 52, r: 24, fillColor: '#F9A8D4' },
            { type: 'roundRect', x: 468, y: 155, w: 64, h: 165, r: 16, fillColor: '#F472B6', zOrder: 'behind' },
          ],
        },
        {
          stepNumber: 3,
          shapes: [
            { type: 'kawaiiEye', cx: 430, cy: 505, r: 26 },
            { type: 'kawaiiEye', cx: 570, cy: 505, r: 26 },
            { type: 'kawaiiSmile', cx: 500, cy: 535, width: 64, style: 'happy' },
          ],
        },
        {
          stepNumber: 4,
          shapes: [
            { type: 'circle', cx: 420, cy: 690, r: 26, fillColor: '#451A03' },
            { type: 'circle', cx: 495, cy: 705, r: 26, fillColor: '#451A03' },
            { type: 'circle', cx: 570, cy: 688, r: 26, fillColor: '#451A03' },
            { type: 'circle', cx: 458, cy: 635, r: 24, fillColor: '#451A03' },
            { type: 'circle', cx: 540, cy: 632, r: 24, fillColor: '#451A03' },
          ],
        },
        {
          stepNumber: 5,
          shapes: [
            { type: 'blush', cx: 382, cy: 545, rx: 28, ry: 15, color: '#FB7185' },
            { type: 'blush', cx: 618, cy: 545, rx: 28, ry: 15, color: '#FB7185' },
            { type: 'sparkle', cx: 270, cy: 260, r: 26, color: '#FBBF24' },
            { type: 'sparkle', cx: 740, cy: 420, r: 22, color: '#F472B6' },
          ],
        },
      ],
    };
  }

  if (s.includes('ghost') || s.includes('hantu')) {
    return {
      canvasSize: 1000,
      primaryColor: '#E0F2FE',
      accentColor: '#BAE6FD',
      stepGroups: [
        {
          stepNumber: 1,
          shapes: [
            {
              type: 'polygon',
              points: [
                [500, 220],
                [690, 310],
                [710, 680],
                [620, 760],
                [555, 690],
                [500, 760],
                [445, 690],
                [380, 760],
                [290, 680],
                [310, 310],
              ],
              smooth: true,
              close: true,
              fillColor: '#E0F2FE',
            },
          ],
        },
        {
          stepNumber: 2,
          shapes: [
            { type: 'quad', x1: 300, y1: 480, cx: 205, cy: 440, x2: 265, y2: 550, fillColor: '#E0F2FE' },
            { type: 'quad', x1: 700, y1: 480, cx: 795, cy: 440, x2: 735, y2: 550, fillColor: '#E0F2FE' },
          ],
        },
        {
          stepNumber: 3,
          shapes: [
            { type: 'kawaiiEye', cx: 425, cy: 445, r: 28 },
            { type: 'kawaiiEye', cx: 575, cy: 445, r: 28 },
            { type: 'kawaiiSmile', cx: 500, cy: 495, width: 64, style: 'open' },
          ],
        },
        {
          stepNumber: 4,
          shapes: [
            { type: 'circle', cx: 760, cy: 270, r: 24, fillColor: '#FDE047' },
            { type: 'circle', cx: 245, cy: 310, r: 16, fillColor: '#F9A8D4' },
          ],
        },
        {
          stepNumber: 5,
          shapes: [
            { type: 'blush', cx: 368, cy: 492, rx: 30, ry: 16, color: '#FB7185' },
            { type: 'blush', cx: 632, cy: 492, rx: 30, ry: 16, color: '#FB7185' },
            { type: 'sparkle', cx: 260, cy: 230, r: 26, color: '#FBBF24' },
            { type: 'sparkle', cx: 755, cy: 650, r: 22, color: '#38BDF8' },
          ],
        },
      ],
    };
  }

  // Default: Ultra-adorable Kid-Friendly Cute Chubby Cat (2 Circles First!)
  return {
    canvasSize: 1000,
    layoutNotes: 'Head circle (500, 415) r=170, body oval (500, 640) rx=155 ry=135',
    primaryColor: '#FED7AA',
    accentColor: '#FDBA74',
    stepGroups: [
      {
        stepNumber: 1,
        shapes: [
          { type: 'ellipse', cx: 500, cy: 405, rx: 185, ry: 162, fillColor: '#FED7AA' },
          { type: 'ellipse', cx: 500, cy: 640, rx: 158, ry: 135, fillColor: '#FED7AA', zOrder: 'behind' },
        ],
      },
      {
        stepNumber: 2,
        shapes: [
          {
            type: 'quad',
            x1: 358,
            y1: 295,
            cx: 325,
            cy: 155,
            x2: 452,
            y2: 248,
            fillColor: '#FDBA74',
            zOrder: 'behind',
          },
          {
            type: 'quad',
            x1: 548,
            y1: 248,
            cx: 675,
            cy: 155,
            x2: 642,
            y2: 295,
            fillColor: '#FDBA74',
            zOrder: 'behind',
          },
          { type: 'ellipse', cx: 422, cy: 625, rx: 38, ry: 28, rotationDeg: 14, fillColor: '#FFF7ED' },
          { type: 'ellipse', cx: 578, cy: 625, rx: 38, ry: 28, rotationDeg: -14, fillColor: '#FFF7ED' },
          { type: 'cubic', x1: 642, y1: 695, cx1: 790, cy1: 685, cx2: 785, cy2: 530, x2: 710, y2: 565 },
        ],
      },
      {
        stepNumber: 3,
        shapes: [
          { type: 'kawaiiEye', cx: 424, cy: 400, r: 28 },
          { type: 'kawaiiEye', cx: 576, cy: 400, r: 28 },
          { type: 'kawaiiSmile', cx: 500, cy: 444, width: 64, style: 'cat' },
        ],
      },
      {
        stepNumber: 4,
        shapes: [
          {
            type: 'quad',
            x1: 378,
            y1: 282,
            cx: 358,
            cy: 205,
            x2: 428,
            y2: 256,
            fillColor: '#FDA4AF',
          },
          {
            type: 'quad',
            x1: 572,
            y1: 256,
            cx: 642,
            cy: 205,
            x2: 622,
            y2: 282,
            fillColor: '#FDA4AF',
          },
          { type: 'line', x1: 305, y1: 420, x2: 235, y2: 408 },
          { type: 'line', x1: 305, y1: 454, x2: 235, y2: 462 },
          { type: 'line', x1: 695, y1: 420, x2: 765, y2: 408 },
          { type: 'line', x1: 695, y1: 454, x2: 765, y2: 462 },
        ],
      },
      {
        stepNumber: 5,
        shapes: [
          { type: 'blush', cx: 376, cy: 442, rx: 28, ry: 15, color: '#FB7185' },
          { type: 'blush', cx: 624, cy: 442, rx: 28, ry: 15, color: '#FB7185' },
          { type: 'sparkle', cx: 245, cy: 250, r: 28, color: '#FBBF24' },
          { type: 'sparkle', cx: 765, cy: 270, r: 22, color: '#38BDF8' },
          { type: 'sparkle', cx: 745, cy: 740, r: 20, color: '#F472B6' },
        ],
      },
    ],
  };
}

/**
 * Validates and sanitizes raw Gemini Text blueprint JSON into a guaranteed-safe VectorDrawingBlueprint.
 */
export function sanitizeVectorBlueprint(
  raw: unknown,
  fallbackSubject: string
): VectorDrawingBlueprint {
  const fallback = getDemoVectorBlueprint(fallbackSubject);
  if (!raw || typeof raw !== 'object') return fallback;

  const obj = raw as Record<string, unknown>;
  const rawGroups = Array.isArray(obj.stepGroups) ? obj.stepGroups : [];

  const num = (v: unknown, def: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? v : def;

  const sanitizeShape = (item: unknown): VectorPrimitive | null => {
    if (!item || typeof item !== 'object') return null;
    const s = item as Record<string, unknown>;
    const type = String(s.type || '').trim();
    const fillColor = typeof s.fillColor === 'string' && s.fillColor.trim() ? s.fillColor.trim() : undefined;
    const strokeColor = typeof s.strokeColor === 'string' && s.strokeColor.trim() ? s.strokeColor.trim() : undefined;
    const lineWidth = typeof s.lineWidth === 'number' && Number.isFinite(s.lineWidth) ? s.lineWidth : undefined;
    const zOrder = s.zOrder === 'behind' ? 'behind' : 'normal';

    switch (type) {
      case 'circle':
        return { type: 'circle', cx: num(s.cx, 500), cy: num(s.cy, 500), r: Math.max(4, num(s.r, 120)), fillColor, strokeColor, lineWidth, zOrder };
      case 'ellipse':
        return {
          type: 'ellipse',
          cx: num(s.cx, 500),
          cy: num(s.cy, 500),
          rx: Math.max(4, num(s.rx, 140)),
          ry: Math.max(4, num(s.ry, 120)),
          rotationDeg: num(s.rotationDeg, 0),
          fillColor,
          strokeColor,
          lineWidth,
          zOrder,
        };
      case 'roundRect':
        return {
          type: 'roundRect',
          x: num(s.x, 350),
          y: num(s.y, 350),
          w: Math.max(10, num(s.w, 300)),
          h: Math.max(10, num(s.h, 300)),
          r: num(s.r, 24),
          fillColor,
          strokeColor,
          lineWidth,
          zOrder,
        };
      case 'arc':
        return {
          type: 'arc',
          cx: num(s.cx, 500),
          cy: num(s.cy, 500),
          r: Math.max(6, num(s.r, 80)),
          startAngleDeg: num(s.startAngleDeg, 0),
          endAngleDeg: num(s.endAngleDeg, 180),
          strokeColor,
          lineWidth,
        };
      case 'line':
        return {
          type: 'line',
          x1: num(s.x1, 400),
          y1: num(s.y1, 500),
          x2: num(s.x2, 600),
          y2: num(s.y2, 500),
          strokeColor,
          lineWidth,
        };
      case 'quad':
        return {
          type: 'quad',
          x1: num(s.x1, 400),
          y1: num(s.y1, 400),
          cx: num(s.cx, 500),
          cy: num(s.cy, 300),
          x2: num(s.x2, 600),
          y2: num(s.y2, 400),
          close: Boolean(s.close),
          fillColor,
          strokeColor,
          lineWidth,
          zOrder,
        };
      case 'cubic':
        return {
          type: 'cubic',
          x1: num(s.x1, 400),
          y1: num(s.y1, 500),
          cx1: num(s.cx1, 450),
          cy1: num(s.cy1, 400),
          cx2: num(s.cx2, 550),
          cy2: num(s.cy2, 600),
          x2: num(s.x2, 600),
          y2: num(s.y2, 500),
          close: Boolean(s.close),
          fillColor,
          strokeColor,
          lineWidth,
          zOrder,
        };
      case 'polygon': {
        const rawPts = Array.isArray(s.points) ? s.points : [];
        const points: Array<[number, number]> = [];
        for (const pt of rawPts) {
          if (Array.isArray(pt) && pt.length >= 2) {
            points.push([num(pt[0], 500), num(pt[1], 500)]);
          }
        }
        if (points.length < 2) return null;
        return {
          type: 'polygon',
          points,
          close: s.close !== false,
          smooth: Boolean(s.smooth),
          fillColor,
          strokeColor,
          lineWidth,
          zOrder,
        };
      }
      case 'kawaiiEye':
        return { type: 'kawaiiEye', cx: num(s.cx, 430), cy: num(s.cy, 440), r: Math.max(10, num(s.r, 26)) };
      case 'kawaiiSmile':
        return {
          type: 'kawaiiSmile',
          cx: num(s.cx, 500),
          cy: num(s.cy, 490),
          width: Math.max(16, num(s.width, 64)),
          style:
            s.style === 'cat' || s.style === 'happy' || s.style === 'open' || s.style === 'tiny'
              ? s.style
              : 'happy',
        };
      case 'blush':
        return {
          type: 'blush',
          cx: num(s.cx, 380),
          cy: num(s.cy, 480),
          rx: Math.max(10, num(s.rx, 28)),
          ry: Math.max(8, num(s.ry, 15)),
          color: typeof s.color === 'string' && s.color.trim() ? s.color.trim() : '#FB7185',
        };
      case 'sparkle':
        return {
          type: 'sparkle',
          cx: num(s.cx, 260),
          cy: num(s.cy, 260),
          r: Math.max(12, num(s.r, 24)),
          color: typeof s.color === 'string' && s.color.trim() ? s.color.trim() : '#FBBF24',
        };
      default:
        return null;
    }
  };

  const stepGroups: VectorStepGroup[] = ([1, 2, 3, 4, 5] as const).map((stepNum) => {
    const found = rawGroups.find(
      (g) => g && typeof g === 'object' && Number((g as Record<string, unknown>).stepNumber) === stepNum
    ) as Record<string, unknown> | undefined;
    const rawShapes = Array.isArray(found?.shapes) ? found!.shapes : [];
    const shapes = rawShapes
      .map(sanitizeShape)
      .filter((x): x is VectorPrimitive => x !== null);
    return { stepNumber: stepNum, shapes };
  });

  // Require at least 3 total ink shapes across Steps 1-4; otherwise fall back safely
  const totalInkShapes = stepGroups
    .slice(0, 4)
    .reduce((sum, g) => sum + g.shapes.length, 0);
  if (totalInkShapes < 3 || stepGroups[0].shapes.length === 0) {
    return fallback;
  }

  return {
    canvasSize: 1000,
    layoutNotes: typeof obj.layoutNotes === 'string' ? obj.layoutNotes : undefined,
    primaryColor:
      typeof obj.primaryColor === 'string' && obj.primaryColor.trim()
        ? obj.primaryColor.trim()
        : fallback.primaryColor,
    accentColor:
      typeof obj.accentColor === 'string' && obj.accentColor.trim()
        ? obj.accentColor.trim()
        : fallback.accentColor,
    stepGroups,
  };
}
