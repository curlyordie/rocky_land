import { brushOpacity, brushPaths, brushTypes } from './brushes.js';
// A drawing is a list of marks on a 100 x 64 sheet. Each mark has a color index, line weight and points.
// Marks with f:true are filled shapes. The older line-art motifs are still used by posters and archived sketches.

export const SHEET = { width: 100, height: 64 };
export const INK = ['#f4f1ea', '#ff754d', '#55edff', '#ffd166', '#a8a3ff', '#70ffc8', '#ff6589', '#242039', '#645479', '#81b2b4', '#f5dcb1',
  '#10192b', '#24304b', '#3e5675', '#678ca1', '#d68676', '#f7ceb1', '#9abcc1',
  '#211921', '#48313b', '#7c454d', '#bd6d61', '#e6a365', '#ffe8b9', '#a7a2ac',
  '#152524', '#2b4640', '#456752', '#7a9066', '#d99069', '#eed7a0', '#b0b899',
  '#231d3a', '#42355e', '#725084', '#a37a9f', '#ed968d', '#fbd9c7', '#87b9c6',
  '#171b22', '#343a44', '#59616b', '#8d9398', '#c29d82', '#f1ddba', '#afb8ba', '#ad724f',
  '#f3e9d1', '#d5c7ad', '#a99c8c', '#6b645d', '#363333', '#272529',
  '#a9c6cc', '#bfd0aa', '#e2a99b', '#e9d39a', '#91a8be', '#dac1ce', '#e6d9c1', '#c3523e', '#385880', '#dfac3e'];
export const GALLERY_LIMIT = 24;

function rng(seed) {
  let s = (Number(seed) >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashText(text) {
  let h = 2166136261;
  for (const ch of String(text)) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0;
  return h >>> 0;
}

const round = v => Math.round(v * 10) / 10;
const line = (c, w, ...p) => ({ c, w, p: p.map(([x, y]) => [round(x), round(y)]) });
function arc(c, w, cx, cy, rx, ry, from = 0, to = Math.PI * 2, steps = 28) {
  const p = [];
  for (let i = 0; i <= steps; i++) {
    const a = from + (to - from) * i / steps;
    p.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return line(c, w, ...p);
}
const circle = (c, w, cx, cy, r, steps = 26) => arc(c, w, cx, cy, r, r, 0, Math.PI * 2, steps);
function spiral(c, w, cx, cy, r0, r1, turns, tilt = 0, squash = 1, steps = 70) {
  const p = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, a = tilt + t * turns * Math.PI * 2, r = r0 + (r1 - r0) * t;
    p.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r * squash]);
  }
  return line(c, w, ...p);
}
const star = (c, cx, cy, r) => [line(c, .8, [cx - r, cy], [cx + r, cy]), line(c, .8, [cx, cy - r], [cx, cy + r])];
function sky(rand, n, area = [0, 0, 100, 64]) {
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push(...star(rand() < .3 ? 3 : 0, area[0] + rand() * (area[2] - area[0]), area[1] + rand() * (area[3] - area[1]), .9 + rand() * 1.4));
  }
  return out;
}
const ground = (c, y = 54) => line(c, 1, [4, y], [96, y]);

