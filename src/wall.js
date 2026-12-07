import { INK, SHEET } from './drawings.js';

// How long Rocky takes over a picture, measured from the start of his ten-minute visit. Everyone sees the same stroke at the same time.
export const DRAW_START_MS = 25000;
export const DRAW_MS = 240000;
export const SLOT_LENGTH_MS = 600000;

export function drawingProgress(slot, now = Date.now()) {
  if (!Number.isFinite(slot)) return 1;
  return Math.min(1, Math.max(0, (now - slot * SLOT_LENGTH_MS - DRAW_START_MS) / DRAW_MS));
}

const length = ([a, b], [c, d]) => Math.hypot(c - a, d - b);
export function strokeLength(stroke) {
  let total = 0;
  for (let i = 1; i < stroke.p.length; i++) total += length(stroke.p[i - 1], stroke.p[i]);
  return total;
}

// Returns the strokes as far as Rocky has got, with the last one cut off part-way, and where the chalk is right now.
// Each stroke also costs a little lifting time, so he pauses between lines like a person would.
export function revealStrokes(strokes, progress) {
  if (progress >= 1) return { strokes, tip: null, done: true };
  const lift = 2.5;
  const total = strokes.reduce((sum, stroke) => sum + strokeLength(stroke) + lift, 0);
  let budget = Math.max(0, progress) * total;
  const shown = [];
  let tip = null;
  for (const stroke of strokes) {
    const need = strokeLength(stroke);
    if (budget <= 0) break;
    if (budget >= need + lift) {
      shown.push(stroke);
      budget -= need + lift;
      continue;
    }
    const points = [stroke.p[0]];
    let left = Math.min(budget, need);
    for (let i = 1; i < stroke.p.length && left > 0; i++) {
      const step = length(stroke.p[i - 1], stroke.p[i]);
      if (step <= left) {
        points.push(stroke.p[i]);
        left -= step;
      } else {
        const t = left / step;
        const [x0, y0] = stroke.p[i - 1], [x1, y1] = stroke.p[i];
        points.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
        left = 0;
      }
    }
    if (points.length > 1) shown.push({ ...stroke, p: points });
    tip = points[points.length - 1];
    budget = 0;
  }
  if (!tip && shown.length) tip = shown[shown.length - 1].p.at(-1);
  return { strokes: shown, tip, done: false };
}

function chalkLine(ctx, stroke, scale, ox, oy, weight) {
  ctx.beginPath();
  stroke.p.forEach(([x, y], i) => (i ? ctx.lineTo(ox + x * scale, oy + y * scale) : ctx.moveTo(ox + x * scale, oy + y * scale)));
  ctx.strokeStyle = INK[stroke.c] ?? INK[0];
  ctx.lineWidth = Math.max(1.2, stroke.w * weight);
  ctx.stroke();
}

function slate(ctx, w, h) {
  const fill = ctx.createLinearGradient(0, 0, 0, h);
  fill.addColorStop(0, '#1b2038');
  fill.addColorStop(1, '#141830');
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, w, h);
  // A few faint old smudges so it looks like a wall that gets used.
  ctx.globalAlpha = .05;
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 14; i++) ctx.fillRect((i * 173) % w, (i * 97) % h, 90 + (i * 37) % 160, 10 + (i * 13) % 26);
  ctx.globalAlpha = 1;
}

function wrap(ctx, text, width, lines) {
  const words = String(text).split(/\s+/);
  const out = [];
  let line = '';
  for (const word of words) {
    const next = line ? line + ' ' + word : word;
    if (ctx.measureText(next).width > width && line) { out.push(line); line = word; } else line = next;
  }
  if (line) out.push(line);
  if (out.length > lines) {
    out.length = lines;
    out[lines - 1] = out[lines - 1].replace(/[\s,.;:!?-]*\S*$/, '') + '…';
  }
  return out;
}

const hand = '600 30px "Segoe Print","Bradley Hand","Comic Sans MS","Chalkboard SE",cursive';

// Paints the main board: the picture so far, the chalk tip, and Rocky's caption underneath.
export function paintBoard(canvas, drawing, progress, { time = 0, waiting = 'Rocky hasn’t chalked anything up yet.' } = {}) {
  const ctx = canvas.getContext('2d');
  const { width: w, height: h } = canvas;
  slate(ctx, w, h);
  const captionHeight = 86;
  const scale = w / SHEET.width;
  const art = h - captionHeight;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (!drawing) {
    ctx.fillStyle = '#e8e4f5';
    ctx.font = hand;
    ctx.fillText(waiting, w / 2, h / 2);
    return;
  }
  const oy = (art - SHEET.height * scale) / 2;
  const { strokes, tip } = revealStrokes(drawing.strokes, progress);
  for (const stroke of strokes) {
    ctx.globalAlpha = .38;
    chalkLine(ctx, stroke, scale, 0, oy, scale * 1.55);
    ctx.globalAlpha = .95;
    chalkLine(ctx, stroke, scale, 0, oy, scale * .9);
  }
  ctx.globalAlpha = 1;
  if (tip) {
    const pulse = 1 + Math.sin(time * 9) * .15;
    ctx.fillStyle = '#fff6cf';
    ctx.beginPath();
    ctx.arc(tip[0] * scale, oy + tip[1] * scale, 8 * pulse, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#ffffff22';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(40, h - captionHeight + 4);
  ctx.lineTo(w - 40, h - captionHeight + 4);
  ctx.stroke();
  ctx.fillStyle = '#fff1d6';
  ctx.font = hand;
  const lines = wrap(ctx, progress < 1 ? `${drawing.caption}` : drawing.caption, w - 90, 2);
  lines.forEach((line, i) => ctx.fillText(line, w / 2, h - captionHeight + 30 + i * 36 + (lines.length === 1 ? 14 : 0)));
}

// Paints the gallery hanging beside the board: four earlier pictures, each with its topic underneath.
export function paintGallery(canvas, drawings) {
  const ctx = canvas.getContext('2d');
  const { width: w, height: h } = canvas;
  slate(ctx, w, h);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const cw = w / 2, ch = h / 2, label = 56;
  const scale = (cw - 24) / SHEET.width;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 4; i++) {
    const ox = (i % 2) * cw, oy = Math.floor(i / 2) * ch;
    ctx.strokeStyle = '#ffffff1f';
    ctx.lineWidth = 2;
    ctx.strokeRect(ox + 6, oy + 6, cw - 12, ch - 12);
    const drawing = drawings[i];
    if (!drawing) continue;
    const top = oy + 12 + (ch - label - 24 - SHEET.height * scale) / 2;
    for (const stroke of drawing.strokes) {
      ctx.globalAlpha = .9;
      chalkLine(ctx, stroke, scale, ox + 12, top, scale * .8);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#e8dfc8';
    ctx.font = '600 24px "Segoe Print","Bradley Hand","Comic Sans MS",cursive';
    ctx.fillText(wrap(ctx, drawing.topic || drawing.motif, cw - 36, 1)[0], ox + cw / 2, oy + ch - label / 2 - 6);
  }
}
