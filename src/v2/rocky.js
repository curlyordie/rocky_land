import * as THREE from 'three';
import { makeShaper } from './geo.js';

// Rocky, redrawn as an actual rock: a chunky, softly faceted boulder of warm grey stone, speckled and cracked,
// with a cap of moss and a tiny sprout on top. Big glossy eyes, blush cheeks and a small smile are set into a
// flat "face plate"; stubby pebble arms and feet; the knitted scarf stays, wrapped round his waist.
// The boulder is a smooth-min of a few planes (so it reads as cut stone with rounded edges), not a stack of
// primitives. He keeps the old rig interface (model, height, arms[left, right], animate, dispose), so the game
// drives him exactly as before.

export const ROCKY_HEIGHT = 1.3;
const palette = {
  stone: '#aaa59e', stoneDeep: '#7d7a86', stoneWarm: '#c3b8a8', moss: '#7aa653', mossDeep: '#4f7d3b', mossLight: '#a6c86a',
  lichen: '#cfd59a', blush: '#f2948f', scarf: '#22a04e', scarfDeep: '#167a38', eye: '#1c1520', line: '#4a3038', foot: '#938c8e'
};
const CENTER = [0, .6, 0], RADII = [.52, .6, .48];
// Cut planes of the boulder in its unit space: [nx, ny, nz, offset]. The broad front plate carries the face.
const PLANES = [
  [0, .1, 1, .86], [-.62, .45, .65, .83], [.6, .5, .62, .82], [0, 1, .05, .81], [-.65, .8, -.1, .83], [.7, .75, 0, .82], [0, .75, -.65, .83],
  [0, 0, -1, .83], [-.75, 0, -.65, .82], [.7, .1, -.7, .83], [-1, .05, .1, .83], [1, 0, .08, .82], [0, -1, .05, .73], [-.55, -.75, .2, .79], [.6, -.7, -.1, .79], [0, -.65, .75, .81]
].map(([x, y, z, o]) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l, o]; });

function radial(d) {
  // Smooth minimum of every plane's distance along this direction (and of the bounding ball).
  const k = 38; let sum = Math.exp(-k * 1.04);
  for (const [nx, ny, nz, o] of PLANES) {
    const dot = d.x * nx + d.y * ny + d.z * nz;
    if (dot > .05) sum += Math.exp(-k * (o / dot));
  }
  let r = -Math.log(sum) / k;
  // Weathering: slow swell plus finer chips.
  r *= 1 + .022 * Math.sin(d.x * 5.1 + d.y * 3.3 + 1.2) + .018 * Math.sin(d.y * 7.7 - d.z * 4.1 + .4) + .008 * Math.sin(d.x * 19 + d.z * 17 + d.y * 13);
  return r;
}
// Which cut plane owns this direction (for painting each facet a slightly different stone tone).
function facetOf(d) {
  let best = -1, bestV = 1.04;
  PLANES.forEach(([nx, ny, nz, o], i) => { const dot = d.x * nx + d.y * ny + d.z * nz; if (dot > .05 && o / dot < bestV) { bestV = o / dot; best = i; } });
  return best;
}
const inside = (x, y, z) => {
  const qx = (x - CENTER[0]) / RADII[0], qy = (y - CENTER[1]) / RADII[1], qz = (z - CENTER[2]) / RADII[2];
  const len = Math.hypot(qx, qy, qz) || 1e-6;
  return len < radial({ x: qx / len, y: qy / len, z: qz / len });
};
function march(origin, dir, far = 1.2) {
  let lo = 0, hi = far; // lo is inside, hi is outside
  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) / 2;
    (inside(origin[0] + dir[0] * mid, origin[1] + dir[1] * mid, origin[2] + dir[2] * mid) ? (lo = mid) : (hi = mid));
  }
  return (lo + hi) / 2;
}
// Where the boulder's front surface is at (x, y), and its outward normal.
function front(x, y) {
  const z = march([x, y, 0], [0, 0, 1]);
  const e = .01;
  const zx = march([x + e, y, 0], [0, 0, 1]) - march([x - e, y, 0], [0, 0, 1]);
  const zy = march([x, y + e, 0], [0, 0, 1]) - march([x, y - e, 0], [0, 0, 1]);
  const n = new THREE.Vector3(-zx / (2 * e), -zy / (2 * e), 1).normalize();
  return { p: new THREE.Vector3(x, y, z), n };
}
const lerpV = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
const vnoise = (x, y, z) => {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  let r = 0;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++)
    r += hash3(xi + i, yi + j, zi + k) * (i ? u : 1 - u) * (j ? v : 1 - v) * (k ? w : 1 - w);
  return r;
};

