import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { APP_CONFIG } from '../config/appConfig';
import type { ShortsScriptPlan, VideoTimeline } from '../types/project';
import {
  createDrawSurfaceCache,
  loadFramesAsImages,
  renderShortsFrame,
  traceArtworkFromImages,
  type DrawSurfaceCache,
} from './canvasRenderer';
import type { TracedArtwork } from './strokeTracer';

export interface Mp4ExportResult {
  blob: Blob;
  filename: string;
  sizeBytes: number;
  durationSec: number;
  codecSummary: string;
  engineUsed: 'webcodecs' | 'mediarecorder';
}

export interface Mp4ExportProgress {
  phase: 'preparing' | 'encoding_video' | 'encoding_audio' | 'finalizing';
  percent: number;
  label: string;
}

function slugifyFilename(subject: string): string {
  const slug = subject
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return `remukvidraw-${slug || 'kawaii-shorts'}.mp4`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function probeVideoConfig(width: number, height: number, fps: number, bitrate: number) {
  if (typeof VideoEncoder === 'undefined') return null;
  const codecs = ['avc1.640032', 'avc1.4d4032', 'avc1.4d402a', 'avc1.42002a'];
  for (const codec of codecs) {
    for (const hardwareAcceleration of ['prefer-hardware', 'no-preference'] as const) {
      const config: VideoEncoderConfig = {
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
        hardwareAcceleration,
        avc: { format: 'avc' },
      };
      try {
        const support = await VideoEncoder.isConfigSupported(config);
        if (support.supported) {
          return { config, codec };
        }
      } catch {
        // Try next candidate
      }
    }
  }
  return null;
}

async function probeAudioConfig(sampleRate: number, numberOfChannels: number, bitrate: number) {
  if (typeof AudioEncoder === 'undefined') return null;

  const candidates: Array<{ codec: string; muxerCodec: 'aac' | 'opus' }> = [
    { codec: 'mp4a.40.2', muxerCodec: 'aac' },
    { codec: 'opus', muxerCodec: 'opus' },
  ];

  for (const cand of candidates) {
    const config: AudioEncoderConfig = {
      codec: cand.codec,
      sampleRate,
      numberOfChannels,
      bitrate,
    };
    try {
      const support = await AudioEncoder.isConfigSupported(config);
      if (support.supported) {
        return { config, codec: cand.codec, muxerCodec: cand.muxerCodec };
      }
    } catch {
      // Try next
    }
  }
  return null;
}

/**
 * Fallback real-time MediaRecorder MP4 export for browsers without WebCodecs AAC/H.264 support.
 */
async function exportViaMediaRecorderFallback(
  script: ShortsScriptPlan,
  timeline: VideoTimeline,
  images: HTMLImageElement[],
  tracedArtwork: TracedArtwork,
  surfaceCache: DrawSurfaceCache,
  audioBuffer: AudioBuffer,
  onProgress?: (p: Mp4ExportProgress) => void
): Promise<Mp4ExportResult> {
  const mimeCandidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4',
  ];
  const supportedMime =
    typeof MediaRecorder !== 'undefined'
      ? mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m))
      : undefined;

  if (!supportedMime) {
    throw new Error(
      'Browser Anda tidak mendukung WebCodecs maupun MediaRecorder MP4. Gunakan Google Chrome atau Microsoft Edge versi terbaru untuk export MP4 murni.'
    );
  }

  const W = APP_CONFIG.video.width;
  const H = APP_CONFIG.video.height;
  const fps = APP_CONFIG.video.fps;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D tidak tersedia.');

  const audioCtx = new AudioContext({ sampleRate: audioBuffer.sampleRate });
  const dest = audioCtx.createMediaStreamDestination();
  const src = audioCtx.createBufferSource();
  src.buffer = audioBuffer;
  src.connect(dest);

  const canvasStream = canvas.captureStream(fps);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(combinedStream, {
    mimeType: supportedMime,
    videoBitsPerSecond: APP_CONFIG.video.targetBitrate,
    audioBitsPerSecond: APP_CONFIG.video.audioBitrate,
  });

  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/mp4' }));
    recorder.onerror = () => reject(new Error('MediaRecorder mengalami error saat merekam MP4.'));
  });

  recorder.start(250);
  src.start();
  const startWall = performance.now();
  const totalMs = timeline.totalDurationSec * 1000;

  while (true) {
    const elapsedMs = performance.now() - startWall;
    const elapsedSec = Math.min(timeline.totalDurationSec, elapsedMs / 1000);
    renderShortsFrame(ctx, elapsedSec, script, timeline, images, {
      showSafeZoneOverlay: false,
      tracedArtwork,
      surfaceCache,
    });
    onProgress?.({
      phase: 'encoding_video',
      percent: Math.min(96, Math.round((elapsedMs / totalMs) * 95)),
      label: `Merekam MP4 (${elapsedSec.toFixed(1)}s / ${timeline.totalDurationSec.toFixed(1)}s)...`,
    });
    if (elapsedMs >= totalMs) break;
    await sleep(1000 / fps);
  }

  recorder.stop();
  src.stop();
  const blob = await stopped;
  await audioCtx.close();

  onProgress?.({ phase: 'finalizing', percent: 100, label: 'MP4 siap diunduh!' });

  return {
    blob,
    filename: slugifyFilename(script.englishSubject),
    sizeBytes: blob.size,
    durationSec: timeline.totalDurationSec,
    codecSummary: supportedMime,
    engineUsed: 'mediarecorder',
  };
}

/**
 * Exports a pure, YouTube-Shorts-ready 1080x1920 30fps .mp4 (H.264 + AAC) 100% client-side.
 * Works natively inside Gemini Canvas iframes with ZERO SharedArrayBuffer requirement.
 */
