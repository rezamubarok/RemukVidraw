import { APP_CONFIG } from '../config/appConfig';
import type { ShortsScriptPlan, VideoTimeline } from '../types/project';
import { drawPrecisionDrawingHand } from './handRenderer';
import {
  evaluateStrokeCursor,
  sampleStrokeAtProgress,
  traceArtworkFromImages,
  type StrokeDrawCursor,
  type TracedArtwork,
  type TracedStroke,
} from './strokeTracer';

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

function drawSparkleStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  alpha: number
): void {
  ctx.save();
  ctx.globalAlpha = clamp01(alpha);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.quadraticCurveTo(x, y, x, y + radius);
  ctx.quadraticCurveTo(x, y, x - radius, y);
  ctx.quadraticCurveTo(x, y, x, y - radius);
  ctx.fill();
  ctx.restore();
}

export interface DrawSurfaceCache {
  maskCanvas: HTMLCanvasElement;
  maskCtx: CanvasRenderingContext2D;
  layerCanvas: HTMLCanvasElement;
  layerCtx: CanvasRenderingContext2D;
  size: number;
}

export function createDrawSurfaceCache(size = 900): DrawSurfaceCache {
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = size;
  maskCanvas.height = size;
  const maskCtx = maskCanvas.getContext('2d');

  const layerCanvas = document.createElement('canvas');
  layerCanvas.width = size;
  layerCanvas.height = size;
  const layerCtx = layerCanvas.getContext('2d');

  if (!maskCtx || !layerCtx) {
    throw new Error('Canvas 2D context tidak tersedia untuk surface cache.');
  }

  return { maskCanvas, maskCtx, layerCanvas, layerCtx, size };
}

/**
 * Strokes a single TracedStroke (full or partial up to progress01) onto a reveal mask canvas.
 */
