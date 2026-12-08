import { kennel, landmarks } from './world-config.js';
import { cottages, heightAt, lookout, mapBounds, onDeck, surfaceKind, treeSpots, waterDistance } from './world-map.js';

const clearance = .46;
export function footprint({ center: [x, z], size: [w, d] }) {
  return [x - w / 2, z - d / 2, x + w / 2, z + d / 2];
}
// Solid things in town: the shops and venues, the kennel, the suburb cottages and the lookout bench.
const benchBlock = (() => {
  const [x, z] = lookout.bench;
  return [x - .55, z - .55, x + .55, z + .55];
})();
export const cityBlocks = [...Object.values(landmarks).filter(place => !place.outdoor).map(footprint), footprint(kennel), ...cottages.map(footprint), benchBlock];
// Trees are solid too, so walkers go round them rather than through the trunks.
const trees = treeSpots(point => cityBlocks.some(([l, t, r, b]) => point[0] > l - 1.6 && point[0] < r + 1.6 && point[1] > t - 1.6 && point[1] < b + 1.6));
export const cityTrees = trees;
const treeRadius = .42;

// ---- The town on foot --------------------------------------------------------------------------
// The city's bounds are this marker object (not a rectangle) so walkable() knows to use the terrain rules.
const cityArea = Object.freeze({ city: true });
const edge = 1.4;
const maxSlope = .82;
function cityWalkable([x, z], blocks, padding) {
  const [l, t, r, b] = mapBounds;
  if (x < l + edge || x > r - edge || z < t + edge || z > b - edge) return false;
  for (const [left, top, right, bottom] of blocks) if (x > left - padding && x < right + padding && z > top - padding && z < bottom + padding) return false;
  if (!onDeck([x, z])) {
    if (waterDistance([x, z]) < .3) return false;
    if (steepAt(x, z) > maxSlope) return false;
  }
  for (const tree of treeBuckets.get(bucketKey(x, z)) ?? []) if (Math.hypot(tree.x - x, tree.z - z) < treeRadius + padding * .5) return false;
  return true;
}
const bucketKey = (x, z) => Math.floor(x / 4) * 1000 + Math.floor(z / 4);
const treeBuckets = new Map();
for (const tree of trees) for (const dx of [-1, 0, 1]) for (const dz of [-1, 0, 1]) {
  const key = bucketKey(tree.x + dx * 2, tree.z + dz * 2);
  if (!treeBuckets.has(key)) treeBuckets.set(key, new Set());
  treeBuckets.get(key).add(tree);
}

// bounds is either [halfWidth, halfDepth] (a room, centred on the origin), a list of rectangles [left, top, right, bottom]
// whose union is walkable, or the city marker (terrain, water, trees and buildings decide).
const isAreas = bounds => Array.isArray(bounds[0]);
function inside([x, z], bounds, padding) {
  if (!isAreas(bounds)) return Math.abs(x) <= bounds[0] - padding && Math.abs(z) <= bounds[1] - padding;
  return bounds.some(([l, t, r, b]) => x >= l + padding && x <= r - padding && z >= t + padding && z <= b - padding);
}
export function walkable([x, z], bounds, blocks, padding = clearance) {
  if (bounds?.city) return cityWalkable([x, z], blocks, padding);
  return inside([x, z], bounds, padding) &&
    !blocks.some(([left, top, right, bottom]) =>
      x > left - padding && x < right + padding && z > top - padding && z < bottom + padding);
}

