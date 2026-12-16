import { repeatsDrawing } from './drawing-similarity.js';
import { brushOpacity, brushPaths } from './brushes.js';
import { SHEET, strokeInk } from './drawings.js';

// How long Rocky takes over a picture, measured from the start of his ten-minute visit. Everyone sees the same stroke at the same time.
export const DRAW_START_MS = 25000;
export const DRAW_MS = 240000;
export const SLOT_LENGTH_MS = 600000;

export function drawingProgress(slot, now = Date.now()) {
  if (!Number.isFinite(slot)) return 1;
  return Math.min(1, Math.max(0, (now - slot * SLOT_LENGTH_MS - DRAW_START_MS) / DRAW_MS));
}

export function wallDrawing(drawings, slot, working) {
  return working ? drawings.find(drawing=>drawing.slot===slot) ?? null : drawings[0] ?? null;
}

export function groupWallDrawings(drawings) {
  const distinct=[], similar=[];
  for (const drawing of drawings) {
    const group=drawing.strokes && repeatsDrawing(drawing.strokes,distinct.filter(item=>item.strokes)) ? similar : distinct;
    group.push(drawing);
  }
  return {distinct,similar};
}

export function wallGallery(drawings) {
  const featured=drawings[0];
  const seen=new Set(featured ? [featured.topic?.toLowerCase()] : []);
  const earlier=groupWallDrawings(drawings).distinct.filter(drawing=>drawing!==featured);
  return earlier.filter(drawing=>{
    const subject=drawing.topic?.toLowerCase();
    if (seen.has(subject)) return false;
    seen.add(subject);
    return true;
  }).slice(0,4);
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
    if (points.length > 1) shown.push(budget>=need ? stroke : { ...stroke, f:undefined, w:stroke.f ? .45 : stroke.w, p:points });
    tip = points[points.length - 1];
    budget = 0;
  }
  if (!tip && shown.length) tip = shown[shown.length - 1].p.at(-1);
  return { strokes: shown, tip, done: false };
}

