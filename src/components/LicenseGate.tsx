import React, { useEffect, useState } from 'react';
import { KeyRound, Lock, ShieldCheck, AlertTriangle, ExternalLink, Sparkles } from 'lucide-react';
import { getRuntimeConfig, isLocalDevHost } from '../config/appConfig';
import { generateDeviceFingerprint, verifyLicenseKey } from '../services/licenseService';
import type { LicenseSession } from '../types/project';

interface LicenseGateProps {
  onAuthenticated: (session: LicenseSession) => void;
}

export const LicenseGate: React.FC<LicenseGateProps> = ({ onAuthenticated }) => {
  const cfg = getRuntimeConfig();
  const [licenseKey, setLicenseKey] = useState('');
  const [deviceShortId, setDeviceShortId] = useState('...');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLockedOtherDevice, setIsLockedOtherDevice] = useState(false);

  useEffect(() => {
    generateDeviceFingerprint().then(({ hash }) => {
      setDeviceShortId(hash.slice(0, 10).toUpperCase());
    });
  }, []);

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
    <div className="min-h-screen bg-[#090d16] text-slate-100 flex items-center justify-center p-4 relative overflow-hidden">
      {/* Decorative glow */}
      <div className="pointer-events-none absolute -top-32 -left-24 w-96 h-96 bg-amber-500/15 rounded-full blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -right-24 w-96 h-96 bg-pink-500/15 rounded-full blur-3xl" />

      <div className="w-full max-w-md bg-slate-900/90 border border-slate-800 rounded-3xl p-7 shadow-2xl relative z-10 backdrop-blur-md">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-400 to-pink-500 flex items-center justify-center shadow-lg shadow-amber-500/20">
            <Sparkles className="w-6 h-6 text-slate-950" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white">
              {cfg.brandName}
            </h1>
            <p className="text-xs text-slate-400">
              AI Kawaii Drawing Shorts Studio • v{cfg.version}
            </p>
          </div>
        </div>

        <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 mb-5 flex items-start gap-3">
          <Lock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-slate-300 leading-relaxed">
            <span className="font-semibold text-white">Proteksi Browser Lock Aktif.</span>{' '}
            Setiap kode lisensi akan terkunci otomatis pada 1 browser/perangkat Anda saat
            aktivasi pertama.
            <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 font-mono text-[11px] text-amber-300">
              <ShieldCheck className="w-3.5 h-3.5" />
              ID Browser: {deviceShortId}
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="license-input"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2"
            >
              Kode Lisensi Pembeli
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="license-input"
                type="text"
                value={licenseKey}
                onChange={(e) => setLicenseKey(e.target.value)}
                placeholder="Contoh: RMK-XXXX-2026"
                autoComplete="off"
                className="w-full pl-10 pr-4 py-3.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20 outline-none text-sm font-mono uppercase tracking-wider text-white placeholder:text-slate-600 transition"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3.5 text-xs text-red-200 space-y-2">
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
                  Hubungi Admin untuk Reset Device
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !licenseKey.trim()}
            className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-amber-400 to-pink-500 hover:from-amber-300 hover:to-pink-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-extrabold text-sm shadow-lg shadow-amber-500/20 transition cursor-pointer"
          >
            {loading ? 'Memverifikasi Lisensi...' : 'Aktifkan & Masuk Studio'}
          </button>
        </form>

        {isLocalDevHost() && (
          <div className="mt-5 pt-4 border-t border-slate-800/80 text-center">
            <button
              type="button"
              onClick={() => setLicenseKey('DEV-LOCAL')}
              className="text-[11px] text-slate-400 hover:text-amber-300 transition cursor-pointer"
            >
              Mode Localhost terdeteksi — klik untuk isi kode uji coba{' '}
              <span className="font-mono text-amber-400">DEV-LOCAL</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
