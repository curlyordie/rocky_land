import * as THREE from 'three';
import { noise, stageNames } from './rocky-city.js';
import { stockBookWindows, stockStall } from './shelf-layouts.js';

// Low-poly art for the buildings Rocky puts up himself and the districts he opens.
// kit is the drawing toolkit from makeArt(): block, model, sign, glow, customGeo, windows, lantern, antenna, gable, rod,
// groundSurface, streetLamp, material. Everything here is drawn once per change and baked by the caller.

const ink = '#17172b';
const site = '#ffb347';

// One building, drawn in its own frame: local +z is the front (towards the road), x is along the road.
export function rockyBuilding(kit, parent, place) {
  const { block, sign, glow } = kit;
  const group = new THREE.Group();
  group.position.set(place.center[0], 0, place.center[1]);
  group.rotation.y = Math.atan2(place.front[0], place.front[1]);
  parent.add(group);
  const [sx, sz, h] = place.size;
  const w = place.front[0] ? sz : sx;
  const d = place.front[0] ? sx : sz;
  const stage = place.stage ?? 4;
  const seed = place.seed ?? 1;
  // Plinth and forecourt are there from day one.
  block(group, '#29273c', 0, .12, 0, w + .5, .24, d + .5);
  block(group, '#3a3550', 0, .05, d / 2 + .7, Math.min(w, 2.6), .1, 1.1);
  if (stage < 4) {
    constructionSite(kit, group, place, w, d, h, stage, seed);
  } else {
    const shape=shapes[place.kind] ?? shapes.studyhall;
    shape(kit,group,place,w,d,h,seed);
    plaque(kit, group, place, w, d);
    glow(parent, place.color, ...place.stop, 4.6, .36);
  }
  return group;
}

// Groundwork, then a frame, then walls rising inside scaffolding, then the roof going on. A crane stands over it all.
function constructionSite(kit, group, place, w, d, h, stage, seed) {
  const { block, sign, rod } = kit;
  // Hoarding round the plot, with hazard stripes.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const t = -w / 2 - .1 + (i + .5) * (w + .2) / 6;
      if (side > 0 && Math.abs(t) < .9) continue;
      block(group, i % 2 ? site : '#2b2838', t, .45, side * (d / 2 + .25), (w + .2) / 6 - .04, .7, .06);
    }
    block(group, '#2b2838', side * (w / 2 + .25), .45, 0, .06, .7, d + .5);
  }
  if (stage === 0) {
    block(group, '#5b4c43', -w * .2, .35, -d * .15, 1.2, .5, 1);
    block(group, '#7a6a5c', w * .22, .22, d * .1, .8, .3, .7);
  }
  const wallHeight = stage === 0 ? 0 : stage === 1 ? h * .25 : stage === 2 ? h * .7 : h;
  if (wallHeight > 0) {
    block(group, place.walls, 0, wallHeight / 2 + .24, 0, w * .92, wallHeight, d * .92);
    if (stage >= 2) kit.windows(group, w * .92, d * .92, Math.max(1, Math.floor((wallHeight - .4) / 1.21)), '#3a3650', seed);
  }
  if (stage === 3) block(group, '#3b3150', 0, h + .36, 0, w * .98, .2, d * .98);
  // Scaffolding: poles, ledgers and boards on the front and one side.
  if (stage >= 1) {
    const top = Math.max(1.6, (stage === 1 ? h * .9 : wallHeight) + .6);
    const poles = Math.max(3, Math.round(w / 1.3));
    for (let i = 0; i <= poles; i++) {
      const x = -w / 2 + i * w / poles;
      block(group, '#9c96ad', x, top / 2, d / 2 + .12, .06, top, .06);
      block(group, '#9c96ad', x, top / 2, d / 2 + .62, .06, top, .06);
    }
    for (let y = 1; y < top; y += 1.2) {
      block(group, '#8b85a0', 0, y, d / 2 + .12, w + .1, .05, .05);
      block(group, '#8b85a0', 0, y, d / 2 + .62, w + .1, .05, .05);
      block(group, '#7b5a3e', 0, y + .04, d / 2 + .37, w, .04, .45);
    }
    rod(group, '#8b85a0', [-w / 2, .2, d / 2 + .62], [w / 2, top - .3, d / 2 + .62], .04);
    // A tower crane: mast, jib, counterweight and a warning light.
    const cx = w / 2 + .9, cz = -d / 2 + .4, mast = h + 3.2;
    block(group, '#ffb347', cx, mast / 2, cz, .26, mast, .26);
    block(group, '#ffb347', cx - w * .6, mast, cz, w * 1.2 + 2.4, .16, .2);
    block(group, '#4e4a5e', cx + .9, mast - .2, cz, .7, .4, .5);
    block(group, '#2f2b3e', cx - .2, mast - .6, cz, .6, .5, .5);
    block(group, '#ff4d5e', cx - w * 1.2 - 1.1, mast + .1, cz, .12, .12, .12, true);
    block(group, '#2a2838', cx - w * .7, mast - 1.2, cz, .03, 2.2, .03);
    block(group, place.color, cx - w * .7, mast - 2.35, cz, .4, .2, .3);
  }
  // The site board: name, what it will be, and the stage.
  block(group, ink, -w / 2 + .9, 1.05, d / 2 + .95, 1.7, .95, .06);
  block(group, '#4e4a5e', -w / 2 + .3, .55, d / 2 + .95, .06, 1.1, .06);
  block(group, '#4e4a5e', -w / 2 + 1.5, .55, d / 2 + .95, .06, 1.1, .06);
  sign(group, place.sign, `${stageNames[stage]?.toUpperCase() ?? ''} · BY ROCKY`, site, -w / 2 + .9, 1.05, d / 2 + .99, 1.6, .5);
  block(group, site, 0, .26, d / 2 + .26, .9, .06, .05, true);
}

