import { APP_CONFIG } from '../config/appConfig';
import type { ShortsScriptPlan, VideoTimeline } from '../types/project';
import { drawPrecisionDrawingHand } from './handRenderer';
import {
  renderProgrammaticVectorStage,
  type CompiledVectorDrawing,
  type VectorPenCursor,
} from './vectorDrawingEngine';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  targetW: number,
  targetH: number
): void {
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const targetRatio = targetW / targetH;
  let drawW = targetW;
  let drawH = targetH;
  let dx = 0;
  let dy = 0;

  if (imgRatio > targetRatio) {
    drawW = targetH * imgRatio;
    dx = (targetW - drawW) / 2;
  } else {
    drawH = targetW / imgRatio;
    dy = (targetH - drawH) / 2;
  }
  ctx.drawImage(img, dx, dy, drawW, drawH);
}

export interface RenderFrameOptions {
  showSafeZoneOverlay?: boolean;
  frameBgImage?: HTMLImageElement | null;
}

/**
 * Pure deterministic 1080x1920 renderer for RemukVidraw:
 * - Layer 1: AI-Generated 9:16 Decorative Video Frame / Bingkai (from Gemini Image)
 * - Layer 2: Crisp White Sketchbook Paper Card centered inside YT Shorts Safe Zone
 * - Layer 3: 100% Programmatic Multi-Step Vector Drawing (from Gemini Text) drawn line-by-line
 * - Layer 4: Sleek Floating Pencil (Steps 1-4) & Pink Brush Marker (Step 5) locked at 0.0px error
 * - Layer 5: Bold Karaoke Captions & Aggressive US CTA Banner
 */