function colorize(geo, colorAt) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const out = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i); n.fromBufferAttribute(nor, i);
    colorAt(p, n, c);
    out[i * 3] = c.r; out[i * 3 + 1] = c.g; out[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return geo;
}
// Average normals of vertices that share a position (the sphere's UV seam), so no seam shows in the stone.
function weld(geo) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, map = new Map();
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
    (map.get(key) ?? map.set(key, []).get(key)).push(i);
  }
  const v = new THREE.Vector3();
  for (const ids of map.values()) {
    if (ids.length < 2) continue;
    v.set(0, 0, 0);
    for (const i of ids) v.add(new THREE.Vector3().fromBufferAttribute(nor, i));
    v.normalize();
    for (const i of ids) nor.setXYZ(i, v.x, v.y, v.z);
  }
  return geo;
}
// A small lumpy pebble (feet, hands, moss clumps).
function pebble(sx, sy, sz, seed, detail = 2, chip = .16) {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const k = 1 + chip * (vnoise(v.x * 2.2 + seed, v.y * 2.2, v.z * 2.2) - .5);
    pos.setXYZ(i, v.x * k * sx, v.y * k * sy, v.z * k * sz);
  }
  geo.deleteAttribute('uv');
  geo.computeVertexNormals();
  return weld(geo);
}

