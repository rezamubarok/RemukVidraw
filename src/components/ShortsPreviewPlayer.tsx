import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, RotateCcw } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { loadSingleImage, renderShortsFrame } from '../engine/canvasRenderer';
import type { CompiledVectorDrawing } from '../engine/vectorDrawingEngine';
import type {
  AudioMixResult,
  GeneratedVideoFrame,
  ShortsScriptPlan,
  VideoTimeline,
} from '../types/project';

interface ShortsPreviewPlayerProps {
  script: ShortsScriptPlan;
  compiledDrawing: CompiledVectorDrawing;
  videoFrame: GeneratedVideoFrame | null;
  timeline: VideoTimeline;
  audioMix: AudioMixResult;
}

export const ShortsPreviewPlayer: React.FC<ShortsPreviewPlayerProps> = ({
  script,
  compiledDrawing,
  videoFrame,
  timeline,
  audioMix,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameImgRef = useRef<HTMLImageElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const playStartWallRef = useRef<number>(0);
  const playStartOffsetRef = useRef<number>(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [frameReady, setFrameReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!videoFrame?.dataUrl) {
      frameImgRef.current = null;
      setFrameReady(true);
      return;
    }
    setFrameReady(false);
    loadSingleImage(videoFrame.dataUrl)
      .then((img) => {
        if (cancelled) return;
        frameImgRef.current = img;
        setFrameReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          frameImgRef.current = null;
          setFrameReady(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [videoFrame]);

  useEffect(() => {
    if (!frameReady || isPlaying) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    renderShortsFrame(ctx, currentTime, script, timeline, compiledDrawing, {
      frameBgImage: frameImgRef.current,
    });
  }, [frameReady, isPlaying, currentTime, script, timeline, compiledDrawing]);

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

  useEffect(() => {
    stopPlayback();
    setCurrentTime(0);
  }, [audioMix]);

  const startPlayback = async (startOffset = currentTime) => {
    if (!frameReady) return;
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
          compiledDrawing,
          { frameBgImage: frameImgRef.current }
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
    if (isPlaying) stopPlayback();
    else startPlayback(currentTime);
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
    <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-4 flex flex-col items-center gap-3.5">
      <div className="relative w-full max-w-[300px] aspect-[9/16] rounded-[26px] overflow-hidden border-4 border-slate-800 shadow-2xl bg-amber-50">
        <canvas
          ref={canvasRef}
          width={APP_CONFIG.video.width}
          height={APP_CONFIG.video.height}
          onClick={handleTogglePlay}
          className="w-full h-full object-contain cursor-pointer"
        />

        {!isPlaying && frameReady && (
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label="Play"
            className="absolute inset-0 m-auto w-14 h-14 rounded-full bg-slate-950/70 hover:bg-slate-950/85 border-2 border-amber-400 flex items-center justify-center text-amber-400 shadow-xl transition cursor-pointer"
          >
            <Play className="w-6 h-6 fill-amber-400 ml-0.5" />
          </button>
        )}
      </div>

      <div className="w-full flex items-center gap-2">
        <button
          type="button"
          onClick={handleTogglePlay}
          className="p-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 transition cursor-pointer"
        >
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-slate-950" />}
        </button>
        <button
          type="button"
          onClick={handleRestart}
          className="p-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 transition cursor-pointer"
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
        <span className="text-xs font-mono text-slate-400 w-12 text-right">
          {currentTime.toFixed(1)}s
        </span>
      </div>
    </div>
  );
};
