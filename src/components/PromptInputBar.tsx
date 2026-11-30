import React from 'react';
import { Wand2, Sparkles, FlaskConical } from 'lucide-react';
import { APP_CONFIG, isLocalDevHost } from '../config/appConfig';

interface PromptInputBarProps {
  value: string;
  onChange: (val: string) => void;
  onGenerate: () => void;
  onRunOfflineDemo?: () => void;
  isBusy: boolean;
}

export const PromptInputBar: React.FC<PromptInputBarProps> = ({
  value,
  onChange,
  onGenerate,
  onRunOfflineDemo,
  isBusy,
}) => {
  const local = isLocalDevHost();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim() || isBusy) return;
    onGenerate();
  };

  return (
    <section className="bg-slate-900/70 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1 relative">
            <input
              type="text"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              disabled={isBusy}
              placeholder="Mau gambar apa hari ini? Contoh: kucing gemoy, baby dragon, kawaii boba..."
              className="w-full px-5 py-4 rounded-2xl bg-slate-950 border border-slate-700 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20 outline-none text-base text-white placeholder:text-slate-500 transition disabled:opacity-60"
            />
          </div>

          <button
            type="submit"
            disabled={isBusy || !value.trim()}
            className="px-7 py-4 rounded-2xl bg-gradient-to-r from-amber-400 via-orange-400 to-pink-500 hover:from-amber-300 hover:to-pink-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-2 shadow-lg shadow-amber-500/25 transition shrink-0 cursor-pointer"
          >
            <Wand2 className="w-5 h-5" />
            {isBusy ? 'Sedang Membuat...' : 'Generate Shorts (10–15s)'}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400 inline-flex items-center gap-1 mr-1">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              Ide Viral US:
            </span>
            {APP_CONFIG.quickIdeas.map((idea) => (
              <button
                key={idea.label}
                type="button"
                disabled={isBusy}
                onClick={() => onChange(idea.prompt)}
                className="px-3 py-1.5 rounded-full bg-slate-950 hover:bg-slate-800 border border-slate-800 hover:border-amber-400/40 text-xs text-slate-300 hover:text-amber-300 transition cursor-pointer disabled:opacity-50"
              >
                {idea.label}
              </button>
            ))}
          </div>

          {local && onRunOfflineDemo && (
            <button
              type="button"
              disabled={isBusy}
              onClick={onRunOfflineDemo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/30 text-xs font-semibold text-indigo-300 transition cursor-pointer disabled:opacity-50"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              Coba Demo Offline (Uji Preview & MP4)
            </button>
          )}
        </div>
      </form>
    </section>
  );
};