function paintStrokeOnMask(
  ctx: CanvasRenderingContext2D,
  stroke: TracedStroke,
  progress01: number
): void {
  const pts = stroke.points;
  if (pts.length === 0 || progress01 <= 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#000000';
  ctx.fillStyle = '#000000';
  ctx.lineWidth = stroke.brushRadius * 2;

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, stroke.brushRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);

  if (progress01 >= 1) {
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
  } else {
    const sample = sampleStrokeAtProgress(stroke, progress01);
    for (let i = 1; i <= sample.pointIndex; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.lineTo(sample.x, sample.y);
  }

  ctx.stroke();
  ctx.restore();
}

/**
 * Reveals an image strictly through the currently drawn strokes on `cache.maskCanvas`
 * and draws the resulting masked artwork into `targetCtx` inside (boxX, boxY, boxSize, boxSize).
 */
function compositeMaskedImage(
  targetCtx: CanvasRenderingContext2D,
  sourceImg: HTMLImageElement,
  cache: DrawSurfaceCache,
  boxX: number,
  boxY: number,
  boxSize: number,
  blendMode: GlobalCompositeOperation = 'source-over'
): void {
  const { layerCtx, layerCanvas, maskCanvas, size } = cache;

  layerCtx.save();
  layerCtx.globalCompositeOperation = 'source-over';
  layerCtx.clearRect(0, 0, size, size);
  layerCtx.drawImage(sourceImg, 0, 0, size, size);

  // Clip artwork strictly to the strokes already drawn by the hand!
  layerCtx.globalCompositeOperation = 'destination-in';
  layerCtx.drawImage(maskCanvas, 0, 0, size, size);
  layerCtx.restore();

  targetCtx.save();
  targetCtx.globalCompositeOperation = blendMode;
  targetCtx.drawImage(layerCanvas, boxX, boxY, boxSize, boxSize);
  targetCtx.restore();
}

export interface RenderFrameOptions {
  showSafeZoneOverlay?: boolean;
  tracedArtwork?: TracedArtwork | null;
  surfaceCache?: DrawSurfaceCache | null;
}

/**
 * Pure deterministic 1080x1920 renderer for RemukVidraw Kawaii Shorts.
 * Features precision line-by-line hand drawing (Stages 1-4 ink + Stage 5 marker coloring)
 * synchronized across both real-time preview and offline WebCodecs MP4 export.
 */
export function renderShortsFrame(
  ctx: CanvasRenderingContext2D,
  timeSec: number,
  script: ShortsScriptPlan,
  timeline: VideoTimeline,
  images: HTMLImageElement[],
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

  // Clean ink art = images[3] (Step 4), Final colored art = images[4] (Step 5)
  const inkImg = images[3] || images[images.length - 1];
  const colorImg = images[4] || images[images.length - 1];

  // 1. Warm tactile sketchbook desk background
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#FFFBEB');
  bgGrad.addColorStop(0.5, '#FFFDF7');
  bgGrad.addColorStop(1, '#FEF3C7');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle pastel dot-grid paper pattern
  ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
  for (let gx = 48; gx < W; gx += 64) {
    for (let gy = 48; gy < H; gy += 64) {
      ctx.beginPath();
      ctx.arc(gx, gy, 3, 0, Math.PI * 2);
      ctx.fill();
    }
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
  const pillH = 16;

  for (let i = 0; i < pillCount; i++) {
    const px = barX + i * (pillW + gap);
    const completed = i + 1 < activeStepNum || seg.id === 'cta';
    const isCurrent = i + 1 === activeStepNum && seg.id !== 'cta';

    drawRoundedRect(ctx, px, barY, pillW, pillH, 8);
    ctx.fillStyle = completed ? '#F59E0B' : 'rgba(15, 23, 42, 0.12)';
    ctx.fill();

    if (isCurrent) {
      drawRoundedRect(ctx, px, barY, Math.max(16, pillW * segProgress), pillH, 8);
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

  // 4. Center Sketchbook Paper Card (900x900 centered cleanly in YT Shorts Safe Zone)
  const cardSize = 900;
  const cardX = (W - cardSize) / 2;
  const cardY = 320;
  const cardR = 46;
  const artPad = 24;
  const artX = cardX + artPad;
  const artY = cardY + artPad;
  const artSize = cardSize - artPad * 2;

  // Comic drop shadow
  drawRoundedRect(ctx, cardX + 12, cardY + 14, cardSize, cardSize, cardR);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
  ctx.fill();

  // Pure white sketchbook page
  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardSize, cardSize, cardR);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.clip();

  const traced = options?.tracedArtwork;
  const cache = options?.surfaceCache;
  let activeCursor: StrokeDrawCursor | null = null;
  let handExitBlend = 0; // 0 = drawing on page, 1 = exited smoothly off-frame

  if (seg.id === 'hook') {
    // Instant scroll-stopper teaser of finished Kawaii artwork pulsing
    const pulse = 1.0 + 0.045 * Math.sin(t * 7.5);
    const dw = artSize * pulse;
    const dx = artX + (artSize - dw) / 2;
    const dy = artY + (artSize - dw) / 2;
    if (colorImg) ctx.drawImage(colorImg, dx, dy, dw, dw);
  } else if (seg.id === 'cta') {
    // Finished colorful Kawaii artwork with gentle bounce
    const pulse = 1.01 + 0.028 * Math.sin(t * 8.5);
    const dw = artSize * pulse;
    const dx = artX + (artSize - dw) / 2;
    const dy = artY + (artSize - dw) / 2;
    if (colorImg) ctx.drawImage(colorImg, dx, dy, dw, dw);
  } else if (traced && cache && traced.inkStrokes.length > 0 && inkImg && colorImg) {
    // === PRECISION LINE-BY-LINE HAND DRAWING ===
    const artScale = artSize / traced.width;

    if (seg.id === 'step1' || seg.id === 'step2' || seg.id === 'step3' || seg.id === 'step4') {
      const stageNum = Number(seg.id.replace('step', '')) as 1 | 2 | 3 | 4;
      const range = traced.stageRanges[stageNum];
      const stageImg = traced.usesLayerDiff ? images[stageNum - 1] || inkImg : inkImg;
      const prevStageImg =
        traced.usesLayerDiff && stageNum > 1 ? images[stageNum - 2] : null;

      // Subtle guide crosshair only during Step 1 to look extra friendly for beginners
      if (stageNum === 1 && segProgress < 0.95) {
        ctx.save();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
        ctx.lineWidth = 2;
        ctx.setLineDash([10, 10]);
        ctx.beginPath();
        ctx.moveTo(cardX + cardSize / 2, cardY + 60);
        ctx.lineTo(cardX + cardSize / 2, cardY + cardSize - 60);
        ctx.moveTo(cardX + 60, cardY + cardSize / 2);
        ctx.lineTo(cardX + cardSize - 60, cardY + cardSize / 2);
        ctx.stroke();
        ctx.restore();
      }

      // Evaluate exact current stroke & nib coordinate for this stage
      activeCursor = evaluateStrokeCursor(
        traced.inkStrokes,
        range.startIdx,
        range.endIdx,
        segProgress,
        false
      );

      if (traced.usesLayerDiff) {
        // 1. Draw all previously completed geometric layers cleanly on paper!
        if (prevStageImg) {
          ctx.drawImage(prevStageImg, artX, artY, artSize, artSize);
        }

        // 2. Paint ONLY the new strokes added in THIS stage onto the reveal mask
        cache.maskCtx.clearRect(0, 0, cache.size, cache.size);
        if (activeCursor) {
          for (let i = range.startIdx; i < activeCursor.completedStrokeCount; i++) {
            paintStrokeOnMask(cache.maskCtx, traced.inkStrokes[i], 1);
          }
          if (activeCursor.activeStrokeIndex >= 0) {
            paintStrokeOnMask(
              cache.maskCtx,
              traced.inkStrokes[activeCursor.activeStrokeIndex],
              activeCursor.activeStrokeProgress
            );
          }
        } else {
          for (let i = range.startIdx; i < range.endIdx; i++) {
            paintStrokeOnMask(cache.maskCtx, traced.inkStrokes[i], 1);
          }
        }

        // Composite ONLY newly drawn strokes from stageImg using multiply so white stays transparent!
        compositeMaskedImage(ctx, stageImg, cache, artX, artY, artSize, 'multiply');
      } else {
        // Single-image fallback path
        cache.maskCtx.clearRect(0, 0, cache.size, cache.size);
        for (let i = 0; i < range.startIdx; i++) {
          paintStrokeOnMask(cache.maskCtx, traced.inkStrokes[i], 1);
        }
        if (activeCursor) {
          for (let i = range.startIdx; i < activeCursor.completedStrokeCount; i++) {
            paintStrokeOnMask(cache.maskCtx, traced.inkStrokes[i], 1);
          }
          if (activeCursor.activeStrokeIndex >= 0) {
            paintStrokeOnMask(
              cache.maskCtx,
              traced.inkStrokes[activeCursor.activeStrokeIndex],
              activeCursor.activeStrokeProgress
            );
          }
        } else {
          for (let i = range.startIdx; i < range.endIdx; i++) {
            paintStrokeOnMask(cache.maskCtx, traced.inkStrokes[i], 1);
          }
        }
        compositeMaskedImage(ctx, inkImg, cache, artX, artY, artSize, 'source-over');
      }
    } else if (seg.id === 'step5') {
      // === STEP 5: MARKER COLORING STROKE-BY-STROKE ===
      // Color sweep completes by 88% of Step 5, then hand glides cleanly out for the final sparkle reveal!
      const colorProgress = clamp01(segProgress / 0.88);
      handExitBlend = segProgress > 0.88 ? clamp01((segProgress - 0.88) / 0.12) : 0;

      cache.maskCtx.clearRect(0, 0, cache.size, cache.size);
      activeCursor = evaluateStrokeCursor(
        traced.colorStrokes,
        0,
        traced.colorStrokes.length,
        colorProgress,
        true
      );

      if (activeCursor) {
        for (let i = 0; i < activeCursor.completedStrokeCount; i++) {
          paintStrokeOnMask(cache.maskCtx, traced.colorStrokes[i], 1);
        }
        if (activeCursor.activeStrokeIndex >= 0) {
          paintStrokeOnMask(
            cache.maskCtx,
            traced.colorStrokes[activeCursor.activeStrokeIndex],
            activeCursor.activeStrokeProgress
          );
        }
      }

      // Layer 1: Revealed color strokes from Master Colored Kawaii Art
      compositeMaskedImage(ctx, colorImg, cache, artX, artY, artSize, 'source-over');

      // Layer 2: Keep crisp 100% black ink outlines always crisp on top (multiply keeps white transparent!)
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(inkImg, artX, artY, artSize, artSize);
      ctx.restore();

      // Smooth finish cross-fade to 100% full Master Colored Art at end of Step 5
      if (segProgress > 0.82) {
        const finAlpha = clamp01((segProgress - 0.82) / 0.14);
        ctx.save();
        ctx.globalAlpha = finAlpha;
        ctx.drawImage(colorImg, artX, artY, artSize, artSize);
        ctx.restore();
      }
    }

    // Map activeCursor from traced artwork space -> 1080x1920 screen coordinates
    if (activeCursor) {
      activeCursor = {
        ...activeCursor,
        tipX: artX + activeCursor.tipX * artScale,
        tipY: artY + activeCursor.tipY * artScale,
      };
    }
  } else {
    // Graceful fallback if tracedArtwork not provided
    const fallbackImg = images[seg.frameIndex] || colorImg;
    if (fallbackImg) ctx.drawImage(fallbackImg, artX, artY, artSize, artSize);
  }

  ctx.restore();

  // Crisp black comic border around sketchbook card
  drawRoundedRect(ctx, cardX, cardY, cardSize, cardSize, cardR);
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#111827';
  ctx.stroke();

  // Cute pastel washi-tape accents at top corners
  ctx.save();
  ctx.translate(cardX + 55, cardY + 6);
  ctx.rotate(-0.42);
  ctx.fillStyle = 'rgba(251, 113, 133, 0.72)';
  ctx.fillRect(-52, -16, 104, 32);
  ctx.restore();

  ctx.save();
  ctx.translate(cardX + cardSize - 55, cardY + 6);
  ctx.rotate(0.42);
  ctx.fillStyle = 'rgba(56, 189, 248, 0.72)';
  ctx.fillRect(-52, -16, 104, 32);
  ctx.restore();

  // Animated sparkles on Hook, End of Step 5, & CTA
  if (seg.id === 'hook' || (seg.id === 'step5' && segProgress > 0.75) || seg.id === 'cta') {
    const pulse1 = 0.55 + 0.45 * Math.sin(t * 9);
    const pulse2 = 0.55 + 0.45 * Math.cos(t * 7.5 + 1.2);
    drawSparkleStar(ctx, cardX + 95, cardY + 110, 26 * pulse1, '#FBBF24', 0.95);
    drawSparkleStar(ctx, cardX + cardSize - 90, cardY + 135, 22 * pulse2, '#EC4899', 0.9);
    drawSparkleStar(ctx, cardX + cardSize - 115, cardY + cardSize - 105, 24 * pulse1, '#38BDF8', 0.9);
    drawSparkleStar(ctx, cardX + 115, cardY + cardSize - 120, 18 * pulse2, '#34D399', 0.85);
  }

  // 4B. PRECISION DRAWING HAND OVERLAY (Drawn ABOVE the paper border so wrist extends naturally off-card!)
  if (activeCursor && handExitBlend < 1) {
    const exitDx = handExitBlend * handExitBlend * 340;
    const exitDy = handExitBlend * handExitBlend * 320;
    drawPrecisionDrawingHand(ctx, {
      tipX: activeCursor.tipX + exitDx,
      tipY: activeCursor.tipY + exitDy,
      liftAmount: Math.max(activeCursor.liftAmount, handExitBlend),
      strokeAngleRad: activeCursor.angleRad,
      isColorMarker: activeCursor.isColorMarker,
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
    const subLabel = '💬 COMMENT WHAT I DRAW NEXT!';
    const sw = ctx.measureText(subLabel).width + 64;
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

export async function loadFramesAsImages(dataUrls: string[]): Promise<HTMLImageElement[]> {
  return Promise.all(
    dataUrls.map(
      (url) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error('Gagal memuat gambar frame ke canvas.'));
          img.src = url;
        })
    )
  );
}

/**
 * Generates exact visual snapshot dataURLs for Steps 1..4 from the traced stroke stages
 * so the UI's 5-frame thumbnail strip matches the exact line-by-line video progression!
 */
export function buildTracedStageThumbnails(
  inkImg: HTMLImageElement,
  colorImg: HTMLImageElement,
  traced: TracedArtwork
): string[] {
  const size = 480;
  const cache = createDrawSurfaceCache(traced.width);
  const outCanvas = document.createElement('canvas');
  outCanvas.width = size;
  outCanvas.height = size;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return [];

  const urls: string[] = [];

  for (const stage of [1, 2, 3, 4] as const) {
    const endIdx = traced.stageRanges[stage].endIdx;
    cache.maskCtx.clearRect(0, 0, cache.size, cache.size);
    for (let i = 0; i < endIdx; i++) {
      paintStrokeOnMask(cache.maskCtx, traced.inkStrokes[i], 1);
    }
    outCtx.fillStyle = '#FFFFFF';
    outCtx.fillRect(0, 0, size, size);
    compositeMaskedImage(outCtx, inkImg, cache, 0, 0, size, 'source-over');
    urls.push(outCanvas.toDataURL('image/png'));
  }

  // Stage 5: Full colored master
  outCtx.fillStyle = '#FFFFFF';
  outCtx.fillRect(0, 0, size, size);
  outCtx.drawImage(colorImg, 0, 0, size, size);
  urls.push(outCanvas.toDataURL('image/png'));

  return urls;
}

export { traceArtworkFromImages };
