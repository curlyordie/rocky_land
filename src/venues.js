import { homeInterior } from './world-config.js';

const rooms={
  network:{floor:'#263a4a',wall:'#283545',trim:'#599eb4',station:[-2.9,-1.0],furniture:[
    ['terminal',-3.2,.1,1.55,.77],['terminal',-3.2,1.52,1.55,.77],['terminal',-3.2,2.94,1.55,.77],['rack',4.25,.6,1.6,2.9]]},
  science:{floor:'#443e59',wall:'#373853',trim:'#b6aad2',station:[2.7,-1.2],furniture:[
    ['bench',-2.8,-.7,3.1,.59],['bench',-2.8,.67,3.1,.59],['bench',-2.8,2.04,3.1,.59],['exhibit',3.75,.5,2.16,1.38]]},
  music:{floor:'#574039',wall:'#593548',trim:'#ce9564',station:[2.5,-1.02],furniture:[
    ['stage',-.3,-.9,3.1,1.35],['booth',-4.5,.65,1.7,1.6],['booth',-4.5,2.7,1.7,1.4],['table',3.9,1.8,1.3,1.2]]},
  coffee:{floor:'#56575f',wall:'#395861',trim:'#8bccc0',station:[-1.2,-1.13],furniture:[
    ['booth',3.8,-.75,1.65,1.5],['booth',3.8,1.38,1.65,1.5],['booth',3.8,3.02,1.65,.87],['table',-3.7,1.13,1.55,1.11]]},
  food:{floor:'#593d35',wall:'#603a45',trim:'#d89074',station:[.1,.71],furniture:[
    ['counter',-.7,-.72,4.5,.75],['counter',-2.57,.5,.75,1.78],['booth',4.25,1.8,1.72,1.51]]},
  market:{floor:'#586458',wall:'#335147',trim:'#b9d19a',station:[-.1,-1.2],furniture:[
    ['rack',-2.2,1.13,1.25,2.9],['rack',2.2,1.13,1.25,2.9],['counter',4.6,2.48,1.6,.8]]},
  gallery:{floor:'#5c526a',wall:'#423950',trim:'#e4a6bc',station:[1.6,-1.12],furniture:[
    ['exhibit',-3.8,.7,1.25,.92],['exhibit',.2,-.37,.96,.96],['exhibit',3.7,2.12,1.15,1.12]]},
  library:{floor:'#534134',wall:'#4b3b42',trim:'#cfaa79',station:[0,-1.1],furniture:[
    ['rack',-2.6,.9,1.25,3.9],['rack',2.6,.9,1.25,3.9],['table',4.7,-.59,1.35,1.06]]},
  exhibit:{floor:'#344657',wall:'#2b394b',trim:'#80c2d0',station:[1.8,-1.12],furniture:[
    ['exhibit',-3.3,1.2,1.8,1.7],['exhibit',.11,-.16,1.51,1.31],['bench',3.8,2.55,2.45,.69]]},
  study:{floor:'#434551',wall:'#353641',trim:'#a99aaf',station:[-1.1,-1.13],furniture:[
    ['table',-3,1.15,2,1.35],['rack',4.2,.5,1.4,2.6]]}
};
const shared={
  observatory:'exhibit',aquarium:'exhibit',garden:'exhibit',zoo:'exhibit',museum:'exhibit',travelhouse:'exhibit',
  musichall:'music',cinema:'science',stadium:'science',workshop:'network',radiotower:'network',lab:'network',
  foodhall:'food',teahouse:'coffee',newsroom:'network',halloffame:'gallery',lighthouse:'gallery',curiosity:'gallery'
};
const navigable=new Map();
const home={...homeInterior,station:[-1.1,.62],door:[0,2.2]};
export function venueLayout(place) {
  if(place?.theme==='home' || place?.theme==='cottage') return home;
  const type=Object.hasOwn(rooms,place?.theme) ? place.theme : shared[place?.theme] ?? 'study';
  const mirror=place?.built && (place.seed ?? 0)%2===1 ? -1 : 1;
  const key=place?.built ? `${type}/${place.walls}/${mirror}` : type;
  if(navigable.has(key)) return navigable.get(key);
  const base=rooms[type];
  const room=place?.built ? {...base,wall:place.walls,station:[base.station[0]*mirror,base.station[1]],
    furniture:base.furniture.map(([kind,x,z,w,d])=>[kind,x*mirror,z,w,d])} : base;
  const back=[-5.6,-4.18,5.6,-1.96];
  const layout={...room,type,bounds:[6.45,4.37],spawn:[0,2.6],door:[0,3.68],exit:[0,3.7],
    blocks:[back,...room.furniture.map(([,x,z,w,d])=>[x-w/2-.12,z-d/2-.12,x+w/2+.12,z+d/2+.12])],
    lanes:[room.station,[0,3.66],[-5.6,3.65],[5.6,3.65],[-5.54,-1.43],[5.54,-1.43],[0,-1.32],[-1.5,.45],[1.4,.45],[0,1.9]]};
  navigable.set(key,layout);
  return layout;
}

export function doorwayAt(place) {
  const reach=(place.front[0] ? place.size[0] : place.size[1])/2;
  return place.center.map((value,index)=>value+place.front[index]*(reach-.56));
}

export function entryPhase(seconds,arrival,taskEnd) {
  const duration=3.2;
  const leave=Math.max(arrival+duration+14,taskEnd+8);
  if(seconds<arrival) return {inside:false,progress:0,open:0,at:0};
  if(seconds<arrival+duration) {
    const progress=(seconds-arrival)/duration;
    return {inside:false,entering:true,progress,open:Math.min(1,progress*4),at:0};
  }
  if(seconds<leave) return {inside:true,progress:1,open:Math.max(0,1-(seconds-arrival-duration)/1.4,1-(leave-seconds)/1.1),
    at:seconds-arrival-duration,untilExit:leave-seconds};
  if(seconds<leave+duration) {
    const progress=1-(seconds-leave)/duration;
    return {inside:false,progress,open:Math.min(1,progress*4),at:0};
  }
  return {inside:false,progress:0,open:0,at:0};
}

export function streetPortal(place, offset=.72) {
  const [fx,fz]=place.front;
  const depth=fx ? place.size[0] : place.size[1];
  return [place.center[0]+fx*(depth/2+offset),place.center[1]+fz*(depth/2+offset)];
}

export function crossesDoor(from,to,door,normal,width=.72) {
  const distance=point=>(point[0]-door[0])*normal[0]+(point[1]-door[1])*normal[1];
  const before=distance(from), after=distance(to);
  if (before<0 || after>=0) return false;
  const t=before/(before-after);
  const x=from[0]+(to[0]-from[0])*t, z=from[1]+(to[1]-from[1])*t;
  return Math.abs((x-door[0])*normal[1]-(z-door[1])*normal[0])<=width;
}
