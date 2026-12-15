// The shape of Rocky's town: roads, water, hills, parks and the plots Rocky can build on.
// Pure and deterministic (no three.js), so the Worker, the tests, the minimap and the 3D scene all read the same map.
// Coordinates are metres on the ground plane: x runs east, z runs south (north is -z).

// ---- Extent ------------------------------------------------------------------------------------
// [left, top, right, bottom]. Everything walkable sits inside; the terrain carries on a little past it and rises into a rim.
export const mapBounds = [-62, -54, 58, 50];
export const downtown = [-23, -15, 25, 12.5];
// The paved part of the centre: pavements, shop forecourts and the crossroads.
export const pavedCore = [-16.6, -12.8, 21.8, 11.2];

const smooth = t => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
const lerp = (a, b, t) => a + (b - a) * t;

// Centripetal-ish Catmull-Rom through control points, sampled about every `step` metres.
function spline(points, step = 1) {
  if (points.length < 3) return points.map(p => [...p]);
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(points.length - 1, i + 2)];
    const n = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(a => .5 * (2 * p1[a] + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3)));
    }
  }
  out.push([...points.at(-1)]);
  return out;
}
const boxOf = (line, pad) => line.reduce(([l, t, r, b], [x, z]) => [Math.min(l, x - pad), Math.min(t, z - pad), Math.max(r, x + pad), Math.max(b, z + pad)], [Infinity, Infinity, -Infinity, -Infinity]);
// Distance from p to a polyline, and how far along it the nearest point is (0..1 of its segments).
export function nearestOnLine(line, [x, z]) {
  let best = Infinity, along = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1];
    const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) { best = d; along = (i + t) / (line.length - 1); }
  }
  return { distance: best, along };
}
const inBox = ([l, t, r, b], [x, z], pad = 0) => x >= l - pad && x <= r + pad && z >= t - pad && z <= b + pad;

// ---- Water -------------------------------------------------------------------------------------
export const waterLevel = -.32;
// Mercury Lake: round, north-east of the centre, with the pier on its south shore.
export const lake = { center: [22, -36], radius: 10 };
export const lakeInlet = { center:[26.5,-43], radius:9.5 };
export const sailingWaypoints = [[27,-32],[28,-37],[32,-42],[29,-49],[24,-48],[20,-43],[16,-37],[17,-33]];
let inletOpen = false;
export function setLakeInlet(open) {
  if (inletOpen===!!open) return;
  inletOpen=!!open;
  terrainCache.clear();
}
const lakeDistance = (x,z) => Math.min(Math.hypot(x-lake.center[0],z-lake.center[1])-lake.radius,
  inletOpen ? Math.hypot(x-lakeInlet.center[0],z-lakeInlet.center[1])-lakeInlet.radius : Infinity);
// The river leaves the lake on its south-east side and runs south past the east end of town.
// The brook starts in a spring on the lookout hill and runs south through the suburb.
const rivers = [
  { id: 'river', name: 'Mercury River', width: 3.6, points: [[26.5, -31.5], [29.2, -27], [30.6, -21], [31.4, -14], [30.6, -7], [29.6, 0], [30.4, 7], [32.2, 15], [32.8, 23], [31.6, 31], [30.2, 39], [30.6, 51]] },
  { id: 'brook', name: 'Hill Brook', width: 2.0, points: [[-27.6, -27.4], [-28.6, -22.5], [-30.2, -16], [-31, -8], [-31.1, 0], [-31.6, 6], [-32.3, 11.8], [-31.6, 18], [-28.8, 25], [-26.2, 32.5], [-24.4, 40], [-23.4, 51]] }
].map(river => ({ ...river, line: spline(river.points, .9) }));
for (const river of rivers) river.box = boxOf(river.line, river.width + 3);
export const waterways = rivers;

