import type {
  ShapeZOrder,
  VectorDrawingBlueprint,
  VectorPathCommand,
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
  /** True for closed foreground/body shapes that cleanly occlude behind-strokes (eliminates X-ray overdraw!) */
  occludeClosed: boolean;
  /** Optional immediate fill right after drawing (e.g. solid black kawaii eyes, open pink mouth) */
  fillAfterDraw?: string;
  /** Optional glossy highlight dot drawn right after eye pupil finishes */
  highlightDot?: { cx: number; cy: number; r: number };
  /** Exact Painter's Algorithm layer: 0=behind, 1=normal, 2=front, 3=face, 4=detail */
  zRank: number;
  /** Linked color fill id (for unified Painter's Algorithm layering in Step 5 & final) */
  linkedFillId?: number;
}

export interface CompiledColorFill {
  id: number;
  points: Point2D[];
  fillColor: string;
  opacity: number;
  zRank: number;
  /** True for blush/accents that don't have a black outline stroke */
  isStandaloneOverlay?: boolean;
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
  markerColor?: string;
}

function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function polyLength(pts: Point2D[]): number {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i]);
  return l;
}

/**
 * Automatically boosts pale/washed-out pastel hex colors into bold, high-contrast, kid-friendly vibrant colors!
 * Preserves pure white (#FFFFFF), near-white highlights, and intentional dark/chocolate tones.
 */
