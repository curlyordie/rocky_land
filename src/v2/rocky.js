import * as THREE from 'three';
import { makeShaper } from './geo.js';

// Rocky, redrawn for the storybook look: a small, round-cheeked, stone-grey critter in an orange knitted scarf.
// Sculpted from deformed surfaces (no stacked primitives): a pear-shaped body, a head with puffed cheeks and a
// soft muzzle, cupped ears, tapered arms with paws, slipper feet and a tuft on top. Painted fur with a soft sheen.
// He keeps the same rig interface as the old model (model, height, arms[left, right], animate, dispose), so the
// game drives him exactly as before.

export const ROCKY_HEIGHT = 1.32;
const palette = { fur: '#a9a6c4', furDeep: '#8a87a8', cream: '#f2e4c8', ear: '#eab3ab', blush: '#f09a92', scarf: '#e8683f', scarfDeep: '#c24e2c', eye: '#1c1520', nose: '#3a2630' };
const gauss = (d, [x, y, z], w) => Math.exp(-((d.x - x) ** 2 + (d.y - y) ** 2 + (d.z - z) ** 2) / w);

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

export function makeRocky({ painter, own }) {
  const shaper = makeShaper(31);
  const geos = [];
  const keep = g => { geos.push(g); return g; };
  const furMaps = painter.paint('fur');
  const fur = furMaps.map.clone(); fur.repeat.set(3, 3); fur.needsUpdate = true;
  const furN = furMaps.normalMap.clone(); furN.repeat.set(3, 3); furN.needsUpdate = true;
  const knitMaps = painter.paint('knit');
  const knit = knitMaps.map.clone(); knit.repeat.set(6, 1.5); knit.needsUpdate = true;
  const knitN = knitMaps.normalMap.clone(); knitN.repeat.set(6, 1.5); knitN.needsUpdate = true;
  const mats = {
    fur: own(new THREE.MeshPhysicalMaterial({ map: fur, normalMap: furN, normalScale: new THREE.Vector2(.6, .6), vertexColors: true, roughness: .92, sheen: 1, sheenRoughness: .55, sheenColor: new THREE.Color('#fff1dc') })),
    knit: own(new THREE.MeshPhysicalMaterial({ map: knit, normalMap: knitN, normalScale: new THREE.Vector2(1.1, 1.1), vertexColors: true, roughness: .95, sheen: .6, sheenColor: new THREE.Color('#ffd0b0') })),
    eye: own(new THREE.MeshPhysicalMaterial({ color: palette.eye, roughness: .12, clearcoat: 1, clearcoatRoughness: .05 })),
    nose: own(new THREE.MeshPhysicalMaterial({ color: palette.nose, roughness: .3, clearcoat: .6 })),
    shine: own(new THREE.MeshBasicMaterial({ color: '#ffffff' })),
    line: own(new THREE.MeshStandardMaterial({ color: '#3b2a33', roughness: .8 }))
  };
  const c = hex => new THREE.Color(hex);

  // ---- Head: a sphere sculpted into cheeks, muzzle and a tucked chin. --------------------------
  const headR = [.36, .315, .33];
  const headShape = d => 1 + .11 * gauss(d, [.66, -.36, .52], .12) + .11 * gauss(d, [-.66, -.36, .52], .12)
    + .24 * gauss(d, [0, -.3, .95], .05) + .06 * gauss(d, [0, -.4, .9], .15) - .06 * gauss(d, [0, 1, 0], .3) - .05 * gauss(d, [0, -1, 0], .3) + .03 * gauss(d, [0, .3, -.95], .3);
  const headPoint = (dir, lift = 0) => {
    const d = new THREE.Vector3(...dir).normalize();
    const k = headShape(d) + lift;
    return new THREE.Vector3(d.x * k * headR[0], d.y * k * headR[1], d.z * k * headR[2]);
  };
  const head = keep(new THREE.SphereGeometry(1, 52, 36));
  {
    const pos = head.attributes.position, d = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      d.fromBufferAttribute(pos, i).normalize();
      const k = headShape(d);
      pos.setXYZ(i, d.x * k * headR[0], d.y * k * headR[1], d.z * k * headR[2]);
    }
    head.computeVertexNormals();
    const furC = c(palette.fur), deep = c(palette.furDeep), cream = c(palette.cream), blush = c(palette.blush);
    colorize(head, (p, n, out) => {
      const d = p.clone().divide(new THREE.Vector3(...headR)).normalize();
      out.copy(furC).lerp(deep, Math.max(0, d.y) * .35 + Math.max(0, -d.z) * .2);
      out.lerp(cream, Math.min(1, gauss(d, [0, -.36, .92], .085) * 2.2));
      out.lerp(blush, gauss(d, [.6, -.25, .62], .02) * .55 + gauss(d, [-.6, -.25, .62], .02) * .55);
    });
  }
  // ---- Body: a pear-shaped turned profile with a little belly. ----------------------------------
  const body = keep(shaper.lathe([[0, .1], [.15, .105], [.23, .16], [.272, .26], [.27, .37], [.252, .47], [.218, .57], [.172, .65], [.12, .71], [0, .73]], 34));
  {
    const pos = body.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i); let z = pos.getZ(i) * .9;
      if (z > 0) z += .035 * Math.exp(-(((y - .33) / .13) ** 2)) * (z / .25);
      pos.setXYZ(i, x, y, z);
    }
    body.computeVertexNormals();
    const furC = c(palette.fur), deep = c(palette.furDeep), cream = c(palette.cream);
    colorize(body, (p, n, out) => {
      out.copy(furC).lerp(deep, Math.max(0, .25 - p.y) * 1.4 + Math.max(0, -n.z) * .12);
      const belly = Math.exp(-((p.x / .15) ** 2) - (((p.y - .36) / .17) ** 2)) * Math.max(0, n.z);
      out.lerp(cream, Math.min(1, belly * 1.5));
    });
  }
  const tint = (geo, hex, shade = 0) => colorize(geo, (p, n, out) => out.set(hex).multiplyScalar(1 - shade * Math.max(0, -n.y)));
  // ---- Ears: cupped, with a warm inside. ---------------------------------------------------------
  const ear = keep(new THREE.SphereGeometry(1, 20, 14));
  {
    const pos = ear.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (z > 0) z *= .25 - .2 * (1 - Math.hypot(x, y));
      pos.setXYZ(i, x * .105, y * .115 + (y > 0 ? y * y * .02 : 0), z * .05);
    }
    ear.computeVertexNormals();
    const furC = c(palette.fur), inner = c(palette.ear);
    colorize(ear, (p, n, out) => out.copy(furC).lerp(inner, n.z > .2 && Math.hypot(p.x / .105, p.y / .115) < .72 ? .85 : 0));
  }
  // ---- Arms with paws, feet, tail, tuft. ---------------------------------------------------------
  const arm = side => keep(tint(shaper.tube([[-side * .07, .05, -.01], [0, 0, 0], [side * .03, -.11, .02], [side * .04, -.22, .045]], t => .08 - .02 * t, 14, 14), palette.fur, .15));
  const paw = keep(tint(new THREE.SphereGeometry(1, 16, 12).scale(.068, .062, .074), palette.cream, .12));
  const foot = keep(new THREE.SphereGeometry(1, 22, 14));
  {
    const pos = foot.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (y < 0) y *= .35;
      pos.setXYZ(i, x * .105, y * .075, z * .145 + (z > 0 ? .03 : 0));
    }
    foot.computeVertexNormals();
    colorize(foot, (p, n, out) => out.set(palette.furDeep).lerp(c(palette.cream), n.y < -.6 ? .7 : 0));
  }
  const tail = keep(tint(new THREE.SphereGeometry(1, 14, 10).scale(.075, .07, .065), palette.fur));
  const tuft = keep(new THREE.BufferGeometry());
  {
    const parts = [[-.035, -.01, -.5], [0, .01, 0], [.04, -.01, .5]].map(([x, z, lean]) =>
      shaper.tube([[x, -.02, z], [x + lean * .03, .035, z + .02], [x + lean * .06, .06, z + .045], [x + lean * .07, .055, z + .07]], t => .03 * (1 - t) ** .8 + .006, 9, 10));
    const merged = parts.reduce((acc, g) => acc ? mergeTwo(acc, g) : g, null);
    tuft.copy(merged);
    tint(tuft, palette.fur);
  }
  // ---- Face: eyes with a catchlight, a soft nose, a little mouth and brows. ------------------------
  const eye = keep(new THREE.SphereGeometry(1, 20, 14).scale(.043, .058, .028));
  const shine = keep(new THREE.SphereGeometry(1, 8, 6).scale(.013, .015, .008));
  const nose = keep(new THREE.SphereGeometry(1, 18, 12));
  {
    const pos = nose.attributes.position;
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); pos.setXYZ(i, x * .05 * (1 - Math.max(0, -y) * .35), y * .032, z * .034); }
    nose.computeVertexNormals();
  }
  const mouth = keep(shaper.tube([[-.036, .008, -.004], [-.016, -.008, .002], [0, -.002, .004], [.016, -.008, .002], [.036, .008, -.004]], () => .0058, 6, 20));
  const brow = keep(shaper.tube([[-.035, -.004, 0], [0, .008, .004], [.035, -.004, 0]], () => .009, 6, 8));
  // ---- Scarf: a knitted loop round the neck with a tail hanging down the front. --------------------
  const loop = [];
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; loop.push([Math.sin(a) * .2, .69 + Math.cos(a) * .012 + (Math.cos(a) > 0 ? .0 : .02), Math.cos(a) * .185]); }
  const scarfRing = keep(tint(shaper.tube(loop, () => .056, 12, 48, false, true), palette.scarf, .25));
  const scarfTail = keep(tint(shaper.tube([[.1, .67, .15], [.14, .6, .21], [.15, .5, .235], [.14, .41, .235]], t => .05 - .008 * t, 10, 12), palette.scarfDeep, .2));
  const fringe = keep(tint(shaper.tube([[0, 0, 0], [0, -.035, .004], [0, -.06, 0]], () => .009, 5, 4), palette.scarf));

  function mergeTwo(a, b) {
    const ai = a.index ? a.toNonIndexed() : a, bi = b.index ? b.toNonIndexed() : b;
    const out = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) {
      const A = ai.attributes[name], B = bi.attributes[name];
      const arr = new Float32Array(A.array.length + B.array.length);
      arr.set(A.array); arr.set(B.array, A.array.length);
      out.setAttribute(name, new THREE.BufferAttribute(arr, A.itemSize));
    }
    return out;
  }

  function createRig() {
    const model = new THREE.Group();
    model.name = 'RockyV2';
    const torso = new THREE.Group(); // bobs and sways while walking
    model.add(torso);
    const mesh = (geo, mat, parent, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
    mesh(body, mats.fur, torso);
    mesh(tail, mats.fur, torso, 0, .22, -.24);
    const headGroup = new THREE.Group();
    headGroup.position.set(0, .96, 0);
    torso.add(headGroup);
    mesh(head, mats.fur, headGroup);
    for (const side of [-1, 1]) {
      const e = mesh(ear, mats.fur, headGroup, side * .25, .2, -.03);
      e.rotation.set(-.15, side * -.35, side * -.42);
      const at = headPoint([side * .37, .06, .93], -.012);
      const ball = mesh(eye, mats.eye, headGroup, at.x, at.y, at.z);
      ball.rotation.y = side * .32;
      mesh(shine, mats.shine, ball, side * .012 * 0 + .014, .022, .022).castShadow = false;
      const b = headPoint([side * .37, .34, .87], .004);
      const br = mesh(brow, mats.line, headGroup, b.x, b.y, b.z);
      br.rotation.set(-.2, side * .35, side * -.12);
    }
    const n = headPoint([0, -.24, 1], .005);
    mesh(nose, mats.nose, headGroup, n.x, n.y, n.z);
    const m = headPoint([0, -.47, .9], .002);
    mesh(mouth, mats.line, headGroup, m.x, m.y, m.z).rotation.x = -.35;
    // Scarf.
    mesh(scarfRing, mats.knit, torso);
    mesh(scarfTail, mats.knit, torso);
    for (const dx of [-.025, 0, .025]) mesh(fringe, mats.knit, torso, .14 + dx, .385, .236);
    // Arms hang from shoulder pivots so the game can lift them (negative x rotation raises an arm forward).
    const arms = [-1, 1].map(side => {
      const pivot = new THREE.Group();
      pivot.name = side < 0 ? 'LeftArm' : 'RightArm';
      pivot.position.set(side * .225, .6, .01);
      torso.add(pivot);
      mesh(arm(side), mats.fur, pivot);
      mesh(paw, mats.fur, pivot, side * .04, -.235, .05);
      return pivot;
    });
    const feet = [-1, 1].map(side => mesh(foot, mats.fur, model, side * .125, .07, .03));
    const eyes = [];
    headGroup.traverse(o => { if (o.geometry === eye) eyes.push(o); });

    let walk = 0, phase = 0, idle = Math.random() * 10, blink = 2 + Math.random() * 3, twitch = 4;
    return {
      model, height: ROCKY_HEIGHT, arms,
      animate(dt, moving, reduced) {
        walk = reduced ? 0 : THREE.MathUtils.damp(walk, moving ? 1 : 0, 10, dt);
        if (!reduced) { phase += dt * 9.5 * Math.max(.2, walk); idle += dt; }
        const s = Math.sin(phase), breathe = reduced ? 0 : Math.sin(idle * 2.1);
        torso.position.y = Math.abs(s) * .03 * walk + breathe * .004;
        torso.rotation.z = s * .045 * walk;
        torso.rotation.x = .05 * walk;
        torso.scale.set(1 - breathe * .006, 1 + breathe * .008, 1 - breathe * .006);
        headGroup.rotation.z = reduced ? 0 : Math.sin(idle * .7) * .04 * (1 - walk) - s * .03 * walk;
        headGroup.rotation.x = reduced ? 0 : Math.sin(idle * .5 + 1) * .03;
        feet.forEach((f, i) => {
          const k = i ? -s : s;
          f.position.z = .03 + k * .1 * walk;
          f.position.y = .07 + Math.max(0, k) * .05 * walk;
          f.rotation.x = -k * .25 * walk;
        });
        arms.forEach((a, i) => { a.rotation.set((i ? s : -s) * .5 * walk, 0, (i ? 1 : -1) * (.08 + .03 * breathe)); });
        // Blinks, and now and then an ear twitch.
        blink -= dt;
        const closed = !reduced && blink < .12;
        if (blink < 0) blink = 2.5 + Math.random() * 3.5;
        for (const e of eyes) e.scale.y = closed ? .15 : 1;
        twitch -= dt;
      },
      dispose() {}
    };
  }
  return { createRig, dispose() { for (const g of geos) g.dispose(); } };
}
