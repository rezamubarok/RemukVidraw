import { APP_CONFIG } from '../config/appConfig';
import {
  getDemoVectorBlueprint,
  sanitizeVectorBlueprint,
} from '../engine/vectorDrawingEngine';
import type {
  CtaStyle,
  DrawingStepPlan,
  ShortsScriptPlan,
  VectorDrawingBlueprint,
} from '../types/project';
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
      : rawInput.trim() || 'cute chubby cat';

  const fallbackSteps: DrawingStepPlan[] = [
    {
      stepNumber: 1,
      badgeText: 'STEP 1: CIRCLES',
      narration: 'Start with simple round shapes first!',
      visualFocus: 'basic starter geometric shapes',
    },
    {
      stepNumber: 2,
      badgeText: 'STEP 2: SHAPE IT',
      narration: 'Now add the cute outer parts!',
      visualFocus: 'outer ears, limbs, or silhouette parts',
    },
    {
      stepNumber: 3,
      badgeText: 'STEP 3: KAWAII FACE',
      narration: 'Pop in big sparkly eyes and a smile!',
      visualFocus: 'kawaii eyes and cute mouth',
    },
    {
      stepNumber: 4,
      badgeText: 'STEP 4: DETAILS',
      narration: 'Add the fun little finishing details!',
      visualFocus: 'whiskers, spots, or cute accessories',
    },
    {
      stepNumber: 5,
      badgeText: 'FINAL COLOR! ✨',
      narration: 'Color inside the lines and blush! Boom!',
      visualFocus: 'pastel colors, rosy cheeks, and sparkles',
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

  const blueprint = sanitizeVectorBlueprint(raw.blueprint, subject);

  return {
    rawInput,
    englishSubject: subject,
    hook,
    steps,
    blueprint,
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
      return 'Playful Threat / funny roast style: e.g. "Hit SUBSCRIBE right now or your next drawing turns into a potato! Comment what I draw next!"';
    case 'guilt_trip':
      return 'Cheeky Guilt-Trip / Challenge style: e.g. "Don\'t steal this cute hack without subscribing! Smash SUBSCRIBE and comment what I draw next!"';
    case 'direct_push':
      return 'High-energy Direct Push + Comment Bait: e.g. "STOP! Smash LIKE, hit SUBSCRIBE right now, and comment what I should draw next!"';
  }
}

const BLUEPRINT_DSL_SPEC = `
PROGRAMMATIC VECTOR DRAWING DSL (Coordinate space: 1000x1000, center is (500, 500), keep drawing cleanly inside x=180..820, y=180..820):
Available shape objects inside blueprint.stepGroups[].shapes:
- {"type":"circle","cx":500,"cy":400,"r":170,"fillColor":"#FF9F1C","zOrder":"front"}
- {"type":"ellipse","cx":500,"cy":640,"rx":155,"ry":130,"rotationDeg":0,"fillColor":"#FF9F1C","zOrder":"behind"}
- {"type":"roundRect","x":310,"y":320,"w":380,"h":56,"r":26,"fillColor":"#FF2A85","zOrder":"front"}
- {"type":"polygon","points":[[340,355],[660,355],[615,765],[385,765]],"smooth":false,"close":true,"fillColor":"#FFCA3A","zOrder":"normal"}
- {"type":"quad","x1":360,"y1":290,"cx":330,"cy":160,"x2":450,"y2":250,"fillColor":"#FF7B00","zOrder":"behind"}
- {"type":"cubic","x1":640,"y1":690,"cx1":790,"cy1":680,"cx2":785,"cy2":530,"x2":710,"y2":565,"zOrder":"behind"}
- {"type":"arc","cx":500,"cy":500,"r":90,"startAngleDeg":20,"endAngleDeg":160}
- {"type":"line","x1":300,"y1":420,"x2":230,"y2":410}
- {"type":"kawaiiEye","cx":425,"cy":400,"r":28}   // ALWAYS use kawaiiEye for cute eyes!
- {"type":"kawaiiSmile","cx":500,"cy":445,"width":64,"style":"cat"}  // style: "cat" | "happy" | "open" | "tiny"
- {"type":"blush","cx":375,"cy":442,"rx":28,"ry":15,"color":"#FF2A6D"}  // put in Step 5!
- {"type":"sparkle","cx":250,"cy":250,"r":28,"color":"#FFD60A"}         // put in Step 5!

CRITICAL ART QUALITY & ZERO-OVERDRAW RULES:
1. STRICT Z-ORDER LAYERING (NEVER let lines cut across foreground shapes!):
   - Every closed shape uses "zOrder": "behind" | "normal" | "front".
   - The renderer automatically masks behind-lines with opaque white under foreground shapes!
   - Therefore: ALWAYS set Head / Lid / Foreground Paws to "zOrder":"front", Main Cup/Torso to "zOrder":"normal", and Body-behind-head / Ears / Wings / Straw / Tail to "zOrder":"behind"!
   - Keep inner details (eyes, smile, pearls, spots, toppings) strictly INSIDE the parent shape with >= 35px margin from outer walls so nothing collides with outlines!
   - Do NOT draw duplicate or redundant overlapping strokes! Every single line must have a clear visual purpose.
2. HIGH-CONTRAST VIBRANT KIDS COLOR PALETTE (NO WASHED-OUT PASTELS!):
   - Kids LOVE bold, bright, punchy, high-contrast cartoon colors that pop on white paper!
   - NEVER use pale pastel/cream washes like #FED7AA, #FDE68A, #E0F2FE, #FCE7F3.
   - ALWAYS pick bold saturated high-contrast hex colors such as:
     * Sunny Yellow: #FFD60A / #FFCA3A
     * Juicy Orange: #FF9F1C / #FF7B00
     * Hot Pink / Berry Red: #FF2A85 / #FF2A6D / #EF233C
     * Electric Sky Blue: #00BBF9 / #0096C7
     * Bright Lime / Grass Green: #4CC900 / #2B9348
     * Pop Purple: #9B5DE5 / #7B2CBF
     * Rich Chocolate / Dark Accent: #3D1808
   - Use contrasting colors between adjacent parts (e.g. bright yellow cup + hot pink lid + electric blue straw + dark chocolate pearls!).
3. 5-STEP KID-FRIENDLY PROGRESSION:
   - Step 1: ONLY 1 to 2 clean starter geometric shapes (head circle + body oval, OR cup trapezoid, OR pizza slice).
   - Step 2: Outer attachments (ears, wings, lid, straw, paws, tail) with correct "zOrder" ("behind" or "front") so ZERO lines overlap!
   - Step 3: Symmetrical "kawaiiEye" pair + centered "kawaiiSmile" cleanly inside the face!
   - Step 4: 3-6 clean non-overlapping details (inner ears, whiskers, pearls, spots, belly patch, stripes).
   - Step 5: 2 bright rosy "blush" ovals (#FF2A6D) + 2-3 bright "sparkle" accents!
`;

export async function generateShortsScript(
  userObjectInput: string,
  options?: { forcedCtaStyle?: CtaStyle; fetchImpl?: typeof fetch; apiKey?: string }
): Promise<ShortsScriptPlan> {
  const ctaStyle = options?.forcedCtaStyle ?? getNextCtaStyle();

  const prompt = `You are an expert kids kawaii illustrator AND viral US YouTube Shorts scriptwriter.
User input (may be Indonesian or English): "${userObjectInput}"

Generate a single JSON object containing BOTH:
A) An ultra-punchy 10-to-15-second US YouTube Shorts narration script (TOTAL spoken words across hook + 5 steps + ctaLine strictly 30-40 words so it fits 10-15s at fast squeaky pace).
B) A complete, adorable, mathematically aligned 5-STEP PROGRAMMATIC VECTOR DRAWING BLUEPRINT of the subject so a 5-year-old can follow along line-by-line!

${BLUEPRINT_DSL_SPEC}

CTA Style required for "ctaLine" (9-13 words): ${buildCtaStyleInstruction(ctaStyle)}

Return ONLY valid JSON (no markdown fences) with this exact structure:
{
  "englishSubject": "cute baby dragon",
  "hook": "Wanna draw a cute dragon in ten seconds?",
  "steps": [
    {"stepNumber":1,"badgeText":"STEP 1: CIRCLES","narration":"Start with two big soft circles!","visualFocus":"head and body circles"},
    {"stepNumber":2,"badgeText":"STEP 2: WINGS & TAIL","narration":"Add tiny wings, horns, and a tail!","visualFocus":"wings, horns, paws, tail"},
    {"stepNumber":3,"badgeText":"STEP 3: KAWAII FACE","narration":"Pop in big sparkly eyes and a smile!","visualFocus":"kawaii eyes and smile"},
    {"stepNumber":4,"badgeText":"STEP 4: DETAILS","narration":"Draw belly stripes and cute spikes!","visualFocus":"belly patch and spikes"},
    {"stepNumber":5,"badgeText":"FINAL COLOR! ✨","narration":"Color it bright green and pink! Boom!","visualFocus":"pastel colors and blush"}
  ],
  "blueprint": {
    "canvasSize": 1000,
    "layoutNotes": "Explain exact centers and attachment points first...",
    "primaryColor": "#86EFAC",
    "accentColor": "#FDE047",
    "stepGroups": [
      {"stepNumber":1,"shapes":[...]},
      {"stepNumber":2,"shapes":[...]},
      {"stepNumber":3,"shapes":[...]},
      {"stepNumber":4,"shapes":[...]},
      {"stepNumber":5,"shapes":[...]}
    ]
  },
  "ctaLine": "...",
  "ctaBannerText": "SUBSCRIBE OR ELSE! 👇",
  "youtubeMeta": {
    "title": "Easy Cute ... Drawing in 10 Seconds! ✏️✨",
    "description": "Learn how to draw a super cute ... step-by-step in 10 seconds! Comment what I should draw next!",
    "hashtags": ["#howtodraw","#kawaiidrawing","#easydrawing","#drawingtutorial","#shorts"]
  }
}`;

  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.72,
      responseMimeType: 'application/json',
    },
  };

  const { data } = await callGeminiGenerateContent(APP_CONFIG.models.text, body, {
    fetchImpl: options?.fetchImpl,
    apiKey: options?.apiKey,
  });

  const textPart = data.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text;
  if (!textPart) {
    throw new Error('Gemini tidak mengembalikan script & blueprint JSON.');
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
 * Regenerates ONLY the programmatic 5-step vector drawing blueprint (fast ~3s Gemini Text call)
 * while keeping the user's current narration, CTA, and 9:16 video frame intact!
 */
export async function regenerateVectorBlueprint(
  currentScript: ShortsScriptPlan,
  options?: { fetchImpl?: typeof fetch; apiKey?: string }
): Promise<VectorDrawingBlueprint> {
  const prompt = `Create a fresh, super adorable, slightly different cute kawaii 5-step programmatic vector drawing blueprint for "${currentScript.englishSubject}" that matches these 5 tutorial steps:
1. ${currentScript.steps[0].narration}
2. ${currentScript.steps[1].narration}
3. ${currentScript.steps[2].narration}
4. ${currentScript.steps[3].narration}
5. ${currentScript.steps[4].narration}

${BLUEPRINT_DSL_SPEC}

Return ONLY valid JSON for the blueprint object:
{"canvasSize":1000,"layoutNotes":"...","primaryColor":"#...","accentColor":"#...","stepGroups":[{"stepNumber":1,"shapes":[...]},...]}`;

  const { data } = await callGeminiGenerateContent(
    APP_CONFIG.models.text,
    {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.88,
        responseMimeType: 'application/json',
      },
    },
    options
  );

  const textPart = data.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text;
  if (!textPart) {
    throw new Error('Gemini tidak mengembalikan blueprint gambar baru.');
  }
  const cleaned = textPart.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
  const parsed = JSON.parse(cleaned) as unknown;
  return sanitizeVectorBlueprint(parsed, currentScript.englishSubject);
}

