import React from 'react';
import { RefreshCw, Volume2, Shuffle, Sparkles, SlidersHorizontal } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { CTA_STYLE_LABELS } from '../services/scriptGenerator';
import type { GeneratedFrame, ShortsScriptPlan } from '../types/project';

interface QuickFixPanelProps {
  script: ShortsScriptPlan;
  frames: GeneratedFrame[];
  squeakyPitch: number;
  sfxEnabled: boolean;
  onSqueakyPitchChange: (pitch: number) => void;
  onToggleSfx: (enabled: boolean) => void;
  onRegenerateFrame: (stepNumber: 1 | 2 | 3 | 4 | 5) => void;
  onUpdateScript: (updated: ShortsScriptPlan) => void;
  onShuffleCta: () => void;
  onRegenerateVoice: () => void;
  isRegeneratingVoice: boolean;
  isBusy: boolean;
}

export const QuickFixPanel: React.FC<QuickFixPanelProps> = ({
  script,
  frames,
  squeakyPitch,
  sfxEnabled,
  onSqueakyPitchChange,
  onToggleSfx,
  onRegenerateFrame,
  onUpdateScript,
  onShuffleCta,
  onRegenerateVoice,
  isRegeneratingVoice,
  isBusy,
}) => {
  return (
    <div className="space-y-5">
      {/* 5-Frame Strip with 1-Click Regenerate per Frame */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-400" />
            5 Tahap Gambar Pensil/Spidol Garis-demi-Garis (Stroke-by-Stroke)
          </h2>
          <span className="text-[11px] text-amber-300 font-semibold">Precision Pencil & Marker ✏️</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {frames.map((frame) => (
            <div
              key={frame.stepNumber}
              className="group relative rounded-2xl bg-slate-950 border border-slate-800 overflow-hidden flex flex-col"
            >
              <div className="aspect-square bg-white relative overflow-hidden">
                <img
                  src={frame.dataUrl}
                  alt={`Step ${frame.stepNumber}`}
                  className={`w-full h-full object-contain p-1.5 transition ${
                    frame.isRegenerating ? 'opacity-30 blur-xs' : ''
                  }`}
                />
                {frame.isRegenerating && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-950/50">
                    <RefreshCw className="w-6 h-6 text-amber-400 animate-spin" />
                  </div>
                )}
                <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-md bg-slate-950/85 text-[10px] font-bold text-amber-300">
                  Step {frame.stepNumber}
                </span>
              </div>

              <div className="p-2 flex flex-col gap-1.5">
                <span className="text-[10px] font-semibold text-slate-300 truncate">
                  {frame.badgeText}
                </span>
                <button
                  type="button"
                  disabled={isBusy || frame.isRegenerating}
                  onClick={() => onRegenerateFrame(frame.stepNumber)}
                  className="w-full py-1.5 rounded-lg bg-slate-900 hover:bg-amber-400 hover:text-slate-950 border border-slate-800 text-[11px] font-semibold text-slate-300 inline-flex items-center justify-center gap-1 transition cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className="w-3 h-3" />
                  Ulangi
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Audio Squeaky Controls + Quick Script/CTA Editor */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-pink-400" />
            Kontrol Suara Squeaky & Script / CTA Agresif (English US)
          </h2>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={onShuffleCta}
              className="px-3 py-1.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-amber-300 inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <Shuffle className="w-3.5 h-3.5" />
              Acak Gaya CTA
            </button>

            <button
              type="button"
              disabled={isBusy || isRegeneratingVoice}
              onClick={onRegenerateVoice}
              className="px-3 py-1.5 rounded-xl bg-pink-500/20 hover:bg-pink-500/30 border border-pink-400/40 text-xs font-semibold text-pink-200 inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <Volume2 className={`w-3.5 h-3.5 ${isRegeneratingVoice ? 'animate-pulse' : ''}`} />
              {isRegeneratingVoice ? 'Membuat Suara...' : 'Regenerate Suara'}
            </button>
          </div>
        </div>

        {/* Squeaky Pitch & SFX Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800">
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-slate-300 font-semibold">Level Squeaky Pitch</span>
              <span className="font-mono text-amber-300 font-bold">
                {squeakyPitch.toFixed(2)}x
              </span>
            </div>
            <input
              type="range"
              min={APP_CONFIG.tts.minSqueakyPitch}
              max={APP_CONFIG.tts.maxSqueakyPitch}
              step={0.01}
              value={squeakyPitch}
              onChange={(e) => onSqueakyPitchChange(Number(e.target.value))}
              className="w-full accent-pink-500 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-500">
              <span>Imut Natural</span>
              <span>Squeaky Maksimal</span>
            </div>
          </div>

          <div className="flex items-center justify-between sm:pl-4 sm:border-l border-slate-800">
            <div>
              <div className="text-xs font-semibold text-slate-200">SFX Transisi Ringan</div>
              <div className="text-[11px] text-slate-400">
                Pop, marker scribble & sparkle (tanpa BGM)
              </div>
            </div>
            <button
              type="button"
              onClick={() => onToggleSfx(!sfxEnabled)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                sfxEnabled
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              {sfxEnabled ? 'AKTIF' : 'MATI'}
            </button>
          </div>
        </div>

        {/* Quick Hook & Aggressive CTA inputs */}
        <div className="space-y-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1">
              Hook Pembuka (0–2 detik)
            </label>
            <input
              type="text"
              value={script.hook}
              onChange={(e) => onUpdateScript({ ...script, hook: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 focus:border-amber-400 text-xs text-slate-100 outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-semibold text-slate-400">
                CTA Agresif (2,5 detik terakhir)
              </label>
              <span className="text-[10px] px-2 py-0.5 rounded-md bg-red-500/15 text-red-300 border border-red-500/30 font-semibold">
                Gaya: {CTA_STYLE_LABELS[script.ctaStyle]}
              </span>
            </div>
            <textarea
              rows={2}
              value={script.ctaLine}
              onChange={(e) => onUpdateScript({ ...script, ctaLine: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 focus:border-red-400 text-xs text-slate-100 outline-none resize-none"
            />
            <p className="text-[10px] text-slate-500 mt-1">
              Catatan: Setelah mengubah teks Hook/CTA, klik <b>Regenerate Suara</b> agar audio TTS mengikuti teks terbaru.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
