// Rocky's drawings as real PNG files. Pure JavaScript: runs in the Worker (no canvas there) and in Node for tests.
// The picture is rasterised from the stored strokes with anti-aliased round-capped lines, then written as an
// 8-bit palette PNG (zlib-compressed by the platform's CompressionStream). Same strokes in, same bytes out.
import { brushOpacity, brushPaths } from './brushes.js';
import { INK, SHEET, strokeInk } from './drawings.js';

export const PNG_SCALE = 5;
export const PNG_BACKGROUND = '#16172b';
export const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const hex = value => [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16));

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
export function crc32(bytes, crc = 0) {
  let c = ~crc >>> 0;
  for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}
const u32 = value => [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];

function chunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  out.set(u32(data.length), 0);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  out.set(u32(crc32(out.subarray(4, 8 + data.length))), 8 + data.length);
  return out;
}

async function deflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// Colour index per pixel: 0 is the paper, 1.. are the chalk colours. Anti-aliasing blends toward the stroke colour in
// a few steps, so the palette holds background, each ink, and each ink mixed with the background at 3 strengths.
const STEPS = 4;
function palette(inks) {
  const bg = hex(PNG_BACKGROUND);
  const colours = [bg];
  inks.forEach(ink => {
    const rgb = hex(ink);
    for (let s = 1; s <= STEPS; s++) colours.push(bg.map((b, i) => Math.round(b + (rgb[i] - b) * s / STEPS)));
  });
  return colours;
}

function fillPolygon(pixels,width,height,stroke,scale,colour,paint) {
  const points=stroke.p.map(([x,y])=>[x*scale,y*scale]);
  const rows=points.map(([,y])=>y);
  const first=Math.max(0,Math.ceil(Math.min(...rows)-.5));
  const last=Math.min(height,Math.ceil(Math.max(...rows)-.5));
  const intersections=[];
  for(let y=first;y<last;y++) {
    intersections.length=0;
    const row=y+.5;
    for(let i=0,j=points.length-1;i<points.length;j=i++) {
      const [x0,y0]=points[j], [x1,y1]=points[i];
      if((y0>row)!==(y1>row)) intersections.push(x0+(x1-x0)*(row-y0)/(y1-y0));
    }
    intersections.sort((a,b)=>a-b);
    for(let i=1;i<intersections.length;i+=2) {
      const left=Math.max(0,Math.ceil(intersections[i-1]-.5));
      const right=Math.min(width,Math.ceil(intersections[i]-.5));
      if (paint) {
        for (let x = left; x < right; x++) paint(y * width + x, 1);
      } else if (left < right) pixels.fill(colour,y*width+left,y*width+right);
    }
  }
}

