import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Stocked shelves for every shop: fruit crates, fridges, bread, cereal, tins, kibble, cups, pastries, books and bottles.
// Products are tiny low-poly pieces collected into two merged meshes (one lit, one self-lit) that share a single canvas
// label atlas, so a whole shop costs a handful of draw calls. All brands here are invented.

const ATLAS = 1024;
const dachshund = (ctx, cx, cy, s, color) => {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.roundRect(cx - 1.0 * s, cy - .26 * s, 1.55 * s, .5 * s, .25 * s); ctx.fill();
  ctx.beginPath(); ctx.roundRect(cx + .35 * s, cy - .62 * s, .62 * s, .42 * s, .16 * s); ctx.fill();
  ctx.beginPath(); ctx.moveTo(cx + .95 * s, cy - .48 * s); ctx.lineTo(cx + 1.32 * s, cy - .36 * s); ctx.lineTo(cx + .93 * s, cy - .3 * s); ctx.fill();
  ctx.beginPath(); ctx.ellipse(cx + .52 * s, cy - .42 * s, .09 * s, .22 * s, .2, 0, 7); ctx.fill();
  for (const lx of [-.8, -.55, .25, .5]) ctx.fillRect(cx + lx * s, cy + .1 * s, .13 * s, .42 * s);
  ctx.beginPath(); ctx.moveTo(cx - 1.0 * s, cy - .1 * s); ctx.quadraticCurveTo(cx - 1.4 * s, cy - .3 * s, cx - 1.3 * s, cy - .62 * s);
  ctx.lineWidth = .1 * s; ctx.strokeStyle = color; ctx.stroke();
};
const bone = (ctx, cx, cy, s, color) => {
  ctx.fillStyle = color;
  ctx.fillRect(cx - .6 * s, cy - .1 * s, 1.2 * s, .2 * s);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) { ctx.beginPath(); ctx.arc(cx + sx * .62 * s, cy + sy * .12 * s, .17 * s, 0, 7); ctx.fill(); }
};
const burst = (ctx, cx, cy, r, color, points = 10) => {
  ctx.fillStyle = color; ctx.beginPath();
  for (let i = 0; i < points * 2; i++) { const a = i * Math.PI / points, rad = i % 2 ? r * .66 : r; ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); }
  ctx.fill();
};

// Label drawings. Each takes a context sized to its cell. Box fronts are 128x160, wraps 256x80 (the middle is the front).
function packLabel(ctx, w, h, o) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, o.bg); grad.addColorStop(1, o.bg2 ?? o.bg);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
  if (o.band) { ctx.fillStyle = o.band; ctx.fillRect(0, h * (o.bandY ?? .62), w, h * (o.bandH ?? .24)); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = o.fg ?? '#fff';
  ctx.font = `800 ${o.size ?? 24}px system-ui, sans-serif`;
  ctx.fillText(o.title, w / 2, h * (o.titleY ?? .3), w * .92);
  if (o.sub) { ctx.font = `700 ${o.subSize ?? 14}px system-ui, sans-serif`; ctx.fillStyle = o.subColor ?? o.fg ?? '#fff'; ctx.fillText(o.sub, w / 2, h * (o.subY ?? .72), w * .9); }
  o.icon?.(ctx, w, h);
  if (o.frame) { ctx.strokeStyle = o.frame; ctx.lineWidth = 5; ctx.strokeRect(2.5, 2.5, w - 5, h - 5); }
}
// A wrap label for cylinders: the front sits in the middle half; the rest is the container colour.
function wrapLabel(ctx, w, h, o) {
  ctx.fillStyle = o.body; ctx.fillRect(0, 0, w, h);
  const x = w * .25, lw = w * .5;
  ctx.fillStyle = o.bg; ctx.fillRect(x, h * (o.y ?? 0), lw, h * (o.h ?? 1));
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = o.fg ?? '#fff';
  ctx.font = `800 ${o.size ?? 26}px system-ui, sans-serif`;
  ctx.fillText(o.title, w / 2, h * (o.titleY ?? .38), lw * .94);
  if (o.sub) { ctx.font = `700 ${o.subSize ?? 15}px system-ui, sans-serif`; ctx.fillText(o.sub, w / 2, h * (o.subY ?? .74), lw * .94); }
  o.icon?.(ctx, w, h);
}

