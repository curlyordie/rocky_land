// Where each shop keeps its stock. Units sit along the back wall of every shop interior, with two benches and two tables
// at the sides and a tall shelf in each back corner. Coordinates match the counters drawn in city-art.js.
export const UNITS = [-4.4, -1.5, 1.4, 4.3];
const TIER = [1.14, 1.50, 1.86];
const FRONT = -2.4;
const BACK = -2.68;
const across = (x0, x1, n, fn) => { for (let i = 0; i < n; i++) fn(n === 1 ? (x0 + x1) / 2 : x0 + (x1 - x0) * i / (n - 1), i); };

// Backboard, uprights, planks and a lit price strip for a three-tier unit.
function frame(S, ux, { board = '#55606e', plank = '#6a7684', trim = '#9dff6a', tiers = 3, plaque, plaqueColor } = {}) {
  S.box(ux, 1.7, -2.93, 2.12, 1.12, .05, board);
  for (const side of [-1, 1]) S.box(ux + side * 1.03, 1.7, -2.6, .06, 1.12, .6, '#3b3a52');
  S.box(ux, 2.27, -2.62, 2.12, .05, .66, '#3b3a52');
  S.glowBox(ux, 2.235, -2.29, 2.0, .02, .03, trim);
  for (let t = 1; t < tiers; t++) {
    S.plank(ux, TIER[t] - .02, -2.55, 2.0, .66, plank);
    S.glowBox(ux, TIER[t] - .035, -2.215, 2.0, .018, .02, trim);
  }
  if (plaque) S.sign(plaque, ux, .62, -2.018, 1.5, .33);
  void plaqueColor;
}

// ---- Supermarket ----
function produce(S, ux) {
  const apple = (x, y, z) => S.apple(x, y, z, S.pick(['#d6364a', '#c42a3a', '#e0b13a', '#7cc04a']));
  const heap = (maker, rows, cols, step) => (cx, cy, cz, w, d) => {
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) maker(cx - (cols - 1) * step / 2 + c * step + (S.rnd() - .5) * .01, cy, cz + d / 2 - .12 - r * step + (S.rnd() - .5) * .01);
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) maker(cx - (cols - 2) * step / 2 + c * step, cy + .055, cz + d / 2 - .12 - step / 2 - r * step);
  };
  const crateW = .62, crateD = .56;
  across(ux - .66, ux + .66, 3, (x, i) => {
    const z = -2.52;
    if (i === 0) S.crate(x, TIER[0], z, crateW, crateD, heap(apple, 3, 5, .105));
    if (i === 1) S.crate(x, TIER[0], z, crateW, crateD, heap((a, b, c) => S.orange(a, b, c), 3, 5, .105));
    if (i === 2) S.crate(x, TIER[0], z, crateW, crateD, (cx, cy, cz, w, d) => {
      for (let k = 0; k < 4; k++) S.banana(cx - .01 + (k % 2) * .02, cy - .01 + k * .036, cz + .12 - k * .045, { rz: (k - 1.5) * .09 });
      for (let k = 0; k < 3; k++) S.banana(cx - .02, cy + .08 + k * .01, cz - .1 - k * .05, { rz: .2 - k * .1, ry: .3 });
    });
  });
  across(ux - .66, ux + .66, 3, (x, i) => {
    const z = -2.52;
    if (i === 0) S.crate(x, TIER[1], z, crateW, crateD, heap((a, b, c) => S.tomato(a, b, c), 3, 5, .1), { h: .09 });
    if (i === 1) S.crate(x, TIER[1], z, crateW, crateD, (cx, cy, cz) => { across(cx - .2, cx + .2, 3, (lx, k) => { S.lettuce(lx, cy, cz + .08); S.lettuce(lx + .03, cy, cz - .16); }); });
    if (i === 2) S.crate(x, TIER[1], z, crateW, crateD, (cx, cy, cz) => { for (let k = 0; k < 9; k++) S.carrot(cx - .22 + (k % 5) * .1, cy - .04, cz - .1 + Math.floor(k / 5) * .12, { rx: .25 - S.rnd() * .1, rz: (S.rnd() - .5) * .3 }); });
  });
  across(ux - .66, ux + .66, 3, (x, i) => {
    const z = -2.52;
    if (i === 0) S.crate(x, TIER[2], z, crateW, crateD, heap((a, b, c) => S.potato(a, b, c), 3, 5, .105));
    if (i === 1) S.crate(x, TIER[2], z, crateW, crateD, heap((a, b, c) => S.onion(a, b, c), 3, 5, .105));
    if (i === 2) S.crate(x, TIER[2], z, crateW, crateD, (cx, cy, cz) => { across(cx - .21, cx + .21, 4, (px, k) => { S.pepper(px, cy, cz + .1, ['#e63946', '#ffd43b', '#4caf50', '#f58a1f'][k]); S.pepper(px + .02, cy, cz - .08, ['#ffd43b', '#4caf50', '#e63946', '#4caf50'][k]); }); });
  });
}

