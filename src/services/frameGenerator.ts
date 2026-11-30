import { APP_CONFIG } from '../config/appConfig';
import type { FrameThemeId, GeneratedVideoFrame } from '../types/project';
import { callGeminiGenerateContent, callImagenPredict } from './geminiClient';

export interface FrameThemeMeta {
  id: FrameThemeId;
  label: string;
  desc: string;
  aiStyleHint: string;
}

export const FRAME_THEMES: readonly FrameThemeMeta[] = [
  {
    id: 'cozy_desk',
    label: 'Meja Gambar Cozy',
    desc: 'Meja kayu pastel hangat + washi tape & pensil warna di pinggir bingkai',
    aiStyleHint:
      'warm cozy pastel wooden artist desk border with tiny pastel crayons, colorful washi tape, cute mini erasers and soft warm daylight strictly along the outer edges',
  },
  {
    id: 'kawaii_stickers',
    label: 'Kawaii Sticker Pop',
    desc: 'Bingkai krem ceria dihiasi stiker kawaii bintang, awan & doodle lucu',
    aiStyleHint:
      'playful creamy pastel scrapbook frame decorated strictly around the outer border edges with adorable kawaii star stickers, heart doodles, colorful confetti dots and cute pastel tape',
  },
  {
    id: 'pastel_clouds',
    label: 'Pastel Clouds',
    desc: 'Bingkai langit pastel lembut dengan awan kapas & bintang berkilau',
    aiStyleHint:
      'dreamy soft cotton-candy pastel sky border with fluffy kawaii white clouds, tiny golden stars, and gentle rainbow ribbons placed strictly along the top and bottom outer margins',
  },
  {
    id: 'mint_studio',
    label: 'Mint Stationery',
    desc: 'Bingkai meja stationery mint & peach modern ala kreator US',
    aiStyleHint:
      'clean aesthetic mint-green and peach pastel stationery desk border with cute binder clips, pastel highlighters, and soft polka dots strictly around the outer edges',
  },
] as const;

function extractImageFromGeminiResponse(data: {
  candidates?: Array<{
    content?: {
      parts?: Array<{ inlineData?: { mimeType?: string; data?: string } }>;
    };
  }>;
}): { base64: string; mimeType: string } | null {
  const parts = data.candidates?.[0]?.content?.parts || [];
  for (const part of parts) {
    if (part.inlineData?.data) {
      return {
        base64: part.inlineData.data,
        mimeType: part.inlineData.mimeType || 'image/png',
      };
    }
  }
  return null;
}

function buildVideoFrameBorderPrompt(subject: string, themeId: FrameThemeId): string {
  const theme = FRAME_THEMES.find((t) => t.id === themeId) || FRAME_THEMES[0];
  return [
    `Create a gorgeous vertical 9:16 aesthetic VIDEO BORDER FRAME / BACKGROUND for a cute kids kawaii drawing tutorial Short about "${subject}".`,
    `Style: ${theme.aiStyleHint}.`,
    `COMPOSITION CRITICAL: Place all decorative border props, cute stickers, and stationery accents STRICTLY along the outer edges (top 14%, bottom 24%, thin left & right borders).`,
    `Keep the large center area (where the white sketchbook paper sits) clean, uncluttered, bright and harmonious.`,
    `STRICT RULES: NO text, NO words, NO letters, NO numbers, NO watermarks, NO logos, NO human hands, NO character faces in the center.`,
  ].join(' ');
}

/**
 * Generates an instant high-craft procedural 1080x1920 decorative video frame/bingkai
 * (used for Offline Demo mode & instant zero-wait fallback if Gemini Image is throttled).
 */