/**
 * Generates an instant offline demo script + rich programmatic vector blueprint (Local Dev Demo Mode).
 */
export function buildDemoScriptPlan(rawInput: string, forcedCtaStyle?: CtaStyle): ShortsScriptPlan {
  const style = forcedCtaStyle ?? getNextCtaStyle();
  const clean = rawInput.trim() || 'cute chubby cat';
  const fb = CTA_FALLBACK_LINES[style];
  const blueprint = getDemoVectorBlueprint(clean);
  const lower = clean.toLowerCase();

  const stepNarration2 = lower.includes('boba')
    ? 'Add the cute pastel lid and straw!'
    : lower.includes('frog')
      ? 'Add two big round frog eyes and feet!'
      : lower.includes('ghost')
        ? 'Add two tiny wavy little arms!'
        : 'Add cute ears, paws, and a curly tail!';

  const stepNarration4 = lower.includes('boba')
    ? 'Drop in yummy round boba pearls!'
    : lower.includes('frog')
      ? 'Draw the cute soft belly and nose!'
      : lower.includes('ghost')
        ? 'Add cute floating little stars nearby!'
        : 'Add inner ears and cute little whiskers!';

  return sanitizeScriptPlan(
    {
      englishSubject: clean,
      hook: `Wanna draw a ${clean} in ten seconds?`,
      steps: [
        {
          stepNumber: 1,
          badgeText: 'STEP 1: BASIC SHAPE',
          narration: 'Start with simple round shapes first!',
          visualFocus: 'basic starter geometric shapes',
        },
        {
          stepNumber: 2,
          badgeText: 'STEP 2: OUTER PARTS',
          narration: stepNarration2,
          visualFocus: 'outer attachments anchored to Step 1',
        },
        {
          stepNumber: 3,
          badgeText: 'STEP 3: KAWAII FACE',
          narration: 'Pop in big sparkly eyes and a smile!',
          visualFocus: 'glossy kawaii eyes and happy mouth',
        },
        {
          stepNumber: 4,
          badgeText: 'STEP 4: DETAILS',
          narration: stepNarration4,
          visualFocus: 'cute finishing details',
        },
        {
          stepNumber: 5,
          badgeText: 'FINAL COLOR! ✨',
          narration: 'Color inside the lines and blush! Boom!',
          visualFocus: 'bright pastel coloring, rosy cheeks, and sparkles',
        },
      ],
      blueprint,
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