function fridge(S, ux) {
  // A lit cabinet: pale glowing back panel, glass shelves and a glass door with handle.
  S.glowBox(ux, 1.7, -2.9, 2.0, 1.1, .02, '#a9dff0');
  S.glowBox(ux, 2.2, -2.62, 2.0, .04, .5, '#e6fbff');
  for (const side of [-1, 1]) { S.box(ux + side * 1.03, 1.7, -2.58, .06, 1.12, .66, '#2b2f42'); S.glowBox(ux + side * .985, 1.7, -2.25, .03, 1.1, .03, '#70e0ff'); }
  S.box(ux, 2.27, -2.58, 2.12, .05, .7, '#2b2f42');
  S.box(ux, 1.12, -2.2, 2.12, .05, .06, '#2b2f42');
  for (const t of [1, 2]) S.glowBox(ux, TIER[t] - .02, -2.58, 2.0, .018, .6, '#d8f4ff');
  S.glowBox(ux, 2.23, -2.2, 1.98, .025, .03, '#70e0ff');
  S.box(ux + .93, 1.7, -2.14, .035, .7, .035, '#c9d1da');
  S.glass(ux, 1.7, -2.17, 2.0, 1.08, .01, '#a9ecff');
  S.sign('sDrinks', ux, .62, -2.018, 1.5, .33);
  const zs = [FRONT - .06, BACK - .06];
  // Top shelf of the cabinet is the counter: milk and eggs.
  zs.forEach((z, row) => {
    across(ux - .85, ux - .1, 4, (x, i) => S.carton(x, TIER[0], z, i % 2 ? 'milkSemi' : 'milk', { ry: (S.rnd() - .5) * .08, cap: i % 2 ? '#bfe8cf' : '#ffffff', capColor: i % 2 ? '#1f8a4c' : '#2864c8' }));
    if (!row) across(ux + .12, ux + .5, 2, x => S.carton(x, TIER[0], z, 'juice', { cap: '#ffd29a', capColor: '#e8590c' }));
  });
  S.eggCarton(ux + .62, TIER[0], FRONT - .02); S.eggCarton(ux + .84, TIER[0], FRONT - .02); S.eggCarton(ux + .62, TIER[0] + .045, FRONT - .02); S.eggCarton(ux + .84, TIER[0] + .045, FRONT - .02);
  zs.forEach(z => {
    across(ux - .85, ux - .05, 7, (x, i) => S.bottle(x, TIER[1], z, i % 3 === 2 ? 'waterSpark' : 'water', { cap: i % 3 === 2 ? '#0f9d6b' : '#1d7fd0' }));
    across(ux + .2, ux + .85, 3, (x, i) => S.bottle(x, TIER[1], z, 'cola', { h: .22, r: .04, cap: '#b3101f' }));
  });
  zs.forEach(z => across(ux - .88, ux + .88, 12, (x, i) => S.can(x, TIER[2], z, ['cola', 'lime', 'orange', 'grape'][Math.floor(i / 3)])));
  zs.forEach(z => across(ux - .88, ux + .88, 12, (x, i) => S.can(x + .022, TIER[2] + .0, z - .06, ['grape', 'orange', 'lime', 'cola'][Math.floor(i / 3)])));
}

function bakery(S, ux) {
  // Tier 0: baskets of bread.
  S.sweetBasket(ux - .6, TIER[0], -2.55, .8, .5);
  for (const [x, k] of [[-.8, 0], [-.58, 1], [-.36, 2]]) S.loaf(ux + x, TIER[0] + .1, -2.5 - k * .02, { ry: .1 * k });
  S.loaf(ux - .72, TIER[0] + .1, -2.7); S.loaf(ux - .46, TIER[0] + .1, -2.7);
  S.sweetBasket(ux + .12, TIER[0], -2.55, .6, .5);
  for (const [dx, dy, dz, len] of [[0, .09, -2.42, .5], [.02, .09, -2.55, .52], [-.02, .09, -2.68, .5], [.03, .15, -2.49, .48], [0, .15, -2.62, .5]]) S.baguette(ux + .12 + dx, TIER[0] + dy, dz, { len, ry: (dz + 2.55) * .5 });
  across(ux + .62, ux + .9, 3, (x, i) => { S.roll(x, TIER[0], -2.44 + (i % 2) * .02); S.roll(x + .03, TIER[0], -2.6); S.roll(x, TIER[0] + .06, -2.52); });
  // Tier 1 and 2: cereal and pantry boxes, two rows deep.
  const cells = ['cereal1', 'cereal2', 'cereal3', 'cereal4'];
  across(ux - .9, ux + .9, 9, (x, i) => { S.cerealBox(x, TIER[1], FRONT - .08, cells[(i * 3 + (i > 4 ? 1 : 0)) % 4], { ry: (S.rnd() - .5) * .06 }); S.cerealBox(x + .01, TIER[1], BACK - .02, cells[(i + 2) % 4]); });
  across(ux - .9, ux + .9, 9, (x, i) => {
    const cell = ['pasta', 'biscuits', 'rice', 'flour', 'pasta', 'noodles', 'biscuits', 'flour', 'pasta'][i];
    S.cerealBox(x, TIER[2], FRONT - .1, cell, { h: .24, w: .17, d: .08 });
    S.cerealBox(x, TIER[2], BACK - .04, cell, { h: .24, w: .17, d: .08 });
  });
}

function dogAisle(S, ux) {
  across(ux - .8, ux + .8, 5, (x, i) => {
    S.kibbleBag(x, TIER[0], FRONT - .06, i % 2 ? 'kibble2' : 'kibble1', { rz: (i - 2) * .018, ry: (S.rnd() - .5) * .08 });
    S.kibbleBag(x + .02, TIER[0], BACK, i % 2 ? 'kibble1' : 'kibble2');
  });
  const pyramid = (cx, cell, z) => { for (let r = 0; r < 3; r++) for (let c = 0; c < 3 - r; c++) S.tin(cx - (2 - r) * .045 + c * .09 + .0, TIER[1] + r * .08, z, cell); };
  pyramid(ux - .66, 'dogTin', FRONT - .08); pyramid(ux - .66, 'dogTin2', BACK);
  pyramid(ux - .22, 'dogTin2', FRONT - .08); pyramid(ux - .22, 'dogTin', BACK);
  across(ux + .22, ux + .88, 4, (x, i) => { S.cerealBox(x, TIER[1], FRONT - .08, 'treats', { w: .14, h: .2, d: .06 }); S.cerealBox(x, TIER[1], BACK - .02, 'treats', { w: .14, h: .2, d: .06 }); });
  across(ux - .85, ux - .45, 4, x => S.crispsBag(x, TIER[2], FRONT - .08, 'treats', { w: .13, h: .2 }));
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3 - r; c++) S.ball(ux - .22 + (r * .033) + c * .066 - .066, TIER[2] + r * .058, FRONT - .1);
  for (let c = 0; c < 3; c++) S.ropeToy(ux + .22 + c * .12, TIER[2], FRONT - .06);
  S.plush(ux + .66, TIER[2], FRONT - .14); S.plush(ux + .78, TIER[2], FRONT - .34);
  S.plush(ux + .66, TIER[2] + .09, FRONT - .14);
}