// ---- Walking grid for the town -----------------------------------------------------------------
// A coarse grid over the map: each cell is open or closed, and costs more on grass than on roads and paths,
// so Rocky and Ricky keep to the streets and footpaths and only cut across a lawn when it saves real distance.
const cell = .6;
const [gl, gt, gr, gb] = mapBounds;
const cols = Math.ceil((gr - gl) / cell), rows = Math.ceil((gb - gt) / cell);
// Ground heights at the grid corners, so slopes are a lookup rather than fresh terrain samples.
let corners = null;
function steepAt(x, z) {
  if (!corners) {
    corners = new Float32Array((cols + 1) * (rows + 1));
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) corners[r * (cols + 1) + c] = heightAt(gl + c * cell, gt + r * cell);
  }
  const c = Math.min(cols - 1, Math.max(0, Math.floor((x - gl) / cell))), r = Math.min(rows - 1, Math.max(0, Math.floor((z - gt) / cell)));
  const at = (cc, rr) => corners[rr * (cols + 1) + cc];
  const dx = (at(c + 1, r) + at(c + 1, r + 1) - at(c, r) - at(c, r + 1)) / (2 * cell);
  const dz = (at(c, r + 1) + at(c + 1, r + 1) - at(c, r) - at(c + 1, r)) / (2 * cell);
  return Math.hypot(dx, dz);
}
const cellCenter = i => [gl + (i % cols + .5) * cell, gt + (Math.floor(i / cols) + .5) * cell];
const cellAt = ([x, z]) => {
  const c = Math.floor((x - gl) / cell), r = Math.floor((z - gt) / cell);
  return c < 0 || r < 0 || c >= cols || r >= rows ? -1 : r * cols + c;
};
const costOf = { road: 1, lane: 1, paving: 1, bridge: 1, path: 1.02, trail: 1.05, grass: 3.2 };
let baseCost = null;
function baseGrid() {
  if (baseCost) return baseCost;
  baseCost = new Float32Array(cols * rows);
  const statics = cityBlocks;
  for (let i = 0; i < baseCost.length; i++) {
    const p = cellCenter(i);
    baseCost[i] = cityWalkable(p, statics, clearance) ? costOf[surfaceKind(p)] ?? 3.2 : 0;
  }
  return baseCost;
}
function buildGrid(blocks) {
  const base = baseGrid();
  const grid = base.slice();
  for (const [left, top, right, bottom] of blocks.slice(cityBlocks.length)) {
    const from = cellAt([left - clearance - cell, top - clearance - cell]), to = cellAt([right + clearance + cell, bottom + clearance + cell]);
    if (from < 0 || to < 0) continue;
    for (let r = Math.floor(from / cols); r <= Math.floor(to / cols); r++) for (let c = from % cols; c <= to % cols; c++) {
      const i = r * cols + c;
      if (grid[i] && !cityWalkable(cellCenter(i), blocks, clearance)) grid[i] = 0;
    }
  }
  // Label connected areas so "can I get there at all" is instant.
  const zone = new Int32Array(grid.length).fill(-1);
  let label = 0;
  for (let i = 0; i < grid.length; i++) {
    if (!grid[i] || zone[i] >= 0) continue;
    const stack = [i];
    zone[i] = label;
    while (stack.length) {
      const j = stack.pop();
      for (const k of neighbours(j)) if (grid[k] && zone[k] < 0) { zone[k] = label; stack.push(k); }
    }
    label++;
  }
  return { cost: grid, zone };
}
function* neighbours(i) {
  const c = i % cols, r = Math.floor(i / cols);
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const nc = c + dc, nr = r + dr;
    if (nc >= 0 && nr >= 0 && nc < cols && nr < rows) yield nr * cols + nc;
  }
}

// ---- The live city layout ----------------------------------------------------------------------
// The town plus whatever Rocky has built. Set by the scene when his city changes.
export const cityLanes = Object.values(landmarks).map(place => place.stop);
function makeLayout(places = []) {
  const blocks = [...cityBlocks, ...places.map(footprint)];
  let grid = null;
  return { bounds: cityArea, blocks, lanes: [...cityLanes, ...places.map(place => place.stop)], get grid() { return grid ??= buildGrid(blocks); } };
}
let layout = makeLayout();
export const cityLayout = () => layout;
export function setCityLayout({ places = [] } = {}) {
  layout = makeLayout(places);
  return layout;
}

// A grid for some other set of blocks (tests, mostly), cached on the array itself.
const others = new WeakMap();
function gridFor(blocks) {
  if (!others.has(blocks)) others.set(blocks, { bounds: cityArea, blocks, grid: buildGrid(blocks) });
  return others.get(blocks);
}

