import React from 'react';
import { Sparkles, LogOut } from 'lucide-react';
import { getRuntimeConfig } from '../config/appConfig';
import type { LicenseSession } from '../types/project';

interface StudioHeaderProps {
  session: LicenseSession;
  onLogout: () => void;
}

export const StudioHeader: React.FC<StudioHeaderProps> = ({ session, onLogout }) => {
  const cfg = getRuntimeConfig();

  return (
    <header className="border-b border-slate-800/70 bg-slate-950/80 backdrop-blur-md sticky top-0 z-30">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-pink-500 flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-slate-950" />
          </div>
          <span className="font-extrabold text-lg tracking-tight text-white">
            {cfg.brandName}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-slate-300">{session.buyerName}</span>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-400 hover:text-white transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar
          </button>
        </div>
      </div>
    </header>
  );
};
