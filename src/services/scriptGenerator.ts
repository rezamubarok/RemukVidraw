import { APP_CONFIG } from '../config/appConfig';
import {
  getDemoVectorBlueprint,
  sanitizeVectorBlueprint,
} from '../engine/vectorDrawingEngine';
import type {
  CtaStyle,
  DrawingStepPlan,
  ShortsScriptPlan,
} from '../types/project';
import { callGeminiGenerateContent } from './geminiClient';

export const CTA_STYLES: readonly CtaStyle[] = [
  'subject_curse',
  'name_challenge',
  'subscribe_dare',
  'next_vote',
  'save_or_forget',
  'artist_flex',
] as const;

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

export function buildDynamicFallbackCta(
  style: CtaStyle,
  subject: string
): { line: string; banner: string; commentPrompt: string } {
  const shortObj = subject.replace(/^cute\s+/i, '').trim() || 'drawing';
  const upperObj = shortObj.toUpperCase().slice(0, 14);

  switch (style) {
    case 'subject_curse':
      return {
        line: `Tap SUBSCRIBE right now or this ${shortObj} steals your snacks tonight! Drop what I draw next!`,
        banner: `SUB FOR ${upperObj}! 🔥`,
        commentPrompt: `💬 WHAT SHOULD I DRAW NEXT?`,
      };
    case 'name_challenge':
      return {
        line: `Quick! Smash SUBSCRIBE and name this little ${shortObj} in the comments right now!`,
        banner: `NAME THIS ${upperObj}! 👇`,
        commentPrompt: `💬 DROP A NAME BELOW!`,
      };
    case 'subscribe_dare':
      return {
        line: `I dare you to hit LIKE and SUBSCRIBE before this video loops! Comment your dream drawing!`,
        banner: `BEAT THE LOOP! ⚡`,
        commentPrompt: `💬 DARE ACCEPTED? COMMENT!`,
      };
    case 'next_vote':
      return {
        line: `Hold up! Hit SUBSCRIBE right now and comment one word—top comment gets drawn tomorrow!`,
        banner: `TOP COMMENT WINS! 🏆`,
        commentPrompt: `💬 VOTE NEXT DRAWING!`,
      };
    case 'save_or_forget':
      return {
        line: `Don't scroll away empty-handed! Hit SUBSCRIBE to save this trick and rate it one to ten!`,
        banner: `RATE IT 1–10! ⭐`,
        commentPrompt: `💬 DROP YOUR SCORE BELOW!`,
      };
    case 'artist_flex':
      return {
        line: `Easy, right? Smash SUBSCRIBE right now if you could draw this ${shortObj} and tell me what's next!`,
        banner: `SMASH SUBSCRIBE! 💥`,
        commentPrompt: `💬 COULD YOU DRAW THIS?`,
      };
  }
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
      badgeText: 'STEP 1: BASIC SHAPE',
      narration: 'Start with simple basic shapes first!',
      visualFocus: 'basic starter geometric shapes',
    },
    {
      stepNumber: 2,
      badgeText: 'STEP 2: OUTER PARTS',
      narration: 'Now add the main outer parts!',
      visualFocus: 'outer silhouette parts, limbs, stems, or attachments',
    },
    {
      stepNumber: 3,
      badgeText: 'STEP 3: KEY FEATURES',
      narration: 'Draw the main recognizable features now!',
      visualFocus: 'eyes and natural mouth for animals, OR natural patterns/parts for fruits and objects',
    },
    {
      stepNumber: 4,
      badgeText: 'STEP 4: DETAILS',
      narration: 'Add the fun little finishing details!',
      visualFocus: 'scales, teeth, leaf veins, seeds, highlights, or iconic details',
    },
    {
      stepNumber: 5,
      badgeText: 'FINAL COLOR! ✨',
      narration: 'Color inside the lines nice and bright! Boom!',
      visualFocus: 'bold bright high-contrast colors and finishing shine',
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

  const ctaFallback = buildDynamicFallbackCta(forcedCtaStyle, subject);
  const ctaLine =
    typeof raw.ctaLine === 'string' && raw.ctaLine.trim()
      ? raw.ctaLine.trim()
      : ctaFallback.line;
  const ctaBannerText =
    typeof raw.ctaBannerText === 'string' && raw.ctaBannerText.trim()
      ? raw.ctaBannerText.trim().toUpperCase().slice(0, 26)
      : ctaFallback.banner;
  const ctaCommentPrompt =
    typeof raw.ctaCommentPrompt === 'string' && raw.ctaCommentPrompt.trim()
      ? raw.ctaCommentPrompt.trim().toUpperCase().slice(0, 32)
      : ctaFallback.commentPrompt;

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
      : ['#howtodraw', '#easydrawing', '#drawingtutorial', '#stepbystepdrawing', '#shorts'];

  const capitalizedSubject = subject.replace(/\b\w/g, (c) => c.toUpperCase());
  const title =
    typeof rawMeta.title === 'string' && rawMeta.title.trim()
      ? rawMeta.title.trim()
      : `How to Draw a ${capitalizedSubject} in 10 Seconds! ✏️✨`;

  const description =
    typeof rawMeta.description === 'string' && rawMeta.description.trim()
      ? rawMeta.description.trim()
      : `Easy step-by-step ${subject} drawing tutorial for beginners! Save this to practice later and comment what I should draw next!\n\n${hashtags.join(' ')}`;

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
    ctaCommentPrompt,
    youtubeMeta: {
      title,
      description,
      hashtags,
    },
  };
}

