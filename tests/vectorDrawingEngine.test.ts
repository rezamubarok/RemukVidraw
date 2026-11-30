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

  it('prevents double mouth (cat smile) on crocodiles and strips unwanted kawaii faces on plain fruits', () => {
    const crocBp = sanitizeVectorBlueprint(
      {
        primaryColor: '#4CC900',
        accentColor: '#FFD60A',
        stepGroups: [
          { stepNumber: 1, shapes: [{ type: 'ellipse', cx: 500, cy: 520, rx: 220, ry: 110, fillColor: '#4CC900' }] },
          { stepNumber: 2, shapes: [{ type: 'line', x1: 320, y1: 540, x2: 520, y2: 540 }] },
          {
            stepNumber: 3,
            shapes: [
              { type: 'kawaiiEye', cx: 430, cy: 460, r: 22 },
              { type: 'kawaiiSmile', cx: 460, cy: 520, width: 55, style: 'cat' },
            ],
          },
          { stepNumber: 4, shapes: [{ type: 'polygon', points: [[380, 540], [400, 575], [420, 540]], fillColor: '#FFFFFF' }] },
          { stepNumber: 5, shapes: [{ type: 'blush', cx: 400, cy: 510, rx: 20, ry: 12 }] },
        ],
      },
      'buaya friendly green crocodile'
    );
    const crocShapes = crocBp.stepGroups.flatMap((g) => g.shapes);
    expect(crocShapes.some((s) => s.type === 'kawaiiSmile')).toBe(false);
    expect(crocShapes.some((s) => s.type === 'blush')).toBe(false);
    expect(crocShapes.some((s) => s.type === 'kawaiiEye')).toBe(true);

    const rawApple = {
      primaryColor: '#EF233C',
      accentColor: '#4CC900',
      stepGroups: [
        { stepNumber: 1, shapes: [{ type: 'circle', cx: 500, cy: 540, r: 190, fillColor: '#EF233C' }] },
        { stepNumber: 2, shapes: [{ type: 'line', x1: 500, y1: 350, x2: 520, y2: 260 }] },
        {
          stepNumber: 3,
          shapes: [
            { type: 'kawaiiEye', cx: 440, cy: 520, r: 24 },
            { type: 'kawaiiSmile', cx: 500, cy: 570, width: 56, style: 'happy' },
          ],
        },
        { stepNumber: 4, shapes: [{ type: 'ellipse', cx: 565, cy: 300, rx: 45, ry: 24, fillColor: '#4CC900' }] },
        { stepNumber: 5, shapes: [{ type: 'blush', cx: 410, cy: 560, rx: 22, ry: 12 }] },
      ],
    };

    const plainApple = sanitizeVectorBlueprint(rawApple, 'apel fresh red apple');
    const plainShapes = plainApple.stepGroups.flatMap((g) => g.shapes);
    expect(plainShapes.some((s) => s.type === 'kawaiiEye')).toBe(false);
    expect(plainShapes.some((s) => s.type === 'kawaiiSmile')).toBe(false);
    expect(plainShapes.some((s) => s.type === 'blush')).toBe(false);

    const kawaiiApple = sanitizeVectorBlueprint(rawApple, 'apel kawaii smiling apple');
    const kawaiiShapes = kawaiiApple.stepGroups.flatMap((g) => g.shapes);
    expect(kawaiiShapes.some((s) => s.type === 'kawaiiEye')).toBe(true);
    expect(kawaiiShapes.some((s) => s.type === 'kawaiiSmile')).toBe(true);
  });

  it('keeps eyes & mouth on "orange tiger" and NEVER fills empty space inside open curved tails', () => {
    const tigerBp = sanitizeVectorBlueprint(
      {
        primaryColor: '#FF9F1C',
        accentColor: '#3D1808',
        stepGroups: [
          { stepNumber: 1, shapes: [{ type: 'circle', cx: 500, cy: 400, r: 160, fillColor: '#FF9F1C', zOrder: 'front' }] },
          {
            stepNumber: 2,
            shapes: [
              // Open curved tail that accidentally has fillColor -> MUST NOT create a colorFill blob!
              { type: 'cubic', x1: 620, y1: 640, cx1: 780, cy1: 620, cx2: 790, cy2: 460, x2: 700, y2: 490, fillColor: '#FF9F1C' },
              // Open path without Z that accidentally has fillColor -> MUST NOT fill!
              {
                type: 'path',
                commands: [
                  { op: 'M', x: 350, y: 600 },
                  { op: 'Q', cx: 250, cy: 520, x: 320, y: 450 },
                ],
                fillColor: '#FF9F1C',
              },
            ],
          },
          {
            stepNumber: 3,
            shapes: [
              { type: 'kawaiiEye', cx: 440, cy: 390, r: 24 },
              { type: 'kawaiiEye', cx: 560, cy: 390, r: 24 },
              { type: 'kawaiiSmile', cx: 500, cy: 440, width: 60, style: 'cat' },
            ],
          },
          { stepNumber: 4, shapes: [{ type: 'ellipse', cx: 500, cy: 445, rx: 52, ry: 34, fillColor: '#FFF5E1' }] },
          { stepNumber: 5, shapes: [{ type: 'sparkle', cx: 250, cy: 250, r: 24 }] },
        ],
      },
      'harimau friendly orange tiger'
    );

    const tigerShapes = tigerBp.stepGroups.flatMap((g) => g.shapes);
    // "orange" in "orange tiger" must NOT trigger fruit face stripping!
    expect(tigerShapes.filter((s) => s.type === 'kawaiiEye')).toHaveLength(2);
    expect(tigerShapes.filter((s) => s.type === 'kawaiiSmile')).toHaveLength(1);

    const compiled = compileVectorBlueprint(tigerBp);
    // Only the closed head circle + closed muzzle ellipse should be filled (2 fills), NOT the 2 open tail curves!
    expect(compiled.colorFills).toHaveLength(2);
    // Stage 2 strokes are the two open curves -> neither may occludeClosed or have linkedFillId
    const tailStroke1 = compiled.strokes[1];
    const tailStroke2 = compiled.strokes[2];
    expect(tailStroke1.occludeClosed).toBe(false);
    expect(tailStroke1.linkedFillId).toBeUndefined();
    expect(tailStroke2.occludeClosed).toBe(false);
    expect(tailStroke2.linkedFillId).toBeUndefined();
    // Eyes & smile zRank (5) must sit cleanly ABOVE Step 4 muzzle detail (4)!
    const eyeStroke = compiled.strokes[3];
    const muzzleStroke = compiled.strokes[6];
    expect(eyeStroke.zRank).toBeGreaterThan(muzzleStroke.zRank);
  });
});
