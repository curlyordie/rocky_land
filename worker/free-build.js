import { plantingDigs } from '../src/dig-sites.js';
import { groundNear, openSite } from './artefacts.js';
import { landmarks } from '../src/world-config.js';
import { mapBounds } from '../src/world-map.js';
import { gardenPlots } from '../src/life-world.js';

const structures=[
  {kind:'tree',title:'Plant a tree',reason:'I want to see a bit of shade here as the sun moves.'},
  {kind:'bench',title:'Build a bench',reason:'This spot’s worth sitting in for a while.'},
  {kind:'lantern',title:'Put up a lantern',reason:'I keep passing this corner after dark. A little light would change how it feels.'},
  {kind:'shelter',title:'Build a small shelter',reason:'I’d like somewhere to stop here when it rains.'},
  {kind:'sculpture',title:'Make a sculpture',reason:'I want to see what this bit of open ground looks like with one strong shape on it.'},
  {kind:'planter',title:'Put in a planter',reason:'I’d like to see some colour here as it grows.'}
];

export function freeBuildOption(state, built, roll) {
  const {life,slot}=state;
  const builds=life.fieldBuilds ?? [];
  if(slot-(life.lastFieldBuild ?? -Infinity)<18) return null;
  const revising=builds.filter(item=>slot-item.at>=144);
  if(revising.length && (roll(slot,843)<.23 || builds.length>=60)) {
    const old=revising[Math.floor(roll(slot,844)*revising.length)];
    const remove=roll(slot,845)<.36;
    return {action:'craftWard',location:old.location,interest:'places',site:old.point,
      activity:`${remove ? 'Taking down' : 'Reworking'} a ${old.kind} near ${landmarks[old.location].name}`,
      thought:remove ? 'I’d like to see the spot with some space around it again.' : 'I want to see how it reads turned toward the path.',
      fieldBuild:{...old,rotation:old.rotation+Math.PI/2,color:'#bfadca',remove}};
  }
  if(builds.length>=60) return null;
  const archaeology=life.dog?.archaeology;
  const digs=archaeology?.digs ?? [];
  const buried=(archaeology?.batch?.entries ?? []).filter(entry=>!digs.some(dig=>dig.relic?.id===entry.id));
  const occupied=[...builds.map(item=>item.point),...gardenPlots,...buried.map(item=>item.point)];
  const reuse=plantingDigs(digs,slot).find(dig=>openSite(dig.point,built) &&
    occupied.every(point=>Math.hypot(dig.point[0]-point[0],dig.point[1]-point[1])>2));
  if(reuse && roll(slot,861)<.72) {
    const kind=roll(slot,862)<.54 ? 'tree' : 'planter';
    const {point,location}=reuse;
    return {action:'craftWard',location,interest:'nature',site:point,
      activity:`Planting a ${kind} where Ricky dug near ${landmarks[location].name}`,
      thought:'Ricky loosened the soil here. I can fill it in and grow something in this spot.',
      fieldBuild:{id:slot,location,point,kind,color:'#8cc68f',rotation:roll(slot,849)*Math.PI*2}};
  }
  const places=Object.keys(landmarks).filter(id=>id!=='garden');
  const known=life.venueVisits?.find(visit=>places.includes(visit.location) && slot-visit.at<72)?.location;
  const anchorLocation=known && roll(slot,846)<.47 ? known : places[Math.floor(roll(slot,847)*places.length)];
  const [left,top,right,bottom]=mapBounds;
  const explore=roll(slot,855)<.28;
  const anchor=explore ? [left+6+(right-left-12)*roll(slot,856),top+6+(bottom-top-12)*roll(slot,857)] : landmarks[anchorLocation].stop;
  const point=groundNear(anchor,slot,roll,{built,occupied});
  const nearest=point && places.reduce((closest,id)=>{
    const distance=key=>Math.hypot(point[0]-landmarks[key].stop[0],point[1]-landmarks[key].stop[1]);
    return distance(id)<distance(closest) ? id : closest;
  },anchorLocation);
  const location=nearest ?? anchorLocation;
  if(!point) return null;
  const available=structures.filter(item=>item.kind!=='shelter' || openSite(point,built,1.3));
  const area=life.lesson?.area;
  const inspiredBy={art:['sculpture','planter'],nature:['tree','planter'],science:['lantern','shelter'],places:['bench','shelter']}[area];
  const preferred=available.filter(item=>inspiredBy?.includes(item.kind));
  const pool=preferred.length && roll(slot,858)<.66 ? preferred : available;
  const item=pool[Math.floor(roll(slot,848)*pool.length)];
  return {action:'craftWard',location,interest:item.kind==='tree' ? 'nature' : 'places',site:point,
    activity:item.title+' near '+landmarks[location].name,thought:item.reason,
    fieldBuild:{id:slot,location,point,kind:item.kind,color:landmarks[location].color,rotation:roll(slot,849)*Math.PI*2}};
}