function buildCtaStyleInstruction(style: CtaStyle, subjectInput: string): string {
  switch (style) {
    case 'subject_curse':
      return `Playful, hilarious subject-specific threat tied directly to "${subjectInput}" (NEVER use cliché "potato" — invent a funny unique consequence about "${subjectInput}" and push them to hit SUBSCRIBE right now!).`;
    case 'name_challenge':
      return `High-energy naming challenge: demand viewers hit SUBSCRIBE right now and invent a hilarious name for this "${subjectInput}" in the comments!`;
    case 'subscribe_dare':
      return `Fast countdown dare: challenge viewers to smash LIKE & SUBSCRIBE before the video loops back to the start, plus drop their next drawing challenge!`;
    case 'next_vote':
      return `Aggressive viewer-takeover vote: tell viewers to hit SUBSCRIBE immediately and comment one object—promise top comment gets drawn next!`;
    case 'save_or_forget':
      return `Urgent rating & save push: demand they hit SUBSCRIBE so they don't lose this easy "${subjectInput}" trick and rate it 1 to 10 in comments!`;
    case 'artist_flex':
      return `Confident playful flex: ask if they can beat this 10-second "${subjectInput}", push them to smash SUBSCRIBE right now and drop a harder challenge below!`;
  }
}

export const BLUEPRINT_DSL_SPEC = `
PROGRAMMATIC VECTOR DRAWING DSL (Coordinate space: 1000x1000, center is (500, 500), keep drawing cleanly inside x=160..840, y=160..840):
Available shape objects inside blueprint.stepGroups[].shapes:
- {"type":"path","commands":[{"op":"M","x":380,"y":520},{"op":"Q","cx":360,"cy":720,"x":520,"y":780},{"op":"Q","cx":680,"cy":720,"x":620,"y":520},{"op":"Z"}],"fillColor":"#00BBF9","zOrder":"behind"}  // BEST for organic curves: crocodile snout/tail, fruit silhouettes, leaves, flowing hair, mermaid tails, fins, dresses, wings, crowns!
- {"type":"circle","cx":500,"cy":400,"r":170,"fillColor":"#FF9F1C","zOrder":"front"}
- {"type":"ellipse","cx":500,"cy":640,"rx":155,"ry":130,"rotationDeg":0,"fillColor":"#FF9F1C","zOrder":"behind"}
- {"type":"roundRect","x":310,"y":320,"w":380,"h":56,"r":26,"fillColor":"#FF2A85","zOrder":"front"}
- {"type":"polygon","points":[[340,355],[660,355],[615,765],[385,765]],"smooth":false,"close":true,"fillColor":"#FFCA3A","zOrder":"normal"}
- {"type":"quad","x1":360,"y1":290,"cx":330,"cy":160,"x2":450,"y2":250,"close":true,"fillColor":"#FF7B00","zOrder":"behind"}  // Open curves (without close:true) NEVER get filled!
- {"type":"cubic","x1":640,"y1":690,"cx1":790,"cy1":680,"cx2":785,"cy2":530,"x2":710,"y2":565,"zOrder":"behind"}  // Open curve stroke only — NEVER add fillColor to an open tail/arc!
- {"type":"arc","cx":500,"cy":500,"r":90,"startAngleDeg":20,"endAngleDeg":160}
- {"type":"line","x1":300,"y1":420,"x2":230,"y2":410}
- {"type":"kawaiiEye","cx":425,"cy":400,"r":24}  // REQUIRED for ALL living creatures/animals/characters (tiger, cat, dog, mermaid, fish, bird, etc.)!
- {"type":"kawaiiSmile","cx":500,"cy":445,"width":56,"style":"happy"}  // For living creatures without a separate snout/beak (use "cat" for cats/tigers/lions/bunnies/bears; NEVER add second mouth if animal already has crocodile jaw or bird beak!)
- {"type":"blush","cx":375,"cy":442,"rx":24,"ry":13,"color":"#FF2A6D"}  // OPTIONAL! ONLY for cute/kawaii characters — NEVER on fruits, objects, crocodiles, sharks, or vehicles!
- {"type":"sparkle","cx":250,"cy":250,"r":26,"color":"#FFD60A"}

CRITICAL ART STYLE, ANATOMY & ZERO-OVERDRAW RULES:
1. LIVING CREATURES MUST ALWAYS HAVE A CLEAR FACE (EYES + 1 MOUTH!):
   - ALL animals, people, & characters (tiger, lion, cat, dog, crocodile, dragon, fish, bird, mermaid, etc.) MUST have clearly visible eyes AND exactly ONE species-accurate mouth/jaw/beak!
   - Tiger / Lion / Cat / Bunny / Bear: MUST include 2 clear "kawaiiEye" + cute nose + 1 "kawaiiSmile" (style "cat" or "happy") cleanly visible in front of the muzzle!
   - Crocodile / Alligator / Dinosaur / Shark: 2 eyes + ONE long snout/jaw line with crisp white triangular teeth — NEVER add a second "kawaiiSmile"!
   - Bird / Duck / Penguin / Owl: 2 eyes + ONE beak — NEVER add a second "kawaiiSmile"!
   - Mermaid / Human / Princess: 2 eyes + ONE gentle "happy" smile — NEVER a "cat" ("w") mouth!
2. NATURAL STYLE FOR FRUITS & INANIMATE OBJECTS (NO FORCED FACE!):
   - FRUITS, VEGETABLES, PLANTS, FLOWERS, FOOD, VEHICLES, BUILDINGS, & INANIMATE OBJECTS (e.g. apple, banana, watermelon, strawberry, car, house, tree, flower, cake): Draw them CLEANLY and NATURALLY in bold children's-book illustration style — **ZERO eyes, ZERO mouth, ZERO blush!** ONLY add a cute face if the user explicitly typed words like "kawaii", "cute smiling", "berwajah", or "lucu tersenyum".
3. NEVER FILL OPEN CURVES OR EMPTY SPACE (CRITICAL FOR TAILS & ARCS!):
   - NEVER put "fillColor" on open curves (open "quad", open "cubic", "arc", "line", open "polygon" with close:false, or open "path" without "Z")!
   - To draw a thick colored tail (e.g. tiger/cat/crocodile tail), draw a **CLOSED "path"** tracing BOTH the outer and inner edges of the tail and ending with {"op":"Z"}; OR draw a clean un-filled curved line ("cubic"/"quad" with NO "fillColor" and thick lineWidth like 18)!
4. STRICT Z-ORDER LAYERING (NEVER let lines cut across foreground shapes!):
   - Every closed shape uses "zOrder": "behind" | "normal" | "front".
   - Set Foreground Head / Snout / Lid / Bangs to "zOrder":"front", Main Body / Fruit Base to "zOrder":"normal", and Back Hair / Tail / Behind-Ears / Legs / Wings / Stem / Leaf to "zOrder":"behind".
   - Keep inner details strictly INSIDE the parent shape with >= 30px margin from outer walls.
5. HIGH-CONTRAST VIBRANT KIDS COLOR PALETTE (NO WASHED-OUT PASTELS!):
   - ALWAYS pick bold saturated high-contrast hex colors (#FFD60A, #FFCA3A, #FF9F1C, #FF7B00, #FF2A85, #FF2A6D, #EF233C, #00BBF9, #4CC900, #2EC400, #9B5DE5, #3D1808, #FFB77B).
   - Use contrasting colors between adjacent parts!
6. 5-STEP KID-FRIENDLY PROGRESSION:
   - Step 1: ONLY 1 to 2 clean starter geometric shapes (main body/head base OR main fruit/object outline).
   - Step 2: Outer attachments & structure (snout, ears, tail, limbs, fins, hair OR stem, leaf, wheels, roof) with correct "zOrder" so ZERO lines overlap.
   - Step 3: Main features — For ALL animals/characters: clearly visible eyes + ONE species-accurate mouth/jaw/beak. For fruits/plants/objects (unless kawaii requested): natural inner features/patterns (seeds, rind bands, glossy highlight shape, windows, petals) — NO face!
   - Step 4: 3-6 clean non-overlapping iconic details (tiger stripes & nose, crocodile teeth & dorsal ridges, fruit shine/seeds/leaf veins, scales, crown).
   - Step 5: 2-3 bright "sparkle" accents (and "blush" ONLY if appropriate for a cute character — NEVER on plain fruits, vehicles, objects, or reptiles).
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

FRESH, NON-MONOTONOUS AGGRESSIVE US CTA REQUIREMENT:
- Style for this video: ${buildCtaStyleInstruction(ctaStyle, userObjectInput)}
- "ctaLine": 9-13 punchy spoken words tailored specifically to "${userObjectInput}".
- "ctaBannerText": 2-4 bold uppercase words + 1 emoji for the red Subscribe button overlay (MUST be fresh & unique — NEVER repeat generic "SUBSCRIBE OR ELSE!").
- "ctaCommentPrompt": 3-5 bold uppercase words with 1 emoji for the interactive comment-bait pill below the button (tailored to "${userObjectInput}", e.g. "💬 NAME THIS DRAGON!", "💬 RATE IT 1-10!", "💬 PICK NEXT FLAVOR!").

Return ONLY valid JSON (no markdown fences) with this exact structure:
{
  "englishSubject": "...",
  "hook": "...",
  "steps": [
    {"stepNumber":1,"badgeText":"STEP 1: ...","narration":"...","visualFocus":"..."},
    {"stepNumber":2,"badgeText":"STEP 2: ...","narration":"...","visualFocus":"..."},
    {"stepNumber":3,"badgeText":"STEP 3: ...","narration":"...","visualFocus":"..."},
    {"stepNumber":4,"badgeText":"STEP 4: ...","narration":"...","visualFocus":"..."},
    {"stepNumber":5,"badgeText":"FINAL COLOR! ✨","narration":"...","visualFocus":"..."}
  ],
  "blueprint": {
    "canvasSize": 1000,
    "layoutNotes": "...",
    "primaryColor": "#...",
    "accentColor": "#...",
    "stepGroups": [
      {"stepNumber":1,"shapes":[...]},
      {"stepNumber":2,"shapes":[...]},
      {"stepNumber":3,"shapes":[...]},
      {"stepNumber":4,"shapes":[...]},
      {"stepNumber":5,"shapes":[...]}
    ]
  },
  "ctaLine": "...",
  "ctaBannerText": "...",
  "ctaCommentPrompt": "...",
  "youtubeMeta": {
    "title": "...",
    "description": "...",
    "hashtags": ["#howtodraw","#kawaiidrawing","#easydrawing","#drawingtutorial","#shorts"]
  }
}`;

  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.82,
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
 * Phase 2 (After Gemini Vision verifies the finished drawing!):
 * Takes the already-verified master drawing + its rendered PNG, and writes the synced 5-step
 * kid-friendly narration, fresh non-monotonous aggressive CTA, and YouTube metadata!
 */
