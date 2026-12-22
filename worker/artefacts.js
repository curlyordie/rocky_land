import { dogStops, WORLD_SLOT_MS } from '../src/life-world.js';
import { lakeInlet, mapBounds, surfaceKind } from '../src/world-map.js';
import { cityLayout, walkable } from '../src/navigation.js';
import { landmarks, placeOf } from '../src/world-config.js';

const week=1008;
const hour=6;
const relics=[
  {titles:['The Split Totem','The River Marker','The Three-notch Stone'],skill:'evidence',area:'history',style:null,
    lesson:'A matching mark suggests a connection. Check a second clue before deciding the two came from the same place.',
    clue:'The chipped face has three marks: a wave, a square and a lamp. The same shapes could belong to several places.'},
  {titles:['Printer’s Test Strip','The Drypoint Plate','The Colour Registration Card'],skill:'composition',area:'art',style:'ukiyo',
    lesson:'Strong contrast and clean gaps keep a shape readable. Overlap can carry depth without adding another colour.',
    clue:'The little print was pulled in layers. On the reverse someone marked the gaps they wanted to keep clear.'},
  {titles:['Lakekeeper’s Notebook','The Fog Log','The Pier Weather Slate'],skill:'weather',area:'science',style:null,
    lesson:'Compare the sky at two times and check whether the change matches your prediction.',
    clue:'The lakekeeper marked what they expected beside what they could actually see from the hill.'},
  {titles:['The Broken Music Box','The Skipping Record','The Silent-Beat Cylinder'],skill:'phrasing',area:'music',style:null,
    lesson:'A deliberate rest can make the next phrase stand out. Compare what it feels like when the phrase runs straight through.',
    clue:'The gap in the tune repeats at the same point. It sounds almost deliberate.'}
];
const printVariants=[
  {style:'ukiyo'},
  {style:'charcoal',clue:'There is a study clipped to the scratched plate. Only the darkest lines and the light paper read from a distance.',
    lesson:'Group the darkest values and leave the light paper alone. A shape can read clearly with only a few strong marks.'},
  {style:'pointillism',clue:'The card has rows of ink dots. Some overlap and some leave paper showing between them.',
    lesson:'Separate marks can blend at a distance. Change how far apart the marks sit instead of adding another pigment.'}
];
const zones=['lake','garden','lookout','playpark','wall','home','relay','university'];
const weekStart=slot=>Math.floor(slot/week)*week;
export function openSite(point, built=[], clearance=.65) {
  const [x,z]=point;
  if(x<mapBounds[0]+3 || x>mapBounds[2]-3 || z<mapBounds[1]+3 || z>mapBounds[3]-3) return false;
  if(surfaceKind(point)!=='grass' || Math.hypot(x-lakeInlet.center[0],z-lakeInlet.center[1])<lakeInlet.radius+clearance) return false;
  const {bounds,blocks}=cityLayout();
  return walkable(point,bounds,blocks,clearance) && !built.some(place=>place.center && place.size &&
    Math.abs(x-place.center[0])<place.size[0]/2+clearance && Math.abs(z-place.center[1])<place.size[1]/2+clearance);
}

export function groundNear(anchor, seed, roll, {occupied=[],built=[],integer=false,maxRadius=15,accept=()=>true}={}) {
  for(let i=0;i<55;i++) {
    const angle=roll(seed,865+i*2)*Math.PI*2;
    const radius=2+roll(seed,866+i*2)*(maxRadius-2);
    const point=[anchor[0]+Math.cos(angle)*radius,anchor[1]+Math.sin(angle)*radius]
      .map(value=>integer ? Math.round(value) : Math.round(value*10)/10);
    if(openSite(point,built) && occupied.every(other=>Math.hypot(point[0]-other[0],point[1]-other[1])>2) && accept(point)) return point;
  }
  return null;
}

function nextBatch(slot, index, roll, occupied, built) {
  const entries=[];
  for(const [i,relic] of relics.entries()) {
    for(let j=0;j<zones.length;j++) {
      const location=zones[(i*2+index+j)%zones.length];
      const point=groundNear(dogStops[location] ?? landmarks[location].stop,slot+i*17+j,roll,
        {integer:true,built,occupied:[...occupied,...entries.map(item=>item.point)]});
      if(!point) continue;
      const title=relic.titles[index%relic.titles.length]+(index>=relic.titles.length ? ' · '+(index+1) : '');
      entries.push({...relic,...(i===1 ? printVariants[index%printVariants.length] : {}),titles:undefined,id:index+':'+i,title,point,location});
      break;
    }
  }
  return {index,entries,openedAt:slot};
}