// The "built by Rocky" plaque on a post by the door.
function plaque(kit, group, place, w, d) {
  const { block, sign } = kit;
  const x = Math.min(w / 2 - .2, 1.7);
  block(group, '#3d3853', x, .55, d / 2 + 1.05, .07, 1.1, .07);
  block(group, '#b08a4e', x, 1.12, d / 2 + 1.05, .7, .42, .05);
  sign(group, 'BUILT BY ROCKY', place.sign, '#ffd28c', x, 1.12, d / 2 + 1.08, .62, .34);
}

// Common pieces.
function body(kit, group, place, w, d, h, seed, { windows = true, trim = true } = {}) {
  const { block } = kit;
  const facade=new THREE.Group();
  facade.position.z=d/2;
  group.add(facade);
  kit.entranceShell(facade,place.walls,w,d,h,.24);
  block(group, '#27243d', 0, h + .34, 0, w + .2, .2, d + .2);
  if (trim) {
    block(group, place.color, 0, h + .44, d / 2 + .11, w + .2, .06, .06, true);
    block(group, place.color, 0, h + .44, -d / 2 - .11, w + .2, .06, .06, true);
  }
  if (windows) kit.windows(group, w, d, Math.max(1, Math.min(4, Math.floor(h / 1.2))), place.color, seed,0);
}
function door(kit, group, place, d, width = 1.3) {
  const { block } = kit;
  kit.entranceGate(group,place.id,place,d/2,width);
  block(group, place.color, 0, .25, d / 2 + .14, width + .2, .07, .12, true);
  block(group, place.color, -width / 2 - .05, 1.0, d / 2 + .12, .06, 1.5, .08, true);
  block(group, place.color, width / 2 + .05, 1.0, d / 2 + .12, .06, 1.5, .08, true);
}
function frontSign(kit, group, place, w, d, y, offset=.1) {
  kit.sign(group, place.sign, place.suffix, place.color, 0, y, d / 2 + offset, Math.min(w - .3, 4.6), .9);
}
function columns(kit, group, place, w, d, h, count = 4, color = '#d8cfe6') {
  const { block } = kit;
  for (let i = 0; i < count; i++) {
    const x = -w / 2 + .45 + i * (w - .9) / (count - 1);
    if (Math.abs(x)<.95) continue;
    block(group, color, x, h / 2 + .24, d / 2 + .45, .3, h, .3);
  }
  block(group, '#3a3550', 0, .3, d / 2 + .6, w + .2, .12, 1.1);
  block(group, color, 0, h + .3, d / 2 + .45, w + .1, .2, .5);
}
function tree(kit, parent, x, z, scale = 1, color = '#5fb06a') {
  const { model, customGeo } = kit;
  model(parent, customGeo(new THREE.CylinderGeometry(.06, .1, .8 * scale, 5)), '#6b4c3b', [x, .4 * scale + .2, z]);
  model(parent, customGeo(new THREE.IcosahedronGeometry(.5 * scale, 0)), color, [x, 1.05 * scale + .2, z]);
}