export function boostToKidVibrantColor(hex: string): string {
  const clean = hex.trim();
  const m = clean.match(/^#([0-9a-f]{6})$/i);
  if (!m) return clean;

  const num = parseInt(m[1], 16);
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  let s = 0;
  let l = (max + min) / 2;

  // Keep pure white / ultra-light white highlights and dark browns/blacks untouched
  if (l >= 0.96 || l <= 0.22 || d < 0.04) {
    return clean;
  }

  s = d / (1 - Math.abs(2 * l - 1));
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;

  // Boost saturation & bring washed-out high lightness (> 0.68) down into rich punchy candy contrast!
  if (l > 0.64) {
    l = 0.56 + (l - 0.64) * 0.25; // Pulls 0.85 pale pastel down to crisp ~0.61 vibrant!
  }
  if (s < 0.82) {
    s = Math.min(0.98, Math.max(0.84, s * 1.35));
  }

  const hue2rgb = (p: number, q: number, tRaw: number) => {
    let t = tRaw;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };

  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const rr = Math.round(hue2rgb(p, q, h + 1 / 3) * 255);
  const gg = Math.round(hue2rgb(p, q, h) * 255);
  const bb = Math.round(hue2rgb(p, q, h - 1 / 3) * 255);

  return (
    '#' +
    [rr, gg, bb]
      .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function zOrderToRank(zOrder: ShapeZOrder | undefined, defaultRank = 1): number {
  if (zOrder === 'behind') return 0;
  if (zOrder === 'front') return 2;
  if (zOrder === 'normal') return 1;
  return defaultRank;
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
  pts.push({ x: x + w / 2, y });
  pushArc(x + w - r, y + r, -Math.PI / 2, 0);
  pushArc(x + w - r, y + h - r, 0, Math.PI / 2);
  pushArc(x + r, y + h - r, Math.PI / 2, Math.PI);
  pushArc(x + r, y + r, Math.PI, Math.PI * 1.5);
  pts.push({ x: x + w / 2, y });
  return pts;
}

function samplePathCommands(commands: VectorPathCommand[]): {
  points: Point2D[];
  isClosed: boolean;
} {
  const out: Point2D[] = [];
  let cur: Point2D = { x: 500, y: 500 };
  let start: Point2D | null = null;
  let isClosed = false;

  for (const cmd of commands) {
    if (cmd.op === 'M') {
      cur = { x: cmd.x, y: cmd.y };
      if (!start) start = { ...cur };
      out.push({ ...cur });
    } else if (cmd.op === 'L') {
      const next = { x: cmd.x, y: cmd.y };
      const segs = Math.max(3, Math.ceil(dist(cur, next) / 14));
      for (let i = 1; i <= segs; i++) {
        const t = i / segs;
        out.push({ x: cur.x + (next.x - cur.x) * t, y: cur.y + (next.y - cur.y) * t });
      }
      cur = next;
    } else if (cmd.op === 'Q') {
      const seg = sampleQuad(cur.x, cur.y, cmd.cx, cmd.cy, cmd.x, cmd.y, 20);
      out.push(...seg.slice(1));
      cur = { x: cmd.x, y: cmd.y };
    } else if (cmd.op === 'C') {
      const seg = sampleCubic(
        cur.x,
        cur.y,
        cmd.cx1,
        cmd.cy1,
        cmd.cx2,
        cmd.cy2,
        cmd.x,
        cmd.y,
        24
      );
      out.push(...seg.slice(1));
      cur = { x: cmd.x, y: cmd.y };
    } else if (cmd.op === 'Z' && start) {
      if (dist(cur, start) > 2) {
        const segs = Math.max(3, Math.ceil(dist(cur, start) / 14));
        for (let i = 1; i <= segs; i++) {
          const t = i / segs;
          out.push({ x: cur.x + (start.x - cur.x) * t, y: cur.y + (start.y - cur.y) * t });
        }
      }
      cur = { ...start };
      isClosed = true;
    }
  }

  if (!isClosed && out.length > 8 && dist(out[0], out[out.length - 1]) < 16) {
    isClosed = true;
  }

  return { points: out, isClosed };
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

  const targetBox = 720;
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
      lineWidth: Math.max(
        9,
        Math.min(18, Math.round(s.lineWidth * Math.min(1.25, Math.max(0.85, scale))))
      ),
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
 * Compiles a multi-step VectorDrawingBlueprint into Painter's-Algorithm-layered strokes & vibrant fills
 * so foreground shapes cleanly occlude overlapping behind-lines (ZERO X-ray overdraw!).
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
    rawFillColor: string | undefined,
    zRank: number,
    opacity = 1,
    isStandaloneOverlay = false
  ): number | undefined => {
    if (
      !rawFillColor ||
      rawFillColor === 'none' ||
      rawFillColor === 'transparent' ||
      points.length < 3
    ) {
      return undefined;
    }
    const vibrantColor = boostToKidVibrantColor(rawFillColor);
    const id = nextFillId++;
    const sweep = buildShapeMarkerSweep(points);
    colorFills.push({
      id,
      points,
      fillColor: vibrantColor,
      opacity,
      zRank,
      isStandaloneOverlay,
      ...sweep,
    });
    return id;
  };

  const getGroupShapes = (stepNum: 1 | 2 | 3 | 4 | 5): VectorPrimitive[] => {
    const found = blueprint.stepGroups.find((g) => g.stepNumber === stepNum);
    return found?.shapes ?? [];
  };

  for (const stage of [1, 2, 3, 4] as const) {
    const startIdx = strokes.length;
    const shapes = getGroupShapes(stage);

    for (const sh of shapes) {
      // Default zRank by pedagogical layer if not explicitly set:
      // Stage 1-2: behind(0), normal(1), front(2) | Stage 3 (face): 3 | Stage 4 (details): 4 (unless 'behind')
      const defaultRank = stage === 3 ? 3 : stage === 4 ? 4 : 1;

      if (sh.type === 'path') {
        const zRank = zOrderToRank(sh.zOrder, defaultRank);
        const { points: pts, isClosed } = samplePathCommands(sh.commands);
        if (pts.length >= 2) {
          // NEVER fill open paths (prevents coloring empty space inside open curved tails/lines!)
          const canFill = isClosed && pts.length >= 4 && sh.commands.length >= 3;
          const fillId = canFill && sh.fillColor
            ? pushColorFill(pts, sh.fillColor, zRank)
            : undefined;
          strokes.push({
            id: nextStrokeId++,
            stage,
            points: pts,
            length: polyLength(pts),
            strokeColor: sh.strokeColor || '#0F172A',
            lineWidth: sh.lineWidth || 13,
            occludeClosed: canFill,
            zRank,
            linkedFillId: fillId,
          });
        }
      } else if (sh.type === 'circle') {
        const zRank = zOrderToRank(sh.zOrder, defaultRank);
        const pts = sampleCircle(sh.cx, sh.cy, Math.max(4, sh.r));
        const fillId = pushColorFill(pts, sh.fillColor, zRank);
        strokes.push({
          id: nextStrokeId++,
          stage,
          points: pts,
          length: polyLength(pts),
          strokeColor: sh.strokeColor || '#0F172A',
          lineWidth: sh.lineWidth || 14,
          occludeClosed: true,
          zRank,
          linkedFillId: fillId,
        });
      } else if (sh.type === 'ellipse') {
        const zRank = zOrderToRank(sh.zOrder, defaultRank);
        const pts = sampleEllipse(
          sh.cx,
          sh.cy,
          Math.max(4, sh.rx),
          Math.max(4, sh.ry),
          sh.rotationDeg || 0
        );
        const fillId = pushColorFill(pts, sh.fillColor, zRank);
        strokes.push({
          id: nextStrokeId++,
          stage,
          points: pts,
          length: polyLength(pts),
          strokeColor: sh.strokeColor || '#0F172A',
          lineWidth: sh.lineWidth || 14,
          occludeClosed: true,
          zRank,
          linkedFillId: fillId,
        });
      } else if (sh.type === 'roundRect') {
        const zRank = zOrderToRank(sh.zOrder, defaultRank);
        const pts = sampleRoundRect(sh.x, sh.y, Math.max(8, sh.w), Math.max(8, sh.h), sh.r ?? 28);
        const fillId = pushColorFill(pts, sh.fillColor, zRank);
        strokes.push({
          id: nextStrokeId++,
          stage,
          points: pts,
          length: polyLength(pts),
          strokeColor: sh.strokeColor || '#0F172A',
          lineWidth: sh.lineWidth || 14,
          occludeClosed: true,
          zRank,
          linkedFillId: fillId,
        });
      } else if (sh.type === 'arc') {
        const zRank = zOrderToRank(sh.zOrder, defaultRank);
        const pts = sampleArc(sh.cx, sh.cy, Math.max(4, sh.r), sh.startAngleDeg, sh.endAngleDeg);
        strokes.push({
          id: nextStrokeId++,
          stage,
          points: pts,
          length: polyLength(pts),
          strokeColor: sh.strokeColor || '#0F172A',
          lineWidth: sh.lineWidth || 13,
          occludeClosed: false,
          zRank,
        });
      } else if (sh.type === 'line') {
        const zRank = zOrderToRank(sh.zOrder, defaultRank);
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
          strokeColor: sh.strokeColor || '#0F172A',
          lineWidth: sh.lineWidth || 11,
          occludeClosed: false,
          zRank,
        });
      } else if (sh.type === 'quad') {
        const zRank = zOrderToRank(sh.zOrder, defaultRank);
        const pts = sampleQuad(sh.x1, sh.y1, sh.cx, sh.cy, sh.x2, sh.y2);
        const isClosed = Boolean(sh.close);
        if (isClosed) pts.push({ x: sh.x1, y: sh.y1 });
        // NEVER fill an open curved stroke (e.g. curved tail or semicircle line) — only closed shapes!
        const fillId = isClosed && sh.fillColor ? pushColorFill(pts, sh.fillColor, zRank) : undefined;
        strokes.push({
          id: nextStrokeId++,
          stage,
          points: pts,
          length: polyLength(pts),
          strokeColor: sh.strokeColor || '#0F172A',
          lineWidth: sh.lineWidth || 13,
          occludeClosed: isClosed,
          zRank,
          linkedFillId: fillId,
        });
      } else if (sh.type === 'cubic') {
        const zRank = zOrderToRank(sh.zOrder, defaultRank);
        const pts = sampleCubic(sh.x1, sh.y1, sh.cx1, sh.cy1, sh.cx2, sh.cy2, sh.x2, sh.y2);
        const isClosed = Boolean(sh.close);
        if (isClosed) pts.push({ x: sh.x1, y: sh.y1 });
        // NEVER fill an open curved stroke (e.g. S-curved tail) — only closed shapes!
        const fillId = isClosed && sh.fillColor ? pushColorFill(pts, sh.fillColor, zRank) : undefined;
        strokes.push({
          id: nextStrokeId++,
          stage,
          points: pts,
          length: polyLength(pts),
          strokeColor: sh.strokeColor || '#0F172A',
          lineWidth: sh.lineWidth || 13,
          occludeClosed: isClosed,
          zRank,
          linkedFillId: fillId,
        });
      } else if (sh.type === 'polygon') {
        const zRank = zOrderToRank(sh.zOrder, defaultRank);
        const isClosed = sh.close !== false;
        const pts = samplePolygon(sh.points, isClosed, Boolean(sh.smooth));
        if (pts.length >= 2) {
          const fillId =
            isClosed && pts.length >= 3 && sh.fillColor
              ? pushColorFill(pts, sh.fillColor, zRank)
              : undefined;
          strokes.push({
            id: nextStrokeId++,
            stage,
            points: pts,
            length: polyLength(pts),
            strokeColor: sh.strokeColor || '#0F172A',
            lineWidth: sh.lineWidth || 14,
            occludeClosed: isClosed && pts.length >= 3,
            zRank,
            linkedFillId: fillId,
          });
        }
      } else if (sh.type === 'kawaiiEye') {
        const r = Math.max(10, Math.min(48, sh.r));
        const pts = sampleCircle(sh.cx, sh.cy, r, -90, 32);
        strokes.push({
          id: nextStrokeId++,
          stage,
          points: pts,
          length: polyLength(pts),
          strokeColor: '#0F172A',
          lineWidth: 10,
          occludeClosed: true,
          fillAfterDraw: '#0F172A',
          highlightDot: { cx: sh.cx - r * 0.3, cy: sh.cy - r * 0.3, r: Math.max(4, r * 0.32) },
          // Always render eyes above Step 4 details (zRank 4) so muzzles/stripes never cover eyes!
          zRank: 5,
        });
      } else if (sh.type === 'kawaiiSmile') {
        const hw = Math.max(12, sh.width / 2);
        const style = sh.style || 'happy';
        if (style === 'cat') {
          const leftHalf = sampleQuad(
            sh.cx - hw,
            sh.cy,
            sh.cx - hw * 0.5,
            sh.cy + hw * 0.75,
            sh.cx,
            sh.cy + hw * 0.1,
            16
          );
          const rightHalf = sampleQuad(
            sh.cx,
            sh.cy + hw * 0.1,
            sh.cx + hw * 0.5,
            sh.cy + hw * 0.75,
            sh.cx + hw,
            sh.cy,
            16
          );
          const pts = leftHalf.concat(rightHalf.slice(1));
          strokes.push({
            id: nextStrokeId++,
            stage,
            points: pts,
            length: polyLength(pts),
            strokeColor: '#0F172A',
            lineWidth: 11,
            occludeClosed: false,
            zRank: 5,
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
            strokeColor: '#0F172A',
            lineWidth: 10,
            occludeClosed: true,
            fillAfterDraw: '#FF2A6D',
            zRank: 5,
          });
        } else {
          const depth = style === 'tiny' ? hw * 0.55 : hw * 0.95;
          const pts = sampleQuad(sh.cx - hw, sh.cy, sh.cx, sh.cy + depth, sh.cx + hw, sh.cy, 20);
          strokes.push({
            id: nextStrokeId++,
            stage,
            points: pts,
            length: polyLength(pts),
            strokeColor: '#0F172A',
            lineWidth: 11,
            occludeClosed: false,
            zRank: 5,
          });
        }
      } else if (sh.type === 'blush') {
        const pts = sampleEllipse(sh.cx, sh.cy, Math.max(8, sh.rx), Math.max(6, sh.ry), 0, 28);
        pushColorFill(pts, sh.color || '#FF3366', 4, 0.72, true);
      } else if (sh.type === 'sparkle') {
        sparkles.push({
          cx: sh.cx,
          cy: sh.cy,
          r: Math.max(12, sh.r),
          color: boostToKidVibrantColor(sh.color || '#FFD60A'),
        });
      }
    }

    stageRanges[stage] = { startIdx, endIdx: strokes.length };
  }

  // Step 5 explicit blush & sparkles
  for (const sh of getGroupShapes(5)) {
    if (sh.type === 'blush') {
      const pts = sampleEllipse(sh.cx, sh.cy, Math.max(8, sh.rx), Math.max(6, sh.ry), 0, 28);
      pushColorFill(pts, sh.color || '#FF3366', 4, 0.74, true);
    } else if (sh.type === 'sparkle') {
      sparkles.push({
        cx: sh.cx,
        cy: sh.cy,
        r: Math.max(12, sh.r),
        color: boostToKidVibrantColor(sh.color || '#FFD60A'),
      });
    } else if (sh.type === 'circle' && sh.fillColor) {
      pushColorFill(sampleCircle(sh.cx, sh.cy, Math.max(4, sh.r)), sh.fillColor, 4, 1, true);
    } else if (sh.type === 'ellipse' && sh.fillColor) {
      pushColorFill(
        sampleEllipse(sh.cx, sh.cy, Math.max(4, sh.rx), Math.max(4, sh.ry), sh.rotationDeg || 0),
        sh.fillColor,
        4,
        1,
        true
      );
    }
  }

  // Painter's Algorithm sort for Step 5 coloring order: behind -> normal -> front -> overlays
  colorFills.sort((a, b) => {
    if (a.zRank !== b.zRank) return a.zRank - b.zRank;
    return a.id - b.id;
  });

  if (colorFills.length === 0 && strokes.length > 0) {
    const firstClosed = strokes.find((s) => s.occludeClosed && s.points.length > 10);
    if (firstClosed) {
      const fid = pushColorFill(
        firstClosed.points,
        blueprint.primaryColor || '#FF9F1C',
        firstClosed.zRank,
        1,
        false
      );
      firstClosed.linkedFillId = fid;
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

function drawOccludingStroke(
  ctx: CanvasRenderingContext2D,
  stroke: CompiledStroke,
  progress01: number,
  fillOverride?: { fill: CompiledColorFill; fillProgress: number }
): void {
  const pts = stroke.points;
  if (pts.length < 2 || progress01 <= 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 1. Opaque white occlusion for closed completed shapes -> ELIMINATES ALL X-RAY OVERDRAW!
  if (progress01 >= 0.99 && stroke.occludeClosed) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fillStyle = stroke.fillAfterDraw || '#FFFFFF';
    ctx.fill();

    // 2. If in Step 5 or final, paint vibrant clipped marker color right inside this exact shape!
    if (fillOverride && fillOverride.fillProgress > 0) {
      drawClippedColorFill(ctx, fillOverride.fill, fillOverride.fillProgress);
    }
  }

  // 3. Crisp black outline stroke on top of its own fill
  ctx.strokeStyle = stroke.strokeColor;
  ctx.lineWidth = stroke.lineWidth;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);

  if (progress01 >= 1) {
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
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
 * Renders the programmatic vector drawing using strict Painter's Algorithm z-order (ZERO X-ray overdraw!)
 * with bold high-contrast kid-friendly colors and a dynamic multi-color brush marker in Step 5!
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

  // Lookup map from fillId -> CompiledColorFill
  const fillById = new Map<number, CompiledColorFill>();
  for (const f of drawing.colorFills) fillById.set(f.id, f);

  // Helper: draw a set of strokes + standalone overlays in strict Painter's Algorithm zRank order!
  const drawInPaintersOrder = (
    visibleStrokes: Array<{ stroke: CompiledStroke; progress: number }>,
    fillProgressById?: Map<number, number>
  ) => {
    const sorted = visibleStrokes.slice().sort((a, b) => {
      if (a.stroke.zRank !== b.stroke.zRank) return a.stroke.zRank - b.stroke.zRank;
      return a.stroke.id - b.stroke.id;
    });

    for (const item of sorted) {
      const fId = item.stroke.linkedFillId;
      const linkedFill = fId ? fillById.get(fId) : undefined;
      const fProg = fId && fillProgressById ? fillProgressById.get(fId) ?? 0 : 0;
      drawOccludingStroke(
        ctx,
        item.stroke,
        item.progress,
        linkedFill && fProg > 0 ? { fill: linkedFill, fillProgress: fProg } : undefined
      );
    }

    // Standalone color overlays (e.g. rosy blush cheeks on top of head fill!)
    if (fillProgressById) {
      for (const f of drawing.colorFills) {
        if (!f.isStandaloneOverlay) continue;
        const fp = fillProgressById.get(f.id) ?? 0;
        if (fp > 0) drawClippedColorFill(ctx, f, fp);
      }
    }
  };

  if (mode === 'final') {
    const fullFills = new Map<number, number>();
    for (const f of drawing.colorFills) fullFills.set(f.id, 1);

    drawInPaintersOrder(
      drawing.strokes.map((stroke) => ({ stroke, progress: 1 })),
      fullFills
    );

    drawing.sparkles.forEach((sp, idx) => {
      const pulse = 0.78 + 0.22 * Math.sin(pulseTimeSec * 8 + idx * 1.4);
      drawVectorSparkle(ctx, sp, pulse);
    });
    ctx.restore();
    return null;
  }

  if (mode === 5) {
    // === STEP 5: DYNAMIC MULTI-COLOR MARKER COLORING INSIDE EACH CLOSED SHAPE! ===
    const fills = drawing.colorFills;
    const fillProgressById = new Map<number, number>();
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
            weight: Math.min(85, dist(from, to) * 0.25 + 18),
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
              markerColor: fills[sp.fillIdx].fillColor,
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
              markerColor: f.fillColor,
            };
          }
          break;
        }
        acc += sp.weight;
      }

      for (let i = 0; i < fills.length; i++) {
        if (i < activeFillIdx) fillProgressById.set(fills[i].id, 1);
        else if (i === activeFillIdx && activeFillT > 0) {
          fillProgressById.set(fills[i].id, activeFillT);
        }
      }
    }

    drawInPaintersOrder(
      drawing.strokes.map((stroke) => ({ stroke, progress: 1 })),
      fillProgressById
    );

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

  // === STEPS 1..4: ZERO-OVERDRAW STROKE-BY-STROKE PROGRAMMATIC DRAWING ===
  const range = drawing.stageRanges[mode];
  const slice = drawing.strokes.slice(range.startIdx, range.endIdx);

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

  const visibleStrokes: Array<{ stroke: CompiledStroke; progress: number }> = [];
  for (let i = 0; i < completedUpTo; i++) {
    visibleStrokes.push({ stroke: drawing.strokes[i], progress: 1 });
  }
  if (activeStrokeIdx >= 0) {
    visibleStrokes.push({ stroke: drawing.strokes[activeStrokeIdx], progress: activeStrokeT });
  }

  drawInPaintersOrder(visibleStrokes);

  ctx.restore();
  if (!cursorLocal) return null;
  return {
    ...cursorLocal,
    tipX: boxX + cursorLocal.tipX * scale,
    tipY: boxY + cursorLocal.tipY * scale,
  };
}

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
 * Renders the finished colored vector drawing onto a clean 512x512 white PNG (base64)
 * so Gemini Multimodal Vision can visually inspect and verify likeness before generating the video!
 */
