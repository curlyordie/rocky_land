import { excavationDepth } from './dig-sites.js';
import * as THREE from 'three';
import { bridges, cottages, downtown, heightAt, lake, lakeInlet, lookout, mapBounds, pavedCore, pier, pond, riverLevel, roads, waterDistance, waterLevel, waterways } from './world-map.js';
import { cityTrees } from './navigation.js';
import { cottagePlaces, landmarks } from './world-config.js';
import { gardenPlots } from './life-world.js';

// The land under the town: rolling ground, roads and paths that follow it, the lake, river and brook, bridges, the pier,
// the suburb cottages, the parks, the lookout on the hill and the trees. Drawn once; static parts are baked by the caller.
// kit: { model, block, sign, glow, glowBatch, material, customGeo, useTexture, own, props, groundSurface }

const extent = [mapBounds[0] - 34, mapBounds[1] - 34, mapBounds[2] + 34, mapBounds[3] + 34];
const greens = ['#37793f', '#3d8344', '#31723a', '#458a49', '#2b6a36'];
const c = hex => new THREE.Color(hex);
const hash = (x, z) => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };

// One grid of ground, flat-shaded so the slopes read as low-poly facets, coloured by what it is: lawn, meadow, bank, hilltop.
// 0 inside town, rising to 1 well outside the map.
function edgeHaze(x, z) {
  const [l, t, r, b] = mapBounds;
  // Distance past the nearest edge, and into a corner (diagonally), blended so the fade follows a rounded outline.
  const ox = Math.max(l - x, x - r, 0), oz = Math.max(t - z, z - b, 0);
  const out = Math.hypot(ox, oz) * .7 + Math.max(ox, oz) * .3;
  const f = Math.max(0, Math.min(1, (out + 6) / 24));
  return f * f * (3 - 2 * f);
}

function terrainMesh(kit, snow=false, digs=[]) {
  const step = 1;
  const cols = Math.round((extent[2] - extent[0]) / step), rows = Math.round((extent[3] - extent[1]) / step);
  const positions = [], colors = [];
  const tmp = new THREE.Color();
  const heights = [];
  const holes = new Map();
  for (const dig of digs) {
    const [x, z] = dig.point;
    if (dig.kind !== 'excavation') {
      holes.set(x + ',' + z, .38);
      continue;
    }
    for (let dz = Math.ceil(z - dig.radius); dz <= z + dig.radius; dz++) {
      for (let dx = Math.ceil(x - dig.radius); dx <= x + dig.radius; dx++) {
        const depth = excavationDepth(dig, dx, dz);
        if (depth <= 0) continue;
        const key = dx + ',' + dz;
        holes.set(key, Math.max(depth, holes.get(key) ?? 0));
      }
    }
  }
  for (let r = 0; r <= rows; r++) for (let q = 0; q <= cols; q++) {
    const x = extent[0] + q * step, z = extent[1] + r * step;
    heights.push(heightAt(x,z)-(holes.get(x+','+z) ?? 0));
  }
  const H = (q, r) => heights[r * (cols + 1) + q];
  const colorAt = (x, z, y) => {
    const wd = waterDistance([x, z]);
    // Soft drifts of lighter and darker lawn rather than a speckle, plus a whisper of per-facet variation.
    const drift = .5 + .25 * Math.sin(x * .09 + z * .05) + .25 * Math.sin(z * .13 - x * .04 + 1.7);
    tmp.copy(c(greens[2])).lerp(c(greens[3]), drift).multiplyScalar(.97 + hash(x, z) * .06);
    // Meadows a little warmer, the hill a little paler as it climbs.
    tmp.lerp(c('#8fbf5a'), Math.max(0, Math.min(.35, (y - .6) * .08)));
    if (y > 4) tmp.lerp(c('#9aa58a'), Math.min(.4, (y - 4) * .12));
    if (wd < 1.6) tmp.lerp(c('#c9b38a'), 1 - Math.max(0, wd) / 1.6);
    if (wd < 0) tmp.copy(c('#3d4f52'));
    else if (snow && wd>.2) tmp.lerp(c('#dbe4ee'),.74+.23*hash(x,z));
    // Far out past the edge of town the ground turns hazy and melts into the sky, so the map has no hard edge.
    const haze = edgeHaze(x, z);
    if (haze > 0) tmp.lerp(c('#a9cfe8'), Math.min(1, haze * 1.05));
    return tmp;
  };
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
    const x0 = extent[0] + q * step, z0 = extent[1] + r * step, x1 = x0 + step, z1 = z0 + step;
    const quad = [[x0, H(q, r), z0], [x0, H(q, r + 1), z1], [x1, H(q + 1, r + 1), z1], [x1, H(q + 1, r), z0]];
    const flip = (q + r) % 2;
    const tris = flip ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 3], [1, 2, 3]];
    for (const tri of tris) {
      const cx = tri.reduce((s, i) => s + quad[i][0], 0) / 3, cz = tri.reduce((s, i) => s + quad[i][2], 0) / 3, cy = tri.reduce((s, i) => s + quad[i][1], 0) / 3;
      const dirt=tri.some(i=>holes.has(quad[i][0]+','+quad[i][2]));
      const col = dirt ? c('#624835') : colorAt(cx,cz,cy);
      for (const i of tri) { positions.push(...quad[i]); colors.push(col.r, col.g, col.b); }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const m = kit.own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .93, metalness: 0, flatShading: true }));
  const mesh = new THREE.Mesh(kit.customGeo(geo), m);
  mesh.userData.terrain = true; mesh.userData.dynamic = true;
  return mesh;
}

