import { describe, expect, it } from 'vitest';
import {
  computeSqueakyPlaybackRate,
  decodePcm16Base64ToFloat32,
  generateOfflineDemoPcm,
  trimLeadingTrailingSilence,
} from '../src/services/audioEngine';

describe('audioEngine', () => {
  it('decodes signed 16-bit LE PCM base64 accurately into [-1, 1] Float32Array', () => {
    // 4 samples: 0, 16384 (~0.5), -16384 (~-0.5), 32767 (~1.0)
    const buf = new ArrayBuffer(8);
    const view = new DataView(buf);
    view.setInt16(0, 0, true);
    view.setInt16(2, 16384, true);
    view.setInt16(4, -16384, true);
    view.setInt16(6, 32767, true);
    const base64 = Buffer.from(buf).toString('base64');

    const decoded = decodePcm16Base64ToFloat32(base64);
    expect(decoded.length).toBe(4);
    expect(decoded[0]).toBeCloseTo(0, 4);
    expect(decoded[1]).toBeCloseTo(0.5, 4);
    expect(decoded[2]).toBeCloseTo(-0.5, 4);
    expect(decoded[3]).toBeGreaterThan(0.99);
    expect(decoded[3]).toBeLessThanOrEqual(1);
  });

  it('trims leading and trailing dead silence while preserving voice body', () => {
    const sr = 24000;
    const total = sr * 2;
    const samples = new Float32Array(total);
    // Voice only between 0.5s and 1.2s
    for (let i = sr * 0.5; i < sr * 1.2; i++) {
      samples[i] = 0.4;
    }
    const trimmed = trimLeadingTrailingSilence(samples, sr, 0.01);
    expect(trimmed.length).toBeLessThan(samples.length);
    expect(trimmed.length).toBeGreaterThan(sr * 0.65);
  });

  it('auto-fits squeaky playbackRate to guarantee 10.0s–15.0s final video length', () => {
    const normal = computeSqueakyPlaybackRate(15.0, 1.22);
    expect(normal.targetDurationSec).toBeGreaterThanOrEqual(10);
    expect(normal.targetDurationSec).toBeLessThanOrEqual(15);

    const tooLong = computeSqueakyPlaybackRate(21.0, 1.15);
    expect(tooLong.playbackRate).toBeGreaterThan(1.15);
    expect(tooLong.targetDurationSec).toBeLessThanOrEqual(15);

    const short = computeSqueakyPlaybackRate(8.0, 1.25);
    expect(short.targetDurationSec).toBe(10);
  });

  it('produces clean silent VO buffer for offline demo (SFX only, zero BGM)', () => {
    const pcm = generateOfflineDemoPcm(2.0, 24000);
    expect(pcm.length).toBe(48000);
    let maxAbs = 0;
    for (let i = 0; i < pcm.length; i++) {
      if (Math.abs(pcm[i]) > maxAbs) maxAbs = Math.abs(pcm[i]);
    }
    expect(maxAbs).toBe(0);
  });
});
