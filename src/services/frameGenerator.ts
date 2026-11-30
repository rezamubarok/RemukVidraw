import { APP_CONFIG } from '../config/appConfig';
import { loadFramesAsImages } from '../engine/canvasRenderer';
import type { GeneratedFrame, ShortsScriptPlan } from '../types/project';
import { callGeminiGenerateContent, callImagenPredict } from './geminiClient';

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

function buildMasterColorPrompt(script: ShortsScriptPlan): string {
  return [
    `Create a single adorable Cute Kawaii cartoon illustration of a "${script.englishSubject}" designed for a 5-year-old kids step-by-step drawing tutorial.`,
    `Visual style: VERY crisp, clean, uniform thick black marker outlines, super simple round geometric shapes (built from simple circles/ovals), bright flat pastel coloring, cute pink rosy cheeks.`,
    `Composition: Centered squarely in the middle of a pure solid white sketchbook page (#FFFFFF) occupying ~65% of the frame, with wide blank white margins on all sides.`,
    `STRICT RULES: Pure flat 2D coloring-book style on pure #FFFFFF white background. NO text, NO letters, NO numbers, NO hands, NO pencils, NO borders, NO frames, NO watermark, NO shadows, NO gradients.`,
  ].join(' ');
}

function buildReverseLayerPrompt(stepNumber: 1 | 2 | 3 | 4, script: ShortsScriptPlan): string {
  const focus = script.steps[stepNumber - 1]?.visualFocus || '';
  const lock =
    'Edit the provided drawing while keeping the EXACT same position, EXACT same scale, EXACT same center alignment, and pure solid #FFFFFF white background. Use ONLY clean solid thick black marker lines on pure white paper. NO color, NO gray shading, NO text, NO numbers, NO hands, NO pencils.';

  switch (stepNumber) {
    case 4:
      return `${lock} Convert into Step 4 (Complete Black Ink Line-Art): remove ALL colors, blush, and fills so ONLY the crisp thick black ink outlines (and solid black eyes) remain pixel-identical on pure white paper.`;
    case 3:
      return `${lock} Simplify backward into Step 3 (Body + Cute Face ONLY): ERASE small finishing accents like whiskers, stripes, inner-ear lines, sparkles, and small accessories. Keep the EXACT main body, ears/limbs, and cute kawaii eyes + mouth (${focus}) untouched.`;
    case 2:
      return `${lock} Simplify backward into Step 2 (Basic Shapes + Limbs/Ears ONLY): ERASE the eyes, nose, mouth, and ALL facial features completely. Keep ONLY the main base shapes plus ears, paws/limbs, and tail (${focus}) in the exact same position.`;
    case 1:
      return `${lock} Simplify backward into Step 1 (Pure Starter Geometric Shapes for Kids): ERASE the ears, paws, limbs, tail, and all attachments. Leave ONLY the 1 or 2 ultra-simple complete closed geometric shapes (clean round circle for head and/or oval for body: ${focus}) in the EXACT same position and size so even a little child can draw these basic circles first!`;
  }
}

async function generateMasterColorImage(
  script: ShortsScriptPlan,
  options?: { apiKey?: string; fetchImpl?: typeof fetch }
): Promise<GeneratedFrame> {
  const prompt = buildMasterColorPrompt(script);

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
        stepNumber: 5,
        badgeText: script.steps[4].badgeText,
        base64: img.base64,
        mimeType: img.mimeType,
        dataUrl: `data:${img.mimeType};base64,${img.base64}`,
        promptUsed: prompt,
      };
    }
  } catch {
    // Fall through to Imagen 3
  }

  const fallback = await callImagenPredict(prompt, {
    aspectRatio: '1:1',
    apiKey: options?.apiKey,
    fetchImpl: options?.fetchImpl,
  });

  return {
    stepNumber: 5,
    badgeText: script.steps[4].badgeText,
    base64: fallback.base64,
    mimeType: fallback.mimeType,
    dataUrl: `data:${fallback.mimeType};base64,${fallback.base64}`,
    promptUsed: prompt,
  };
}

async function extractClientSideInkFallback(colorDataUrl: string): Promise<{
  base64: string;
  mimeType: string;
  dataUrl: string;
}> {
  const [img] = await loadFramesAsImages([colorDataUrl]);
  const size = 900;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D tidak tersedia.');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(img, 0, 0, size, size);

  const imgData = ctx.getImageData(0, 0, size, size);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    if (lum < 120 && sat < 65) {
      d[i] = 15;
      d[i + 1] = 23;
      d[i + 2] = 42;
      d[i + 3] = 255;
    } else {
      d[i] = 255;
      d[i + 1] = 255;
      d[i + 2] = 255;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);
  const dataUrl = c.toDataURL('image/png');
  return { base64: dataUrl.split(',')[1] || '', mimeType: 'image/png', dataUrl };
}