// ---- Hill and lookout --------------------------------------------------------------------------
export const hill = { center: [-30, -38], height: 7.2, spread: 8.6, plateau: 3.2 };
// The bench faces south-east, over the town and the lake.
const viewTarget = [6, -8];
const benchAt = [-28.7, -36.6];
const viewDir = (() => { const dx = viewTarget[0] - benchAt[0], dz = viewTarget[1] - benchAt[1], l = Math.hypot(dx, dz); return [dx / l, dz / l]; })();
export const lookout = {
  bench: benchAt, facing: viewDir, rotation: Math.atan2(viewDir[0], viewDir[1]),
  // Where Rocky sits (on the bench), and where he walks up to before sitting.
  seat: [benchAt[0] + viewDir[0] * .05, benchAt[1] + viewDir[1] * .05],
  stop: [benchAt[0] + viewDir[0] * 1.55, benchAt[1] + viewDir[1] * 1.55],
  ricky: [benchAt[0] + viewDir[0] * 1.05 + viewDir[1] * .95, benchAt[1] + viewDir[1] * 1.05 - viewDir[0] * .95]
};

// ---- Roads, lanes and paths --------------------------------------------------------------------
// kind: 'road' (asphalt, town streets), 'lane' (narrower asphalt in the suburb), 'path' (paved footpath), 'trail' (gravel).
const roadList = [
  { id: 'avenue', kind: 'road', width: 5, points: [[-62, 0], [58, 0]] },
  { id: 'lakeRoad', kind: 'road', width: 4.6, points: [[0, 0], [0, -24.2]] },
  { id: 'squareRoad', kind: 'road', width: 4.6, points: [[0, 0], [0, 10.6]] },
  { id: 'willow', kind: 'lane', width: 3.6, loop: true, points: [[-19, 0], [-19.2, 6], [-21, 9.6], [-25, 11], [-29.5, 11.2], [-34, 12.6], [-36.8, 16.5], [-37.2, 22], [-35.4, 28], [-30.4, 32.2], [-23, 34], [-16.6, 31.4], [-13.6, 25.6], [-13.6, 19], [-16, 13.6], [-21, 9.6]] },
  { id: 'promenade', kind: 'path', width: 2.4, points: [[0, -24.2], [6, -24.4], [10.4, -25.4], [13.5, -27.3]] },
  { id: 'shore', kind: 'path', width: 2.4, arc: { center: lake.center, radius: 12.1, from: -46, to: 32 } },
  { id: 'eastWalk', kind: 'path', width: 2.2, points: [[28.4, -25.6], [33, -25.1], [39, -25], [46, -25]] },
  { id: 'lookoutTrail', kind: 'trail', width: 1.7, points: [[-2.4, -24.2], [-9, -24.2], [-15, -25], [-19.5, -27.6], [-21.8, -31], [-24.6, -32.6], [-25.6, -35.2], [-27.4, -36.2], [benchAt[0] + viewDir[0] * 1.3, benchAt[1] + viewDir[1] * 1.3]] },
  { id: 'brookWalk', kind: 'trail', width: 1.5, points: [[-28.4, -2.6], [-28.2, -9], [-27.6, -15], [-26.2, -20.5], [-24, -26], [-21.2, -30.4]] },
  { id: 'gardenPath', kind: 'path', width: 1.6, points: [[2.3, -16.6], [8, -16.6]] },
  { id: 'parkLoop', kind: 'path', width: 2, loop: true, points: [[19.8, 4], [21.5, 13.5], [16, 19], [14.5, 27], [19, 34.5], [25.5, 31], [26.5, 22], [24.5, 13.5], [21.5, 13.5]] },
  { id: 'parkLink', kind: 'path', width: 2, points: [[8, 11], [10, 15.5], [16, 19]] },
  { id: 'meadowPath', kind: 'path', width: 1.8, points: [[-2, -13.4], [-8, -14.2], [-13, -15.6], [-18, -17.6], [-23, -17.4], [-27.4, -16.6]] },
  { id: 'squareSouth', kind: 'path', width: 2.2, points: [[-6.6, 21.4], [-6.6, 23.8], [6.6, 23.8], [6.6, 21.4]] }
];
function arcPoints({ center: [cx, cz], radius, from, to }) {
  const out = [];
  for (let a = from; a <= to + .01; a += 4) { const r = a * Math.PI / 180; out.push([cx + Math.sin(r) * radius, cz + Math.cos(r) * radius]); }
  return out;
}
export const roads = roadList.map(road => {
  const points = road.arc ? arcPoints(road.arc) : road.points;
  const line = road.kind === 'road' || road.arc ? points.map(p => [...p]) : spline(points, .8);
  return { ...road, line, box: boxOf(line, road.width / 2 + 3) };
});
export const roadById = Object.fromEntries(roads.map(road => [road.id, road]));
const flatKinds = new Set(['road', 'lane']);

