import React, { useState } from 'react';
import { KeyRound, AlertTriangle, ExternalLink, Sparkles } from 'lucide-react';
import { getRuntimeConfig } from '../config/appConfig';
import { verifyLicenseKey } from '../services/licenseService';
import type { LicenseSession } from '../types/project';

interface LicenseGateProps {
  onAuthenticated: (session: LicenseSession) => void;
}

export const LicenseGate: React.FC<LicenseGateProps> = ({ onAuthenticated }) => {
  const cfg = getRuntimeConfig();
  const [licenseKey, setLicenseKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLockedOtherDevice, setIsLockedOtherDevice] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    setIsLockedOtherDevice(false);

    const res = await verifyLicenseKey(licenseKey);
    setLoading(false);

    if (res.ok && res.session) {
      onAuthenticated(res.session);
      return;
    }

    setErrorMsg(res.message);
    if (res.code === 'DEVICE_LOCKED') {
      setIsLockedOtherDevice(true);
    }
  };

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-slate-900/90 border border-slate-800 rounded-3xl p-7 shadow-2xl">
        <div className="flex items-center justify-center gap-3 mb-7">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-400 to-pink-500 flex items-center justify-center shadow-lg shadow-amber-500/20">
            <Sparkles className="w-5 h-5 text-slate-950" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            {cfg.brandName}
          </h1>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="relative">
            <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="license-input"
              type="text"
              value={licenseKey}
              onChange={(e) => setLicenseKey(e.target.value)}
              placeholder="Kode Lisensi"
              autoComplete="off"
              className="w-full pl-10 pr-4 py-3.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20 outline-none text-sm font-mono uppercase tracking-wider text-white placeholder:text-slate-500 transition"
            />
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-200 space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
              {isLockedOtherDevice && (
                <a
                  href={cfg.adminContactUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-amber-300 hover:text-amber-200 font-semibold underline"
                >
                  Hubungi Admin
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !licenseKey.trim()}
            className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-amber-400 to-pink-500 hover:from-amber-300 hover:to-pink-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-extrabold text-sm transition cursor-pointer"
          >
            {loading ? 'Memeriksa...' : 'Masuk'}
          </button>
        </form>
      </div>
    </div>
  );
};
