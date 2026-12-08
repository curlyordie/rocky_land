import { pathBetween } from './navigation.js';

export function timedPath(start, stops, speed, environment) {
  const legs=[];
  let from=start, duration=0;
  for(const stop of stops) {
    for(const to of pathBetween(from,stop,environment)) {
      const distance=Math.hypot(to[0]-from[0],to[1]-from[1]);
      if(distance<.001) continue;
      const end=duration+distance/speed;
      legs.push({from,to,start:duration,end,heading:Math.atan2(to[0]-from[0],to[1]-from[1])});
      from=to;
      duration=end;
    }
  }
  return {start,legs,duration};
}

export function pathAt(path, seconds) {
  const leg=path.legs.find(item=>item.end>seconds) ?? path.legs.at(-1);
  if(!leg) return {point:path.start,heading:null,moving:false};
  const t=Math.max(0,Math.min(1,(seconds-leg.start)/(leg.end-leg.start)));
  return {
    point:[leg.from[0]+(leg.to[0]-leg.from[0])*t,leg.from[1]+(leg.to[1]-leg.from[1])*t],
    heading:leg.heading,moving:seconds>=0 && seconds<path.duration
  };
}

export function loopAt(path, seconds, rest=12) {
  const period=path.duration+rest;
  const current=seconds<0 ? seconds : seconds%period;
  return pathAt(path,current);
}
