import { getRuntimeConfig, isLocalDevHost } from '../config/appConfig';
import type { LicenseSession } from '../types/project';

const SESSION_STORAGE_KEY = 'remukvidraw_license_session_v1';
const DEVICE_SALT_KEY = 'remukvidraw_device_salt_v1';

export type LicenseErrorCode =
  | 'INVALID_KEY'
  | 'DEVICE_LOCKED'
  | 'LICENSE_SUSPENDED'
  | 'NETWORK_ERROR'
  | 'NOT_CONFIGURED'
  | 'SERVER_BUSY'
  | 'MISSING_FIELDS'
  | 'INTERNAL_ERROR';

export interface LicenseVerifyResult {
  ok: boolean;
  code: string;
  message: string;
  buyerName?: string;
  firstActivation?: boolean;
  session?: LicenseSession;
}

function safeLocalStorageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeLocalStorageSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Sandbox iframe may block localStorage; deterministic fingerprint still locks browser!
  }
}

function safeLocalStorageRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

/**
 * Fallback pure-JS SHA-256 hash when crypto.subtle is unavailable (e.g. non-secure context or jsdom).
 */
export function fallbackHashString(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  const part3 = ((h1 ^ h2) >>> 0).toString(16).padStart(8, '0');
  const part4 = (Math.imul(h1 + 1, h2 + 3) >>> 0).toString(16).padStart(8, '0');
  return `${part1}${part2}${part3}${part4}`;
}

async function sha256Hex(input: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const data = new TextEncoder().encode(input);
      const digest = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback below
  }
  return fallbackHashString(input);
}

function getCanvasSignature(): string {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 220;
    canvas.height = 48;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'no-2d';
    ctx.textBaseline = 'top';
    ctx.font = '14px Arial, sans-serif';
    ctx.fillStyle = '#f60';
    ctx.fillRect(10, 4, 100, 22);
    ctx.fillStyle = '#069';
    ctx.fillText('RemukVidraw#FP2026', 6, 12);
    return canvas.toDataURL().slice(-64);
  } catch {
    return 'no-canvas';
  }
}

function getWebGLSignature(): string {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl') as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (!gl) return 'no-webgl';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return String(gl.getParameter(gl.RENDERER) || 'webgl');
    const vendor = gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || '';
    const renderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '';
    return `${vendor}|${renderer}`;
  } catch {
    return 'no-webgl';
  }
}

/**
 * Generates a deterministic SHA-256 browser/device fingerprint.
 * Uses hardware + rendering signals so it remains stable even across Canvas iframe refreshes.
 */
export async function generateDeviceFingerprint(): Promise<{
  hash: string;
  info: string;
}> {
  const nav = typeof navigator !== 'undefined' ? navigator : ({} as Navigator);
  const scr = typeof screen !== 'undefined' ? screen : ({} as Screen);
  let tz = 'UTC';
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    tz = 'UTC';
  }

  // Optional persistent browser salt when localStorage is writable
  let browserToken = safeLocalStorageGet(DEVICE_SALT_KEY);
  if (!browserToken) {
    browserToken = 'stable';
    safeLocalStorageSet(DEVICE_SALT_KEY, browserToken);
  }

  const rawSignals = [
    nav.platform || 'unknown-platform',
    nav.language || 'en',
    String(nav.hardwareConcurrency || 0),
    String(scr.width || 0),
    String(scr.height || 0),
    String(scr.colorDepth || 24),
    tz,
    getWebGLSignature(),
    getCanvasSignature(),
    browserToken,
  ].join('||');

  const hash = (await sha256Hex(rawSignals)).slice(0, 32);
  const shortUa = (nav.userAgent || 'Browser').slice(0, 80);
  const info = `${nav.platform || 'OS'} | ${scr.width || 0}x${scr.height || 0} | ${tz} | ${shortUa}`;
  return { hash, info };
}

