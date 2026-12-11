import * as THREE from 'three';
import { makePainter } from './paint.js';
import { makeShaper } from './geo.js';
import { makeMaterials } from './materials.js';
import { makeVegetation } from './vegetation.js';
import { makeRocky } from './rocky.js';
import { loadKit, paintOver } from './assets.js';
import { createRicky } from './ricky-dog.js';
import { mapBounds, onDeck, surfaceAt, waterLevel, waterways } from '../world-map.js';
import { kennel as kennelSpot, landmarks, pet } from '../world-config.js';

// The storybook look (?look=v2), as one kit city-art.js calls into. It only changes how things are drawn: every
// footprint, doorway, collider and route still comes from the same config and map data.
export function makeStorybook({ tier = 'high', own, track }) {
  const painter = makePainter({ tier, track });
  const shaper = makeShaper(11);
  const mats = makeMaterials({ painter, own });
  const veg = makeVegetation({ shaper, mats, own, mapBounds, tier });
  const rocky = makeRocky({ painter, own });
  const geos = new Set();
  const g = geo => { geos.add(geo); return geo; };
  const mesh = (parent, geo, material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(g(geo), material);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };

  // ---- Restyling the existing town ------------------------------------------------------------------
  // Every opaque surface gets a brush-painted overlay (projected, so no UVs needed) and a warmer, softer palette;
  // the ground and roads get their own painted textures. Neon (unlit materials) is left to glow, but the scene
  // dims it further by day so it only takes over after dusk.
  const done = new WeakSet();
  const lit = new Set();
  const warm = new THREE.Color('#ffe6c4'), sand = new THREE.Color('#e3c9a6'), umber = new THREE.Color('#5a4434'), greige = new THREE.Color('#e2cfb2');
  // Night-city colours become crafted day colours: cool blues and violets turn to warm greige and timber, dark
  // trims to umber, everything a little lighter and calmer. Warm colours and greens keep their character.
  // Sunlit storybook lawn: the terrain's cool greens pushed towards yellow-green, banks towards sand.
  function warmLawn(geo) {
    const col = geo.attributes.color;
    if (!col || geo.userData.warmed) return;
    geo.userData.warmed = true;
    const c = new THREE.Color(), hsl = {};
    for (let i = 0; i < col.count; i++) {
      c.fromBufferAttribute(col, i).getHSL(hsl);
      if (hsl.h > .18 && hsl.h < .5) c.setHSL(hsl.h - (hsl.h - .24) * .45, Math.min(1, hsl.s * 1.05), hsl.l * 1.04);
      c.multiply(lawnTint);
      col.setXYZ(i, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
  }
  const lawnTint = new THREE.Color(1.06, 1, .8);
  function craft(color) {
    const hsl = {};
    color.getHSL(hsl);
    const cool = hsl.h > .52 && hsl.h < .9;
    if (hsl.l < .2) { color.setHSL(hsl.h, hsl.s * (cool ? .3 : .8), hsl.l + .2).lerp(umber, .45); return; }
    color.setHSL(hsl.h, hsl.s * (cool ? .3 : .85), hsl.l + (.64 - hsl.l) * .36);
    if (cool) color.lerp(greige, .3);
    color.lerp(warm, .08);
  }
  function restyle(root) {
    const plaster = painter.paint('plaster').map, ground = painter.paint('ground').map, paving = painter.paint('paving').map;
    root.traverse(obj => {
      if (!obj.isMesh) return;
      for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) {
        if (!m || done.has(m) || m.userData.v2) continue;
        done.add(m);
        // Untextured neon strips dim further by day; lit signs (textured) stay readable.
        if (m.isMeshBasicMaterial && m.toneMapped === false && m.blending !== THREE.AdditiveBlending) { if (!m.map) lit.add(m); continue; }
        if (!m.isMeshStandardMaterial) continue;
        if (obj.userData.terrain) { warmLawn(obj.geometry); paintOver(m, ground, { scale: .45, amount: .9, warmth: 1.2 }); continue; }
        if (m.userData.ground) { craft(m.color); m.color.lerp(sand, .3); if (!m.map) paintOver(m, paving, { scale: .5, amount: .7 }); else paintOver(m, plaster, { scale: .6, amount: .35 }); continue; }
        if (m.map) { paintOver(m, plaster, { scale: .8, amount: .35 }); continue; }
        craft(m.color);
        m.metalness = Math.min(m.metalness, .05);
        m.roughness = Math.max(m.roughness, .82);
        paintOver(m, plaster, { scale: .9, amount: .75 });
      }
    });
  }
  // After the atmosphere has set this frame's neon level: dim neon further by day, full after dark.
  function glowFor(night) {
    const f = .45 + .55 * night;
    for (const m of lit) if (!m.userData.porchKeep) m.color.multiplyScalar(f);
    mats.update(night);
  }

  // Soft round contact shadow for characters (replaces the hard dark disc).
  let blobTexture = null;
  function blob(opacity = .5) {
    if (!blobTexture) {
      const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
      const x = c.getContext('2d');
      const grad = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(0,0,0,1)'); grad.addColorStop(.45, 'rgba(0,0,0,.6)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = grad; x.fillRect(0, 0, 64, 64);
      blobTexture = track(new THREE.CanvasTexture(c));
    }
    const m = own(new THREE.MeshBasicMaterial({ map: blobTexture, color: '#2a1d24', transparent: true, opacity, depthWrite: false }));
    m.userData.v2 = true;
    return m;
  }

  // ---- Rocky's cottage --------------------------------------------------------------------------------
  // Cream lime plaster over a stone plinth, a timber frame, terracotta shingles, a brick chimney, flower boxes,
  // a painted name board that glows at night, and window glass that is the scene's "lights" material (so the
  // house still goes dark when Rocky sleeps). The door is the game's own animated doorway.
  function cottage(parent, place, { entranceGate, glow }) {
    const [x, z] = place.center;
    const [w, d, h] = place.size;
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = place.front[1] < 0 ? Math.PI : 0;
    parent.add(group);
    const lights = own(new THREE.MeshBasicMaterial({ color: place.color, toneMapped: false }));
    const S = shaper;
    const stone = mats.surface('stone'), plaster = mats.surface('plaster'), wood = mats.surface('planks', { normalScale: .5 }),
      shingles = mats.surface('shingles', { normalScale: 1 }), brick = mats.surface('brick');
    mesh(group, S.finish(S.box(w + .34, .34, d + .34, .06), { color: '#b9ad9c', tile: .8, groundY: 0, aoHeight: .3 }), stone, 0, .17, 0);
    mesh(group, S.finish(S.box(w, h - .2, d, .04), { color: '#f3e3c6', tile: 1.4, groundY: -(h - .2) / 2 - .3, aoHeight: 1.2 }), plaster, 0, .3 + (h - .2) / 2, 0);
    // Timber frame: corner posts, a sill beam and a band under the eaves.
    const timber = '#7b5238';
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
      mesh(group, S.finish(S.box(.16, h - .2, .16, .03), { color: timber, tile: .5, ao: .5 }), wood, sx * (w / 2 - .05), .3 + (h - .2) / 2, sz * (d / 2 - .05));
    for (const sz of [-1, 1]) {
      mesh(group, S.finish(S.box(w + .06, .14, .14, .03), { color: timber, tile: .5, ao: .3 }), wood, 0, h + .05, sz * (d / 2 + .01));
      mesh(group, S.finish(S.box(w + .06, .12, .12, .03), { color: timber, tile: .5, ao: .3 }), wood, 0, .36, sz * (d / 2 + .01));
    }
    for (const sx of [-1, 1]) mesh(group, S.finish(S.box(.14, .14, d + .06, .03), { color: timber, tile: .5, ao: .3 }), wood, sx * (w / 2 + .01), h + .05, 0);
    // Gable ends: plaster triangles with a timber king post.
    const rise = 1.15, top = h + .12;
    for (const sz of [-1, 1]) {
      const tri = new THREE.Shape(); tri.moveTo(-w / 2, 0); tri.lineTo(w / 2, 0); tri.lineTo(0, rise); tri.closePath();
      const gab = mesh(group, S.finish(S.extrude(tri, .12, .01), { color: '#efdcbc', tile: 1.4, ao: .2 }), plaster, 0, top, sz * (d / 2) - .06);
      mesh(group, S.finish(S.box(.12, rise * .8, .06, .02), { color: timber, tile: .5, ao: 0 }), wood, 0, top + rise * .4, sz * (d / 2 + .07));
      void gab;
    }
    // Shingle roof: two slabs meeting at a ridge, overhanging all round, with a rolled ridge cap.
    const slope = Math.atan2(rise, w / 2), run = Math.hypot(w / 2, rise) + .38;
    for (const side of [-1, 1]) {
      const slab = mesh(group, S.finish(S.box(run, .14, d + .7, .05), { color: '#c46a4b', tile: .7, ao: .35, under: .5 }), shingles,
        side * (run / 2 - .3) * Math.cos(slope), top + rise - (run / 2 - .3) * Math.sin(slope) + .1, 0);
      slab.rotation.z = -side * slope;
    }
    const ridge = mesh(group, S.finish(new THREE.CylinderGeometry(.09, .09, d + .74, 10), { color: '#9a4c36', uv: 'keep', ao: 0 }), mats.plain(.8), 0, top + rise + .1, 0);
    ridge.rotation.x = Math.PI / 2;
    // Chimney.
    mesh(group, S.finish(S.box(.42, 1.1, .42, .03), { color: '#b0644c', tile: .6, ao: .3 }), brick, w * .26, top + rise * .55 + .2, -d * .18);
    mesh(group, S.finish(S.box(.52, .1, .52, .03), { color: '#6f5a50', ao: 0 }), stone, w * .26, top + rise * .55 + .78, -d * .18);
    // Front: the doorway (game-owned), an arched timber surround, windows with boxes of flowers, a name board.
    const front = new THREE.Group(); front.position.z = d / 2; group.add(front);
    entranceGate(front, 'home', place, 0, 1.32);
    const arch = S.archShape(1.7, 2.35);
    const hole = S.archShape(1.42, 2.2); arch.holes.push(new THREE.Path(hole.getPoints(16)));
    mesh(front, S.finish(S.extrude(arch, .1, .02), { color: timber, uv: 'box', tile: .6, ao: .2 }), wood, 0, .12, .02);
    for (const sx of [-1, 1]) {
      const wx = sx * (w / 2 - .62);
      if (Math.abs(wx) < 1.05) continue;
      mesh(front, S.finish(S.box(.66, .74, .08, .02), { color: timber, ao: 0 }), wood, wx, 1.35, .04);
      mesh(front, g(new THREE.PlaneGeometry(.52, .6)), lights, wx, 1.35, .085);
      mesh(front, S.finish(S.box(.04, .6, .03), { color: '#5d3c2a', ao: 0 }), wood, wx, 1.35, .1);
      mesh(front, S.finish(S.box(.74, .16, .2, .03), { color: '#8a5a3c', ao: .2 }), wood, wx, .9, .13);
      for (let i = 0; i < 6; i++) {
        const bloom = ['#e9748a', '#f3c552', '#f6f0e4', '#b98ad8'][i % 4];
        mesh(front, S.finish(new THREE.IcosahedronGeometry(.07 + (i % 2) * .02, 1), { color: bloom, ao: .2, uv: 'keep' }), mats.plain(.9), wx - .28 + i * .11, 1.02 + (i % 2) * .03, .15);
      }
    }
    // Side windows.
    for (const sx of [-1, 1]) {
      const side = new THREE.Group(); side.position.set(sx * (w / 2), 0, 0); side.rotation.y = sx * Math.PI / 2; group.add(side);
      mesh(side, S.finish(S.box(.66, .74, .08, .02), { color: timber, ao: 0 }), wood, 0, 1.35, .04);
      mesh(side, g(new THREE.PlaneGeometry(.52, .6)), lights, 0, 1.35, .085);
    }
    const board = painter.signboard('ROCKY’S', 'HOUSE', { board: '#3d5a46', ink: '#f6e3b4', border: '#d6a456', width: 512, height: 170 });
    mesh(front, g(new THREE.PlaneGeometry(1.5, 1.5 / board.aspect)), mats.sign(board, { night: 1.8 }), 0, h - .05, .11);
    mesh(front, S.finish(S.box(1.6, 1.6 / board.aspect, .05, .02), { color: '#5a3a28', ao: 0 }), wood, 0, h - .05, .07);
    // Porch lantern (part of the house lights, so it goes off with them).
    const porch = mesh(front, g(new THREE.CylinderGeometry(.08, .07, .2, 8)), lights, -.98, 1.85, .2);
    porch.userData.porch = true;
    mesh(front, S.finish(S.box(.05, .05, .2), { color: '#3a2a24', ao: 0 }), mats.plain(.5, .3), -.98, 1.98, .12);
    // Doorstep and a little path mat.
    mesh(front, S.finish(S.box(1.4, .12, .6, .04), { color: '#b6a894', tile: .7, ao: .2 }), stone, 0, .06, .34);
    glow(parent, '#ffc77a', ...place.stop, 4.2, .26);
    return { lights, color: new THREE.Color(place.color), group };
  }

  // Ricky's kennel: painted planks, a shingle roof and his name board.
  function kennel(parent, { glow }) {
    const [x, z] = kennelSpot.center;
    const [w, d] = kennelSpot.size;
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = kennelSpot.facing < 0 ? Math.PI : 0;
    parent.add(group);
    const S = shaper, wood = mats.surface('planks', { normalScale: .6 });
    const plank = geo=>S.finish(geo,{color:'#c78a5a',tile:.6,aoHeight:.4});
    const front = new THREE.Shape();
    front.moveTo(-w / 2, 0); front.lineTo(-.2, 0); front.lineTo(-.2, .3);
    front.absarc(0,.3,.2,Math.PI,0,true);
    front.lineTo(.2,0); front.lineTo(w / 2,0); front.lineTo(w / 2,.6);
    front.lineTo(0,.95); front.lineTo(-w / 2,.6); front.closePath();
    const back = new THREE.Shape();
    back.moveTo(-w / 2,0); back.lineTo(w / 2,0); back.lineTo(w / 2,.6);
    back.lineTo(0,.95); back.lineTo(-w / 2,.6); back.closePath();
    const thickness=.07;
    mesh(group,plank(S.extrude(front,thickness,.012)),wood,0,.02,(d-thickness)/2);
    mesh(group,plank(S.extrude(back,thickness,.012)),wood,0,.02,-(d-thickness)/2);
    for (const side of [-1,1]) {
      mesh(group,plank(S.box(thickness,.6,d,.012)),wood,side*(w-thickness)/2,.32,0);
    }
    mesh(group,plank(S.box(w,.04,d,.01)),wood,0,.02,0);
    const slope = Math.atan2(.35, w / 2), run = Math.hypot(w / 2, .35) + .07;
    for (const side of [-1, 1]) {
      // Sit each slab on its gable edge: from the ridge (0, .97) down the slope, lifted by half its thickness.
      const cx = side * (run / 2 * Math.cos(slope) + .04 * Math.sin(slope));
      const cy = .97 - run / 2 * Math.sin(slope) + .04 * Math.cos(slope);
      const slab = mesh(group, S.finish(S.box(run, .07, d + .12, .025), { color: '#b8573f', tile: .4, ao: .3 }), mats.surface('shingles'), cx, cy, 0);
      slab.rotation.z = -side * slope;
    }
    const board = painter.signboard(pet.name.toUpperCase(), '', { board: '#f2e2c2', ink: '#6a3a28', border: '#8a5a3c', width: 256, height: 72, glowBorder: false });
    mesh(group, g(new THREE.PlaneGeometry(.42, .42 / board.aspect)), mats.sign(board, { night: .6 }), 0, .62, d / 2 + .017);
    glow(parent, '#ffc36b', x, z + kennelSpot.facing * .55, 2.2, .16);
  }

  // ---- CC0 model dressing (lazy) ---------------------------------------------------------------------
  // The free KayKit models come in once the town is up: market produce and crates, barrels by the pub, a garden
  // corner at Rocky's, street bits at the crossroads, and rocks, reeds and lilies along Hill Brook.
  let kit = null, dressing = null;
  function dress(scene, shade) {
    return loadKit({ painter, own }).then(loaded => {
      kit = loaded;
      dressing = new THREE.Group();
      dressing.name = 'storybook-dressing';
      const put = (name, x, z, { s = 2.6, ry = 0, y = null } = {}) => {
        const obj = kit.get(name);
        if (!obj) return null;
        obj.scale.setScalar(s);
        obj.rotation.y = ry;
        obj.position.set(x, y ?? surfaceAt(x, z), z);
        dressing.add(obj);
        return obj;
      };
      // Night Owl Market: produce crates and sacks either side of the door, a barrel and a cart.
      const market = landmarks.market;
      if (market) {
        const [mx, mz] = market.center, fz = mz + market.front[1] * (market.size[1] / 2 + .45);
        put('kk-crate_open', mx - 1.55, fz, { s: 2.8, ry: .1 });
        put('kk-crate_A_big', mx - 2.1, fz - .1, { s: 2.6, ry: .4 });
        put('kk-crate_A_small', mx - 2.1, fz - .1, { s: 2.6, ry: -.3, y: surfaceAt(mx - 2.1, fz) + .55 });
        put('kk-sack', mx + 1.55, fz, { s: 2.8, ry: -.6 });
        put('kk-crate_open', mx + 2.05, fz - .05, { s: 2.8, ry: -.12 });
        put('kk-barrel', mx + 2.55, fz + .15, { s: 2.6 });
        put('kk-wheelbarrow', mx + 3.2, fz + .9, { s: 2.6, ry: -1.2 });
      }
      // The Last Light: barrels stacked by the door.
      const pub = landmarks.pub;
      if (pub) {
        const [px, pz] = pub.center, fz = pz + pub.front[1] * (pub.size[1] / 2 + .4);
        put('kk-barrel', px + 1.6, fz, { s: 2.8 });
        put('kk-barrel', px + 2.1, fz + .1, { s: 2.8, ry: 1 });
        put('kk-crate_long_A', px - 1.9, fz, { s: 2.4, ry: Math.PI / 2 });
      }
      // Rocky's garden corner: a well, a water bucket and a run of fence.
      const home = landmarks.home;
      if (home) {
        const [hx, hz] = home.center;
        put('kk-building_well', hx - 3.1, hz - 1.0, { s: 1.9, ry: .5 });
        put('kk-bucket_water', hx - 2.45, hz - 1.9, { s: 2.6 });
        put('kk-barrel', hx + 1.85, hz + .9, { s: 2.6 });
        for (let i = 0; i < 3; i++) put('kk-fence_wood_straight', hx - 2.6 + i * 2.2, hz + 3.4, { s: .95, ry: Math.PI / 2 });
      }
      // Crossroads: benches, a hydrant and bins on the corners.
      put('cb-bench', -4.3, -3.4, { s: 4, ry: Math.PI / 2 });
      put('cb-bench', 4.3, 3.4, { s: 4, ry: -Math.PI / 2 });
      put('cb-firehydrant', 3.6, -3.3, { s: 3.6 });
      put('cb-trash_A', -3.6, 3.3, { s: 3.4 });
      // Hill Brook: rocks and reeds along both banks from the cottage up the valley, lilies on the water.
      const brook = waterways.find(r => r.id === 'brook');
      if (brook) {
        const line = brook.line;
        let k = 0;
        for (let i = 1; i < line.length - 1; i++) {
          const [px, pz] = line[i];
          if (pz < 2 || pz > 26 || onDeck([px, pz], 2.6)) continue;
          if (i % 2) continue;
          const [ax, az] = line[i - 1], [bx, bz] = line[i + 1];
          const len = Math.hypot(bx - ax, bz - az) || 1;
          const nx = (bz - az) / len, nz = -(bx - ax) / len;
          for (const side of [-1, 1]) {
            k++;
            const off = brook.width / 2 + .15 + (k % 3) * .25;
            const x = px + nx * off * side, zz = pz + nz * off * side;
            if (k % 3 === 0) put(`kk-waterplant_${'ABC'[k % 3]}`, x, zz, { s: 3.2, ry: k });
            else put(`kk-rock_single_${'ABCDE'[k % 5]}`, x, zz, { s: 1.5 + (k % 4) * .35, ry: k * 1.7, y: surfaceAt(x, zz) - .06 });
            if (k % 4 === 1) put(`kk-waterplant_${'ABC'[(k + 1) % 3]}`, px + nx * (brook.width / 2 - .1) * side, pz + nz * (brook.width / 2 - .1) * side, { s: 3, ry: k * .7, y: waterLevel - .05 });
          }
          if (i % 4 === 0) put(`kk-waterlily_${'AB'[i % 2]}`, px + nx * .3, pz + nz * .3, { s: 2.4, ry: i, y: waterLevel + .01 });
        }
      }
      scene.add(dressing);
      shade?.(dressing);
      return dressing;
    }).catch(error => { console.warn('Storybook models did not load', error); return null; });
  }

  // Crafted wall colours for the downtown buildings (the default look uses deep night tones).
  const walls = { relay: '#c9a27a', university: '#dcc6a2', kitchen: '#c97b5c', pub: '#9a5440', diner: '#8fae9f', market: '#7d9a6e' };
  return {
    walls, painter, ricky: rig => createRicky(rig), shaper, mats, veg, rocky, restyle, craft, glowFor, blob, cottage, kennel, dress,
    dispose() {
      for (const geo of geos) geo.dispose();
      rocky.dispose?.();
      dressing?.removeFromParent();
    }
  };
}
