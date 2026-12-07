import { district, kennel, landmarks } from './world-config.js';

const clearance = .46;
export function footprint({ center: [x, z], size: [w, d] }) {
  return [x - w / 2, z - d / 2, x + w / 2, z + d / 2];
}
export const cityBlocks = [...Object.values(landmarks).map(footprint), footprint(kennel)];
export const cityLanes = [
  [-15.5, 0], [-10, 0], [-5, 0], [0, 0], [5, 0], [9, 0], [13, 0],
  [0, -4.8], [0, -9.8], [0, 4.4], [0, 10.8],
  [-15.5, 6.2], [-15.5, -6.2], [-4.8, -5.9], [2.8, -5.9], [2.8, 8.6],
  [-4.8, 8.6], [13.9, -3.8], [14, 4.6], [15.2, -4.3],
  ...Object.values(landmarks).map(place => place.stop)
];

export function walkable([x, z], bounds, blocks, padding = clearance) {
  return Math.abs(x) <= bounds[0] - padding && Math.abs(z) <= bounds[1] - padding &&
    !blocks.some(([left, top, right, bottom]) =>
      x > left - padding && x < right + padding && z > top - padding && z < bottom + padding);
}

function clearSegment(start, end, blocks) {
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

export function pathBetween(start, goal, { bounds = district.bounds, blocks = cityBlocks, lanes = cityLanes } = {}) {
  if (!walkable(goal, bounds, blocks)) return [];
  if (clearSegment(start, goal, blocks)) return [goal];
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
      if (price >= costs[next] || !clearSegment(nodes[current], nodes[next], blocks)) continue;
      costs[next] = price;
      previous[next] = current;
    }
  }
  const route = [];
  if (previous[1] === -1) return route;
  for (let i = 1; i > 0; i = previous[i]) route.unshift(nodes[i]);
  return route;
}
