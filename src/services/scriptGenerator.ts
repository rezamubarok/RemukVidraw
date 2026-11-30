import { APP_CONFIG } from '../config/appConfig';
import type { CtaStyle, DrawingStepPlan, ShortsScriptPlan } from '../types/project';
import { callGeminiGenerateContent } from './geminiClient';

export const CTA_STYLES: readonly CtaStyle[] = [
  'playful_threat',
  'guilt_trip',
  'direct_push',
] as const;

export const CTA_STYLE_LABELS: Record<CtaStyle, string> = {
  playful_threat: 'Playful Threat (Ancaman Lucu)',
  guilt_trip: 'Guilt-Trip / Challenge',
  direct_push: 'Direct Push + Comment Bait',
};

export const CTA_FALLBACK_LINES: Record<CtaStyle, { line: string; banner: string }> = {
  playful_threat: {
    line: "Hit SUBSCRIBE right now or your next drawing turns into a potato! Comment what I draw next!",
    banner: 'SUBSCRIBE OR ELSE! 👇',
  },
  guilt_trip: {
    line: "Don't steal this cute hack without subscribing! Smash SUBSCRIBE and drop your next idea below!",
    banner: 'SMASH SUBSCRIBE! 🔥',
  },
  direct_push: {
    line: "HOLD ON! Smash LIKE, hit SUBSCRIBE right now, and comment what I should draw next!",
    banner: 'SUBSCRIBE NOW! 👉',
  },
};

const CTA_HISTORY_KEY = 'remukvidraw_last_cta_style';

export function getNextCtaStyle(previous?: CtaStyle | null): CtaStyle {
  let prev = previous ?? null;
  if (!prev && typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(CTA_HISTORY_KEY) as CtaStyle | null;
      if (saved && CTA_STYLES.includes(saved)) prev = saved;
    } catch {
      // Ignore storage error
    }
  }
  const idx = prev ? CTA_STYLES.indexOf(prev) : -1;
  const next = CTA_STYLES[(idx + 1) % CTA_STYLES.length];
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CTA_HISTORY_KEY, next);
    } catch {
      // Ignore
    }
  }
  return next;
}

export function buildFullNarrationText(plan: ShortsScriptPlan): string {
  const stepLines = plan.steps.map((s) => s.narration.trim()).filter(Boolean);
  return [plan.hook.trim(), ...stepLines, plan.ctaLine.trim()].filter(Boolean).join(' ');
}

