import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { seeded } from './paint.js';

// Geometry for the storybook kit. Pieces are built straight into their group's space (transforms baked into the
// vertices) so finish() can paint per-vertex colour, small tone jitter and ambient occlusion from where each vertex
// really sits: darker where walls meet the ground and under overhangs. Every finished geometry carries the same
// attributes (position, normal, uv, color) so bake() can merge everything that shares a material.

const v3 = new THREE.Vector3();
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// World-scale box projection: each face takes the two axes it spans, so textures keep their size on any piece.
export function boxUV(geo, tile = 1, offset = [0, 0]) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    let u, v;
    if (ny >= nx && ny >= nz) { u = x; v = z; } else if (nx >= nz) { u = z; v = y; } else { u = x; v = y; }
    uv[i * 2] = u / tile + offset[0];
    uv[i * 2 + 1] = v / tile + offset[1];
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

export function makeShaper(seed = 7) {
  const rand = seeded(seed);
  const tmp = new THREE.Color(), base = new THREE.Color();
  // ao: 1 = full ground/underside occlusion, 0 = none. groundY lets pieces on a raised floor occlude from there.
  function finish(geo, { color = '#ffffff', tile = 1, uv = 'box', jitter = .05, ao = 1, groundY = 0, aoHeight = .9, under = .3 } = {}) {
    if (geo.groups?.length) geo.clearGroups();
    for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    if (uv === 'box' || !geo.attributes.uv) boxUV(geo, tile);
    else if (tile !== 1) { const a = geo.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) / tile, a.getY(i) / tile); }
    const pos = geo.attributes.position, nor = geo.attributes.normal;
    const colors = new Float32Array(pos.count * 3);
    base.set(color);
    const j = 1 + (rand() - .5) * 2 * jitter;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) - groundY, ny = nor.getY(i);
      let occ = 1 - ao * (1 - (.58 + .42 * smooth(0, aoHeight, y)));
      if (ny < -.35) occ *= 1 - under * ao;
      tmp.copy(base).multiplyScalar(j * occ);
      colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  }
  const at = (geo, x = 0, y = 0, z = 0, { rx = 0, ry = 0, rz = 0, s = null } = {}) => {
    if (s) Array.isArray(s) ? geo.scale(...s) : geo.scale(s, s, s);
    if (rx) geo.rotateX(rx);
    if (rz) geo.rotateZ(rz);
    if (ry) geo.rotateY(ry);
    return geo.translate(x, y, z);
  };
  // A box with softly rounded edges: crisp silhouette, but every edge catches a line of light.
  const box = (w, h, d, r = .03, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
  // A turned profile (posts, pots, bollards, bodies): points are [radius, height] pairs.
  const lathe = (points, segments = 14) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y)), segments);
  // An outline extruded to a thickness with a soft bevel, centred on z.
  function extrude(shape, depth, bevel = .015, curveSegments = 10) {
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments });
    geo.translate(0, 0, -depth / 2);
    return geo;
  }
  // An arch-topped opening outline (doors, windows): width w, total height h.
  function archShape(w, h, inset = 0) {
    const s = new THREE.Shape();
    const r = w / 2 - inset;
    s.moveTo(-r, inset); s.lineTo(r, inset); s.lineTo(r, h - w / 2); s.absarc(0, h - w / 2, r, 0, Math.PI, false); s.closePath();
    return s;
  }
  // A lumpy rock: a subdivided ball pushed about by layered noise, flattened where it sits.
  function rock(radius = .3, detail = 2, squash = .7, seedValue = rand() * 1000) {
    const r = seeded(Math.floor(seedValue) + 1);
    const geo = new THREE.IcosahedronGeometry(radius, detail);
    const pos = geo.attributes.position;
    const waves = Array.from({ length: 5 }, () => [r() * 6 - 3, r() * 6 - 3, r() * 6 - 3, r() * 6, .06 + r() * .09]);
    for (let i = 0; i < pos.count; i++) {
      v3.fromBufferAttribute(pos, i).normalize();
      let k = 1;
      for (const [a, b, c, ph, amp] of waves) k += Math.sin(v3.x * a + v3.y * b + v3.z * c + ph) * amp;
      v3.multiplyScalar(radius * k);
      v3.y *= squash;
      if (v3.y < -radius * .25) v3.y = -radius * .25 + (v3.y + radius * .25) * .2;
      pos.setXYZ(i, v3.x, v3.y, v3.z);
    }
    geo.computeVertexNormals();
    return geo;
  }
  // A tube along a curve whose radius can change along its length (limbs, branches, trunks, scarves).
  function tube(points, radius = t => .05, radial = 10, tubular = 16, caps = true, closed = false) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), closed);
    const frames = curve.computeFrenetFrames(tubular, closed);
    const verts = [], norms = [], uvs = [], index = [];
    for (let i = 0; i <= tubular; i++) {
      const t = i / tubular, p = curve.getPointAt(t), N = frames.normals[i], B = frames.binormals[i], rr = radius(t);
      for (let j = 0; j <= radial; j++) {
        const a = j / radial * Math.PI * 2, cx = -Math.cos(a), cy = Math.sin(a);
        const nx = cx * N.x + cy * B.x, ny = cx * N.y + cy * B.y, nz = cx * N.z + cy * B.z;
        verts.push(p.x + rr * nx, p.y + rr * ny, p.z + rr * nz);
        norms.push(nx, ny, nz);
        uvs.push(j / radial, t * curve.getLength() / (2 * Math.PI * Math.max(.02, rr)) * .25);
      }
    }
    for (let i = 0; i < tubular; i++) for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j, b = a + radial + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
    if (caps) for (const end of [0, 1]) {
      const p = curve.getPointAt(end), tan = curve.getTangentAt(end).multiplyScalar(end ? 1 : -1);
      const centre = verts.length / 3;
      verts.push(p.x, p.y, p.z); norms.push(tan.x, tan.y, tan.z); uvs.push(.5, .5);
      const ring = end * tubular * (radial + 1);
      for (let j = 0; j < radial; j++) end ? index.push(centre, ring + j, ring + j + 1) : index.push(centre, ring + j + 1, ring + j);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(norms, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(index);
    return geo;
  }
  return { finish, at, box, lathe, extrude, archShape, rock, tube, rand };
}
