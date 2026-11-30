import React, { useState } from 'react';
import { Download, Copy, Check, Loader2 } from 'lucide-react';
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
      setTimeout(() => setCopiedField(null), 1600);
    } catch {
      // Ignore
    }
  };

  const hashtagsText = script.youtubeMeta.hashtags.join(' ');

  return (
    <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-5 space-y-5">
      {/* Primary Download MP4 Action */}
      <div className="space-y-3">
        <button
          type="button"
          disabled={isExporting}
          onClick={onExportMp4}
          className="w-full py-4 px-5 rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-400 hover:from-emerald-300 hover:to-teal-300 disabled:opacity-60 text-slate-950 font-extrabold text-base inline-flex items-center justify-center gap-2.5 shadow-lg shadow-emerald-500/20 transition cursor-pointer"
        >
          {isExporting ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              Merender MP4 ({exportProgress?.percent ?? 0}%)
            </>
          ) : (
            <>
              <Download className="w-5 h-5" />
              Download MP4
            </>
          )}
        </button>

        {isExporting && exportProgress && (
          <div className="w-full h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
            <div
              className="h-full bg-gradient-to-r from-emerald-400 to-teal-300 transition-all duration-150"
              style={{ width: `${exportProgress.percent}%` }}
            />
          </div>
        )}

        {lastExport && !isExporting && (
          <div className="text-xs text-emerald-300 text-center font-medium">
            {lastExport.filename} ({(lastExport.sizeBytes / (1024 * 1024)).toFixed(1)} MB)
          </div>
        )}
      </div>

      {/* Clean YouTube Metatags */}
      <div className="pt-4 border-t border-slate-800 space-y-3">
        <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-slate-500 mb-1">Judul</div>
            <div className="text-sm font-semibold text-white break-words">
              {script.youtubeMeta.title}
            </div>
          </div>
          <button
            type="button"
            onClick={() => copyText('title', script.youtubeMeta.title)}
            className="shrink-0 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-amber-400 hover:text-slate-950 border border-slate-700 text-xs font-semibold text-slate-300 inline-flex items-center gap-1 transition cursor-pointer"
          >
            {copiedField === 'title' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedField === 'title' ? 'Disalin' : 'Copy'}
          </button>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-slate-500 mb-1">Deskripsi</div>
            <div className="text-xs text-slate-300 whitespace-pre-line break-words leading-relaxed">
              {script.youtubeMeta.description}
            </div>
          </div>
          <button
            type="button"
            onClick={() => copyText('desc', script.youtubeMeta.description)}
            className="shrink-0 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-amber-400 hover:text-slate-950 border border-slate-700 text-xs font-semibold text-slate-300 inline-flex items-center gap-1 transition cursor-pointer"
          >
            {copiedField === 'desc' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedField === 'desc' ? 'Disalin' : 'Copy'}
          </button>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-slate-500 mb-1">Hashtag</div>
            <div className="text-xs font-mono text-amber-300 break-words">{hashtagsText}</div>
          </div>
          <button
            type="button"
            onClick={() => copyText('tags', hashtagsText)}
            className="shrink-0 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-amber-400 hover:text-slate-950 border border-slate-700 text-xs font-semibold text-slate-300 inline-flex items-center gap-1 transition cursor-pointer"
          >
            {copiedField === 'tags' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedField === 'tags' ? 'Disalin' : 'Copy'}
          </button>
        </div>
      </div>
    </div>
  );
};