// ---- Routes ------------------------------------------------------------------------------------
function clearSegment(start, end, blocks, bounds) {
  if (bounds?.city) return clearCity(start, end, blocks);
  if (bounds && !withinAreas(start, end, bounds)) return false;
  // Clip the segment against each expanded footprint so long steps cannot cross walls.
  return !blocks.some(([left, top, right, bottom]) => {
    let enter = 0;
    let exit = 1;
    const ranges = [[left - clearance, right + clearance], [top - clearance, bottom + clearance]];
    for (let axis = 0; axis < 2; axis++) {
      const base = start[axis];
      const step = end[axis] - base;
      const [min, max] = ranges[axis];
      if (Math.abs(step) < 1e-8) {
        if (base <= min || base >= max) return false;
      } else {
        const a = (min - base) / step;
        const b = (max - base) / step;
        enter = Math.max(enter, Math.min(a, b));
        exit = Math.min(exit, Math.max(a, b));
        if (enter >= exit) return false;
      }
    }
    return true;
  });
}
// In town a straight line is fine if every step is walkable and it doesn't leave the paths for the grass.
function clearCity(start, end, blocks, cost = null) {
  const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
  const steps = Math.max(1, Math.ceil(length / .25));
  // Over grass, only short cuts; along a road or path, stay on hard ground.
  const ends = cost ? [cost[cellAt(start)] || 9, cost[cellAt(end)] || 9] : [];
  const limit = !cost ? Infinity : Math.min(...ends) < 1.5 ? 1.1 : length < 7 ? Math.max(...ends) + .01 : 1.1;
  for (let i = 1; i < steps; i++) {
    const t = i / steps, p = [start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t];
    if (!cityWalkable(p, blocks, clearance)) return false;
    if (cost && (cost[cellAt(p)] || 99) > limit) return false;
  }
  return true;
}
function withinAreas(start, end, bounds) {
  if (!isAreas(bounds) || bounds.length < 2) return true;
  if (bounds.some(([l, t, r, b]) => [start, end].every(([x, z]) => x >= l && x <= r && z >= t && z <= b))) return true;
  const steps = Math.ceil(Math.hypot(end[0] - start[0], end[1] - start[1]) / .8);
  for (let i = 1; i < steps; i++) {
    const f = i / steps;
    if (!inside([start[0] + (end[0] - start[0]) * f, start[1] + (end[1] - start[1]) * f], bounds, .2)) return false;
  }
  return true;
}

const distance = ([x, z], [a, b]) => Math.hypot(x - a, z - b);

// The nearest open cell to a point (a walker standing in a doorway or by a wall still gets a route).
function nearestOpen(grid, point) {
  const start = cellAt(point);
  if (start >= 0 && grid.cost[start]) return start;
  const c0 = start % cols, r0 = Math.floor(start / cols);
  for (let ring = 1; ring < 6; ring++) {
    let best = -1, bestD = Infinity;
    for (let dr = -ring; dr <= ring; dr++) for (let dc = -ring; dc <= ring; dc++) {
      if (Math.max(Math.abs(dr), Math.abs(dc)) !== ring) continue;
      const c = c0 + dc, r = r0 + dr;
      if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
      const i = r * cols + c;
      if (!grid.cost[i]) continue;
      const d = distance(cellCenter(i), point);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best >= 0) return best;
  }
  return -1;
}
export function reachable(start, goal, env = layout) {
  if (!env.bounds?.city) return true;
  const grid = env.grid;
  const a = nearestOpen(grid, start), b = cellAt(goal);
  return a >= 0 && b >= 0 && grid.cost[b] > 0 && grid.zone[a] === grid.zone[b];
}

