export const gardenPlots = [[13.4,-13.03],[15.1,-13.02],[17.2,-13.03],[19.3,-13.05],[24.4,-13.05],[26.2,-13.05],[28.2,-13.05],[30,-13.05]];
export const dogStops = { wall:[1.5,8.7], garden:[16.9,-12.04], home:[-15.15,5.45], relay:[-7.2,-2.6],
  pub:[-5.3,5.4], market:[17.6,-4.6], lake:[22,-14.1], university:[8,-3.05], diner:[16.8,5.2] };

export const WORLD_SLOT_MS = 600000;
export const STUDY_END = 105;
export const worldSeconds = (slot, now=Date.now()) =>
  Number.isFinite(slot) ? Math.max(0,(now-slot*WORLD_SLOT_MS)/1000) : 0;

export const activityWindows = {
  row: [45,270], feed: [52,58], pet: [52,58], treat: [52,58],
  talkDog: [55,140], walkDog: [52,215], garden: [50,180],
  make: [55,215], compose: [55,180], quiet: [40,175],
  beer: [48,77], coffee: [48,77], water: [48,77],
  soup: [48,95], burger: [48,95]
};

export function activityPhase(action, seconds) {
  const window=activityWindows[action];
  if(!window) return null;
  const [start,end]=window;
  return seconds>=start && seconds<end ? (seconds-start)/(end-start) : null;
}

export const dogModeLabel = {
  sniff:'following a scent', play:'playing', nap:'having a nap',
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
