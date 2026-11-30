/**
 * Sleek floating Artist Pencil (Steps 1-4) & Pastel Brush Marker (Step 5 Coloring) — NO HAND.
 * Local coordinate (0, 0) is ALWAYS the exact nib/graphite tip touching the paper,
 * leaning cleanly up-right (-45deg) so it never blocks the artwork or bottom captions.
 */

export interface DrawHandOptions {
  /** Exact screen X where tip touches paper */
  tipX: number;
  /** Exact screen Y where tip touches paper */
  tipY: number;
  /** 0 = tip pressing paper, 1 = lifted gently while hopping to next stroke */
  liftAmount: number;
  /** Subtle dynamic micro-tilt following stroke direction */
  strokeAngleRad?: number;
  /** false = Classic Artist Pencil (Steps 1-4), true = Vibrant Brush Marker (Step 5) */
  isColorMarker?: boolean;
  /** Dynamic marker ink color matching the shape currently being colored in Step 5 */
  markerColor?: string;
  /** Overall scale (calibrated for 1080x1920 vertical canvas) */
  scale?: number;
}

export function drawPrecisionDrawingHand(
  ctx: CanvasRenderingContext2D,
  opts: DrawHandOptions
): void {
  const {
    tipX,
    tipY,
    liftAmount = 0,
    strokeAngleRad = 0,
    isColorMarker = false,
    markerColor = '#FF2A85',
    scale = 1.0,
  } = opts;

  const lift = Math.max(0, Math.min(1, liftAmount));
  // Subtle organic tilt as the pen curves around circles/details
  const baseAngle = -0.82; // ~ -47deg (extends cleanly up-right away from drawing & captions)
  const angle = baseAngle + Math.sin(strokeAngleRad) * 0.06;

  const liftOffsetX = lift * 14 * scale;
  const liftOffsetY = -lift * 24 * scale;

  ctx.save();
  ctx.translate(tipX, tipY);

  // 1. Soft crisp cast shadow on paper (separates slightly when lifted between strokes)
  ctx.save();
  ctx.translate(10 * scale + lift * 22 * scale, 14 * scale + lift * 26 * scale);
  ctx.rotate(angle + 0.14);
  ctx.scale(scale, scale);
  ctx.fillStyle = `rgba(15, 23, 42, ${0.18 - lift * 0.07})`;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(220, -14);
  ctx.lineTo(226, 16);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 2. Main Pencil / Marker body (nib tip locked DEAD-ON at (0, 0) when lift === 0!)
  ctx.translate(liftOffsetX, liftOffsetY);
  ctx.rotate(angle);
  ctx.scale(scale * (1 + lift * 0.04), scale * (1 + lift * 0.04));
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (!isColorMarker) {
    // === CLASSIC KAWAII ARTIST PENCIL (Steps 1-4) ===
    // Graphite / dark ink tip at (0, 0)
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(20, -6.5);
    ctx.lineTo(20, 6.5);
    ctx.closePath();
    ctx.fillStyle = '#0F172A';
    ctx.fill();

    // Sharpened wood cone
    ctx.beginPath();
    ctx.moveTo(19, -6.5);
    ctx.lineTo(54, -17);
    ctx.lineTo(54, 17);
    ctx.lineTo(19, 6.5);
    ctx.closePath();
    ctx.fillStyle = '#FDE68A';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();

    // Main golden-yellow pencil barrel (3 hexagonal facets for crisp 3D depth)
    ctx.beginPath();
    ctx.roundRect(52, -17, 152, 34, 4);
    ctx.fillStyle = '#FBBF24';
    ctx.fill();

    // Top bright facet
    ctx.fillStyle = '#FDE047';
    ctx.fillRect(54, -15, 148, 10);

    // Bottom warm shaded facet
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(54, 5, 148, 10);

    ctx.beginPath();
    ctx.roundRect(52, -17, 152, 34, 4);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();

    // Shiny silver metal ferrule
    ctx.beginPath();
    ctx.roundRect(202, -17, 24, 34, 3);
    ctx.fillStyle = '#E2E8F0';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(204, -13, 20, 7);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();

    // Subtle ferrule crimp lines
    ctx.beginPath();
    ctx.moveTo(210, -15);
    ctx.lineTo(210, 15);
    ctx.moveTo(218, -15);
    ctx.lineTo(218, 15);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#64748B';
    ctx.stroke();

    // Cute soft pink eraser cap
    ctx.beginPath();
    ctx.roundRect(224, -16.5, 28, 33, [2, 12, 12, 2]);
    ctx.fillStyle = '#FB7185';
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(227, -12, 20, 6);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();
  } else {
    // === SLEEK DYNAMIC VIBRANT BRUSH MARKER (Step 5 Coloring Pass — matches current color!) ===
    const inkCol = markerColor || '#FF2A85';
    // Felt brush nib locked at (0, 0)
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(10, -8, 22, -7.5);
    ctx.lineTo(22, 7.5);
    ctx.quadraticCurveTo(10, 8, 0, 0);
    ctx.closePath();
    ctx.fillStyle = inkCol;
    ctx.fill();
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();

    // Tapered marker collar
    ctx.beginPath();
    ctx.moveTo(21, -8);
    ctx.lineTo(54, -17);
    ctx.lineTo(54, 17);
    ctx.lineTo(21, 8);
    ctx.closePath();
    ctx.fillStyle = inkCol;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();

    // Clean Copic-style white marker barrel
    ctx.beginPath();
    ctx.roundRect(52, -18, 168, 36, 8);
    ctx.fillStyle = '#F8FAFC';
    ctx.fill();

    // Subtle shaded underside
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(55, 6, 162, 10);

    // Vibrant dynamic color-code ring near grip
    ctx.fillStyle = inkCol;
    ctx.fillRect(68, -16, 24, 32);

    ctx.beginPath();
    ctx.roundRect(52, -18, 168, 36, 8);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();

    // End cap matching ink color
    ctx.beginPath();
    ctx.roundRect(216, -17.5, 34, 35, [2, 12, 12, 2]);
    ctx.fillStyle = inkCol;
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(220, -13, 24, 7);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();
  }

  ctx.restore();
}
