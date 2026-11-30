import { APP_CONFIG } from '../config/appConfig';
import type { AudioMixResult, TimelineSegment } from '../types/project';
import { callGeminiGenerateContent } from './geminiClient';

/**
 * Decodes Base64-encoded 16-bit Signed Little-Endian PCM audio into normalized Float32Array [-1, 1].
 */
export function decodePcm16Base64ToFloat32(base64: string): Float32Array {
  const binary =
    typeof atob === 'function'
      ? atob(base64)
      : Buffer.from(base64, 'base64').toString('binary');
  const byteLen = binary.length;
  const sampleCount = Math.floor(byteLen / 2);
  const out = new Float32Array(sampleCount);

  for (let i = 0; i < sampleCount; i++) {
    const lo = binary.charCodeAt(i * 2);
    const hi = binary.charCodeAt(i * 2 + 1);
    let val = (hi << 8) | lo;
    if (val >= 0x8000) val -= 0x10000;
    out[i] = Math.max(-1, Math.min(1, val / 32768));
  }
  return out;
}

/**
 * Removes dead silence from start & end of narration so Shorts start at 0.0s with zero dead air.
 */
export function trimLeadingTrailingSilence(
  samples: Float32Array,
  sampleRate: number,
  threshold = 0.008
): Float32Array {
  const len = samples.length;
  if (len === 0) return samples;

  let start = 0;
  while (start < len && Math.abs(samples[start]) < threshold) {
    start++;
  }

  let end = len - 1;
  while (end > start && Math.abs(samples[end]) < threshold) {
    end--;
  }

  // Keep a tiny 40ms breath padding at start & 120ms tail
  const padStart = Math.max(0, start - Math.floor(sampleRate * 0.04));
  const padEnd = Math.min(len, end + Math.floor(sampleRate * 0.12));
  if (padEnd <= padStart) return samples;
  return samples.slice(padStart, padEnd);
}

/**
 * Computes effective squeaky playbackRate so final duration fits strictly inside [10.0s, 14.9s].
 */
export function computeSqueakyPlaybackRate(
  rawDurationSec: number,
  desiredSqueakyPitch: number,
  minSec = APP_CONFIG.video.minDurationSec,
  maxSec = 14.8
): { playbackRate: number; targetDurationSec: number } {
  const clampedDesired = Math.max(
    APP_CONFIG.tts.minSqueakyPitch,
    Math.min(APP_CONFIG.tts.maxSqueakyPitch, desiredSqueakyPitch)
  );

  if (rawDurationSec <= 0.1) {
    return { playbackRate: clampedDesired, targetDurationSec: 12.0 };
  }

  let rate = clampedDesired;
  let resultingDuration = rawDurationSec / rate;

  // If too long (>14.8s), speed up within intelligible squeaky bounds (up to 1.48x)
  if (resultingDuration > maxSec) {
    rate = Math.min(1.48, rawDurationSec / maxSec);
    resultingDuration = rawDurationSec / rate;
  }

  // Clamp final video timeline length safely into [10.0, 15.0]
  const finalDuration = Math.max(minSec, Math.min(APP_CONFIG.video.maxDurationSec, resultingDuration + 0.35));
  return {
    playbackRate: Number(rate.toFixed(3)),
    targetDurationSec: Number(finalDuration.toFixed(2)),
  };
}

/**
 * Generates raw Squeaky TTS PCM audio via Gemini 2.5 Flash TTS (`gemini-2.5-flash-preview-tts`).
 */
export async function generateGeminiSqueakyTts(
  narrationText: string,
  options?: { apiKey?: string; fetchImpl?: typeof fetch }
): Promise<{ pcmSamples: Float32Array; sampleRate: number }> {
  const styledPrompt = `Speak in a super energetic, cute, high-pitched squeaky cartoon art-teacher voice, brisk and punchy for a 12-second American YouTube Short, with dramatic hilarious excitement on the final subscribe line:\n\n${narrationText}`;

  const body = {
    contents: [{ role: 'user', parts: [{ text: styledPrompt }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: APP_CONFIG.tts.voiceName,
          },
        },
      },
    },
  };

  const { data } = await callGeminiGenerateContent(APP_CONFIG.models.tts, body, {
    apiKey: options?.apiKey,
    fetchImpl: options?.fetchImpl,
  });

  const audioPart = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!audioPart?.inlineData?.data) {
    throw new Error('Gemini TTS tidak mengembalikan data audio.');
  }

  const mime = audioPart.inlineData.mimeType || '';
  const rateMatch = mime.match(/rate=(\d+)/i);
  const sampleRate = rateMatch ? Number(rateMatch[1]) : APP_CONFIG.tts.rawSampleRate;

  const rawSamples = decodePcm16Base64ToFloat32(audioPart.inlineData.data);
  const trimmed = trimLeadingTrailingSilence(rawSamples, sampleRate);
  return { pcmSamples: trimmed, sampleRate };
}

/**
 * Schedules copyright-free procedural SFX onto an OfflineAudioContext (NO BGM — Shorts creators can add trending sounds!).
 */
