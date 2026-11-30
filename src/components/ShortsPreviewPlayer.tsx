import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, RotateCcw, Eye, Volume2 } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import {
  createDrawSurfaceCache,
  loadFramesAsImages,
  renderShortsFrame,
  traceArtworkFromImages,
  type DrawSurfaceCache,
} from '../engine/canvasRenderer';
import type { TracedArtwork } from '../engine/strokeTracer';
import type { AudioMixResult, GeneratedFrame, ShortsScriptPlan, VideoTimeline } from '../types/project';

interface ShortsPreviewPlayerProps {
  script: ShortsScriptPlan;
  frames: GeneratedFrame[];
  timeline: VideoTimeline;
  audioMix: AudioMixResult;
}

export const ShortsPreviewPlayer: React.FC<ShortsPreviewPlayerProps> = ({
  script,
  frames,
  timeline,
  audioMix,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imagesRef = useRef<HTMLImageElement[]>([]);
  const tracedRef = useRef<TracedArtwork | null>(null);
  const surfaceCacheRef = useRef<DrawSurfaceCache | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const playStartWallRef = useRef<number>(0);
  const playStartOffsetRef = useRef<number>(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [showSafeZone, setShowSafeZone] = useState(false);
  const [imagesReady, setImagesReady] = useState(false);

  // Load images & trace precision stroke vectors whenever frames update
  useEffect(() => {
    let cancelled = false;
    setImagesReady(false);
    loadFramesAsImages(frames.map((f) => f.dataUrl))
      .then((imgs) => {
        if (cancelled) return;
        imagesRef.current = imgs;
        if (imgs.length >= 2) {
          tracedRef.current = traceArtworkFromImages(imgs, 900);
          if (!surfaceCacheRef.current) {
            surfaceCacheRef.current = createDrawSurfaceCache(900);
          }
        }
        setImagesReady(true);
      })
      .catch(() => {
        // Ignore broken partial load
      });
    return () => {
      cancelled = true;
    };
  }, [frames]);

  // Draw static frame when paused or seeking
  useEffect(() => {
    if (!imagesReady || isPlaying) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    renderShortsFrame(ctx, currentTime, script, timeline, imagesRef.current, {
      showSafeZoneOverlay: showSafeZone,
      tracedArtwork: tracedRef.current,
      surfaceCache: surfaceCacheRef.current,
    });
  }, [imagesReady, isPlaying, currentTime, script, timeline, showSafeZone]);

  const stopPlayback = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioSrcRef.current) {
      try {
        audioSrcRef.current.stop();
        audioSrcRef.current.disconnect();
      } catch {
        // Already stopped
      }
      audioSrcRef.current = null;
    }
    setIsPlaying(false);
  };

  useEffect(() => {
    return () => {
      stopPlayback();
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  // Stop if audioMix changes (e.g. user regenerated voice or adjusted pitch)
  useEffect(() => {
    stopPlayback();
    setCurrentTime(0);
  }, [audioMix]);

  const startPlayback = async (startOffset = currentTime) => {
    if (!imagesReady) return;
    stopPlayback();

    const offset =
      startOffset >= timeline.totalDurationSec - 0.08 ? 0 : Math.max(0, startOffset);

    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = new AudioContext();
    }
    if (audioCtxRef.current.state === 'suspended') {
      await audioCtxRef.current.resume();
    }

    const src = audioCtxRef.current.createBufferSource();
    src.buffer = audioMix.mixedBuffer;
    src.connect(audioCtxRef.current.destination);
    src.start(0, offset);
    audioSrcRef.current = src;

    playStartWallRef.current = performance.now();
    playStartOffsetRef.current = offset;
    setIsPlaying(true);

    const tick = () => {
      const elapsed = (performance.now() - playStartWallRef.current) / 1000;
      const t = playStartOffsetRef.current + elapsed;

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        renderShortsFrame(
          ctx,
          Math.min(timeline.totalDurationSec, t),
          script,
          timeline,
          imagesRef.current,
          {
            showSafeZoneOverlay: showSafeZone,
            tracedArtwork: tracedRef.current,
            surfaceCache: surfaceCacheRef.current,
          }
        );
      }

      if (t >= timeline.totalDurationSec) {
        setCurrentTime(timeline.totalDurationSec);
        stopPlayback();
        return;
      }

      setCurrentTime(t);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  };

  const handleTogglePlay = () => {
    if (isPlaying) {
      stopPlayback();
    } else {
      startPlayback(currentTime);
    }
  };

  const handleRestart = () => {
    setCurrentTime(0);
    startPlayback(0);
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    if (isPlaying) stopPlayback();
    setCurrentTime(val);
  };

  return (
    <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-4 sm:p-5 flex flex-col items-center gap-4">
      <div className="w-full flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
            Preview 9:16
          </span>
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            {timeline.totalDurationSec.toFixed(1)}s • Ideal YT Shorts
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowSafeZone((s) => !s)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
            showSafeZone
              ? 'bg-red-500/15 border-red-500/40 text-red-300'
              : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          Safe Zone YT
        </button>
      </div>

      {/* Crisp 9:16 Phone Mockup Canvas */}
      <div className="relative w-full max-w-[310px] aspect-[9/16] rounded-[28px] overflow-hidden border-[5px] border-slate-800 shadow-2xl bg-amber-50">
        <canvas
          ref={canvasRef}
          width={APP_CONFIG.video.width}
          height={APP_CONFIG.video.height}
          onClick={handleTogglePlay}
          className="w-full h-full object-contain cursor-pointer"
        />

        {!isPlaying && imagesReady && (
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label="Putar Preview"
            className="absolute inset-0 m-auto w-16 h-16 rounded-full bg-slate-950/70 hover:bg-slate-950/85 border-2 border-amber-400 flex items-center justify-center text-amber-400 shadow-xl transition cursor-pointer"
          >
            <Play className="w-7 h-7 fill-amber-400 ml-0.5" />
          </button>
        )}
      </div>

      {/* Controls */}
      <div className="w-full space-y-2.5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleTogglePlay}
            className="p-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 transition cursor-pointer"
            title={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-slate-950" />}
          </button>
          <button
            type="button"
            onClick={handleRestart}
            className="p-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 transition cursor-pointer"
            title="Putar dari Awal"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <input
            type="range"
            min={0}
            max={timeline.totalDurationSec}
            step={0.05}
            value={currentTime}
            onChange={handleSeek}
            className="flex-1 accent-amber-400 cursor-pointer"
          />
          <span className="text-xs font-mono text-slate-400 w-16 text-right">
            {currentTime.toFixed(1)}s
          </span>
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
          <span className="inline-flex items-center gap-1">
            <Volume2 className="w-3.5 h-3.5 text-amber-400" />
            Squeaky {audioMix.effectivePlaybackRate.toFixed(2)}x{' '}
            {audioMix.sfxEnabled ? '+ SFX Transisi' : '(Tanpa SFX)'}
          </span>
          <span>1080×1920 • 30fps</span>
        </div>
      </div>
    </div>
  );
};
