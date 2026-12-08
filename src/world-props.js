import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Soft, rounded pieces for the city: bevelled blocks, round trees and palms, curved lamps, awnings, benches, cars and
// rooftop bits. Small shared geometries are scaled; big one-off forms get their own geometry so their corners stay even.
export function makeProps({ model, material, customGeo, useTexture, own, glow }) {
  const soft = customGeo(new RoundedBoxGeometry(1, 1, 1, 2, .14));
  const cylinder = customGeo(new THREE.CylinderGeometry(1, 1, 1, 14));
  const taper = customGeo(new THREE.CylinderGeometry(.7, 1, 1, 10));
  const ball = customGeo(new THREE.IcosahedronGeometry(1, 2));
  const lumpy = customGeo(new THREE.IcosahedronGeometry(1, 1));
  const dome = customGeo(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2));
  const cone = customGeo(new THREE.ConeGeometry(1, 1, 12));
  const sized = new Map();
  // A rounded box with real dimensions, so a big wall gets the same corner radius as a small one.
  function slab(parent, color, x, y, z, w, h, d, r = .2, lit = false) {
    const radius = Math.min(r, w / 2 - .001, h / 2 - .001, d / 2 - .001);
    const key = [w, h, d, radius].map(v => v.toFixed(3)).join();
    if (!sized.has(key)) sized.set(key, customGeo(new RoundedBoxGeometry(w, h, d, radius > .15 ? 3 : 2, radius)));
    return model(parent, sized.get(key), typeof color === 'string' ? material(color, lit) : color, [x, y, z]);
  }
  const pill = (parent, color, x, y, z, w, h, d, lit = false) => model(parent, soft, color, [x, y, z], [w, h, d], lit);
  const post = (parent, color, x, y, z, r, h, lit = false) => model(parent, cylinder, color, [x, y + h / 2, z], [r, h, r], lit);

  // A round street tree: a pot, a slim trunk and two or three soft canopy balls.
  function tree(parent, x, z, scale = 1, tint = 0) {
    const leaves = [['#5f9a78', '#7cb98a'], ['#6a8fb0', '#8fb6cf'], ['#9a6fa0', '#c08fbe']][tint % 3];
    post(parent, '#6d5a6b', x, 0, z, .34 * scale, .36 * scale);
    model(parent, cylinder, '#e7d3c3', [x, .37 * scale, z], [.37 * scale, .045, .37 * scale]);
    post(parent, '#7a5a52', x, .3 * scale, z, .06 * scale, 1.1 * scale);
    model(parent, ball, leaves[0], [x, 1.55 * scale, z], [.62 * scale, .55 * scale, .62 * scale]);
    model(parent, ball, leaves[1], [x + .22 * scale, 1.86 * scale, z - .1 * scale], [.38 * scale, .34 * scale, .38 * scale]);
    model(parent, ball, leaves[1], [x - .26 * scale, 1.72 * scale, z + .12 * scale], [.3 * scale, .27 * scale, .3 * scale]);
  }
  // A Dubai date palm: a gently curved, ringed trunk and drooping fronds.
  function palm(parent, x, z, scale = 1, lean = 0) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = lean;
    parent.add(group);
    post(group, '#6d5a6b', 0, 0, 0, .38 * scale, .32 * scale);
    let px = 0, py = .3 * scale;
    for (let i = 0; i < 7; i++) {
      const seg = model(group, taper, i % 2 ? '#a07a5a' : '#8c6a4e', [px, py + .2 * scale, 0], [.09 * scale * (1 - i * .05), .42 * scale, .09 * scale * (1 - i * .05)]);
      seg.rotation.z = -.05 * i;
      px += .03 * i * scale; py += .4 * scale;
    }
    const top = [px, py + .05 * scale, 0];
    model(group, ball, '#6e5240', top, [.16 * scale, .14 * scale, .16 * scale]);
    for (let i = 0; i < 8; i++) {
      const frond = new THREE.Group();
      frond.position.set(...top);
      frond.rotation.y = i * Math.PI / 4 + .2;
      group.add(frond);
      const leaf = model(frond, ball, i % 2 ? '#4f8f6a' : '#67a77a', [.55 * scale, -.1 * scale, 0], [.62 * scale, .05 * scale, .16 * scale]);
      leaf.rotation.z = -.38;
    }
  }
  function planter(parent, x, z, w = 1.4, d = .55, flowers = '#ff9bd2') {
    slab(parent, '#8a7186', x, .22, z, w, .44, d, .12);
    slab(parent, '#4b5a46', x, .45, z, w - .12, .06, d - .12, .03);
    const count = Math.max(3, Math.round(w / .28));
    for (let i = 0; i < count; i++) {
      const dx = ((i + .5) / count - .5) * (w - .25);
      model(parent, lumpy, i % 2 ? '#6aa57d' : '#7fbf8b', [x + dx, .6, z + (i % 2 - .5) * .12], [.17, .16, .17]);
      if (i % 2 === 0) model(parent, ball, flowers, [x + dx + .05, .74, z], [.06, .06, .06], true);
    }
  }
  function bench(parent, x, z, rotation = 0, color = '#c98a6a') {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = rotation;
    parent.add(group);
    for (const sx of [-.62, .62]) pill(group, '#4b4a63', sx, .22, 0, .08, .44, .42);
    pill(group, color, 0, .46, 0, 1.6, .08, .44);
    pill(group, color, 0, .74, -.2, 1.6, .26, .07).rotation.x = -.12;
  }
  // A soft additive glow sprite: cheap stand-in for bloom around lamps and neon.
  let haloTexture;
  const halos = new Map();
  function halo(parent, color, x, y, z, size = 1) {
    if (!haloTexture) {
      const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
      const ctx = canvas.getContext('2d');
      const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(.25, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
      haloTexture = useTexture(canvas);
    }
    if (!halos.has(color)) halos.set(color, own(new THREE.SpriteMaterial({ map: haloTexture, color, transparent: true, opacity: .55,
      depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })));
    const sprite = new THREE.Sprite(halos.get(color));
    sprite.position.set(x, y, z);
    sprite.scale.set(size, size, 1);
    parent.add(sprite);
    return sprite;
  }
  // A curved street lamp with a glowing globe and a soft pool of light under it.
  function lamp(parent, x, z, color, side = 1) {
    post(parent, '#4a4d68', x, 0, z, .14, .3);
    post(parent, '#5a5d7a', x, .28, z, .055, 2.2);
    const arc = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(x, 2.45, z), new THREE.Vector3(x, 2.85, z), new THREE.Vector3(x + side * .55, 2.75, z)), 8, .045, 6);
    model(parent, customGeo(arc), '#5a5d7a', [0, 0, 0]);
    model(parent, ball, color, [x + side * .58, 2.58, z], [.11, .11, .11], true);
    model(parent, dome, '#5a5d7a', [x + side * .58, 2.64, z], [.2, .12, .2]);
    halo(parent, color, x + side * .58, 2.56, z, 1.1);
    glow(parent, color, x + side * .5, z, 4.6, .3);
  }
  let stripes = new Map();
  function stripeMaterial(color) {
    if (!stripes.has(color)) {
      const canvas = Object.assign(document.createElement('canvas'), { width: 128, height: 16 });
      const ctx = canvas.getContext('2d');
      for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? '#f3e6da' : color; ctx.fillRect(i * 16, 0, 16, 16); }
      const map = useTexture(canvas);
      stripes.set(color, own(new THREE.MeshStandardMaterial({ map, roughness: .85, side: THREE.DoubleSide })));
    }
    return stripes.get(color);
  }
  // A rounded, striped shop awning that curves out and down from the wall over the door.
  const canopy = customGeo(new THREE.CylinderGeometry(1, 1, 1, 12, 1, true, 0, Math.PI / 2).rotateZ(Math.PI / 2));
  function awning(parent, color, x, y, z, width, depth = .9) {
    const mesh = model(parent, canopy, stripeMaterial(color), [x, y - depth * .75, z], [width, depth * .75, depth]);
    pill(parent, color, x, y - depth * .75, z + depth, width + .04, .05, .05, true);
    return mesh;
  }
  function car(parent, x, z, color, rotation = 0) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = rotation;
    parent.add(group);
    slab(group, color, 0, .42, 0, 2.1, .46, .92, .2);
    slab(group, '#2c3350', -.12, .78, 0, 1.15, .4, .82, .18);
    slab(group, '#8fb3d8', -.12, .8, 0, 1.18, .26, .84, .12);
    for (const sx of [-.66, .66]) for (const sz of [-.43, .43]) {
      const wheel = model(group, cylinder, '#1d1c2c', [sx, .2, sz], [.2, .12, .2]);
      wheel.rotation.x = Math.PI / 2;
    }
    pill(group, '#ffe2b0', 1.04, .46, -.28, .05, .08, .16, true);
    pill(group, '#ffe2b0', 1.04, .46, .28, .05, .08, .16, true);
    pill(group, '#ff5d7a', -1.04, .48, -.3, .05, .06, .14, true);
    pill(group, '#ff5d7a', -1.04, .48, .3, .05, .06, .14, true);
  }
  function waterTank(parent, x, y, z, color = '#8c7b86') {
    for (const [lx, lz] of [[-.3, -.3], [.3, -.3], [-.3, .3], [.3, .3]]) post(parent, '#4a465e', x + lx, y, z + lz, .04, .5);
    post(parent, color, x, y + .5, z, .5, .8);
    model(parent, cone, '#6a5c70', [x, y + 1.45, z], [.55, .3, .55]);
  }
  // Fairy lights strung between two points, sagging in the middle.
  function stringLights(parent, a, b, colors, count = 14) {
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t;
      const y = a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * .45;
      model(parent, ball, colors[i % colors.length], [x, y, z], [.055, .055, .055], true);
    }
  }
  return { halo, soft, slab, pill, post, ball, lumpy, dome, cone, cylinder, tree, palm, planter, bench, lamp, awning, car, waterTank, stringLights };
}