// Every motif is (rand) => strokes. The rand function gives each picture its own wobble, size and details.
const motifs = {
  mercury: r => {
    const peak=13+r()*6;
    const water=Array.from({length:10},(_,i)=>{
      const x=5+r()*81, y=32+r()*24;
      return line(i%3===0 ? 3 : 2,.65,[x,y],[x+7+r()*7,y+.8]);
    });
    return [line(4,1.3,[4,31],[22,peak+5],[30,27],[51,peak],[74,30],[94,23]),
      circle(3,1.1,76,15,6), ...water,
      arc(0,1.6,52,39,20,8,0,Math.PI,22),line(0,1.3,[32,39],[72,39]),
      line(1,1.27,[49,38],[70,52]),line(1,1.45,[66,51],[74,54]),
      line(0,1,[25,40],[13,37],[7,37]),line(3,1,[13,37],[13,24]),circle(3,1,13,24,2,15)];
  },
  blackhole: r => {
    const s = [...sky(r, 14)];
    for (let i = 0; i < 4; i++) s.push(arc(i % 2 ? 1 : 3, 1, 50, 32, 40 - i * 7, 8 - i * 1.4, Math.PI * 1.05, Math.PI * 2.0 + 0.1));
    for (let i = 0; i < 4; i++) s.push(arc(i % 2 ? 1 : 3, 1, 50, 32, 40 - i * 7, 8 - i * 1.4, 0, Math.PI * .98));
    s.push(circle(0, 1.6, 50, 32, 9), circle(4, .8, 50, 32, 11.5));
    s.push(line(2, .8, [50, 21], [50, 6]), line(2, .8, [50, 43], [50, 58]));
    return s;
  },
  galaxy: r => [...sky(r, 18), spiral(4, 1, 50, 32, 2, 30, 2.3, r() * 3, .55), spiral(2, 1, 50, 32, 2, 30, 2.3, Math.PI + r() * 3, .55), circle(3, 1.2, 50, 32, 2.5)],
  planet: r => {
    const s = [...sky(r, 14), circle(3, 1.3, 50, 32, 14)];
    s.push(arc(1, 1.1, 50, 32, 28, 6, Math.PI, Math.PI * 2, 30), arc(1, 1.1, 50, 32, 28, 6, 0, Math.PI, 30), arc(1, .8, 50, 32, 23, 4.6, 0, Math.PI * 2, 30));
    s.push(line(3, .8, [38, 29], [62, 29]), line(3, .8, [37, 34], [63, 34]));
    return s;
  },
  moon: r => {
    const s = [...sky(r, 20), arc(0, 1.4, 50, 32, 17, 17, Math.PI * .5, Math.PI * 1.5), arc(0, 1.4, 56, 32, 17, 17, Math.PI * .5, Math.PI * 1.5)];
    for (let i = 0; i < 3; i++) s.push(circle(4, .8, 38 + r() * 6, 24 + r() * 16, 1.2 + r() * 1.8, 12));
    return s;
  },
  rocket: r => [...sky(r, 14), line(0, 1.2, [50, 6], [57, 22], [57, 44], [43, 44], [43, 22], [50, 6]), circle(2, 1, 50, 25, 4),
    line(1, 1.2, [43, 36], [34, 48], [43, 44]), line(1, 1.2, [57, 36], [66, 48], [57, 44]),
    line(3, 1, [46, 44], [50, 58 + r() * 3], [54, 44]), line(3, .8, [48, 44], [50, 52], [52, 44])],
  telescope: r => [...sky(r, 12), line(0, 1.4, [24, 36], [66, 14], [70, 21], [28, 43], [24, 36]), line(4, 1, [50, 22], [56, 30]), line(0, 1.2, [47, 38], [36, 56]), line(0, 1.2, [47, 38], [58, 56]), line(0, 1.2, [47, 38], [47, 56]), ...star(3, 82, 12, 3.4)],
  atom: () => [circle(1, 1.4, 50, 32, 3.2), arc(2, 1, 50, 32, 30, 11, 0, 6.3, 40), ...[1, 2].map(i => ({ c: 2, w: 1, p: arc(2, 1, 0, 0, 30, 11, 0, 6.3, 40).p.map(([x, y]) => { const a = i * Math.PI / 3, dx = x, dy = y; return [round(50 + dx * Math.cos(a) - dy * Math.sin(a)), round(32 + dx * Math.sin(a) + dy * Math.cos(a))]; }) })), circle(3, 1.6, 78, 32, 1.6, 8), circle(3, 1.6, 35, 19, 1.6, 8), circle(3, 1.6, 35, 45, 1.6, 8)],
  dna: r => {
    const a = [], b = [], s = [];
    for (let i = 0; i <= 40; i++) { const x = 8 + i * 2.2, y = 32 + Math.sin(i / 3.2) * 16; a.push([x, y]); b.push([x, 64 - y]); }
    s.push(line(2, 1.2, ...a), line(1, 1.2, ...b));
    for (let i = 2; i < 40; i += 3) s.push(line(0, .8, a[i], b[i]));
    return s;
  },
  lightning: r => [...sky(r, 6), arc(0, 1.3, 36, 20, 16, 9, Math.PI, Math.PI * 2.2), arc(0, 1.3, 58, 18, 18, 11, Math.PI, Math.PI * 2.1), line(3, 1.6, [52, 24], [42, 38], [51, 38], [40, 58], [64, 34], [54, 34], [60, 24], [52, 24])],
  volcano: r => {
    const s = [ground(0, 56), line(0, 1.3, [18, 56], [42, 24], [58, 24], [82, 56]), line(1, 1.2, [42, 24], [47, 28], [53, 25], [58, 24])];
    for (let i = 0; i < 6; i++) { const x = 44 + r() * 12; s.push(line(1, 1, [x, 22], [x + (r() - .5) * 8, 12 - r() * 6])); s.push(circle(3, .9, x + (r() - .5) * 14, 8 + r() * 6, 1 + r() * 1.5, 10)); }
    s.push(arc(5, 1, 62, 9, 10, 4, 0, 6.3, 20));
    return s;
  },
  mountain: r => [...sky(r, 6, [0, 0, 100, 25]), line(0, 1.3, [4, 54], [30, 20], [42, 34], [56, 12], [96, 54]), line(0, 1, [24, 29], [30, 34], [35, 29]), line(0, 1, [49, 21], [56, 28], [62, 20]), line(3, 1, [76, 12], [76, 12.1]), circle(3, 1.2, 80, 12, 4.5), ground(5)],
  wave: r => {
    const s = [];
    for (let k = 0; k < 4; k++) { const p = []; for (let i = 0; i <= 40; i++) p.push([4 + i * 2.4, 22 + k * 10 + Math.sin(i / 2.2 + k * 1.3 + r()) * 4]); s.push(line(k % 2 ? 2 : 0, 1.2, ...p)); }
    s.push(circle(3, 1.2, 78, 11, 5), line(3, .8, [78, 2], [78, 4]), line(3, .8, [88, 11], [86, 11]));
    return s;
  },
  fish: r => [arc(2, 1.3, 46, 32, 22, 12), line(2, 1.3, [66, 32], [82, 20], [82, 44], [66, 32]), circle(0, 1, 34, 29, 1.8, 10), line(2, .9, [30, 34], [33, 38]), arc(0, .8, 50, 32, 14, 8, -.9, .9, 12), ...[0, 1, 2].map(i => circle(5, .8, 14 + i * 7, 12 + r() * 8 + i * 3, 1.6, 10))],
  octopus: r => {
    const s = [arc(4, 1.3, 50, 26, 17, 17, Math.PI, Math.PI * 2), line(4, 1.3, [33, 26], [36, 33]), line(4, 1.3, [67, 26], [64, 33]), circle(0, 1.2, 43, 24, 2.5, 10), circle(0, 1.2, 57, 24, 2.5, 10)];
    for (let i = 0; i < 6; i++) { const x = 36 + i * 5.6, p = []; for (let j = 0; j <= 10; j++) p.push([x + Math.sin(j / 1.5 + i) * 3 + (x - 50) * j / 22, 33 + j * 2.8]); s.push(line(4, 1.1, ...p)); }
    return s;
  },
  tardigrade: r => {
    const s = [arc(2, 1.4, 50, 30, 26, 14, Math.PI * 1.02, Math.PI * 2.02), arc(2, 1.4, 50, 30, 26, 14, Math.PI * .02, Math.PI * .98)];
    for (let i = 0; i < 4; i++) { const x = 30 + i * 13; s.push(line(2, 1.2, [x, 42 + (i === 0 ? -2 : 0)], [x + 2, 50], [x - 2, 50]), line(0, .7, [x - 3, 51.5], [x - 1, 52]), line(0, .7, [x, 51.5], [x + 1, 52.5])); }
    s.push(line(1, 1.2, [74, 27], [80, 27]), circle(0, 1, 70, 25, 1.4, 8), ...[0, 1, 2, 3].map(i => arc(3, .8, 38 + i * 9, 28, 4, 2.6, Math.PI, Math.PI * 2, 8)));
    s.push(...sky(r, 6, [0, 0, 100, 14]));
    return s;
  },
  snowleopard: r => {
    const s = [circle(0, 1.4, 50, 28, 17, 30), line(0, 1.3, [36, 17], [34, 6], [44, 11]), line(0, 1.3, [64, 17], [66, 6], [56, 11]), circle(3, 1.1, 43, 25, 2.2, 10), circle(3, 1.1, 57, 25, 2.2, 10), line(1, 1, [43, 25], [43, 25.1]), line(0, 1.2, [48, 32], [50, 34], [52, 32], [48, 32]), line(0, 1.1, [50, 34], [50, 37], [46, 39]), line(0, 1.1, [50, 37], [54, 39])];
    for (let i = 0; i < 7; i++) s.push(circle(4, .9, 36 + r() * 28, 14 + r() * 8 + (i > 3 ? 20 : 0), 1.3 + r() * 1.4, 8));
    s.push(line(0, 1, [40, 33], [26, 31]), line(0, 1, [40, 36], [26, 38]), line(0, 1, [60, 33], [74, 31]), line(0, 1, [60, 36], [74, 38]));
    s.push(line(0, 1.2, [16, 56], [40, 46], [50, 48]), ...Array.from({ length: 8 }, () => circle(5, .7, 8 + r() * 84, 4 + r() * 46, .5 + r(), 6)));
    return s;
  },
  // A side-on dachshund: long body, short legs, floppy ear, collar.
  dog: r => [line(0, 1.4, [18, 34], [24, 31], [60, 31], [68, 28], [72, 23], [80, 25], [91, 33], [91, 37], [80, 38], [71, 40], [64, 44], [26, 44], [18, 40], [18, 34]),
    line(0, 1.3, [70, 25], [65, 36], [73, 38]), circle(2, 1, 79, 29, 1.2, 8), circle(1, 1.2, 91.5, 33.5, 1.4, 8), line(1, 1.5, [67, 29], [68, 41]),
    line(0, 1.4, [26, 44], [26, 54], [31, 54]), line(0, 1.4, [33, 44], [33, 54], [38, 54]), line(0, 1.4, [55, 44], [55, 54], [60, 54]), line(0, 1.4, [62, 43], [62, 54], [67, 54]),
    line(0, 1.4, [18, 35], [10, 26 + r() * 3]), ground(5, 55), line(1, 1, [86, 14], [90, 10], [94, 14], [90, 20], [86, 14]), ...sky(r, 4, [0, 0, 60, 18])],
  cat: r => [circle(0, 1.4, 50, 38, 16, 30), line(0, 1.3, [36, 28], [34, 14], [45, 22]), line(0, 1.3, [64, 28], [66, 14], [55, 22]), line(1, 1, [43, 35], [46, 35]), line(1, 1, [54, 35], [57, 35]), line(0, 1.1, [48, 41], [50, 43], [52, 41]), line(0, 1, [34, 40], [22, 38]), line(0, 1, [34, 43], [22, 45]), line(0, 1, [66, 40], [78, 38]), line(0, 1, [66, 43], [78, 45]), arc(0, 1.2, 80, 52, 14, 8, Math.PI * 1.1, Math.PI * 2.3)],
  bird: r => { const s = [...sky(r, 4), arc(0, 1.3, 50, 32, 14, 9), line(0, 1.3, [63, 28], [72, 24], [64, 33]), circle(1, 1, 58, 29, 1.2, 8), line(0, 1.3, [36, 34], [24, 24], [26, 40], [36, 34]), line(0, 1.3, [46, 24], [38, 10], [54, 20]), line(0, 1, [48, 41], [46, 50]), line(0, 1, [53, 41], [55, 50])]; s.push(line(2, .9, [8, 18], [14, 12], [20, 18]), line(2, .9, [78, 10], [84, 5], [90, 10])); return s; },
  tree: r => { const s = [ground(5), line(0, 1.4, [46, 56], [47, 34]), line(0, 1.4, [54, 56], [53, 34])]; for (let i = 0; i < 4; i++) s.push(circle(5, 1.2, 50 + (r() - .5) * 20, 22 + (r() - .5) * 12, 9 + r() * 8, 24)); s.push(line(1, 1, [60, 30], [60, 30.1])); return s; },
  flower: r => { const s = [line(5, 1.4, [50, 58], [50, 34]), line(5, 1.1, [50, 50], [40, 44], [46, 52]), circle(3, 1.3, 50, 28, 4)]; for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; s.push(arc(i % 2 ? 6 : 1, 1.2, 50 + Math.cos(a) * 9, 28 + Math.sin(a) * 9, 5, 5, 0, 6.3, 16)); } return s; },
  mushroom: r => { const s = [arc(1, 1.4, 50, 34, 24, 22, Math.PI, Math.PI * 2), line(1, 1.4, [26, 34], [74, 34]), line(0, 1.3, [42, 34], [43, 54], [57, 54], [58, 34])]; for (let i = 0; i < 4; i++) s.push(circle(0, 1, 36 + r() * 28, 24 + r() * 6, 2 + r() * 2, 10)); s.push(ground(5)); return s; },
  castle: r => [ground(0, 56), line(0, 1.3, [20, 56], [20, 26], [28, 26], [28, 20], [36, 20], [36, 26], [64, 26], [64, 20], [72, 20], [72, 26], [80, 26], [80, 56]), line(0, 1.2, [42, 56], [42, 42], [58, 42], [58, 56]), line(0, 1, [24, 26], [24, 16], [32, 16]), line(1, 1.2, [24, 16], [24, 8], [32, 11], [24, 13]), line(3, 1, [70, 36], [70, 34], [72, 34], [72, 36], [70, 36]), ...sky(r, 5, [0, 0, 100, 14])],
  noodles: r => { const s = [arc(1, 1.4, 50, 34, 28, 18, 0, Math.PI), line(1, 1.4, [22, 34], [78, 34]), line(1, 1.2, [38, 58], [62, 58])]; for (let i = 0; i < 5; i++) { const p = []; for (let j = 0; j <= 12; j++) p.push([28 + j * 3.6 + r(), 33 - Math.sin(j / 1.8 + i) * 3 - i * 1.2]); s.push(line(3, .9, ...p)); } s.push(line(0, 1.1, [66, 8], [48, 34]), line(0, 1.1, [72, 8], [54, 34])); for (let i = 0; i < 3; i++) s.push(arc(0, .8, 38 + i * 12, 14, 3, 6, Math.PI * .5, Math.PI * 2, 10)); return s; },
  coffee: r => { const s = [line(1, 1.4, [30, 26], [34, 52], [60, 52], [64, 26], [30, 26]), arc(1, 1.4, 70, 36, 8, 8, -1.5, 1.5, 12), line(1, 1.2, [24, 56], [70, 56])]; for (let i = 0; i < 3; i++) s.push(arc(0, 1, 40 + i * 9, 16, 3, 6, Math.PI * .5, Math.PI * 2.1, 12)); return s; },
  music: r => [line(0, 1, [8, 18], [92, 18]), line(0, 1, [8, 26], [92, 26]), line(0, 1, [8, 34], [92, 34]), line(0, 1, [8, 42], [92, 42]), line(0, 1, [8, 50], [92, 50]), ...[18, 38, 58, 78].flatMap((x, i) => { const y = 18 + (i * 7 + Math.floor(r() * 3) * 8) % 32; return [circle(i % 2 ? 3 : 1, 1.3, x, y, 3.4, 12), line(i % 2 ? 3 : 1, 1.3, [x + 3.4, y], [x + 3.4, y - 14])]; })],
  guitar: r => [arc(3, 1.4, 50, 46, 14, 11), arc(3, 1.4, 50, 28, 11, 9), circle(0, 1.1, 50, 40, 4, 14), line(0, 1.6, [50, 20], [50, 4]), line(0, 1.2, [47, 6], [53, 6]), line(0, .7, [48, 8], [48, 38]), line(0, .7, [52, 8], [52, 38]), ...star(2, 20, 14, 3), ...star(2, 82, 40, 2.4)],
  book: r => [line(0, 1.4, [50, 18], [50, 52]), line(0, 1.4, [50, 18], [22, 14], [22, 48], [50, 52]), line(0, 1.4, [50, 18], [78, 14], [78, 48], [50, 52]), ...[24, 30, 36].map(y => line(2, .8, [27, y - 8], [45, y - 6])), ...[24, 30, 36].map(y => line(2, .8, [55, y - 6], [73, y - 8])), ...sky(r, 4, [0, 0, 100, 10])],
  house: r => [ground(0, 56), line(0, 1.4, [24, 56], [24, 32], [50, 12], [76, 32], [76, 56]), line(0, 1.3, [44, 56], [44, 40], [56, 40], [56, 56]), line(3, 1, [30, 36], [38, 36], [38, 44], [30, 44], [30, 36]), line(0, 1.3, [64, 24], [64, 14], [70, 14], [70, 28]), ...[0, 1, 2].map(i => arc(0, .8, 66 + i * 4, 8 - i * 3, 3, 3, 0, 6.3, 10))],
  hut: r => [ground(0, 56), line(0, 1.4, [30, 56], [30, 36], [50, 20], [70, 36], [70, 56]), line(0, 1.2, [45, 56], [45, 44], [55, 44], [55, 56]), line(1, 1, [28, 38], [50, 18], [72, 38]), ...star(3, 14, 14, 2.8), ...star(0, 84, 22, 2)],
  clock: r => [circle(0, 1.5, 50, 32, 22, 36), line(1, 1.6, [50, 32], [50, 16]), line(3, 1.6, [50, 32], [62, 38]), ...Array.from({ length: 12 }, (_, i) => { const a = i / 12 * Math.PI * 2; return line(0, 1, [50 + Math.cos(a) * 18, 32 + Math.sin(a) * 18], [50 + Math.cos(a) * 20, 32 + Math.sin(a) * 20]); })],
  key: r => [circle(3, 1.5, 28, 32, 10), circle(3, 1.1, 28, 32, 4), line(3, 1.5, [38, 32], [82, 32]), line(3, 1.5, [70, 32], [70, 42]), line(3, 1.5, [78, 32], [78, 40]), ...sky(r, 6)],
  map: r => [line(0, 1.3, [12, 14], [34, 10], [58, 16], [88, 10], [88, 50], [58, 56], [34, 50], [12, 54], [12, 14]), line(0, .8, [34, 10], [34, 50]), line(0, .8, [58, 16], [58, 56]), line(1, 1.2, [18, 44], [30, 36], [44, 40], [56, 28], [72, 32], [82, 20]), line(1, 1.6, [76, 14], [82, 20]), line(1, 1.6, [76, 26], [82, 20])],
  robot: r => [line(0, 1.4, [34, 18], [66, 18], [66, 44], [34, 44], [34, 18]), line(0, 1.3, [50, 18], [50, 8]), circle(1, 1.2, 50, 6, 2.2, 10), circle(2, 1.2, 42, 29, 3.4, 12), circle(2, 1.2, 58, 29, 3.4, 12), line(0, 1.2, [42, 38], [58, 38]), line(0, 1.3, [34, 26], [26, 34]), line(0, 1.3, [66, 26], [74, 34]), line(0, 1.3, [42, 44], [42, 56]), line(0, 1.3, [58, 44], [58, 56])],
  skull: r => [arc(0, 1.4, 50, 28, 20, 20, Math.PI * .85, Math.PI * 2.15), line(0, 1.4, [33, 40], [37, 50], [63, 50], [67, 40]), circle(1, 1.3, 42, 30, 5, 12), circle(1, 1.3, 58, 30, 5, 12), line(0, 1.1, [50, 36], [47, 42], [53, 42], [50, 36]), line(0, 1, [42, 50], [42, 56]), line(0, 1, [50, 50], [50, 56]), line(0, 1, [58, 50], [58, 56])],
  ship: r => [...sky(r, 4, [0, 0, 100, 18]), line(0, 1.4, [20, 40], [28, 52], [72, 52], [82, 40], [20, 40]), line(0, 1.3, [50, 40], [50, 10]), line(1, 1.2, [50, 10], [72, 30], [50, 34]), line(1, 1.2, [50, 14], [34, 32], [50, 34]), arc(2, 1, 50, 58, 36, 4, 0, Math.PI, 20)],
  sun: r => [circle(3, 1.5, 50, 32, 11), ...Array.from({ length: 14 }, (_, i) => { const a = i / 14 * Math.PI * 2; return line(3, 1.1, [50 + Math.cos(a) * 15, 32 + Math.sin(a) * 15], [50 + Math.cos(a) * (21 + (i % 2) * 5), 32 + Math.sin(a) * (21 + (i % 2) * 5)]); })],
  cloud: r => [arc(0, 1.3, 36, 34, 12, 12, Math.PI * .5, Math.PI * 1.5), arc(0, 1.3, 50, 26, 14, 14, Math.PI, Math.PI * 2), arc(0, 1.3, 66, 34, 12, 12, -Math.PI * .5, Math.PI * .5), line(0, 1.3, [36, 46], [66, 46]), ...Array.from({ length: 6 }, (_, i) => line(2, 1, [30 + i * 8, 52 + r() * 2], [27 + i * 8, 60]))],
  ruins: r => [ground(0, 56), ...[20, 36, 52, 68].map((x, i) => line(0, 1.3, [x, 56], [x, 22 + i * 3 + r() * 6], [x + 8, 22 + i * 3 + r() * 6], [x + 8, 56])), line(0, 1.3, [18, 18], [44, 12], [52, 18]), line(3, .9, [12, 8], [12.1, 8])],
  tower: r => [ground(0, 56), line(0, 1.4, [38, 56], [44, 12], [56, 12], [62, 56]), line(0, 1, [42, 30], [58, 30]), line(0, 1, [40, 44], [60, 44]), line(0, 1.4, [50, 12], [50, 2]), ...[1, 2, 3].map(i => arc(2, .9, 50, 4, i * 6, i * 5, -2.4, -.7, 8))],
  chess: r => [line(0, 1.4, [30, 56], [70, 56], [66, 48], [34, 48], [30, 56]), line(0, 1.4, [38, 48], [44, 32], [40, 24], [60, 24], [56, 32], [62, 48]), line(1, 1.4, [38, 24], [34, 12], [44, 18], [50, 8], [56, 18], [66, 12], [62, 24]), circle(3, 1, 50, 6, 1.6, 8)],
  ghost: r => [line(0, 1.4, [30, 52], [30, 28], [40, 12], [60, 12], [70, 28], [70, 52], [63, 46], [56, 52], [50, 46], [43, 52], [37, 46], [30, 52]), circle(0, 1.2, 43, 28, 3, 10), circle(0, 1.2, 57, 28, 3, 10), arc(0, 1.2, 50, 36, 5, 4, 0, Math.PI, 10), ...star(3, 84, 16, 3), ...star(3, 14, 44, 2.2)],
  paw: r => [circle(1, 1.4, 50, 42, 11, 6), ...[[34, 28], [44, 20], [56, 20], [66, 28]].map(([x, y]) => circle(1, 1.3, x, y, 5, 14)), ...sky(r, 6)],
  wheel: r => [circle(0, 1.5, 50, 32, 22), circle(0, 1.2, 50, 32, 4), ...Array.from({ length: 8 }, (_, i) => { const a = i / 8 * Math.PI * 2; return line(2, 1, [50 + Math.cos(a) * 4, 32 + Math.sin(a) * 4], [50 + Math.cos(a) * 22, 32 + Math.sin(a) * 22]); })],
  squiggle: r => { const s = []; for (let k = 0; k < 3; k++) { const p = []; for (let i = 0; i <= 30; i++) p.push([6 + i * 3.1, 14 + k * 17 + Math.sin(i / 1.6 + r() * 3) * 7]); s.push(line([1, 2, 3][k], 1.3, ...p)); } return s; }
};

