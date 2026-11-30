export interface Point2D {
  x: number;
  y: number;
}

export interface TracedStroke {
  id: number;
  points: Point2D[];
  length: number;
  brushRadius: number;
  stage: 1 | 2 | 3 | 4 | 5; // 1 = pure basic geometry, 2 = body/ears/limbs, 3 = face, 4 = details, 5 = color pass
  isColorPass: boolean;
  /** Bounds in normalized 0..1 coordinates */
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export interface TracedArtwork {
  width: number;
  height: number;
  /** Ordered ink drawing strokes across Steps 1..4 */
  inkStrokes: TracedStroke[];
  /** Ordered marker coloring strokes for Step 5 */
  colorStrokes: TracedStroke[];
  /** Pre-grouped stage index ranges for Step 1..4 */
  stageRanges: Record<1 | 2 | 3 | 4, { startIdx: number; endIdx: number }>;
  /** True when strokes came from 4 distinct cumulative step layers (L1..L4) */
  usesLayerDiff: boolean;
  totalInkLength: number;
  totalColorLength: number;
}

function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function polylineLength(pts: Point2D[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += dist(pts[i - 1], pts[i]);
  }
  return len;
}

function smoothPolyline(pts: Point2D[], passes = 2): Point2D[] {
  if (pts.length <= 2) return pts;
  const isClosed = dist(pts[0], pts[pts.length - 1]) < 4;
  let cur = pts;
  for (let p = 0; p < passes; p++) {
    const next: Point2D[] = [cur[0]];
    for (let i = 1; i < cur.length - 1; i++) {
      next.push({
        x: cur[i - 1].x * 0.22 + cur[i].x * 0.56 + cur[i + 1].x * 0.22,
        y: cur[i - 1].y * 0.22 + cur[i].y * 0.56 + cur[i + 1].y * 0.22,
      });
    }
    next.push(isClosed ? { ...next[0] } : cur[cur.length - 1]);
    cur = next;
  }
  return cur;
}

/**
 * Resamples a polyline to uniform spacing so pen velocity stays silky-smooth and constant.
 */
function resamplePolyline(pts: Point2D[], stepPx: number): Point2D[] {
  if (pts.length <= 2) return pts;
  const out: Point2D[] = [pts[0]];
  let accum = 0;
  for (let i = 1; i < pts.length; i++) {
    let prev = pts[i - 1];
    const curr = pts[i];
    let d = dist(prev, curr);
    while (accum + d >= stepPx && d > 0.0001) {
      const ratio = (stepPx - accum) / d;
      const nx = prev.x + (curr.x - prev.x) * ratio;
      const ny = prev.y + (curr.y - prev.y) * ratio;
      const np = { x: nx, y: ny };
      out.push(np);
      prev = np;
      d = dist(prev, curr);
      accum = 0;
    }
    accum += d;
  }
  const last = pts[pts.length - 1];
  if (dist(out[out.length - 1], last) > 1.5) {
    out.push(last);
  }
  return out;
}

/**
 * Normalizes stroke drawing direction for kid-friendly human ergonomics:
 * - Closed loops (circles/ovals/eyes): ALWAYS start at 12 o'clock (top-most point) and draw clockwise!
 * - Open strokes: draw left-to-right (horizontal) or top-to-bottom (vertical).
 */
export function normalizeKidFriendlyDirection(pts: Point2D[]): Point2D[] {
  if (pts.length < 3) return pts;

  const first = pts[0];
  const last = pts[pts.length - 1];
  const isClosed = pts.length >= 10 && dist(first, last) <= 18;

  if (isClosed) {
    // Strip duplicate closing point temporarily
    const loop = dist(first, last) < 2 ? pts.slice(0, -1) : pts.slice();

    // Signed shoelace area in Y-down canvas coords: positive = clockwise!
    let area2 = 0;
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i];
      const b = loop[(i + 1) % loop.length];
      area2 += (b.x - a.x) * (b.y + a.y);
    }
    // In Y-down coordinates, clockwise yields negative sum for (x2-x1)(y2+y1)
    if (area2 > 0) {
      loop.reverse();
    }