export async function buildTutorialPlanFromVerifiedDrawing(
  rawInput: string,
  englishSubject: string,
  verifiedBlueprint: ShortsScriptPlan['blueprint'],
  finalPngBase64?: string,
  options?: { forcedCtaStyle?: CtaStyle; fetchImpl?: typeof fetch; apiKey?: string }
): Promise<ShortsScriptPlan> {
  const ctaStyle = options?.forcedCtaStyle ?? getNextCtaStyle();

  const stepSummary = verifiedBlueprint.stepGroups
    .map((g) => `Step ${g.stepNumber}: ${g.shapes.map((s) => s.type).join(', ')}`)
    .join('\n');

  const prompt = `You are a viral US YouTube Shorts scriptwriter for a cute kids drawing tutorial channel.
We ALREADY generated and Vision-verified the finished drawing of: "${englishSubject}".

Here is the verified 5-step drawing structure that will be animated line-by-line:
${stepSummary}

Task:
Write an ultra-punchy 10-to-15-second American English narration script that matches each of those 5 drawing steps accurately!
- TOTAL spoken words across hook + 5 step narrations + ctaLine MUST be strictly 30-40 words (so it fits 10-15s at fast squeaky speed!).
- "hook": 5-7 words instant scroll-stopper.
- "steps": EXACTLY 5 step entries (stepNumber 1..5), each with short uppercase "badgeText" (<= 20 chars) and 4-6 word "narration" matching what is actually drawn in that step.
- FRESH, NON-MONOTONOUS AGGRESSIVE US CTA:
  * Style: ${buildCtaStyleInstruction(ctaStyle, englishSubject)}
  * "ctaLine": 9-13 punchy spoken words tailored specifically to "${englishSubject}".
  * "ctaBannerText": 2-4 uppercase words + 1 emoji for the red Subscribe overlay button (unique & fresh!).
  * "ctaCommentPrompt": 3-5 uppercase words + 1 emoji for the comment pill below (tailored to "${englishSubject}").
- "youtubeMeta": viral US YT Shorts "title" (<70 chars with emoji), short "description", and 5-6 focused "hashtags".

Return ONLY valid JSON:
{
  "englishSubject": "${englishSubject}",
  "hook": "...",
  "steps": [
    {"stepNumber":1,"badgeText":"STEP 1: ...","narration":"...","visualFocus":"..."},
    {"stepNumber":2,"badgeText":"STEP 2: ...","narration":"...","visualFocus":"..."},
    {"stepNumber":3,"badgeText":"STEP 3: ...","narration":"...","visualFocus":"..."},
    {"stepNumber":4,"badgeText":"STEP 4: ...","narration":"...","visualFocus":"..."},
    {"stepNumber":5,"badgeText":"FINAL COLOR! ✨","narration":"...","visualFocus":"..."}
  ],
  "ctaLine": "...",
  "ctaBannerText": "...",
  "ctaCommentPrompt": "...",
  "youtubeMeta": {
    "title": "...",
    "description": "...",
    "hashtags": ["#howtodraw","#kawaiidrawing","#easydrawing","#drawingtutorial","#shorts"]
  }
}`;

  const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [
    { text: prompt },
  ];
  if (finalPngBase64) {
    parts.push({ inlineData: { mimeType: 'image/png', data: finalPngBase64 } });
  }

  const { data } = await callGeminiGenerateContent(
    APP_CONFIG.models.text,
    {
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.85,
        responseMimeType: 'application/json',
      },
    },
    { fetchImpl: options?.fetchImpl, apiKey: options?.apiKey }
  );

  const textPart = data.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text;
  if (!textPart) {
    throw new Error('Gemini tidak mengembalikan narasi & metadata.');
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(textPart) as Record<string, unknown>;
  } catch {
    const cleaned = textPart.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    parsed = JSON.parse(cleaned) as Record<string, unknown>;
  }

  const plan = sanitizeScriptPlan(parsed, rawInput, ctaStyle);
  // Lock in the EXACT Vision-verified blueprint!
  return {
    ...plan,
    englishSubject,
    blueprint: verifiedBlueprint,
  };
}