// Keyword -> motif. First match wins, so specific subjects go first. Each motif also has a caption verb to keep the wall varied.
const keywordMotifs = [
  [/mercury lake|\bpier\b|waterfront|lakeside/i, 'mercury'],
  [/mercury lake|neon pier/i, 'mercury'],
  [/black hole|event horizon|singularity|hawking|neutron star|pulsar|quasar|kessler/i, 'blackhole'],
  [/galaxy|nebula|milky way|cosmos|big bang|universe|dark matter/i, 'galaxy'],
  [/saturn|jupiter|mars|venus|mercury|neptune|uranus|planet|exoplanet|titan|europa|solar system/i, 'planet'],
  [/moon|lunar|eclipse|apollo|crater/i, 'moon'],
  [/rocket|spacecraft|satellite|astronaut|space station|voyager|rover|nasa|orbit|sputnik/i, 'rocket'],
  [/telescope|astronom|observator|star\b|stars\b|constellation|stargaz/i, 'telescope'],
  [/\batoms?\b|quantum|particle|physics|molecule|chemi|element|periodic|electron/i, 'atom'],
  [/dna|\bgenes?\b|genom|evolution|\bcells?\b|biolog|protein|virus|bacteri/i, 'dna'],
  [/lightning|thunder|storm|electric|tesla|battery|energy|aurora/i, 'lightning'],
  [/snow leopard|leopard|tiger|lion|panther|jaguar|cheetah|lynx/i, 'snowleopard'],
  [/volcano|magma|lava|eruption|tectonic|earthquake|geolog|pompeii|vesuvius|krakatoa/i, 'volcano'],
  [/mountain|everest|himalaya|alps|glacier|ice age|alpine|\bpeaks?\b|snow\b/i, 'mountain'],
  [/ocean|sea\b|wave|tide|tsunami|coral|reef|marine|atlantic|pacific|river|lake|\bwater\b/i, 'wave'],
  [/tardigrade|water bear|microb|plankton|extremophile|amoeba|microscop/i, 'tardigrade'],
  [/octopus|squid|cephalopod|jellyfish|kraken|cuttlefish/i, 'octopus'],
  [/fish|shark|whale|dolphin|salmon|eel|angler|seahorse/i, 'fish'],
  [/dog|dachshund|puppy|wolf|canine|fox\b|ricky/i, 'dog'],
  [/cat\b|cats\b|kitten|feline|tabby/i, 'cat'],
  [/bird|owl|crow|raven|eagle|penguin|parrot|dodo|albatross|migration|feather/i, 'bird'],
  [/\btrees?\b|forest|jungle|rainforest|redwood|bonsai|plant|botan|moss|fungi network/i, 'tree'],
  [/flower|orchid|rose\b|bloom|pollinat|bee\b|bees\b|garden|tulip/i, 'flower'],
  [/mushroom|fungus|fungi|mycel|truffle/i, 'mushroom'],
  [/castle|medieval|knight|kingdom|fortress|dragon|viking|samurai/i, 'castle'],
  [/noodle|ramen|soup|broth|umami|pasta|sushi|rice|cooking|cuisine|food|kimchi|bread|cheese|spice|chocolate|fermentation|pickle/i, 'noodles'],
  [/coffee|espresso|tea\b|caffeine|cafe|brew/i, 'coffee'],
  [/music|song|melody|rhythm|symphony|opera|jazz|synth|orchestra|harmony|syncopation|octave|vinyl/i, 'music'],
  [/guitar|bass|drum|piano|violin|band|gig|concert|folk/i, 'guitar'],
  [/book|library|novel|poem|poetry|literature|writing|alphabet|language|\bwords?\b|untranslatable|dictionary|etymolog/i, 'book'],
  [/pyramid|ruin|temple|ancient|archaeolog|egypt|roman|greek|maya|aztec|stonehenge|colosseum|fossil|dinosaur/i, 'ruins'],
  [/tower|skyscraper|bridge|architect|building|eiffel|lighthouse|burj|dubai|engineering/i, 'tower'],
  [/clock|\btime\b|calendar|watch|chronolog|relativity|paradox|ship of theseus|philosoph/i, 'clock'],
  [/\bkey\b|\block\b|cipher|cryptograph|enigma|password|secret|code\b|encrypt|puzzle/i, 'key'],
  [/\bmap\b|\bmaps\b|cartograph|explor|voyage|navigation|compass|atlas|geograph|country|city|island/i, 'map'],
  [/robot|computer|ai\b|artificial|algorithm|internet|network|software|machine|programming|hacker|turing|cyber|dns|packet/i, 'robot'],
  [/skull|bone|mummy|death|tomb|plague/i, 'skull'],
  [/ship|pirate|sail|boat|titanic|shipwreck|navy|harbou?r|vessel/i, 'ship'],
  [/sun\b|solar|sunrise|sunset|desert|heat|summer/i, 'sun'],
  [/cloud|rain|weather|climate|fog|wind|hurricane|tornado/i, 'cloud'],
  [/chess|game|gambit|strategy|dice|board game|checkers|go\b/i, 'chess'],
  [/ghost|myth|legend|folklore|haunt|urban legend|cryptid|mystery|occult|superstit/i, 'ghost'],
  [/home|house|hut|village|shelter|sleep|dream|bed\b/i, 'house'],
  [/wheel|gear|engine|car\b|train|railway|bicycle|machine|invention|mechanic/i, 'wheel']
];
// Cheap generic fallbacks by interest, then a doodle.
const interestMotifs = {
  space: 'planet', science: 'atom', history: 'ruins', nature: 'tree', animals: 'bird', food: 'noodles', music: 'music',
  technology: 'robot', places: 'map', sport: 'wheel', oddities: 'ghost', art: 'squiggle', language: 'book', mathematics: 'wheel',
  geography: 'map', people: 'book', culture: 'castle', ocean: 'wave', weather: 'cloud'
};