    // Rotate so index 0 is 12 o'clock (minimum y; tie-break near center-x)
    let topIdx = 0;
    for (let i = 1; i < loop.length; i++) {
      if (loop[i].y < loop[topIdx].y) {
        topIdx = i;
      }
    }

    const rotated = loop.slice(topIdx).concat(loop.slice(0, topIdx));
    rotated.push({ ...rotated[0] });
    return rotated;
  }

  // Open stroke: natural right-handed direction (top-to-bottom or left-to-right)
  const dx = Math.abs(last.x - first.x);
  const dy = Math.abs(last.y - first.y);
  if (dx >= dy) {
    return first.x > last.x ? pts.slice().reverse() : pts;
  }
  return first.y > last.y ? pts.slice().reverse() : pts;
}

/**
 * Zhang-Suen Thinning algorithm on a binary bitmap (1 = ink, 0 = background).
 */
export function zhangSuenThin(binary: Uint8Array, w: number, h: number): Uint8Array {
  const img = new Uint8Array(binary);
  const toRemove = new Uint8Array(w * h);

  let changed = true;
  let iter = 0;
  const maxIter = 40;

  while (changed && iter < maxIter) {
    changed = false;
    iter++;

    for (let step = 0; step < 2; step++) {
      toRemove.fill(0);
      let anyMarked = false;

      for (let y = 1; y < h - 1; y++) {
        const row = y * w;
        for (let x = 1; x < w - 1; x++) {
          const idx = row + x;
          if (img[idx] === 0) continue;

          const p2 = img[idx - w];
          const p3 = img[idx - w + 1];
          const p4 = img[idx + 1];
          const p5 = img[idx + w + 1];
          const p6 = img[idx + w];
          const p7 = img[idx + w - 1];
          const p8 = img[idx - 1];
          const p9 = img[idx - w - 1];

          const neighbors = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (neighbors < 2 || neighbors > 6) continue;

          const transitions =
            (p2 === 0 && p3 === 1 ? 1 : 0) +
            (p3 === 0 && p4 === 1 ? 1 : 0) +
            (p4 === 0 && p5 === 1 ? 1 : 0) +
            (p5 === 0 && p6 === 1 ? 1 : 0) +
            (p6 === 0 && p7 === 1 ? 1 : 0) +
            (p7 === 0 && p8 === 1 ? 1 : 0) +
            (p8 === 0 && p9 === 1 ? 1 : 0) +
            (p9 === 0 && p2 === 1 ? 1 : 0);

          if (transitions !== 1) continue;

          if (step === 0) {
            if (p2 * p4 * p6 !== 0) continue;
            if (p4 * p6 * p8 !== 0) continue;
          } else {
            if (p2 * p4 * p8 !== 0) continue;
            if (p2 * p6 * p8 !== 0) continue;
          }

          toRemove[idx] = 1;
          anyMarked = true;
        }
      }

      if (anyMarked) {
        changed = true;
        for (let i = 0; i < img.length; i++) {
          if (toRemove[i]) img[i] = 0;
        }
      }
    }
  }

  return img;
}

/**
 * Dilates a binary mask by radius `r` pixels (used to cleanly subtract previous layers without 2px AI jitter ghosts).
 */
function dilateBinaryMask(binary: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  if (radius <= 0) return new Uint8Array(binary);
  const out = new Uint8Array(w * h);
  const r2 = radius * radius;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!binary[y * w + x]) continue;
      const minY = Math.max(0, y - radius);
      const maxY = Math.min(h - 1, y + radius);
      const minX = Math.max(0, x - radius);
      const maxX = Math.min(w - 1, x + radius);
      for (let ny = minY; ny <= maxY; ny++) {
        const dy2 = (ny - y) * (ny - y);
        const row = ny * w;
        for (let nx = minX; nx <= maxX; nx++) {
          if ((nx - x) * (nx - x) + dy2 <= r2) {
            out[row + nx] = 1;
          }
        }
      }
    }
  }
  return out;
}

const DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

/**
 * Traces connected 1-px skeleton pixels into smooth continuous polylines,
 * preferring minimal turn angle at junctions so circles & curves stay intact.
 */
export function extractSkeletonPolylines(
  skel: Uint8Array,
  w: number,
  h: number
): Point2D[][] {
  const visited = new Uint8Array(w * h);
  const degree = new Uint8Array(w * h);

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (!skel[idx]) continue;
      let deg = 0;
      for (const [dx, dy] of DIRS) {
        if (skel[(y + dy) * w + (x + dx)]) deg++;
      }
      degree[idx] = deg;
    }
  }

  const getUnvisitedNeighbors = (x: number, y: number): Point2D[] => {
    const out: Point2D[] = [];
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nIdx = ny * w + nx;
      if (skel[nIdx] && !visited[nIdx]) {
        out.push({ x: nx, y: ny });
      }
    }
    return out;
  };

  const traceFrom = (startX: number, startY: number): Point2D[] => {
    const path: Point2D[] = [{ x: startX, y: startY }];
    visited[startY * w + startX] = 1;

    let curX = startX;
    let curY = startY;
    let prevDx = 0;
    let prevDy = 0;

    while (true) {
      const neighbors = getUnvisitedNeighbors(curX, curY);
      if (neighbors.length === 0) break;

      let chosen = neighbors[0];
      if (neighbors.length > 1 && (prevDx !== 0 || prevDy !== 0)) {
        let bestScore = -Infinity;
        for (const n of neighbors) {
          const dx = n.x - curX;
          const dy = n.y - curY;
          const norm = Math.hypot(dx, dy) || 1;
          const pNorm = Math.hypot(prevDx, prevDy) || 1;
          const dot = (dx * prevDx + dy * prevDy) / (norm * pNorm);
          const score = dot - (Math.abs(dx) + Math.abs(dy) === 2 ? 0.04 : 0);
          if (score > bestScore) {
            bestScore = score;
            chosen = n;
          }
        }
      }

      prevDx = chosen.x - curX;
      prevDy = chosen.y - curY;
      curX = chosen.x;
      curY = chosen.y;
      visited[curY * w + curX] = 1;
      path.push(chosen);
    }

    // Close loop smoothly if end is adjacent to start (circles, ovals, eyes!)
    if (path.length > 10) {
      const first = path[0];
      const last = path[path.length - 1];
      if (Math.hypot(last.x - first.x, last.y - first.y) <= 4.0) {
        path.push({ x: first.x, y: first.y });
      }
    }

    return path;
  };

  const rawPaths: Point2D[][] = [];

  // Pass 1: Closed loops FIRST (degree === 2) so pure circles/ovals stay unbroken!
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (skel[idx] && !visited[idx] && degree[idx] === 1) {
        const p = traceFrom(x, y);
        if (p.length >= 3) rawPaths.push(p);
      }
    }
  }

  // Pass 2: Pure closed loops (all degree === 2) and remaining junctions
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (skel[idx] && !visited[idx]) {
        const p = traceFrom(x, y);
        if (p.length >= 3) rawPaths.push(p);
      }
    }
  }

  return rawPaths;
}