/**
 * Helper used in unit tests to construct a valid sample plan deterministically.
 */
export function buildDemoScriptPlan(rawInput: string, forcedCtaStyle?: CtaStyle): ShortsScriptPlan {
  const style = forcedCtaStyle ?? getNextCtaStyle();
  const clean = rawInput.trim() || 'cute chubby cat';
  const cta = buildDynamicFallbackCta(style, clean);
  const blueprint = getDemoVectorBlueprint(clean);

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
          narration: 'Add cute ears, paws, and a curly tail!',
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
          narration: 'Add the fun little finishing details!',
          visualFocus: 'cute finishing details',
        },
        {
          stepNumber: 5,
          badgeText: 'FINAL COLOR! ✨',
          narration: 'Color inside the lines and blush! Boom!',
          visualFocus: 'bold bright colors, rosy cheeks, and sparkles',
        },
      ],
      blueprint,
      ctaLine: cta.line,
      ctaBannerText: cta.banner,
      ctaCommentPrompt: cta.commentPrompt,
      youtubeMeta: {
        title: `Easy ${/^cute\b/i.test(clean) ? '' : 'Cute '}${clean.replace(/\b\w/g, (c) => c.toUpperCase())} Drawing in 10 Seconds! ✏️✨`,
        description: `Learn how to draw a super ${/^cute\b/i.test(clean) ? '' : 'cute '}kawaii ${clean} step-by-step in 10 seconds!`,
        hashtags: ['#howtodraw', '#kawaiidrawing', '#easydrawing', '#drawingtutorial', '#shorts'],
      },
    },
    rawInput,
    style
  );
}