const shapes = {
  observatory(kit, g, p, w, d, h, seed) {
    const { model, customGeo, block } = kit;
    body(kit, g, p, w, d, h * .7, seed);
    door(kit, g, p, d);
    const r = Math.min(w, d) * .42;
    model(g, customGeo(new THREE.CylinderGeometry(r, r, .5, 12)), '#4a4670', [0, h * .7 + .55, 0]);
    model(g, customGeo(new THREE.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2)), '#b9b4d8', [0, h * .7 + .8, 0]);
    const slit = block(g, ink, 0, h * .7 + .8 + r * .55, r * .3, .35, r * 1.1, .2);
    slit.rotation.x = -.6;
    const scope = block(g, p.color, 0, h * .7 + .9 + r * .8, r * .55, .18, .18, 1.1, true);
    scope.rotation.x = -.7;
    frontSign(kit, g, p, w, d, h * .7 - .2);
  },
  aquarium(kit, g, p, w, d, h, seed) {
    const { block, model, customGeo } = kit;
    body(kit, g, p, w, d, h, seed, { windows: false });
    // A big glowing tank for a front wall, with fish.
    for(const side of [-1,1]) block(g,'#1a4b66',side*(w*.215+.46),h*.45+.24,d/2+.06,w*.43-.92,h*.62,.1,true);
    for (let i = 0; i < 9; i++) {
      const fish = block(g, ['#ffd36b', '#ff7a7a', '#9dff6a', '#ffffff'][i % 4], -w * .36 + noise(seed, i) * w * .72,
        .5 + noise(seed, i + 20) * h * .55, d / 2 + .13, .22, .1, .03, true);
      fish.rotation.z = (noise(seed, i + 40) - .5) * .6;
    }
    const roof = model(g, customGeo(new THREE.CylinderGeometry(d / 2, d / 2, w + .1, 10, 1, false, 0, Math.PI)), '#3a6f8c', [0, h + .34, 0]);
    roof.rotation.z = Math.PI / 2;
    door(kit, g, p, d, 1);
    frontSign(kit, g, p, w, d, h + .2);
  },
  garden(kit, g, p, w, d, h, seed) {
    const { block, model, customGeo } = kit;
    for(const side of [-1,1]) block(g,p.walls,side*(w+1.6)/4,.55,0,(w-1.6)/2,.6,d);
    // Glass house: lit pale frame and panes.
    const glass = kit.material('#9fe7c4', true);
    for (const side of [-1, 1]) {
      const pane = model(g, kit.unit, glass, [side * w / 4.2, h * .62 + .5, 0], [w / 2 + .2, .05, d]);
      pane.rotation.z = -side * .55;
    }
    for (let i = 0; i <= 4; i++) block(g, '#e8f7ee', -w / 2 + i * w / 4, h * .4 + .6, 0, .05, h * .8, d + .02);
    for (let i = 0; i < 5; i++) tree(kit, g, -w / 2 + .6 + i * (w - 1.2) / 4, (noise(seed, i) - .5) * d * .5, .8 + noise(seed, i + 9) * .4,
      ['#5fb06a', '#7ad66f', '#3f8f6a', '#c4ff8a'][i % 4]);
    door(kit, g, p, d, 1);
    frontSign(kit, g, p, w, d, h * .62 + 1.25);
  },
  zoo(kit, g, p, w, d, h, seed) {
    const { block } = kit;
    body(kit, g, { ...p }, w * .55, d, h, seed);
    door(kit, g, p, d, 1);
    // A paddock beside it, fenced, with a tree and a very patient animal.
    const px = w * .25;
    for (let i = 0; i < 5; i++) block(g, '#8c6a4a', px - w * .2 + i * w * .1, .45, d / 2, .07, .5, .07);
    block(g, '#8c6a4a', px, .6, d / 2, w * .45, .06, .05);
    block(g, '#5f8f4a', px, .08, 0, w * .45, .04, d * .9);
    tree(kit, g, px + .6, -d * .25, 1.2);
    block(g, '#ffd36b', px - .4, .55, .2, .9, .45, .35);
    block(g, '#ffd36b', px - .9, 1.1, .2, .22, 1.0, .22);
    block(g, '#ffd36b', px - 1.05, 1.62, .2, .4, .2, .22);
    kit.sign(g, p.sign, p.suffix, p.color, -w * .22, h + .9, d / 2 + .1, Math.min(w * .55, 3.4), .8);
  },
  musichall(kit, g, p, w, d, h, seed) {
    const { model, customGeo, block } = kit;
    body(kit, g, p, w, d, h * .75, seed);
    const shell = model(g, customGeo(new THREE.CylinderGeometry(w / 2, w / 2, d, 12, 1, false, -Math.PI / 2, Math.PI)), '#e9dff2', [0, h * .75 + .34, 0], [1, .55, 1]);
    shell.rotation.x = Math.PI / 2;
    shell.rotation.z = Math.PI / 2;
    // A big lit note.
    block(g, p.color, w / 2 - .7, h * .75 + 1.1, d / 2 + .1, .12, 1, .08, true);
    block(g, p.color, w / 2 - .85, h * .75 + .62, d / 2 + .1, .35, .25, .08, true);
    for (const x of [-w / 2 + .5, w / 2 - .5]) kit.lantern(g, p.color, x, 1.9, d / 2 + .4);
    door(kit, g, p, d, 1.6);
    frontSign(kit, g, p, w, d, h * .75 - .25);
  },
  gallery(kit, g, p, w, d, h, seed) {
    const { block } = kit;
    body(kit, g, { ...p, walls: '#6d6482' }, w, d, h, seed, { windows: false });
    // Framed pictures across the front.
    for (let i = 0; i < 3; i++) {
      const x = -w / 2 + .9 + i * (w - 1.8) / 2;
      if (Math.abs(x) < .8) continue;
      block(g, '#c9a96e', x, h * .55, d / 2 + .05, 1.1, 1.3, .05);
      block(g, ['#ff7a7a', '#7ad7ff', '#ffd36b', '#b98cff'][(seed + i) % 4], x, h * .55, d / 2 + .08, .9, 1.1, .03, true);
    }
    block(g, '#ffffff', 0, h + .55, 0, w * .5, .3, d * .5, true);
    door(kit, g, p, d, 1.2);
    frontSign(kit, g, p, w, d, h + .9);
  },
  library(kit, g, p, w, d, h, seed) {
    const { block } = kit;
    body(kit, g, p, w, d, h, seed, { windows: false });
    // Tall windows filled with shelves of varied book spines.
    const spots = [];
    for (let i = 0; i < 4; i++) {
      const x = -w / 2 + .7 + i * (w - 1.4) / 3;
      if (Math.abs(x) >= .8) spots.push([x, h * .5, d / 2 + .02, .8, h * .56]);
    }
    stockBookWindows(kit.shelves, g, spots, seed + 3);
    columns(kit, g, p, w, d, h, 4);
    kit.gable(g, '#d8cfe6', 0, h + .4, d / 2 + .7, w + .1, 1, 1);
    door(kit, g, p, d, 1.1);
    frontSign(kit, g, p, w, d, h * .85, .62);
  },
  museum(kit, g, p, w, d, h, seed) {
    const { model, customGeo } = kit;
    body(kit, g, p, w, d, h, seed, { windows: false });
    columns(kit, g, p, w, d, h, 5, '#efe3c6');
    kit.gable(g, '#efe3c6', 0, h + .4, d / 2 + .7, w + .1, 1.1, 1);
    model(g, customGeo(new THREE.SphereGeometry(Math.min(w, d) * .3, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2)), '#b7a98d', [0, h + .45, -d * .1]);
    door(kit, g, p, d, 1.3);
    frontSign(kit, g, p, w, d, h * .82, .62);
  },
  stadium(kit, g, p, w, d, h, seed) {
    const { model, customGeo, block } = kit;
    const stands = kit.own(new THREE.MeshStandardMaterial({ color: p.walls, roughness: .82, metalness: .12, flatShading: true, side: THREE.DoubleSide }));
    model(g, customGeo(new THREE.CylinderGeometry(1, 1.12, 1, 16, 1, true)), stands, [0, h / 2 + .24, 0], [w / 2, h, d / 2]);
    model(g, customGeo(new THREE.CylinderGeometry(1, 1, .05, 16)), '#3f8f4a', [0, .3, 0], [w / 2 - .3, 1, d / 2 - .3]);
    block(g, '#ffffff', 0, .34, 0, .05, .02, d - 1.2, true);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      block(g, '#4e4a5e', x * w * .42, (h + 2) / 2, z * d * .42, .12, h + 2, .12);
      block(g, '#fffbe0', x * w * .42, h + 2.05, z * d * .42, .5, .3, .2, true);
    }
    kit.sign(g, p.sign, p.suffix, p.color, 0, h + .9, d / 2 + .05, Math.min(w - .3, 4.4), .85);
    door(kit,g,p,d,1.35);
  },
  workshop(kit, g, p, w, d, h, seed) {
    const { block, model, customGeo } = kit;
    body(kit, g, p, w, d, h, seed, { trim: false });
    // Sawtooth roof.
    for (let i = 0; i < 3; i++) {
      const tooth = block(g, '#5c5676', -w / 3 + i * w / 3, h + .7, 0, w / 3, .08, d);
      tooth.rotation.z = .5;
      block(g, p.color, -w / 3 + i * w / 3 + w / 7, h + .7, 0, .05, .7, d - .1, true);
    }
    door(kit,g,p,d,1.65);
    const gear = model(g, customGeo(new THREE.CylinderGeometry(.5, .5, .1, 8)), p.color, [w / 2 - .8, h - .3, d / 2 + .1], [1, 1, 1], true);
    gear.rotation.x = Math.PI / 2;
    frontSign(kit, g, p, w, d, h - .3);
  },
  radiotower(kit, g, p, w, d, h, seed) {
    const { block, rod } = kit;
    body(kit, g, p, w, d, h * .6, seed);
    door(kit, g, p, d, 1);
    const top = h * .6 + 6;
    for (const [x, z] of [[-.4, -.4], [.4, -.4], [-.4, .4], [.4, .4]]) rod(g, '#8f89a8', [x * 2, h * .6 + .4, z * 2 - .4], [x * .3, top, z * .3 - .4], .06);
    for (let y = h * .6 + 1; y < top; y += .9) block(g, '#8f89a8', 0, y, -.4, .8 * (1 - (y - h * .6) / 7), .04, .04);
    block(g, '#ff4d5e', 0, top + .1, -.4, .2, .2, .2, true);
    block(g, p.color, 0, top - 2, -.4, .14, .14, .14, true);
    frontSign(kit, g, p, w, d, h * .6 - .2);
  },
  foodhall(kit, g, p, w, d, h, seed) {
    const { block } = kit;
    body(kit, g, p, w, d, h, seed);
    for (let i = 0; i < 8; i++) {
      const stripe = block(g, i % 2 ? '#f4f1ea' : p.color, -w / 2 + (i + .5) * w / 8, 2.25, d / 2 + .5, w / 8, .06, 1.1, i % 2 === 0);
      stripe.rotation.x = .35;
    }
    for (let i = 0; i < 4; i++) kit.lantern(g, i % 2 ? '#ffc479' : p.color, -w / 2 + .7 + i * (w - 1.4) / 3, 2.6, d / 2 + .9);
    stockStall(kit.shelves, g, [-w * .38, -w * .25, w * .25, w * .38], d / 2 + .55, seed);
    door(kit, g, p, d, 1.3);
    frontSign(kit, g, p, w, d, h - .2);
  },
  teahouse(kit, g, p, w, d, h, seed) {
    const { model, customGeo } = kit;
    body(kit, g, p, w, d, h, seed);
    const roof = model(g, customGeo(new THREE.ConeGeometry(1, 1, 4)), '#3b3150', [0, h + .95, 0], [w * .82, 1.2, d * .82]);
    roof.rotation.y = Math.PI / 4;
    const cap = model(g, customGeo(new THREE.ConeGeometry(1, 1, 4)), p.color, [0, h + 1.75, 0], [.4, .6, .4], true);
    cap.rotation.y = Math.PI / 4;
    for (const x of [-w / 2 + .4, w / 2 - .4]) kit.lantern(g, p.color, x, 1.9, d / 2 + .35);
    door(kit, g, p, d, 1.1);
    frontSign(kit, g, p, w, d, h - .25);
  },
  travelhouse(kit, g, p, w, d, h, seed) {
    const { model, customGeo, block } = kit;
    body(kit, g, p, w, d, h, seed);
    model(g, customGeo(new THREE.CylinderGeometry(.12, .2, .6, 6)), '#4e4a5e', [0, h + .65, 0]);
    model(g, customGeo(new THREE.IcosahedronGeometry(.85, 1)), '#4fa3ff', [0, h + 1.6, 0], [1, 1, 1], true);
    for (let i = 0; i < 3; i++) block(g, ['#ff7a7a', '#ffd36b', '#9dff6a'][i], -w / 2 + .5 + i * .4, h + .9, d / 2, .3, .2, .02, true);
    door(kit, g, p, d, 1.1);
    frontSign(kit, g, p, w, d, h - .25);
  },
  lab(kit, g, p, w, d, h, seed) {
    const { model, customGeo, block } = kit;
    body(kit, g, p, w, d, h, seed);
    for (let i = 0; i < 3; i++) {
      model(g, customGeo(new THREE.CylinderGeometry(.35, .35, 1.2, 8)), '#7f8aa6', [-w / 2 + .8 + i * .9, h + .95, -d * .2]);
      model(g, customGeo(new THREE.SphereGeometry(.35, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2)), p.color, [-w / 2 + .8 + i * .9, h + 1.55, -d * .2], [1, 1, 1], true);
    }
    block(g, '#6b7790', 0, h + .6, d * .2, w * .8, .1, .1);
    kit.antenna(g, p.color, w / 2 - .6, h + .3, 0);
    door(kit, g, p, d, 1.2);
    frontSign(kit, g, p, w, d, h - .25);
  },
  curiosity(kit, g, p, w, d, h, seed) {
    const { block } = kit;
    // A crooked little tower of mismatched floors.
    let y = .24;
    for (let i = 0; i < 3; i++) {
      const fh = h / 3 + .2;
      const floor = block(g, i % 2 ? p.walls : '#5a4670', (noise(seed, i) - .5) * .4, y + fh / 2, 0, w * (1 - i * .12), fh, d * (1 - i * .12));
      floor.rotation.y = (noise(seed, i + 5) - .5) * .25;
      block(g, p.color, 0, y + fh * .55, d * (1 - i * .12) / 2 + .03, .5, .4, .03, true);
      y += fh;
    }
    kit.lantern(g, p.color, w / 2 - .3, 1.9, d / 2 + .3);
    door(kit, g, p, d, 1);
    kit.sign(g, p.sign, p.suffix, p.color, 0, y + .5, 0, Math.min(w, 3.6), .8);
  },
  cinema(kit, g, p, w, d, h, seed) {
    const { block } = kit;
    body(kit, g, p, w, d, h, seed, { windows: false });
    block(g, '#1e1d32', 0, 2.4, d / 2 + .55, w * .9, .35, 1.1);
    for (let i = 0; i < 12; i++) block(g, '#fff2b0', -w * .43 + i * w * .86 / 11, 2.24, d / 2 + 1.08, .08, .08, .04, true);
    for (const x of [-w / 2 + .7, w / 2 - .7]) {
      block(g, '#c9a96e', x, 1.2, d / 2 + .05, .9, 1.3, .05);
      block(g, ['#ff7a7a', '#7ad7ff', '#b98cff'][(seed + (x > 0 ? 1 : 0)) % 3], x, 1.2, d / 2 + .08, .75, 1.1, .03, true);
    }
    door(kit, g, p, d, 1.2);
    frontSign(kit, g, p, w, d, h - .3);
  },
  newsroom(kit, g, p, w, d, h, seed) {
    const { block } = kit;
    body(kit, g, p, w, d, h, seed);
    block(g, '#101020', 0, h - .5, d / 2 + .1, w, .35, .08);
    for (let i = 0; i < 14; i++) block(g, i % 3 ? '#ff4d5e' : '#ffd36b', -w / 2 + .2 + i * (w - .4) / 13, h - .5, d / 2 + .15, .14, .14, .02, true);
    kit.antenna(g, p.color, -w / 2 + .5, h + .3, -d / 4);
    kit.antenna(g, p.color, w / 2 - .5, h + .3, -d / 4);
    door(kit, g, p, d, 1.2);
    frontSign(kit, g, p, w, d, h - 1.1);
  },
  lighthouse(kit, g, p, w, d, h, seed) {
    const { model, customGeo, block } = kit;
    body(kit, g, p, w, d, 1.6, seed);
    const tall = h + 3;
    for (let i = 0; i < 5; i++) model(g, customGeo(new THREE.CylinderGeometry(.7 - i * .06, .76 - i * .06, tall / 5, 10)), i % 2 ? '#f4f1ea' : '#ff6d5e', [0, 1.84 + (i + .5) * tall / 5, -d * .15]);
    model(g, customGeo(new THREE.CylinderGeometry(.5, .5, .6, 10)), p.color, [0, 1.84 + tall + .3, -d * .15], [1, 1, 1], true);
    model(g, customGeo(new THREE.ConeGeometry(.6, .5, 10)), '#3b3150', [0, 1.84 + tall + .85, -d * .15]);
    door(kit, g, p, d, 1);
    kit.sign(g, p.sign, p.suffix, p.color, 0, 1.3, d / 2 + .1, Math.min(w - .3, 3.6), .7);
  },
  studyhall(kit, g, p, w, d, h, seed) {
    body(kit, g, p, w, d, h, seed);
    kit.antenna(g, p.color, w / 4, h + .3, -d / 4);
    door(kit, g, p, d, 1.2);
    frontSign(kit, g, p, w, d, h - .25);
  }
};