export function sanitizeScriptPlan(
  raw: Record<string, unknown>,
  rawInput: string,
  forcedCtaStyle: CtaStyle
): ShortsScriptPlan {
  const subject =
    typeof raw.englishSubject === 'string' && raw.englishSubject.trim()
      ? raw.englishSubject.trim()
      : rawInput.trim() || 'cute cat';

  const fallbackSteps: DrawingStepPlan[] = [
    {
      stepNumber: 1,
      badgeText: 'STEP 1: SHAPES',
      narration: 'Step one: draw two big soft circles!',
      visualFocus: 'basic geometric guide circles for head and body',
    },
    {
      stepNumber: 2,
      badgeText: 'STEP 2: BODY',
      narration: 'Step two: add cute little ears and paws!',
      visualFocus: 'outer kawaii silhouette with round ears and tiny limbs',
    },
    {
      stepNumber: 3,
      badgeText: 'STEP 3: FACE',
      narration: 'Step three: pop in sparkly kawaii eyes!',
      visualFocus: 'big glossy round kawaii eyes, tiny nose, and happy smile',
    },
    {
      stepNumber: 4,
      badgeText: 'STEP 4: BOLD INK',
      narration: 'Step four: trace over with thick clean black lines!',
      visualFocus: 'crisp bold black marker outline on clean white paper',
    },
    {
      stepNumber: 5,
      badgeText: 'FINAL COLOR! ✨',
      narration: 'Now splash bright colors and rosy cheeks! Boom!',
      visualFocus: 'bright flat pastel coloring, rosy blush, and cute sparkles',
    },
  ];

  const rawSteps = Array.isArray(raw.steps) ? raw.steps : [];
  const steps: DrawingStepPlan[] = ([1, 2, 3, 4, 5] as const).map((num, idx) => {
    const candidate = (rawSteps[idx] || {}) as Record<string, unknown>;
    const fb = fallbackSteps[idx];
    return {
      stepNumber: num,
      badgeText:
        typeof candidate.badgeText === 'string' && candidate.badgeText.trim()
          ? candidate.badgeText.trim().toUpperCase().slice(0, 22)
          : fb.badgeText,
      narration:
        typeof candidate.narration === 'string' && candidate.narration.trim()
          ? candidate.narration.trim()
          : fb.narration,
      visualFocus:
        typeof candidate.visualFocus === 'string' && candidate.visualFocus.trim()
          ? candidate.visualFocus.trim()
          : fb.visualFocus,
    };
  });

  const ctaFallback = CTA_FALLBACK_LINES[forcedCtaStyle];
  const ctaLine =
    typeof raw.ctaLine === 'string' && raw.ctaLine.trim()
      ? raw.ctaLine.trim()
      : ctaFallback.line;
  const ctaBannerText =
    typeof raw.ctaBannerText === 'string' && raw.ctaBannerText.trim()
      ? raw.ctaBannerText.trim().toUpperCase().slice(0, 26)
      : ctaFallback.banner;

  const hook =
    typeof raw.hook === 'string' && raw.hook.trim()
      ? raw.hook.trim()
      : `Wanna draw a super cute ${subject} in ten seconds?`;

  const rawMeta = (raw.youtubeMeta || {}) as Record<string, unknown>;
  const rawTags = Array.isArray(rawMeta.hashtags)
    ? rawMeta.hashtags
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .map((t) => (t.startsWith('#') ? t.trim() : `#${t.trim().replace(/\s+/g, '')}`))
    : [];

  const hashtags =
    rawTags.length >= 3
      ? rawTags.slice(0, 7)
      : ['#howtodraw', '#easydrawing', '#kawaiidrawing', '#drawingtutorial', '#shorts'];

  const capitalizedSubject = subject.replace(/\b\w/g, (c) => c.toUpperCase());
  const titleSubject = /^cute\b/i.test(subject)
    ? capitalizedSubject
    : `Cute ${capitalizedSubject}`;
  const title =
    typeof rawMeta.title === 'string' && rawMeta.title.trim()
      ? rawMeta.title.trim()
      : `How to Draw a ${titleSubject} in 10 Seconds! ✏️✨`;

  const description =
    typeof rawMeta.description === 'string' && rawMeta.description.trim()
      ? rawMeta.description.trim()
      : `Easy step-by-step kawaii ${subject} drawing tutorial for beginners! Save this to practice later and comment what cute thing I should draw next!\n\n${hashtags.join(' ')}`;

  return {
    rawInput,
    englishSubject: subject,
    hook,
    steps,
    ctaStyle: forcedCtaStyle,
    ctaLine,
    ctaBannerText,
    youtubeMeta: {
      title,
      description,
      hashtags,
    },
  };
}

function buildCtaStyleInstruction(style: CtaStyle): string {
  switch (style) {
    case 'playful_threat':
      return 'Playful Threat / funny roast style (like viral US Shorts): e.g. "Hit SUBSCRIBE right now or your next drawing turns into a potato! Comment what I draw next!"';
    case 'guilt_trip':
      return 'Cheeky Guilt-Trip / Challenge style: e.g. "Don\'t steal this cute hack without subscribing! Smash SUBSCRIBE and comment what I draw next!"';
    case 'direct_push':
      return 'High-energy Direct Push + Comment Bait: e.g. "STOP! Smash LIKE, hit SUBSCRIBE right now, and comment what I should draw next!"';
  }
}

