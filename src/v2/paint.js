import * as THREE from 'three';

// Hand-painted storybook textures, generated on a canvas at load time: no photos, no downloads.
// Most textures are near-neutral in hue so one painted surface can be tinted by the material or vertex colour,
// and every one tiles. Brush dabs, edge wear and small imperfections come from a seeded random stream, so every
// visitor sees the same paintwork. Normal maps are derived from the paint (darker = lower).

export function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
const grey = (v, a = 1) => { const n = Math.max(0, Math.min(255, Math.round(v * 255))); return `rgba(${n},${n},${n},${a})`; };
const warm = (v, a = 1, t = 0) => {
  // A grey with a small warm (t>0) or cool (t<0) lean, so the paint never looks digital-flat.
  const r = v * (1 + t * .06), g = v * (1 + t * .01), b = v * (1 - t * .07);
  const f = x => Math.max(0, Math.min(255, Math.round(x * 255)));
  return `rgba(${f(r)},${f(g)},${f(b)},${a})`;
};

function surface(size) {
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
  return { canvas, ctx: canvas.getContext('2d', { willReadFrequently: true }) };
}
// Draw something that may cross the edge of a tiling texture at every wrapped position it touches.
function wrapped(size, x, y, r, draw) {
  for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
    if (x + ox + r < 0 || x + ox - r > size || y + oy + r < 0 || y + oy - r > size) continue;
    draw(x + ox, y + oy);
  }
}
// One brush dab: a soft, tapered stroke with a couple of bristle lines inside it.
function dab(ctx, size, x, y, len, width, angle, fill, bristle, rand) {
  wrapped(size, x, y, len, (px, py) => {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(0, 0, len / 2, width / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    if (bristle) {
      ctx.strokeStyle = bristle;
      ctx.lineWidth = Math.max(.6, width * .16);
      for (let i = 0; i < 2; i++) {
        const o = (rand() - .5) * width * .6;
        ctx.beginPath();
        ctx.moveTo(-len * .42, o);
        ctx.quadraticCurveTo(0, o + (rand() - .5) * width * .4, len * .42, o);
        ctx.stroke();
      }
    }
    ctx.restore();
  });
}
function blotches(ctx, size, rand, count, rMin, rMax, light, dark, alpha) {
  for (let i = 0; i < count; i++) {
    const x = rand() * size, y = rand() * size, r = rMin + rand() * (rMax - rMin);
    const tone = rand() < .5 ? light : dark;
    wrapped(size, x, y, r, (px, py) => {
      const g = ctx.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, warm(tone, alpha, rand() - .3)); g.addColorStop(1, warm(tone, 0));
      ctx.fillStyle = g;
      ctx.fillRect(px - r, py - r, r * 2, r * 2);
    });
  }
}
function strokes(ctx, size, rand, count, { len = [8, 26], width = [3, 7], angle = 0, spread = Math.PI, tone = [.75, 1], alpha = [.06, .16], warmth = .4 } = {}) {
  for (let i = 0; i < count; i++) {
    const v = tone[0] + rand() * (tone[1] - tone[0]);
    const a = alpha[0] + rand() * (alpha[1] - alpha[0]);
    const l = len[0] + rand() * (len[1] - len[0]), w = width[0] + rand() * (width[1] - width[0]);
    dab(ctx, size, rand() * size, rand() * size, l, w, angle + (rand() - .5) * spread, warm(v, a, (rand() - .5) * 2 + warmth),
      warm(v * (rand() < .5 ? .9 : 1.08), a * .9), rand);
  }
}
function speckle(ctx, size, rand, count, tone, alpha, r = 1.2) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = grey(tone[0] + rand() * (tone[1] - tone[0]), alpha);
    ctx.beginPath(); ctx.arc(rand() * size, rand() * size, r * (.4 + rand()), 0, Math.PI * 2); ctx.fill();
  }
}
function crack(ctx, size, rand, x, y, length, tone = .35, alpha = .45) {
  ctx.strokeStyle = grey(tone, alpha);
  ctx.lineWidth = .9;
  let a = rand() * Math.PI * 2;
  ctx.beginPath(); ctx.moveTo(x, y);
  for (let s = 0; s < length; s += 4) {
    a += (rand() - .5) * .9;
    x += Math.cos(a) * 4; y += Math.sin(a) * 4;
    ctx.lineTo(x, y);
  }
  ctx.stroke();
}
// Rounded rectangle with a slightly wobbly, hand-cut outline.
function wobblyRect(ctx, rand, x, y, w, h, r, wobble = 1.2) {
  const pts = [];
  const steps = 5;
  const edge = (ax, ay, bx, by) => { for (let i = 0; i < steps; i++) { const t = i / steps; pts.push([ax + (bx - ax) * t + (rand() - .5) * wobble, ay + (by - ay) * t + (rand() - .5) * wobble]); } };
  edge(x + r, y, x + w - r, y); edge(x + w, y + r, x + w, y + h - r); edge(x + w - r, y + h, x + r, y + h); edge(x, y + h - r, x, y + r);
  ctx.beginPath();
  pts.forEach(([px, py], i) => i ? ctx.lineTo(px, py) : ctx.moveTo(px, py));
  ctx.closePath();
}