export const motifNames = Object.keys(motifs);

export function pickMotif(text = '', interest = '', seed = 0) {
  for (const [pattern, name] of keywordMotifs) if (pattern.test(text)) return name;
  if (interestMotifs[String(interest).toLowerCase()]) return interestMotifs[String(interest).toLowerCase()];
  const names = motifNames.filter(name => name !== 'squiggle');
  return names[seed % names.length];
}

const captions = [
  topic => `Been reading about ${topic}, so naturally I drew it.`,
  topic => `${topic}. It's been stuck in my head all afternoon.`,
  topic => `This is ${topic}. Hands up, it's not my best work.`,
  topic => `Couldn't stop thinking about ${topic}. Chalk it up.`,
  topic => `Sketching ${topic}, because I read about it and it was brilliant.`
];
const dogCaptions = ['Ricky, mostly because he keeps sitting on my feet.', 'A portrait of Ricky. He did not hold still.'];

// Cleans a title or note into something short that reads naturally in a caption.
export function shortTopic(text) {
  const clean = String(text ?? '').replace(/^(reading up on|opened|looking up|studying|reading about)\s+/i, '').replace(/[_]/g, ' ').replace(/\s+/g, ' ').replace(/[.!?]+$/, '').trim();
  const words = clean.split(' ').slice(0, 6).join(' ');
  return words.length > 48 ? words.slice(0, 47).trim() : words;
}

