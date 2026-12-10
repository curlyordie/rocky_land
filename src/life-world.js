import { lookout as lookoutSpot } from './world-map.js';
// Rocky's beds in the Lakeside Garden: two rows of four inside the fence.
export const gardenPlots = [[5,-19.9],[7,-19.9],[9,-19.9],[11,-19.9],[5,-18.1],[7,-18.1],[9,-18.1],[11,-18.1]];
// Where Ricky goes when he heads somewhere on his own: just off each place's doorstep.
export const fetchPark = { launcher:[11.9,22.5], start:[12.9,22.5], targets:[[17,22.5],[16.6,24.3],[16.8,20.8]] };
export const dogStops = { playpark:fetchPark.start, wall:[1.5,18.0], garden:[9.6,-16.2], home:[-23.4,11.9], relay:[-7.2,-3.4],
  pub:[-7.4,3.6], market:[19.2,-3.4], lake:[21,-23.6], university:[7.6,-3.4], diner:[16.2,3.6], lookout:[lookoutSpot.ricky[0],lookoutSpot.ricky[1]] };

export const WORLD_SLOT_MS = 600000;
export const STUDY_END = 105;
export const worldSeconds = (slot, now=Date.now()) =>
  Number.isFinite(slot) ? Math.max(0,(now-slot*WORLD_SLOT_MS)/1000) : 0;

export const activityWindows = {
  watchFetch:[45,170], cafeFlyer:[38,118], wishDesk:[45,135], wishInspect:[45,140], cafeChat:[45,160], craftWard:[45,230], row: [45,270], feed: [52,58], pet: [52,58], treat: [52,58],
  talkDog: [55,140], walkDog: [52,215], garden: [50,180],
  venueMedia:[50,210], arcade:[50,210], make: [55,215], compose: [55,180], quiet: [40,175],
  beer: [48,77], coffee: [48,77], water: [48,77],
  soup: [48,95], burger: [48,95], lookout: [50,230]
};

export function activityPhase(action, seconds) {
  const window=activityWindows[action];
  if(!window) return null;
  const [start,end]=window;
  return seconds>=start && seconds<end ? (seconds-start)/(end-start) : null;
}

export const dogModeLabel = {
  fetch:'trying the ball launcher', sniff:'following a scent', play:'playing', nap:'having a nap',
  watch:'watching the street', explore:'exploring', together:'with Rocky', sleep:'asleep'
};

export function dogAgenda(dog, slot, now=Date.now()) {
  if(!dog?.stops?.length) return null;
  const seconds=worldSeconds(slot,now);
  const index=dog.stops.findLastIndex(stop=>stop.at<=seconds);
  if(index<0 && dog.from) return {mode:'watch',location:dog.from,from:dog.from,seconds,at:0};
  const stop=dog.stops[Math.max(index,0)];
  const previous=dog.stops[index-1];
  return {...stop,from:previous?.location ?? dog.from ?? stop.location,seconds:seconds-stop.at};
}

export function thoughtAt(life,slot,now=Date.now()) {
  const age=worldSeconds(slot,now);
  return life?.asides?.findLast(aside=>aside.at<=age) ?? life?.thought ?? null;
}