// ---- Bridges and the pier ----------------------------------------------------------------------
// An oriented deck: centre, direction along the deck, length and width. Walkable over water.
function crossing(line, river) {
  const dense = densify(line, .4);
  let index = 0, best = Infinity;
  dense.forEach((p, i) => { const d = nearestOnLine(river.line, p).distance; if (d < best) { best = d; index = i; } });
  const [ax, az] = dense[Math.max(0, index - 2)], [bx, bz] = dense[Math.min(dense.length - 1, index + 2)];
  const l = Math.hypot(bx - ax, bz - az) || 1;
  return { center: dense[index], dir: [(bx - ax) / l, (bz - az) / l] };
}
function densify(line, step) {
  const out = [];
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let k = 0; k < n; k++) out.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
  }
  out.push([...line.at(-1)]);
  return out;
}
const river = rivers[0], brook = rivers[1];
export const bridges = [
  { id: 'avenueRiver', road: 'avenue', over: river, kind: 'road' },
  { id: 'avenueBrook', road: 'avenue', over: brook, kind: 'road' },
  { id: 'eastWalkRiver', road: 'eastWalk', over: river, kind: 'foot' },
  { id: 'willowBrookNorth', road: 'willow', over: brook, kind: 'lane', pick: 'north' },
  { id: 'willowBrookSouth', road: 'willow', over: brook, kind: 'lane', pick: 'south' },
  { id: 'parkFoot', points: [[25.8, 27.5], [36.5, 28.5]], over: river, kind: 'foot' }
].map(spec => {
  const line = spec.points ?? (spec.pick ? roadById[spec.road].line.filter(([, z]) => spec.pick === 'north' ? z < 22 : z > 22) : roadById[spec.road].line);
  const place = crossing(line, spec.over);
  const road = roadById[spec.road];
  const width = spec.kind === 'road' ? (road?.width ?? 5) + .8 : spec.kind === 'lane' ? (road?.width ?? 3.6) + .7 : 2.4;
  return { id: spec.id, kind: spec.kind, center: place.center, dir: place.dir, length: spec.over.width + 4.4, width, deck: .16 };
});
// The pier runs from the promenade out into the lake.
export const pier = { id: 'pier', kind: 'pier', center: [22, -27.6], dir: [0, -1], length: 6.6, width: 1.9, deck: .2 };
const decks = [...bridges, pier];
export function onDeck([x, z], pad = 0) {
  for (const deck of decks) {
    const dx = x - deck.center[0], dz = z - deck.center[1];
    const along = dx * deck.dir[0] + dz * deck.dir[1], across = -dx * deck.dir[1] + dz * deck.dir[0];
    if (Math.abs(along) <= deck.length / 2 + pad && Math.abs(across) <= deck.width / 2 - .3 + pad) return deck;
  }
  return null;
}

// ---- Rocky's growing city: districts and plots --------------------------------------------------
// Eight short streets, each with three plots a side, laid out on land kept clear for them. They open in this order.
export const districtSpecs = [
  { arm: 'east', ring: 0, name: 'Eastside', start: [46, -2.5], dir: [0, -1] },
  { arm: 'west', ring: 0, name: 'Westgate', start: [-50, -2.5], dir: [0, -1] },
  { arm: 'north', ring: 0, name: 'North Rise', start: [0, -26.4], dir: [0, -1] },
  { arm: 'south', ring: 0, name: 'Southbank', start: [0, 24.8], dir: [0, 1] },
  { arm: 'east', ring: 1, name: 'Far East End', start: [46, 2.5], dir: [0, 1] },
  { arm: 'west', ring: 1, name: 'Old West Reach', start: [-50, 2.5], dir: [0, 1] },
  { arm: 'north', ring: 1, name: 'High North', start: [46, -27.4], dir: [0, -1] },
  { arm: 'south', ring: 1, name: 'Low South', start: [-50, 26], dir: [0, 1] }
];
export const districtLength = 21.6, plotAcross = 7.3, plotSpacing = 7, roadHalf = 2.4;
export function districtGeometry(index) {
  const spec = districtSpecs[index];
  if (!spec) return null;
  const [sx, sz] = spec.start, [dx, dz] = spec.dir;
  const end = [sx + dx * districtLength, sz + dz * districtLength];
  const span = (a, b, pad) => [Math.min(a[0], b[0]) - pad, Math.min(a[1], b[1]) - pad, Math.max(a[0], b[0]) + pad, Math.max(a[1], b[1]) + pad];
  const roadRect = dx ? [Math.min(sx, end[0]), sz - roadHalf, Math.max(sx, end[0]), sz + roadHalf] : [sx - roadHalf, Math.min(sz, end[1]), sx + roadHalf, Math.max(sz, end[1])];
  const rect = span(spec.start, end, plotAcross + 3.2);
  const plots = [];
  for (let column = 0; column < 3; column++) for (const side of [-1, 1]) {
    const along = 4.2 + column * plotSpacing;
    // side -1 is to the left of the direction of travel, +1 to the right.
    const center = [sx + dx * along - dz * side * plotAcross, sz + dz * along + dx * side * plotAcross];
    const front = [dz * side, -dx * side];
    plots.push({ center, front, side });
  }
  const lanes = [];
  for (let along = 0; along <= districtLength; along += 3.6) lanes.push([sx + dx * along, sz + dz * along]);
  return { ...spec, index, end, rect, roadRect, plots, lanes };
}
const districtZones = districtSpecs.map((_, i) => districtGeometry(i).rect);