// topic: what he read; interest: category or hobby label; seed: makes each picture unique.
export function composeDrawing({ topic = '', interest = '', seed = 1, motif = null } = {}) {
  const subject = shortTopic(topic);
  const rand = rng(hashText(subject + '|' + seed));
  const name = motifs[motif] ? motif : pickMotif(`${subject} ${interest}`, interest, hashText(subject) + Number(seed));
  const base = motifs[name](rand);
  // A little hand wobble so no two drawings are identical.
  const shaky = base.filter(s => s.p.length > 1).map(s => ({ ...s, p: s.p.map(([x, y]) => [round(Math.min(100, Math.max(0, x + (rand() - .5) * .9))), round(Math.min(64, Math.max(0, y + (rand() - .5) * .9)))]) }));
  const caption = name === 'dog' && /ricky|dog/i.test(subject + interest)
    ? dogCaptions[Math.floor(rand() * dogCaptions.length)]
    : captions[Math.floor(rand() * captions.length)](subject || 'something odd');
  return { motif: name, topic: subject, interest: String(interest || ''), caption, strokes: shaky };
}

export const strokeInk = stroke => /^#[0-9a-f]{6}$/i.test(stroke.hex ?? '') ? stroke.hex : INK[stroke.c] ?? INK[0];

export const strokeCount = strokes => strokes.reduce((n, s) => n + s.p.length, 0);
export function strokesToSvg(strokes, { background = '#16172b', width = 400 } = {}) {
  const paths = strokes.map(s => {
    const colour=strokeInk(s);
    const opacity = s.opacity !== undefined || s.brush ? ` opacity="${brushOpacity(s)}"` : '';
    const coordinates = brushPaths(s).map(points => 'M' + points.map(([x,y])=>`${x} ${y}`).join(' L')).join(' ');
    return s.f ? `<path d="${coordinates} Z" fill="${colour}" fill-rule="evenodd"${opacity}/>` :
      `<path d="${coordinates}" stroke="${colour}" stroke-width="${s.w}" fill="none" stroke-linecap="round" stroke-linejoin="round"${opacity}/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SHEET.width} ${SHEET.height}" width="${width}"><rect width="100" height="64" fill="${background}"/>${paths}</svg>`;
}
export function validStrokes(strokes) {
  return Array.isArray(strokes) && strokes.length > 0 && strokes.length <= 140 && strokes.every(s => s &&
    Number.isInteger(s.c) && s.c >= 0 && s.c < INK.length && Number.isFinite(s.w) && s.w>=0 && s.w<=16 &&
    (s.brush===undefined || (!s.f && brushTypes.includes(s.brush))) &&
    (s.opacity===undefined || (Number.isFinite(s.opacity) && s.opacity>=.05 && s.opacity<=1)) &&
    (s.hex===undefined || /^#[0-9a-f]{6}$/i.test(s.hex)) && (s.f===undefined || s.f===true) && Array.isArray(s.p) && s.p.length >= (s.f ? 3 : 2) && s.p.length <= 90 &&
    s.p.every(pt => Array.isArray(pt) && pt.length === 2 && pt.every(n=>Number.isFinite(n) && Math.abs(n)<=200)));
}

const shapes = {
  ukiyo: (r, revision) => {
    const filled=[];
    const moon=67+r()*20;
    for (let y=2;y<63;y+=3) filled.push(line(y<30 ? 8 : 9,3.1,[1,y],[99,y]));
    for(let y=0;y<23;y++) {
      const ridge=35-y*.77;
      filled.push(line(7,1.1,[2,31-y*.4],[16,ridge],[28,ridge-5],[40,34-y*.64],[58,32-y*.35],[73,ridge+8],[98,26-y*.32]));
    }
    const marks=Array.from({length:9+revision*3},(_,i)=>{
      const x=3+r()*78, y=34+r()*28;
      return arc(i%3===0 ? 3 : 8,.55,x+7,y,7,.9,Math.PI,Math.PI*2,10);
    });
    const shore=Array.from({length:11+revision*2},(_,i)=>{
      const x=4+i*1.4, bend=r()*5;
      return line(7,.86,[x,63],[x-bend*.6,54],[x-bend,46-r()*13]);
    });
    return { marks:[...filled,circle(3,5,moon,13,5.9,40),...marks,...shore], spread:[.52,.56,22,20], palette:[0,1,7,3,8,9,1] };
  },
  bauhaus: (r, revision) => {
    const lamp=70+r()*10;
    const posts=Array.from({length:9+revision},(_,i)=>{
      const x=7+i*7.7;
      return line(i%3===0 ? 3 : 7,4,[x,29+(i%2)*6],[x,60-i]);
    });
    return { marks:[
      ...Array.from({length:21},(_,i)=>line(i<12 ? 10 : 8,3.2,[2,2.3+i*3],[98,2.3+i*3])),
      ...posts,line(7,3,[7,12],[81,12]),line(1,4,[7,59],[77,19]),
      circle(3,5,lamp,22,10,32),circle(7,2,lamp,22,6,32),
      line(9,6,[68,48],[91,48]),line(0,2,[72,54],[91,54])
    ], spread:[.50,.46,30,17], palette:[7,1,0,3,8,9,1] };
  },
  chiaroscuro: (r, revision) => {
    const x=51+r()*14;
    const marks=Array.from({length:42+revision*6},(_,i)=>{
      const y=8+i%25*2.15;
      const cone=Math.max(3,(y-4)*.55);
      const px=x+(r()-.5)*cone*1.4;
      return line(i%9===0?3:i%5===0?10:8,.3+r()*.75,[px,y],[px+r()*9,y+(r()-.5)*1.5]);
    });
    return { marks:[...marks,line(7,2,[x,5],[x,32]),circle(3,2,x,12,3,24),line(10,.8,[x-4,17],[x+3,17])],
      spread:[.58,.60,23,19], palette:[10,8,9,3,8,9,1] };
  },
  pointillism: (r, revision) => {
    const sun=62+r()*14, horizon=30;
    const layers=[
      {...line(31,0,[0,0],[100,0],[100,64],[0,64]),f:true},
      {...line(34,0,[0,horizon],[14,20],[28,26],[42,21],[63,27],[80,18],[100,23],[100,64],[0,64]),f:true},
      {...line(12,0,[0,34],[100,32],[100,64],[0,64]),f:true}
    ];
    const light=Array.from({length:17},(_,i)=>{
      const angle=i*2.4, radius=4*Math.sqrt(i/17);
      const x=sun+Math.cos(angle)*radius,y=17+Math.sin(angle)*radius;
      return line(i%2 ? 23 : 35,1.7,[x,y],[x+.15,y]);
    });
    const reflection=Array.from({length:25+revision*3},(_,i)=>{
      const y=34+r()*28,x=sun+(r()-.5)*(5+(y-34)*.65);
      return line([22,23,34,36][i%4],.65+r()*1.1,[x,y],[x+.5+r()*2,y]);
    });
    const banks=Array.from({length:31},(_,i)=>{
      const x=r()*99,y=22+r()*33;
      return line([32,34,37,14][i%4],.6+r()*.9,[x,y],[x+.1,y]);
    });
    return {marks:[...layers,...banks,...light,...reflection],spread:[.62,.68,18,12],
      palette:[35,22,36,23,34,37,33],stipple:true};
  },
  charcoal: (r, revision) => {
    const paper={...line(45,0,[0,0],[100,0],[100,64],[0,64]),f:true};
    const shadow=Array.from({length:28},(_,i)=>{
      const y=21+i*1.45;
      return line(i%3===0 ? 49 : 47,.35+r()*.6,[0,y],[38+r()*29,y-12+revision*3]);
    });
    return {marks:[paper,...shadow],spread:[.72,.76,14,10],palette:[51,50,48,49,47,50,48]};
  },
  watercolor: (r, revision) => {
    const layers=[{...line(45,0,[0,0],[100,0],[100,64],[0,64]),f:true}];
    for (let i=0;i<9;i++) {
      const y=18+i*5;
      const edge=8+r()*9+revision*2;
      layers.push({...line([52,55,56,57,53][i%5],0,[0,y],[23,y-edge],[48,y-2],[75,y-edge],[100,y-4],[100,y+7],[0,y+9]),f:true});
    }
    return {marks:layers,spread:[.65,.68,16,10],palette:[60,56,54,55,59,55,52]};
  },
  impasto: (r, revision) => {
    const ground={...line(18,0,[0,0],[100,0],[100,64],[0,64]),f:true};
    const ridges=Array.from({length:68},(_,i)=>{
      const x=4+r()*89, y=4+r()*55;
      return line(19+i%5,1.5+r()*2,[x,y],[x+3+r()*5,y+(i%3-1)*revision*1.1]);
    });
    return {marks:[ground,...ridges],spread:[.67,.72,16,11],palette:[23,21,22,23,24,21,20]};
  }
};

export function applyArtStudy(drawing, style, revision, seed, composition) {
  const make=shapes[style];
  if (!make) return drawing;
  const rand=rng(hashText(drawing.topic+'|'+seed));
  const {marks,spread,palette,stipple}=make(rand,revision);
  const [sx,sy,dx,dy]=({close:[.86,.84,7,5],open:[.49,.5,24,19],'off-center':[.55,.62,36,14]})[composition] ?? spread;
  const subject=drawing.strokes.map(stroke=>{
    const mark=line(palette[stroke.c%palette.length],stroke.w*1.1,...stroke.p.map(([x,y])=>[x*sx+dx,y*sy+dy]));
    return stroke.f ? {...mark,f:true} : mark;
  });
  const details=stipple ? subject.flatMap(stroke=>[
    stroke.f ? stroke : {...stroke,w:Math.min(.7,stroke.w)},
    ...stroke.p.filter((_,i)=>i%3===0).map(([x,y])=>line(stroke.c,Math.min(16,stroke.w+.55),[x,y],[x+.23,y+.1]))
  ]) : subject;
  return {...drawing, motif:'study-'+style+'-'+revision, strokes:[...marks,...details.slice(0,140-marks.length)]};
}
