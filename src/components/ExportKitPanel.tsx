import React, { useState } from 'react';
import { Download, Copy, Check, Film, Loader2, CheckCircle2 } from 'lucide-react';
import type { Mp4ExportProgress, Mp4ExportResult } from '../engine/mp4Exporter';
import type { ShortsScriptPlan } from '../types/project';

interface ExportKitPanelProps {
  script: ShortsScriptPlan;
  onExportMp4: () => void;
  exportProgress: Mp4ExportProgress | null;
  lastExport: Mp4ExportResult | null;
  isExporting: boolean;
}

export const ExportKitPanel: React.FC<ExportKitPanelProps> = ({
  script,
  onExportMp4,
  exportProgress,
  lastExport,
  isExporting,
}) => {
  const [copiedField, setCopiedField] = useState<'title' | 'desc' | 'tags' | null>(null);

  const copyText = async (field: 'title' | 'desc' | 'tags', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Fallback
    }
  };

  const hashtagsText = script.youtubeMeta.hashtags.join(' ');

  return (
    <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-5 space-y-5">
      {/* Big Export Pure MP4 Action */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Film className="w-4 h-4 text-emerald-400" />
            Export Pure MP4 (Siap Langsung Upload YT Shorts)
          </h2>
          <span className="text-[11px] font-mono text-slate-400">
            1080×1920 • 30fps • H.264 + AAC
          </span>
        </div>

        <button
          type="button"
          disabled={isExporting}
          onClick={onExportMp4}
          className="w-full py-4 px-5 rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-400 hover:from-emerald-300 hover:to-teal-300 disabled:opacity-60 text-slate-950 font-extrabold text-base inline-flex items-center justify-center gap-2.5 shadow-lg shadow-emerald-500/20 transition cursor-pointer"
        >
          {isExporting ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              {exportProgress?.label || 'Merender MP4...'}
            </>
          ) : (
            <>
              <Download className="w-5 h-5" />
              Export & Download MP4 Murni
            </>
          )}
        </button>

        {isExporting && exportProgress && (
          <div className="space-y-1.5">
            <div className="w-full h-2.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
              <div
                className="h-full bg-gradient-to-r from-emerald-400 to-teal-300 transition-all duration-150"
                style={{ width: `${exportProgress.percent}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>{exportProgress.label}</span>
              <span className="font-mono font-bold text-emerald-300">
                {exportProgress.percent}%
              </span>
            </div>
          </div>
        )}

        {lastExport && !isExporting && (
          <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-200">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                Berhasil: <strong className="font-mono">{lastExport.filename}</strong> (
                {(lastExport.sizeBytes / (1024 * 1024)).toFixed(2)} MB •{' '}
                {lastExport.durationSec.toFixed(1)}s)
              </span>
            </div>
            <span className="text-[10px] font-mono text-emerald-300/80">
              {lastExport.codecSummary}
            </span>
          </div>
        )}
      </div>

      {/* Ready-to-Copy YouTube Shorts US Upload Kit */}
      <div className="pt-4 border-t border-slate-800 space-y-3">
        <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
          Kit Siap Copy — YouTube Shorts (Target US / Tier-1)
        </div>

        {/* Title */}
        <div className="p-3 rounded-2xl bg-slate-950/80 border border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase text-slate-500 mb-0.5">
              Judul Video
            </div>
            <div className="text-xs font-semibold text-white break-words">
              {script.youtubeMeta.title}
            </div>
          </div>
          <button
            type="button"
            onClick={() => copyText('title', script.youtubeMeta.title)}
            className="shrink-0 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-amber-400 hover:text-slate-950 border border-slate-700 text-[11px] font-semibold text-slate-300 inline-flex items-center gap-1 transition cursor-pointer"
          >
            {copiedField === 'title' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedField === 'title' ? 'Disalin' : 'Copy'}
          </button>
        </div>

        {/* Description */}
        <div className="p-3 rounded-2xl bg-slate-950/80 border border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase text-slate-500 mb-0.5">
              Deskripsi
            </div>
            <div className="text-xs text-slate-300 whitespace-pre-line break-words">
              {script.youtubeMeta.description}
            </div>
          </div>
          <button
            type="button"
            onClick={() => copyText('desc', script.youtubeMeta.description)}
            className="shrink-0 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-amber-400 hover:text-slate-950 border border-slate-700 text-[11px] font-semibold text-slate-300 inline-flex items-center gap-1 transition cursor-pointer"
          >
            {copiedField === 'desc' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedField === 'desc' ? 'Disalin' : 'Copy'}
          </button>
        </div>

        {/* Hashtags */}
        <div className="p-3 rounded-2xl bg-slate-950/80 border border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase text-slate-500 mb-0.5">
              Hashtags
            </div>
            <div className="text-xs font-mono text-amber-300 break-words">{hashtagsText}</div>
          </div>
          <button
            type="button"
            onClick={() => copyText('tags', hashtagsText)}
            className="shrink-0 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-amber-400 hover:text-slate-950 border border-slate-700 text-[11px] font-semibold text-slate-300 inline-flex items-center gap-1 transition cursor-pointer"
          >
            {copiedField === 'tags' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedField === 'tags' ? 'Disalin' : 'Copy'}
          </button>
        </div>
      </div>
    </div>
  );
};