// ---- Landmark footprints the terrain keeps flat ------------------------------------------------
// Filled in by world-config (which imports this file) so the two stay in step without an import cycle.
let pads = [];
export function setFlatPads(list) { pads = list; terrainCache.clear(); }

// ---- Suburb cottages, trees and greenery (decor, also used for walking around) -------------------
export const cottages = [
  { center: [-19, 18.8], size: [3.2, 3.0, 2.4], color: '#ff9bd2', walls: '#5b4a6e' },
  { center: [-19, 25.6], size: [3.0, 3.0, 2.3], color: '#5ce1ff', walls: '#3f5a6e' },
  { center: [-23.4, 28.4], size: [2.8, 2.9, 2.2], color: '#ffd23f', walls: '#6a5548' },
  { center: [-32.8, 24.4], size: [2.8, 3.0, 2.3], color: '#9dff6a', walls: '#3f5d50' },
  { center: [-30.2, 38.2], size: [3.4, 3.0, 2.5], color: '#ff8a3d', walls: '#6b4a4a' },
  { center: [-19.8, 38.4], size: [3.0, 3.0, 2.3], color: '#b26bff', walls: '#4c4470' },
  { center: [-25.4, 5.8], size: [3.4, 3.0, 2.5], color: '#ff4f8b', walls: '#5a3f56' },
  { center: [-37, 6.6], size: [3.0, 3.0, 2.3], color: '#4dffb8', walls: '#34584c' }
].map(cottage => {
  // Each cottage faces the nearest lane or road.
  let best = { distance: Infinity };
  for (const road of roads.filter(r => flatKinds.has(r.kind))) {
    for (let i = 0; i < road.line.length - 1; i++) {
      const hit = nearestOnLine([road.line[i], road.line[i + 1]], cottage.center);
      if (hit.distance < best.distance) {
        const [ax, az] = road.line[i], [bx, bz] = road.line[i + 1];
        const t = hit.along, px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
        best = { distance: hit.distance, point: [px, pz] };
      }
    }
  }
  const dx = best.point[0] - cottage.center[0], dz = best.point[1] - cottage.center[1];
  // Snap to the nearest of the four directions so the garden plot stays square to the lane.
  const front = Math.abs(dx) > Math.abs(dz) ? [Math.sign(dx), 0] : [0, Math.sign(dz)];
  return { ...cottage, front };
});

// Parks and meadows: soft areas with lots of planting.
export const parks = [
  { id: 'riverside', name: 'Riverside Park', rect: [11, 12.5, 29, 44], density: 1 },
  { id: 'meadow', name: 'North Meadow', rect: [-24, -24, -4, -14], density: .55 },
  { id: 'lakeMeadow', name: 'Lake Meadow', rect: [-2, -26, 12, -14], density: .35 },
  { id: 'hillside', name: 'Lookout Hill', rect: [-44, -52, -16, -26], density: .45 },
  { id: 'square', name: 'Wall Square', rect: [-8, 10.6, 8, 22], density: 0 },
  { id: 'suburb', name: 'Willow Lane', rect: [-40, 3, -11, 46], density: .7 },
  { id: 'eastBank', name: 'East Bank', rect: [20.5, -22, 35, 12], density: .5 },
  { id: 'southMeadow', name: 'South Meadow', rect: [-12, 24, 11, 49], density: .4 }
];
export const pond = { center: [20.5, 24], radius: 2.6 };