// Benches and tables at the sides of the supermarket.
function marketSides(S) {
  for (const side of [-1, 1]) {
    const x = side * 4.6;
    for (const z of [.27, 2.29]) {
      if (side < 0) across(x - .55, x + .55, 8, (px, i) => { S.crispsBag(px, .525, z - .04, ['crisps1', 'crisps2', 'crisps3'][i % 3], { rx: -.15, ry: (S.rnd() - .5) * .08 }); S.crispsBag(px + .02, .525 + .005, z + .07, ['crisps3', 'crisps1', 'crisps2'][i % 3], { rx: -.15 }); });
      else { across(x - .5, x + .5, 5, (px, i) => { S.tin(px, .525, z - .08, ['beans', 'soup', 'tuna', 'beans', 'soup'][i]); S.tin(px, .525 + .075, z - .08, ['soup', 'tuna', 'beans', 'tuna', 'beans'][i]); }); across(x - .5, x + .5, 5, (px, i) => S.jar(px, .525, z + .09, ['jam', 'honey', 'pickle', 'jam', 'honey'][i], ['#e8e8e8', '#f4c542', '#4caf50', '#e8e8e8', '#f4c542'][i])); }
    }
    // Table tops: bottled water pallets on one side, fizzy-drink multipacks on the other.
    if (side < 0) {
      S.box(x, .8, 1.3, 1.8, .05, 1.2, '#8a6a3a');
      for (let r = 0; r < 3; r++) for (let c = 0; c < 9; c++) S.bottle(x - .8 + c * .2, .825, .85 + r * .2, 'water', { h: .27, r: .042, cap: '#1d7fd0' });
      for (let r = 0; r < 3; r++) for (let c = 0; c < 9; c += 2) S.bottle(x - .8 + c * .2, 1.1, .85 + r * .2, 'waterSpark', { h: .27, r: .042, cap: '#0f9d6b' });
    } else {
      S.box(x, .8, 1.3, 1.8, .05, 1.2, '#8a6a3a');
      for (let r = 0; r < 4; r++) for (let c = 0; c < 9; c++) S.can(x - .8 + c * .2, .825, .8 + r * .16, ['cola', 'lime', 'orange', 'grape'][(c + r) % 4], { h: .13, r: .036 });
      for (let r = 0; r < 4; r++) for (let c = 0; c < 9; c++) if ((c + r) % 2) S.can(x - .8 + c * .2, .96, .8 + r * .16, ['grape', 'cola', 'lime', 'orange'][(c + r) % 4], { h: .13, r: .036 });
    }
  }
}

function cornerShelves(S, theme) {
  for (const side of [-1, 1]) {
    const cx = side * 5.21, z = -3.77;
    const rows = [.48, 1.22, 1.96];
    rows.forEach((y, j) => {
      S.plank(cx, y - .02, z - .02, 1.42, .25, '#7a6a8a');
      S.glowStrip(cx, y - .04, z + .115, 1.42, theme.trim);
      theme.row(S, cx, y, z, j, side);
    });
  }
}

const themes = {
  market: {
    trim: '#9dff6a',
    row: (S, cx, y, z, j) => {
      if (j === 0) { across(cx - .55, cx + .55, 5, (x, i) => S.cerealBox(x, y, z, ['pasta', 'rice', 'flour', 'pasta', 'noodles'][i], { w: .16, h: .3, d: .08 })); }
      else if (j === 1) { across(cx - .58, cx + .58, 6, (x, i) => { S.jar(x, y, z, ['jam', 'honey', 'pickle', 'jam', 'honey', 'pickle'][i], ['#e8e8e8', '#f4c542', '#4caf50', '#e8e8e8', '#f4c542', '#4caf50'][i], { h: .15, r: .05 }); S.jar(x, y + .16, z, ['honey', 'pickle', 'jam', 'honey', 'jam', 'honey'][i], '#f4c542', { h: .1, r: .045 }); }); }
      else { across(cx - .55, cx + .55, 5, (x, i) => { for (let k = 0; k < 3; k++) S.tin(x, y + k * .08, z, ['beans', 'soup', 'tuna', 'soup', 'beans'][i], { r: .045 }); }); }
    }
  },
  coffee: {
    trim: '#70ffc8',
    row: (S, cx, y, z, j) => {
      if (j === 0) across(cx - .52, cx + .52, 4, x => S.cerealBox(x, y, z, 'coffeeBag', { w: .2, h: .3, d: .08 }));
      else if (j === 1) across(cx - .52, cx + .52, 4, (x, i) => { S.jar(x, y, z, 'beanJar', '#3b2418', { h: .2, r: .06 }); S.cup(x + .0, y + .205, z, { open: false, color: '#f8f9fa' }); void i; });
      else across(cx - .55, cx + .55, 5, (x, i) => S.teaTin(x, y, z, i % 2 ? 'tea' : 'coffeeBag'));
    }
  },
  food: {
    trim: '#ff8fa8',
    row: (S, cx, y, z, j) => {
      if (j === 0) across(cx - .55, cx + .55, 5, (x, i) => S.cerealBox(x, y, z, ['noodles', 'rice', 'noodles', 'rice', 'noodles'][i], { w: .16, h: .3, d: .08 }));
      else if (j === 1) across(cx - .55, cx + .55, 5, (x, i) => S.bottle(x, y, z, ['sauceSoy', 'sauceChili', 'sauceSoy', 'sauceChili', 'sauceSoy'][i], { h: .26, r: .04, cap: i % 2 ? '#f8f9fa' : '#c92a2a' }));
      else across(cx - .5, cx + .5, 4, (x, i) => S.jar(x, y, z, 'pickle', '#4caf50', { h: .2, r: .06 }));
    }
  },
  pub: {
    trim: '#ffd38a',
    row: (S, cx, y, z, j) => {
      const cells = j === 0 ? ['whisky', 'rum', 'whisky', 'gin'] : j === 1 ? ['gin', 'rum', 'stout', 'ale', 'lager'] : null;
      if (cells) across(cx - .56, cx + .56, cells.length, (x, i) => S.bottle(x, y, z, cells[i], { h: .24 + (i % 2) * .04, r: .038, cap: ['#1d1b24', '#c47a1a', '#e8e8e8'][i % 3] }));
      else across(cx - .5, cx + .5, 5, x => S.wineGlass(x, y, z));
    }
  },
  books: {
    trim: '#c9c3ff',
    row: (S, cx, y, z, j) => { S.bookRow(cx - .68, cx + .68, y, z - .02); }
  },
  parts: {
    trim: '#7befff',
    row: (S, cx, y, z, j) => {
      if (j === 1) { S.bookRow(cx - .68, cx + .1, y, z - .02); across(cx + .3, cx + .58, 2, x => S.box(x, y + .06, z, .2, .12, .14, '#2b3555')); }
      else { across(cx - .55, cx + .55, 4, (x, i) => { S.box(x, y + .07, z, .22, .14, .15, '#4a5578'); S.glowBox(x - .06, y + .1, z + .078, .03, .03, .01, ['#7befff', '#9dff6a', '#ffd36b', '#ff7a7a'][i]); S.glowBox(x + .02, y + .1, z + .078, .03, .03, .01, '#7befff'); S.ring(x, y + .18, z, .04, .012, '#7befff', {}); }); }
    }
  }
};