function stitchNearbyPolylines(paths: Point2D[][], maxGap: number): Point2D[][] {
  if (paths.length <= 1) return paths;
  const remaining = paths.map((p) => p.slice());
  const merged: Point2D[][] = [];

  while (remaining.length > 0) {
    let cur = remaining.shift()!;
    // Don't stitch onto already-closed loops
    if (cur.length > 10 && dist(cur[0], cur[cur.length - 1]) <= 4) {
      merged.push(cur);
      continue;
    }

    let didMerge = true;
    while (didMerge) {
      didMerge = false;
      const curEnd = cur[cur.length - 1];
      let bestIdx = -1;
      let bestDist = maxGap;
      let reverseMatch = false;

      for (let i = 0; i < remaining.length; i++) {
        const cand = remaining[i];
        if (cand.length > 10 && dist(cand[0], cand[cand.length - 1]) <= 4) continue;
        const dStart = dist(curEnd, cand[0]);
        const dEnd = dist(curEnd, cand[cand.length - 1]);
        if (dStart < bestDist) {
          bestDist = dStart;
          bestIdx = i;
          reverseMatch = false;
        }
        if (dEnd < bestDist) {
          bestDist = dEnd;
          bestIdx = i;
          reverseMatch = true;
        }
      }

      if (bestIdx !== -1) {
        const next = remaining.splice(bestIdx, 1)[0];
        if (reverseMatch) next.reverse();
        cur = cur.concat(next);
        didMerge = true;
      }
    }

    merged.push(cur);
  }

  return merged;
}

function extractBinaryInkMask(rgba: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const binary = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    const a = rgba[i * 4 + 3];
    if (a < 128) continue;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    if (lum < 170 && sat < 80) {
      binary[i] = 1;
    }
  }
  return binary;
}

function estimateLocalInkRadius(
  binary: Uint8Array,
  w: number,
  h: number,
  pts: Point2D[],
  scaleX: number
): number {
  let maxHalfPx = 3;
  const sampleStep = Math.max(1, Math.floor(pts.length / 8));
  for (let i = 0; i < pts.length; i += sampleStep) {
    const cx = Math.round(pts[i].x);
    const cy = Math.round(pts[i].y);
    let r = 1;
    while (r < 14) {
      const left = cx - r >= 0 ? binary[cy * w + (cx - r)] : 0;
      const right = cx + r < w ? binary[cy * w + (cx + r)] : 0;
      const up = cy - r >= 0 ? binary[(cy - r) * w + cx] : 0;
      const down = cy + r < h ? binary[(cy + r) * w + cx] : 0;
      if (left + right + up + down < 3) break;
      r++;
    }
    if (r > maxHalfPx) maxHalfPx = r;
  }
  return Math.max(10, Math.min(28, Math.round((maxHalfPx + 1.5) * scaleX)));
}

/**
 * Extracts & orders strokes from a single binary delta layer in kid-friendly top-to-bottom, left-to-right order.
 */
function traceBinaryLayerToStrokes(
  deltaBinary: Uint8Array,
  fullBinary: Uint8Array,
  w: number,
  h: number,
  outputSize: number,
  stage: 1 | 2 | 3 | 4,
  startId: number
): TracedStroke[] {
  const skel = zhangSuenThin(deltaBinary, w, h);
  const rawPolys = extractSkeletonPolylines(skel, w, h);
  const stitched = stitchNearbyPolylines(rawPolys, 4.5);

  const scaleX = outputSize / w;
  const scaleY = outputSize / h;

  const candidates: Array<{
    points: Point2D[];
    length: number;
    brushRadius: number;
    bounds: TracedStroke['bounds'];
    centerX: number;
    centerY: number;
  }> = [];

  for (const poly of stitched) {
    const brushRadius = estimateLocalInkRadius(fullBinary, w, h, poly, scaleX);
    const scaled = poly.map((p) => ({ x: p.x * scaleX, y: p.y * scaleY }));
    const smoothed = resamplePolyline(smoothPolyline(scaled, 2), 8);
    const directed = normalizeKidFriendlyDirection(smoothed);
    const len = polylineLength(directed);
    if (len < 14) continue;

    let minX = outputSize;
    let minY = outputSize;
    let maxX = 0;
    let maxY = 0;
    for (const p of directed) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }

    candidates.push({
      points: directed,
      length: len,
      brushRadius,
      bounds: {
        minX: minX / outputSize,
        minY: minY / outputSize,
        maxX: maxX / outputSize,
        maxY: maxY / outputSize,
      },
      centerX: (minX + maxX) / 2,
      centerY: (minY + maxY) / 2,
    });
  }

  // Sort strictly TOP-TO-BOTTOM (in ~110px horizontal bands), then LEFT-TO-RIGHT!
  // Example: Step 1 -> Head Circle (top) then Body Oval (bottom).
  //          Step 2 -> Left Ear -> Right Ear -> Left Paw -> Right Paw -> Tail.
  //          Step 3 -> Left Eye -> Right Eye -> Smile.
  candidates.sort((a, b) => {
    const bandA = Math.floor(a.centerY / 110);
    const bandB = Math.floor(b.centerY / 110);
    if (bandA !== bandB) return bandA - bandB;
    return a.centerX - b.centerX;
  });

  return candidates.map((c, idx) => ({
    id: startId + idx,
    points: c.points,
    length: c.length,
    brushRadius: c.brushRadius,
    stage,
    isColorPass: false,
    bounds: c.bounds,
  }));
}

