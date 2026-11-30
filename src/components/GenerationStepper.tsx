import React from 'react';
import { Loader2 } from 'lucide-react';
import type { GenerationProgress } from '../types/project';

interface GenerationStepperProps {
  progress: GenerationProgress;
}

export const GenerationStepper: React.FC<GenerationStepperProps> = ({ progress }) => {
  if (progress.stage === 'idle' || progress.stage === 'ready' || progress.stage === 'error') {
    return null;
  }

  return (
    <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 space-y-2.5">
      <div className="flex items-center justify-between text-xs">
        <span className="inline-flex items-center gap-2 font-semibold text-slate-200">
          <Loader2 className="w-4 h-4 text-amber-400 animate-spin" />
          {progress.message || 'Memproses...'}
        </span>
        <span className="font-mono font-bold text-amber-300">{progress.percent}%</span>
      </div>
      <div className="w-full h-2 bg-slate-950 rounded-full overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-amber-400 to-pink-500 transition-all duration-300"
          style={{ width: `${Math.max(5, Math.min(100, progress.percent))}%` }}
        />
      </div>
    </div>
  );
};
