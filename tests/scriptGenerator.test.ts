import { describe, expect, it } from 'vitest';
import {
  buildDemoScriptPlan,
  buildDynamicFallbackCta,
  buildFullNarrationText,
  CTA_STYLES,
  getNextCtaStyle,
  sanitizeScriptPlan,
} from '../src/services/scriptGenerator';

describe('scriptGenerator', () => {
  it('rotates through all 6 diverse aggressive CTA styles without consecutive repeats', () => {
    const seen = new Set<string>();
    let cur = CTA_STYLES[0];
    for (let i = 0; i < CTA_STYLES.length; i++) {
      cur = getNextCtaStyle(cur);
      seen.add(cur);
    }
    expect(seen.size).toBe(6);
  });

  it('generates unique, non-monotonous subject-specific CTA banners and comment prompts', () => {
    const banners = CTA_STYLES.map((style) => buildDynamicFallbackCta(style, 'baby dragon').banner);
    const prompts = CTA_STYLES.map(
      (style) => buildDynamicFallbackCta(style, 'baby dragon').commentPrompt
    );
    expect(new Set(banners).size).toBe(6);
    expect(new Set(prompts).size).toBe(6);
  });

  it('sanitizes partial Gemini JSON cleanly with 5 valid steps, CTA comment prompt, and YT metadata', () => {
    const plan = sanitizeScriptPlan(
      {
        englishSubject: 'cute panda',
        hook: 'Draw a cute panda in 10 seconds!',
        steps: [
          { stepNumber: 1, badgeText: 'step 1 circles', narration: 'Draw two soft circles!' },
        ],
        ctaBannerText: 'NAME THIS PANDA! 🐼',
        ctaCommentPrompt: '💬 DROP A NAME BELOW!',
        youtubeMeta: {
          title: 'How to Draw a Cute Panda 🐼',
          hashtags: ['howtodraw', '#kawaiidrawing', 'shorts'],
        },
      },
      'panda lucu',
      'name_challenge'
    );

    expect(plan.englishSubject).toBe('cute panda');
    expect(plan.steps).toHaveLength(5);
    expect(plan.steps[0].badgeText).toBe('STEP 1 CIRCLES');
    expect(plan.ctaBannerText).toBe('NAME THIS PANDA! 🐼');
    expect(plan.ctaCommentPrompt).toBe('💬 DROP A NAME BELOW!');
    expect(plan.youtubeMeta.hashtags.every((t) => t.startsWith('#'))).toBe(true);
  });

  it('builds complete narration text from hook + 5 steps + CTA', () => {
    const demo = buildDemoScriptPlan('cute ghost', 'subscribe_dare');
    const narration = buildFullNarrationText(demo);
    expect(narration).toContain(demo.hook);
    expect(narration).toContain(demo.steps[0].narration);
    expect(narration).toContain(demo.ctaLine);
  });
});