// ---- The paint library --------------------------------------------------------------------------
const recipes = {
  plaster(ctx, s, rand) {
    ctx.fillStyle = warm(.9, 1, .3); ctx.fillRect(0, 0, s, s);
    blotches(ctx, s, rand, 50, s * .06, s * .2, .98, .8, .22);
    strokes(ctx, s, rand, s * 3.2, { len: [s * .02, s * .06], width: [s * .008, s * .016], angle: .4, spread: 1.4, tone: [.8, 1], alpha: [.05, .13] });
    speckle(ctx, s, rand, s * .6, [.55, .75], .25);
    for (let i = 0; i < 3; i++) crack(ctx, s, rand, rand() * s, rand() * s, s * (.05 + rand() * .08), .45, .4);
    // Chips where the plaster has worn back to the darker render underneath.
    for (let i = 0; i < 12; i++) { ctx.fillStyle = warm(.7, .35); wobblyRect(ctx, rand, rand() * s, rand() * s, 4 + rand() * 10, 3 + rand() * 7, 2, 2); ctx.fill(); }
  },
  brick(ctx, s, rand) {
    ctx.fillStyle = warm(.93, 1, .2); ctx.fillRect(0, 0, s, s);
    strokes(ctx, s, rand, s * .8, { tone: [.85, 1], alpha: [.05, .12] });
    const rows = 8, cols = 4, bh = s / rows, bw = s / cols, gap = Math.max(2, s / 110);
    for (let r = 0; r < rows; r++) for (let c = -1; c < cols; c++) {
      const x = c * bw + (r % 2 ? bw / 2 : 0), y = r * bh;
      const v = .55 + rand() * .24 - (rand() < .08 ? .12 : 0);
      ctx.fillStyle = warm(v, 1, .4 + rand() * .6);
      wobblyRect(ctx, rand, x + gap, y + gap, bw - gap * 2, bh - gap * 2, gap * 1.4, gap * .7);
      ctx.fill();
      // Painted light along the top edge, shadow along the bottom: the storybook way of saying "this sticks out".
      ctx.fillStyle = warm(Math.min(1, v + .16), .55); ctx.fillRect(x + gap * 2, y + gap * 1.2, bw - gap * 4, gap * .9);
      ctx.fillStyle = warm(v * .7, .55); ctx.fillRect(x + gap * 2, y + bh - gap * 2, bw - gap * 4, gap * .9);
      for (let k = 0; k < 7; k++) dab(ctx, s, x + gap + rand() * (bw - gap * 2), y + gap + rand() * (bh - gap * 2), bw * .25, bh * .18, (rand() - .5) * .3,
        warm(v * (.88 + rand() * .24), .3), null, rand);
      // Edge wear: a chipped corner or two.
      if (rand() < .45) { ctx.fillStyle = warm(.9, .9); ctx.beginPath(); const cx = rand() < .5 ? x + gap : x + bw - gap, cy = rand() < .5 ? y + gap : y + bh - gap; ctx.arc(cx, cy, gap * (1 + rand() * 1.6), 0, Math.PI * 2); ctx.fill(); }
    }
    speckle(ctx, s, rand, s * .5, [.4, .6], .2);
  },
  planks(ctx, s, rand) {
    const n = 6, pw = s / n;
    for (let i = 0; i < n; i++) {
      const v = .68 + rand() * .2;
      ctx.fillStyle = warm(v, 1, .6); ctx.fillRect(i * pw, 0, pw, s);
      for (let k = 0; k < 40; k++) {
        const x = i * pw + 3 + rand() * (pw - 6);
        ctx.strokeStyle = warm(v * (rand() < .5 ? .82 : 1.1), .35); ctx.lineWidth = .6 + rand() * 1.4;
        ctx.beginPath(); ctx.moveTo(x, 0);
        for (let y = 0; y <= s; y += s / 8) ctx.lineTo(x + Math.sin(y * .03 + k) * 1.5 + (rand() - .5), y);
        ctx.stroke();
      }
      if (rand() < .7) { // a knot
        const kx = i * pw + pw * (.3 + rand() * .4), ky = rand() * s;
        for (let r = 6; r > 0; r -= 2) { ctx.strokeStyle = warm(v * .6, .5); ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(kx, ky, r * .7, r * 1.6, 0, 0, Math.PI * 2); ctx.stroke(); }
      }
      ctx.fillStyle = warm(.28, .9); ctx.fillRect(i * pw, 0, Math.max(1.5, s / 220), s);
      ctx.fillStyle = warm(Math.min(1, v + .15), .5); ctx.fillRect(i * pw + 2, 0, 1.2, s);
      for (const y of [s * .1, s * .9]) { ctx.fillStyle = warm(.3, .8); ctx.beginPath(); ctx.arc(i * pw + pw / 2, y, 1.6, 0, Math.PI * 2); ctx.fill(); }
    }
    blotches(ctx, s, rand, 14, s * .05, s * .14, .95, .6, .15);
  },
  shingles(ctx, s, rand) {
    ctx.fillStyle = warm(.35, 1); ctx.fillRect(0, 0, s, s);
    const rows = 8, cols = 6, h = s / rows, w = s / cols;
    for (let r = 0; r < rows; r++) for (let c = -1; c <= cols; c++) {
      const x = c * w + (r % 2 ? w / 2 : 0), y = r * h;
      const v = .62 + rand() * .3;
      ctx.fillStyle = warm(v, 1, .2 + rand() * .8);
      ctx.beginPath();
      ctx.moveTo(x + 1.5, y - 2);
      ctx.lineTo(x + w - 1.5, y - 2);
      ctx.lineTo(x + w - 1.5, y + h * .62);
      ctx.quadraticCurveTo(x + w - 1.5, y + h + 1, x + w / 2, y + h + 1.5);
      ctx.quadraticCurveTo(x + 1.5, y + h + 1, x + 1.5, y + h * .62);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = warm(Math.min(1, v + .18), .5); ctx.fillRect(x + 3, y + 1, w - 6, 2);
      for (let k = 0; k < 4; k++) dab(ctx, s, x + w * (.2 + rand() * .6), y + h * (.2 + rand() * .6), w * .4, h * .12, Math.PI / 2 + (rand() - .5) * .3, warm(v * (.85 + rand() * .3), .25), null, rand);
      if (rand() < .1) { ctx.fillStyle = 'rgba(120,150,90,.35)'; ctx.beginPath(); ctx.arc(x + w * rand(), y + h * .8, 3 + rand() * 4, 0, Math.PI * 2); ctx.fill(); } // moss
    }
  },
  cobble(ctx, s, rand) {
    ctx.fillStyle = warm(.42, 1); ctx.fillRect(0, 0, s, s);
    const n = 7, cell = s / n;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const cx = (c + .5 + (rand() - .5) * .25 + (r % 2) * .5) * cell, cy = (r + .5 + (rand() - .5) * .25) * cell;
      const v = .62 + rand() * .3, rad = cell * .43;
      wrapped(s, cx, cy, rad * 1.2, (px, py) => {
        ctx.fillStyle = warm(v, 1, rand() - .2);
        ctx.beginPath();
        for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2; const rr = rad * (.82 + rand() * .22); k ? ctx.lineTo(px + Math.cos(a) * rr * 1.1, py + Math.sin(a) * rr) : ctx.moveTo(px + Math.cos(a) * rr * 1.1, py + Math.sin(a) * rr); }
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = warm(Math.min(1, v + .17), .45); ctx.beginPath(); ctx.ellipse(px - rad * .2, py - rad * .3, rad * .5, rad * .22, -.3, 0, Math.PI * 2); ctx.fill();
      });
    }
    speckle(ctx, s, rand, s * .5, [.3, .9], .2);
  },
  paving(ctx, s, rand) {
    ctx.fillStyle = warm(.55, 1); ctx.fillRect(0, 0, s, s);
    const n = 4, cell = s / n, gap = Math.max(2, s / 140);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const x = c * cell + (r % 2 ? cell / 2 : 0), y = r * cell, v = .8 + rand() * .14;
      for (const ox of [0, -s]) {
        ctx.fillStyle = warm(v, 1, .3);
        wobblyRect(ctx, rand, x + ox + gap, y + gap, cell - gap * 2, cell - gap * 2, gap * 3, 1.4); ctx.fill();
        ctx.fillStyle = warm(Math.min(1, v + .1), .5); ctx.fillRect(x + ox + gap * 3, y + gap * 1.5, cell - gap * 6, gap * .8);
      }
    }
    strokes(ctx, s, rand, s * 1.5, { tone: [.75, 1], alpha: [.04, .1] });
    for (let i = 0; i < 5; i++) crack(ctx, s, rand, rand() * s, rand() * s, s * .07, .4, .35);
    speckle(ctx, s, rand, s * .8, [.4, .7], .25);
  },
  asphalt(ctx, s, rand) {
    ctx.fillStyle = warm(.6, 1, -.2); ctx.fillRect(0, 0, s, s);
    blotches(ctx, s, rand, 40, s * .05, s * .18, .7, .5, .25);
    strokes(ctx, s, rand, s * 2, { len: [4, 14], width: [2, 5], tone: [.45, .8], alpha: [.06, .14], warmth: -.3 });
    speckle(ctx, s, rand, s * 4, [.35, .9], .3, 1);
    // A repair patch and some hairline cracks.
    ctx.fillStyle = warm(.52, .5); wobblyRect(ctx, rand, s * rand() * .7, s * rand() * .7, s * .2, s * .12, 6, 3); ctx.fill();
    for (let i = 0; i < 4; i++) crack(ctx, s, rand, rand() * s, rand() * s, s * .1, .3, .3);
  },
  ground(ctx, s, rand) {
    ctx.fillStyle = warm(.86, 1, .2); ctx.fillRect(0, 0, s, s);
    blotches(ctx, s, rand, 40, s * .05, s * .16, 1, .72, .28);
    // Short blade-like dabs: grass painted with a flat brush, mostly upright.
    strokes(ctx, s, rand, s * 9, { len: [s * .012, s * .03], width: [s * .004, s * .008], angle: Math.PI / 2, spread: .9, tone: [.65, 1.05], alpha: [.12, .28], warmth: .1 });
    speckle(ctx, s, rand, s * .5, [1, 1], .3, 1);
  },
  bark(ctx, s, rand) {
    ctx.fillStyle = warm(.62, 1, .5); ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < s * .6; i++) {
      const x = rand() * s, v = .45 + rand() * .45;
      ctx.strokeStyle = warm(v, .5, .5); ctx.lineWidth = 1 + rand() * 3;
      ctx.beginPath(); ctx.moveTo(x, -10);
      for (let y = 0; y < s + 10; y += 12) ctx.lineTo(x + Math.sin(y * .04 + i) * 3, y);
      ctx.stroke();
    }
    for (let i = 0; i < 50; i++) { ctx.fillStyle = warm(.3, .45); ctx.fillRect(rand() * s, rand() * s, 4 + rand() * 9, 1.4); }
  },
  fur(ctx, s, rand) {
    ctx.fillStyle = warm(.86, 1, .2); ctx.fillRect(0, 0, s, s);
    blotches(ctx, s, rand, 30, s * .05, s * .14, .98, .78, .2);
    strokes(ctx, s, rand, s * 14, { len: [s * .015, s * .035], width: [s * .003, s * .006], angle: Math.PI / 2, spread: .5, tone: [.7, 1.08], alpha: [.12, .3], warmth: .2 });
  },
  knit(ctx, s, rand) {
    ctx.fillStyle = warm(.55, 1); ctx.fillRect(0, 0, s, s);
    const cw = s / 16, ch = s / 12;
    for (let r = 0; r < 12; r++) for (let c = 0; c < 16; c++) {
      const x = c * cw + cw / 2, y = r * ch + ch / 2, v = .82 + rand() * .14;
      for (const side of [-1, 1]) {
        ctx.save(); ctx.translate(x + side * cw * .2, y); ctx.rotate(side * .55);
        const g = ctx.createLinearGradient(0, -ch * .6, 0, ch * .6);
        g.addColorStop(0, warm(Math.min(1, v + .12))); g.addColorStop(1, warm(v * .75));
        ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, cw * .26, ch * .62, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    }
  },
  foliage(ctx, s, rand) {
    ctx.fillStyle = warm(.55, 1); ctx.fillRect(0, 0, s, s);
    // Overlapping painted leaves, lit from above: darker leaves underneath, lighter ones on top.
    for (let i = 0; i < s * 2.4; i++) {
      const v = .5 + (i / (s * 2.4)) * .45 + (rand() - .5) * .15;
      const x = rand() * s, y = rand() * s, l = s * (.03 + rand() * .025);
      wrapped(s, x, y, l, (px, py) => {
        ctx.save(); ctx.translate(px, py); ctx.rotate(rand() * Math.PI * 2);
        ctx.fillStyle = warm(v, 1, .2);
        ctx.beginPath(); ctx.moveTo(-l, 0); ctx.quadraticCurveTo(0, -l * .55, l, 0); ctx.quadraticCurveTo(0, l * .55, -l, 0); ctx.fill();
        ctx.strokeStyle = warm(v * .78, .6); ctx.lineWidth = .8; ctx.beginPath(); ctx.moveTo(-l * .8, 0); ctx.lineTo(l * .8, 0); ctx.stroke();
        ctx.restore();
      });
    }
  },
  // A pebble's skin: warm grey, mottled, peppered with tiny dark and pale grains, a few hairline cracks and
  // pale lichen freckles. Near-neutral so the vertex colour carries the stone's actual tint.
  pebble(ctx, s, rand) {
    ctx.fillStyle = warm(.8, 1, .15); ctx.fillRect(0, 0, s, s);
    blotches(ctx, s, rand, 70, s * .03, s * .13, .96, .66, .28);
    strokes(ctx, s, rand, s * 1.6, { len: [5, 16], width: [2, 6], tone: [.62, 1], alpha: [.05, .13] });
    speckle(ctx, s, rand, s * 3.5, [.4, 1], .32, 1.2);
    for (let i = 0; i < 9; i++) crack(ctx, s, rand, rand() * s, rand() * s, s * .07, .28, .4);
    for (let i = 0; i < 16; i++) { ctx.fillStyle = 'rgba(205,215,150,.34)'; ctx.beginPath(); ctx.arc(rand() * s, rand() * s, 2 + rand() * 5, 0, Math.PI * 2); ctx.fill(); }
  },
  stone(ctx, s, rand) {
    ctx.fillStyle = warm(.78, 1, .1); ctx.fillRect(0, 0, s, s);
    blotches(ctx, s, rand, 60, s * .04, s * .16, .95, .6, .3);
    strokes(ctx, s, rand, s * 2, { len: [6, 20], width: [3, 8], tone: [.6, 1], alpha: [.06, .16] });
    speckle(ctx, s, rand, s * 2, [.3, 1], .3, 1.1);
    for (let i = 0; i < 6; i++) crack(ctx, s, rand, rand() * s, rand() * s, s * .08, .35, .35);
    for (let i = 0; i < 10; i++) { ctx.fillStyle = 'rgba(110,140,80,.22)'; ctx.beginPath(); ctx.arc(rand() * s, rand() * s, 4 + rand() * 10, 0, Math.PI * 2); ctx.fill(); }
  }
};
// How strongly each surface's paint turns into relief.
const relief = { plaster: 1.2, brick: 3, planks: 2.2, shingles: 3, cobble: 3.2, paving: 2, asphalt: 1.4, ground: 1.6, bark: 3, fur: 1.4, knit: 3, foliage: 2.4, stone: 2.2, pebble: 2.6 };