function scheduleProceduralSfx(
  ctx: OfflineAudioContext,
  type: TimelineSegment['sfxType'],
  timeSec: number
): void {
  const t = Math.max(0.01, timeSec);

  if (type === 'pop') {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, t);
    osc.frequency.exponentialRampToValueAtTime(1020, t + 0.065);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.24, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.095);
    return;
  }

  if (type === 'scribble') {
    // Crisp pop + realistic pencil/marker-on-paper scribble stroke SFX (NO BGM)
    scheduleProceduralSfx(ctx, 'pop', t);
    const dur = 0.42;
    const len = Math.floor(ctx.sampleRate * dur);
    const noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.sin((i / len) * Math.PI);
      const pulse = 0.65 + 0.35 * Math.sin((i / ctx.sampleRate) * 28);
      ch[i] = (Math.random() * 2 - 1) * env * pulse;
    }
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2200, t);
    filter.Q.setValueAtTime(2.2, t);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(t + 0.04);
    return;
  }

  if (type === 'sparkle') {
    // Cheerful kawaii major triad chime C6 -> E6 -> G6 -> C7
    const notes = [1046.5, 1318.5, 1568.0, 2093.0];
    notes.forEach((freq, idx) => {
      const start = t + idx * 0.048;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.18, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.3);
    });
    return;
  }

  if (type === 'cta_punch') {
    // Energetic double pop-ding for aggressive Subscribe CTA
    [0, 0.11].forEach((offset, idx) => {
      const start = t + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(idx === 0 ? 520 : 780, start);
      osc.frequency.exponentialRampToValueAtTime(idx === 0 ? 1180 : 1560, start + 0.08);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.28, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.12);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.13);
    });
  }
}

/**
 * Renders the final 48kHz stereo master AudioBuffer:
 * Gemini TTS -> Squeaky Pitch/Rate DSP + Presence EQ + Compressor + Procedural Transition SFX (No BGM).
 */
export async function renderMasterSqueakyMix(
  rawPcmSamples: Float32Array,
  rawSampleRate: number,
  segments: TimelineSegment[],
  options: {
    squeakyPitch: number;
    sfxEnabled: boolean;
    targetDurationSec: number;
    playbackRate: number;
  }
): Promise<AudioMixResult> {
  const outSampleRate = APP_CONFIG.tts.outputSampleRate;
  const totalSamples = Math.max(
    outSampleRate * 10,
    Math.ceil(options.targetDurationSec * outSampleRate)
  );

  const offline = new OfflineAudioContext(2, totalSamples, outSampleRate);

  // Create source buffer from raw Gemini TTS PCM
  const srcBuffer = offline.createBuffer(1, Math.max(1, rawPcmSamples.length), rawSampleRate);
  srcBuffer.getChannelData(0).set(rawPcmSamples);

  const voiceSrc = offline.createBufferSource();
  voiceSrc.buffer = srcBuffer;
  voiceSrc.playbackRate.value = options.playbackRate;

  // Squeaky brilliance EQ (+3.5 dB shelf @ 3.6kHz) + light vocal compression
  const highShelf = offline.createBiquadFilter();
  highShelf.type = 'highshelf';
  highShelf.frequency.value = 3600;
  highShelf.gain.value = 3.5;

  const highPass = offline.createBiquadFilter();
  highPass.type = 'highpass';
  highPass.frequency.value = 140;

  const comp = offline.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.knee.value = 12;
  comp.ratio.value = 4;
  comp.attack.value = 0.004;
  comp.release.value = 0.08;

  const voiceGain = offline.createGain();
  voiceGain.gain.value = 1.15;

  voiceSrc
    .connect(highPass)
    .connect(highShelf)
    .connect(comp)
    .connect(voiceGain)
    .connect(offline.destination);

  voiceSrc.start(0.05);

  if (options.sfxEnabled) {
    for (const seg of segments) {
      scheduleProceduralSfx(offline, seg.sfxType, seg.startTime);
    }
  }

  const mixedBuffer = await offline.startRendering();

  // Soft-clamp limiter to guarantee zero digital clipping [-0.98, 0.98]
  for (let c = 0; c < mixedBuffer.numberOfChannels; c++) {
    const data = mixedBuffer.getChannelData(c);
    for (let i = 0; i < data.length; i++) {
      const x = data[i];
      if (Math.abs(x) > 0.95) {
        data[i] = Math.tanh(x) * 0.96;
      }
    }
  }

  return {
    rawPcmSamples,
    rawSampleRate,
    mixedBuffer,
    effectivePlaybackRate: options.playbackRate,
    durationSec: mixedBuffer.duration,
    sfxEnabled: options.sfxEnabled,
  };
}

/**
 * Generates a silent VO placeholder track ONLY for Local Dev Offline Demo Mode
 * so offline demo plays clean SFX ONLY (zero melodic BGM!). Real Gemini Generate uses live Squeaky TTS + SFX.
 */
export function generateOfflineDemoPcm(durationSec = 14.8, sampleRate = 24000): Float32Array {
  const count = Math.floor(durationSec * sampleRate);
  return new Float32Array(count);
}