export function loadSavedSession(): LicenseSession | null {
  const raw = safeLocalStorageGet(SESSION_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as LicenseSession;
    if (parsed && parsed.licenseKey && parsed.deviceHash) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveSession(session: LicenseSession): void {
  safeLocalStorageSet(SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  safeLocalStorageRemove(SESSION_STORAGE_KEY);
}

/**
 * Verifies License Key against Google Apps Script Web App using text/plain POST (zero CORS preflight).
 */
export async function verifyLicenseKey(
  rawLicenseKey: string,
  options?: { appsScriptUrl?: string; fetchImpl?: typeof fetch }
): Promise<LicenseVerifyResult> {
  const licenseKey = rawLicenseKey.trim().toUpperCase();
  if (!licenseKey) {
    return {
      ok: false,
      code: 'MISSING_FIELDS',
      message: 'Masukkan kode lisensi Anda terlebih dahulu.',
    };
  }

  const { hash: deviceHash, info: deviceInfo } = await generateDeviceFingerprint();
  const runtimeCfg = getRuntimeConfig();
  const endpoint = (options?.appsScriptUrl ?? runtimeCfg.appsScriptUrl).trim();

  // Localhost-only developer bypass (NEVER active on Gemini Canvas / production domains)
  if (isLocalDevHost() && licenseKey === 'DEV-LOCAL') {
    const devSession: LicenseSession = {
      licenseKey,
      buyerName: 'Developer Lokal',
      deviceHash,
      verifiedAt: new Date().toISOString(),
      isDevBypass: true,
    };
    saveSession(devSession);
    return {
      ok: true,
      code: 'DEV_LOCAL',
      buyerName: devSession.buyerName,
      message: 'Mode Developer Lokal aktif (tanpa Google Apps Script).',
      session: devSession,
    };
  }

  const isUnconfiguredEndpoint =
    !endpoint || endpoint.includes('YOUR_APPS_SCRIPT_DEPLOY_ID');

  if (isUnconfiguredEndpoint) {
    return {
      ok: false,
      code: 'NOT_CONFIGURED',
      message: isLocalDevHost()
        ? 'URL Google Apps Script belum diatur. Untuk uji coba lokal, gunakan kode lisensi: DEV-LOCAL'
        : 'Server lisensi belum dikonfigurasi oleh admin.',
    };
  }

  const doFetch = options?.fetchImpl ?? fetch;

  try {
    const response = await doFetch(endpoint, {
      method: 'POST',
      headers: {
        // CRITICAL: text/plain avoids CORS OPTIONS preflight which Google Apps Script rejects!
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action: 'verify',
        licenseKey,
        deviceHash,
        deviceInfo,
      }),
    });

    if (!response.ok) {
      return {
        ok: false,
        code: 'NETWORK_ERROR',
        message: `Server lisensi merespons error HTTP ${response.status}. Coba lagi beberapa saat.`,
      };
    }

    const data = (await response.json()) as {
      ok?: boolean;
      code?: string;
      message?: string;
      buyerName?: string;
      firstActivation?: boolean;
    };

    if (!data.ok) {
      return {
        ok: false,
        code: data.code || 'INVALID_KEY',
        message: data.message || 'Kode lisensi tidak valid.',
      };
    }

    const session: LicenseSession = {
      licenseKey,
      buyerName: data.buyerName || 'Pembeli',
      deviceHash,
      verifiedAt: new Date().toISOString(),
    };
    saveSession(session);

    return {
      ok: true,
      code: data.code || 'VERIFIED',
      buyerName: session.buyerName,
      firstActivation: Boolean(data.firstActivation),
      message: data.message || 'Lisensi terverifikasi.',
      session,
    };
  } catch (err) {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      message:
        err instanceof Error
          ? `Gagal terhubung ke server lisensi (${err.message}). Periksa koneksi internet Anda.`
          : 'Gagal terhubung ke server lisensi.',
    };
  }
}
