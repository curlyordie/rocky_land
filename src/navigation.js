import { district, kennel, landmarks } from './world-config.js';

const clearance = .46;
export function footprint({ center: [x, z], size: [w, d] }) {
  return [x - w / 2, z - d / 2, x + w / 2, z + d / 2];
}
export const cityBlocks = [...Object.values(landmarks).filter(place=>!place.outdoor).map(footprint), footprint(kennel)];
export const cityLanes = [
  [-15.5, 0], [-10, 0], [-5, 0], [0, 0], [5, 0], [9, 0], [13, 0],
  [0, -4.8], [0, -9.8], [0,-12.05], [16.2,-12.05], [22.5,-12.05], [22.5,-14.3], [0, 4.4], [0, 10.8],
  [-15.5, 6.2], [-15.5, -6.2], [-4.8, -5.9], [2.8, -5.9], [2.8, 8.6],
  [-4.8, 8.6], [13.9, -3.8], [14, 4.6], [15.2, -4.3],
  ...Object.values(landmarks).map(place => place.stop)
];

// bounds is either [halfWidth, halfDepth] (the original ward, centred on the origin) or a list of rectangles
// [left, top, right, bottom] whose union is walkable (the ward plus the districts Rocky has opened).
const isAreas = bounds => Array.isArray(bounds[0]);
function inside([x, z], bounds, padding) {
  if (!isAreas(bounds)) return Math.abs(x) <= bounds[0] - padding && Math.abs(z) <= bounds[1] - padding;
  return bounds.some(([l, t, r, b]) => x >= l + padding && x <= r - padding && z >= t + padding && z <= b - padding);
}
export function walkable([x, z], bounds, blocks, padding = clearance) {
  return inside([x, z], bounds, padding) &&
    !blocks.some(([left, top, right, bottom]) =>
      x > left - padding && x < right + padding && z > top - padding && z < bottom + padding);
}
// A straight step that stays inside one rectangle is fine; otherwise sample along it so it can't cut a corner outside.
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

// The live city layout: the ward plus whatever Rocky has built. Set by the scene when his city changes.
const ward = [-district.bounds[0], -district.bounds[1], district.bounds[0], district.bounds[1]];
const lakeWalk = [[11.8,-13.6,32.85,-11.35], [21.55,-18.43,23.45,-12.45]];
let layout = { bounds: [ward,...lakeWalk], blocks: cityBlocks, lanes: cityLanes };
export const cityLayout = () => layout;
export function setCityLayout({ districts = [], places = [] } = {}) {
  const south = districts.some(d => d.arm === 'south') ? [[-6.2, 12.4], [6.2, 12.4], [-6.2, 15], [6.2, 15]] : [];
  layout = {
    bounds: [ward, ...lakeWalk, ...districts.map(d => d.rect)],
    blocks: [...cityBlocks, ...places.map(footprint)],
    lanes: [...cityLanes, ...districts.flatMap(d => d.lanes), ...south, ...places.map(place => place.stop)]
  };
  return layout;
}

function clearSegment(start, end, blocks, bounds) {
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

const distance = ([x,z], [a,b]) => Math.hypot(x - a, z - b);

export function pathBetween(start, goal, { bounds = layout.bounds, blocks = layout.blocks, lanes = layout.lanes } = {}) {
  if (!walkable(goal, bounds, blocks)) return [];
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
