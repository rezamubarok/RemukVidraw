import { APP_CONFIG, getRuntimeConfig, isLocalDevHost } from '../config/appConfig';

const DEV_API_KEY_STORAGE = 'remukvidraw_dev_gemini_key';

export function getActiveGeminiApiKey(): string {
  const cfg = getRuntimeConfig();
  if (cfg.devApiKey) return cfg.devApiKey.trim();
  if (isLocalDevHost()) {
    try {
      return (window.sessionStorage.getItem(DEV_API_KEY_STORAGE) || '').trim();
    } catch {
      return '';
    }
  }
  // Inside Gemini Canvas, empty apiKey "" is auto-injected by Canvas runtime proxy!
  return '';
}

export function setLocalDevGeminiApiKey(key: string): void {
  try {
    if (key.trim()) {
      window.sessionStorage.setItem(DEV_API_KEY_STORAGE, key.trim());
    } else {
      window.sessionStorage.removeItem(DEV_API_KEY_STORAGE);
    }
  } catch {
    // Ignore storage restriction
  }
}

export function isCanvasAuthEnvironment(): boolean {
  return !isLocalDevHost();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface GeminiPart {
  text?: string;
  inlineData?: {
    mimeType: string;
    data: string;
  };
}

export interface GeminiGenerateResponse {
  candidates?: Array<{
    content?: {
      parts?: GeminiPart[];
    };
    finishReason?: string;
  }>;
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

/**
 * Calls Gemini generateContent with automatic model fallback and exponential backoff retries.
 */
export async function callGeminiGenerateContent(
  models: readonly string[],
  body: Record<string, unknown>,
  options?: { maxRetries?: number; fetchImpl?: typeof fetch; apiKey?: string }
): Promise<{ data: GeminiGenerateResponse; modelUsed: string }> {
  const apiKey = options?.apiKey ?? getActiveGeminiApiKey();
  const doFetch = options?.fetchImpl ?? fetch;
  const maxRetries = options?.maxRetries ?? 3;

  let lastError: Error | null = null;

  for (const model of models) {
    const url = `${APP_CONFIG.geminiBaseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const res = await doFetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });

        if (res.ok) {
          const json = (await res.json()) as GeminiGenerateResponse;
          return { data: json, modelUsed: model };
        }

        const errText = await res.text().catch(() => '');
        // Model not found / unsupported -> try next model immediately
        if (res.status === 404) {
          lastError = new Error(`Model ${model} tidak tersedia (404).`);
          break;
        }

        // Transient rate limit or server error -> exponential backoff
        if ((res.status === 429 || res.status >= 500) && attempt < maxRetries) {
          const delayMs = 900 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
          await sleep(delayMs);
          continue;
        }

        if (res.status === 401 || res.status === 403) {
          throw new Error(
            isLocalDevHost() && !apiKey
              ? 'Di mode lokal (localhost), masukkan Gemini API Key sementara di Pengaturan Dev, atau jalankan lewat Gemini Canvas.'
              : `Akses Gemini AI ditolak (HTTP ${res.status}). Pastikan tool dibuka melalui Gemini Canvas.`
          );
        }

        lastError = new Error(`Gemini API HTTP ${res.status}: ${errText.slice(0, 180)}`);
        break;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        if (attempt < maxRetries && !lastError.message.includes('Akses Gemini AI ditolak')) {
          await sleep(800 * Math.pow(2, attempt));
          continue;
        }
        break;
      }
    }
  }

  throw lastError || new Error('Gagal menghubungi Gemini AI setelah beberapa percobaan.');
}

/**
 * Fallback image generation via Imagen 3 (`:predict`) when Gemini Image Editing is unavailable.
 */
export async function callImagenPredict(
  prompt: string,
  options?: { aspectRatio?: string; fetchImpl?: typeof fetch; apiKey?: string }
): Promise<{ base64: string; mimeType: string }> {
  const apiKey = options?.apiKey ?? getActiveGeminiApiKey();
  const doFetch = options?.fetchImpl ?? fetch;
  const model = APP_CONFIG.models.imagenFallback;
  const url = `${APP_CONFIG.geminiBaseUrl}/models/${encodeURIComponent(model)}:predict?key=${encodeURIComponent(apiKey)}`;

  const res = await doFetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      instances: [{ prompt }],
      parameters: {
        sampleCount: 1,
        aspectRatio: options?.aspectRatio ?? '9:16',
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Imagen fallback gagal (HTTP ${res.status}): ${errText.slice(0, 160)}`);
  }

  const json = (await res.json()) as {
    predictions?: Array<{ bytesBase64Encoded?: string; mimeType?: string }>;
  };
  const pred = json.predictions?.[0];
  if (!pred?.bytesBase64Encoded) {
    throw new Error('Imagen tidak mengembalikan data gambar.');
  }
  return {
    base64: pred.bytesBase64Encoded,
    mimeType: pred.mimeType || 'image/png',
  };
}