// ---- Cafe (Orbit Diner) ----
function espresso(S, ux) {
  frame(S, ux, { board: '#2e4a52', plank: '#5d7f86', trim: '#70ffc8', tiers: 1, plaque: 'sCoffee' });
  const z = -2.58;
  S.box(ux, 1.34, z, 1.15, .4, .5, '#b9c3cd');
  S.box(ux, 1.57, z, 1.2, .045, .52, '#8f9aa6');
  S.box(ux, 1.2, z + .26, 1.0, .07, .04, '#262b36');
  for (const px of [-.28, .28]) {
    S.cyl(ux + px, 1.31, z + .27, .055, .055, .05, '#7d8794', { seg: 8 });
    S.box(ux + px, 1.285, z + .32, .035, .03, .14, '#262b36');
    S.cup(ux + px, 1.14, z + .2, { color: '#f8f9fa', open: true });
  }
  S.cyl(ux + .5, 1.45, z + .24, .008, .008, .24, '#cfd6dd', { seg: 5, rz: .0 });
  S.glowBox(ux, 1.47, z + .26, .22, .09, .01, '#70ffc8');
  for (const bx of [-.4, -.34, .34, .4]) S.glowBox(ux + bx, 1.4, z + .26, .03, .03, .01, '#ffd36b');
  S.glowBox(ux - .52, 1.47, z + .26, .09, .09, .01, '#ff7a7a');
  // Cups warming on top.
  across(ux - .4, ux + .4, 5, x => S.cup(x, 1.6, z, { color: ['#f8f9fa', '#70ffc8'][Math.floor(S.rnd() * 2)], open: true }));
  S.cyl(ux + .78, 1.3, -2.45, .06, .075, .16, '#cfd6dd', { seg: 8 });
  S.box(ux + .78, 1.3, -2.38, .02, .1, .02, '#262b36');
  across(ux - .8, ux - .5, 3, (x, i) => S.bottle(x - .02, TIER[0], FRONT, i % 2 ? 'syrup' : 'syrup2', { h: .2, r: .03, cap: '#2b2b2b' }));
  // A second shelf holds big beans and a scoop.
  across(ux - .75, ux + .75, 6, (x, i) => S.jar(x, TIER[1], -2.62, 'beanJar', '#3b2418', { h: .2, r: .055 }));
  across(ux - .72, ux + .72, 5, (x, i) => S.cerealBox(x, TIER[2], -2.64, 'coffeeBag', { w: .2, h: .3, d: .08 }));
}
function pastryCase(S, ux) {
  frame(S, ux, { board: '#2e4a52', plank: '#5d7f86', trim: '#70ffc8', tiers: 1, plaque: 'sCakes' });
  S.box(ux, 1.2, -2.5, 2.0, .12, .72, '#e9eef2');
  S.glowStrip(ux, 1.27, -2.14, 2.0, '#ffd9a0');
  const icing = ['#ff8fb1', '#f8f9fa', '#7b4a2a', '#ffd166', '#8ce99a'];
  // Lower tray: croissants and donuts. Upper glass shelf: muffins, cookies and a layer cake.
  across(ux - .85, ux - .1, 5, (x, i) => { S.croissant(x, 1.26, FRONT - .02, { ry: (S.rnd() - .5) * .3 }); S.croissant(x + .02, 1.26, BACK + .02); });
  across(ux + .1, ux + .85, 5, (x, i) => { S.donut(x, 1.26, FRONT - .02, icing[i % 5], { ry: S.rnd() }); S.donut(x, 1.26, BACK + .02, icing[(i + 2) % 5], { ry: S.rnd() }); });
  S.glowBox(ux, 1.58, -2.52, 1.96, .025, .62, '#e6fbff');
  across(ux - .85, ux - .35, 3, (x, i) => { S.muffin(x, 1.595, FRONT - .02, ['#7a4a2a', '#d6336c', '#7048e8'][i]); S.muffin(x + .01, 1.595, BACK + .02, ['#d6336c', '#7a4a2a', '#7048e8'][i]); });
  across(ux - .2, ux + .2, 4, x => { S.cookie(x, 1.595, FRONT - .02); S.cookie(x + .02, 1.612, FRONT - .02); S.cookie(x, 1.595, BACK + .02); });
  S.cyl(ux + .62, 1.66, -2.52, .13, .13, .12, '#f6d7e6', { seg: 10 });
  S.cyl(ux + .62, 1.74, -2.52, .13, .13, .02, '#7a4a2a', { seg: 10 });
  S.cyl(ux + .62, 1.79, -2.52, .1, .1, .09, '#f6d7e6', { seg: 10 });
  S.sph(ux + .62, 1.88, -2.52, .026, '#d6364a', { detail: 0 });
  S.box(ux + .62, 1.85, -2.4, .05, .06, .05, '#f6d7e6');
  // Third shelf: boxed pastries.
  across(ux - .8, ux + .8, 6, (x, i) => S.cerealBox(x, TIER[2] - .1, -2.55, i % 2 ? 'biscuits' : 'treats', { w: .18, h: .16, d: .1 }));
  // Glass cover.
  S.glass(ux, 1.7, -2.18, 2.0, 1.06, .012, '#ffe6c2');
  S.glass(ux, 2.2, -2.5, 2.0, .015, .7, '#ffe6c2');
  for (const side of [-1, 1]) S.box(ux + side * 1.0, 1.7, -2.18, .04, 1.08, .04, '#9aa7b2');
  S.box(ux, 2.25, -2.18, 2.0, .04, .04, '#9aa7b2');
}
function beanBar(S, ux) {
  frame(S, ux, { board: '#2e4a52', plank: '#5d7f86', trim: '#70ffc8', plaque: 'sBeans' });
  across(ux - .72, ux + .72, 4, (x, i) => S.jar(x, TIER[0], FRONT - .05, 'beanJar', '#3b2418', { h: .22, r: .062 }));
  S.cyl(ux + .86, TIER[0] + .13, -2.52, .09, .04, .16, '#262b36', { seg: 8 });
  S.cyl(ux + .86, TIER[0] + .045, -2.52, .06, .06, .09, '#aab1bb', { seg: 8 });
  across(ux - .88, ux + .88, 7, (x, i) => { S.cerealBox(x, TIER[1], FRONT - .08, 'coffeeBag', { w: .2, h: .3, d: .08, ry: (S.rnd() - .5) * .07 }); S.cerealBox(x, TIER[1], BACK - .02, 'coffeeBag', { w: .2, h: .3, d: .08 }); });
  across(ux - .85, ux + .85, 8, (x, i) => { S.teaTin(x, TIER[2], FRONT - .1, i % 2 ? 'tea' : 'coffeeBag'); S.teaTin(x, TIER[2], BACK - .04, i % 2 ? 'coffeeBag' : 'tea'); });
}
function cupWall(S, ux) {
  frame(S, ux, { board: '#2e4a52', plank: '#5d7f86', trim: '#70ffc8', plaque: 'sCups' });
  across(ux - .8, ux + .8, 5, (x, i) => { for (let k = 0; k < 4; k++) S.cup(x, TIER[0] + k * .026 - .0, FRONT - .04 - 0, { cell: i % 2 ? 'cupMint' : 'cupSleeve', open: k < 3 }); S.cup(x, TIER[0], BACK, { cell: i % 2 ? 'cupSleeve' : 'cupMint' }); });
  across(ux - .85, ux + .85, 7, (x, i) => { S.bottle(x, TIER[1], FRONT - .05, i % 2 ? 'syrup' : 'syrup2', { h: .24, r: .034, cap: '#2b2b2b' }); S.bottle(x + .01, TIER[1], BACK, i % 2 ? 'syrup2' : 'syrup', { h: .24, r: .034, cap: '#2b2b2b' }); });
  across(ux - .85, ux + .85, 7, (x, i) => { S.mug(x, TIER[2], FRONT - .08, ['#e8590c', '#12b886', '#f8f9fa', '#fcc419', '#7048e8', '#e03131', '#339af0'][i]); S.mug(x, TIER[2], BACK - .02, ['#339af0', '#e8590c', '#12b886', '#f8f9fa', '#fcc419', '#7048e8', '#e03131'][i]); });
}

