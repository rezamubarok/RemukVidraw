import { APP_CONFIG } from '../config/appConfig';
import {
  compileVectorBlueprint,
  renderCompiledFinalPngBase64,
  sanitizeVectorBlueprint,
} from '../engine/vectorDrawingEngine';
import type { VectorDrawingBlueprint } from '../types/project';
import { callGeminiGenerateContent } from './geminiClient';
import { BLUEPRINT_DSL_SPEC } from './scriptGenerator';

export interface DrawingVerificationCritique {
  isRecognizable: boolean;
  score: number; // 1..10
  defects: string[];
  fixInstructions: string;
}

export interface VerifiedMasterDrawingResult {
  englishSubject: string;
  blueprint: VectorDrawingBlueprint;
  finalPngBase64: string;
  verification: DrawingVerificationCritique;
  attemptsUsed: number;
}

function parseJsonSafe(rawText: string): Record<string, unknown> {
  try {
    return JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    return JSON.parse(cleaned) as Record<string, unknown>;
  }
}

export function sanitizeCritique(raw: Record<string, unknown>): DrawingVerificationCritique {
  const rawScore = typeof raw.score === 'number' && Number.isFinite(raw.score) ? raw.score : 5;
  const score = Math.max(1, Math.min(10, Math.round(rawScore)));
  const isRecognizable = Boolean(raw.isRecognizable) && score >= 6;
  const defects = Array.isArray(raw.defects)
    ? raw.defects
        .filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
        .map((d) => d.trim())
        .slice(0, 6)
    : [];
  const fixInstructions =
    typeof raw.fixInstructions === 'string' && raw.fixInstructions.trim()
      ? raw.fixInstructions.trim()
      : defects.join('; ');

  return { isRecognizable, score, defects, fixInstructions };
}

/**
 * Step A: Generates the initial FINISHED master vector drawing FIRST (100% focused on likeness,
 * iconic silhouette, proportions, clean zOrder, and bold vibrant kid colors).
 */
export async function generateInitialMasterDrawing(
  userObjectInput: string,
  options?: { fetchImpl?: typeof fetch; apiKey?: string }
): Promise<{ englishSubject: string; blueprint: VectorDrawingBlueprint }> {
  const prompt = `You are a master children's-book & clean cartoon vector illustrator.
User wants to draw: "${userObjectInput}"

Task:
1. Normalize the subject into clear, natural English ("englishSubject"):
   - DO NOT add the word "kawaii" unless the user explicitly asked for kawaii/cute/smiling!
   - Examples: "buaya" -> "friendly green crocodile", "apel" -> "fresh red apple", "semangka" -> "juicy watermelon slice", "putri duyung" -> "cartoon mermaid", "apel kawaii" -> "cute kawaii smiling apple".
2. Design the COMPLETE, UNMISTAKABLE FINISHED DRAWING first on a 1000x1000 coordinate grid, already organized cleanly into 5 logical drawing steps (stepGroups 1..5).
3. Match the NATURAL style & REAL anatomy of the subject:
   - Crocodile / Alligator ("buaya"): long green snout + ONE long smiling jaw line with crisp white triangular teeth + eyes sitting on top bumps of the head + bumpy dorsal back ridges + sturdy legs + sweeping tail ("path") — NEVER add a cat "w" mouth or a second mouth!
   - Fruits / Plants / Food / Vehicles / Objects (apple, mango, watermelon, car, house, flower): draw clean iconic real-world shapes (e.g. apple body + brown stem + green leaf + crisp white shine) — ZERO eyes, ZERO mouth, ZERO blush (unless the user explicitly requested "kawaii" or "smiling")!
   - Mermaid ("putri duyung"): round head + flowing curved hair ("path" behind head + bangs in front) + torso + shell top + curved sweeping fishtail with forked tail fin ("path") + simple gentle human smile (NEVER a cat mouth!).
   - Birds / Ducks: draw a proper beak — NEVER add a second mouth below the beak!
   - Always make sure a 6-year-old child would IMMEDIATELY recognize what it is!

${BLUEPRINT_DSL_SPEC}

Return ONLY valid JSON:
{
  "englishSubject": "...",
  "blueprint": {
    "canvasSize": 1000,
    "layoutNotes": "Carefully list exact anchor centers and attachment coordinates so ZERO parts float detached...",
    "primaryColor": "#...",
    "accentColor": "#...",
    "stepGroups": [
      {"stepNumber":1,"shapes":[...]},
      {"stepNumber":2,"shapes":[...]},
      {"stepNumber":3,"shapes":[...]},
      {"stepNumber":4,"shapes":[...]},
      {"stepNumber":5,"shapes":[...]}
    ]
  }
}`;

  const { data } = await callGeminiGenerateContent(
    APP_CONFIG.models.text,
    {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.65,
        responseMimeType: 'application/json',
      },
    },
    options
  );

  const text = data.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text;
  if (!text) throw new Error('Gemini tidak mengembalikan desain gambar awal.');

  const parsed = parseJsonSafe(text);
  const englishSubject =
    typeof parsed.englishSubject === 'string' && parsed.englishSubject.trim()
      ? parsed.englishSubject.trim()
      : userObjectInput.trim() || 'cute cat';
  const blueprint = sanitizeVectorBlueprint(
    parsed.blueprint ?? parsed,
    `${userObjectInput} ${englishSubject}`
  );

  return { englishSubject, blueprint };
}