export function rasterise(strokes, scale = PNG_SCALE) {
  const width = Math.round(SHEET.width * scale), height = Math.round(SHEET.height * scale);
  const pixels = new Uint8Array(width * height);
  const cover = new Uint8Array(width * height);
  const layered=strokes.some(stroke=>stroke.f);
  const custom=strokes.some(stroke=>stroke.hex);
  const inks=custom ? [...new Set(strokes.map(strokeInk))] : INK;
  const trueColor = inks.length * STEPS >= 256 || strokes.some(stroke => stroke.brush || stroke.opacity !== undefined);
  const rgb = trueColor ? new Uint8Array(width * height * 3) : null;
  if (rgb) {
    const background = hex(PNG_BACKGROUND);
    for (let i = 0; i < rgb.length; i += 3) rgb.set(background, i);
  }
  const indexes=new Map(inks.map((ink,index)=>[ink,index]));
  for (const stroke of strokes) {
    const base=(custom ? indexes.get(strokeInk(stroke)) : stroke.c)*STEPS;
    const ink = rgb && hex(strokeInk(stroke));
    const opacity = brushOpacity(stroke);
    const paint = rgb && ((at, coverage) => {
      for (let channel = 0; channel < 3; channel++) {
        const i = at * 3 + channel;
        rgb[i] = Math.round(rgb[i] + (ink[channel] - rgb[i]) * opacity * coverage);
      }
    });
    if(stroke.f) {
      fillPolygon(pixels,width,height,stroke,scale,base+STEPS,paint);
      continue;
    }
    const radius = Math.max(.6, stroke.w * scale / 2);
    let x0 = width, y0 = height, x1 = 0, y1 = 0;
    // Long lines are cut into short pieces so each piece only touches a small box of pixels.
    const reach = (radius + .5) * (radius + .5);
    for (const path of brushPaths(stroke)) {
      const pts = [];
      path.forEach(([x, y], i) => {
        const [px, py] = path[i - 1] ?? [x, y];
        const pieces = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) * scale / 6));
        for (let k = i ? 1 : 0; k <= (i ? pieces : 0); k++) pts.push([(px + (x - px) * k / pieces) * scale, (py + (y - py) * k / pieces) * scale]);
      });
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
        const left = Math.max(0, Math.floor(Math.min(ax, bx) - radius - 1)), right = Math.min(width - 1, Math.ceil(Math.max(ax, bx) + radius + 1));
        const top = Math.max(0, Math.floor(Math.min(ay, by) - radius - 1)), bottom = Math.min(height - 1, Math.ceil(Math.max(ay, by) + radius + 1));
        x0 = Math.min(x0, left); x1 = Math.max(x1, right); y0 = Math.min(y0, top); y1 = Math.max(y1, bottom);
        const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy;
        for (let y = top; y <= bottom; y++) {
          for (let x = left; x <= right; x++) {
            const px = x + .5 - ax, py = y + .5 - ay;
            const t = length ? Math.max(0, Math.min(1, (px * dx + py * dy) / length)) : 0;
            const ex = px - dx * t, ey = py - dy * t;
            const d2 = ex * ex + ey * ey;
            if (d2 >= reach) continue;
            const edge = radius + .5 - Math.sqrt(d2);
            const level = edge >= 1 ? STEPS : Math.max(1, Math.round(edge * STEPS));
            const at = y * width + x;
            if (level > cover[at]) cover[at] = level;
          }
        }
      }
    }
    if (x1 < x0) continue;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const at = y * width + x, level = cover[at];
        if (!level) continue;
        cover[at] = 0;
        // Later chalk over earlier chalk: only paint if this stroke is at least as strong as what is there.
        if (paint) {
          paint(at, level / STEPS);
          continue;
        }
        const here = pixels[at], hereLevel = here ? (here - 1) % STEPS + 1 : 0;
        if (layered || level >= hereLevel || !here) pixels[at] = base + (layered && level<3 && here ? STEPS : level);
      }
    }
  }
  return { width, height, pixels: rgb ?? pixels, inks: rgb ? null : inks };
}

// strokes -> PNG bytes. text: optional tEXt metadata (ASCII/Latin-1 only), e.g. { Title, Description }.
export async function strokesToPng(strokes, { scale = PNG_SCALE, text = {} } = {}) {
  const { width, height, pixels, inks } = rasterise(strokes, scale);
  const stride = width * (inks ? 1 : 3);
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) raw.set(pixels.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  const header = new Uint8Array([...u32(width), ...u32(height), 8, inks ? 3 : 2, 0, 0, 0]);
  const parts = [new Uint8Array(PNG_SIGNATURE), chunk('IHDR', header)];
  if (inks) parts.push(chunk('PLTE', new Uint8Array(palette(inks).flat())));
  for (const [key, value] of Object.entries(text)) {
    const latin = String(value).normalize('NFKD').replace(/[^\x20-\x7e]/g, '').slice(0, 300);
    if (latin) parts.push(chunk('tEXt', new Uint8Array([...key, '\0', ...latin].map(ch => typeof ch === 'string' ? ch.charCodeAt(0) : ch))));
  }
  parts.push(chunk('IDAT', await deflate(raw)), chunk('IEND', new Uint8Array(0)));
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

export function isPng(bytes) {
  return bytes?.length > 33 && PNG_SIGNATURE.every((value, i) => bytes[i] === value);
}
