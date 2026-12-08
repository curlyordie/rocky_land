import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seeded } from './paint.js';

// Storybook greenery: trees with bent trunks and lumpy painted canopies fringed with leaf cards, round shrubs,
// clipped hedges, palms with drooping fronds. Every plant is an instance of a few prebuilt shapes, grouped in
// map cells so the camera and the sun's shadow only draw the cells they can see. Leaves sway a little in the wind.

const ni = g => g.index ? g.toNonIndexed() : g;
const greens = ['#6f9a4a', '#84a64e', '#5c8a4c', '#97b25a', '#4f7d4a'];
const blossom = '#e9a7bc';

export function makeVegetation({ shaper, mats, own, mapBounds, tier }) {
  const low = tier === 'low';
  const wind = { value: 0 };
  // Gentle sway, stronger towards the top of each plant. Instanced, so each tree moves on its own phase.
  const sway = m => {
    m.onBeforeCompile = shader => {
      shader.uniforms.uWind = wind;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
            vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          #else
            vec3 ip = vec3(0.0);
          #endif
          float bend = max(position.y - .6, 0.0);
          transformed.x += sin(uWind * 1.3 + ip.x * .35 + ip.z * .21) * .035 * bend;
          transformed.z += cos(uWind * 1.05 + ip.x * .18 - ip.z * .3) * .025 * bend;`);
    };
    m.customProgramCacheKey = () => 'storybook-sway';
    return m;
  };
  const foliage = sway(mats.foliage().clone()); own(foliage);
  const cards = sway(mats.leafCards().clone()); own(cards);
  const bark = mats.surface('bark', { roughness: .95, normalScale: 1 });

  // ---- Shapes ----------------------------------------------------------------------------------
  const unitColor = geo => shaper.finish(geo, { color: '#ffffff', uv: 'keep', jitter: 0, ao: 0 });
  // A lumpy canopy: several noise-pushed puffs whose normals lean out from the canopy's middle, so light wraps
  // round the whole crown softly instead of picking out each puff.
  function canopy(puffs, centre, detail, rand) {
    const parts = puffs.map(([x, y, z, r]) => {
      const g = shaper.rock(r, detail, .85, rand() * 999);
      g.translate(x, y, z);
      return g;
    });
    const geo = mergeGeometries(parts.map(ni));
    const pos = geo.attributes.position, nor = geo.attributes.normal;
    const n = new THREE.Vector3(), out = new THREE.Vector3();
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      out.fromBufferAttribute(pos, i).sub(centre).normalize();
      n.fromBufferAttribute(nor, i).lerp(out, .65).normalize();
      nor.setXYZ(i, n.x, n.y, n.z);
      // Darker deep inside and underneath, lit on top: painted volume.
      const k = .62 + .38 * (out.y * .5 + .5);
      colors[i * 3] = colors[i * 3 + 1] = colors[i * 3 + 2] = k;
    }
    // Spherical UVs from the centre keep the painted leaves at a steady size.
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      out.fromBufferAttribute(pos, i).sub(centre);
      uv[i * 2] = Math.atan2(out.x, out.z) * 1.1; uv[i * 2 + 1] = out.y * 1.1;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  }
  // Leaf-cluster cards scattered over the canopy's surface, facing outwards, to break up the silhouette.
  function fringe(puffs, centre, count, size, rand) {
    const quads = [];
    const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), q = new THREE.Quaternion();
    for (let i = 0; i < count; i++) {
      const [x, y, z, r] = puffs[Math.floor(rand() * puffs.length)];
      dir.set(rand() - .5, rand() * .9 - .2, rand() - .5).normalize();
      const p = new THREE.Vector3(x, y, z).addScaledVector(dir, r * .92);
      const g = new THREE.PlaneGeometry(size, size);
      const cell = Math.floor(rand() * 4), u0 = (cell % 2) * .5, v0 = Math.floor(cell / 2) * .5;
      const uv = g.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) * .5, v0 + uv.getY(k) * .5);
      q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      g.applyQuaternion(q);
      g.translate(p.x, p.y, p.z);
      const out = p.clone().sub(centre).normalize();
      const nor = g.attributes.normal;
      for (let k = 0; k < nor.count; k++) nor.setXYZ(k, out.x, out.y, out.z);
      const colors = new Float32Array(uv.count * 3).fill(.75 + .25 * (out.y * .5 + .5));
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      quads.push(g);
    }
    return mergeGeometries(quads.map(g => g.index ? g.toNonIndexed() : g));
  }
  function trunk(height, lean, rand, radius = .11, branches = 2) {
    const pts = [[0, -.1, 0], [lean * .2, height * .35, 0], [lean * .6, height * .7, lean * .2], [lean, height, lean * .1]];
    const parts = [shaper.tube(pts, t => radius * (1.25 - .55 * t) * (t < .08 ? 1.3 : 1), low ? 6 : 9, 6)];
    for (let b = 0; b < branches; b++) {
      const a = rand() * Math.PI * 2, from = height * (.55 + rand() * .2);
      const sx = Math.cos(a), sz = Math.sin(a);
      parts.push(shaper.tube([[lean * .5, from, 0], [lean * .5 + sx * .35, from + .3, sz * .35], [lean * .5 + sx * .6, from + .5, sz * .6]], t => radius * .55 * (1 - .6 * t), 6, 4));
    }
    return unitColor(mergeGeometries(parts.map(ni)));
  }
  const shapes = {};
  function buildTree(name, { height, puffs, lean = .1, cardsN, cardSize, detail = 1, seed, radius, branches }) {
    const rand = seeded(seed);
    const top = puffs.reduce((acc, [, y]) => acc + y, 0) / puffs.length;
    const centre = new THREE.Vector3(lean, top, 0);
    const shifted = puffs.map(([x, y, z, r]) => [x + lean, y, z, r]);
    const parts = { trunk: trunk(height, lean, rand, radius, branches), crown: canopy(shifted, centre, detail, rand) };
    if (cardsN && !low) parts.cards = fringe(shifted, centre, cardsN, cardSize, rand);
    else if (cardsN) parts.cards = fringe(shifted, centre, Math.round(cardsN * .5), cardSize, rand);
    shapes[name] = parts;
  }
  buildTree('round', { height: 1.7, seed: 3, cardsN: 34, cardSize: .55, lean: .08,
    puffs: [[0, 2.15, 0, .85], [.55, 2.35, .2, .6], [-.55, 2.3, -.15, .62], [.1, 2.8, -.1, .6], [-.2, 2.0, .5, .5], [.3, 1.95, -.5, .5], [-.1, 2.6, .45, .45]] });
  buildTree('tall', { height: 2.1, seed: 9, cardsN: 30, cardSize: .5, lean: -.06,
    puffs: [[0, 2.3, 0, .62], [.1, 2.85, .05, .58], [-.05, 3.35, -.05, .48], [.32, 2.55, .2, .42], [-.3, 2.6, -.2, .44], [0, 3.75, 0, .32]] });
  buildTree('wide', { height: 1.45, seed: 17, cardsN: 36, cardSize: .6, lean: .14, branches: 3, radius: .13,
    puffs: [[0, 1.95, 0, .78], [.85, 1.85, .1, .62], [-.8, 1.9, -.1, .64], [.3, 2.35, .35, .55], [-.3, 2.3, -.4, .55], [.1, 2.45, -.05, .58]] });
  buildTree('far', { height: 1.6, seed: 23, cardsN: 0, lean: .05, branches: 0,
    puffs: [[0, 2.1, 0, .9], [.5, 2.4, .1, .6], [-.45, 2.35, -.1, .62], [0, 2.85, 0, .55]] });
  // Shrub: a low round bush, mostly crown.
  {
    const rand = seeded(41);
    const puffs = [[0, .42, 0, .42], [.3, .35, .15, .3], [-.28, .36, -.1, .32], [.05, .62, .05, .28]];
    const centre = new THREE.Vector3(0, .4, 0);
    shapes.shrub = { crown: canopy(puffs, centre, 1, rand), cards: fringe(puffs, centre, low ? 8 : 16, .32, rand) };
  }
  // Palm: a curved, ringed trunk and drooping fronds made of leaf strips.
  {
    const rand = seeded(57);
    const pts = [[0, -.1, 0], [.12, 1.2, 0], [.35, 2.4, 0], [.62, 3.3, 0]];
    const t = shaper.tube(pts, s => .13 * (1.2 - .45 * s) * (1 + .08 * Math.sin(s * 60)), 9, 24);
    const fronds = [];
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2 + rand() * .3, droop = .5 + rand() * .4, len = 1.5 + rand() * .4;
      const g = new THREE.PlaneGeometry(len, .5, 8, 1);
      const pos = g.attributes.position;
      for (let k = 0; k < pos.count; k++) {
        const x = pos.getX(k) + len / 2, w = pos.getY(k) * Math.sin(Math.PI * Math.min(1, x / len * 1.05 + .05));
        pos.setXYZ(k, x, -droop * (x / len) ** 2 * 1.2 + Math.abs(w) * .25, w);
      }
      g.computeVertexNormals();
      g.rotateY(a);
      g.translate(.62, 3.32, 0);
      const uv = g.attributes.uv;
      const colors = new Float32Array(uv.count * 3);
      const fc = new THREE.Color();
      for (let k = 0; k < uv.count; k++) { fc.set(greens[(i + 1) % 5]).multiplyScalar(.75 + .35 * uv.getX(k)); colors[k * 3] = fc.r; colors[k * 3 + 1] = fc.g; colors[k * 3 + 2] = fc.b; }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      g.deleteAttribute('uv');
      fronds.push(g.toNonIndexed());
    }
    shapes.palm = { trunk: unitColor(t), fronds: mergeGeometries(fronds) };
  }
  const frondMat = own(sway(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, vertexColors: true, roughness: .8 })));

  // ---- Instances ------------------------------------------------------------------------------
  const cell = 24;
  const lists = new Map(); // key -> { shape, part, mat, items: [[matrix, color]] }
  const m4 = new THREE.Matrix4(), local = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const partMats = { trunk: bark, crown: foliage, cards, fronds: frondMat };
  function place(shape, parent, x, y, z, scale, color, spin) {
    parent.updateWorldMatrix(true, false);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), spin);
    local.compose(p.set(x, y, z), q, s.setScalar(scale));
    m4.multiplyMatrices(parent.matrixWorld, local);
    const wx = m4.elements[12], wz = m4.elements[14];
    const key = `${shape}:${Math.floor(wx / cell)}:${Math.floor(wz / cell)}`;
    if (!lists.has(key)) lists.set(key, { shape, items: [] });
    lists.get(key).items.push([m4.clone(), new THREE.Color(color)]);
  }
  const inTown = (parent, x, z) => {
    parent.updateWorldMatrix(true, false);
    p.set(x, 0, z).applyMatrix4(parent.matrixWorld);
    const [l, t, r, b] = mapBounds;
    return p.x > l - 2 && p.x < r + 2 && p.z > t - 2 && p.z < b + 2;
  };
  let n = 0;
  function tree(parent, x, z, scale = 1, tint = 0) {
    const shape = !inTown(parent, x, z) ? 'far' : ['round', 'tall', 'wide'][(tint + n++) % 3];
    const color = tint % 7 === 5 ? blossom : greens[tint % greens.length];
    place(shape, parent, x, 0, z, scale * .82, color, tint * 2.1 + n);
  }
  function shrub(parent, x, z, scale = 1, tint = 0) { place('shrub', parent, x, 0, z, scale, greens[(tint + 2) % greens.length], tint * 1.3 + n++); }
  function palm(parent, x, z, scale = 1, lean = 0) { place('palm', parent, x, 0, z, scale * .9, '#ffffff', lean * 2.4 + n++); }
  // Turn everything placed so far into instanced meshes under root.
  function build(root) {
    const group = new THREE.Group();
    group.userData.dynamic = true;
    for (const { shape, items } of lists.values()) {
      for (const [part, geo] of Object.entries(shapes[shape])) {
        const mesh = new THREE.InstancedMesh(geo, partMats[part], items.length);
        items.forEach(([matrix, color], i) => {
          mesh.setMatrixAt(i, matrix);
          mesh.setColorAt(i, part === 'trunk' ? new THREE.Color('#9b7a5a') : color);
        });
        mesh.computeBoundingSphere();
        mesh.castShadow = true; mesh.receiveShadow = part !== 'cards';
        mesh.userData.dynamic = true;
        group.add(mesh);
      }
    }
    root.add(group);
    lists.clear();
    return group;
  }
  return { tree, shrub, palm, build, wind, shapes };
}