const boxCells = {
  cereal1: { bg: '#ffb703', bg2: '#fb8500', title: 'CRUNCHIO’S', size: 17, fg: '#2b1708', titleY: .2, band: '#d62828', bandY: .38, bandH: .42, sub: 'HONEY LOOPS', subSize: 12, subY: .85, icon: (c, w, h) => { for (let i = 0; i < 5; i++) { c.strokeStyle = '#ffe8a3'; c.lineWidth = 7; c.beginPath(); c.arc(30 + (i % 3) * 34 + (i > 2 ? 17 : 0), 66 + (i > 2 ? 30 : 0), 11, 0, 7); c.stroke(); } } },
  cereal2: { bg: '#2a3a7c', bg2: '#101a4a', title: 'OAT MOONS', size: 19, fg: '#fff4c2', titleY: .2, sub: 'WITH STARS', subSize: 12, subY: .88, icon: (c) => { c.fillStyle = '#f7e9a0'; c.beginPath(); c.arc(64, 82, 34, 0, 7); c.fill(); c.fillStyle = '#2a3a7c'; c.beginPath(); c.arc(78, 74, 30, 0, 7); c.fill(); burst(c, 28, 62, 9, '#ffd166', 5); burst(c, 104, 104, 8, '#ffd166', 5); } },
  cereal3: { bg: '#d6336c', bg2: '#8c1c4a', title: 'BERRY BOOM', size: 18, fg: '#fff', titleY: .2, sub: 'REAL FRUIT BITS', subSize: 11, subY: .9, icon: (c) => { for (const [x, y, r, col] of [[44, 74, 18, '#7b2cbf'], [78, 88, 17, '#ff4d6d'], [64, 58, 14, '#7b2cbf'], [92, 64, 12, '#ff4d6d']]) { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.fillStyle = '#4ade80'; c.fillRect(x - 2, y - r - 4, 4, 6); } } },
  cereal4: { bg: '#6bd36b', bg2: '#2f8f4a', title: 'NUTTY FLAKES', size: 15, fg: '#13361d', titleY: .2, sub: 'HIGH FIBRE', subSize: 12, subY: .9, band: '#f4e4b6', bandY: .38, bandH: .46, icon: (c) => { c.fillStyle = '#b5763a'; for (const [x, y] of [[40, 78], [70, 70], [58, 100], [90, 96], [96, 72]]) { c.beginPath(); c.ellipse(x, y, 13, 8, x / 20, 0, 7); c.fill(); } } },
  crisps1: { bg: '#ff5a36', bg2: '#c71f16', title: 'SALT OWL', size: 20, fg: '#fff', titleY: .22, band: '#ffd166', bandY: .45, bandH: .3, sub: 'SEA SALT', subSize: 14, subColor: '#7a1608', subY: .6, icon: (c) => { c.fillStyle = '#7a1608'; c.beginPath(); c.arc(50, 60, 9, 0, 7); c.arc(78, 60, 9, 0, 7); c.fill(); c.fillStyle = '#ffd166'; c.beginPath(); c.arc(50, 60, 4, 0, 7); c.arc(78, 60, 4, 0, 7); c.fill(); } },
  crisps2: { bg: '#2f9e44', bg2: '#17612a', title: 'SOUR CREAM', size: 15, fg: '#fff', titleY: .22, band: '#e9f5d5', bandY: .42, bandH: .36, sub: '& CHIVE', subSize: 14, subColor: '#17612a', subY: .6, icon: (c) => { c.fillStyle = '#e9f5d5'; for (let i = 0; i < 5; i++) c.fillRect(30 + i * 18, 112, 6, 22); } },
  crisps3: { bg: '#ffd43b', bg2: '#f08c00', title: 'PAPRIKA', size: 20, fg: '#7a2e00', titleY: .22, band: '#d9480f', bandY: .45, bandH: .34, sub: 'WAVY CUT', subSize: 14, subColor: '#fff', subY: .62, icon: (c) => { burst(c, 64, 112, 14, '#d9480f', 6); } },
  milk: { bg: '#f1f7ff', bg2: '#cfe4ff', title: 'MOO & CO', size: 17, fg: '#2864c8', titleY: .22, sub: 'WHOLE MILK', subSize: 12, subColor: '#2864c8', subY: .52, icon: (c) => { c.fillStyle = '#17172b'; c.beginPath(); c.arc(64, 118, 17, 0, 7); c.fill(); c.fillStyle = '#f1f7ff'; c.beginPath(); c.arc(57, 114, 6, 0, 7); c.fill(); } },
  milkSemi: { bg: '#e8f7ee', bg2: '#bfe8cf', title: 'MOO & CO', size: 17, fg: '#1f8a4c', titleY: .22, sub: 'SEMI-SKIMMED', subSize: 11, subColor: '#1f8a4c', subY: .52, icon: (c) => { c.fillStyle = '#1f8a4c'; c.fillRect(44, 106, 40, 22); } },
  juice: { bg: '#ffa94d', bg2: '#f76707', title: 'SUNNY', size: 22, fg: '#fff', titleY: .24, sub: 'ORANGE JUICE', subSize: 12, subY: .5, icon: (c) => { c.fillStyle = '#ffe066'; c.beginPath(); c.arc(64, 122, 18, 0, 7); c.fill(); c.strokeStyle = '#f76707'; c.lineWidth = 3; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(64, 122); c.lineTo(64 + Math.cos(i * 1.05) * 16, 122 + Math.sin(i * 1.05) * 16); c.stroke(); } } },
  kibble1: { bg: '#a8561f', bg2: '#5a2c0b', title: 'WIENER CHOW', size: 17, fg: '#fff4d6', titleY: .14, sub: 'FOR LONG DOGS', subSize: 11, subY: .26, icon: (c, w, h) => { c.fillStyle = '#f4e4b6'; c.beginPath(); c.arc(64, 90, 42, 0, 7); c.fill(); dachshund(c, 64, 92, 30, '#1d1b24'); c.fillStyle = '#c47a3a'; c.fillRect(30, 92, 56, 4); c.fillStyle = '#fff4d6'; c.font = '800 12px system-ui'; c.textAlign = 'center'; c.fillText('BEEF & GRAVY', 64, 146); } },
  kibble2: { bg: '#1d6f9b', bg2: '#0d3b57', title: 'SAUSAGE DOG', size: 15, fg: '#fff', titleY: .14, sub: 'GRAIN FREE', subSize: 11, subY: .26, icon: (c) => { c.fillStyle = '#d8f0ff'; c.beginPath(); c.arc(64, 90, 42, 0, 7); c.fill(); dachshund(c, 64, 92, 30, '#1d1b24'); c.fillStyle = '#fff'; c.font = '800 12px system-ui'; c.textAlign = 'center'; c.fillText('CHICKEN & RICE', 64, 146); } },
  treats: { bg: '#e8590c', bg2: '#a63a05', title: 'BONEZ', size: 26, fg: '#fff', titleY: .2, sub: 'DOG TREATS', subSize: 13, subY: .88, icon: (c) => { bone(c, 64, 78, 34, '#fff1d0'); bone(c, 64, 112, 24, '#ffd9a0'); } },
  biscuits: { bg: '#f3d9a4', bg2: '#d9a95c', title: 'TEA TIME', size: 20, fg: '#6a3b12', titleY: .22, sub: 'BISCUITS', subSize: 14, subColor: '#6a3b12', subY: .88, icon: (c) => { c.fillStyle = '#b5763a'; c.beginPath(); c.arc(64, 82, 28, 0, 7); c.fill(); c.fillStyle = '#6a3b12'; for (const [x, y] of [[54, 74], [74, 78], [62, 94], [80, 92]]) c.fillRect(x, y, 5, 5); } },
  pasta: { bg: '#fff3bf', bg2: '#ffd43b', title: 'NONNA’S', size: 20, fg: '#a61e1e', titleY: .2, sub: 'SPAGHETTI', subSize: 14, subColor: '#a61e1e', subY: .88, icon: (c) => { c.strokeStyle = '#e0a526'; c.lineWidth = 6; for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(34 + i * 15, 52); c.lineTo(34 + i * 15 + 4, 118); c.stroke(); } c.fillStyle = '#a61e1e'; c.fillRect(30, 76, 68, 18); } },
  coffeeBag: { bg: '#3b2418', bg2: '#1d100a', title: 'NIGHT ROAST', size: 16, fg: '#f4d8a0', titleY: .22, sub: 'MEDIUM · WHOLE BEAN', subSize: 10, subY: .9, icon: (c) => { c.fillStyle = '#7b4a2a'; for (const [x, y, a] of [[46, 84, .5], [78, 78, -.5], [62, 108, .1]]) { c.beginPath(); c.ellipse(x, y, 17, 11, a, 0, 7); c.fill(); c.strokeStyle = '#1d100a'; c.lineWidth = 2; c.beginPath(); c.moveTo(x - 14 * Math.cos(a), y - 14 * Math.sin(a)); c.lineTo(x + 14 * Math.cos(a), y + 14 * Math.sin(a)); c.stroke(); } } },
  tea: { bg: '#0b6e4f', bg2: '#07402e', title: 'MINT LEAF', size: 18, fg: '#e8ffd9', titleY: .24, sub: 'TEA', subSize: 18, subY: .8, icon: (c) => { c.fillStyle = '#9ae26a'; c.beginPath(); c.ellipse(64, 60, 16, 8, .6, 0, 7); c.ellipse(80, 66, 16, 8, -.6, 0, 7); c.fill(); } },
  noodles: { bg: '#e63946', bg2: '#8d1620', title: 'LANTERN', size: 20, fg: '#fff', titleY: .2, sub: 'INSTANT NOODLES', subSize: 11, subY: .9, icon: (c) => { c.fillStyle = '#ffd166'; c.beginPath(); c.arc(64, 84, 28, 0, 7); c.fill(); c.strokeStyle = '#e63946'; c.lineWidth = 3; for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(64, 84, 8 + i * 6, 0, 4); c.stroke(); } } },
  rice: { bg: '#f8f9fa', bg2: '#d8dee6', title: 'GOLDEN RICE', size: 15, fg: '#b8860b', titleY: .22, sub: '5 KG', subSize: 22, subColor: '#b8860b', subY: .75, icon: () => {} },
  flour: { bg: '#f5ebd7', bg2: '#d9c9a5', title: 'MILL & MOON', size: 16, fg: '#5a3d1a', titleY: .22, sub: 'PLAIN FLOUR', subSize: 12, subColor: '#5a3d1a', subY: .8, icon: (c) => { burst(c, 64, 104, 16, '#d9a95c', 8); } },
  book: { bg: '#264653', bg2: '#102a33', title: '', icon: () => {} }
};
const wrapCells = {
  water: { body: '#cfeeff', bg: '#1d7fd0', fg: '#fff', title: 'AQUA ARC', sub: 'SPRING WATER', size: 28, subSize: 14, icon: (c, w, h) => { c.fillStyle = '#9ee0ff'; c.beginPath(); c.arc(w / 2, h * .12, 5, 0, 7); c.fill(); } },
  waterSpark: { body: '#d8ffe9', bg: '#0f9d6b', fg: '#fff', title: 'AQUA ARC', sub: 'SPARKLING', size: 28, subSize: 14, icon: () => {} },
  cola: { body: '#d62839', bg: '#b3101f', fg: '#fff', title: 'ZAPPO', sub: 'COLA', size: 34, subSize: 22, icon: (c, w, h) => { c.fillStyle = '#ffd166'; c.fillRect(w * .25, h * .82, w * .5, 5); } },
  lime: { body: '#8ce99a', bg: '#2b9348', fg: '#fff', title: 'LIME FIZZ', sub: 'ZERO SUGAR', size: 28, subSize: 14, icon: () => {} },
  orange: { body: '#ffa94d', bg: '#e8590c', fg: '#fff', title: 'ORANGE POP', sub: 'SPARKLING', size: 24, subSize: 14, icon: () => {} },
  grape: { body: '#b197fc', bg: '#6741d9', fg: '#fff', title: 'GRAPE ZING', sub: 'FIZZY', size: 24, subSize: 14, icon: () => {} },
  beans: { body: '#e9ecef', bg: '#e8590c', fg: '#fff', title: 'BEANZ', sub: 'IN SAUCE', size: 34, subSize: 17, icon: (c, w, h) => { c.fillStyle = '#7b2d0c'; for (let i = 0; i < 3; i++) { c.beginPath(); c.ellipse(w * .38 + i * 24, h * .16, 6, 3.5, .4, 0, 7); c.fill(); } } },
  soup: { body: '#e9ecef', bg: '#c92a2a', fg: '#fff', title: 'TOMATO', sub: 'SOUP', size: 32, subSize: 22, icon: () => {} },
  tuna: { body: '#e9ecef', bg: '#1864ab', fg: '#fff', title: 'TUNA', sub: 'IN BRINE', size: 36, subSize: 17, icon: () => {} },
  dogTin: { body: '#8a8f98', bg: '#8a4b1c', fg: '#fff4d6', title: 'GRAVY TIN', sub: 'WIENER CHOW', size: 20, subSize: 13, titleY: .2, subY: .88, icon: (c, w, h) => { dachshund(c, w * .5, h * .56, 11, '#f4e4b6'); } },
  dogTin2: { body: '#8a8f98', bg: '#2b6e99', fg: '#fff', title: 'CHICKEN', sub: 'SAUSAGE DOG', size: 22, subSize: 13, titleY: .2, subY: .88, icon: (c, w, h) => { dachshund(c, w * .5, h * .56, 11, '#d8f0ff'); } },
  jam: { body: '#a61e4d', bg: '#fff0f6', fg: '#a61e4d', title: 'RASPBERRY', sub: 'JAM', size: 22, subSize: 20, icon: () => {} },
  honey: { body: '#f59f00', bg: '#fff3bf', fg: '#8a5300', title: 'HONEY', sub: 'LOCAL', size: 28, subSize: 17, icon: () => {} },
  pickle: { body: '#94d82d', bg: '#f1f8e0', fg: '#2b6a0f', title: 'PICKLES', sub: 'CRUNCHY', size: 26, subSize: 16, icon: () => {} },
  sauceSoy: { body: '#2a1a12', bg: '#c92a2a', fg: '#fff', title: 'SOY', sub: 'SAUCE', size: 30, subSize: 18, icon: () => {} },
  sauceChili: { body: '#e03131', bg: '#fff5f5', fg: '#c92a2a', title: 'CHILI', sub: 'HOT', size: 28, subSize: 18, icon: () => {} },
  syrup: { body: '#e599f7', bg: '#fff', fg: '#862e9c', title: 'VANILLA', sub: 'SYRUP', size: 24, subSize: 16, icon: () => {} },
  syrup2: { body: '#8ce99a', bg: '#fff', fg: '#2b8a3e', title: 'PISTACHIO', sub: 'SYRUP', size: 22, subSize: 16, icon: () => {} },
  beanJar: { body: '#e8d5b7', bg: '#3b2418', fg: '#f4d8a0', title: 'BEANS', sub: 'ARABICA', size: 28, subSize: 15, icon: () => {} },
  stout: { body: '#2b1d14', bg: '#f4d8a0', fg: '#2b1d14', title: 'LAST LIGHT', sub: 'STOUT', size: 22, subSize: 15, icon: () => {} },
  ale: { body: '#b45f06', bg: '#fff3bf', fg: '#7a3e00', title: 'AMBER ALE', sub: '5.0%', size: 24, subSize: 16, icon: () => {} },
  lager: { body: '#2f6f3e', bg: '#ffe8a3', fg: '#1f4a2a', title: 'OWL LAGER', sub: 'PALE', size: 24, subSize: 16, icon: () => {} },
  gin: { body: '#a5d8ff', bg: '#fff', fg: '#1864ab', title: 'MOONSHINE', sub: 'DRY GIN', size: 22, subSize: 15, icon: () => {} },
  rum: { body: '#5c2b0e', bg: '#f4c06b', fg: '#3a1706', title: 'DARK TIDE', sub: 'SPICED RUM', size: 22, subSize: 14, icon: () => {} },
  whisky: { body: '#c47a1a', bg: '#1d1b24', fg: '#f4d8a0', title: 'HIGHLAND', sub: 'SINGLE MALT', size: 22, subSize: 14, icon: () => {} },
  cupSleeve: { body: '#f8f9fa', bg: '#d9480f', fg: '#fff', title: 'ORBIT', sub: 'COFFEE', size: 28, subSize: 16, icon: () => {} },
  cupMint: { body: '#f8f9fa', bg: '#12b886', fg: '#fff', title: 'ORBIT', sub: 'COFFEE', size: 28, subSize: 16, icon: () => {} },
  pot: { body: '#adb5bd', bg: '#868e96', fg: '#fff', title: '', sub: '', icon: () => {} },
  beaker: { body: '#d0ebff', bg: '#74c0fc', fg: '#0b3d66', title: 'H₂O', sub: '', size: 30, icon: () => {} }
};
const signCells = {
  sProduce: ['FRESH PRODUCE', '#9dff6a', '#1f3a22'], sDrinks: ['DRINKS · COLD', '#7ad7ff', '#10304a'],
  sBakery: ['BAKERY & BREAKFAST', '#ffd36b', '#4a3410'], sDog: ['RICKY’S AISLE · DOG FOOD', '#ff9d4d', '#4a2208'],
  sSnacks: ['SNACKS', '#ff7a7a', '#4a1414'], sCans: ['TINS & JARS', '#b98cff', '#2a1a4a'],
  sCoffee: ['COFFEE BAR', '#70ffc8', '#0d3a2b'], sCakes: ['FRESH PASTRIES', '#ffc2d1', '#4a1a2a'],
  sBeans: ['BEANS & TEA', '#ffd9a0', '#3b2418'], sCups: ['TAKE-AWAY', '#70ffc8', '#0d3a2b'],
  sPot: ['BROTH · NOODLES', '#ff8fa8', '#4a1428'], sBowls: ['BOWLS TO GO', '#ff8fa8', '#4a1428'],
  sPickles: ['PICKLES & SAUCES', '#ffc2d1', '#4a1428'], sSteam: ['STEAMERS', '#ff8fa8', '#4a1428'],
  sTaps: ['ON TAP', '#ffd38a', '#4a2c08'], sBottles: ['BOTTLES', '#ffd38a', '#4a2c08'],
  sGlass: ['GLASSWARE', '#ffd38a', '#4a2c08'], sNuts: ['BAR SNACKS', '#ffd38a', '#4a2c08'],
  sTerminals: ['TERMINALS', '#7befff', '#0b3a44'], sParts: ['PARTS & CABLES', '#7befff', '#0b3a44'],
  sBooks: ['BOOKS · BORROW', '#c9c3ff', '#2b2850'], sLab: ['LAB SUPPLIES', '#c9c3ff', '#2b2850']
};

