import React from 'react';
import { Wand2 } from 'lucide-react';

interface PromptInputBarProps {
  value: string;
  onChange: (val: string) => void;
  onGenerate: () => void;
  isBusy: boolean;
}

export const PromptInputBar: React.FC<PromptInputBarProps> = ({
  value,
  onChange,
  onGenerate,
  isBusy,
}) => {
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim() || isBusy) return;
    onGenerate();
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={isBusy}
        placeholder="Mau gambar apa? (contoh: kucing lucu, baby dragon, boba)"
        className="flex-1 px-5 py-4 rounded-2xl bg-slate-900 border border-slate-800 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20 outline-none text-base text-white placeholder:text-slate-500 transition disabled:opacity-60"
      />
      <button
        type="submit"
        disabled={isBusy || !value.trim()}
        className="px-7 py-4 rounded-2xl bg-gradient-to-r from-amber-400 via-orange-400 to-pink-500 hover:from-amber-300 hover:to-pink-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 transition shrink-0 cursor-pointer"
      >
        <Wand2 className="w-5 h-5" />
        {isBusy ? 'Memproses...' : 'Generate'}
      </button>
    </form>
  );
};
