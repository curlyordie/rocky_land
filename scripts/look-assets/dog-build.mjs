// Builds Ricky's storybook dog from the CC0 Quaternius animated Dog (source and licence: ASSETS.md).
// The rig, skin and Idle/Walking clips are kept exactly as authored. The game adds a wrapper that turns him to face
// +z, scales him to Ricky's size and stretches him towards dachshund proportions. A black-and-tan coat is painted
// into vertex colours (no texture files). Output: quantized glTF + separate .bin (the CSP forbids WASM decoders and
// blob: URLs for embedded textures).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, quantize } from '@gltf-transform/functions';

const here = new URL('.', import.meta.url).pathname;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(here + 'dog/quaternius-dog.glb');
const root = doc.getRoot();
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const apply = (m, v) => [0, 1, 2].map(r => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r]);
const parents = new Map();
for (const n of root.listNodes()) for (const c of n.listChildren()) parents.set(c, n);
const world = n => { let m = n.getMatrix(); let p = parents.get(n); while (p) { m = mul(p.getMatrix(), m); p = parents.get(p); } return m; };
const meshNode = root.listNodes().find(n => n.getMesh());
const prim = meshNode.getMesh().listPrimitives()[0];
const pos = prim.getAttribute('POSITION');
const mw = world(meshNode);
const pts = Array.from({ length: pos.getCount() }, (_, i) => apply(mw, pos.getElement(i, [])));

// Drop the IK helper bones (not in the skin).
const skin = root.listSkins()[0];
const joints = new Set(skin.listJoints());

// Black and tan coat. Source world space: length along x, head at +x.
const xs = pts.map(p => p[0]), minX = Math.min(...xs), maxX = Math.max(...xs);
const ys = pts.map(p => p[1]), minY = Math.min(...ys), maxY = Math.max(...ys);
const black = [0.012, 0.014, 0.03], tan = [0.5, 0.17, 0.035]; // linear: glossy blue-black, rich rust-tan
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const colors = new Float32Array(pts.length * 3);
pts.forEach(([x, y, z], i) => {
  const along = (x - minX) / (maxX - minX); // 0 tail .. 1 nose
  const h = (y - minY) / (maxY - minY);
  let t = 1 - smooth(.3, .4, h);                                   // legs and underside
  t = Math.max(t, smooth(.62, .68, along) * (1 - smooth(.78, .82, along)) * (1 - smooth(.55, .66, h))); // chest
  t = Math.max(t, smooth(.86, .9, along) * (1 - smooth(.62, .72, h)));  // muzzle and chin
  colors.set(mix(black, tan, t), i * 3);
});
prim.setAttribute('COLOR_0', doc.createAccessor('coat').setType('VEC3').setArray(colors));
prim.getMaterial().setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(.9).setMetallicFactor(0);

const rename = {
  'Bone': 'hips', 'Bone.001': 'spine', 'Bone.002': 'neck', 'Bone.003': 'head',
  'Bone.004': 'tail1', 'Bone.005': 'tail2', 'Bone.006': 'tail3', 'Bone.007': 'tail4',
  'Bone.014': 'frontLegA', 'Bone.015': 'frontShinA', 'Bone.016': 'frontPawA',
  'Bone.017': 'frontLegB', 'Bone.018': 'frontShinB', 'Bone.019': 'frontPawB',
  'Bone.011': 'backLegA', 'Bone.012': 'backShinA', 'Bone.013': 'backPawA',
  'Bone.008': 'backLegB', 'Bone.009': 'backShinB', 'Bone.010': 'backPawB'
};
for (const n of root.listNodes()) if (rename[n.getName()]) n.setName(rename[n.getName()]);
await doc.transform(dedup(), prune(), quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeColor: 8 }));
root.listBuffers()[0].setURI('ricky-dog.bin');
const out = here + '../../public/assets/v2/ricky-dog.gltf';
await io.write(out, doc);
console.log('wrote', out, 'x', minX.toFixed(2), maxX.toFixed(2), 'y', minY.toFixed(2), maxY.toFixed(2), 'z', Math.min(...pts.map(p => p[2])).toFixed(2), Math.max(...pts.map(p => p[2])).toFixed(2));
console.log(root.listNodes().map(n => n.getName()).join(' '));
