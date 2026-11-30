import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Sparkles } from 'lucide-react';
import { APP_CONFIG } from './config/appConfig';
import { LicenseGate } from './components/LicenseGate';
import { StudioHeader } from './components/StudioHeader';
import { PromptInputBar } from './components/PromptInputBar';
import { GenerationStepper } from './components/GenerationStepper';
import { ShortsPreviewPlayer } from './components/ShortsPreviewPlayer';
import { QuickFixPanel } from './components/QuickFixPanel';
import { ExportKitPanel } from './components/ExportKitPanel';
import {
  clearSession,
  generateDeviceFingerprint,
  loadSavedSession,
} from './services/licenseService';
import { getActiveGeminiApiKey, setLocalDevGeminiApiKey } from './services/geminiClient';
import {
  buildDemoScriptPlan,
  buildFullNarrationText,
  CTA_FALLBACK_LINES,
  generateShortsScript,
  getNextCtaStyle,
  regenerateVectorBlueprint,
} from './services/scriptGenerator';
import {
  generateAiVideoFrame,
  generateProceduralVideoFrame,
} from './services/frameGenerator';
import {
  computeSqueakyPlaybackRate,
  generateGeminiSqueakyTts,
  generateOfflineDemoPcm,
  renderMasterSqueakyMix,
} from './services/audioEngine';
import { compileVectorBlueprint } from './engine/vectorDrawingEngine';
import { buildVideoTimeline } from './engine/timelineBuilder';
import {
  exportPureMp4,
  triggerBlobDownload,
  type Mp4ExportProgress,
  type Mp4ExportResult,
} from './engine/mp4Exporter';
import type {
  AudioMixResult,
  FrameThemeId,
  GeneratedVideoFrame,
  GenerationProgress,
  LicenseSession,
  ShortsScriptPlan,
  VideoTimeline,
} from './types/project';