export function archaeologyAt(previous,slot,roll,built=[],occupied=[]) {
  const digs=[...(previous?.archaeology?.digs ?? [])];
  let batch=previous?.archaeology?.batch;
  let knows=previous?.archaeology?.knows ?? false;
  const stop=previous?.stops?.find(item=>item.mode==='dig');
  if(stop && previous.slot<slot && !digs.some(item=>item.at===previous.slot)) {
    const relic=batch?.entries.find(item=>item.id===stop.relic);
    digs.push({at:previous.slot,point:stop.point,location:stop.location,...(relic ? {relic} : {})});
    knows=true;
  }
  const complete=batch?.entries.length && batch.entries.every(item=>digs.some(dig=>dig.relic?.id===item.id));
  if(!batch || (complete && weekStart(slot)>weekStart(batch.openedAt))) {
    batch=nextBatch(slot,(batch?.index ?? -1)+1,roll,[...occupied,...digs.map(item=>item.point)],built);
  }
  if(batch) {
    const blocked=[...occupied,...digs.map(item=>item.point),...batch.entries.map(item=>item.point)];
    batch={...batch,entries:batch.entries.map(entry=>{
      if(digs.some(item=>item.relic?.id===entry.id) || openSite(entry.point,built)) return entry;
      const point=groundNear(dogStops[entry.location],slot,roll,{integer:true,built,occupied:blocked});
      if(point) blocked.push(point);
      return point ? {...entry,point} : entry;
    })};
  }
  return {digs,batch,knows};
}

export function digStop(archaeology, previous,slot,roll,built=[]) {
  const nearby=new Set([previous?.from,...(previous?.stops ?? []).filter(stop=>['sniff','explore','watch'].includes(stop.mode)).map(stop=>stop.location)]);
  const latest=archaeology.digs.at(-1);
  if(slot-(latest?.at ?? -Infinity)<hour || roll(slot,842)>(archaeology.knows ? .42 : .31)) return null;
  const relic=archaeology.batch?.entries.find(item=>nearby.has(item.location) && openSite(item.point,built) &&
    !archaeology.digs.some(dig=>dig.relic?.id===item.id));
  if(!relic) return null;
  if(archaeology.knows) return {mode:'dig',location:relic.location,point:relic.point,relic:relic.id,at:20,activity:'Digging where the soil smells different'};
  const point=groundNear(relic.point,slot-7,roll,{integer:true,built,occupied:[...archaeology.digs.map(dig=>dig.point),...archaeology.batch.entries.map(item=>item.point)]});
  return point ? {mode:'dig',location:relic.location,point,at:20,activity:'Scratching at loose soil'} : null;
}

export function artefactChat(life) {
  const dig=life.dog?.archaeology?.digs.find(item=>item.relic && !life.artefacts?.[item.relic.id]);
  if(!dig) return null;
  const {relic}=dig;
  return {kind:'artefact',topic:relic.title,artefact:relic,lines:[
    {who:'ricky',text:`I dug up something near ${placeOf(dig.location)?.name ?? 'the path'}. It looks like ${relic.title}. ${relic.clue}`},
    {who:'rocky',text:'Leave it with me a minute. I want to see what I can make of it.'},
    {who:'ricky',text:'All right. The soil’s still loose where I found it.'}
  ]};
}

export function rememberArtefact(life,chat,slot) {
  if(chat?.artefact) life.artefacts={...life.artefacts,[chat.artefact.id]:{...chat.artefact,toldAt:slot}};
}

export function artefactOption(life,slot,roll) {
  const finds=Object.values(life.artefacts ?? {});
  const pending=finds.filter(item=>!item.understoodAt && slot>item.toldAt);
  const chosen=pending[Math.floor(roll(slot,850)*pending.length)];
  if(chosen) return {action:'quiet',location:'home',interest:chosen.area,activity:'Examining '+chosen.title,
    thought:chosen.lesson,understand:chosen.id};
  const skill=finds.find(item=>item.understoodAt && !item.applied && ['weather','evidence'].includes(item.skill) && slot-item.understoodAt>=3 && (!item.prediction || slot>=item.prediction.at));
  if(!skill) return null;
  if(skill.skill==='weather') return {action:'lookout',location:'lookout',interest:'science',activity:'Checking a forecast over Mercury Lake',
    thought:skill.lesson,applyArtefact:skill.id};
  const first=!skill.comparison;
  return {action:'quiet',location:first ? 'wall' : 'lookout',interest:'history',
    activity:first ? 'Comparing the totem’s marks with the Chalk Wall' : 'Checking a second clue above Mercury Lake',
    thought:first ? 'That square could match the Chalk Wall, but a square by itself tells me very little.'
      : 'From the hill I can see the lamp and the bend in the lake lined up. That fits two marks. Maybe it’s an old waymarker for the crossing. I’ll look for a matching stone along the shore.',
    applyArtefact:skill.id};
}

export function checkLake(life,find,slot,weatherAt) {
  const now=weatherAt(slot*WORLD_SLOT_MS);
  if(!find.prediction) {
    const guess=['fog','rain'].includes(now.kind) ? 'cloudy' : now.kind;
    life.artefacts[find.id]={...find,prediction:{kind:guess,at:slot+18}};
    return `The sky is ${now.kind} now. I reckon it’ll be ${guess} by the next weather change. I’ll check.`;
  }
  if(slot<find.prediction.at) return null;
  const observed=now.kind;
  return `I expected ${find.prediction.kind}. When I came back, it was ${observed}.`;
}
