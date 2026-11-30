import { describe, expect, it } from 'vitest';
import { buildVideoTimeline } from '../src/engine/timelineBuilder';
import { buildDemoScriptPlan } from '../src/services/scriptGenerator';

describe('timelineBuilder', () => {
  it('clamps timeline duration strictly between 10.0s and 15.0s', () => {
    const script = buildDemoScriptPlan('cute cat', 'playful_threat');
    const shortTl = buildVideoTimeline(script, 6.2);
    const idealTl = buildVideoTimeline(script, 12.6);
    const longTl = buildVideoTimeline(script, 22.5);

    expect(shortTl.totalDurationSec).toBe(10);
    expect(idealTl.totalDurationSec).toBe(12.6);
    expect(longTl.totalDurationSec).toBe(15);
  });

  it('produces 7 contiguous non-overlapping segments (hook + 5 steps + cta)', () => {
    const script = buildDemoScriptPlan('baby dragon', 'guilt_trip');
    const tl = buildVideoTimeline(script, 13.4);

    expect(tl.segments).toHaveLength(7);
    expect(tl.segments[0].id).toBe('hook');
    expect(tl.segments[0].frameIndex).toBe(4); // Teases final colorful kawaii artwork at 0.0s
    expect(tl.segments[1].frameIndex).toBe(0); // Step 1
    expect(tl.segments[5].frameIndex).toBe(4); // Step 5
    expect(tl.segments[6].id).toBe('cta');

    for (let i = 1; i < tl.segments.length; i++) {
      expect(tl.segments[i].startTime).toBeCloseTo(tl.segments[i - 1].endTime, 2);
      expect(tl.segments[i].endTime).toBeGreaterThan(tl.segments[i].startTime);
    }
    expect(tl.segments[tl.segments.length - 1].endTime).toBe(tl.totalDurationSec);
  });

  it('generates word-level karaoke captions including CTA cues', () => {
    const script = buildDemoScriptPlan('happy frog', 'direct_push');
    const tl = buildVideoTimeline(script, 12.0);

    expect(tl.captions.length).toBeGreaterThanOrEqual(7);
    const ctaCues = tl.captions.filter((c) => c.isCta);
    expect(ctaCues.length).toBeGreaterThan(0);
    expect(ctaCues[0].startTime).toBeCloseTo(tl.ctaStartTime, 2);
  });
});