export const App: React.FC = () => {
  const [session, setSession] = useState<LicenseSession | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);

  // Local dev settings (hidden on Gemini Canvas production)
  const [devApiKey, setDevApiKey] = useState<string>(() => getActiveGeminiApiKey());
  const [showDevPanel, setShowDevPanel] = useState(false);

  // Main creation state
  const [promptInput, setPromptInput] = useState('cute chubby cat');
  const [progress, setProgress] = useState<GenerationProgress>({
    stage: 'idle',
    message: '',
    percent: 0,
  });
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [script, setScript] = useState<ShortsScriptPlan | null>(null);
  const [frameTheme, setFrameTheme] = useState<FrameThemeId>('cozy_desk');
  const [videoFrame, setVideoFrame] = useState<GeneratedVideoFrame | null>(null);
  const [timeline, setTimeline] = useState<VideoTimeline | null>(null);
  const [audioMix, setAudioMix] = useState<AudioMixResult | null>(null);

  const [isGeneratingVideoFrame, setIsGeneratingVideoFrame] = useState(false);
  const [isRegeneratingDrawing, setIsRegeneratingDrawing] = useState(false);

  // Audio controls
  const [squeakyPitch, setSqueakyPitch] = useState<number>(APP_CONFIG.tts.defaultSqueakyPitch);
  const [sfxEnabled, setSfxEnabled] = useState<boolean>(true);
  const [isRegeneratingVoice, setIsRegeneratingVoice] = useState(false);

  // MP4 Export state
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<Mp4ExportProgress | null>(null);
  const [lastExport, setLastExport] = useState<Mp4ExportResult | null>(null);

  // Compile programmatic vector blueprint deterministically whenever script.blueprint updates
  const compiledDrawing = useMemo(
    () => (script ? compileVectorBlueprint(script.blueprint) : null),
    [script]
  );

  useEffect(() => {
    const saved = loadSavedSession();
    if (!saved) {
      setCheckingSession(false);
      return;
    }
    generateDeviceFingerprint()
      .then(({ hash }) => {
        if (saved.deviceHash === hash) {
          setSession(saved);
        } else {
          clearSession();
        }
      })
      .finally(() => setCheckingSession(false));
  }, []);

  const handleDevApiKeyChange = (val: string) => {
    setDevApiKey(val);
    setLocalDevGeminiApiKey(val);
  };

  const handleLogout = () => {
    clearSession();
    setSession(null);
  };

  const rebuildMixAndTimeline = async (
    currentScript: ShortsScriptPlan,
    rawPcm: Float32Array,
    rawSampleRate: number,
    pitch: number,
    withSfx: boolean
  ) => {
    const rawDurationSec = rawPcm.length / rawSampleRate;
    const { playbackRate, targetDurationSec } = computeSqueakyPlaybackRate(
      rawDurationSec,
      pitch
    );
    const nextTimeline = buildVideoTimeline(currentScript, targetDurationSec);
    const nextAudio = await renderMasterSqueakyMix(rawPcm, rawSampleRate, nextTimeline.segments, {
      squeakyPitch: pitch,
      sfxEnabled: withSfx,
      targetDurationSec: nextTimeline.totalDurationSec,
      playbackRate,
    });
    setTimeline(nextTimeline);
    setAudioMix(nextAudio);
  };

  const handleGenerateAll = async () => {
    setErrorBanner(null);
    setLastExport(null);

    try {
      setProgress({
        stage: 'scripting',
        message: 'Gemini Text sedang menyusun script US + blueprint gambar vektor 5-step...',
        percent: 16,
      });

      const nextScript = await generateShortsScript(promptInput);
      setScript(nextScript);

      setProgress({
        stage: 'frames',
        message: 'Gemini Image sedang men-generate bingkai video 9:16 sesuai tema...',
        percent: 48,
      });

      const nextFrame = await generateAiVideoFrame(nextScript.englishSubject, frameTheme);
      setVideoFrame(nextFrame);

      setProgress({
        stage: 'audio',
        message: 'Gemini TTS sedang membuat suara Squeaky + SFX transisi (tanpa BGM)...',
        percent: 78,
      });

      const fullNarration = buildFullNarrationText(nextScript);
      const { pcmSamples, sampleRate } = await generateGeminiSqueakyTts(fullNarration);

      setProgress({
        stage: 'audio',
        message: 'Menyinkronkan durasi 10–15 detik & karaoke captions...',
        percent: 94,
      });

      await rebuildMixAndTimeline(nextScript, pcmSamples, sampleRate, squeakyPitch, sfxEnabled);

      setProgress({
        stage: 'ready',
        message: 'Video Shorts siap dipreview & di-export ke MP4 murni!',
        percent: 100,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Terjadi kesalahan saat generate.';
      setErrorBanner(msg);
      setProgress({ stage: 'error', message: msg, percent: 0 });
    }
  };

  const handleRunOfflineDemo = async () => {
    setErrorBanner(null);
    setLastExport(null);
    try {
      setProgress({
        stage: 'scripting',
        message: 'Menyusun blueprint gambar programatik 5-step (Demo Offline)...',
        percent: 35,
      });
      const demoScript = buildDemoScriptPlan(promptInput);
      setScript(demoScript);

      setProgress({
        stage: 'frames',
        message: 'Membuat bingkai video 9:16 tema terpilih...',
        percent: 65,
      });
      const demoFrame = generateProceduralVideoFrame(frameTheme);
      setVideoFrame(demoFrame);

      setProgress({
        stage: 'audio',
        message: 'Menyusun SFX goresan pensil + pop + sparkle (tanpa BGM)...',
        percent: 88,
      });
      const demoPcm = generateOfflineDemoPcm(14.6, 24000);
      await rebuildMixAndTimeline(demoScript, demoPcm, 24000, squeakyPitch, sfxEnabled);

      setProgress({
        stage: 'ready',
        message: 'Demo siap diuji!',
        percent: 100,
      });
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : String(err));
      setProgress({ stage: 'error', message: 'Gagal menjalankan demo offline.', percent: 0 });
    }
  };

  const handleSelectFrameTheme = (nextTheme: FrameThemeId) => {
    setFrameTheme(nextTheme);
    setVideoFrame(generateProceduralVideoFrame(nextTheme));
  };

  const handleGenerateAiVideoFrame = async () => {
    if (!script) return;
    setIsGeneratingVideoFrame(true);
    setErrorBanner(null);
    try {
      const nextFrame = await generateAiVideoFrame(script.englishSubject, frameTheme);
      setVideoFrame(nextFrame);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Gagal membuat bingkai video AI.');
    } finally {
      setIsGeneratingVideoFrame(false);
    }
  };

  const handleRegenerateDrawingBlueprint = async () => {
    if (!script) return;
    setIsRegeneratingDrawing(true);
    setErrorBanner(null);
    try {
      const nextBlueprint = await regenerateVectorBlueprint(script);
      setScript({ ...script, blueprint: nextBlueprint });
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Gagal menyusun ulang desain gambar programatik.'
      );
    } finally {
      setIsRegeneratingDrawing(false);
    }
  };

  const handlePitchChange = async (newPitch: number) => {
    setSqueakyPitch(newPitch);
    if (script && audioMix) {
      await rebuildMixAndTimeline(
        script,
        audioMix.rawPcmSamples,
        audioMix.rawSampleRate,
        newPitch,
        sfxEnabled
      );
    }
  };

  const handleToggleSfx = async (enabled: boolean) => {
    setSfxEnabled(enabled);
    if (script && audioMix) {
      await rebuildMixAndTimeline(
        script,
        audioMix.rawPcmSamples,
        audioMix.rawSampleRate,
        squeakyPitch,
        enabled
      );
    }
  };

  const handleUpdateScript = (updated: ShortsScriptPlan) => {
    setScript(updated);
    if (timeline) {
      setTimeline(buildVideoTimeline(updated, timeline.totalDurationSec));
    }
  };

  const handleShuffleCta = () => {
    if (!script) return;
    const nextStyle = getNextCtaStyle(script.ctaStyle);
    const preset = CTA_FALLBACK_LINES[nextStyle];
    const updated: ShortsScriptPlan = {
      ...script,
      ctaStyle: nextStyle,
      ctaLine: preset.line,
      ctaBannerText: preset.banner,
    };
    handleUpdateScript(updated);
  };

  const handleRegenerateVoice = async () => {
    if (!script) return;
    setIsRegeneratingVoice(true);
    setErrorBanner(null);
    try {
      const fullNarration = buildFullNarrationText(script);
      const { pcmSamples, sampleRate } = await generateGeminiSqueakyTts(fullNarration);
      await rebuildMixAndTimeline(script, pcmSamples, sampleRate, squeakyPitch, sfxEnabled);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Gagal membuat ulang suara TTS.');
    } finally {
      setIsRegeneratingVoice(false);
    }
  };

  const handleExportMp4 = async () => {
    if (!script || !timeline || !audioMix || !compiledDrawing) return;
    setIsExporting(true);
    setErrorBanner(null);
    setExportProgress({
      phase: 'preparing',
      percent: 2,
      label: 'Memulai encoder MP4...',
    });

    try {
      const res = await exportPureMp4(
        script,
        timeline,
        compiledDrawing,
        videoFrame?.dataUrl ?? null,
        audioMix.mixedBuffer,
        (p) => setExportProgress(p)
      );
      setLastExport(res);
      triggerBlobDownload(res.blob, res.filename);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Gagal merender video MP4.');
    } finally {
      setIsExporting(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[#090d16] flex items-center justify-center text-slate-400 text-sm">
        Memeriksa status lisensi browser...
      </div>
    );
  }

  if (!session) {
    return <LicenseGate onAuthenticated={setSession} />;
  }

  const isBusy =
    progress.stage === 'scripting' ||
    progress.stage === 'frames' ||
    progress.stage === 'audio' ||
    isExporting;

  const hasResult = Boolean(script && compiledDrawing && timeline && audioMix);

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100 pb-16">
      <StudioHeader
        session={session}
        onLogout={handleLogout}
        devApiKey={devApiKey}
        onDevApiKeyChange={handleDevApiKeyChange}
        showDevPanel={showDevPanel}
        onToggleDevPanel={() => setShowDevPanel((v) => !v)}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        <PromptInputBar
          value={promptInput}
          onChange={setPromptInput}
          onGenerate={handleGenerateAll}
          onRunOfflineDemo={handleRunOfflineDemo}
          isBusy={isBusy}
        />

        {errorBanner && (
          <div className="rounded-2xl bg-red-500/10 border border-red-500/30 p-4 flex items-start gap-3 text-sm text-red-200">
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-red-300 mb-0.5">Terjadi Kendala</div>
              <div className="text-xs leading-relaxed">{errorBanner}</div>
            </div>
          </div>
        )}

        <GenerationStepper progress={progress} />

        {hasResult && script && compiledDrawing && timeline && audioMix ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left column: 9:16 Live Preview */}
            <div className="lg:col-span-4 lg:sticky lg:top-24">
              <ShortsPreviewPlayer
                script={script}
                compiledDrawing={compiledDrawing}
                videoFrame={videoFrame}
                timeline={timeline}
                audioMix={audioMix}
              />
            </div>

            {/* Right column: Export & Upload Kit + AI Bingkai + 5-Step Programmatic Drawing */}
            <div className="lg:col-span-8 space-y-6">
              <ExportKitPanel
                script={script}
                onExportMp4={handleExportMp4}
                exportProgress={exportProgress}
                lastExport={lastExport}
                isExporting={isExporting}
              />

              <QuickFixPanel
                script={script}
                compiledDrawing={compiledDrawing}
                videoFrame={videoFrame}
                frameTheme={frameTheme}
                onSelectFrameTheme={handleSelectFrameTheme}
                onGenerateAiVideoFrame={handleGenerateAiVideoFrame}
                isGeneratingVideoFrame={isGeneratingVideoFrame}
                onRegenerateDrawingBlueprint={handleRegenerateDrawingBlueprint}
                isRegeneratingDrawing={isRegeneratingDrawing}
                squeakyPitch={squeakyPitch}
                sfxEnabled={sfxEnabled}
                onSqueakyPitchChange={handlePitchChange}
                onToggleSfx={handleToggleSfx}
                onUpdateScript={handleUpdateScript}
                onShuffleCta={handleShuffleCta}
                onRegenerateVoice={handleRegenerateVoice}
                isRegeneratingVoice={isRegeneratingVoice}
                isBusy={isBusy}
              />
            </div>
          </div>
        ) : (
          progress.stage === 'idle' && (
            <div className="rounded-3xl border border-dashed border-slate-800 bg-slate-900/30 p-10 text-center space-y-3">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400/10 border border-amber-400/25 flex items-center justify-center">
                <Sparkles className="w-7 h-7 text-amber-400" />
              </div>
              <h2 className="text-lg font-bold text-white">
                Siap Bikin YouTube Shorts Tutorial Menggambar Programatik!
              </h2>
              <p className="text-sm text-slate-400 max-w-xl mx-auto">
                Ketik objek apa pun di atas, lalu klik{' '}
                <strong className="text-amber-300">Generate Shorts</strong>. Gemini Text menyusun
                <b> gambar vektor 5-step presisi</b> (dari lingkaran dasar → wajah → warna), Gemini
                Image membuat <b>bingkai video 9:16</b>, dan Gemini TTS membuat suara{' '}
                <i>squeaky</i> + SFX — siap export ke <b>MP4 Murni 1080×1920</b>.
              </p>
            </div>
          )
        )}
      </main>
    </div>
  );
};

export default App;