export function generateProceduralVideoFrame(themeId: FrameThemeId): GeneratedVideoFrame {
  const W = APP_CONFIG.video.width;
  const H = APP_CONFIG.video.height;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D tidak tersedia.');

  const palettes: Record<
    FrameThemeId,
    { bg1: string; bg2: string; bg3: string; dot: string; accent1: string; accent2: string; accent3: string }
  > = {
    cozy_desk: {
      bg1: '#FEF3C7',
      bg2: '#FFFBEB',
      bg3: '#FDE68A',
      dot: 'rgba(217, 119, 6, 0.14)',
      accent1: '#FB7185',
      accent2: '#38BDF8',
      accent3: '#34D399',
    },
    kawaii_stickers: {
      bg1: '#FCE7F3',
      bg2: '#FFFDF7',
      bg3: '#FEF08A',
      dot: 'rgba(236, 72, 153, 0.13)',
      accent1: '#F472B6',
      accent2: '#FBBF24',
      accent3: '#A78BFA',
    },
    pastel_clouds: {
      bg1: '#E0F2FE',
      bg2: '#F5F3FF',
      bg3: '#FCE7F3',
      dot: 'rgba(56, 189, 248, 0.16)',
      accent1: '#38BDF8',
      accent2: '#F472B6',
      accent3: '#FBBF24',
    },
    mint_studio: {
      bg1: '#D1FAE5',
      bg2: '#F0FDF4',
      bg3: '#FFEDD5',
      dot: 'rgba(16, 185, 129, 0.15)',
      accent1: '#10B981',
      accent2: '#FB923C',
      accent3: '#60A5FA',
    },
  };

  const p = palettes[themeId] || palettes.cozy_desk;

  // Soft vertical aesthetic gradient
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, p.bg1);
  grad.addColorStop(0.5, p.bg2);
  grad.addColorStop(1, p.bg3);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle pastel dot-grid texture
  ctx.fillStyle = p.dot;
  for (let gx = 42; gx < W; gx += 58) {
    for (let gy = 42; gy < H; gy += 58) {
      ctx.beginPath();
      ctx.arc(gx, gy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Soft pastel outer decorative border stripes & playful blobs strictly along edges
  const drawBlob = (x: number, y: number, r: number, color: string, alpha: number) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  drawBlob(90, 80, 140, p.accent1, 0.22);
  drawBlob(W - 80, 130, 130, p.accent2, 0.22);
  drawBlob(120, H - 140, 175, p.accent3, 0.22);
  drawBlob(W - 95, H - 170, 165, p.accent1, 0.2);

  // Cute decorative floating border stars/hearts strictly on outer margins
  const drawMiniStar = (sx: number, sy: number, r: number, color: string) => {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(sx, sy - r);
    ctx.quadraticCurveTo(sx, sy, sx + r, sy);
    ctx.quadraticCurveTo(sx, sy, sx, sy + r);
    ctx.quadraticCurveTo(sx, sy, sx - r, sy);
    ctx.quadraticCurveTo(sx, sy, sx, sy - r);
    ctx.fill();
    ctx.restore();
  };

  drawMiniStar(76, 250, 26, p.accent1);
  drawMiniStar(W - 76, 285, 22, p.accent2);
  drawMiniStar(64, 1280, 22, p.accent3);
  drawMiniStar(W - 70, 1290, 26, p.accent1);
  drawMiniStar(110, H - 110, 28, p.accent2);
  drawMiniStar(W - 120, H - 95, 24, p.accent3);

  // Crisp stitched inner frame border accent
  ctx.save();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.08)';
  ctx.lineWidth = 4;
  ctx.setLineDash([18, 14]);
  ctx.strokeRect(28, 28, W - 56, H - 56);
  ctx.restore();

  const dataUrl = c.toDataURL('image/png');
  return {
    dataUrl,
    base64: dataUrl.split(',')[1] || '',
    mimeType: 'image/png',
    themeId,
    promptUsed: `procedural-frame-${themeId}`,
    source: 'procedural',
  };
}

/**
 * Uses Gemini Image (or Imagen 3 fallback) to generate a unique 9:16 decorative VIDEO FRAME / BINGKAI
 * matching the tutorial subject & theme!
 */
export async function generateAiVideoFrame(
  subject: string,
  themeId: FrameThemeId = 'cozy_desk',
  options?: { apiKey?: string; fetchImpl?: typeof fetch }
): Promise<GeneratedVideoFrame> {
  const prompt = buildVideoFrameBorderPrompt(subject, themeId);

  try {
    const { data } = await callGeminiGenerateContent(
      APP_CONFIG.models.imageEdit,
      {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
      },
      options
    );
    const img = extractImageFromGeminiResponse(data);
    if (img) {
      return {
        dataUrl: `data:${img.mimeType};base64,${img.base64}`,
        base64: img.base64,
        mimeType: img.mimeType,
        themeId,
        promptUsed: prompt,
        source: 'gemini_ai',
      };
    }
  } catch {
    // Try Imagen 3 9:16 fallback
  }

  try {
    const fallback = await callImagenPredict(prompt, {
      aspectRatio: '9:16',
      apiKey: options?.apiKey,
      fetchImpl: options?.fetchImpl,
    });
    return {
      dataUrl: `data:${fallback.mimeType};base64,${fallback.base64}`,
      base64: fallback.base64,
      mimeType: fallback.mimeType,
      themeId,
      promptUsed: prompt,
      source: 'gemini_ai',
    };
  } catch {
    // Graceful instant procedural fallback so generation NEVER fails on image quota!
    return generateProceduralVideoFrame(themeId);
  }
}