// ---- Kitchen (Lantern Kitchen) ----
const bowl = (S, x, y, z, rim, noodle, o = {}) => {
  S.cyl(x, y + .045, z, .105, .06, .09, rim, { seg: 10 });
  S.cyl(x, y + .082, z, .098, .098, .014, noodle, { seg: 10 });
};
function broth(S, ux) {
  frame(S, ux, { board: '#4a2a3b', plank: '#7a5368', trim: '#ff8fa8', tiers: 2, plaque: 'sPot' });
  S.cyl(ux - .35, 1.4, -2.55, .26, .26, .52, '#a7adb7', { seg: 12 });
  S.cyl(ux - .35, 1.68, -2.55, .28, .28, .05, '#8b929e', { seg: 12 });
  S.sph(ux - .35, 1.7, -2.55, .05, '#2b2b2b', { detail: 0 });
  for (const sx of [-1, 1]) S.box(ux - .35 + sx * .3, 1.45, -2.55, .06, .05, .06, '#2b2b2b');
  S.cyl(ux + .35, 1.3, -2.55, .06, .06, .32, '#6f7782', { seg: 6, rz: .2 });
  S.cyl(ux + .22, 1.5, -2.5, .003, .003, .3, '#cfd6dd', { seg: 4, rz: .55 });
  across(ux + .1, ux + .85, 3, (x, i) => { for (let k = 0; k < 4; k++) bowl(S, x, TIER[0] + k * .042, -2.5, i % 2 ? '#f8f9fa' : '#d9334f', '#f8f9fa'); });
  across(ux - .8, ux + .8, 6, (x, i) => S.cerealBox(x, TIER[1], -2.55, i % 2 ? 'noodles' : 'rice', { w: .17, h: .3, d: .08 }));
  across(ux - .8, ux + .8, 5, (x, i) => S.jar(x, TIER[2] - .04, -2.55, ['pickle', 'sauceChili', 'pickle', 'honey', 'pickle'][i], '#4caf50', { h: .2, r: .055 }));
}
function ramenCounter(S, ux) {
  frame(S, ux, { board: '#4a2a3b', plank: '#7a5368', trim: '#ff8fa8', tiers: 2, plaque: 'sBowls' });
  across(ux - .65, ux + .65, 3, (x, i) => {
    bowl(S, x, TIER[0], -2.46, i % 2 ? '#d9334f' : '#f8f9fa', '#e9b44c');
    S.sph(x - .04, TIER[0] + .1, -2.42, .028, '#f8f9fa', { s: [1, .7, 1], detail: 1 });
    S.sph(x - .04, TIER[0] + .112, -2.42, .014, '#f2b134', { detail: 0 });
    S.box(x + .04, TIER[0] + .105, -2.5, .03, .05, .004, '#1d3a2a');
    S.box(x + .02, TIER[0] + .1, -2.43, .05, .012, .03, '#4caf50');
    S.cyl(x, TIER[0] + .095, -2.52, .018, .018, .012, '#f6c6d1', { seg: 8 });
    S.box(x + .06, TIER[0] + .12, -2.4, .008, .008, .17, '#8a5a2b', { ry: .3 });
    S.box(x + .075, TIER[0] + .12, -2.4, .008, .008, .17, '#8a5a2b', { ry: .25 });
  });
  across(ux - .85, ux + .85, 7, (x, i) => { S.bottle(x, TIER[1], FRONT - .05, i % 2 ? 'sauceChili' : 'sauceSoy', { h: .24, r: .034, cap: i % 2 ? '#f8f9fa' : '#c92a2a' }); S.bottle(x + .01, TIER[1], BACK, i % 2 ? 'sauceSoy' : 'sauceChili', { h: .24, r: .034, cap: '#2b2b2b' }); });
  across(ux - .85, ux + .85, 6, (x, i) => { for (let k = 0; k < 4; k++) bowl(S, x, TIER[2] + k * .042, -2.55, ['#f8f9fa', '#d9334f', '#2b6e99'][(i + k) % 3], '#f8f9fa'); });
}
function steamers(S, ux) {
  frame(S, ux, { board: '#4a2a3b', plank: '#7a5368', trim: '#ff8fa8', tiers: 2, plaque: 'sSteam' });
  across(ux - .55, ux + .55, 2, (x, i) => { for (let k = 0; k < 3; k++) { S.cyl(x, 1.2 + k * .08, -2.54, .21, .21, .07, '#c9a063', { seg: 12 }); S.cyl(x, 1.24 + k * .08, -2.54, .22, .22, .014, '#8a6838', { seg: 12 }); } S.cyl(x, 1.45, -2.54, .21, .22, .03, '#ddb97a', { seg: 12 }); });
  S.cyl(ux + .72, TIER[0] + .015, -2.5, .17, .17, .03, '#f8f9fa', { seg: 10 });
  across(ux + .6, ux + .85, 3, (x, i) => S.sph(x, TIER[0] + .05, -2.5 + (i % 2) * .05, .035, '#f1e4cd', { s: [1.1, .8, 1], detail: 1 }));
  across(ux - .85, ux + .85, 7, (x, i) => S.cerealBox(x, TIER[1], -2.55, ['noodles', 'rice', 'noodles', 'rice'][i % 4], { w: .17, h: .3, d: .08 }));
  across(ux - .8, ux + .8, 6, (x, i) => S.jar(x, TIER[2] - .04, -2.55, ['pickle', 'honey', 'pickle', 'sauceChili', 'honey', 'pickle'][i], '#4caf50', { h: .2, r: .055 }));
}
function pickleBar(S, ux) {
  frame(S, ux, { board: '#4a2a3b', plank: '#7a5368', trim: '#ff8fa8', tiers: 3, plaque: 'sPickles' });
  across(ux - .8, ux + .8, 5, (x, i) => { S.jar(x, TIER[0], FRONT - .05, 'pickle', '#4caf50', { h: .26, r: .07 }); S.jar(x + .01, TIER[0], BACK, 'pickle', '#4caf50', { h: .26, r: .07 }); });
  across(ux - .85, ux + .85, 7, (x, i) => S.bottle(x, TIER[1], FRONT - .05, ['sauceSoy', 'sauceChili'][i % 2], { h: .26, r: .036, cap: i % 2 ? '#f8f9fa' : '#c92a2a' }));
  across(ux - .8, ux + .8, 5, (x, i) => S.cerealBox(x, TIER[2], FRONT - .08, 'noodles', { w: .17, h: .3, d: .08 }));
}