function buildAtlas(useTexture) {
  // Lay every cell out first so the canvas is exactly tall enough, then draw them.
  const gap = 3;
  const specs = [];
  const add = (name, w, h, lw, lh, draw) => specs.push({ name, w, h, lw, lh, draw });
  for (const [name, o] of Object.entries(boxCells)) add(name, 112, 140, 128, 160, (c, w, h) => packLabel(c, w, h, o));
  for (const [name, o] of Object.entries(wrapCells)) add(name, 160, 50, 256, 80, (c, w, h) => wrapLabel(c, w, h, o));
  for (const [name, [text, color, bg]] of Object.entries(signCells)) add(name, 240, 52, 256, 56, (c, w, h) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h); c.strokeStyle = color; c.lineWidth = 3; c.strokeRect(3, 3, w - 6, h - 6);
    c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '800 23px system-ui, sans-serif'; c.shadowColor = color; c.shadowBlur = 5;
    c.fillText(text, w / 2, h / 2 + 1, w - 22);
  });
  add('bookcase', 256, 128, 256, 128, drawBookcase);
  add('shopwindow', 512, 128, 512, 128, drawShopWindow);
  add('solid', 8, 8, 8, 8, (c, w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); });
  let x = 0, y = 0, rowH = 0;
  for (const spec of specs) {
    if (x + spec.w + gap > ATLAS) { x = 0; y += rowH + gap; rowH = 0; }
    spec.x = x; spec.y = y; x += spec.w + gap; rowH = Math.max(rowH, spec.h);
  }
  const height = Math.ceil((y + rowH + gap) / 16) * 16;
  const canvas = Object.assign(document.createElement('canvas'), { width: ATLAS, height });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, ATLAS, height);
  const cells = {};
  for (const spec of specs) {
    ctx.save(); ctx.translate(spec.x, spec.y); ctx.beginPath(); ctx.rect(0, 0, spec.w, spec.h); ctx.clip();
    ctx.scale(spec.w / spec.lw, spec.h / spec.lh);
    spec.draw(ctx, spec.lw, spec.lh);
    ctx.restore();
    cells[spec.name] = [(spec.x + 1.5) / ATLAS, 1 - (spec.y + spec.h - 1.5) / height, (spec.x + spec.w - 1.5) / ATLAS, 1 - (spec.y + 1.5) / height];
  }
  const texture = useTexture(canvas);
  texture.anisotropy = 4;
  return { texture, cells };
}
function drawBookcase(c, w, h) {
  let seed = 7; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  c.fillStyle = '#2a2236'; c.fillRect(0, 0, w, h);
  const cols = ['#e63946', '#f4a261', '#2a9d8f', '#457b9d', '#8ecae6', '#e9c46a', '#9b5de5', '#6a994e', '#d62828', '#f1faee'];
  for (let row = 0; row < 3; row++) {
    let bx = 4; const base = row * 42 + 40;
    while (bx < w - 8) {
      const bw = 6 + rnd() * 9, bh = 22 + rnd() * 16;
      c.fillStyle = cols[Math.floor(rnd() * cols.length)]; c.fillRect(bx, base - bh, bw, bh);
      c.fillStyle = 'rgba(255,255,255,.55)'; c.fillRect(bx, base - bh + 4, bw, 2); c.fillRect(bx, base - 8, bw, 2);
      if (rnd() > .5) { c.fillStyle = 'rgba(20,20,40,.55)'; c.fillRect(bx + bw / 2 - 1, base - bh * .7, 2, bh * .3); }
      bx += bw + 1;
    }
    c.fillStyle = '#7a5a43'; c.fillRect(0, base, w, 4);
  }
}
// The market window seen from outside: three lit shelves of bottles, boxes, tins and bags.
function drawShopWindow(c, w, h) {
  let seed = 3; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const fill = c.createLinearGradient(0, 0, 0, h); fill.addColorStop(0, '#4d7f72'); fill.addColorStop(1, '#2f5a50');
  c.fillStyle = fill; c.fillRect(0, 0, w, h);
  const pal = ['#ff7a7a', '#ffd36b', '#7ad7ff', '#b98cff', '#9dff6a', '#ffa94d', '#f8f9fa', '#e63946', '#2b9348'];
  [38, 78, 118].forEach(sy => {
    let px = 6;
    while (px < w - 14) {
      const kind = Math.floor(rnd() * 5); const col = pal[Math.floor(rnd() * pal.length)];
      if (kind === 0) { c.fillStyle = col; c.fillRect(px, sy - 28, 11, 26); c.fillRect(px + 3, sy - 33, 5, 6); c.fillStyle = '#fff'; c.fillRect(px, sy - 18, 11, 7); px += 13; }
      else if (kind === 1) { c.fillStyle = col; c.fillRect(px, sy - 30, 18, 30); c.fillStyle = 'rgba(255,255,255,.55)'; c.fillRect(px + 3, sy - 22, 12, 7); px += 20; }
      else if (kind === 2) { c.fillStyle = col; c.fillRect(px, sy - 13, 12, 13); c.fillStyle = 'rgba(255,255,255,.55)'; c.fillRect(px, sy - 8, 12, 3); px += 14; }
      else if (kind === 3) { c.fillStyle = col; c.beginPath(); c.arc(px + 7, sy - 8, 7, 0, 7); c.fill(); px += 15; }
      else { c.fillStyle = col; c.beginPath(); c.roundRect(px, sy - 25, 15, 25, 3); c.fill(); c.fillStyle = 'rgba(255,255,255,.6)'; c.fillRect(px + 2, sy - 17, 11, 8); px += 17; }
    }
    c.fillStyle = '#9fb3b0'; c.fillRect(0, sy, w, 3);
  });
  c.fillStyle = 'rgba(255,255,255,.07)'; c.beginPath(); c.moveTo(60, 0); c.lineTo(110, 0); c.lineTo(50, h); c.lineTo(0, h); c.fill();
}

