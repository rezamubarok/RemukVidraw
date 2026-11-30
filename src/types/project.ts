export type CtaStyle = 'playful_threat' | 'guilt_trip' | 'direct_push';

export interface DrawingStepPlan {
  stepNumber: 1 | 2 | 3 | 4 | 5;
  badgeText: string;
  narration: string;
  visualFocus: string;
}

export interface YouTubeMetadata {
  title: string;
  description: string;
  hashtags: string[];
}

export interface ShortsScriptPlan {
  rawInput: string;
  englishSubject: string;
  hook: string;
  steps: DrawingStepPlan[];
  ctaStyle: CtaStyle;
  ctaLine: string;
  ctaBannerText: string;
  youtubeMeta: YouTubeMetadata;
}

export interface GeneratedFrame {
  stepNumber: 1 | 2 | 3 | 4 | 5;
  badgeText: string;
  dataUrl: string;
  base64: string;
  mimeType: string;
  promptUsed: string;
  isRegenerating?: boolean;
}

export interface CaptionCue {
  id: string;
  segment: 'hook' | 'step1' | 'step2' | 'step3' | 'step4' | 'step5' | 'cta';
  words: string[];
  startTime: number;
  endTime: number;
  isCta: boolean;
}

export interface TimelineSegment {
  id: 'hook' | 'step1' | 'step2' | 'step3' | 'step4' | 'step5' | 'cta';
  frameIndex: number; // 0..4 corresponding to Step 1..5
  prevFrameIndex: number | null;
  badgeText: string;
  startTime: number;
  endTime: number;
  transitionDuration: number;
  sfxType: 'pop' | 'scribble' | 'sparkle' | 'cta_punch';
}

export interface VideoTimeline {
  totalDurationSec: number;
  segments: TimelineSegment[];
  captions: CaptionCue[];
  ctaStartTime: number;
}

export interface AudioMixResult {
  rawPcmSamples: Float32Array;
  rawSampleRate: number;
  mixedBuffer: AudioBuffer;
  effectivePlaybackRate: number;
  durationSec: number;
  sfxEnabled: boolean;
}

export interface LicenseSession {
  licenseKey: string;
  buyerName: string;
  deviceHash: string;
  verifiedAt: string;
  isDevBypass?: boolean;
}

export type GenerationStage =
  | 'idle'
  | 'scripting'
  | 'frames'
  | 'audio'
  | 'ready'
  | 'error';

export interface GenerationProgress {
  stage: GenerationStage;
  message: string;
  percent: number;
  currentFrameStep?: number;
}