// ---- Terrain -----------------------------------------------------------------------------------
// Rolling ground that flattens under roads, plazas and plots, rises into the lookout hill and dips into the water.
function rolling(x, z) {
  return .62 + .42 * Math.sin(x * .13 + 1.3) * Math.cos(z * .11 - .4) + .3 * Math.sin((x + z) * .075 + 2.1) + .18 * Math.cos(x * .23 - z * .19);
}
function hillAt(x, z) {
  const [cx, cz] = hill.center;
  const d = Math.hypot(x - cx, z - cz);
  // A flat top for the lookout, then a gaussian-ish fall-off.
  const t = Math.max(0, d - hill.plateau);
  return hill.height * Math.exp(-(t * t) / (2 * hill.spread * hill.spread));
}
// A rim of low hills just outside the map, so the town sits in a shallow valley.
function rimAt(x, z) {
  const [l, t, r, b] = mapBounds;
  const out = Math.max(l + 4 - x, x - (r - 4), t + 4 - z, z - (b - 4), 0);
  // Gentle rises just past the edge, then the land falls steadily away into the haze: no ridge to draw the map's outline.
  const rise = Math.min(1.6, out * out * .012);
  const fall = Math.max(0, out - 5);
  return rise - fall * fall * .035;
}
// How strongly the ground is held flat here (0 free, 1 flat), and to what height (always 0: the town is built level).
function flatness(x, z) {
  let f = 0;
  const p = [x, z];
  const rectFlat = ([l, t, r, b], fall) => {
    const dx = Math.max(l - x, 0, x - r), dz = Math.max(t - z, 0, z - b);
    return 1 - smooth(Math.hypot(dx, dz) / fall);
  };
  f = Math.max(f, rectFlat(downtown, 6));
  for (const zone of districtZones) if (f < 1 && inBox(zone, p, 6)) f = Math.max(f, rectFlat(zone, 5));
  for (const pad of pads) if (f < 1 && inBox(pad, p, 4)) f = Math.max(f, rectFlat(pad, 3.5));
  for (const road of roads) {
    if (!flatKinds.has(road.kind) || f >= 1 || !inBox(road.box, p, 3)) continue;
    const { distance } = nearestOnLine(road.line, p);
    f = Math.max(f, 1 - smooth((distance - road.width / 2 - .6) / 3.4));
  }
  // Bridge approaches are levelled with the deck, so a footbridge never ends in a step.
  for (const deck of decks) {
    if (f >= 1) break;
    const dx = x - deck.center[0], dz = z - deck.center[1];
    const along = Math.abs(dx * deck.dir[0] + dz * deck.dir[1]) - deck.length / 2, across = Math.abs(-dx * deck.dir[1] + dz * deck.dir[0]) - deck.width / 2;
    if (along > 6 || across > 6) continue;
    f = Math.max(f, 1 - smooth((Math.hypot(Math.max(along + 1.2, 0), Math.max(across, 0)) - .2) / 3.4));
  }
  return f;
}
// Water carving: returns the lowest the ground may be here (Infinity when no water is near).
function waterCut(x, z) {
  let cut = Infinity;
  const p = [x, z];
  const bank = (sd, depth) => sd < 0 ? waterLevel - .12 - depth * smooth(-sd / 1.4) : waterLevel + .3 + sd * sd * .22;
  const ld = lakeDistance(x,z);
  if (ld < 8) cut = Math.min(cut, bank(ld, .9));
  const pd = Math.hypot(x - pond.center[0], z - pond.center[1]) - pond.radius;
  if (pd < 6) cut = Math.min(cut, bank(pd, .4));
  for (const river of rivers) {
    if (!inBox(river.box, p)) continue;
    const { distance, along } = nearestOnLine(river.line, p);
    const level = riverLevel(river, along);
    const sd = distance - river.width / 2;
    if (sd < 7) cut = Math.min(cut, bank(sd, river.width * .22) + (level - waterLevel));
  }
  return cut;
}
// The brook comes down off the hill: its surface follows the ground until it reaches the valley floor.
const brookLevels = (() => {
  const levels = brook.line.map(([x, z]) => Math.max(waterLevel, hillAt(x, z) * .92 - .5 + waterLevel));
  for (let i = 1; i < levels.length; i++) levels[i] = Math.min(levels[i], levels[i - 1]);
  return levels;
})();
export function riverLevel(river, along) {
  if (river !== brook) return waterLevel;
  const f = along * (brookLevels.length - 1), i = Math.floor(f), t = f - i;
  return lerp(brookLevels[Math.min(i, brookLevels.length - 1)], brookLevels[Math.min(i + 1, brookLevels.length - 1)], t);
}
const terrainCache = new Map();
export function heightAt(x, z) {
  const key = Math.round(x * 20) * 100000 + Math.round(z * 20);
  const cached = terrainCache.get(key);
  if (cached !== undefined) return cached;
  const f = flatness(x, z);
  const natural = rolling(x, z) + hillAt(x, z) + rimAt(x, z);
  let h = lerp(natural, 0, f);
  h = Math.min(h, waterCut(x, z));
  if (terrainCache.size > 200000) terrainCache.clear();
  terrainCache.set(key, h);
  return h;
}
// Where feet go: the bridge or pier deck if there is one, otherwise the ground.
export function surfaceAt(x, z) {
  const deck = onDeck([x, z], .25);
  if (deck) return deck.deck + .02;
  return Math.max(heightAt(x, z), waterLevel);
}
export function slopeAt(x, z, e = .35) {
  return Math.hypot(heightAt(x + e, z) - heightAt(x - e, z), heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
}

// ---- Water tests -------------------------------------------------------------------------------
// Signed distance to the nearest open water (negative inside). Used for walking and for drawing the shoreline.
export function waterDistance([x, z]) {
  let d = lakeDistance(x,z);
  d = Math.min(d, Math.hypot(x - pond.center[0], z - pond.center[1]) - pond.radius);
  for (const river of rivers) {
    if (!inBox(river.box, [x, z])) continue;
    d = Math.min(d, nearestOnLine(river.line, [x, z]).distance - river.width / 2);
  }
  return d;
}
export const inWater = (point, margin = 0) => !onDeck(point) && waterDistance(point) < margin;

// ---- What the ground is here (for the minimap and the walking costs) ---------------------------
export function surfaceKind(point) {
  if (onDeck(point)) return 'bridge';
  if (waterDistance(point) < 0) return 'water';
  for (const road of roads) {
    if (!inBox(road.box, point)) continue;
    if (nearestOnLine(road.line, point).distance <= road.width / 2) return road.kind;
  }
  if (inBox(pavedCore, point)) return 'paving';
  return 'grass';
}

// Deterministic tree placement for the parks, meadows and hillside, kept off roads, water, plots and buildings.
export function treeSpots(blocked = () => false) {
  let seed = 4242;
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const spots = [];
  for (const park of parks) {
    if (!park.density) continue;
    const [l, t, r, b] = park.rect;
    const tries = Math.round((r - l) * (b - t) / 8 * park.density);
    for (let i = 0; i < tries; i++) {
      const p = [l + rand() * (r - l), t + rand() * (b - t)];
      const kind = rand();
      const scale = .85 + rand() * .55;
      if (waterDistance(p) < 1.6 || blocked(p)) continue;
      if (Math.hypot(p[0] - benchAt[0], p[1] - benchAt[1]) < 6) continue;
      let near = false;
      for (const road of roads) if (inBox(road.box, p) && nearestOnLine(road.line, p).distance < road.width / 2 + 1.3) { near = true; break; }
      if (near || districtZones.some(zone => inBox(zone, p, 1)) || inBox(downtown, p, -2)) continue;
      if (spots.some(s => Math.hypot(s.x - p[0], s.z - p[1]) < 2.1)) continue;
      spots.push({ x: p[0], z: p[1], scale, kind: kind < .16 ? 'palm' : kind < .27 ? 'bush' : 'tree', tint: Math.floor(rand() * 5) });
    }
  }
  return spots;
}