export function makeShelfKit({ useTexture, own, customGeo }) {
  const state = { atlas: null, solid: null, glow: null, glass: null, cache: new Map() };
  function ensure() {
    if (state.atlas) return;
    state.atlas = buildAtlas(useTexture);
    state.solid = own(new THREE.MeshStandardMaterial({ map: state.atlas.texture, vertexColors: true, roughness: .72, metalness: .08, flatShading: true }));
    state.glow = own(new THREE.MeshBasicMaterial({ map: state.atlas.texture, vertexColors: true, toneMapped: false }));
    state.glass = own(new THREE.MeshStandardMaterial({ color: '#a9ecff', transparent: true, opacity: .14, roughness: .06, metalness: .2, depthWrite: false }));
  }

  // The shared unit pieces, with texture coordinates pointing at an atlas cell. Cached by shape and cell.
  function base(kind, cell, a = 0, b = 0) {
    const key = `${kind}|${cell}|${a}|${b}`;
    const known = state.cache.get(key);
    if (known) return known;
    const [u0, v0, u1, v1] = state.atlas.cells[cell ?? 'solid'];
    const [s0, t0, s1, t1] = state.atlas.cells.solid;
    const sc = (s0 + s1) / 2, tc = (t0 + t1) / 2;
    let g;
    if (kind === 'box') {
      g = new THREE.BoxGeometry(1, 1, 1);
      const uv = g.attributes.uv;
      for (let i = 0; i < 24; i++) {
        if (i >= 16 && i < 20 && cell) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
        else uv.setXY(i, sc, tc);
      }
      // Nothing ever sees the underside of a product, so leave it out (6 faces become 5, 12 triangles become 10).
      const index = Array.from(g.index.array).filter((_, i) => Math.floor(i / 6) !== 3);
      g.setIndex(index);
    } else if (kind === 'cyl') {
      g = new THREE.CylinderGeometry(a, 1, 1, b, 1, false, Math.PI, Math.PI * 2);
      const uv = g.attributes.uv;
      const side = new Set();
      const g0 = g.groups[0];
      for (let i = g0.start; i < g0.start + g0.count; i++) side.add(g.index.getX(i));
      for (let i = 0; i < uv.count; i++) {
        if (side.has(i) && cell) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
        else uv.setXY(i, sc, tc);
      }
      // Drop the bottom cap: products stand on shelves.
      const g2 = g.groups[2];
      if (g2) g.setIndex(Array.from(g.index.array).filter((_, i) => i < g2.start || i >= g2.start + g2.count));
    } else if (kind === 'sph') {
      g = a < 0 ? new THREE.SphereGeometry(1, 6, 4) : new THREE.IcosahedronGeometry(1, a);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, sc, tc);
    } else if (kind === 'tor') {
      g = new THREE.TorusGeometry(1, a, 5, b, Math.PI * 2);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, sc, tc);
    } else if (kind === 'arc') {
      g = new THREE.TorusGeometry(1, a, 5, 9, b);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, sc, tc);
    }
    g = g.toNonIndexed();
    state.cache.set(key, g);
    return g;
  }

  const tmp = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), p: new THREE.Vector3(), s: new THREE.Vector3(), c: new THREE.Color() };

  // A stock builder: collect pieces, then finish() merges them into a lit mesh and a glowing mesh.
  function stock(seed = 1) {
    ensure();
    let rs = seed >>> 0;
    const rnd = () => { rs = (Math.imul(rs, 1664525) + 1013904223) >>> 0; return rs / 4294967296; };
    const lit = [], glowing = [];
    const glassMeshes = [];
    function put(list, g0, x, y, z, sx, sy, sz, color, o = {}) {
      const g = g0.clone();
      tmp.e.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, 'YXZ');
      tmp.q.setFromEuler(tmp.e);
      tmp.m.compose(tmp.p.set(x, y, z), tmp.q, tmp.s.set(sx, sy, sz));
      g.applyMatrix4(tmp.m);
      tmp.c.set(color ?? '#ffffff');
      const n = g.attributes.position.count;
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { col[i * 3] = tmp.c.r; col[i * 3 + 1] = tmp.c.g; col[i * 3 + 2] = tmp.c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      list.push(g);
    }
    const S = {
      rnd,
      pick: arr => arr[Math.floor(rnd() * arr.length)],
      // Basic pieces. x,y,z is the centre of the piece.
      box(x, y, z, w, h, d, color, o = {}) { put(o.glow ? glowing : lit, base('box', o.cell), x, y, z, w, h, d, o.cell ? '#ffffff' : color, o); },
      cyl(x, y, z, rTop, rBot, h, color, o = {}) { put(o.glow ? glowing : lit, base('cyl', o.cell, rTop / rBot, o.seg ?? 8), x, y, z, rBot, h, rBot, o.cell ? (o.tint ?? '#ffffff') : color, o); },
      sph(x, y, z, r, color, o = {}) { const s = o.s ?? [1, 1, 1]; put(o.glow ? glowing : lit, base('sph', null, o.detail ?? 1), x, y, z, r * s[0], r * s[1], r * s[2], color, o); },
      ring(x, y, z, R, r, color, o = {}) { put(lit, base('tor', null, r / R, o.seg ?? 9), x, y, z, R, R, R, color, o); },
      arc(x, y, z, R, r, sweep, color, o = {}) { put(lit, base('arc', null, r / R, sweep), x, y, z, R, R, R, color, o); },
      glowBox(x, y, z, w, h, d, color, o = {}) { put(glowing, base('box', o.cell), x, y, z, w, h, d, o.cell ? '#ffffff' : color, o); },
      glass(x, y, z, w, h, d, tint) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), tint ? own(new THREE.MeshStandardMaterial({ color: tint, transparent: true, opacity: .16, roughness: .05, metalness: .2, depthWrite: false })) : state.glass);
        mesh.position.set(x, y, z); glassMeshes.push(mesh);
      },

      // ---- Products. y is the bottom of the product; every label faces +z. ----
      bottle(x, y, z, cell, o = {}) {
        const h = o.h ?? .2, r = o.r ?? .036, tint = o.tint;
        o = { ...o, body: o.body ?? wrapCells[cell]?.body };
        S.cyl(x, y + h * .36, z, r, r, h * .72, o.body ?? '#cfeeff', { cell, seg: 8, ry: o.ry });
        S.cyl(x, y + h * .78, z, r * .38, r, h * .12, o.body ?? '#cfeeff', { seg: 8 });
        S.cyl(x, y + h * .92, z, r * .34, r * .34, h * .16, o.body ?? '#cfeeff', { seg: 6 });
        S.cyl(x, y + h * 1.01, z, r * .4, r * .4, h * .045, o.cap ?? '#1d7fd0', { seg: 6 });
        void tint;
      },
      can(x, y, z, cell, o = {}) {
        const h = o.h ?? .12, r = o.r ?? .033;
        S.cyl(x, y + h / 2, z, r, r, h, '#d8dde6', { cell, seg: 8, ry: o.ry });
        S.cyl(x, y + h + .004, z, r * .86, r * .9, .01, '#9aa2ad', { seg: 8 });
      },
      tin(x, y, z, cell, o = {}) {
        const h = o.h ?? .075, r = o.r ?? .04;
        S.cyl(x, y + h / 2, z, r, r, h, '#d8dde6', { cell, seg: 8, ry: o.ry });
        S.cyl(x, y + h + .003, z, r * .92, r, .008, '#aab1bb', { seg: 8 });
      },
      jar(x, y, z, cell, lid, o = {}) {
        const h = o.h ?? .11, r = o.r ?? .042;
        S.cyl(x, y + h * .46, z, r, r, h * .92, '#ffffff', { cell, seg: 8, ry: o.ry });
        S.cyl(x, y + h * .96, z, r * .92, r * .92, h * .14, lid ?? '#f4c542', { seg: 8 });
      },
      carton(x, y, z, cell, o = {}) {
        const w = o.w ?? .1, h = o.h ?? .17, d = o.d ?? .075;
        S.box(x, y + h / 2, z, w, h, d, '#ffffff', { cell, ry: o.ry });
        const roof = S.box(x, y + h + .027, z, w, .05, d * .9, '#ffffff', {});
        void roof;
        S.box(x, y + h + .056, z, w * .94, .016, d * .26, o.cap ?? '#ffffff', {});
        S.box(x, y + h + .068, z, .026, .02, .026, o.capColor ?? '#2864c8', {});
      },
      cerealBox(x, y, z, cell, o = {}) {
        const w = o.w ?? .17, h = o.h ?? .29, d = o.d ?? .06;
        S.box(x, y + h / 2, z, w, h, d, '#ffffff', { cell, ry: o.ry, rz: o.rz });
      },
      kibbleBag(x, y, z, cell, o = {}) {
        const w = o.w ?? .27, h = o.h ?? .31, d = o.d ?? .1;
        S.box(x, y + h * .46, z, w, h * .88, d, '#ffffff', { cell, ry: o.ry, rz: o.rz });
        S.box(x, y + h * .95, z, w * 1.02, h * .09, d * .55, '#f1f1f1', { ry: o.ry, rz: o.rz });
        S.box(x, y + h * .95, z + d * .1, w * .98, h * .015, d * .1, '#c8c8c8', { ry: o.ry, rz: o.rz });
      },
      crispsBag(x, y, z, cell, o = {}) {
        const w = o.w ?? .15, h = o.h ?? .22, d = o.d ?? .045;
        S.box(x, y + h * .47, z, w, h * .9, d, '#ffffff', { cell, ry: o.ry, rz: o.rz, rx: o.rx });
        for (const k of [.02, .98]) S.box(x, y + h * k, z, w * 1.04, h * .05, d * .4, '#f4f4f4', { ry: o.ry, rz: o.rz, rx: o.rx });
      },
      loaf(x, y, z, o = {}) {
        S.sph(x, y + .045, z, .08, '#c88b4a', { s: [1.35, .72, .85], detail: 1, ry: o.ry });
        S.sph(x, y + .06, z + .002, .076, '#dea25c', { s: [1.25, .6, .78], detail: 1, ry: o.ry });
        for (const k of [-.045, 0, .045]) S.box(x + k, y + .082, z + .01, .012, .006, .075, '#a8682c', { ry: (o.ry ?? 0) + .5 });
      },
      baguette(x, y, z, o = {}) {
        const len = o.len ?? .5;
        S.cyl(x, y + .028, z, .027, .027, len, '#d79a53', { seg: 6, rz: Math.PI / 2, ry: o.ry ?? 0 });
        S.sph(x - len / 2, y + .028, z, .027, '#d79a53', { detail: 0 });
        S.sph(x + len / 2, y + .028, z, .027, '#d79a53', { detail: 0 });
        for (const k of [-.15, -.03, .09]) S.box(x + k, y + .054, z, .035, .006, .02, '#b5762f', { ry: .6 });
      },
      roll(x, y, z) { S.sph(x, y + .03, z, .04, '#d99d57', { s: [1.1, .8, 1], detail: -1 }); },
      croissant(x, y, z, o = {}) {
        S.arc(x, y + .02, z, .042, .021, 3.4, '#e2a957', { rz: -.13, ry: o.ry, seg: 8 });
        S.sph(x, y + .05, z, .022, '#d1913f', { detail: 0, s: [1.5, .9, 1] });
      },
      donut(x, y, z, icing, o = {}) {
        S.ring(x, y + .02, z, .042, .02, '#d9a45b', { rx: Math.PI / 2, ry: o.ry, seg: 9 });
        S.ring(x, y + .032, z, .042, .016, icing, { rx: Math.PI / 2, ry: o.ry, seg: 9 });
      },
      muffin(x, y, z, top, o = {}) {
        S.cyl(x, y + .022, z, .042, .032, .044, o.cup ?? '#e9d8b4', { seg: 8 });
        S.sph(x, y + .058, z, .05, top ?? '#7a4a2a', { s: [1, .75, 1], detail: 1 });
      },
      cookie(x, y, z, o = {}) { S.cyl(x, y + .008, z, .04, .04, .016, '#c68642', { seg: 8, ry: o.ry }); S.box(x + .01, y + .018, z, .01, .006, .01, '#4a2c12', {}); S.box(x - .014, y + .018, z + .012, .01, .006, .01, '#4a2c12', {}); },
      apple(x, y, z, color) { S.sph(x, y + .05, z, .052, color ?? '#d6364a', { s: [1, .92, 1], detail: -1 }); S.box(x, y + .104, z, .008, .02, .008, '#4a3320', {}); },
      orange(x, y, z) { S.sph(x, y + .05, z, .052, '#f58a1f', { detail: -1 }); },
      lemon(x, y, z) { S.sph(x, y + .04, z, .042, '#f3dd3b', { s: [1.25, .9, .9], detail: -1 }); },
      tomato(x, y, z) { S.sph(x, y + .04, z, .042, '#e03b2c', { s: [1, .85, 1], detail: -1 }); S.box(x, y + .08, z, .026, .008, .026, '#3f8f3a', {}); },
      potato(x, y, z, o = {}) { S.sph(x, y + .04, z, .046, '#b98a58', { s: [1.25, .8, .9], detail: 0, ry: o.ry ?? rnd() * 3 }); },
      onion(x, y, z) { S.sph(x, y + .04, z, .044, '#d8a04a', { detail: -1, s: [1, .9, 1] }); S.cyl(x, y + .092, z, .004, .016, .03, '#c68e3a', { seg: 5 }); },
      pepper(x, y, z, color) { S.box(x, y + .05, z, .07, .1, .07, color, {}); S.box(x, y + .108, z, .024, .02, .024, '#3f8f3a', {}); },
      lettuce(x, y, z) { S.sph(x, y + .07, z, .08, '#6bbf4a', { detail: 1, s: [1, .85, 1] }); S.sph(x, y + .09, z + .01, .055, '#a6e07a', { detail: 0 }); },
      carrot(x, y, z, o = {}) { S.cyl(x, y + .06, z, .005, .017, .17, '#f2842a', { seg: 5, rz: o.rz ?? 0, rx: o.rx ?? 0 }); S.cyl(x, y + .16, z, .01, .003, .04, '#4b9b3b', { seg: 4, rz: o.rz ?? 0, rx: o.rx ?? 0 }); },
      banana(x, y, z, o = {}) {
        S.arc(x, y + .115, z, .1, .017, 1.35, '#f5d63a', { rz: 4.04 + (o.rz ?? 0), ry: o.ry ?? 0, seg: 9 });
      },
      egg(x, y, z) { S.sph(x, y + .024, z, .02, '#f1dfc2', { s: [.85, 1.15, .85], detail: 1 }); },
      eggCarton(x, y, z) {
        S.box(x, y + .02, z, .18, .04, .1, '#b6a58a', {});
        for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) S.egg(x - .06 + i * .06, y + .03, z - .025 + j * .05);
      },
      crate(x, y, z, w, d, fill, o = {}) {
        const h = o.h ?? .13;
        S.box(x, y + h / 2, z, w, h, d, '#8a6038', {});
        S.box(x, y + h * .7, z + d / 2 - .005, w * 1.01, h * .16, .014, '#5a3d20', {});
        S.box(x, y + h * .3, z + d / 2 - .005, w * 1.01, h * .16, .014, '#5a3d20', {});
        S.box(x, y + h * .5, z - d / 2 + .005, w * .96, h * .8, .01, '#4a3118', {});
        S.box(x, y + h * .85, z, w * .94, h * .12, d * .9, '#3a2812', {});
        fill?.(x, y + h * .9, z, w, d);
      },
      sweetBasket(x, y, z, w, d) { S.box(x, y + .05, z, w, .1, d, '#c49a5e', {}); S.box(x, y + .09, z, w * .9, .03, d * .85, '#9c7640', {}); },
      book(x, y, z, o = {}) {
        const w = o.w ?? (.026 + rnd() * .03), h = o.h ?? (.17 + rnd() * .11), d = o.d ?? (.13 + rnd() * .05);
        const col = o.color ?? S.pick(['#e63946', '#f4a261', '#2a9d8f', '#457b9d', '#9b5de5', '#6a994e', '#d62828', '#e9c46a', '#264653', '#c77dff', '#4361ee']);
        const lean = o.lean ?? 0;
        S.box(x, y + h / 2, z, w, h, d, col, { rz: lean, ry: 0 });
        const z2 = z + d / 2 + .002;
        S.box(x, y + h * .84, z2, w * 1.02, h * .06, .005, '#f4efe0', { rz: lean });
        if (rnd() > .35) S.box(x, y + h * .5, z2, w * .5, h * (.18 + rnd() * .16), .005, rnd() > .5 ? '#fff3c4' : '#1d1b24', { rz: lean });
      },
      bookRow(x0, x1, y, z, o = {}) {
        let x = x0;
        while (x < x1 - .05) {
          const w = .026 + rnd() * .03;
          if (rnd() < .07) { S.book(x + .05, y, z, { w, lean: -.28 }); x += .12; continue; }
          S.book(x + w / 2, y, z, { w, h: o.h ? o.h * (.75 + rnd() * .3) : undefined, d: o.d });
          x += w + .002;
        }
        return x;
      },
      cup(x, y, z, o = {}) {
        const body = o.cell ? S.cyl(x, y + .055, z, .036, .027, .11, '#fff', { cell: o.cell, seg: 8 }) : S.cyl(x, y + .055, z, .036, .027, .11, o.color ?? '#f8f9fa', { seg: 8 });
        void body;
        if (!o.open) S.cyl(x, y + .115, z, .039, .039, .014, o.lid ?? '#2b2b2b', { seg: 8 });
      },
      mug(x, y, z, color) { S.cyl(x, y + .04, z, .034, .034, .08, color, { seg: 8 }); S.arc(x + .036, y + .04, z, .02, .006, 3.2, color, { rz: -1.6, seg: 5 }); },
      teaTin(x, y, z, cell) { S.box(x, y + .07, z, .1, .14, .08, '#fff', { cell }); },
      wineGlass(x, y, z) { S.cyl(x, y + .004, z, .028, .028, .008, '#cfe4f0', { seg: 6 }); S.cyl(x, y + .05, z, .004, .004, .09, '#cfe4f0', { seg: 4 }); S.cyl(x, y + .12, z, .04, .014, .06, '#d8ecf6', { seg: 8 }); },
      pint(x, y, z, beer, o = {}) { S.cyl(x, y + .06, z, .042, .03, .12, '#d8ecf6', { seg: 8 }); S.cyl(x, y + .055, z, .037, .027, .1, beer ?? '#d9871a', { seg: 8 }); if (!o.empty) S.cyl(x, y + .115, z, .039, .036, .018, '#fff8e0', { seg: 8 }); },
      sprayBottle(x, y, z, color) { S.cyl(x, y + .07, z, .03, .03, .14, color, { seg: 6 }); S.box(x, y + .16, z + .005, .03, .035, .06, '#2b2b2b', {}); },
      plush(x, y, z) {
        S.cyl(x, y + .04, z, .035, .035, .16, '#c47a3a', { seg: 6, rx: Math.PI / 2 });
        S.sph(x, y + .06, z + .1, .04, '#1d1b24', { detail: 0 });
        for (const ex of [-1, 1]) S.box(x + ex * .035, y + .06, z + .105, .02, .05, .03, '#1d1b24', {});
      },
      ball(x, y, z) { S.sph(x, y + .033, z, .033, '#d6f23a', { detail: 1 }); },
      ropeToy(x, y, z) { S.ring(x, y + .035, z, .045, .012, '#ff7a3d', { rx: Math.PI / 2 }); S.ring(x, y + .035, z, .03, .012, '#f8f9fa', { rx: Math.PI / 2 }); },

      // ---- Shelf furniture ----
      plank(x, y, z, w, d, color, o = {}) { S.box(x, y, z, w, .035, d, color ?? '#59506b', o); },
      glowStrip(x, y, z, w, color) { S.glowBox(x, y, z, w, .02, .035, color); },
      sign(cell, x, y, z, w, h, ry = 0) { S.glowBox(x, y, z, w, h, .02, '#fff', { cell, ry }); },

      finish(parent) {
        const group = new THREE.Group();
        const merged = (list, material) => {
          if (!list.length) return;
          const geometry = customGeo(mergeGeometries(list));
          for (const g of list) g.dispose();
          const mesh = new THREE.Mesh(geometry, material);
          mesh.frustumCulled = true;
          group.add(mesh);
        };
        merged(lit, state.solid);
        merged(glowing, state.glow);
        for (const m of glassMeshes) { m.geometry = customGeo(m.geometry); group.add(m); }
        S.stats = { lit: lit.length, glow: glowing.length };
        parent.add(group);
        return group;
      }
    };
    // Nobody sees a second row of products behind the front one, so skip anything placed against the back wall.
    for (const name of ['bottle', 'can', 'tin', 'jar', 'carton', 'cerealBox', 'kibbleBag', 'crispsBag', 'cup', 'mug', 'teaTin', 'wineGlass', 'pint', 'book']) {
      const make = S[name];
      S[name] = (x, y, z, ...rest) => { if (z < -2.66 && z > -2.9 && S.cullBack) return; make(x, y, z, ...rest); };
    }
    S.cullBack = false;
    return S;
  }
  return { stock, ensure: ensure };
}
