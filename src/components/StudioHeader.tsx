import React from 'react';
import { Sparkles, ShieldCheck, LogOut, Cpu, Wrench } from 'lucide-react';
import { getRuntimeConfig, isLocalDevHost } from '../config/appConfig';
import type { LicenseSession } from '../types/project';

interface StudioHeaderProps {
  session: LicenseSession;
  onLogout: () => void;
  devApiKey: string;
  onDevApiKeyChange: (key: string) => void;
  showDevPanel: boolean;
  onToggleDevPanel: () => void;
}

export const StudioHeader: React.FC<StudioHeaderProps> = ({
  session,
  onLogout,
  devApiKey,
  onDevApiKeyChange,
  showDevPanel,
  onToggleDevPanel,
}) => {
  const cfg = getRuntimeConfig();
  const local = isLocalDevHost();

  return (
    <header className="border-b border-slate-800/80 bg-slate-950/80 backdrop-blur-md sticky top-0 z-30">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-pink-500 flex items-center justify-center shadow-md shadow-amber-500/20">
            <Sparkles className="w-5 h-5 text-slate-950" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-lg tracking-tight text-white">
                {cfg.brandName}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/15 text-amber-300 border border-amber-400/30">
                KAWAII SHORTS 10–15s
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Ketik objek → Gambar Vektor 5-Step + Bingkai AI 9:16 + Suara Squeaky → Pure MP4
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300">
            <Cpu className="w-3.5 h-3.5" />
            <span>{local ? 'Mode Uji Lokal' : 'Gemini Canvas Aktif'}</span>
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-300">
            <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
            <span className="font-semibold text-white">{session.buyerName}</span>
            <span className="text-slate-500">•</span>
            <span className="font-mono text-[11px] text-slate-400">
              {session.deviceHash.slice(0, 8).toUpperCase()}
            </span>
          </div>

          {local && (
            <button
              type="button"
              onClick={onToggleDevPanel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-amber-300 transition cursor-pointer"
              title="Pengaturan Uji Lokal (Hanya tampil di localhost)"
            >
              <Wrench className="w-3.5 h-3.5" />
              Dev Key
            </button>
          )}

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-red-500/15 border border-slate-800 hover:border-red-500/30 text-xs text-slate-400 hover:text-red-300 transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar
          </button>
        </div>
      </div>

      {local && showDevPanel && (
        <div className="border-t border-slate-800 bg-slate-900/90 px-4 sm:px-6 py-3">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold text-amber-300">Localhost Dev API Key:</span>
            <input
              type="password"
              value={devApiKey}
              onChange={(e) => onDevApiKeyChange(e.target.value)}
              placeholder="Tempel Gemini API Key (opsional — di Gemini Canvas otomatis tanpa key)"
              className="flex-1 min-w-[260px] px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 font-mono text-xs outline-none focus:border-amber-400"
            />
            <span className="text-slate-400">
              Tersimpan di sessionStorage saja (tidak di-upload ke mana pun).
            </span>
          </div>
        </div>
      )}
    </header>
  );
};