// A flat strip along a polyline. lift(x,z) gives the height of each edge vertex.
function ribbon(line, width, lift, { loop = false, uvScale = 4 } = {}) {
  const positions = [], uvs = [], index = [];
  let run = 0;
  const pts = loop ? [...line, line[0]] : line;
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
    let dx = next[0] - prev[0], dz = next[1] - prev[1];
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const [x, z] = pts[i];
    if (i) run += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
    for (const side of [-1, 1]) {
      const px = x - dz * side * width / 2, pz = z + dx * side * width / 2;
      positions.push(px, lift(px, pz, i), pz);
      uvs.push((side + 1) / 2 * width / uvScale, run / uvScale);
    }
    if (i) { const a = (i - 1) * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

function waterMaterial(kit) {
  const clock = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: { clock },
    vertexShader: `varying vec3 wp; void main(){ wp=(modelMatrix*vec4(position,1.0)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.0); }`,
    fragmentShader: `
      varying vec3 wp; uniform float clock;
      void main(){
        vec2 q=wp.xz;
        float low=sin(q.x*1.1+q.y*.9+clock*.8);
        float current=sin(q.x*.6-q.y*1.7+clock*1.2+low*.8);
        float grain=sin(q.x*5.3+q.y*4.1+clock*1.7);
        float broken=.35+.65*pow(sin(q.x*3.1+q.y*2.2+current*1.7)*.5+.5,2.);
        float reflection=pow(clamp((current+grain*.22)*.5+.5,0.,1.),8.)*broken;
        vec3 water=mix(vec3(.05,.16,.22),vec3(.07,.24,.3),.45+low*.2);
        water+=vec3(.2,.45,.5)*reflection*.35;
        gl_FragColor=vec4(water,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  kit.own(material);
  return { material, clock };
}

export function drawLand(kit, set, scene) {
  const { model, props, material, customGeo, own } = kit;
  const ground = new THREE.Group();
  set.add(ground);
  let snow=false, digs=[];
  let terrain=terrainMesh(kit);
  ground.add(terrain);
  // Everything planted on the ground goes in a group lifted to the ground height there.
  const at = (x, z, lift = 0, parent = set) => { const g = new THREE.Group(); g.position.set(x, heightAt(x, z) + lift, z); parent.add(g); return g; };

  // ---- Water --------------------------------------------------------------------------------
  const water = waterMaterial(kit);
  const lakeMesh = new THREE.Mesh(customGeo(new THREE.CircleGeometry(lake.radius + .9, 64)), water.material);
  lakeMesh.rotation.x = -Math.PI / 2;
  lakeMesh.position.set(lake.center[0], waterLevel, lake.center[1]);
  scene.add(lakeMesh);
  const inlet = new THREE.Mesh(customGeo(new THREE.CircleGeometry(lakeInlet.radius + .5, 48)), water.material);
  inlet.rotation.x = -Math.PI / 2;
  inlet.position.set(lakeInlet.center[0],waterLevel+.001,lakeInlet.center[1]);
  inlet.visible=false;
  scene.add(inlet);
  function rebuildGround() {
    terrain.removeFromParent();
    kit.releaseTerrain(terrain);
    terrain=terrainMesh(kit,snow,digs);
    ground.add(terrain);
    return terrain;
  }
  scene.userData.updateDigs=items=>{
    digs=items;
    return rebuildGround();
  };
  scene.userData.updateInlet=open=>{
    if (inlet.visible===open) return null;
    inlet.visible=open;
    return rebuildGround();
  };
  scene.userData.updateSnow=enabled=>{
    if (snow===enabled) return null;
    snow=enabled;
    return rebuildGround();
  };
  const pondMesh = new THREE.Mesh(customGeo(new THREE.CircleGeometry(pond.radius + .5, 32)), water.material);
  pondMesh.rotation.x = -Math.PI / 2;
  pondMesh.position.set(pond.center[0], waterLevel, pond.center[1]);
  scene.add(pondMesh);
  for (const river of waterways) {
    const n = river.line.length - 1;
    const geo = ribbon(river.line, river.width + 1.1, (x, z, i) => riverLevel(river, i / n), { uvScale: 2 });
    scene.add(new THREE.Mesh(customGeo(geo), water.material));
  }

  // ---- Roads and paths ----------------------------------------------------------------------
  const tex = kit.surfaceTexture;
  const surface = (kind) => {
    const m = own(new THREE.MeshStandardMaterial({
      map: kind === 'road' || kind === 'lane' ? tex('asphalt') : kind === 'trail' ? null : tex('paving'),
      color: kind === 'road' ? '#8b8ea6' : kind === 'lane' ? '#8e8aa0' : kind === 'trail' ? '#b49a78' : '#c9b9b6',
      roughness: .85, metalness: .03, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    }));
    m.userData.ground = true;
    return m;
  };
  const mats = { road: surface('road'), lane: surface('lane'), path: surface('path'), trail: surface('trail'), core: surface('path') };
  // The paved centre: pavements and forecourts.
  {
    const [l, t, r, b] = pavedCore;
    const geo = new THREE.PlaneGeometry(r - l, b - t);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (r - l) / 2.7, uv.getY(i) * (b - t) / 2.7);
    geo.rotateX(-Math.PI / 2);
    model(ground, customGeo(geo), mats.core, [(l + r) / 2, .03, (t + b) / 2]);
    block_kerb(kit, ground, pavedCore);
  }
  for (const road of roads) {
    const flat = road.kind === 'road' || road.kind === 'lane';
    const lift = flat ? (x, z) => Math.max(0, heightAt(x, z)) + (road.kind === 'road' ? .06 : .05) : (x, z) => heightAt(x, z) + .07;
    const line = road.arc ? road.line : road.line;
    model(ground, customGeo(ribbon(line, road.width, lift, { loop: road.loop, uvScale: road.kind === 'road' ? 4.2 : 2.7 })), mats[road.kind], [0, 0, 0]);
    if (road.kind === 'road' || road.kind === 'lane') {
      // Lane dashes down the middle.
      for (let i = 0; i < road.line.length - 1; i += road.kind === 'road' ? 1 : 3) {
        const [ax, az] = road.line[i], [bx, bz] = road.line[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (road.kind === 'road') {
          for (let s = 1.5; s < len - 1; s += 3.2) {
            const x = ax + (bx - ax) * s / len, z = az + (bz - az) * s / len;
            if (Math.abs(x) < 5 && Math.abs(z) < 5) continue;
            if (x > pavedCore[0] && x < pavedCore[2] && z > pavedCore[1] && z < pavedCore[3] && road.id === 'avenue' && Math.abs(x) < 3) continue;
            const dash = props.pill(ground, '#e9e0ee', x, Math.max(0, heightAt(x, z)) + .075, z, .07, .012, 1.4);
            dash.rotation.y = Math.atan2(bx - ax, bz - az);
          }
        }
      }
    }
  }

  // ---- Bridges and the pier -----------------------------------------------------------------
  for (const bridge of [...bridges, pier]) {
    const g = new THREE.Group();
    g.position.set(bridge.center[0], 0, bridge.center[1]);
    g.rotation.y = Math.atan2(bridge.dir[0], bridge.dir[1]);
    set.add(g);
    const { length: L, width: W, deck } = bridge;
    const road = bridge.kind === 'road' || bridge.kind === 'lane';
    const wood = bridge.kind === 'foot' || bridge.kind === 'pier';
    if (wood) {
      for (let s = -L / 2 + .15; s < L / 2; s += .3) kit.block(g, ['#6a5a58', '#75645e', '#625454'][Math.round(s * 10) % 3 & 3] ?? '#6a5a58', 0, deck - .05, s, W, .1, .26);
    } else {
      kit.block(g, '#3a3850', 0, deck - .12, 0, W, .26, L);
      kit.block(g, '#6c6a84', 0, deck + .015, 0, W - .7, .02, L);
    }
    // Abutments and a beam underneath.
    kit.block(g, '#2a2b3d', 0, deck - .45, 0, W * .8, .5, L * .9);
    for (const side of [-1, 1]) {
      if (bridge.kind === 'pier') {
        for (let s = -L / 2 + .4; s < L / 2; s += 1.6) { kit.block(g, '#494558', side * W / 2, deck - .3, s, .14, 1.2, .14); }
        continue;
      }
      // Parapet rails: chunky end posts, balusters and a top rail with a neon strip, so a lane bridge reads as a bridge.
      const rx = side * (W / 2 - .1), neon = road ? '#5ce1ff' : '#ffd28c';
      kit.block(g, '#34334a', rx, deck + .5, 0, .12, .12, L);
      props.tube(g, neon, [rx, deck + .58, -L / 2], [rx, deck + .58, L / 2], .035);
      const posts = Math.max(4, Math.round(L / 1.1));
      for (let k = 0; k <= posts; k++) {
        const s = -L / 2 + L * k / posts, end = k === 0 || k === posts;
        kit.block(g, end ? '#3f3d56' : '#2a2b3d', rx, deck + (end ? .42 : .25), s, end ? .3 : .1, end ? .84 : .5, end ? .3 : .1);
      }
      for (const e of [-1, 1]) kit.block(g, neon, rx, deck + .88, e * L / 2, .2, .06, .2, true);
    }
    if (bridge.kind === 'pier') {
      for (const s of [-1.2, 1.8]) for (const side of [-1, 1]) {
        props.post(g, '#494558', side * (W / 2 - .05), deck, s, .07, 1.0);
        props.post(g, side < 0 ? '#ffc38e' : '#86e4ea', side * (W / 2 - .05), deck + 1.0, s, .09, .08, true);
      }
    }
  }
  kit.sign(at(19.2, -23.2), 'MERCURY LAKE', 'NORTH PIER', '#8be0df', 0, 1.6, 0, 2.6, .66);
  props.post(at(17.9, -23.2), '#596071', 0, 0, 0, .07, 1.3);
  props.post(at(20.5, -23.2), '#596071', 0, 0, 0, .07, 1.3);

  // ---- Trees --------------------------------------------------------------------------------
  const pads = new Map();
  for (const tree of cityTrees) {
    const g = at(tree.x, tree.z, -.05);
    if (tree.kind === 'palm') props.palm(g, 0, 0, tree.scale * .9, tree.tint);
    else if (tree.kind === 'bush') bush(kit, g, tree.scale, tree.tint);
    else {
      props.tree(g, 0, 0, tree.scale * 1.1, tree.tint, false);
      const color = ['#4dffb8', '#ff4fd8', '#5ce1ff'][tree.tint % 3];
      if (!pads.has(color)) pads.set(color, []);
      pads.get(color).push([tree.x, heightAt(tree.x, tree.z) + .12, tree.z, 2.6 * tree.scale]);
    }
  }
  for (const [color, spots] of pads) kit.glowBatch(set, color, spots, .2);
  // Woods on the rim beyond the edge of town, so the map ends in trees instead of a bare edge.
  {
    let seed = 777;
    const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const [l, t, r, b] = mapBounds;
    for (let i = 0; i < 900; i++) {
      const x = extent[0] + rand() * (extent[2] - extent[0]), z = extent[1] + rand() * (extent[3] - extent[1]);
      const out = Math.max(l + 1 - x, x - (r - 1), t + 1 - z, z - (b - 1));
      if (out < 0 || waterDistance([x, z]) < 2) { rand(); rand(); continue; }
      const scale = .9 + rand() * .7, tint = Math.floor(rand() * 5);
      const g = at(x, z, -.05);
      if (tint === 4) props.palm(g, 0, 0, scale, tint); else props.tree(g, 0, 0, scale * 1.2, tint, false);
    }
  }

  // ---- Suburb cottages ----------------------------------------------------------------------
  cottages.forEach((cottage, i) => drawCottage(kit, set, cottagePlaces[i], i));
  homeGarden(kit, set);

  // ---- Lookout ------------------------------------------------------------------------------
  {
    const [bx, bz] = lookout.bench;
    const top = at(bx, bz, 0);
    top.rotation.y = lookout.rotation;
    // A small stone platform, a railing along the view side, lamps and a coin telescope.
    props.slab(top, '#7d7488', 0, -.05, .9, 4.6, .3, 4.2, .6);
    const deck=.10;
    props.bench(top, 0, 0, 0, '#ffd28c',deck);
    // Follow the supported edges of the platform instead of extending over the hillside.
    const rail=[[-2.08,1.35],[-2.04,2.58],[-1.4,2.79],[0,2.79],[1.4,2.79],[2.04,2.58],[2.08,1.35]];
    rail.forEach(([x,z],index)=>{
      props.post(top,'#2a2b3d',x,deck-.035,z,.06,.94);
      const next=rail[index+1];
      if (next) props.tube(top,'#ffd28c',[x,deck+.9,z],[next[0],deck+.9,next[1]],.04,false);
    });
    props.post(top, '#3a3c55', 1.6, deck, 1.6, .06, .9);
    const scope = props.pill(top, '#596071', 1.6, 1.0, 1.75, .14, .14, .5);
    scope.rotation.x = -.2;
    for (const sx of [-1.7, 1.7]) {
      props.post(top, '#3a3c55', sx, deck, -.6, .06, 2.2);
      props.post(top, '#ffd28c', sx, 2.2, -.6, .12, .14, true);
    }
    kit.glow(top, '#ffd28c', 0, .4, 5, .3, .1);
    kit.sign(top, 'LOOKOUT', 'HILLTOP', '#ffd28c', -2.6, 1.3, -.7, 1.3, .42, -.5);
    props.post(top, '#3a3c55', -2.6, 0, -.75, .05, 1.0);
  }

  // ---- Lakeside garden ----------------------------------------------------------------------
  {
    const [gx, gz] = landmarks.garden.center;
    const [w, d] = landmarks.garden.size;
    for (const [x0, z0, x1, z1] of [[-w / 2, -d / 2, w / 2, -d / 2], [-w / 2, -d / 2, -w / 2, d / 2], [w / 2, -d / 2, w / 2, d / 2], [-w / 2, d / 2, -1, d / 2], [1, d / 2, w / 2, d / 2]]) {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const sections=Math.ceil(len/.9);
      let previous=null;
      for (let i=0;i<=sections;i++) {
        const x=gx+x0+(x1-x0)*i/sections, z=gz+z0+(z1-z0)*i/sections;
        const y=heightAt(x,z);
        props.post(set,'#7a5a43',x,y-.045,z,.05,.745);
        const top=[x,y+.55,z];
        if (previous) props.tube(set,'#8a6a50',previous,top,.065,false);
        previous=top;
      }
    }
    kit.sign(set, 'LAKESIDE', 'GARDEN', '#a5d59d', gx - 1.6, 1.0, gz + d / 2 + .05, 1.27, .48);
    props.post(set, '#555264', gx - 2.1, 0, gz + d / 2 + .02, .04, .8);
    props.post(set, '#555264', gx - 1.1, 0, gz + d / 2 + .02, .04, .8);
    props.flowers(set, gx + 3.4, gz + d / 2 + .9, 1.6, .7);
  }

  // ---- Paths: lamps and benches ---------------------------------------------------------------
  const lampColors = ['#ff91a8', '#67dffe', '#a9a2ff', '#ffae6c', '#76e3d1', '#ffd28c'];
  let n = 0;
  for (const road of roads) {
    if (road.id === 'avenue' || road.id === 'lakeRoad' || road.id === 'squareRoad') continue;
    const spacing = road.kind === 'lane' ? 11 : road.kind === 'trail' ? 13 : 9;
    let run = spacing / 2;
    for (let i = 0; i < road.line.length - 1; i++) {
      const [ax, az] = road.line[i], [bx, bz] = road.line[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      run += len;
      if (run < spacing) continue;
      run = 0;
      const side = n % 2 ? 1 : -1;
      const off = road.width / 2 + .55;
      const x = ax - (bz - az) / len * off * side, z = az + (bx - ax) / len * off * side;
      if (waterDistance([x, z]) < 1 || x > pavedCore[0] && x < pavedCore[2] && z > pavedCore[1] && z < pavedCore[3]) continue;
      props.lamp(at(x, z), 0, 0, lampColors[n++ % lampColors.length], 1);
    }
  }
  // Benches by the water, in the park and on the square.
  for (const [x, z, r] of [[16, 30.5, Math.PI / 2], [23, 17, -Math.PI / 2], [19.9, 23.8, 0.6], [11.8, -22.9, 2.6], [25.6, -22.8, Math.PI - .4], [-4.5, 13.4, Math.PI / 2], [4.5, 13.4, -Math.PI / 2], [-20.5, -17.2, 0], [-11, -12.8, .2]]) {
    const g = at(x, z);
    props.bench(g, 0, 0, r, lampColors[Math.round(x * 3 + 99) % lampColors.length]);
  }
  for (const [x,z,w,d] of [[12.9,24.1,1.8,1.2],[22.5,35.5,2,1.4],[-5.8,14,1.4,1.5],[5.9,15.5,1.4,2.4],[-14,-21,2.2,1.2]]) {
    const heights=[heightAt(x,z)];
    for (const sx of [-1,1]) for (const sz of [-1,1]) heights.push(heightAt(x+sx*w/2,z+sz*d/2));
    const top=Math.max(...heights)+(Math.abs(x)<8 && z>10.6 && z<22.2 ? .04 : .015);
    const bottom=Math.min(...heights)-.06;
    kit.block(set,'#50515a',x,(top+bottom)/2,z,w+.09,top-bottom,d+.09);
    props.flowers(at(x,z,top-heights[0]),0,0,w,d);
  }
  // A little fountain in the park pond.
  {
    const g = at(pond.center[0], pond.center[1], 0);
    g.position.y = waterLevel;
    props.post(g, '#6c6f88', 0, 0, 0, .35, .4);
    props.post(g, '#5ce1ff', 0, .4, 0, .08, .5, true);
  }
  return water.clock;
}

function block_kerb(kit, parent, [l, t, r, b]) {
  kit.block(parent, '#b9a8bc', (l + r) / 2, .05, t, r - l, .08, .12);
  kit.block(parent, '#b9a8bc', (l + r) / 2, .05, b, r - l, .08, .12);
  kit.block(parent, '#b9a8bc', l, .05, (t + b) / 2, .12, .08, b - t);
  kit.block(parent, '#b9a8bc', r, .05, (t + b) / 2, .12, .08, b - t);
}

function bush(kit, g, scale, tint) {
  const { model, props } = kit;
  for (let i = 0; i < 4; i++) {
    const a = tint + i * 1.7;
    model(g, props.ico, greens[(tint + i) % 5], [Math.cos(a) * .3 * scale, .3 * scale + (i % 2) * .12, Math.sin(a) * .3 * scale], [.42 * scale, .36 * scale, .42 * scale]).rotation.y = i;
  }
  if (tint % 2) model(g, props.octa, ['#ff4f8b', '#ffd23f', '#b26bff'][tint % 3], [0, .62 * scale, .2], [.07, .07, .07]);
}

// A suburb cottage on its own plot: pitched roof, lit windows, a neon door frame, a hedge round the garden and a path to the lane.
function drawCottage(kit, set, cottage, i) {
  const { props, block } = kit;
  const [x, z] = cottage.center;
  const [w, d, h] = cottage.size;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = Math.atan2(cottage.front[0], cottage.front[1]);
  set.add(g);
  const [lw, ld] = cottage.front[0] ? [d, w] : [w, d];
  props.slab(g, '#2b2639', 0, .1, 0, lw + .3, .2, ld + .3, .1);
  block(g,cottage.walls,0,h/2+.1,-ld/2,lw,h,.22);
  for(const side of [-1,1]) block(g,cottage.walls,side*lw/2,h/2+.1,0,.19,h,ld);
  const panel=(lw-1.55)/2;
  for(const side of [-1,1]) block(g,cottage.walls,side*(1.55/2+panel/2),h/2+.1,ld/2,panel,h,.22);
  block(g,cottage.walls,0,h+.025,ld/2,1.55,.18,.22);
  for (const side of [-1, 1]) {
    const slab = block(g, '#3b3150', side * lw / 4.2, h + .55, 0, lw / 2 + .45, .14, ld + .4);
    slab.rotation.z = -side * .62;
    props.tube(g, cottage.color, [side * (lw / 2 + .16), h + .16, -ld / 2 - .2], [side * (lw / 2 + .16), h + .16, ld / 2 + .2], .03);
  }
  for (const side of [-1, 1]) kit.gable(g, cottage.walls, 0, h + .1, side * (ld / 2 + .005), lw, .95, side);
  block(g, '#2f2a40', lw * .25, h + 1.0, -.3, .28, .6, .28);
  // Door with a neon frame, two lit windows.
  kit.entranceGate(g,cottage.id,cottage,ld/2);
  for (const sx of [-1, 1]) {
    block(g, '#17172b', sx * lw * .3, 1.25, ld / 2 + .02, .6, .5, .05);
    block(g, '#ffcba4', sx * lw * .3, 1.25, ld / 2 + .045, .48, .38, .02, true);
  }
  // Front path, hedges either side of it, a flower bed and a letterbox.
  props.pill(g, '#c9b9b6', 0, .07, ld / 2 + 1.0, .9, .04, 2.0);
  props.hedge(g, -lw / 2 - .1, ld / 2 + 1.6, Math.max(.8, lw / 2 - .4), .4);
  props.hedge(g, lw / 2 + .1, ld / 2 + 1.6, Math.max(.8, lw / 2 - .4), .4);
  props.flowers(g, -lw / 2 + .5, ld / 2 + .55, .9, .45, [cottage.color, '#ffd23f']);
  props.post(g, '#3a3c55', .9, 0, ld / 2 + 1.95, .04, .9);
  block(g, cottage.color, .9, .95, ld / 2 + 1.95, .2, .16, .28, true);
  if (i % 2) props.tree(g, lw / 2 + .9, -ld / 2 - .6, .75, i, false);
  else props.palm(g, -lw / 2 - .8, -ld / 2 - .4, .7, i);
}

// Rocky's front garden: hedges, a path from the lane, flowers and a tree out the back.
function homeGarden(kit, set) {
  const { props } = kit;
  const [x, z] = landmarks.home.center;
  props.pill(set, '#c9b9b6', x, .07, z - 2.25, .9, .04, 1.3);
  props.hedge(set, x - 2.4, z - 1.9, 1.6, .4);
  props.hedge(set, x - 3.0, z + .4, .4, 4.2);
  props.hedge(set, x + 3.2, z + .9, .4, 3.0);
  props.flowers(set, x - 1.6, z - 1.85, 1.0, .5, ['#ffc36b', '#ff4f8b']);
  props.tree(set, x + 1.8, z + 2.6, .9, 3, false);
  props.palm(set, x - 2.2, z + 2.4, .75, 1);
}
