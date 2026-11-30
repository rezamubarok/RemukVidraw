import React from 'react';
import { CheckCircle2, Loader2, Circle } from 'lucide-react';
import type { GenerationProgress } from '../types/project';

interface GenerationStepperProps {
  progress: GenerationProgress;
}

const STEPS = [
  { key: 'scripting', label: '1. Script US & Vektor 5-Step (Gemini Text)' },
  { key: 'frames', label: '2. Generate Bingkai Video 9:16 (Gemini Image)' },
  { key: 'audio', label: '3. Suara Squeaky + SFX (Tanpa BGM)' },
  { key: 'ready', label: '4. Sinkronisasi & Siap Export MP4' },
] as const;

const ORDER: Record<string, number> = {
  idle: -1,
  scripting: 0,
  frames: 1,
  audio: 2,
  ready: 3,
  error: -1,
};

export const GenerationStepper: React.FC<GenerationStepperProps> = ({ progress }) => {
  if (progress.stage === 'idle' || progress.stage === 'ready') return null;

  const currentIdx = ORDER[progress.stage] ?? 0;

  return (
    <div className="bg-slate-900/80 border border-amber-400/30 rounded-3xl p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Loader2 className="w-5 h-5 text-amber-400 animate-spin" />
          <span className="text-sm font-bold text-white">{progress.message}</span>
        </div>
        <span className="text-xs font-mono font-bold text-amber-300">{progress.percent}%</span>
      </div>

      <div className="w-full h-2.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
        <div
          className="h-full bg-gradient-to-r from-amber-400 via-orange-400 to-pink-500 transition-all duration-300"
          style={{ width: `${Math.max(4, Math.min(100, progress.percent))}%` }}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
        {STEPS.map((step, idx) => {
          const isDone = idx < currentIdx;
          const isActive = idx === currentIdx;
          return (
            <div
              key={step.key}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs ${
                isDone
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : isActive
                    ? 'bg-amber-400/10 border-amber-400/40 text-amber-200 font-semibold'
                    : 'bg-slate-950/60 border-slate-800 text-slate-500'
              }`}
            >
              {isDone ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : isActive ? (
                <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
              ) : (
                <Circle className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">{step.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