function gridRoute(start, goal, env) {
  const grid = env.grid;
  const from = nearestOpen(grid, start), to = nearestOpen(grid, goal);
  if (from < 0 || to < 0 || grid.zone[from] !== grid.zone[to]) return [];
  // A* with a binary heap.
  const g = new Float32Array(grid.cost.length).fill(Infinity);
  const came = new Int32Array(grid.cost.length).fill(-1);
  const closed = new Uint8Array(grid.cost.length);
  const heap = [];
  const goalP = cellCenter(to);
  const h = i => { const [x, z] = cellCenter(i); const dx = Math.abs(x - goalP[0]), dz = Math.abs(z - goalP[1]); return Math.max(dx, dz) + .414 * Math.min(dx, dz); };
  const push = (i, f) => {
    heap.push([f, i]);
    let n = heap.length - 1;
    while (n > 0) { const p = (n - 1) >> 1; if (heap[p][0] <= heap[n][0]) break; [heap[p], heap[n]] = [heap[n], heap[p]]; n = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let n = 0;
      for (;;) {
        const a = 2 * n + 1, b = a + 1;
        let m = n;
        if (a < heap.length && heap[a][0] < heap[m][0]) m = a;
        if (b < heap.length && heap[b][0] < heap[m][0]) m = b;
        if (m === n) break;
        [heap[m], heap[n]] = [heap[n], heap[m]];
        n = m;
      }
    }
    return top[1];
  };
  g[from] = 0;
  push(from, h(from));
  while (heap.length) {
    const i = pop();
    if (closed[i]) continue;
    closed[i] = 1;
    if (i === to) break;
    const c = i % cols, r = Math.floor(i / cols);
    for (const j of neighbours(i)) {
      if (!grid.cost[j] || closed[j]) continue;
      const diagonal = j % cols !== c && Math.floor(j / cols) !== r;
      // No squeezing diagonally between two closed cells.
      if (diagonal && (!grid.cost[r * cols + j % cols] || !grid.cost[Math.floor(j / cols) * cols + c])) continue;
      const step = (diagonal ? 1.414 : 1) * cell * (grid.cost[i] + grid.cost[j]) / 2;
      if (g[i] + step < g[j]) {
        g[j] = g[i] + step;
        came[j] = i;
        push(j, g[j] + h(j) * cell);
      }
    }
  }
  if (from !== to && came[to] < 0) return [];
  const cells = [];
  for (let i = to; i !== -1; i = i === from ? -1 : came[i]) cells.unshift(cellCenter(i));
  // String-pull: keep only the corners, never cutting a corner over grass or through anything solid.
  const points = [start, ...cells.slice(1, -1), goal];
  const route = [];
  let anchor = 0;
  while (anchor < points.length - 1) {
    let next = anchor + 1;
    while (next + 1 < points.length && clearCity(points[anchor], points[next + 1], env.blocks, grid.cost)) next++;
    route.push(points[next]);
    anchor = next;
  }
  return route;
}

export function pathBetween(start, goal, { bounds = layout.bounds, blocks = layout.blocks, lanes = layout.lanes, grid } = layout) {
  if (!walkable(goal, bounds, blocks)) return [];
  if (bounds?.city) {
    const env = grid ? { bounds, blocks, grid } : blocks === layout.blocks ? layout : gridFor(blocks);
    if (distance(start, goal) < 40 && clearCity(start, goal, blocks, env.grid.cost)) return [goal];
    return gridRoute(start, goal, env);
  }
  if (clearSegment(start, goal, blocks, bounds)) return [goal];
  const nodes = [start, goal, ...lanes.filter(point => walkable(point, bounds, blocks))];
  const costs = nodes.map(() => Infinity);
  const previous = nodes.map(() => -1);
  const open = new Set(nodes.keys());
  costs[0] = 0;
  while (open.size) {
    const current = [...open].reduce((best, node) => costs[node] < costs[best] ? node : best);
    if (current === 1 || !Number.isFinite(costs[current])) break;
    open.delete(current);
    for (const next of open) {
      const price = costs[current] + distance(nodes[current], nodes[next]);
      if (price >= costs[next] || !clearSegment(nodes[current], nodes[next], blocks, bounds)) continue;
      costs[next] = price;
      previous[next] = current;
    }
  }
  const route = [];
  if (previous[1] === -1) return route;
  for (let i = 1; i > 0; i = previous[i]) route.unshift(nodes[i]);
  return route;
}