export async function exportPureMp4(
  script: ShortsScriptPlan,
  timeline: VideoTimeline,
  frameDataUrls: string[],
  audioBuffer: AudioBuffer,
  onProgress?: (progress: Mp4ExportProgress) => void
): Promise<Mp4ExportResult> {
  onProgress?.({
    phase: 'preparing',
    percent: 4,
    label: 'Menyiapkan frame & encoder MP4...',
  });

  const images = await loadFramesAsImages(frameDataUrls);
  const tracedArtwork = traceArtworkFromImages(images, 900);
  const surfaceCache = createDrawSurfaceCache(900);

  const W = APP_CONFIG.video.width;
  const H = APP_CONFIG.video.height;
  const fps = APP_CONFIG.video.fps;

  const videoProbe = await probeVideoConfig(W, H, fps, APP_CONFIG.video.targetBitrate);
  const audioProbe = await probeAudioConfig(
    audioBuffer.sampleRate,
    audioBuffer.numberOfChannels,
    APP_CONFIG.video.audioBitrate
  );

  // Automatic fallback if WebCodecs is unsupported in this browser
  if (!videoProbe || !audioProbe) {
    return exportViaMediaRecorderFallback(
      script,
      timeline,
      images,
      tracedArtwork,
      surfaceCache,
      audioBuffer,
      onProgress
    );
  }

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width: W,
      height: H,
    },
    audio: {
      codec: audioProbe.muxerCodec,
      numberOfChannels: audioBuffer.numberOfChannels,
      sampleRate: audioBuffer.sampleRate,
    },
    fastStart: 'in-memory',
  });

  let encoderError: Error | null = null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });
  videoEncoder.configure(videoProbe.config);

  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });
  audioEncoder.configure(audioProbe.config);

  // 1. Render & encode all 30fps video frames offline (faster than real-time!)
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas 2D context tidak tersedia.');

  const totalFrames = Math.ceil(timeline.totalDurationSec * fps);
  const frameDurationUs = Math.round(1_000_000 / fps);

  for (let i = 0; i < totalFrames; i++) {
    if (encoderError) throw encoderError;

    const timeSec = i / fps;
    renderShortsFrame(ctx, timeSec, script, timeline, images, {
      showSafeZoneOverlay: false,
      tracedArtwork,
      surfaceCache,
    });

    const timestampUs = i * frameDurationUs;
    const videoFrame = new VideoFrame(canvas, {
      timestamp: timestampUs,
      duration: frameDurationUs,
    });

    const isKeyFrame = i % (fps * 2) === 0;
    videoEncoder.encode(videoFrame, { keyFrame: isKeyFrame });
    videoFrame.close();

    // Respect encoder backpressure & keep UI responsive
    if (videoEncoder.encodeQueueSize > 8) {
      while (videoEncoder.encodeQueueSize > 4) {
        await sleep(6);
      }
    } else if (i % 6 === 0) {
      await sleep(0);
    }

    if (i % 5 === 0 || i === totalFrames - 1) {
      const pct = 8 + Math.round(((i + 1) / totalFrames) * 74);
      onProgress?.({
        phase: 'encoding_video',
        percent: pct,
        label: `Render frame ${i + 1} / ${totalFrames} (1080×1920 H.264)...`,
      });
    }
  }

  // 2. Encode mixed Squeaky TTS + SFX audio track into AAC
  onProgress?.({
    phase: 'encoding_audio',
    percent: 85,
    label: 'Encode audio Squeaky + SFX (AAC)...',
  });

  const numChannels = audioBuffer.numberOfChannels;
  const sampleRate = audioBuffer.sampleRate;
  const totalAudioSamples = Math.min(
    audioBuffer.length,
    Math.ceil(timeline.totalDurationSec * sampleRate)
  );
  const chunkSize = 1024;
  const channelArrays = Array.from({ length: numChannels }, (_, ch) =>
    audioBuffer.getChannelData(ch)
  );

  for (let offset = 0; offset < totalAudioSamples; offset += chunkSize) {
    if (encoderError) throw encoderError;

    const frames = Math.min(chunkSize, totalAudioSamples - offset);
    const planarData = new Float32Array(frames * numChannels);
    for (let ch = 0; ch < numChannels; ch++) {
      planarData.set(channelArrays[ch].subarray(offset, offset + frames), ch * frames);
    }

    const audioData = new AudioData({
      format: 'f32-planar',
      sampleRate,
      numberOfFrames: frames,
      numberOfChannels: numChannels,
      timestamp: Math.round((offset / sampleRate) * 1_000_000),
      data: planarData,
    });

    audioEncoder.encode(audioData);
    audioData.close();

    if (audioEncoder.encodeQueueSize > 16) {
      await sleep(4);
    }
  }

  onProgress?.({
    phase: 'finalizing',
    percent: 95,
    label: 'Menyusun container MP4 murni...',
  });

  await videoEncoder.flush();
  await audioEncoder.flush();
  videoEncoder.close();
  audioEncoder.close();
  if (encoderError) throw encoderError;

  muxer.finalize();

  const blob = new Blob([target.buffer], { type: 'video/mp4' });
  onProgress?.({
    phase: 'finalizing',
    percent: 100,
    label: 'MP4 siap diunduh & langsung upload ke YouTube Shorts!',
  });

  return {
    blob,
    filename: slugifyFilename(script.englishSubject),
    sizeBytes: blob.size,
    durationSec: timeline.totalDurationSec,
    codecSummary: `${videoProbe.codec} + ${audioProbe.codec} (1080×1920 @ ${fps}fps)`,
    engineUsed: 'webcodecs',
  };
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