/**
 * Generates diagonal back-and-forth marker coloring strokes covering the actual colored regions
 * of the final Kawaii artwork so the hand literally colors inside the drawing in Step 5!
 */
function buildColoringStrokesFromPixels(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  outW: number,
  outH: number
): TracedStroke[] {
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  let hasColorPixels = false;

  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const i = (y * w + x) * 4;
      const r = rgba[i];
      const g = rgba[i + 1];
      const b = rgba[i + 2];
      const a = rgba[i + 3];
      if (a < 128) continue;
      if (r < 242 || g < 242 || b < 242) {
        hasColorPixels = true;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (!hasColorPixels) {
    minX = Math.floor(w * 0.2);
    maxX = Math.floor(w * 0.8);
    minY = Math.floor(h * 0.2);
    maxY = Math.floor(h * 0.8);
  }

  const sx = outW / w;
  const sy = outH / h;
  const boxMinX = Math.max(0, (minX - 6) * sx);
  const boxMaxX = Math.min(outW, (maxX + 6) * sx);
  const boxMinY = Math.max(0, (minY - 6) * sy);
  const boxMaxY = Math.min(outH, (maxY + 6) * sy);

  const stripeSpacing = 54;
  const pts: Point2D[] = [];
  const boxW = Math.max(100, boxMaxX - boxMinX);
  const boxH = Math.max(100, boxMaxY - boxMinY);
  const diagSpan = boxW + boxH;
  let dir = 1;

  for (let d = 24; d <= diagSpan - 20; d += stripeSpacing) {
    const x1 = Math.max(0, d - boxH);
    const y1 = d - x1;
    const x2 = Math.min(boxW, d);
    const y2 = d - x2;

    const pA = { x: boxMinX + x1, y: boxMinY + y1 };
    const pB = { x: boxMinX + x2, y: boxMinY + y2 };

    if (dir === 1) {
      pts.push(pA, pB);
    } else {
      pts.push(pB, pA);
    }
    dir *= -1;
  }

  const resampled = resamplePolyline(pts, 18);
  return [
    {
      id: 9001,
      points: resampled,
      length: polylineLength(resampled),
      brushRadius: 46,
      stage: 5,
      isColorPass: true,
      bounds: {
        minX: boxMinX / outW,
        minY: boxMinY / outH,
        maxX: boxMaxX / outW,
        maxY: boxMaxY / outH,
      },
    },
  ];
}

/**
 * Fallback single-image partitioning when all 4 step layers are identical.
 */
function partitionSingleInkFallback(
  inkRgba: Uint8ClampedArray,
  colorRgba: Uint8ClampedArray,
  w: number,
  h: number,
  outputSize: number
): TracedArtwork {
  const fullBin = extractBinaryInkMask(inkRgba, w, h);
  const allStrokes = traceBinaryLayerToStrokes(fullBin, fullBin, w, h, outputSize, 1, 1);

  // Order largest/closed geometric shapes FIRST, smaller details LAST
  const scored = allStrokes.slice().sort((a, b) => {
    const spanA = Math.hypot(a.bounds.maxX - a.bounds.minX, a.bounds.maxY - a.bounds.minY);
    const spanB = Math.hypot(b.bounds.maxX - b.bounds.minX, b.bounds.maxY - b.bounds.minY);
    return b.length + spanB * 400 - (a.length + spanA * 400);
  });

  const totalLen = scored.reduce((s, x) => s + x.length, 0) || 1;
  const cuts = [0.32, 0.60, 0.82, 1.01];
  const buckets: Record<1 | 2 | 3 | 4, TracedStroke[]> = { 1: [], 2: [], 3: [], 4: [] };

  let acc = 0;
  for (const st of scored) {
    const r = acc / totalLen;
    const stage: 1 | 2 | 3 | 4 = r < cuts[0] ? 1 : r < cuts[1] ? 2 : r < cuts[2] ? 3 : 4;
    buckets[stage].push({ ...st, stage });
    acc += st.length;
  }

  const ordered: TracedStroke[] = [];
  const stageRanges: TracedArtwork['stageRanges'] = {
    1: { startIdx: 0, endIdx: 0 },
    2: { startIdx: 0, endIdx: 0 },
    3: { startIdx: 0, endIdx: 0 },
    4: { startIdx: 0, endIdx: 0 },
  };

  for (const st of [1, 2, 3, 4] as const) {
    const startIdx = ordered.length;
    ordered.push(...buckets[st]);
    stageRanges[st] = { startIdx, endIdx: ordered.length };
  }

  const colorStrokes = buildColoringStrokesFromPixels(colorRgba, w, h, outputSize, outputSize);
  return {
    width: outputSize,
    height: outputSize,
    inkStrokes: ordered,
    colorStrokes,
    stageRanges,
    usesLayerDiff: false,
    totalInkLength: ordered.reduce((s, x) => s + x.length, 0),
    totalColorLength: colorStrokes.reduce((s, x) => s + x.length, 0),
  };
}

/**
 * TRUE KID-FRIENDLY CUMULATIVE 5-LAYER PRECISION TRACER:
 * Takes 4 cumulative black-ink step bitmaps [Step1 (pure circles/geometry), Step2 (+ears/body), Step3 (+face), Step4 (+details)]
 * plus Step5 (colored master), computes exact pixel deltas (Delta_k = Layer_k - Dilated(Layer_{k-1})),
 * and traces ONLY the newly added strokes in each step — starting circles at 12 o'clock clockwise, top-to-bottom, left-to-right!
 */
export function traceCumulativeLayersFromBitmaps(
  layerInkRgbas: [Uint8ClampedArray, Uint8ClampedArray, Uint8ClampedArray, Uint8ClampedArray],
  colorRgba: Uint8ClampedArray,
  analysisW: number,
  analysisH: number,
  outputSize = 900
): TracedArtwork {
  const binaries = layerInkRgbas.map((rgba) => extractBinaryInkMask(rgba, analysisW, analysisH));

  // Verify layers are genuinely progressive (Step 1 has fewer ink pixels than Step 4)
  const countOnes = (b: Uint8Array) => {
    let c = 0;
    for (let i = 0; i < b.length; i++) c += b[i];
    return c;
  };
  const c1 = countOnes(binaries[0]);
  const c4 = countOnes(binaries[3]);

  if (c1 === 0 || Math.abs(c4 - c1) < Math.max(12, c4 * 0.08)) {
    return partitionSingleInkFallback(
      layerInkRgbas[3],
      colorRgba,
      analysisW,
      analysisH,
      outputSize
    );
  }

  const ordered: TracedStroke[] = [];
  const stageRanges: TracedArtwork['stageRanges'] = {
    1: { startIdx: 0, endIdx: 0 },
    2: { startIdx: 0, endIdx: 0 },
    3: { startIdx: 0, endIdx: 0 },
    4: { startIdx: 0, endIdx: 0 },
  };

  let nextId = 1;
  // Accumulate everything drawn so far so later steps never re-draw previous lines
  let drawnSoFar = new Uint8Array(analysisW * analysisH);

  for (let idx = 0; idx < 4; idx++) {
    const stage = (idx + 1) as 1 | 2 | 3 | 4;
    const curBin = binaries[idx];
    const startIdx = ordered.length;

    let deltaBin: Uint8Array;
    if (idx === 0) {
      deltaBin = curBin;
    } else {
      // Dilate previously drawn mask by 4px on 320x320 grid to suppress tiny 2px AI jitter ghosts
      const dilatedPrev = dilateBinaryMask(drawnSoFar, analysisW, analysisH, 4);
      deltaBin = new Uint8Array(analysisW * analysisH);
      for (let i = 0; i < curBin.length; i++) {
        if (curBin[i] && !dilatedPrev[i]) {
          deltaBin[i] = 1;
        }
      }
    }

    const stageStrokes = traceBinaryLayerToStrokes(
      deltaBin,
      curBin,
      analysisW,
      analysisH,
      outputSize,
      stage,
      nextId
    );
    nextId += stageStrokes.length;
    ordered.push(...stageStrokes);
    stageRanges[stage] = { startIdx, endIdx: ordered.length };

    // Union current layer into drawnSoFar
    for (let i = 0; i < curBin.length; i++) {
      if (curBin[i]) drawnSoFar[i] = 1;
    }
  }

  const colorStrokes = buildColoringStrokesFromPixels(
    colorRgba,
    analysisW,
    analysisH,
    outputSize,
    outputSize
  );

  return {
    width: outputSize,
    height: outputSize,
    inkStrokes: ordered,
    colorStrokes,
    stageRanges,
    usesLayerDiff: true,
    totalInkLength: ordered.reduce((s, x) => s + x.length, 0),
    totalColorLength: colorStrokes.reduce((s, x) => s + x.length, 0),
  };
}

/**
 * Convenience single-image wrapper (kept for backward compatibility & tests).
 */
export function traceArtworkFromBitmaps(
  inkRgba: Uint8ClampedArray,
  colorRgba: Uint8ClampedArray,
  analysisW: number,
  analysisH: number,
  outputSize = 900
): TracedArtwork {
  return partitionSingleInkFallback(inkRgba, colorRgba, analysisW, analysisH, outputSize);
}

/**
 * Browser helper: extracts pixel-accurate, kid-friendly cumulative strokes from all 5 step images!
 */
export function traceArtworkFromImages(
  stepImages: HTMLImageElement[],
  outputSize = 900
): TracedArtwork {
  const analysisSize = 320;

  const readImagePixels = (img: HTMLImageElement): Uint8ClampedArray => {
    const c = document.createElement('canvas');
    c.width = analysisSize;
    c.height = analysisSize;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas 2D tidak tersedia untuk stroke tracer.');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, analysisSize, analysisSize);
    ctx.drawImage(img, 0, 0, analysisSize, analysisSize);
    return ctx.getImageData(0, 0, analysisSize, analysisSize).data;
  };

  const img1 = stepImages[0] || stepImages[stepImages.length - 1];
  const img2 = stepImages[1] || img1;
  const img3 = stepImages[2] || img2;
  const img4 = stepImages[3] || img3;
  const img5 = stepImages[4] || img4;

  const layerRgbas: [Uint8ClampedArray, Uint8ClampedArray, Uint8ClampedArray, Uint8ClampedArray] = [
    readImagePixels(img1),
    readImagePixels(img2),
    readImagePixels(img3),
    readImagePixels(img4),
  ];
  const colorRgba = readImagePixels(img5);

  return traceCumulativeLayersFromBitmaps(
    layerRgbas,
    colorRgba,
    analysisSize,
    analysisSize,
    outputSize
  );
}

export interface StrokeDrawCursor {
  tipX: number;
  tipY: number;
  angleRad: number;
  penDown: boolean;
  liftAmount: number;
  isColorMarker: boolean;
  completedStrokeCount: number;
  activeStrokeIndex: number;
  activeStrokeProgress: number;
}

export function sampleStrokeAtProgress(
  stroke: TracedStroke,
  progress01: number
): { x: number; y: number; angleRad: number; pointIndex: number } {
  const pts = stroke.points;
  if (pts.length === 0) return { x: 450, y: 450, angleRad: 0, pointIndex: 0 };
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

  const targetDist = stroke.length * progress01;
  let accum = 0;

  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const segLen = dist(a, b);
    if (accum + segLen >= targetDist && segLen > 0.0001) {
      const localT = (targetDist - accum) / segLen;
      return {
        x: a.x + (b.x - a.x) * localT,
        y: a.y + (b.y - a.y) * localT,
        angleRad: Math.atan2(b.y - a.y, b.x - a.x),
        pointIndex: i - 1,
      };
    }
    accum += segLen;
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

export function evaluateStrokeCursor(
  strokes: TracedStroke[],
  startIdx: number,
  endIdx: number,
  stageProgress01: number,
  isColorMarker: boolean
): StrokeDrawCursor | null {
  const slice = strokes.slice(startIdx, endIdx);
  if (slice.length === 0) return null;

  const p = Math.max(0, Math.min(1, stageProgress01));
  const travelCostFactor = 0.24;

  interface Span {
    type: 'draw' | 'travel';
    strokeIdx: number;
    from?: Point2D;
    to?: Point2D;
    weight: number;
  }

  const spans: Span[] = [];
  for (let i = 0; i < slice.length; i++) {
    const globalIdx = startIdx + i;
    if (i > 0) {
      const prevPts = slice[i - 1].points;
      const prevEnd = prevPts[prevPts.length - 1];
      const nextStart = slice[i].points[0];
      const gap = dist(prevEnd, nextStart);
      if (gap > 8) {
        spans.push({
          type: 'travel',
          strokeIdx: globalIdx,
          from: prevEnd,
          to: nextStart,
          weight: Math.min(95, gap * travelCostFactor + 20),
        });
      }
    }
    spans.push({
      type: 'draw',
      strokeIdx: globalIdx,
      weight: Math.max(24, slice[i].length),
    });
  }

  const totalWeight = spans.reduce((sum, s) => sum + s.weight, 0) || 1;
  const target = p * totalWeight;
  let accum = 0;

  for (const span of spans) {
    if (target <= accum + span.weight || span === spans[spans.length - 1]) {
      const localT = Math.max(0, Math.min(1, (target - accum) / Math.max(0.001, span.weight)));
      if (span.type === 'travel' && span.from && span.to) {
        const ease = localT < 0.5 ? 2 * localT * localT : 1 - Math.pow(-2 * localT + 2, 2) / 2;
        const lift = Math.sin(localT * Math.PI);
        return {
          tipX: span.from.x + (span.to.x - span.from.x) * ease,
          tipY: span.from.y + (span.to.y - span.from.y) * ease,
          angleRad: Math.atan2(span.to.y - span.from.y, span.to.x - span.from.x),
          penDown: false,
          liftAmount: lift,
          isColorMarker,
          completedStrokeCount: span.strokeIdx,
          activeStrokeIndex: -1,
          activeStrokeProgress: 0,
        };
      }

      const stroke = strokes[span.strokeIdx];
      const sample = sampleStrokeAtProgress(stroke, localT);
      return {
        tipX: sample.x,
        tipY: sample.y,
        angleRad: sample.angleRad,
        penDown: true,
        liftAmount: 0,
        isColorMarker,
        completedStrokeCount: span.strokeIdx,
        activeStrokeIndex: span.strokeIdx,
        activeStrokeProgress: localT,
      };
    }
    accum += span.weight;
  }

  const lastStroke = slice[slice.length - 1];
  const endSample = sampleStrokeAtProgress(lastStroke, 1);
  return {
    tipX: endSample.x,
    tipY: endSample.y,
    angleRad: endSample.angleRad,
    penDown: true,
    liftAmount: 0,
    isColorMarker,
    completedStrokeCount: endIdx,
    activeStrokeIndex: -1,
    activeStrokeProgress: 1,
  };
}