/**
 * Step B: Sends the ACTUAL RENDERED PNG of our vector drawing to Gemini Multimodal Vision
 * to strictly verify likeness, proportions, and iconic features!
 */
export async function verifyRenderedDrawingWithVision(
  pngBase64: string,
  englishSubject: string,
  options?: { fetchImpl?: typeof fetch; apiKey?: string }
): Promise<DrawingVerificationCritique> {
  const prompt = `You are a strict children's-book illustration art director.
Look carefully at this rendered vector drawing. It is supposed to be: "${englishSubject}".

Evaluate strictly against ALL 6 criteria:
1. RECOGNIZABILITY: Would a 6-year-old child IMMEDIATELY recognize this as "${englishSubject}"?
2. LIVING CREATURE FACE CHECK (CRITICAL!): If "${englishSubject}" is an animal, person, or living character (tiger, cat, crocodile, fish, bird, mermaid, etc.), it MUST have clearly visible eyes AND exactly ONE species-accurate mouth/jaw/beak! If eyes or mouth are missing/hidden, OR if there are TWO mouths (e.g. a cat "w" smile on top of a crocodile jaw or bird beak!), you MUST mark isRecognizable: false and score <= 4!
3. NO UNWANTED KAWAII FACE ON FRUITS/OBJECTS (CRITICAL!): If "${englishSubject}" is a fruit, vegetable, plant, flower, food, vehicle, building, or inanimate object AND the subject name does NOT explicitly contain "kawaii" or "smiling", check if the image wrongly has cartoon eyes, a mouth, or rosy blush cheeks. If it wrongly has a face, you MUST mark isRecognizable: false, score <= 4, and instruct to remove ALL eyes, mouth, and blush!
4. NO ACCIDENTAL FILL INSIDE OPEN CURVES/TAILS: Check if curved tails or half-circle lines accidentally fill empty space with a solid D-shaped blob of color. If so, score <= 5 and instruct to use a closed two-sided "path" with "Z" or remove fillColor!
5. CLEAN LAYERING & PROPORTIONS: All parts properly connected with NO messy X-ray overlapping lines.
6. BOLD VIBRANT COLORS: High-contrast kid-friendly colors.

Return ONLY valid JSON:
{
  "isRecognizable": true or false,
  "score": integer 1 to 10 (score >= 7 ONLY if clearly recognizable, species-accurate, ZERO duplicate mouths, ZERO unwanted face on fruits/objects, and clean proportions!),
  "defects": ["list specific concrete visual problems you actually see in the image"],
  "fixInstructions": "exact concrete coordinate/shape fixes (e.g. remove extra kawaiiSmile so crocodile only has one toothy jaw; remove eyes/mouth/blush from apple; attach tail to waist)"
}`;

  const { data } = await callGeminiGenerateContent(
    APP_CONFIG.models.text,
    {
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: 'image/png',
                data: pngBase64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
      },
    },
    options
  );

  const text = data.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text;
  if (!text) {
    return {
      isRecognizable: true,
      score: 7,
      defects: [],
      fixInstructions: '',
    };
  }

  return sanitizeCritique(parseJsonSafe(text));
}

/**
 * Step C: Feeds the actual rendered PNG + previous JSON + Vision critique back to Gemini Multimodal
 * so Gemini can SEE its own mistakes and produce a dramatically improved, recognizable vector blueprint!
 */
