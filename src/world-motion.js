import { pathBetween, walkable } from './navigation.js';

export function nearbyPoint(origin, slot, environment, spread = 4) {
  for(let attempt=0;attempt<10;attempt++) {
    const seed=(Math.imul(slot ^ Math.imul(attempt+1,0x9e3779b9),0x85ebca6b)>>>0)/4294967296;
    const angle=seed*Math.PI*2;
    const radius=spread*(.45+.55*((seed*53)%1));
    const point=[origin[0]+Math.cos(angle)*radius,origin[1]+Math.sin(angle)*radius];
    if(walkable(point,environment.bounds,environment.blocks) && pathBetween(origin,point,environment).length) return point;
  }
  return origin;
}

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

export function viewingPath(start, point, environment) {
  for(const radius of [1.8,2.7,3.5]) {
    const candidates=Array.from({length:8},(_,i)=>[
      point[0]+Math.cos(i*Math.PI/4)*radius,point[1]+Math.sin(i*Math.PI/4)*radius
    ]).sort((a,b)=>Math.hypot(a[0]-start[0],a[1]-start[1])-Math.hypot(b[0]-start[0],b[1]-start[1]));
    for(const candidate of candidates) {
      if(!walkable(candidate,environment.bounds,environment.blocks)) continue;
      const path=pathBetween(start,candidate,environment);
      if(path.length || Math.hypot(candidate[0]-start[0],candidate[1]-start[1])<.25) return path;
    }
  }
  return null;
}