export function makeRocky({ painter, own }) {
  const shaper = makeShaper(31);
  const geos = [];
  const keep = g => { geos.push(g); return g; };
  const c = hex => new THREE.Color(hex);
  const stoneMaps = painter.paint('pebble');
  const stoneMap = stoneMaps.map.clone(); stoneMap.repeat.set(3, 2); stoneMap.needsUpdate = true;
  const stoneN = stoneMaps.normalMap.clone(); stoneN.repeat.set(3, 2); stoneN.needsUpdate = true;
  const mossMaps = painter.paint('foliage');
  const mossMap = mossMaps.map.clone(); mossMap.repeat.set(2, 2); mossMap.needsUpdate = true;
  const knitMaps = painter.paint('knit');
  const knit = knitMaps.map.clone(); knit.repeat.set(6, 1.5); knit.needsUpdate = true;
  const knitN = knitMaps.normalMap.clone(); knitN.repeat.set(6, 1.5); knitN.needsUpdate = true;
  const mats = {
    stone: own(new THREE.MeshStandardMaterial({ map: stoneMap, normalMap: stoneN, normalScale: new THREE.Vector2(.9, .9), vertexColors: true, roughness: .88, metalness: 0 })),
    moss: own(new THREE.MeshStandardMaterial({ map: mossMap, vertexColors: true, roughness: 1, metalness: 0 })),
    knit: own(new THREE.MeshPhysicalMaterial({ map: knit, normalMap: knitN, normalScale: new THREE.Vector2(1.1, 1.1), vertexColors: true, roughness: .95, sheen: .6, sheenColor: new THREE.Color('#e6f5dc') })),
    eye: own(new THREE.MeshPhysicalMaterial({ color: palette.eye, roughness: .1, clearcoat: 1, clearcoatRoughness: .04 })),
    shine: own(new THREE.MeshBasicMaterial({ color: '#ffffff' })),
    line: own(new THREE.MeshStandardMaterial({ color: palette.line, roughness: .7 }))
  };
  const tint = (geo, hex, shade = 0) => colorize(geo, (p, n, out) => out.set(hex).multiplyScalar(1 - shade * Math.max(0, -n.y)));

  // ---- The boulder. ----------------------------------------------------------------------------------
  const blushSpots = [[-.3, .55], [.3, .55]];
  const body = keep(new THREE.SphereGeometry(1, 96, 64));
  {
    const pos = body.attributes.position, d = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      d.fromBufferAttribute(pos, i).normalize();
      const k = radial(d);
      pos.setXYZ(i, CENTER[0] + d.x * k * RADII[0], CENTER[1] + d.y * k * RADII[1], CENTER[2] + d.z * k * RADII[2]);
    }
    body.computeVertexNormals();
    weld(body);
    const stone = c(palette.stone), deep = c(palette.stoneDeep), warm = c(palette.stoneWarm), moss = c(palette.moss), mossDeep = c(palette.mossDeep), lichen = c(palette.lichen), blush = c(palette.blush), tmp = new THREE.Color();
    colorize(body, (p, n, out) => {
      const m = vnoise(p.x * 5 + 3, p.y * 5, p.z * 5) * .6 + vnoise(p.x * 13, p.y * 13 + 7, p.z * 13) * .4;
      // Cool, shaded stone low down and on the back; warm, sunned stone up top; faint horizontal strata.
      const fd = new THREE.Vector3((p.x - CENTER[0]) / RADII[0], (p.y - CENTER[1]) / RADII[1], (p.z - CENTER[2]) / RADII[2]).normalize();
      const fi = facetOf(fd), fv = fi < 0 ? .5 : hash3(fi * 1.7, 3.1, fi * .37);
      out.copy(stone).lerp(deep, Math.max(0, .55 - p.y) * .55 + Math.max(0, -n.z) * .12 + (m - .5) * .35);
      out.lerp(warm, smooth(.5, 1, n.y) * .35 * m + (Math.sin(p.y * 38 + m * 5) * .5 + .5) * .06);
      // Pale lichen freckles on the shoulders.
      const l = vnoise(p.x * 11 + 9, p.y * 11, p.z * 11 + 4);
      out.lerp(lichen, smooth(.74, .86, l) * smooth(-.1, .5, n.y) * .55);
      // A mossy cap: thick on top, ragged at the edge.
      const edge = .66 + (vnoise(p.x * 9, p.y * 9, p.z * 9) - .5) * .5 - (p.z > .1 ? .12 : 0);
      const cap = smooth(edge, edge + .12, n.y);
      tmp.copy(moss).lerp(mossDeep, (1 - m) * .6);
      out.lerp(tmp, cap);
      out.multiplyScalar(.9 + fv * .2 + (fi === 0 ? .03 : 0));
      // Blush cheeks.
      if (n.z > .35) for (const [bx, by] of blushSpots) out.lerp(blush, Math.exp(-(((p.x - bx) / .09) ** 2 + ((p.y - by) / .065) ** 2)) * .72);
    });
  }

  // ---- Moss clumps and a sprout on top. ---------------------------------------------------------------
  const topY = (x, z) => { let lo = .5, hi = 1.4; for (let i = 0; i < 26; i++) { const mid = (lo + hi) / 2; inside(x, mid, z) ? (lo = mid) : (hi = mid); } return lo; };
  const mossGeos = [];
  {
    const clumps = [[-.12, -.04, .13, .075], [.1, .08, .12, .07], [.02, -.17, .1, .06], [-.22, .1, .09, .055], [.2, -.1, .08, .05], [-.02, .17, .08, .05], [.28, .03, .06, .04]];
    const parts = clumps.map(([x, z, r, h], i) => {
      const g = pebble(r, h, r, i * 3.7, 2, .35);
      const y = topY(x, z) - h * .25;
      g.translate(x, y, z);
      return tint(g, i % 3 === 0 ? palette.mossLight : i % 3 === 1 ? palette.moss : palette.mossDeep, .1);
    });
    const sproutY = topY(.03, .0) - .01;
    const stem = shaper.tube([[0, 0, 0], [.004, .05, 0], [.012, .1, .004], [.03, .14, .006]], t => .012 * (1 - t * .5), 6, 8);
    stem.translate(.03, sproutY, 0);
    parts.push(tint(stem, palette.mossDeep));
    for (const side of [-1, 1]) {
      const leaf = new THREE.SphereGeometry(1, 12, 8);
      const pos = leaf.attributes.position;
      for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); pos.setXYZ(i, x * .065 + .065, y * .012 * (1 - Math.abs(x) * .2), z * .032 * (1 - Math.max(0, x) * .55)); }
      leaf.computeVertexNormals();
      leaf.rotateZ(side * .55 + (side > 0 ? 0 : Math.PI)); leaf.rotateY(side * .35);
      leaf.translate(.058, sproutY + .14, .008);
      parts.push(tint(leaf, side > 0 ? palette.mossLight : palette.moss));
    }
    for (const p of parts) mossGeos.push(keep(p.index ? p.toNonIndexed() : p));
  }

  // ---- Face: set into the front plate. ----------------------------------------------------------------
  const eyeGeo = keep(new THREE.SphereGeometry(1, 24, 18));
  const shineBig = keep(new THREE.SphereGeometry(1, 10, 8));
  const eyeAt = [-.2, .71], eyeAtR = [.2, .71];
  const faceFrame = (x, y) => { const f = front(x, y); const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), f.n); return { ...f, q }; };
  const mouthPoints = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8 * 2 - 1, x = t * .085, y = .53 + .028 * t * t - .012;
    const f = front(x, y);
    mouthPoints.push([f.p.x, f.p.y, f.p.z + .004]);
  }
  const mouth = keep(shaper.tube(mouthPoints, t => .0085 * (1 - Math.abs(t * 2 - 1) ** 3 * .45), 6, 24));
  const browLine = side => {
    const pts = [];
    for (let i = 0; i <= 4; i++) { const t = i / 4, x = side * (.2 + (t - .5) * .13), y = .86 + Math.sin(t * Math.PI) * .016; const f = front(x, y); pts.push([f.p.x, f.p.y, f.p.z + .004]); }
    return keep(shaper.tube(pts, () => .0065, 5, 10));
  };

  // ---- Limbs. ------------------------------------------------------------------------------------------
  const hand = side => keep(tint(pebble(.082, .105, .088, side * 5.5 + 2, 2, .3), '#9d9891', .2));
  const footG = side => keep(colorize(pebble(.135, .085, .17, side * 3.1 + 11, 2, .26), (p, n, out) => out.set(palette.foot).multiplyScalar(.82 + .22 * smooth(-.4, .8, n.y))));

  // ---- Scarf: a knitted loop round his middle with a tail down the front. ------------------------------
  const scarfY = .385;
  const ringR = a => { const dx = Math.sin(a), dz = Math.cos(a); return march([0, scarfY, 0], [dx, 0, dz]); };
  const loop = [];
  for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2, r = ringR(a) + .018; loop.push([Math.sin(a) * r, scarfY + Math.cos(a) * .006, Math.cos(a) * r]); }
  const scarfRing = keep(tint(shaper.tube(loop, () => .047, 12, 80, false, true), palette.scarf, .25));
  const tailPts = [];
  for (let i = 0; i <= 5; i++) {
    const y = scarfY + .02 - i * .045, x = .16 + i * .012;
    tailPts.push([x, y, march([x, y, 0], [0, 0, 1]) + .035]);
  }
  const scarfTail = keep(tint(shaper.tube(tailPts, t => .052 - .01 * t, 10, 14), palette.scarfDeep, .2));
  const fringe = keep(tint(shaper.tube([[0, 0, 0], [0, -.035, .004], [0, -.06, 0]], () => .009, 5, 4), palette.scarf));
  const tailEnd = tailPts[tailPts.length - 1];

  function createRig() {
    const model = new THREE.Group();
    model.name = 'RockyV2';
    const torso = new THREE.Group(); // bobs and sways while walking
    model.add(torso);
    const mesh = (geo, mat, parent, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
    mesh(body, mats.stone, torso);
    for (const g of mossGeos) mesh(g, mats.moss, torso);
    // The face rides in its own group so it can nod a hair, pivoting at the face itself.
    const headGroup = new THREE.Group();
    headGroup.position.set(0, .64, .3);
    torso.add(headGroup);
    const eyes = [];
    for (const [x, y] of [eyeAt, eyeAtR]) {
      const f = faceFrame(x, y);
      const eye = mesh(eyeGeo, mats.eye, headGroup, f.p.x, f.p.y - .64, f.p.z - .3 - .012);
      eye.quaternion.copy(f.q); eye.scale.set(.068, .09, .034);
      eye.userData.blinkScale = eye.scale.clone();
      const big = mesh(shineBig, mats.shine, eye, .3, .36, .86); big.scale.set(.3, .27, .12); big.castShadow = false;
      const small = mesh(shineBig, mats.shine, eye, -.34, -.38, .9); small.scale.set(.14, .12, .08); small.castShadow = false;
      eyes.push(eye);
    }
    mesh(mouth, mats.line, headGroup, 0, -.64, -.3);
    mesh(browLine(-1), mats.line, headGroup, 0, -.64, -.3);
    mesh(browLine(1), mats.line, headGroup, 0, -.64, -.3);
    // Scarf.
    mesh(scarfRing, mats.knit, torso);
    mesh(scarfTail, mats.knit, torso);
    for (const dx of [-.025, 0, .025]) mesh(fringe, mats.knit, torso, tailEnd[0] + dx, tailEnd[1] - .01, tailEnd[2] - .005);
    // Arms hang from shoulder pivots so the game can lift them (negative x rotation raises an arm forward).
    const arms = [-1, 1].map(side => {
      const pivot = new THREE.Group();
      pivot.name = side < 0 ? 'LeftArm' : 'RightArm';
      pivot.position.set(side * .4, .58, .04);
      torso.add(pivot);
      mesh(hand(side), mats.stone, pivot, side * .09, -.1, .02);
      return pivot;
    });
    const feet = [-1, 1].map(side => mesh(footG(side), mats.stone, model, side * .2, .08, .06));

    let walk = 0, phase = 0, idle = Math.random() * 10, blink = 2 + Math.random() * 3;
    return {
      model, height: ROCKY_HEIGHT, arms,
      animate(dt, moving, reduced) {
        walk = reduced ? 0 : THREE.MathUtils.damp(walk, moving ? 1 : 0, 10, dt);
        if (!reduced) { phase += dt * 9.5 * Math.max(.2, walk); idle += dt; }
        const s = Math.sin(phase), breathe = reduced ? 0 : Math.sin(idle * 2.1);
        // A rock waddles: a heavier rock-and-roll with a little squash on each step.
        torso.position.y = Math.abs(s) * .04 * walk + breathe * .004;
        torso.rotation.z = s * .07 * walk;
        torso.rotation.x = .04 * walk;
        torso.scale.set(1 - breathe * .006 + Math.abs(s) * .012 * walk, 1 + breathe * .008 - Math.abs(s) * .02 * walk, 1 - breathe * .006 + Math.abs(s) * .012 * walk);
        headGroup.rotation.z = reduced ? 0 : Math.sin(idle * .7) * .025 * (1 - walk);
        headGroup.rotation.x = reduced ? 0 : Math.sin(idle * .5 + 1) * .015;
        feet.forEach((f, i) => {
          const k = i ? -s : s;
          f.position.z = .06 + k * .1 * walk;
          f.position.y = .08 + Math.max(0, k) * .06 * walk;
          f.rotation.x = -k * .25 * walk;
        });
        arms.forEach((a, i) => { a.rotation.set((i ? s : -s) * .5 * walk, 0, (i ? 1 : -1) * (.1 + .03 * breathe)); });
        blink -= dt;
        const closed = !reduced && blink < .12;
        if (blink < 0) blink = 2.5 + Math.random() * 3.5;
        for (const e of eyes) e.scale.y = e.userData.blinkScale.y * (closed ? .15 : 1);
      },
      dispose() {}
    };
  }
  return { createRig, dispose() { for (const g of geos) g.dispose(); } };
}
