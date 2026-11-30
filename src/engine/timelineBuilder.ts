import { APP_CONFIG } from '../config/appConfig';
import type {
  CaptionCue,
  ShortsScriptPlan,
  TimelineSegment,
  VideoTimeline,
} from '../types/project';

function countWords(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean);
  return Math.max(1, words.length);
}

function splitIntoCaptionChunks(text: string, maxWordsPerChunk = 3): string[][] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const chunks: string[][] = [];
  for (let i = 0; i < words.length; i += maxWordsPerChunk) {
    chunks.push(words.slice(i, i + maxWordsPerChunk));
  }
  return chunks;
}

/**
 * Builds a frame-accurate 10.0s–15.0s YouTube Shorts timeline synced proportionally to word count.
 * Visual sequence:
 *   Hook (teases Frame 5 finished kawaii art) -> Step 1 -> Step 2 -> Step 3 -> Step 4 -> Step 5 -> Aggressive CTA (on Frame 5)
 */
export function buildVideoTimeline(
  script: ShortsScriptPlan,
  rawDurationSec: number
): VideoTimeline {
  const totalDurationSec = Number(
    Math.max(
      APP_CONFIG.video.minDurationSec,
      Math.min(APP_CONFIG.video.maxDurationSec, rawDurationSec)
    ).toFixed(2)
  );

  const segmentDefs: Array<{
    id: TimelineSegment['id'];
    text: string;
    frameIndex: number;
    prevFrameIndex: number | null;
    badgeText: string;
    sfxType: TimelineSegment['sfxType'];
    minWeight: number;
  }> = [
    {
      id: 'hook',
      text: script.hook,
      frameIndex: 4, // Instant 0.0s scroll-stopping preview of final kawaii result!
      prevFrameIndex: null,
      badgeText: '10-SEC KAWAII HACK! ✨',
      sfxType: 'pop',
      minWeight: 5,
    },
    {
      id: 'step1',
      text: script.steps[0].narration,
      frameIndex: 0,
      prevFrameIndex: null,
      badgeText: script.steps[0].badgeText,
      sfxType: 'scribble',
      minWeight: 5,
    },
    {
      id: 'step2',
      text: script.steps[1].narration,
      frameIndex: 1,
      prevFrameIndex: 0,
      badgeText: script.steps[1].badgeText,
      sfxType: 'scribble',
      minWeight: 5,
    },
    {
      id: 'step3',
      text: script.steps[2].narration,
      frameIndex: 2,
      prevFrameIndex: 1,
      badgeText: script.steps[2].badgeText,
      sfxType: 'scribble',
      minWeight: 5,
    },
    {
      id: 'step4',
      text: script.steps[3].narration,
      frameIndex: 3,
      prevFrameIndex: 2,
      badgeText: script.steps[3].badgeText,
      sfxType: 'scribble',
      minWeight: 5,
    },
    {
      id: 'step5',
      text: script.steps[4].narration,
      frameIndex: 4,
      prevFrameIndex: 3,
      badgeText: script.steps[4].badgeText,
      sfxType: 'sparkle',
      minWeight: 6,
    },
    {
      id: 'cta',
      text: script.ctaLine,
      frameIndex: 4,
      prevFrameIndex: 4,
      badgeText: script.ctaBannerText,
      sfxType: 'cta_punch',
      minWeight: 10,
    },
  ];

  const weights = segmentDefs.map((s) => Math.max(s.minWeight, countWords(s.text)));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);

  const segments: TimelineSegment[] = [];
  const captions: CaptionCue[] = [];
  let cursor = 0;

  segmentDefs.forEach((def, idx) => {
    const isLast = idx === segmentDefs.length - 1;
    const rawSegDur = (weights[idx] / totalWeight) * totalDurationSec;
    const startTime = Number(cursor.toFixed(3));
    const endTime = isLast
      ? totalDurationSec
      : Number(Math.min(totalDurationSec, cursor + rawSegDur).toFixed(3));
    const segDur = Math.max(0.4, endTime - startTime);

    segments.push({
      id: def.id,
      frameIndex: def.frameIndex,
      prevFrameIndex: def.prevFrameIndex,
      badgeText: def.badgeText,
      startTime,
      endTime,
      transitionDuration: def.prevFrameIndex !== null && def.prevFrameIndex !== def.frameIndex ? Math.min(0.42, segDur * 0.35) : 0.22,
      sfxType: def.sfxType,
    });

    const chunks = splitIntoCaptionChunks(def.text, def.id === 'cta' ? 3 : 3);
    const totalChunkWords = chunks.reduce((sum, c) => sum + c.length, 0) || 1;
    let cueCursor = startTime;

    chunks.forEach((words, cIdx) => {
      const isLastChunk = cIdx === chunks.length - 1;
      const chunkDur = (words.length / totalChunkWords) * segDur;
      const cueStart = Number(cueCursor.toFixed(3));
      const cueEnd = isLastChunk ? endTime : Number(Math.min(endTime, cueCursor + chunkDur).toFixed(3));
      captions.push({
        id: `${def.id}_c${cIdx}`,
        segment: def.id,
        words,
        startTime: cueStart,
        endTime: cueEnd,
        isCta: def.id === 'cta',
      });
      cueCursor = cueEnd;
    });

    cursor = endTime;
  });

  const ctaSeg = segments.find((s) => s.id === 'cta');

  return {
    totalDurationSec,
    segments,
    captions,
    ctaStartTime: ctaSeg ? ctaSeg.startTime : Math.max(0, totalDurationSec - 2.6),
  };
}
