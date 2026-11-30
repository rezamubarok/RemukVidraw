import { describe, expect, it } from 'vitest';
import {
  boostToKidVibrantColor,
  compileVectorBlueprint,
  getDemoVectorBlueprint,
  sanitizeVectorBlueprint,
} from '../src/engine/vectorDrawingEngine';

describe('vectorDrawingEngine', () => {
  it('boosts washed-out pale pastel hex colors into rich high-contrast vibrant kid colors', () => {
    const boostedPeach = boostToKidVibrantColor('#FED7AA');
    const boostedBlue = boostToKidVibrantColor('#E0F2FE');
    // Must darken & saturate pale pastels while leaving pure white and dark chocolate intact
    expect(boostedPeach).not.toBe('#FED7AA');
    expect(boostedBlue).not.toBe('#E0F2FE');
    expect(boostToKidVibrantColor('#FFFFFF')).toBe('#FFFFFF');
    expect(boostToKidVibrantColor('#3D1808')).toBe('#3D1808');
  });

  it('compiles all built-in demo blueprints (cat, boba, frog, ghost) cleanly with z-order occlusion and auto-fit', () => {
    for (const subject of ['cute cat', 'kawaii boba', 'happy frog', 'cute ghost']) {
      const bp = getDemoVectorBlueprint(subject);
      const compiled = compileVectorBlueprint(bp);

      expect(compiled.strokes.length).toBeGreaterThanOrEqual(5);
      expect(compiled.stageRanges[1].endIdx).toBeGreaterThan(0);
      expect(compiled.colorFills.length).toBeGreaterThan(0);
      expect(compiled.strokes.some((s) => s.occludeClosed)).toBe(true);

      for (const s of compiled.strokes) {
        for (const p of s.points) {
          expect(p.x).toBeGreaterThanOrEqual(60);
          expect(p.x).toBeLessThanOrEqual(940);
          expect(p.y).toBeGreaterThanOrEqual(60);
          expect(p.y).toBeLessThanOrEqual(940);
        }
      }
    }
  });

  it('starts compiled circles/ellipses at 12 o-clock clockwise for kid-friendly drawing', () => {
    const bp = getDemoVectorBlueprint('cute cat');
    const compiled = compileVectorBlueprint(bp);
    const headStroke = compiled.strokes[0];

    expect(headStroke.stage).toBe(1);
    // Point 0 is 12 o'clock (top), point 3 moves right (+x) clockwise
    expect(headStroke.points[3].x).toBeGreaterThan(headStroke.points[0].x);
    expect(headStroke.points[3].y).toBeGreaterThanOrEqual(headStroke.points[0].y);
  });

  it('sanitizes partial/custom Gemini Text blueprint JSON safely', () => {
    const custom = sanitizeVectorBlueprint(
      {
        primaryColor: '#BAE6FD',
        accentColor: '#FDE047',
        stepGroups: [
          { stepNumber: 1, shapes: [{ type: 'circle', cx: 500, cy: 500, r: 160, fillColor: '#BAE6FD' }] },
          { stepNumber: 2, shapes: [{ type: 'quad', x1: 360, y1: 400, cx: 300, cy: 260, x2: 440, y2: 360 }] },
          {
            stepNumber: 3,
            shapes: [
              { type: 'kawaiiEye', cx: 440, cy: 480, r: 24 },
              { type: 'kawaiiEye', cx: 560, cy: 480, r: 24 },
              { type: 'kawaiiSmile', cx: 500, cy: 525, width: 60, style: 'happy' },
            ],
          },
          { stepNumber: 4, shapes: [{ type: 'line', x1: 300, y1: 500, x2: 240, y2: 495 }] },
          { stepNumber: 5, shapes: [{ type: 'blush', cx: 400, cy: 520, rx: 24, ry: 14 }] },
        ],
      },
      'blue slime'
    );

    const compiled = compileVectorBlueprint(custom);
    expect(compiled.stageRanges[1].endIdx).toBe(1);
    expect(compiled.stageRanges[3].endIdx - compiled.stageRanges[3].startIdx).toBe(3);
    expect(compiled.colorFills.length).toBeGreaterThanOrEqual(2);
  });

  it('compiles curved path (M/L/Q/C/Z) primitives cleanly for complex shapes like mermaid tails', () => {
    const bp = sanitizeVectorBlueprint(
      {
        primaryColor: '#00BBF9',
        accentColor: '#FF2A85',
        stepGroups: [
          {
            stepNumber: 1,
            shapes: [
              { type: 'circle', cx: 500, cy: 320, r: 120, fillColor: '#FFB77B', zOrder: 'front' },
              {
                type: 'path',
                commands: [
                  { op: 'M', x: 430, y: 440 },
                  { op: 'Q', cx: 400, cy: 650, x: 520, y: 760 },
                  { op: 'Q', cx: 640, cy: 650, x: 570, y: 440 },
                  { op: 'Z' },
                ],
                fillColor: '#00BBF9',
                zOrder: 'behind',
              },
            ],
          },
          { stepNumber: 2, shapes: [{ type: 'kawaiiEye', cx: 460, cy: 320, r: 22 }] },
          { stepNumber: 3, shapes: [{ type: 'kawaiiEye', cx: 540, cy: 320, r: 22 }] },
          { stepNumber: 4, shapes: [{ type: 'kawaiiSmile', cx: 500, cy: 360, width: 52, style: 'happy' }] },
          { stepNumber: 5, shapes: [{ type: 'blush', cx: 430, cy: 350, rx: 22, ry: 12 }] },
        ],
      },
      'mermaid'
    );

    const compiled = compileVectorBlueprint(bp);
    const tailStroke = compiled.strokes[1];
    expect(tailStroke.points.length).toBeGreaterThan(20);
    expect(tailStroke.occludeClosed).toBe(true);
    expect(tailStroke.zRank).toBe(0);
  });
});
