import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { APP_CONFIG } from './config/appConfig';
import { LicenseGate } from './components/LicenseGate';
import { StudioHeader } from './components/StudioHeader';
import { PromptInputBar } from './components/PromptInputBar';
import { GenerationStepper } from './components/GenerationStepper';
import { ShortsPreviewPlayer } from './components/ShortsPreviewPlayer';
import { ExportKitPanel } from './components/ExportKitPanel';
import {
  clearSession,
  generateDeviceFingerprint,
  loadSavedSession,
} from './services/licenseService';
import {
  buildFullNarrationText,
  buildTutorialPlanFromVerifiedDrawing,
} from './services/scriptGenerator';
import { generateVerifiedMasterDrawing } from './services/drawingVerifier';
import { FRAME_THEMES, generateAiVideoFrame } from './services/frameGenerator';
import {
  computeSqueakyPlaybackRate,
  generateGeminiSqueakyTts,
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
  GeneratedVideoFrame,
  GenerationProgress,
  LicenseSession,
  ShortsScriptPlan,
  VideoTimeline,
} from './types/project';

export const App: React.FC = () => {
  const [session, setSession] = useState<LicenseSession | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);

  const [promptInput, setPromptInput] = useState('');
  const [progress, setProgress] = useState<GenerationProgress>({
    stage: 'idle',
    message: '',
    percent: 0,
  });
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [script, setScript] = useState<ShortsScriptPlan | null>(null);
  const [videoFrame, setVideoFrame] = useState<GeneratedVideoFrame | null>(null);
  const [timeline, setTimeline] = useState<VideoTimeline | null>(null);
  const [audioMix, setAudioMix] = useState<AudioMixResult | null>(null);

  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<Mp4ExportProgress | null>(null);
  const [lastExport, setLastExport] = useState<Mp4ExportResult | null>(null);

  // Auto-rotate 9:16 frame themes automatically across generations
  const themeCounterRef = useRef(0);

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

  const handleLogout = () => {
    clearSession();
    setSession(null);
  };

  const handleGenerateAll = async () => {
    setErrorBanner(null);
    setLastExport(null);

    const nextTheme = FRAME_THEMES[themeCounterRef.current % FRAME_THEMES.length].id;
    themeCounterRef.current += 1;

    try {
      // Phase 1: Generate finished master drawing first -> Verify likeness with Gemini Vision -> Auto-repair if needed
      const verified = await generateVerifiedMasterDrawing(promptInput, {
        maxRounds: 3,
        minPassScore: 7,
        onStatus: (message, percent) => {
          setProgress({ stage: 'scripting', message, percent });
        },
      });

      // Phase 2: Only after likeness is verified -> build synced 5-step narration, varied CTA & YT metadata
      setProgress({
        stage: 'scripting',
        message: 'Menyusun step-by-step & narasi...',
        percent: 58,
      });

      const nextScript = await buildTutorialPlanFromVerifiedDrawing(
        promptInput,
        verified.englishSubject,
        verified.blueprint,
        verified.finalPngBase64
      );
      setScript(nextScript);

      // Phase 3: Generate 9:16 video frame (bingkai) via Gemini Image
      setProgress({
        stage: 'frames',
        message: 'Membuat bingkai video...',
        percent: 74,
      });

      const nextFrame = await generateAiVideoFrame(nextScript.englishSubject, nextTheme);
      setVideoFrame(nextFrame);

      // Phase 4: Generate Squeaky TTS + SFX (no BGM) & sync 10-15s timeline
      setProgress({
        stage: 'audio',
        message: 'Membuat suara & sinkronisasi video...',
        percent: 88,
      });

      const fullNarration = buildFullNarrationText(nextScript);
      const { pcmSamples, sampleRate } = await generateGeminiSqueakyTts(fullNarration);
      const rawDurationSec = pcmSamples.length / sampleRate;
      const { playbackRate, targetDurationSec } = computeSqueakyPlaybackRate(
        rawDurationSec,
        APP_CONFIG.tts.defaultSqueakyPitch
      );
      const nextTimeline = buildVideoTimeline(nextScript, targetDurationSec);
      const nextAudio = await renderMasterSqueakyMix(
        pcmSamples,
        sampleRate,
        nextTimeline.segments,
        {
          squeakyPitch: APP_CONFIG.tts.defaultSqueakyPitch,
          sfxEnabled: true,
          targetDurationSec: nextTimeline.totalDurationSec,
          playbackRate,
        }
      );

      setTimeline(nextTimeline);
      setAudioMix(nextAudio);
      setProgress({ stage: 'ready', message: '', percent: 100 });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Terjadi kesalahan saat generate.';
      setErrorBanner(msg);
      setProgress({ stage: 'error', message: msg, percent: 0 });
    }
  };

  const handleExportMp4 = async () => {
    if (!script || !timeline || !audioMix || !compiledDrawing) return;
    setIsExporting(true);
    setErrorBanner(null);
    setExportProgress({ phase: 'preparing', percent: 4, label: 'Menyiapkan...' });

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
      setErrorBanner(err instanceof Error ? err.message : 'Gagal merender MP4.');
    } finally {
      setIsExporting(false);
    }
  };

  if (checkingSession) {
    return <div className="min-h-screen bg-[#090d16]" />;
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
      <StudioHeader session={session} onLogout={handleLogout} />

      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-8 space-y-6">
        <PromptInputBar
          value={promptInput}
          onChange={setPromptInput}
          onGenerate={handleGenerateAll}
          isBusy={isBusy}
        />

        {errorBanner && (
          <div className="rounded-2xl bg-red-500/10 border border-red-500/30 p-3.5 flex items-center gap-2.5 text-xs text-red-200">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{errorBanner}</span>
          </div>
        )}

        <GenerationStepper progress={progress} />

        {hasResult && script && compiledDrawing && timeline && audioMix && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            <div className="md:col-span-5">
              <ShortsPreviewPlayer
                script={script}
                compiledDrawing={compiledDrawing}
                videoFrame={videoFrame}
                timeline={timeline}
                audioMix={audioMix}
              />
            </div>

            <div className="md:col-span-7">
              <ExportKitPanel
                script={script}
                onExportMp4={handleExportMp4}
                exportProgress={exportProgress}
                lastExport={lastExport}
                isExporting={isExporting}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default App;