async function deriveReverseSemanticLayer(
  stepNumber: 1 | 2 | 3 | 4,
  anchorFrame: GeneratedFrame,
  script: ShortsScriptPlan,
  options?: { apiKey?: string; fetchImpl?: typeof fetch }
): Promise<GeneratedFrame> {
  const prompt = buildReverseLayerPrompt(stepNumber, script);

  try {
    const { data } = await callGeminiGenerateContent(
      APP_CONFIG.models.imageEdit,
      {
        contents: [
          {
            role: 'user',
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: anchorFrame.mimeType,
                  data: anchorFrame.base64,
                },
              },
            ],
          },
        ],
        generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
      },
      options
    );
    const img = extractImageFromGeminiResponse(data);
    if (img) {
      return {
        stepNumber,
        badgeText: script.steps[stepNumber - 1].badgeText,
        base64: img.base64,
        mimeType: img.mimeType,
        dataUrl: `data:${img.mimeType};base64,${img.base64}`,
        promptUsed: prompt,
      };
    }
  } catch {
    // Graceful pixel-locked fallback
  }

  if (stepNumber === 4) {
    const extracted = await extractClientSideInkFallback(anchorFrame.dataUrl);
    return {
      stepNumber: 4,
      badgeText: script.steps[3].badgeText,
      ...extracted,
      promptUsed: 'client-side-ink-fallback',
    };
  }

  return {
    ...anchorFrame,
    stepNumber,
    badgeText: script.steps[stepNumber - 1].badgeText,
    promptUsed: 'anchor-fallback',
  };
}

/**
 * Generates 5 semantically progressive, pixel-aligned Kawaii drawing layers via Reverse Deconstruction (5 -> 4 -> 3 -> 2 -> 1):
 *   Step 1: Pure starter geometric circles/ovals ONLY (kid-friendly!)
 *   Step 2: + Ears, limbs, tail
 *   Step 3: + Kawaii eyes & smile
 *   Step 4: + Whiskers & fine accents (complete ink)
 *   Step 5: + Bright flat pastel colors & blush
 */
export async function generateFiveKawaiiFrames(
  script: ShortsScriptPlan,
  onStepProgress?: (stepNumber: number, completedCount: number) => void,
  options?: { apiKey?: string; fetchImpl?: typeof fetch }
): Promise<GeneratedFrame[]> {
  onStepProgress?.(5, 0);
  const frame5 = await generateMasterColorImage(script, options);
  onStepProgress?.(4, 1);

  const frame4 = await deriveReverseSemanticLayer(4, frame5, script, options);
  onStepProgress?.(3, 2);

  const frame3 = await deriveReverseSemanticLayer(3, frame4, script, options);
  onStepProgress?.(2, 3);

  const frame2 = await deriveReverseSemanticLayer(2, frame3, script, options);
  onStepProgress?.(1, 4);

  const frame1 = await deriveReverseSemanticLayer(1, frame2, script, options);
  onStepProgress?.(1, 5);

  return [frame1, frame2, frame3, frame4, frame5];
}

/**
 * Regenerates a single semantic step layer anchored to its next step (or full chain if Step 5 changes).
 */
export async function regenerateSingleFrame(
  stepNumber: 1 | 2 | 3 | 4 | 5,
  currentFrames: GeneratedFrame[],
  script: ShortsScriptPlan,
  options?: { apiKey?: string; fetchImpl?: typeof fetch }
): Promise<GeneratedFrame[]> {
  if (stepNumber === 5) {
    return generateFiveKawaiiFrames(script, undefined, options);
  }
  const anchor = currentFrames[stepNumber]; // stepNumber is 1-based => index stepNumber is stepNumber+1
  if (!anchor) {
    return generateFiveKawaiiFrames(script, undefined, options);
  }
  const updated = await deriveReverseSemanticLayer(stepNumber, anchor, script, options);
  return currentFrames.map((f) => (f.stepNumber === stepNumber ? updated : f));
}

/**
 * Generates 5 TRUE cumulative kid-friendly geometric layers for Offline Demo testing:
 *   Step 1: PURE 2 Circles ONLY (Head Circle + Body Oval — so any child can draw it first!)
 *   Step 2: + Left Ear, Right Ear, Left Paw, Right Paw, Tail
 *   Step 3: + Left Eye, Right Eye, Cute ":3" Smile
 *   Step 4: + Inner Ears & Whiskers (Complete Crisp Black Ink)
 *   Step 5: + Bright Pastel Coloring & Rosy Cheeks
 */