// ---- Pub (The Last Light) ----
function taps(S, ux) {
  frame(S, ux, { board: '#4a3340', plank: '#7a5b66', trim: '#ffd38a', tiers: 2, plaque: 'sTaps' });
  S.box(ux, 1.2, -2.5, 1.7, .12, .6, '#2b2230');
  S.box(ux, 1.34, -2.6, 1.5, .16, .12, '#c9a063');
  across(ux - .6, ux + .6, 5, (x, i) => {
    S.cyl(x, 1.5, -2.6, .016, .016, .2, '#cfd6dd', { seg: 6 });
    S.cyl(x, 1.28, -2.52, .01, .01, .12, '#cfd6dd', { seg: 6, rx: Math.PI / 2 });
    S.cyl(x, 1.66, -2.6, .02, .03, .15, ['#e63946', '#2a9d8f', '#f4a261', '#264653', '#9b5de5'][i], { seg: 6 });
  });
  across(ux - .6, ux + .6, 5, (x, i) => S.pint(x, 1.26, -2.3, ['#d9871a', '#4a2a14', '#e8c34a', '#d9871a', '#4a2a14'][i]));
  across(ux - .85, ux + .85, 8, (x, i) => S.pint(x, TIER[1], -2.45, null, { empty: true }));
  across(ux - .85, ux + .85, 6, (x, i) => S.bottle(x, TIER[2], FRONT - .05, ['stout', 'ale', 'lager'][i % 3], { h: .26, r: .036, cap: '#e8e8e8' }));
}
function bottleBar(S, ux) {
  frame(S, ux, { board: '#4a3340', plank: '#7a5b66', trim: '#ffd38a', plaque: 'sBottles' });
  const cells = ['stout', 'ale', 'lager', 'ale', 'stout', 'lager', 'ale'];
  [TIER[0], TIER[1]].forEach((y, t) => across(ux - .85, ux + .85, 9, (x, i) => { S.bottle(x, y, FRONT - .04, cells[(i + t) % 7], { h: .27, r: .036, cap: '#e8e8e8' }); S.bottle(x + .01, y, BACK, cells[(i + t + 3) % 7], { h: .27, r: .036, cap: '#e8e8e8' }); }));
  across(ux - .85, ux + .85, 6, (x, i) => { S.bottle(x, TIER[2], FRONT - .04, ['whisky', 'rum', 'gin'][i % 3], { h: .3, r: .04, cap: '#1d1b24' }); S.bottle(x + .02, TIER[2], BACK, ['gin', 'whisky', 'rum'][i % 3], { h: .3, r: .04, cap: '#1d1b24' }); });
}
function glassware(S, ux) {
  frame(S, ux, { board: '#4a3340', plank: '#7a5b66', trim: '#ffd38a', plaque: 'sGlass' });
  S.cyl(ux - .45, 1.4, -2.55, .26, .26, .5, '#7a4a28', { seg: 10 });
  for (const hy of [1.23, 1.55]) S.cyl(ux - .45, hy, -2.55, .275, .275, .03, '#3a3a45', { seg: 10 });
  S.box(ux - .45, 1.65, -2.3, .05, .06, .05, '#c9a063');
  across(ux + .1, ux + .88, 4, (x, i) => { S.wineGlass(x, TIER[0], -2.45); S.wineGlass(x + .04, TIER[0], -2.65); });
  across(ux - .85, ux + .85, 10, (x, i) => { S.pint(x, TIER[1], -2.42, null, { empty: true }); S.pint(x + .01, TIER[1], -2.66, null, { empty: true }); });
  across(ux - .85, ux + .85, 7, (x, i) => { S.wineGlass(x, TIER[2], -2.45); S.wineGlass(x + .02, TIER[2], -2.66); });
}
function barSnacks(S, ux) {
  frame(S, ux, { board: '#4a3340', plank: '#7a5b66', trim: '#ffd38a', plaque: 'sNuts' });
  across(ux - .6, ux + .6, 3, (x, i) => { S.cyl(x, TIER[0] + .03, -2.5, .12, .08, .06, '#e9d8b4', { seg: 9 }); for (let k = 0; k < 9; k++) S.sph(x + Math.cos(k * 1.4) * .06, TIER[0] + .075 + (k % 3) * .012, -2.5 + Math.sin(k * 1.4) * .05, .022, ['#c68642', '#b5763a', '#d19a52'][k % 3], { detail: 0 }); });
  across(ux - .85, ux + .85, 8, (x, i) => { S.crispsBag(x, TIER[1], -2.5, ['crisps1', 'crisps2', 'crisps3'][i % 3], { rx: -.08 }); });
  across(ux - .85, ux + .85, 7, (x, i) => { S.cerealBox(x, TIER[2], -2.55, 'biscuits', { w: .16, h: .2, d: .08 }); });
}