export function renderShortsFrame(
  ctx: CanvasRenderingContext2D,
  timeSec: number,
  script: ShortsScriptPlan,
  timeline: VideoTimeline,
  compiledDrawing: CompiledVectorDrawing,
  options?: RenderFrameOptions
): void {
  const W = APP_CONFIG.video.width;
  const H = APP_CONFIG.video.height;

  const t = Math.max(0, Math.min(timeline.totalDurationSec, timeSec));
  const seg =
    timeline.segments.find((s) => t >= s.startTime && t < s.endTime) ||
    timeline.segments[timeline.segments.length - 1];

  const segElapsed = Math.max(0, t - seg.startTime);
  const segDuration = Math.max(0.1, seg.endTime - seg.startTime);
  const segProgress = clamp01(segElapsed / segDuration);

  // 1. Layer 1: AI-Generated 9:16 Video Frame / Bingkai (or warm fallback backdrop)
  if (options?.frameBgImage) {
    drawImageCover(ctx, options.frameBgImage, W, H);
    // Subtle translucent wash to guarantee top badges & bottom captions stay ultra-legible over any AI frame
    ctx.fillStyle = 'rgba(255, 253, 247, 0.14)';
    ctx.fillRect(0, 0, W, H);
  } else {
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, '#FFFBEB');
    bgGrad.addColorStop(0.5, '#FFFDF7');
    bgGrad.addColorStop(1, '#FEF3C7');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);
  }

  // 2. Top 5-Step Progress Indicator Bar (Safe Zone y = 128)
  const activeStepNum =
    seg.id === 'hook'
      ? 0
      : seg.id === 'cta'
        ? 5
        : Number(seg.id.replace('step', '')) || 1;

  const pillCount = 5;
  const barW = 780;
  const barX = (W - barW) / 2;
  const barY = 128;
  const gap = 14;
  const pillW = (barW - gap * (pillCount - 1)) / pillCount;
  const pillH = 18;

  // Soft translucent pill backing so progress bar pops cleanly on rich AI video frames
  drawRoundedRect(ctx, barX - 16, barY - 10, barW + 32, pillH + 20, 18);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.fill();

  for (let i = 0; i < pillCount; i++) {
    const px = barX + i * (pillW + gap);
    const completed = i + 1 < activeStepNum || seg.id === 'cta';
    const isCurrent = i + 1 === activeStepNum && seg.id !== 'cta';

    drawRoundedRect(ctx, px, barY, pillW, pillH, 9);
    ctx.fillStyle = completed ? '#F59E0B' : 'rgba(15, 23, 42, 0.14)';
    ctx.fill();

    if (isCurrent) {
      drawRoundedRect(ctx, px, barY, Math.max(16, pillW * segProgress), pillH, 9);
      ctx.fillStyle = '#EC4899';
      ctx.fill();
    }
  }

  // 3. Animated Step / Hook Pill Badge (y = 224)
  const badgePop = easeOutBack(Math.min(1, segElapsed / 0.24));
  ctx.save();
  ctx.translate(W / 2, 224);
  ctx.scale(0.84 + 0.16 * badgePop, 0.84 + 0.16 * badgePop);

  const badgeText = seg.badgeText;
  ctx.font = '700 44px "Fredoka", "Plus Jakarta Sans", sans-serif';
  const textMetrics = ctx.measureText(badgeText);
  const badgePadX = 48;
  const badgeW = Math.min(900, textMetrics.width + badgePadX * 2);
  const badgeH = 82;

  drawRoundedRect(ctx, -badgeW / 2 + 6, -badgeH / 2 + 8, badgeW, badgeH, 41);
  ctx.fillStyle = '#111827';
  ctx.fill();

  drawRoundedRect(ctx, -badgeW / 2, -badgeH / 2, badgeW, badgeH, 41);
  ctx.fillStyle =
    seg.id === 'cta'
      ? '#EF4444'
      : seg.id === 'step5'
        ? '#10B981'
        : seg.id === 'hook'
          ? '#F59E0B'
          : '#3B82F6';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#111827';
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, 0, 2);
  ctx.restore();

  // 4. Center Sketchbook Paper Card (900x900 centered cleanly inside the AI Bingkai!)
  const cardSize = 900;
  const cardX = (W - cardSize) / 2;
  const cardY = 320;
  const cardR = 46;
  const artPad = 24;
  const artX = cardX + artPad;
  const artY = cardY + artPad;
  const artSize = cardSize - artPad * 2;

  // Soft elevation shadow over the AI frame
  drawRoundedRect(ctx, cardX + 14, cardY + 18, cardSize, cardSize, cardR);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.fill();

  // Pure bright white sketchbook paper
  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardSize, cardSize, cardR);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.clip();

  // Delicate notebook micro-dots inside the white paper for authentic craft feel
  ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
  for (let px = cardX + 46; px < cardX + cardSize - 24; px += 46) {
    for (let py = cardY + 46; py < cardY + cardSize - 24; py += 46) {
      ctx.beginPath();
      ctx.arc(px, py, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  let activeCursor: VectorPenCursor | null = null;
  let toolExitBlend = 0;

  if (seg.id === 'hook' || seg.id === 'cta') {
    const pulse =
      seg.id === 'hook' ? 1.0 + 0.04 * Math.sin(t * 7.5) : 1.01 + 0.025 * Math.sin(t * 8.5);
    const dw = artSize * pulse;
    const dx = artX + (artSize - dw) / 2;
    const dy = artY + (artSize - dw) / 2;
    renderProgrammaticVectorStage(ctx, compiledDrawing, 'final', 1, dx, dy, dw, t);
  } else if (seg.id === 'step1' || seg.id === 'step2' || seg.id === 'step3' || seg.id === 'step4') {
    const stageNum = Number(seg.id.replace('step', '')) as 1 | 2 | 3 | 4;
    activeCursor = renderProgrammaticVectorStage(
      ctx,
      compiledDrawing,
      stageNum,
      segProgress,
      artX,
      artY,
      artSize,
      t
    );
  } else if (seg.id === 'step5') {
    const colorProgress = clamp01(segProgress / 0.88);
    toolExitBlend = segProgress > 0.88 ? clamp01((segProgress - 0.88) / 0.12) : 0;
    activeCursor = renderProgrammaticVectorStage(
      ctx,
      compiledDrawing,
      5,
      colorProgress,
      artX,
      artY,
      artSize,
      t
    );
  }

  ctx.restore();

  // Crisp comic outline around the white sketchbook card
  drawRoundedRect(ctx, cardX, cardY, cardSize, cardSize, cardR);
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#111827';
  ctx.stroke();

  // Cute pastel washi-tape corners securing the white paper onto the AI video frame
  ctx.save();
  ctx.translate(cardX + 55, cardY + 6);
  ctx.rotate(-0.42);
  ctx.fillStyle = 'rgba(251, 113, 133, 0.78)';
  ctx.fillRect(-52, -16, 104, 32);
  ctx.restore();

  ctx.save();
  ctx.translate(cardX + cardSize - 55, cardY + 6);
  ctx.rotate(0.42);
  ctx.fillStyle = 'rgba(56, 189, 248, 0.78)';
  ctx.fillRect(-52, -16, 104, 32);
  ctx.restore();

  // 4B. SLEEK FLOATING PENCIL / PINK BRUSH MARKER (NO HAND — 0.0px error!)
  if (activeCursor && toolExitBlend < 1) {
    const exitDx = toolExitBlend * toolExitBlend * 320;
    const exitDy = -toolExitBlend * toolExitBlend * 260;
    drawPrecisionDrawingHand(ctx, {
      tipX: activeCursor.tipX + exitDx,
      tipY: activeCursor.tipY + exitDy,
      liftAmount: Math.max(activeCursor.liftAmount, toolExitBlend),
      strokeAngleRad: activeCursor.angleRad,
      isColorMarker: activeCursor.isColorMarker,
      markerColor: activeCursor.markerColor,
      scale: 1.05,
    });
  }

  // 5. Bold Word-by-Word Karaoke Captions (Safe Zone y = 1365)
  const activeCue = timeline.captions.find((c) => t >= c.startTime && t < c.endTime);
  if (activeCue && activeCue.words.length > 0) {
    const cueDur = Math.max(0.08, activeCue.endTime - activeCue.startTime);
    const cueProgress = clamp01((t - activeCue.startTime) / cueDur);
    const activeWordIdx = Math.min(
      activeCue.words.length - 1,
      Math.floor(cueProgress * activeCue.words.length)
    );

    const baseFontSize = activeCue.isCta ? 68 : 74;
    ctx.font = `700 ${baseFontSize}px "Fredoka", "Plus Jakarta Sans", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    const wordSpace = 22;
    const widths = activeCue.words.map((w) => ctx.measureText(w.toUpperCase()).width);
    const totalW =
      widths.reduce((a, b) => a + b, 0) + wordSpace * Math.max(0, activeCue.words.length - 1);

    const maxLineW = 880;
    const lineScale = totalW > maxLineW ? maxLineW / totalW : 1;

    const captionY = activeCue.isCta ? 1335 : 1385;
    ctx.save();
    ctx.translate(W / 2, captionY);
    ctx.scale(lineScale, lineScale);

    let cursorX = -totalW / 2;
    activeCue.words.forEach((word, idx) => {
      const upper = word.toUpperCase();
      const wWidth = widths[idx];
      const isSpoken = idx === activeWordIdx;

      ctx.save();
      const wordCenterX = cursorX + wWidth / 2;
      ctx.translate(wordCenterX, 0);
      if (isSpoken) {
        const pop = 1.13 + 0.04 * Math.sin(t * 28);
        ctx.scale(pop, pop);
      }

      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 18;
      ctx.strokeStyle = '#090D16';
      ctx.strokeText(upper, 0, 0);

      ctx.fillStyle = isSpoken
        ? activeCue.isCta
          ? '#FEF08A'
          : '#FFE033'
        : '#FFFFFF';
      ctx.fillText(upper, 0, 0);
      ctx.restore();

      cursorX += wWidth + wordSpace;
    });
    ctx.restore();
  }

  // 6. Aggressive CTA Banner + Comment Bait (Last 2.5–3s!)
  if (seg.id === 'cta') {
    const ctaPop = easeOutBack(Math.min(1, segElapsed / 0.25));
    const pulse = 1 + 0.055 * Math.sin(t * 15);
    const bannerY = 1520;

    ctx.save();
    ctx.translate(W / 2 - 30, bannerY);
    ctx.scale(ctaPop * pulse, ctaPop * pulse);

    const ctaText = script.ctaBannerText || 'SUBSCRIBE NOW! 👇';
    ctx.font = '700 50px "Fredoka", "Plus Jakarta Sans", sans-serif';
    const tw = ctx.measureText(ctaText).width;
    const bw = Math.min(760, tw + 110);
    const bh = 104;

    drawRoundedRect(ctx, -bw / 2 + 8, -bh / 2 + 10, bw, bh, 52);
    ctx.fillStyle = '#090D16';
    ctx.fill();

    drawRoundedRect(ctx, -bw / 2, -bh / 2, bw, bh, 52);
    ctx.fillStyle = '#EF4444';
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ctaText, 0, 2);
    ctx.restore();

    const commentBounce = Math.sin(t * 11) * 7;
    ctx.save();
    ctx.translate(W / 2 - 30, 1630 + commentBounce);
    ctx.font = '700 34px "Fredoka", "Plus Jakarta Sans", sans-serif';
    const subLabel = script.ctaCommentPrompt || '💬 DROP YOUR NEXT IDEA!';
    const sw = Math.min(820, ctx.measureText(subLabel).width + 64);
    drawRoundedRect(ctx, -sw / 2, -32, sw, 64, 32);
    ctx.fillStyle = '#111827';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#FFE033';
    ctx.stroke();
    ctx.fillStyle = '#FFE033';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(subLabel, 0, 1);
    ctx.restore();
  }

  // 7. Optional YT Shorts UI Safe-Zone Overlay (Preview ONLY, never exported!)
  if (options?.showSafeZoneOverlay) {
    ctx.save();
    ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
    ctx.fillRect(W - 150, 920, 150, 740);
    ctx.fillRect(0, H - 270, W, 270);
    ctx.fillRect(0, 0, W, 100);

    ctx.strokeStyle = 'rgba(239, 68, 68, 0.7)';
    ctx.setLineDash([12, 8]);
    ctx.lineWidth = 3;
    ctx.strokeRect(20, 100, W - 170, H - 370);
    ctx.restore();
  }
}

export async function loadSingleImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar bingkai video ke canvas.'));
    img.src = dataUrl;
  });
}