function normalFrom(canvas, strength) {
  const { width: w, height: h } = canvas;
  const src = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = (src[i * 4] * .3 + src[i * 4 + 1] * .59 + src[i * 4 + 2] * .11) / 255;
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const octx = out.getContext('2d');
  const img = octx.createImageData(w, h);
  const L = (x, y) => lum[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (L(x + 1, y - 1) + 2 * L(x + 1, y) + L(x + 1, y + 1) - L(x - 1, y - 1) - 2 * L(x - 1, y) - L(x - 1, y + 1)) * strength;
    const dy = (L(x - 1, y + 1) + 2 * L(x, y + 1) + L(x + 1, y + 1) - L(x - 1, y - 1) - 2 * L(x, y - 1) - L(x + 1, y - 1)) * strength;
    const len = Math.hypot(dx, dy, 1);
    const i = (y * w + x) * 4;
    img.data[i] = (-dx / len * .5 + .5) * 255;
    img.data[i + 1] = (dy / len * .5 + .5) * 255;
    img.data[i + 2] = (1 / len * .5 + .5) * 255;
    img.data[i + 3] = 255;
  }
  octx.putImageData(img, 0, 0);
  return out;
}

export function makePainter({ tier = 'high', track = t => t } = {}) {
  const cache = new Map();
  const anisotropy = tier === 'low' ? 4 : 8;
  const finish = (canvas, color = true) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = anisotropy;
    return track(t);
  };
  // { map, normalMap } for a named surface, painted once and shared.
  function paint(kind) {
    if (cache.has(kind)) return cache.get(kind);
    const size = tier === 'low' && !['brick', 'shingles', 'planks', 'knit'].includes(kind) ? 256 : 512;
    const { canvas, ctx } = surface(size);
    recipes[kind](ctx, size, seeded([...kind].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7)));
    const result = { map: finish(canvas), normalMap: finish(normalFrom(canvas, relief[kind] ?? 1.5), false) };
    cache.set(kind, result);
    return result;
  }
  // A canvas sprite sheet of painted leaf clusters (2x2), alpha-cut, for the fringe cards round a canopy.
  function leafCards() {
    if (cache.has('leafCards')) return cache.get('leafCards');
    const size = tier === 'low' ? 256 : 512;
    const { canvas, ctx } = surface(size);
    const rand = seeded(4242), half = size / 2;
    for (let cell = 0; cell < 4; cell++) {
      const ox = (cell % 2) * half, oy = Math.floor(cell / 2) * half;
      for (let i = 0; i < 70; i++) {
        const t = i / 70, a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * half * .36;
        const x = ox + half / 2 + Math.cos(a) * r, y = oy + half / 2 + Math.sin(a) * r * .9;
        const l = half * (.09 + rand() * .05), v = .5 + t * .45;
        ctx.save(); ctx.translate(x, y); ctx.rotate(a + (rand() - .5));
        ctx.fillStyle = warm(v, 1, .3);
        ctx.beginPath(); ctx.moveTo(-l, 0); ctx.quadraticCurveTo(0, -l * .6, l, 0); ctx.quadraticCurveTo(0, l * .6, -l, 0); ctx.fill();
        ctx.strokeStyle = warm(v * .7, .7); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-l * .8, 0); ctx.lineTo(l * .8, 0); ctx.stroke();
        ctx.restore();
      }
    }
    const result = { map: finish(canvas) };
    result.map.wrapS = result.map.wrapT = THREE.ClampToEdgeWrapping;
    cache.set('leafCards', result);
    return result;
  }
  // Stripy canvas for awnings, in two given colours, with painted edges and a little sun-fading.
  function fabric(a, b, stripes = 8) {
    const key = `fabric:${a}:${b}:${stripes}`;
    if (cache.has(key)) return cache.get(key);
    const size = 256;
    const { canvas, ctx } = surface(size);
    const rand = seeded(99);
    const w = size / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 ? b : a;
      ctx.beginPath(); ctx.moveTo(i * w, 0);
      for (let y = 0; y <= size; y += 16) ctx.lineTo(i * w + (rand() - .5) * 1.6, y);
      for (let y = size; y >= 0; y -= 16) ctx.lineTo((i + 1) * w + (rand() - .5) * 1.6, y);
      ctx.fill();
    }
    strokes(ctx, size, rand, 900, { len: [6, 18], width: [2, 4], angle: Math.PI / 2, spread: .3, tone: [.85, 1.1], alpha: [.05, .12] });
    blotches(ctx, size, rand, 10, 20, 50, 1, .8, .12);
    const result = { map: finish(canvas) };
    cache.set(key, result);
    return result;
  }
  // A hand-lettered sign board: painted background, border, serif letters. emissiveMap holds just the letters
  // (and border) so they can glow after dark.
  function signboard(text, sub = '', { board = '#2f4a3c', ink = '#f3dfae', border = '#c99a4a', width = 512, height = 160, font = 'Georgia, "Times New Roman", serif', glowBorder = true } = {}) {
    const key = `sign:${text}:${sub}:${board}:${ink}:${width}x${height}`;
    if (cache.has(key)) return cache.get(key);
    const make = (lit) => {
      const canvas = Object.assign(document.createElement('canvas'), { width, height });
      const ctx = canvas.getContext('2d');
      const rand = seeded(text.length * 97 + 3);
      ctx.fillStyle = lit ? '#000' : board; ctx.fillRect(0, 0, width, height);
      if (!lit) {
        strokes(ctx, Math.max(width, height), rand, 700, { len: [10, 40], width: [3, 7], angle: 0, spread: .2, tone: [.8, 1.2], alpha: [.04, .1] });
        blotches(ctx, Math.max(width, height), rand, 12, 20, 60, 1, .6, .12);
      }
      const pad = height * .08;
      if (!lit || glowBorder) {
        ctx.strokeStyle = lit ? '#fff' : border; ctx.lineWidth = height * .045;
        wobblyRect(ctx, rand, pad, pad, width - pad * 2, height - pad * 2, height * .12, 1.5); ctx.stroke();
      }
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const big = sub ? height * .44 : height * .56;
      ctx.font = `700 ${big}px ${font}`;
      let fit = ctx.measureText(text).width;
      const max = width - pad * 5;
      if (fit > max) ctx.font = `700 ${big * max / fit}px ${font}`;
      if (!lit) { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillText(text, width / 2 + 2, (sub ? height * .42 : height / 2) + 3); }
      ctx.fillStyle = lit ? '#fff' : ink;
      ctx.fillText(text, width / 2, sub ? height * .42 : height / 2);
      if (sub) {
        ctx.font = `600 ${height * .17}px ${font}`;
        ctx.fillText(sub.split('').join(String.fromCharCode(8202)), width / 2, height * .74);
      }
      return canvas;
    };
    const result = { map: finish(make(false)), emissiveMap: finish(make(true)), aspect: width / height };
    for (const t of [result.map, result.emissiveMap]) { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; }
    cache.set(key, result);
    return result;
  }
  return { paint, leafCards, fabric, signboard };
}
