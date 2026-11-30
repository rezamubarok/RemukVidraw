import { describe, expect, it } from 'vitest';
import {
  buildDemoScriptPlan,
  buildFullNarrationText,
  getNextCtaStyle,
  sanitizeScriptPlan,
} from '../src/services/scriptGenerator';

describe('scriptGenerator', () => {
  it('rotates through all 3 aggressive CTA styles without consecutive repeats', () => {
    const s1 = getNextCtaStyle('playful_threat');
    const s2 = getNextCtaStyle(s1);
    const s3 = getNextCtaStyle(s2);

    expect(s1).toBe('guilt_trip');
    expect(s2).toBe('direct_push');
    expect(s3).toBe('playful_threat');
  });

  it('sanitizes partial or malformed Gemini JSON cleanly with 5 valid steps and YT metadata', () => {
    const plan = sanitizeScriptPlan(
      {
        englishSubject: 'cute panda',
        hook: 'Draw a cute panda in 10 seconds!',
        steps: [
          { stepNumber: 1, badgeText: 'step 1 circles', narration: 'Draw two soft circles!' },
        ],
        youtubeMeta: {
          title: 'How to Draw a Cute Panda 🐼',
          hashtags: ['howtodraw', '#kawaiidrawing', 'shorts'],
        },
      },
      'panda lucu',
      'playful_threat'
    );

    expect(plan.englishSubject).toBe('cute panda');
    expect(plan.steps).toHaveLength(5);
    expect(plan.steps[0].badgeText).toBe('STEP 1 CIRCLES');
    expect(plan.steps[4].stepNumber).toBe(5);
    expect(plan.youtubeMeta.hashtags.every((t) => t.startsWith('#'))).toBe(true);
    expect(plan.ctaStyle).toBe('playful_threat');
    expect(plan.ctaLine.length).toBeGreaterThan(10);
  });

  it('builds complete narration text from hook + 5 steps + CTA', () => {
    const demo = buildDemoScriptPlan('cute ghost', 'direct_push');
    const narration = buildFullNarrationText(demo);
    expect(narration).toContain(demo.hook);
    expect(narration).toContain(demo.steps[0].narration);
    expect(narration).toContain(demo.ctaLine);
  });
});