// ---- Relay Net Café and Glassline University: books, parts and desk clutter ----
function desk(S, ux, kind) {
  S.box(ux, 1.2, -2.35, .58, .026, .2, '#262b3d');
  for (let r = 0; r < 4; r++) S.box(ux, 1.215, -2.43 + r * .045, .52 - r * .0, .008, .03, '#3b4160');
  S.box(ux + .42, 1.17, -2.3, .06, .026, .1, '#262b3d');
  S.mug(ux - .62, TIER[0], -2.25, ['#e8590c', '#12b886', '#f8f9fa', '#339af0'][Math.abs(Math.round(ux)) % 4]);
  if (kind === 'relay') {
    S.ring(ux + .7, 1.2, -2.3, .09, .018, '#7befff', { rx: Math.PI / 2 });
    S.ring(ux + .7, 1.24, -2.3, .075, .018, '#4a5578', { rx: Math.PI / 2 });
    S.box(ux + .72, 1.2, -2.6, .26, .07, .17, '#4a5578');
    S.glowBox(ux + .64, 1.21, -2.513, .025, .025, .005, '#9dff6a');
    S.glowBox(ux + .72, 1.21, -2.513, .025, .025, .005, '#7befff');
    S.box(ux - .75, 1.19, -2.62, .22, .04, .15, '#f4efe0');
    for (let k = 0; k < 3; k++) S.box(ux - .78 + k * .03, 1.2 + k * .03, -2.6, .2, .03, .14, ['#ffd36b', '#ff9bd2', '#9dff6a'][k]);
  } else {
    for (let k = 0; k < 4; k++) S.book(ux + .66, 1.14 + k * .04, -2.4 + (k % 2) * .03, { w: .035, h: .04, d: .2 - k * .015, color: ['#9b5de5', '#e9c46a', '#2a9d8f', '#e63946'][k], lean: 0 });
    S.sph(ux - .75, 1.27, -2.55, .1, '#4361ee', { detail: 1 });
    S.cyl(ux - .75, 1.17, -2.55, .02, .06, .06, '#3b3a52', { seg: 6 });
    S.cyl(ux + .84, 1.22, -2.62, .035, .045, .16, '#d0ebff', { seg: 8 });
    S.cyl(ux + .84, 1.31, -2.62, .01, .035, .04, '#d0ebff', { seg: 8 });
  }
}

const unitSets = {
  market: [produce, fridge, bakery, dogAisle],
  coffee: [espresso, pastryCase, beanBar, cupWall],
  food: [broth, ramenCounter, steamers, pickleBar],
  music: [taps, bottleBar, glassware, barSnacks],
};
const wallSets = { market: 'market', coffee: 'coffee', food: 'food', music: 'pub', network: 'parts', science: 'books' };
const unitFrames = {
  market: { board: '#566472', plank: '#6a7684', trim: '#9dff6a' }
};

