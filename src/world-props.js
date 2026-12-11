import * as THREE from 'three';

// Hard-edged, stylised cyberpunk pieces with lush greenery: chamfered blocks, faceted trees and palms, grass verges,
// vines, flower beds, angular lamps, wedge cars and rooftop kit. Everything is flat-shaded and gets merged by bake().
export function makeProps({ model, material, customGeo, useTexture, own, glow }) {
  const box = customGeo(new THREE.BoxGeometry());
  const prism = customGeo(new THREE.CylinderGeometry(1, 1, 1, 6));
  const octa = customGeo(new THREE.OctahedronGeometry(1, 0));
  const ico = customGeo(new THREE.IcosahedronGeometry(1, 0));
  const spike = customGeo(new THREE.ConeGeometry(1, 1, 4));
  const cone = customGeo(new THREE.ConeGeometry(1, 1, 5));
  const blade = customGeo(new THREE.ConeGeometry(1, 1, 3));
  const sized = new Map();
  // A block with its four vertical corners cut at 45 degrees: crisp, angular, never rounded.
  function chamfer(w, d, h, c) {
    const key = [w, d, h, c].map(v => v.toFixed(3)).join();
    if (!sized.has(key)) {
      const s = new THREE.Shape();
      const x = w / 2, z = d / 2;
      s.moveTo(-x + c, -z); s.lineTo(x - c, -z); s.lineTo(x, -z + c); s.lineTo(x, z - c);
      s.lineTo(x - c, z); s.lineTo(-x + c, z); s.lineTo(-x, z - c); s.lineTo(-x, -z + c); s.closePath();
      const geo = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, -h / 2, 0);
      geo.clearGroups();
      sized.set(key, customGeo(geo));
    }
    return sized.get(key);
  }
  const paint = (color, lit) => typeof color === 'string' ? material(color, lit) : color;
  function slab(parent, color, x, y, z, w, h, d, cut = .25, lit = false) {
    const c = Math.min(cut, w / 2 - .01, d / 2 - .01);
    if (c <= .01) return model(parent, box, paint(color, lit), [x, y, z], [w, h, d]);
    return model(parent, chamfer(w, d, h, c), paint(color, lit), [x, y, z]);
  }
  const pill = (parent, color, x, y, z, w, h, d, lit = false) => model(parent, box, paint(color, lit), [x, y, z], [w, h, d]);
  const post = (parent, color, x, y, z, r, h, lit = false) => model(parent, prism, paint(color, lit), [x, y + h / 2, z], [r, h, r]);
  // A neon tube along an edge from a to b.
  function tube(parent, color, a, b, t = .05, lit=true) {
    const delta = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
    const mid = a.map((v, i) => v + delta.getComponent(i) / 2);
    const mesh = model(parent, box, material(color, lit), mid, [t, delta.length(), t]);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    return mesh;
  }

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

  // Greenery palette: rich, saturated greens with a neon accent that glows at night.
  const greens = ['#1f9d55', '#2fbf63', '#46d36f', '#168a5c', '#38b26a'];
  const glowLeaf = ['#4dffb8', '#ff4fd8', '#5ce1ff'];
  let seed = 11;
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  // A faceted low-poly tree: angular trunk, stacked icosahedron canopy, a few glowing leaf shards.
  // pad: false leaves out the glow pool underneath (callers batching many trees draw their pools together).
  function tree(parent, x, z, scale = 1, tint = 0, pad = true) {
    const s = scale;
    slab(parent, '#2a2b3d', x, .2, z, .9 * s, .4, .9 * s, .2);
    pill(parent, '#3d7a3a', x, .41, z, .8 * s, .03, .8 * s);
    post(parent, '#5b3d2e', x, .3, z, .08 * s, 1.1 * s);
    const g = (i) => greens[(tint + i) % greens.length];
    const canopy = [[0, 1.7, 0, .9, .8], [.42, 2.05, -.12, .6, .55], [-.4, 2.0, .22, .58, .52], [.1, 2.45, .1, .5, .48],
      [-.15, 1.55, -.42, .5, .42], [.3, 1.6, .4, .48, .42]];
    canopy.forEach(([dx, dy, dz, r, ry], i) => {
      const m = model(parent, ico, g(i), [x + dx * s, dy * s, z + dz * s], [r * s, ry * s, r * s]);
      m.rotation.set(i * .7, tint + i, i * .3);
    });
    for (let i = 0; i < 6; i++) {
      const a = tint * 1.7 + i * 1.05;
      model(parent, octa, glowLeaf[(tint + i) % 3], [x + Math.cos(a) * .6 * s, 1.5 * s + (i % 3) * .3 * s, z + Math.sin(a) * .6 * s], [.1, .15, .1], true);
    }
    if (pad) glow(parent, glowLeaf[tint % 3], x, z, 2.6 * s, .22, .11);
  }
  // A clipped hedge with leafy clumps breaking up its top.
  function hedge(parent, x, z, w, d, rotation = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotation;
    parent.add(g);
    pill(g, '#1d1e2e', 0, .08, 0, w + .08, .16, d + .08);
    pill(g, '#1e8a4a', 0, .42, 0, w, .56, d);
    const n = Math.max(2, Math.round(w / .4));
    for (let i = 0; i < n; i++) {
      model(g, ico, greens[i % 5], [((i + .5) / n - .5) * w, .72, (i % 2 - .5) * d * .3], [.26, .2, .26]).rotation.y = i;
      if (i % 3 === 1) model(g, octa, ['#ff4f8b', '#ffd23f', '#b26bff'][i % 3], [((i + .5) / n - .5) * w, .9, d * .3], [.06, .06, .06]);
    }
  }
  // A palm with a segmented, slightly leaning trunk and sharp, blade-like fronds.
  function palm(parent, x, z, scale = 1, lean = 0) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = lean;
    parent.add(group);
    const s = scale;
    slab(group, '#2a2b3d', 0, .17, 0, .8 * s, .34, .8 * s, .18);
    pill(group, '#3d7a3a', 0, .35, 0, .7 * s, .03, .7 * s);
    let px = 0, py = .3 * s;
    for (let i = 0; i < 8; i++) {
      model(group, prism, i % 2 ? '#8a6244' : '#6f4b33', [px, py + .19 * s, 0], [.1 * s * (1 - i * .04), .4 * s, .1 * s * (1 - i * .04)]).rotation.z = -.04 * i;
      px += .025 * i * s; py += .38 * s;
    }
    for (let i = 0; i < 9; i++) {
      const frond = new THREE.Group();
      frond.position.set(px, py + .05 * s, 0);
      frond.rotation.y = i * Math.PI * 2 / 9 + .3;
      group.add(frond);
      const leaf = model(frond, blade, greens[i % 3], [.75 * s, -.18 * s, 0], [.1 * s, 1.5 * s, .03 * s]);
      leaf.rotation.z = -Math.PI / 2 - .35 - (i % 2) * .15;
    }
    model(group, octa, '#ffcf4d', [px + .08, py - .1 * s, .08], [.07, .09, .07]);
    model(group, octa, '#4dffb8', [px, py + .1 * s, 0], [.12 * s, .14 * s, .12 * s], true);
  }
  // Tufts of grass: little three-sided blades in a cluster.
  function tufts(parent, x, z, w, d, count) {
    for (let i = 0; i < count; i++) {
      const tx = x + (rand() - .5) * w, tz = z + (rand() - .5) * d, h = .14 + rand() * .2;
      const t = model(parent, blade, greens[i % 5], [tx, .1 + h / 2, tz], [.05 + rand() * .04, h, .05 + rand() * .04]);
      t.rotation.y = rand() * 3;
    }
  }
  let grassTexture;
  function grassMaterial() {
    if (!grassTexture) {
      const size = 128;
      const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#2f9e4f'; ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = ['#3bbf5c', '#258a43', '#4fd46a', '#1f7a3c'][i % 4];
        ctx.fillRect(rand() * size, rand() * size, 1 + rand() * 2, 2 + rand() * 4);
      }
      grassTexture = useTexture(canvas);
      grassTexture.wrapS = grassTexture.wrapT = THREE.RepeatWrapping;
      grassTexture.magFilter = THREE.NearestFilter;
    }
    const map = grassTexture;
    const m = own(new THREE.MeshStandardMaterial({ map, roughness: .9, metalness: 0 }));
    m.userData.grass = true;
    return m;
  }
  let grassMat;
  // A grass verge with a crisp kerb edge and a scatter of tufts.
  function grass(parent, x, z, w, d, y = .1, tuftCount = 0) {
    pill(parent, '#2a2b3d', x, y - .04, z, w + .1, .1, d + .1);
    grassMat ??= grassMaterial();
    const geo = new THREE.PlaneGeometry(w, d);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 1.4, uv.getY(i) * d / 1.4);
    geo.rotateX(-Math.PI / 2);
    const mesh = model(parent, customGeo(geo), grassMat, [x, y + .015, z]);
    if (tuftCount) tufts(parent, x, z, w * .9, d * .8, tuftCount);
    return mesh;
  }
  // A flower bed: grass, leafy clumps and pops of colour.
  function flowers(parent, x, z, w, d, colors = ['#ff4f8b', '#ffd23f', '#b26bff', '#ff8a3d']) {
    grass(parent, x, z, w, d, .12, Math.round(w * d * 10));
    const n = Math.round(w * d * 14);
    for (let i = 0; i < n; i++) {
      const fx = x + (rand() - .5) * w * .9, fz = z + (rand() - .5) * d * .85;
      post(parent, '#2c8a45', fx, .12, fz, .012, .2);
      model(parent, octa, colors[i % colors.length], [fx, .34, fz], [.06, .05, .06]);
    }
  }
  // A planter overflowing with leaves, a couple of spiky plants and flowers spilling over the edge.
  function planter(parent, x, z, w = 1.4, d = .55, bloom = '#ff4f8b', lift=0) {
    const group = new THREE.Group();
    group.position.set(x,lift,z);
    parent.add(group);
    slab(group, '#33354d', 0, .25, 0, w, .5, d, .08);
    pill(group, bloom, 0, .5, d / 2 + .005, w - .16, .035, .01, true);
    const count = Math.max(3, Math.round(w / .26));
    for (let i = 0; i < count; i++) {
      const dx = ((i + .5) / count - .5) * (w - .2);
      model(group, ico, greens[i % 5], [dx, .62 + (i % 2) * .06, 0], [.2, .18, .2]).rotation.y = i;
      if (i % 3 === 1) model(group, spike, greens[(i + 2) % 5], [dx, .88, 0], [.08, .5, .08]);
      if (i % 2 === 0) model(group, octa, bloom, [dx + .06, .76, d * .3], [.06, .06, .06]);
      // Trailing leaves over the lip.
      model(group, blade, greens[(i + 1) % 5], [dx, .42, d / 2 + .04], [.06, .3, .03]).rotation.x = Math.PI;
    }
  }
  let vineTexture;
  // Ivy hanging down a wall: a jagged leafy curtain, alpha-cut so it stays crisp and mergeable.
  function vines(parent, x, y, z, w, h, rotation = 0) {
    if (!vineTexture) {
      const canvas = Object.assign(document.createElement('canvas'), { width: 128, height: 256 });
      const ctx = canvas.getContext('2d');
      for (let strand = 0; strand < 9; strand++) {
        const sx = 8 + strand * 14 + rand() * 6;
        const len = 90 + rand() * 160;
        for (let yy = 0; yy < len; yy += 6) {
          ctx.fillStyle = greens[(strand + yy) % 5];
          const lx = sx + Math.sin(yy * .08 + strand) * 4;
          ctx.beginPath(); ctx.moveTo(lx, yy); ctx.lineTo(lx + 6, yy + 4); ctx.lineTo(lx, yy + 9); ctx.lineTo(lx - 6, yy + 4); ctx.fill();
        }
        if (strand % 3 === 0) { ctx.fillStyle = '#ff4f8b'; ctx.fillRect(sx - 2, len * .6, 4, 4); }
      }
      vineTexture = useTexture(canvas);
      vineTexture.magFilter = THREE.NearestFilter;
    }
    const m = own(new THREE.MeshStandardMaterial({ map: vineTexture, alphaTest: .5, side: THREE.DoubleSide, roughness: .85 }));
    const mesh = model(parent, customGeo(new THREE.PlaneGeometry(1, 1)), m, [x, y - h / 2, z], [w, h, 1]);
    mesh.rotation.y = rotation;
    return mesh;
  }
  // A rooftop garden: a raised bed with grass, small trees and a glowing border.
  function roofGarden(parent, x, y, z, w, d, color) {
    slab(parent, '#2a2b3d', x, y + .15, z, w, .3, d, .12);
    const g = new THREE.Group();
    g.position.y = y + .22;
    parent.add(g);
    grass(g, x, z, w - .2, d - .2, .1, Math.round(w * d * 6));
    tube(g, color, [x - w / 2, .32, z + d / 2 + .01], [x + w / 2, .32, z + d / 2 + .01], .04);
    if (w > 1.6) tree(g, x - w * .25, z, .55, 2);
    model(g, ico, greens[1], [x + w * .25, .5, z], [.3, .28, .3]);
  }
  function bench(parent, x, z, rotation = 0, color = '#ff4f8b', lift=0) {
    const group = new THREE.Group();
    group.position.set(x, lift, z);
    group.rotation.y = rotation;
    parent.add(group);
    for (const sx of [-.62, .62]) pill(group, '#2a2b3d', sx, .22, 0, .1, .44, .44);
    pill(group, '#4a3a3a', 0, .46, 0, 1.6, .07, .44);
    pill(group, '#4a3a3a', 0, .72, -.21, 1.6, .26, .06).rotation.x = -.14;
    pill(group, color, 0, .425, .23, 1.5, .025, .02, true);
  }
  // An angular street lamp: hexagonal post, a sharp cantilever arm and a blade-shaped light bar.
  function lamp(parent, x, z, color, side = 1) {
    post(parent, '#2a2b3d', x, 0, z, .16, .32);
    post(parent, '#3a3c55', x, .3, z, .06, 2.35);
    tube(parent, '#3a3c55', [x, 2.55, z], [x + side * .7, 2.75, z], .07);
    pill(parent, '#2a2b3d', x + side * .62, 2.71, z, .5, .07, .2);
    pill(parent, color, x + side * .62, 2.665, z, .44, .03, .14, true);
    tube(parent, color, [x + .06, .35, z + .061], [x + .06, 2.4, z + .061], .025);
    halo(parent, color, x + side * .62, 2.6, z, 1.2);
    glow(parent, color, x + side * .55, z, 4.6, .3);
  }
  // A flat, angled canopy over a door, with a neon edge.
  function awning(parent, color, x, y, z, width, depth = .9) {
    const a = pill(parent, '#22243a', x, y - depth * .22, z + depth / 2, width, .08, depth);
    a.rotation.x = .42;
    tube(parent, color, [x - width / 2, y - depth * .42, z + depth * .93], [x + width / 2, y - depth * .42, z + depth * .93], .045);
    for (const sx of [-1, 1]) tube(parent, color, [x + sx * width / 2, y, z + .02], [x + sx * width / 2, y - depth * .42, z + depth * .93], .03);
    return a;
  }
  // A wedge-shaped hover car: chamfered body, sharp cabin, light bars.
  function car(parent, x, z, color, rotation = 0) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = rotation;
    parent.add(group);
    const side = new THREE.Shape();
    side.moveTo(-1.05, .18); side.lineTo(1.1, .18); side.lineTo(1.1, .42); side.lineTo(.45, .55);
    side.lineTo(.1, .86); side.lineTo(-.7, .86); side.lineTo(-1.05, .6); side.closePath();
    const geo = new THREE.ExtrudeGeometry(side, { depth: .9, bevelEnabled: false });
    geo.translate(0, 0, -.45);
    geo.clearGroups();
    model(group, customGeo(geo), color, [0, 0, 0]);
    pill(group, '#1b2a44', -.25, .73, 0, .72, .2, .92);
    for (const sx of [-.66, .66]) for (const sz of [-.42, .42]) {
      const wheel = model(group, prism, '#14141f', [sx, .2, sz], [.2, .12, .2]);
      wheel.rotation.x = Math.PI / 2;
    }
    pill(group, '#e8fbff', 1.11, .36, 0, .02, .05, .8, true);
    pill(group, '#ff2f6d', -1.06, .5, 0, .02, .05, .8, true);
    pill(group, '#5ce1ff', 0, .19, .46, 1.8, .025, .02, true);
    pill(group, '#5ce1ff', 0, .19, -.46, 1.8, .025, .02, true);
  }
  // Rooftop kit: AC units with a fan grille, and a water tank on a frame.
  function acUnit(parent, x, y, z, r = 0) {
    const u = pill(parent, '#7d8096', x, y + .22, z, .7, .44, .55);
    u.rotation.y = r;
    const f = model(parent, prism, '#2a2b3d', [x, y + .45, z], [.2, .02, .2]);
    f.rotation.y = r;
  }
  function waterTank(parent, x, y, z, color = '#6c6f88') {
    for (const [lx, lz] of [[-.3, -.3], [.3, -.3], [-.3, .3], [.3, .3]]) pill(parent, '#2a2b3d', x + lx, y + .25, z + lz, .06, .5, .06);
    post(parent, color, x, y + .5, z, .5, .8);
    model(parent, prism, '#4a4c66', [x, y + 1.36, z], [.52, .12, .52]);
    model(parent, cone, '#4a4c66', [x, y + 1.55, z], [.48, .3, .48]);
  }
  function stringLights(parent, a, b, colors, count = 14) {
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t;
      const y = a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * .45;
      model(parent, octa, colors[i % colors.length], [x, y, z], [.06, .08, .06], true);
    }
  }
  return { hedge, halo, box, slab, pill, post, tube, octa, ico, spike, cone, prism, tree, palm, tufts, grass, flowers, planter, vines,
    roofGarden, bench, lamp, awning, car, acUnit, waterTank, stringLights };
}
