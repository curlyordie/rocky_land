import { pathBetween } from './navigation.js';
import { frontDoor, kennel, landmarks } from './world-config.js';

export const homeDoor = frontDoor(landmarks.home);
export const doorstep = landmarks.home.stop;

// The front door sits in the house's clearance, so pathfinding stops at the doorstep and the last step is added by hand.
export function walkTo(from, goal, last) {
  const route = pathBetween(from, goal);
  if (!last) return route;
  if (route.length) return [...route, last];
  return Math.hypot(from[0] - goal[0], from[1] - goal[1]) < .6 ? [last] : [];
}

export const routeToKennel = from => pathBetween(from, kennel.visit);
export const routeIntoHouse = from => walkTo(from, doorstep, homeDoor);
export const routeToCollect = from => pathBetween(from, kennel.visit);

// Pure bedtime phase machine. The scene walks the routes; this only decides what happens next.
export function advanceBedtime(phase, { sleepy, arrived, settled, waited = 0, alreadyAsleep = false } = {}) {
  if (sleepy) {
    if (alreadyAsleep && (phase === 'awake' || !phase)) return 'inside';
    if (phase === 'awake' || phase === 'waking' || phase === 'collecting') return 'toKennel';
    if (phase === 'toKennel' && arrived) return 'tuckingIn';
    if (phase === 'tuckingIn' && (settled || waited > 8)) return 'entering';
    if (phase === 'entering' && arrived) return 'inside';
    return phase || 'awake';
  }
  if (phase === 'awake' || !phase) return 'awake';
  if (phase === 'inside' || phase === 'entering' || phase === 'toKennel' || phase === 'tuckingIn') return 'waking';
  if (phase === 'waking' && arrived) return 'collecting';
  if (phase === 'collecting' && waited > 1.6) return 'awake';
  return phase;
}
