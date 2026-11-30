import { describe, expect, it } from 'vitest';
import {
  evaluateStrokeCursor,
  normalizeKidFriendlyDirection,
  traceArtworkFromBitmaps,
  traceCumulativeLayersFromBitmaps,
  zhangSuenThin,
} from '../src/engine/strokeTracer';

describe('strokeTracer', () => {
  it('thins a thick horizontal ink bar into a crisp 1-px centerline skeleton', () => {
    const w = 40;
    const h = 40;
    const bin = new Uint8Array(w * h);
    for (let y = 18; y <= 22; y++) {
      for (let x = 5; x <= 34; x++) {
        bin[y * w + x] = 1;
      }
    }
    const skel = zhangSuenThin(bin, w, h);
    let count = 0;
    for (let i = 0; i < skel.length; i++) if (skel[i]) count++;

    expect(count).toBeGreaterThan(20);
    expect(count).toBeLessThan(45);
  });

  it('normalizes closed circle loops to start at 12 o-clock clockwise', () => {
    // Build a counter-clockwise circle starting from 3 o'clock (100, 50)
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const a = -(i / 24) * Math.PI * 2;
      pts.push({ x: 50 + Math.cos(a) * 30, y: 50 + Math.sin(a) * 30 });
    }
    const normalized = normalizeKidFriendlyDirection(pts);
    // Start point must be top-most (y ≈ 20)
    expect(normalized[0].y).toBeLessThan(22);
    // Moving clockwise from 12 o'clock means next points move right (+x)
    expect(normalized[2].x).toBeGreaterThan(normalized[0].x);
  });

  it('traces 4 cumulative layers so Step 1 draws ONLY pure circles before face and details', () => {
    const size = 120;
    const makeWhite = () => new Uint8ClampedArray(size * size * 4).fill(255);
    const drawCircle = (buf: Uint8ClampedArray, cx: number, cy: number, r: number, th = 2.0) => {
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          if (Math.abs(Math.hypot(x - cx, y - cy) - r) <= th) {
            const idx = (y * size + x) * 4;
            buf[idx] = 15;
            buf[idx + 1] = 20;
            buf[idx + 2] = 30;
            buf[idx + 3] = 255;
          }
        }
      }
    };
    const drawLine = (buf: Uint8ClampedArray, x1: number, y1: number, x2: number, y2: number) => {
      for (let t = 0; t <= 40; t++) {
        const x = Math.round(x1 + ((x2 - x1) * t) / 40);
        const y = Math.round(y1 + ((y2 - y1) * t) / 40);
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < size && ny < size) {
              const idx = (ny * size + nx) * 4;
              buf[idx] = 15;
              buf[idx + 1] = 20;
              buf[idx + 2] = 30;
              buf[idx + 3] = 255;
            }
          }
        }
      }
    };

    // Layer 1: ONLY Head Circle (top) + Body Circle (bottom)
    const l1 = makeWhite();
    drawCircle(l1, 60, 42, 22);
    drawCircle(l1, 60, 86, 20);

    // Layer 2: L1 + Ears
    const l2 = new Uint8ClampedArray(l1);
    drawLine(l2, 42, 26, 48, 8);
    drawLine(l2, 78, 26, 72, 8);

    // Layer 3: L2 + Eyes
    const l3 = new Uint8ClampedArray(l2);
    drawCircle(l3, 52, 42, 4, 1.5);
    drawCircle(l3, 68, 42, 4, 1.5);

    // Layer 4: L3 + Whiskers
    const l4 = new Uint8ClampedArray(l3);
    drawLine(l4, 16, 44, 34, 44);
    drawLine(l4, 86, 44, 104, 44);

    // Layer 5: Colored
    const l5 = new Uint8ClampedArray(l4);

    const traced = traceCumulativeLayersFromBitmaps([l1, l2, l3, l4], l5, size, size, 900);
    expect(traced.usesLayerDiff).toBe(true);
    expect(traced.stageRanges[1].endIdx).toBeGreaterThanOrEqual(2);
    // First stroke of Step 1 MUST be the upper Head Circle (minY < 0.35), before Body Circle!
    const firstStroke = traced.inkStrokes[0];
    expect(firstStroke.stage).toBe(1);
    expect(firstStroke.bounds.minY).toBeLessThan(0.35);

    // Later stages must contain newly added strokes
    expect(traced.stageRanges[2].endIdx).toBeGreaterThan(traced.stageRanges[2].startIdx);
    expect(traced.stageRanges[4].endIdx).toBeGreaterThan(traced.stageRanges[4].startIdx);
  });

  it('gracefully falls back to single-image partitioning when layers are identical', () => {
    const size = 120;
    const ink = new Uint8ClampedArray(size * size * 4).fill(255);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (Math.abs(Math.hypot(x - 60, y - 60) - 34) <= 2.2) {
          const idx = (y * size + x) * 4;
          ink[idx] = 15;
          ink[idx + 1] = 20;
          ink[idx + 2] = 30;
          ink[idx + 3] = 255;
        }
      }
    }
    const traced = traceArtworkFromBitmaps(ink, ink, size, size, 900);
    expect(traced.inkStrokes.length).toBeGreaterThanOrEqual(1);
    const cursorMid = evaluateStrokeCursor(traced.inkStrokes, 0, traced.inkStrokes.length, 0.5, false);
    expect(cursorMid).not.toBeNull();
  });
});