// A district Rocky has opened: ground, a road down the middle, pavements, lamps, and a gateway sign.
export function drawDistrict(kit, parent, info) {
  const { block, groundSurface, streetLamp, sign } = kit;
  // The street runs from info.start along info.axis; the land either side is already levelled by the terrain.
  const [sx, sz] = info.start, [ex, ez] = info.end, [dx, dz] = info.axis;
  const length = Math.hypot(ex - sx, ez - sz);
  const [rl, rt, rr, rb] = info.roadRect;
  // Pavements, then the road on top.
  groundSurface(parent, 'paving', (rl + rr) / 2, (rt + rb) / 2, rr - rl + (dx ? 0 : 3.4), rb - rt + (dz ? 0 : 3.4), .03);
  groundSurface(parent, 'asphalt', (rl + rr) / 2, (rt + rb) / 2, rr - rl, rb - rt, .045);
  // A turning circle at the far end.
  groundSurface(parent, 'asphalt', ex, ez, 6.4, 6.4, .046);
  for (let along = 1; along < length - 2; along += 3.4) {
    const x = sx + dx * along, z = sz + dz * along;
    block(parent, '#7c5d77', x, .06, z, dx ? .9 : .06, .015, dx ? .06 : .9);
  }
  // Paved forecourts on each plot, so a new building has somewhere to stand.
  for (const plot of info.plots) {
    const [px, pz] = plot.center, [fx, fz] = plot.front;
    groundSurface(parent, 'paving', px + fx * 2.6, pz + fz * 2.6, fx ? 1.6 : 4.4, fz ? 1.6 : 4.4, .035);
  }
  const lampColors = ['#ff91a8', '#67dffe', '#a9a2ff', '#ffae6c', '#76e3d1'];
  let n = 0;
  for (let along = 3; along < length - 1; along += 7) {
    for (const side of [-1, 1]) {
      const x = sx + dx * along - dz * side * 3.1, z = sz + dz * along + dx * side * 3.1;
      streetLamp(parent, x, z, lampColors[(n++ + info.index) % lampColors.length], dz ? side : 1);
    }
  }
  // Gateway over the road where the street leaves the main road.
  const gx = sx + dx * .8, gz = sz + dz * .8;
  for (const side of [-1, 1]) block(parent, '#55526a', gx - dz * side * 2.7, 2.3, gz + dx * side * 2.7, .18, 4.6, .18);
  const bar = block(parent, '#303044', gx, 4.55, gz, dz ? 5.6 : .25, .18, dz ? .25 : 5.6);
  const rotation = dz ? (dz > 0 ? 0 : Math.PI) : (dx > 0 ? Math.PI / 2 : -Math.PI / 2);
  sign(parent, info.name.toUpperCase(), 'BUILT BY ROCKY', '#ffd28c', gx - dx * .14, 4.15, gz - dz * .14, 4.2, .85, rotation);
  return bar;
}
