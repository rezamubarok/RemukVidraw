export interface RemukRuntimeConfig {
  version: string;
  brandName: string;
  appsScriptUrl: string;
  adminContactUrl: string;
  bundleBaseUrl: string;
  devApiKey?: string;
}

declare global {
  interface Window {
    __REMUK_CONFIG__?: Partial<RemukRuntimeConfig>;
    RemukVidrawMount?: (container?: HTMLElement | null) => void;
  }
}

export const APP_CONFIG = {
  brandName: 'RemukVidraw',
  version: '1.3.0',
  defaultAppsScriptUrl:
    'https://script.google.com/macros/s/AKfycbzX1XP-Tv6V4Ua74bmiMAhuAHjVE0qy9eEqIWNGTWiNmq3Ka8H0iWk9qwjiYg9JIWwL/exec',
  defaultAdminContactUrl: 'https://wa.me/6281234567890?text=Halo%20Admin%20RemukVidraw%2C%20saya%20butuh%20bantuan%20reset%20device%20lisensi.',
  geminiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  models: {
    text: ['gemini-2.5-flash-preview-09-2025', 'gemini-2.5-flash'],
    imageEdit: ['gemini-2.5-flash-image-preview', 'gemini-2.0-flash-exp-image-generation'],
    imagenFallback: 'imagen-3.0-generate-002',
    tts: ['gemini-2.5-flash-preview-tts'],
  },
  tts: {
    voiceName: 'Puck',
    rawSampleRate: 24000,
    outputSampleRate: 48000,
    defaultSqueakyPitch: 1.22,
    minSqueakyPitch: 1.1,
    maxSqueakyPitch: 1.35,
  },
  video: {
    width: 1080,
    height: 1920,
    fps: 30,
    minDurationSec: 10.0,
    maxDurationSec: 15.0,
    targetBitrate: 6_000_000,
    audioBitrate: 128_000,
  },
  quickIdeas: [
    { label: 'Cute Cat', prompt: 'cute chubby cat' },
    { label: 'Baby Dragon', prompt: 'cute baby dragon' },
    { label: 'Kawaii Boba', prompt: 'smiling kawaii boba tea' },
    { label: 'Happy Frog', prompt: 'happy round frog' },
    { label: 'Cute Ghost', prompt: 'friendly cute little ghost' },
    { label: 'Smiling Pizza', prompt: 'kawaii smiling pizza slice' },
  ],
} as const;

export function getRuntimeConfig(): RemukRuntimeConfig {
  const injected = typeof window !== 'undefined' ? window.__REMUK_CONFIG__ ?? {} : {};
  return {
    version: injected.version || APP_CONFIG.version,
    brandName: injected.brandName || APP_CONFIG.brandName,
    appsScriptUrl: (injected.appsScriptUrl ?? APP_CONFIG.defaultAppsScriptUrl).trim(),
    adminContactUrl: injected.adminContactUrl || APP_CONFIG.defaultAdminContactUrl,
    bundleBaseUrl: injected.bundleBaseUrl || '',
    devApiKey: injected.devApiKey || '',
  };
}

export function isLocalDevHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '';
}