export function renderCompiledFinalPngBase64(drawing: CompiledVectorDrawing, size = 512): string {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, size, size);
  renderProgrammaticVectorStage(ctx, drawing, 'final', 1, 20, 20, size - 40, 0);
  const dataUrl = c.toDataURL('image/png');
  return dataUrl.split(',')[1] || '';
}

/**
 * High-contrast, kid-friendly, ZERO-OVERDRAW built-in demo blueprints (proper behind/normal/front layering!).
 */
export function getDemoVectorBlueprint(subject: string): VectorDrawingBlueprint {
  const s = subject.toLowerCase();

  if (s.includes('frog') || s.includes('katak') || s.includes('kodok')) {
    return {
      canvasSize: 1000,
      primaryColor: '#4ADE00',
      accentColor: '#FFD60A',
      stepGroups: [
        {
          stepNumber: 1,
          shapes: [
            { type: 'ellipse', cx: 500, cy: 530, rx: 230, ry: 185, fillColor: '#4CC900', zOrder: 'normal' },
          ],
        },
        {
          stepNumber: 2,
          shapes: [
            { type: 'circle', cx: 365, cy: 345, r: 78, fillColor: '#4CC900', zOrder: 'behind' },
            { type: 'circle', cx: 635, cy: 345, r: 78, fillColor: '#4CC900', zOrder: 'behind' },
            { type: 'ellipse', cx: 330, cy: 690, rx: 58, ry: 34, fillColor: '#2B9348', zOrder: 'front' },
            { type: 'ellipse', cx: 670, cy: 690, rx: 58, ry: 34, fillColor: '#2B9348', zOrder: 'front' },
          ],
        },
        {
          stepNumber: 3,
          shapes: [
            { type: 'kawaiiEye', cx: 365, cy: 345, r: 30 },
            { type: 'kawaiiEye', cx: 635, cy: 345, r: 30 },
            { type: 'kawaiiSmile', cx: 500, cy: 495, width: 130, style: 'happy' },
          ],
        },
        {
          stepNumber: 4,
          shapes: [
            { type: 'ellipse', cx: 500, cy: 622, rx: 122, ry: 68, fillColor: '#FFE600', zOrder: 'front' },
            { type: 'circle', cx: 472, cy: 452, r: 7, fillColor: '#0F172A' },
            { type: 'circle', cx: 528, cy: 452, r: 7, fillColor: '#0F172A' },
          ],
        },
        {
          stepNumber: 5,
          shapes: [
            { type: 'blush', cx: 355, cy: 492, rx: 34, ry: 18, color: '#FF2A6D' },
            { type: 'blush', cx: 645, cy: 492, rx: 34, ry: 18, color: '#FF2A6D' },
            { type: 'sparkle', cx: 225, cy: 280, r: 28, color: '#FFD60A' },
            { type: 'sparkle', cx: 775, cy: 295, r: 24, color: '#00BBF9' },
          ],
        },
      ],
    };
  }

  if (s.includes('boba') || s.includes('tea') || s.includes('cup') || s.includes('minum')) {
    return {
      canvasSize: 1000,
      primaryColor: '#FFCA3A',
      accentColor: '#FF2A85',
      stepGroups: [
        {
          stepNumber: 1,
          shapes: [
            // Clean tapered trapezoid cup (normal layer)
            {
              type: 'polygon',
              points: [
                [340, 355],
                [660, 355],
                [615, 765],
                [385, 765],
              ],
              smooth: false,
              close: true,
              fillColor: '#FFCA3A',
              zOrder: 'normal',
            },
          ],
        },
        {
          stepNumber: 2,
          shapes: [
            // Straw goes BEHIND the lid -> ZERO line crossing inside lid!
            { type: 'roundRect', x: 466, y: 150, w: 68, h: 195, r: 16, fillColor: '#00BBF9', zOrder: 'behind' },
            // Lid goes IN FRONT of both cup rim & straw -> ZERO overdraw!
            { type: 'roundRect', x: 305, y: 318, w: 390, h: 58, r: 26, fillColor: '#FF2A85', zOrder: 'front' },
          ],
        },
        {
          stepNumber: 3,
          shapes: [
            { type: 'kawaiiEye', cx: 430, cy: 500, r: 26 },
            { type: 'kawaiiEye', cx: 570, cy: 500, r: 26 },
            { type: 'kawaiiSmile', cx: 500, cy: 530, width: 64, style: 'happy' },
          ],
        },
        {
          stepNumber: 4,
          shapes: [
            // Rich dark chocolate pearls cleanly spaced INSIDE the cup walls
            { type: 'circle', cx: 432, cy: 705, r: 24, fillColor: '#3D1808', zOrder: 'front' },
            { type: 'circle', cx: 500, cy: 712, r: 24, fillColor: '#3D1808', zOrder: 'front' },
            { type: 'circle', cx: 568, cy: 705, r: 24, fillColor: '#3D1808', zOrder: 'front' },
            { type: 'circle', cx: 466, cy: 650, r: 23, fillColor: '#3D1808', zOrder: 'front' },
            { type: 'circle', cx: 534, cy: 650, r: 23, fillColor: '#3D1808', zOrder: 'front' },
          ],
        },
        {
          stepNumber: 5,
          shapes: [
            { type: 'blush', cx: 382, cy: 540, rx: 28, ry: 15, color: '#FF2A6D' },
            { type: 'blush', cx: 618, cy: 540, rx: 28, ry: 15, color: '#FF2A6D' },
            { type: 'sparkle', cx: 265, cy: 255, r: 28, color: '#FFD60A' },
            { type: 'sparkle', cx: 745, cy: 420, r: 24, color: '#FF2A85' },
          ],
        },
      ],
    };
  }

  if (s.includes('ghost') || s.includes('hantu')) {
    return {
      canvasSize: 1000,
      primaryColor: '#00BBF9',
      accentColor: '#FFD60A',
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
              fillColor: '#00BBF9',
              zOrder: 'normal',
            },
          ],
        },
        {
          stepNumber: 2,
          shapes: [
            { type: 'quad', x1: 300, y1: 480, cx: 205, cy: 440, x2: 265, y2: 550, close: true, fillColor: '#00BBF9', zOrder: 'behind' },
            { type: 'quad', x1: 700, y1: 480, cx: 795, cy: 440, x2: 735, y2: 550, close: true, fillColor: '#00BBF9', zOrder: 'behind' },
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
            { type: 'circle', cx: 760, cy: 270, r: 26, fillColor: '#FFD60A', zOrder: 'front' },
            { type: 'circle', cx: 245, cy: 310, r: 18, fillColor: '#FF2A85', zOrder: 'front' },
          ],
        },
        {
          stepNumber: 5,
          shapes: [
            { type: 'blush', cx: 368, cy: 492, rx: 30, ry: 16, color: '#FF2A6D' },
            { type: 'blush', cx: 632, cy: 492, rx: 30, ry: 16, color: '#FF2A6D' },
            { type: 'sparkle', cx: 260, cy: 230, r: 28, color: '#FFD60A' },
            { type: 'sparkle', cx: 755, cy: 650, r: 24, color: '#9B5DE5' },
          ],
        },
      ],
    };
  }

  // Default: Bold High-Contrast Kid-Friendly Cute Cat (ZERO Overdraw — Head in front of Body & Ears!)
  return {
    canvasSize: 1000,
    layoutNotes: 'Head front (500,405), Body behind (500,640), Ears behind head, Paws front over body',
    primaryColor: '#FF9F1C',
    accentColor: '#FF2A85',
    stepGroups: [
      {
        stepNumber: 1,
        shapes: [
          // Head is zOrder 'front' so it cleanly covers the top edge of Body & base of Ears!
          { type: 'ellipse', cx: 500, cy: 405, rx: 185, ry: 162, fillColor: '#FF9F1C', zOrder: 'front' },
          { type: 'ellipse', cx: 500, cy: 640, rx: 158, ry: 135, fillColor: '#FF9F1C', zOrder: 'behind' },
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
            close: true,
            fillColor: '#FF7B00',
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
            close: true,
            fillColor: '#FF7B00',
            zOrder: 'behind',
          },
          { type: 'ellipse', cx: 422, cy: 625, rx: 38, ry: 28, rotationDeg: 14, fillColor: '#FFE066', zOrder: 'front' },
          { type: 'ellipse', cx: 578, cy: 625, rx: 38, ry: 28, rotationDeg: -14, fillColor: '#FFE066', zOrder: 'front' },
          { type: 'cubic', x1: 642, y1: 695, cx1: 790, cy1: 685, cx2: 785, cy2: 530, x2: 710, y2: 565, zOrder: 'behind' },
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
            y1: 274,
            cx: 358,
            cy: 200,
            x2: 426,
            y2: 252,
            close: true,
            fillColor: '#FF2A85',
            zOrder: 'behind',
          },
          {
            type: 'quad',
            x1: 574,
            y1: 252,
            cx: 642,
            cy: 200,
            x2: 622,
            y2: 274,
            close: true,
            fillColor: '#FF2A85',
            zOrder: 'behind',
          },
          { type: 'line', x1: 300, y1: 420, x2: 228, y2: 408 },
          { type: 'line', x1: 300, y1: 454, x2: 228, y2: 462 },
          { type: 'line', x1: 700, y1: 420, x2: 772, y2: 408 },
          { type: 'line', x1: 700, y1: 454, x2: 772, y2: 462 },
        ],
      },
      {
        stepNumber: 5,
        shapes: [
          { type: 'blush', cx: 376, cy: 442, rx: 28, ry: 15, color: '#FF2A6D' },
          { type: 'blush', cx: 624, cy: 442, rx: 28, ry: 15, color: '#FF2A6D' },
          { type: 'sparkle', cx: 245, cy: 250, r: 28, color: '#FFD60A' },
          { type: 'sparkle', cx: 765, cy: 270, r: 24, color: '#00BBF9' },
          { type: 'sparkle', cx: 745, cy: 740, r: 22, color: '#FF2A85' },
        ],
      },
    ],
  };
}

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

  const parseZ = (v: unknown): ShapeZOrder | undefined =>
    v === 'behind' || v === 'normal' || v === 'front' ? v : undefined;

  const sanitizeShape = (item: unknown): VectorPrimitive | null => {
    if (!item || typeof item !== 'object') return null;
    const s = item as Record<string, unknown>;
    const type = String(s.type || '').trim();
    const fillColor =
      typeof s.fillColor === 'string' && s.fillColor.trim() ? s.fillColor.trim() : undefined;
    const strokeColor =
      typeof s.strokeColor === 'string' && s.strokeColor.trim() ? s.strokeColor.trim() : undefined;
    const lineWidth =
      typeof s.lineWidth === 'number' && Number.isFinite(s.lineWidth) ? s.lineWidth : undefined;
    const zOrder = parseZ(s.zOrder);

    switch (type) {
      case 'path': {
        const rawCmds = Array.isArray(s.commands) ? s.commands : [];
        const commands: VectorPathCommand[] = [];
        for (const c of rawCmds) {
          if (!c || typeof c !== 'object') continue;
          const co = c as Record<string, unknown>;
          const op = String(co.op || '').toUpperCase();
          if (op === 'M') commands.push({ op: 'M', x: num(co.x, 500), y: num(co.y, 500) });
          else if (op === 'L') commands.push({ op: 'L', x: num(co.x, 500), y: num(co.y, 500) });
          else if (op === 'Q') {
            commands.push({
              op: 'Q',
              cx: num(co.cx, 500),
              cy: num(co.cy, 500),
              x: num(co.x, 500),
              y: num(co.y, 500),
            });
          } else if (op === 'C') {
            commands.push({
              op: 'C',
              cx1: num(co.cx1, 500),
              cy1: num(co.cy1, 500),
              cx2: num(co.cx2, 500),
              cy2: num(co.cy2, 500),
              x: num(co.x, 500),
              y: num(co.y, 500),
            });
          } else if (op === 'Z') commands.push({ op: 'Z' });
        }
        if (commands.length < 2) return null;
        return { type: 'path', commands, fillColor, strokeColor, lineWidth, zOrder };
      }
      case 'circle':
        return {
          type: 'circle',
          cx: num(s.cx, 500),
          cy: num(s.cy, 500),
          r: Math.max(4, num(s.r, 120)),
          fillColor,
          strokeColor,
          lineWidth,
          zOrder,
        };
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
          zOrder,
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
          zOrder,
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
        return {
          type: 'kawaiiEye',
          cx: num(s.cx, 430),
          cy: num(s.cy, 440),
          r: Math.max(10, num(s.r, 26)),
        };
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
          color: typeof s.color === 'string' && s.color.trim() ? s.color.trim() : '#FF2A6D',
        };
      case 'sparkle':
        return {
          type: 'sparkle',
          cx: num(s.cx, 260),
          cy: num(s.cy, 260),
          r: Math.max(12, num(s.r, 24)),
          color: typeof s.color === 'string' && s.color.trim() ? s.color.trim() : '#FFD60A',
        };
      default:
        return null;
    }
  };

  const subjectHint = fallbackSubject || '';
  const wantsKawaiiFace =
    /\b(kawaii|smiling|smile|berwajah|tersenyum|wajah|face|cute\s+face)\b/i.test(subjectHint);
  // Living creatures MUST ALWAYS keep their eyes & face (even if their color is "orange", "peach", "lemon", etc.!)
  const isLivingCreature =
    /\b(cat|kucing|kitten|dog|anjing|puppy|tiger|harimau|macan|lion|singa|bear|beruang|panda|koala|rabbit|bunny|kelinci|fox|rubah|wolf|serigala|deer|rusa|elephant|gajah|giraffe|jerapah|zebra|horse|kuda|unicorn|cow|sapi|pig|babi|sheep|domba|goat|kambing|monkey|monyet|gorilla|frog|katak|kodok|turtle|kura|crocodile|alligator|buaya|snake|ular|lizard|kadal|dinosaur|dinosaurus|dino|t-?rex|dragon|naga|fish|ikan|shark|hiu|whale|paus|dolphin|lumba|octopus|gurita|crab|kepiting|jellyfish|ubur|seahorse|bird|burung|duck|bebek|chicken|ayam|penguin|pinguin|owl|eagle|elang|parrot|beo|swan|angsa|flamingo|butterfly|kupu|bee|lebah|ladybug|kepik|ant|semut|spider|laba|snail|siput|caterpillar|ulat|mermaid|putri\s+duyung|princess|putri|prince|pangeran|boy|girl|anak|astronaut|astronot|robot|alien|monster|ghost|hantu|fairy|peri|witch|penyihir|superhero|santa|snowman|hamster|mouse|tikus|squirrel|tupai|hedgehog|landak|kangaroo|kanguru|hippo|rhino|badak|camel|unta|sloth|otter|seal|walrus|bat|kelelawar|cheetah|leopard|panther|jaguar|animal|hewan)\b/i.test(
      subjectHint
    );
  const isNaturalInanimate =
    !isLivingCreature &&
    !wantsKawaiiFace &&
    /\b(apple|apel|banana|pisang|watermelon|semangka|strawberry|stroberi|mango|mangga|jeruk|orange\s+fruit|grape|anggur|pineapple|nanas|ceri|cherry\s+fruit|peach\s+fruit|pear|pir|lemon\s+fruit|avocado|alpukat|melon|papaya|pepaya|kiwi|fruit|buah|carrot|wortel|broccoli|tomato|tomat|flower|bunga|rose|mawar|sunflower|tree|pohon|leaf|daun|house|rumah|car|mobil|truck|truk|bus|train|kereta|airplane|pesawat|rocket|roket|boat|kapal|ship|bicycle|sepeda|guitar|gitar|book|buku|pencil|pensil|chair|kursi|mountain|gunung)\b/i.test(
      subjectHint
    );
  const isNoGenericSmileAnimal =
    /\b(crocodile|alligator|buaya|shark|hiu|bird|burung|duck|bebek|penguin|pinguin|owl|eagle|elang|parrot|beo|chicken|ayam|swan|angsa|flamingo|toucan|pelican)\b/i.test(
      subjectHint
    );
  const isReptileNoBlush =
    !wantsKawaiiFace && /\b(crocodile|alligator|buaya|shark|hiu)\b/i.test(subjectHint);
  const allowsCatMouth =
    /\b(cat|kucing|kitten|bunny|rabbit|kelinci|bear|beruang|panda|koala|hamster|fox|rubah|dog|anjing|puppy|tiger|harimau|lion|singa|wolf|serigala|mouse|tikus)\b/i.test(
      subjectHint
    );

  const stepGroups: VectorStepGroup[] = ([1, 2, 3, 4, 5] as const).map((stepNum) => {
    const found = rawGroups.find(
      (g) => g && typeof g === 'object' && Number((g as Record<string, unknown>).stepNumber) === stepNum
    ) as Record<string, unknown> | undefined;
    const rawShapes = Array.isArray(found?.shapes) ? found!.shapes : [];
    const shapes = rawShapes
      .map(sanitizeShape)
      .filter((x): x is VectorPrimitive => {
        if (!x) return false;
        if (
          isNaturalInanimate &&
          (x.type === 'kawaiiEye' || x.type === 'kawaiiSmile' || x.type === 'blush')
        ) {
          return false;
        }
        if (isNoGenericSmileAnimal && x.type === 'kawaiiSmile') {
          return false;
        }
        if (isReptileNoBlush && x.type === 'blush') {
          return false;
        }
        return true;
      })
      .map((x) => {
        if (x.type === 'kawaiiSmile' && x.style === 'cat' && !allowsCatMouth) {
          return { ...x, style: 'happy' as const };
        }
        return x;
      });
    return { stepNumber: stepNum, shapes };
  });

  const totalInkShapes = stepGroups.slice(0, 4).reduce((sum, g) => sum + g.shapes.length, 0);
  if (totalInkShapes < 3 || stepGroups[0].shapes.length === 0) {
    return fallback;
  }

  return {
    canvasSize: 1000,
    layoutNotes: typeof obj.layoutNotes === 'string' ? obj.layoutNotes : undefined,
    primaryColor:
      typeof obj.primaryColor === 'string' && obj.primaryColor.trim()
        ? boostToKidVibrantColor(obj.primaryColor.trim())
        : fallback.primaryColor,
    accentColor:
      typeof obj.accentColor === 'string' && obj.accentColor.trim()
        ? boostToKidVibrantColor(obj.accentColor.trim())
        : fallback.accentColor,
    stepGroups,
  };
}