function chalkLine(ctx, stroke, scale, ox, oy, weight) {
  ctx.beginPath();
  const alpha = ctx.globalAlpha;
  ctx.globalAlpha *= brushOpacity(stroke);
  for (const path of brushPaths(stroke)) {
    path.forEach(([x, y], i) => (i ? ctx.lineTo(ox + x * scale, oy + y * scale) : ctx.moveTo(ox + x * scale, oy + y * scale)));
    if (!stroke.f && path.length === 2 && path[0][0] === path[1][0] && path[0][1] === path[1][1]) {
      ctx.lineTo(ox + path[1][0] * scale + .001, oy + path[1][1] * scale);
    }
  }
  if(stroke.f) {
    ctx.fillStyle=strokeInk(stroke);
    ctx.fill('evenodd');
    ctx.globalAlpha = alpha;
    return;
  }
  ctx.strokeStyle = strokeInk(stroke);
  ctx.lineWidth = Math.max(1.2, stroke.w * weight);
  ctx.stroke();
  ctx.globalAlpha = alpha;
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
    if(!stroke.f && !stroke.brush) {
      ctx.globalAlpha = .38;
      chalkLine(ctx, stroke, scale, 0, oy, scale * 1.55);
    }
    ctx.globalAlpha = stroke.f || stroke.brush ? 1 : .95;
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
export function paintGallery(canvas, drawings, single=false) {
  const ctx = canvas.getContext('2d');
  const { width: w, height: h } = canvas;
  slate(ctx, w, h);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const columns=single ? 1 : 2;
  const cw=w/columns, ch=h/columns, label=56;
  const scale=Math.min((cw-24)/SHEET.width,(ch-label-24)/SHEET.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i=0;i<columns*columns;i++) {
    const ox=(i%columns)*cw, oy=Math.floor(i/columns)*ch;
    ctx.strokeStyle = '#ffffff1f';
    ctx.lineWidth = 2;
    ctx.strokeRect(ox + 6, oy + 6, cw - 12, ch - 12);
    const drawing = drawings[i];
    if (!drawing) continue;
    const top = oy + 12 + (ch - label - 24 - SHEET.height * scale) / 2;
    for (const stroke of drawing.strokes) {
      ctx.globalAlpha = .9;
      chalkLine(ctx, stroke, scale, ox + (cw-SHEET.width*scale)/2, top, scale*.8);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#e8dfc8';
    ctx.font = '600 24px "Segoe Print","Bradley Hand","Comic Sans MS",cursive';
    ctx.fillText(wrap(ctx, drawing.topic || drawing.motif, cw - 36, 1)[0], ox + cw / 2, oy + ch - label / 2 - 6);
  }
}

// A framed poster for Rocky's bedroom: the motif in chalk, the fascination's name underneath.
export function paintPoster(canvas, poster) {
  const ctx = canvas.getContext('2d');
  const { width: w, height: h } = canvas;
  const paper = ctx.createLinearGradient(0, 0, 0, h);
  paper.addColorStop(0, '#2a2438');
  paper.addColorStop(1, '#1a1628');
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#d4b37a';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, w - 16, h - 16);
  ctx.strokeStyle = '#8c6a3c';
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 16, w - 32, h - 32);
  const label = 64;
  const art = h - label - 28;
  const scale = Math.min((w - 48) / SHEET.width, art / SHEET.height);
  const ox = (w - SHEET.width * scale) / 2;
  const oy = 24 + (art - SHEET.height * scale) / 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (poster?.strokes) {
    for (const stroke of poster.strokes) {
      ctx.globalAlpha = .92;
      chalkLine(ctx, stroke, scale, ox, oy, scale * .85);
    }
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#f3e2bc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 28px "Segoe Print","Bradley Hand","Comic Sans MS",cursive';
  const title = wrap(ctx, poster?.title || poster?.topic || 'A fascination', w - 48, 1)[0];
  ctx.fillText(title, w / 2, h - label / 2 - 6);
}

// The east window looks out on Ricky's kennel. At night he is curled up inside it.
export function paintKennelWindow(canvas, { asleep = false, time = 0 } = {}) {
  const ctx = canvas.getContext('2d');
  const { width: w, height: h } = canvas;
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  if (asleep) {
    sky.addColorStop(0, '#14122a');
    sky.addColorStop(.55, '#1c1733');
    sky.addColorStop(1, '#2a2238');
  } else {
    sky.addColorStop(0, '#3a3a5a');
    sky.addColorStop(.5, '#4a4560');
    sky.addColorStop(1, '#5a4e62');
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = asleep ? '#1a1828' : '#2b2838';
  ctx.fillRect(0, h * .62, w, h * .38);
  const kx = w * .42, ky = h * .7, kw = w * .34, kh = h * .28;
  ctx.fillStyle = '#8c5a3c';
  ctx.fillRect(kx, ky - kh, kw, kh);
  ctx.fillStyle = '#c24f3c';
  ctx.beginPath();
  ctx.moveTo(kx - 8, ky - kh + 8);
  ctx.lineTo(kx + kw / 2, ky - kh - 22);
  ctx.lineTo(kx + kw + 8, ky - kh + 8);
  ctx.fill();
  ctx.fillStyle = '#120f1c';
  ctx.beginPath();
  ctx.arc(kx + kw / 2, ky - kh * .35, kw * .18, Math.PI, 0);
  ctx.fill();
  ctx.fillRect(kx + kw / 2 - kw * .18, ky - kh * .35, kw * .36, kh * .35);
  if (asleep) {
    ctx.fillStyle = '#1d1b24';
    ctx.beginPath();
    ctx.ellipse(kx + kw / 2, ky - kh * .18, kw * .16, kh * .1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c47a3a';
    ctx.beginPath();
    ctx.arc(kx + kw / 2 + kw * .12, ky - kh * .2, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#cfe3ff';
    ctx.font = '900 28px system-ui';
    const drift = (time * .45) % 1;
    ctx.globalAlpha = Math.max(.25, Math.sin(drift * Math.PI));
    ctx.fillText('z', kx + kw * .85, ky - kh - 10 - drift * 28);
    ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = '#3f2f3e';
  ctx.lineWidth = 10;
  ctx.strokeRect(4, 4, w - 8, h - 8);
  ctx.beginPath();
  ctx.moveTo(w / 2, 8);
  ctx.lineTo(w / 2, h - 8);
  ctx.moveTo(8, h / 2);
  ctx.lineTo(w - 8, h / 2);
  ctx.stroke();
}