export async function generateOfflineDemoFrames(
  script: ShortsScriptPlan
): Promise<GeneratedFrame[]> {
  const size = 900;
  const cx = size / 2;
  const cy = size / 2 + 24;

  const renderStage = (stage: 1 | 2 | 3 | 4 | 5): GeneratedFrame => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D tidak tersedia.');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, size, size);

    const colored = stage === 5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 14;

    // --- STEP 2+: Tail & Outer Ears (drawn behind circles in fill mode, pure additive outside circles!) ---
    if (stage >= 2) {
      // Tail (starts cleanly outside right side of body oval)
      ctx.beginPath();
      ctx.moveTo(cx + 132, cy + 204);
      ctx.bezierCurveTo(cx + 268, cy + 188, cx + 258, cy + 52, cx + 194, cy + 86);
      ctx.stroke();

      // Outer Ears (triangles sitting neatly on top of head circle)
      const drawOuterEar = (dir: -1 | 1) => {
        ctx.beginPath();
        ctx.moveTo(cx + dir * 134, cy - 156);
        ctx.quadraticCurveTo(cx + dir * 168, cy - 292, cx + dir * 48, cy - 208);
        if (colored) {
          ctx.lineTo(cx + dir * 134, cy - 156);
          ctx.fillStyle = '#FDBA74';
          ctx.fill();
        }
        ctx.stroke();
      };
      drawOuterEar(-1);
      drawOuterEar(1);
    }

    // --- STEP 1: PURE GEOMETRIC CIRCLES FIRST (Head Circle + Body Oval ONLY!) ---
    // Chubby Body Oval
    ctx.beginPath();
    ctx.ellipse(cx, cy + 150, 150, 130, 0, 0, Math.PI * 2);
    ctx.fillStyle = colored ? '#FED7AA' : '#FFFFFF';
    ctx.fill();
    ctx.stroke();

    // Big Round Head Circle
    ctx.beginPath();
    ctx.ellipse(cx, cy - 55, 175, 155, 0, 0, Math.PI * 2);
    ctx.fillStyle = colored ? '#FED7AA' : '#FFFFFF';
    ctx.fill();
    ctx.stroke();

    // --- STEP 2+: Cute Paws ---
    if (stage >= 2) {
      ctx.beginPath();
      ctx.ellipse(cx - 72, cy + 132, 36, 28, 0.25, 0, Math.PI * 2);
      ctx.fillStyle = colored ? '#FFF7ED' : '#FFFFFF';
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(cx + 72, cy + 132, 36, 28, -0.25, 0, Math.PI * 2);
      ctx.fillStyle = colored ? '#FFF7ED' : '#FFFFFF';
      ctx.fill();
      ctx.stroke();
    }

    // --- STEP 3+: Cute Kawaii Face (Left Eye, Right Eye, ":3" Smile) ---
    if (stage >= 3) {
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(cx + dir * 72, cy - 58, 26, 0, Math.PI * 2);
        ctx.fillStyle = '#111827';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(cx + dir * 72 - 8, cy - 66, 8, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
      }

      // Cute cat ":3" mouth
      ctx.beginPath();
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 11;
      ctx.moveTo(cx - 28, cy - 18);
      ctx.quadraticCurveTo(cx - 14, cy + 4, cx, cy - 14);
      ctx.quadraticCurveTo(cx + 14, cy + 4, cx + 28, cy - 18);
      ctx.stroke();
    }

    // --- STEP 4+: Finishing Details (Inner Ears + Whiskers) ---
    if (stage >= 4) {
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 10;

      // Inner Ear triangles
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx + dir * 112, cy - 172);
        ctx.quadraticCurveTo(cx + dir * 130, cy - 242, cx + dir * 72, cy - 198);
        if (colored) {
          ctx.closePath();
          ctx.fillStyle = '#FDA4AF';
          ctx.fill();
        }
        ctx.stroke();
      }

      // Whiskers (clearly separated outside cheek outline)
      ctx.lineWidth = 9;
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx + dir * 184, cy - 42);
        ctx.lineTo(cx + dir * 244, cy - 54);
        ctx.moveTo(cx + dir * 186, cy - 10);
        ctx.lineTo(cx + dir * 246, cy - 4);
        ctx.stroke();
      }
    }

    // --- STEP 5: Rosy Blush Cheeks ---
    if (colored) {
      ctx.fillStyle = 'rgba(251, 113, 133, 0.62)';
      ctx.beginPath();
      ctx.ellipse(cx - 115, cy - 20, 26, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx + 115, cy - 20, 26, 15, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const dataUrl = canvas.toDataURL('image/png');
    return {
      stepNumber: stage,
      badgeText: script.steps[stage - 1].badgeText,
      dataUrl,
      base64: dataUrl.split(',')[1] || '',
      mimeType: 'image/png',
      promptUsed: `offline-demo-stage-${stage}`,
    };
  };

  return ([1, 2, 3, 4, 5] as const).map(renderStage);
}