// Fills a shop interior. Returns nothing; everything is added to parent.
export function stockInterior(shelf, parent, place) {
  const S = shelf.stock(place.theme.length * 17 + 5);
  S.cullBack = true;
  const theme = place.theme;
  const units = unitSets[theme];
  if (units) {
    units.forEach((fn, i) => {
      if (theme === 'market' && fn !== fridge) frame(S, UNITS[i], { ...unitFrames.market, plaque: ['sProduce', null, 'sBakery', 'sDog'][i] });
      fn(S, UNITS[i]);
    });
  } else {
    UNITS.forEach(ux => desk(S, ux, theme === 'network' ? 'relay' : 'science'));
  }
  if (theme === 'market') marketSides(S);
  cornerShelves(S, themes[wallSets[theme]] ?? themes.parts);
  if (theme === 'network' || theme === 'science') {
    // Reading nook benches get a few stacked books.
    for (const side of [-1, 1]) for (const z of [.27, 2.29]) { across(side * 4.6 - .5, side * 4.6 + .5, 4, (x, i) => S.book(x, .525, z, { w: .2, h: .045, d: .14, color: ['#e63946', '#2a9d8f', '#457b9d', '#e9c46a'][i], lean: 0 })); S.bookRow(side * 4.6 - .5, side * 4.6 + .2, .525, z - .1, { h: .6, d: .1 }); }
  } else if (theme === 'coffee') {
    for (const side of [-1, 1]) for (const z of [.27, 2.29]) across(side * 4.6 - .5, side * 4.6 + .5, 5, (x, i) => { for (let k = 0; k < 3; k++) S.cup(x, .525 + k * .026, z, { cell: i % 2 ? 'cupMint' : 'cupSleeve', open: k < 2 }); });
  } else if (theme === 'food') {
    for (const side of [-1, 1]) for (const z of [.27, 2.29]) across(side * 4.6 - .5, side * 4.6 + .5, 4, (x, i) => bowl(S, x, .525, z, ['#f8f9fa', '#d9334f'][i % 2], '#e9b44c'));
  } else if (theme === 'music') {
    for (const side of [-1, 1]) for (const z of [.27, 2.29]) across(side * 4.6 - .5, side * 4.6 + .5, 5, x => S.pint(x, .525, z, ['#d9871a', '#4a2a14', '#e8c34a'][Math.floor(S.rnd() * 3)]));
  }
  if (theme !== 'market') {
    // Side tables: a dressed top per shop.
    for (const side of [-1, 1]) {
      const x = side * 4.6;
      if (theme === 'coffee') across(x - .7, x + .7, 5, (px, i) => { S.cyl(px, .83, 1.3, .12, .12, .018, '#f8f9fa', { seg: 10 }); S.croissant(px, .85, 1.3); S.cup(px + .1, .76, .95, { cell: 'cupSleeve', open: true }); });
      else if (theme === 'food') across(x - .7, x + .7, 4, (px, i) => { bowl(S, px, .76, 1.1 + (i % 2) * .4, '#d9334f', '#e9b44c'); });
      else if (theme === 'music') across(x - .7, x + .7, 5, (px, i) => { S.pint(px, .76, 1.05 + (i % 2) * .4, ['#d9871a', '#4a2a14'][i % 2]); });
      else { S.bookRow(x - .6, x + .6, .76, 1.0, { h: .7 }); across(x - .5, x + .5, 5, (px, i) => S.book(px, .76, 1.55, { w: .2, h: .045, d: .15, color: ['#e63946', '#2a9d8f', '#457b9d', '#e9c46a', '#9b5de5'][i], lean: 0 })); }
    }
  }
  return S.finish(parent);
}

// The market's window from outside and the fruit crates by its door.
export function stockMarketFront(shelf, group, place) {
  const [w, d] = place.size;
  const S = shelf.stock(91);
  const front = d / 2;
  S.glowBox(0, 1.05, front + .075, w - .6, 1.34, .012, '#fff', { cell: 'shopwindow' });
  const heap = (maker, step = .1) => (cx, cy, cz) => { for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) maker(cx - .15 + c * step, cy, cz + .08 - r * step); for (let c = 0; c < 3; c++) maker(cx - .1 + c * step, cy + .055, cz); };
  S.crate(1.55, 0, front + .9, .5, .38, heap((x, y, z) => S.apple(x, y, z, S.pick(['#d6364a', '#c42a3a', '#7cc04a']))), { h: .22 });
  S.crate(2.05, 0, front + .9, .5, .38, heap((x, y, z) => S.orange(x, y, z)), { h: .22 });
  S.crate(1.8, 0, front + 1.34, .5, .38, (cx, cy, cz) => { for (let k = 0; k < 4; k++) S.banana(cx - .02 + (k % 2) * .03, cy - .005 + k * .033, cz + .07 - k * .03, { rz: (k - 1.5) * .09 }); }, { h: .22 });
  S.crate(-1.2, 0, front + 1.5, .5, .38, heap((x, y, z) => S.lemon(x, y, z)), { h: .22 });
  const g = S.finish(group);
  g.position.set(0, 0, 0);
  return g;
}

// A row of fruit and veg crates under an awning, for market stalls and food halls in Rocky's city.
export function stockStall(shelf, parent, xs, z, seed = 5) {
  const S = shelf.stock(seed);
  const heap = maker => (cx, cy, cz) => { for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) maker(cx - .15 + c * .1, cy, cz + .08 - r * .1); for (let c = 0; c < 3; c++) maker(cx - .1 + c * .1, cy + .055, cz); };
  const makers = [
    (x, y, zz) => S.apple(x, y, zz, S.pick(['#d6364a', '#c42a3a', '#7cc04a'])),
    (x, y, zz) => S.orange(x, y, zz),
    (x, y, zz) => S.tomato(x, y, zz),
    (x, y, zz) => S.lemon(x, y, zz)
  ];
  xs.forEach((x, i) => S.crate(x, 0, z, .5, .38, heap(makers[i % makers.length]), { h: .22 }));
  return S.finish(parent);
}
// A window of book spines for libraries and bookshops.
export function stockBookWindows(shelf, parent, spots, seed = 3) {
  const S = shelf.stock(seed);
  for (const [x, y, z, w, h] of spots) S.glowBox(x, y, z, w, h, .03, '#fff', { cell: 'bookcase' });
  return S.finish(parent);
}