export async function generateShortsScript(
  userObjectInput: string,
  options?: { forcedCtaStyle?: CtaStyle; fetchImpl?: typeof fetch; apiKey?: string }
): Promise<ShortsScriptPlan> {
  const ctaStyle = options?.forcedCtaStyle ?? getNextCtaStyle();
  const prompt = `You are a viral US YouTube Shorts scriptwriter for a cute kawaii beginner drawing tutorial channel.

User input (may be Indonesian or English): "${userObjectInput}"

Task:
1. Translate/normalize the object into a cute, adorable English US subject name ("englishSubject", e.g., "kucing lucu" -> "cute chubby cat").
2. Write an ultra-punchy 10-to-15-second YouTube Shorts tutorial script in natural American English (TOTAL spoken words across hook + 5 steps + ctaLine MUST be strictly between 30 and 40 words so it fits 10-15 seconds at fast squeaky voice speed!).
3. Structure:
   - "hook": 5-7 words instant scroll-stopper (no "hey guys", jump straight in).
   - "steps": EXACTLY 5 progressive basic kawaii drawing steps:
     * Step 1: Starter geometric shapes (circles/ovals/triangles)
     * Step 2: Basic body silhouette & ears/limbs/wings
     * Step 3: Cute kawaii eyes, smile & key features
     * Step 4: Clean bold black marker outline
     * Step 5: Bright pastel coloring, rosy blush & sparkles!
     Each step narration MUST be 4-6 words only!
   - "ctaLine": 9-13 words AGGRESSIVE US Shorts CTA matching this style: ${buildCtaStyleInstruction(ctaStyle)}
   - "ctaBannerText": 2-4 uppercase words for a pulsing red overlay button (with 1 emoji).
   - "youtubeMeta": viral US YouTube Shorts title (with emoji, <70 chars), short 2-line description with comment CTA, and 5-6 focused hashtags.

Return ONLY valid JSON matching the requested schema.`;

  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.85,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          englishSubject: { type: 'STRING' },
          hook: { type: 'STRING' },
          steps: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                stepNumber: { type: 'INTEGER' },
                badgeText: { type: 'STRING' },
                narration: { type: 'STRING' },
                visualFocus: { type: 'STRING' },
              },
              required: ['stepNumber', 'badgeText', 'narration', 'visualFocus'],
            },
          },
          ctaLine: { type: 'STRING' },
          ctaBannerText: { type: 'STRING' },
          youtubeMeta: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' },
              description: { type: 'STRING' },
              hashtags: { type: 'ARRAY', items: { type: 'STRING' } },
            },
            required: ['title', 'description', 'hashtags'],
          },
        },
        required: [
          'englishSubject',
          'hook',
          'steps',
          'ctaLine',
          'ctaBannerText',
          'youtubeMeta',
        ],
      },
    },
  };

  const { data } = await callGeminiGenerateContent(APP_CONFIG.models.text, body, {
    fetchImpl: options?.fetchImpl,
    apiKey: options?.apiKey,
  });

  const textPart = data.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text;
  if (!textPart) {
    throw new Error('Gemini tidak mengembalikan script JSON.');
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(textPart) as Record<string, unknown>;
  } catch {
    const cleaned = textPart.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    parsed = JSON.parse(cleaned) as Record<string, unknown>;
  }

  return sanitizeScriptPlan(parsed, userObjectInput, ctaStyle);
}

/**
 * Generates an instant offline demo script (used ONLY in Local Dev Demo Mode for testing UI/MP4 export without an API key).
 */
export function buildDemoScriptPlan(rawInput: string, forcedCtaStyle?: CtaStyle): ShortsScriptPlan {
  const style = forcedCtaStyle ?? getNextCtaStyle();
  const clean = rawInput.trim() || 'cute chubby cat';
  const fb = CTA_FALLBACK_LINES[style];
  return sanitizeScriptPlan(
    {
      englishSubject: clean,
      hook: `Wanna draw a ${clean} in ten seconds?`,
      steps: [
        {
          stepNumber: 1,
          badgeText: 'STEP 1: CIRCLES',
          narration: 'Start with two soft round circles!',
          visualFocus: 'simple round geometric guide circles',
        },
        {
          stepNumber: 2,
          badgeText: 'STEP 2: EARS & BODY',
          narration: 'Add cute ears and chubby little paws!',
          visualFocus: 'outer kawaii silhouette with cute ears and limbs',
        },
        {
          stepNumber: 3,
          badgeText: 'STEP 3: KAWAII FACE',
          narration: 'Pop in big sparkly eyes and a tiny smile!',
          visualFocus: 'glossy kawaii eyes, tiny nose, and happy mouth',
        },
        {
          stepNumber: 4,
          badgeText: 'STEP 4: BOLD INK',
          narration: 'Trace cleanly with thick black marker lines!',
          visualFocus: 'crisp clean bold black ink line art',
        },
        {
          stepNumber: 5,
          badgeText: 'FINAL COLOR! ✨',
          narration: 'Splash bright pastel colors and blush! Boom!',
          visualFocus: 'bright pastel coloring, rosy cheeks, and sparkles',
        },
      ],
      ctaLine: fb.line,
      ctaBannerText: fb.banner,
      youtubeMeta: {
        title: `Easy ${/^cute\b/i.test(clean) ? '' : 'Cute '}${clean.replace(/\b\w/g, (c) => c.toUpperCase())} Drawing in 10 Seconds! ✏️✨`,
        description: `Learn how to draw a super ${/^cute\b/i.test(clean) ? '' : 'cute '}kawaii ${clean} step-by-step in 10 seconds! Save this for practice and comment what I should draw next!`,
        hashtags: ['#howtodraw', '#kawaiidrawing', '#easydrawing', '#drawingtutorial', '#shorts'],
      },
    },
    rawInput,
    style
  );
}