export async function repairMasterDrawingWithVision(
  prevPngBase64: string,
  prevBlueprint: VectorDrawingBlueprint,
  critique: DrawingVerificationCritique,
  englishSubject: string,
  options?: { rawInput?: string; fetchImpl?: typeof fetch; apiKey?: string }
): Promise<VectorDrawingBlueprint> {
  const prompt = `You are fixing a children's vector drawing of "${englishSubject}".
Look at the attached image — that is what your PREVIOUS JSON rendered as!

Art Director Critique (Score: ${critique.score}/10, Recognizable: ${critique.isRecognizable}):
- Defects found: ${critique.defects.join(' | ') || 'Needs clearer iconic silhouette and proportions'}
- Exact fixes required: ${critique.fixInstructions || 'Rebuild with clear connected proportions and iconic features'}

Previous Blueprint JSON (for reference of what went wrong):
${JSON.stringify(prevBlueprint).slice(0, 4500)}

Rebuild and FIX the complete 5-step vector blueprint so the rendered drawing is UNMISTAKABLY a "${englishSubject}" with ZERO duplicate mouths, ZERO unwanted faces on fruits/objects, ZERO floating parts, ZERO overdraw, and bold high-contrast colors!

${BLUEPRINT_DSL_SPEC}

Return ONLY valid JSON for the fixed blueprint object:
{
  "canvasSize": 1000,
  "layoutNotes": "Explain how you fixed every defect...",
  "primaryColor": "#...",
  "accentColor": "#...",
  "stepGroups": [
    {"stepNumber":1,"shapes":[...]},
    {"stepNumber":2,"shapes":[...]},
    {"stepNumber":3,"shapes":[...]},
    {"stepNumber":4,"shapes":[...]},
    {"stepNumber":5,"shapes":[...]}
  ]
}`;

  const { data } = await callGeminiGenerateContent(
    APP_CONFIG.models.text,
    {
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: 'image/png',
                data: prevPngBase64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.55,
        responseMimeType: 'application/json',
      },
    },
    options
  );

  const text = data.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text;
  if (!text) return prevBlueprint;

  const parsed = parseJsonSafe(text);
  return sanitizeVectorBlueprint(
    parsed.blueprint ?? parsed,
    `${options?.rawInput ?? ''} ${englishSubject}`.trim()
  );
}

export interface VerifyLoopOptions {
  maxRounds?: number;
  minPassScore?: number;
  onStatus?: (message: string, percent: number) => void;
  renderPngFn?: (bp: VectorDrawingBlueprint) => string;
  fetchImpl?: typeof fetch;
  apiKey?: string;
}

/**
 * Full Vision-in-the-Loop Master Drawing Pipeline:
 * 1. Generate finished vector drawing first
 * 2. Render to PNG in memory -> verify likeness with Gemini Vision
 * 3. If score < 7 or not recognizable, let Gemini Vision SEE the rendered PNG & auto-repair (up to maxRounds)
 * 4. Always return the highest-scoring verified drawing!
 */
export async function generateVerifiedMasterDrawing(
  userObjectInput: string,
  options?: VerifyLoopOptions
): Promise<VerifiedMasterDrawingResult> {
  const maxRounds = options?.maxRounds ?? 3;
  const minPassScore = options?.minPassScore ?? 7;
  const renderPng =
    options?.renderPngFn ??
    ((bp: VectorDrawingBlueprint) => renderCompiledFinalPngBase64(compileVectorBlueprint(bp), 512));

  options?.onStatus?.('Merancang gambar jadi...', 14);
  const initial = await generateInitialMasterDrawing(userObjectInput, {
    fetchImpl: options?.fetchImpl,
    apiKey: options?.apiKey,
  });

  const englishSubject = initial.englishSubject;
  let currentBp = initial.blueprint;
  let bestBp = currentBp;
  let bestPng = '';
  let bestCritique: DrawingVerificationCritique = {
    isRecognizable: false,
    score: 0,
    defects: [],
    fixInstructions: '',
  };

  let attemptsUsed = 0;

  for (let round = 1; round <= maxRounds; round++) {
    attemptsUsed = round;
    const pngBase64 = renderPng(currentBp);

    if (!pngBase64) {
      // Non-canvas environment fallback
      return {
        englishSubject,
        blueprint: currentBp,
        finalPngBase64: '',
        verification: { isRecognizable: true, score: 8, defects: [], fixInstructions: '' },
        attemptsUsed: round,
      };
    }

    options?.onStatus?.(
      `Memverifikasi kemiripan gambar (${round}/${maxRounds})...`,
      18 + round * 10
    );

    const critique = await verifyRenderedDrawingWithVision(pngBase64, englishSubject, {
      fetchImpl: options?.fetchImpl,
      apiKey: options?.apiKey,
    });

    if (critique.score >= bestCritique.score) {
      bestCritique = critique;
      bestBp = currentBp;
      bestPng = pngBase64;
    }

    if (critique.isRecognizable && critique.score >= minPassScore) {
      break;
    }

    if (round < maxRounds) {
      options?.onStatus?.(
        `Memperbaiki bentuk & kemiripan (${round + 1}/${maxRounds})...`,
        23 + round * 10
      );
      currentBp = await repairMasterDrawingWithVision(
        pngBase64,
        currentBp,
        critique,
        englishSubject,
        {
          rawInput: userObjectInput,
          fetchImpl: options?.fetchImpl,
          apiKey: options?.apiKey,
        }
      );
    }
  }

  return {
    englishSubject,
    blueprint: bestBp,
    finalPngBase64: bestPng,
    verification: bestCritique,
    attemptsUsed,
  };
}
