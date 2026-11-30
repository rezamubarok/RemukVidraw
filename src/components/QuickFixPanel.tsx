import React, { useMemo } from 'react';
import {
  RefreshCw,
  Volume2,
  Shuffle,
  Sparkles,
  SlidersHorizontal,
  Image as ImageIcon,
  PenTool,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import {
  renderBlueprintStageThumbnails,
  type CompiledVectorDrawing,
} from '../engine/vectorDrawingEngine';
import { FRAME_THEMES } from '../services/frameGenerator';
import { CTA_STYLE_LABELS } from '../services/scriptGenerator';
import type { FrameThemeId, GeneratedVideoFrame, ShortsScriptPlan } from '../types/project';

interface QuickFixPanelProps {
  script: ShortsScriptPlan;
  compiledDrawing: CompiledVectorDrawing;
  videoFrame: GeneratedVideoFrame | null;
  frameTheme: FrameThemeId;
  onSelectFrameTheme: (themeId: FrameThemeId) => void;
  onGenerateAiVideoFrame: () => void;
  isGeneratingVideoFrame: boolean;
  onRegenerateDrawingBlueprint: () => void;
  isRegeneratingDrawing: boolean;
  squeakyPitch: number;
  sfxEnabled: boolean;
  onSqueakyPitchChange: (pitch: number) => void;
  onToggleSfx: (enabled: boolean) => void;
  onUpdateScript: (updated: ShortsScriptPlan) => void;
  onShuffleCta: () => void;
  onRegenerateVoice: () => void;
  isRegeneratingVoice: boolean;
  isBusy: boolean;
}

export const QuickFixPanel: React.FC<QuickFixPanelProps> = ({
  script,
  compiledDrawing,
  videoFrame,
  frameTheme,
  onSelectFrameTheme,
  onGenerateAiVideoFrame,
  isGeneratingVideoFrame,
  onRegenerateDrawingBlueprint,
  isRegeneratingDrawing,
  squeakyPitch,
  sfxEnabled,
  onSqueakyPitchChange,
  onToggleSfx,
  onUpdateScript,
  onShuffleCta,
  onRegenerateVoice,
  isRegeneratingVoice,
  isBusy,
}) => {
  const stageThumbs = useMemo(
    () => renderBlueprintStageThumbnails(compiledDrawing),
    [compiledDrawing]
  );

  return (
    <div className="space-y-5">
      {/* 1. AI Video Frame / Bingkai 9:16 Panel (Gemini Image) */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-sky-400" />
            Bingkai Video 9:16 (Generate Frame via Gemini Image)
          </h2>

          <button
            type="button"
            disabled={isBusy || isGeneratingVideoFrame}
            onClick={onGenerateAiVideoFrame}
            className="px-3.5 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-xs font-bold text-sky-200 inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isGeneratingVideoFrame ? 'animate-spin' : ''}`} />
            {isGeneratingVideoFrame ? 'Membuat Bingkai AI...' : 'Generate Bingkai AI Baru'}
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-4 items-center sm:items-start">
          {/* Mini 9:16 Frame Preview */}
          <div className="w-24 aspect-[9/16] rounded-2xl overflow-hidden border-2 border-slate-700 bg-slate-950 shrink-0 relative">
            {videoFrame ? (
              <img
                src={videoFrame.dataUrl}
                alt="Bingkai Video 9:16"
                className={`w-full h-full object-cover ${isGeneratingVideoFrame ? 'opacity-30' : ''}`}
              />
            ) : null}
            <span className="absolute bottom-1 inset-x-1 text-center py-0.5 rounded-md bg-slate-950/85 text-[9px] font-bold text-sky-300">
              {videoFrame?.source === 'gemini_ai' ? 'AI Gemini' : 'Instan'}
            </span>
          </div>

          <div className="flex-1 w-full space-y-2.5">
            <div className="text-xs text-slate-400">
              Pilih gaya bingkai latar belakang 9:16 di sekitar kertas gambar (klik tema untuk ganti instan, atau klik <b>Generate Bingkai AI Baru</b> untuk buat bingkai unik pakai Gemini Image):
            </div>
            <div className="grid grid-cols-2 gap-2">
              {FRAME_THEMES.map((theme) => {
                const active = theme.id === frameTheme;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    disabled={isBusy || isGeneratingVideoFrame}
                    onClick={() => onSelectFrameTheme(theme.id)}
                    className={`text-left p-2.5 rounded-xl border transition cursor-pointer disabled:opacity-50 ${
                      active
                        ? 'bg-sky-500/15 border-sky-400/50 text-white'
                        : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-bold">{theme.label}</div>
                    <div className="text-[10px] text-slate-400 line-clamp-1">{theme.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* 2. 5-Stage Programmatic Vector Drawing Strip (Gemini Text Multi-Step) */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <PenTool className="w-4 h-4 text-amber-400" />
            5 Tahap Gambar Programatik (Geometri → Detail → Warna)
          </h2>

          <button
            type="button"
            disabled={isBusy || isRegeneratingDrawing}
            onClick={onRegenerateDrawingBlueprint}
            className="px-3.5 py-1.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 text-xs font-bold text-amber-200 inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRegeneratingDrawing ? 'animate-spin' : ''}`} />
            {isRegeneratingDrawing ? 'Menyusun Ulang Vektor...' : 'Regenerate Desain Gambar (AI Text)'}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {script.steps.map((step, idx) => {
            const thumb = stageThumbs[idx];
            const range =
              step.stepNumber <= 4
                ? compiledDrawing.stageRanges[step.stepNumber as 1 | 2 | 3 | 4]
                : null;
            const strokeCount = range ? range.endIdx - range.startIdx : compiledDrawing.colorFills.length;

            return (
              <div
                key={step.stepNumber}
                className="rounded-2xl bg-slate-950 border border-slate-800 overflow-hidden flex flex-col"
              >
                <div className="aspect-square bg-white relative overflow-hidden">
                  {thumb && (
                    <img
                      src={thumb}
                      alt={`Step ${step.stepNumber}`}
                      className={`w-full h-full object-contain p-1 ${isRegeneratingDrawing ? 'opacity-30' : ''}`}
                    />
                  )}
                  <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-md bg-slate-950/85 text-[10px] font-bold text-amber-300">
                    Step {step.stepNumber}
                  </span>
                  <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-slate-900/80 text-[9px] font-mono text-slate-200">
                    {step.stepNumber === 5 ? `${strokeCount} warna` : `${strokeCount} garis`}
                  </span>
                </div>
                <div className="p-2">
                  <div className="text-[10px] font-bold text-slate-200 truncate">
                    {step.badgeText}
                  </div>
                  <div className="text-[9px] text-slate-500 truncate">{step.narration}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Audio Squeaky Controls + Quick Script/CTA Editor */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-pink-400" />
            Suara Squeaky (Tanpa BGM) & CTA Agresif (English US)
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
              <div className="text-xs font-semibold text-slate-200 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                SFX Goresan & Pop (Tanpa BGM)
              </div>
              <div className="text-[11px] text-slate-400">
                100% bebas BGM agar bebas tambah sound YT Shorts
              </div>
            </div>
            <button
              type="button"
              onClick={() => onToggleSfx(!sfxEnabled)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                sfxEnabled ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-400'
              }`}
            >
              {sfxEnabled ? 'AKTIF' : 'MATI'}
            </button>
          </div>
        </div>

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
