import { WORLD_SLOT_MS } from './life-world.js';
import { WEATHER_BLOCK_HOURS, weatherAt } from './sky-clock.js';

export const currentWardSlot = () => Math.floor(Date.now()/WORLD_SLOT_MS);
const halfDay=72;
const dubaiOffset=24;
const weatherBlock=WEATHER_BLOCK_HOURS*6;
const weatherBoundary=slot=>Math.floor((slot+dubaiOffset)/weatherBlock)*weatherBlock-dubaiOffset;
export const galleryRotation = slot => Math.floor((slot+dubaiOffset)/halfDay);
export const galleryChangedAt = slot => galleryRotation(slot)*halfDay-dubaiOffset;

const proofs=[
  {title:'Blue after midnight',detail:'Most of the blue printed almost black. Leaving one edge pale put the depth back.'},
  {title:'The second impression',detail:'A tiny slip between passes left a doubled edge. The clean version felt too still.'},
  {title:'Paper between the lines',detail:'Leaving the big white patch alone did more for the print than adding another shape.'}
];
export function mothPrint(slot) {
  const at=Math.floor((slot+dubaiOffset-102)/144)*144+102-dubaiOffset;
  const index=((Math.floor(at/144)%proofs.length)+proofs.length)%proofs.length;
  return {...proofs[index],index,at};
}

export function wardWear(item,slot) {
  const age=slot-item.at;
  if (age<144) return 0;
  if(item.kind==='banner') return Math.min(3,Math.floor(age/288));
  if (!['graffiti','stencil'].includes(item.kind)) return 0;
  let rain=0;
  for(let at=weatherBoundary(item.at)+weatherBlock;at<=Math.min(slot,item.at+1008);at+=weatherBlock) {
    if(weatherAt(at*WORLD_SLOT_MS).kind==='rain') rain++;
  }
  return Math.min(3,Math.floor(rain/2)+Math.floor(age/1008));
}

export const treeStage=(at,slot)=>slot-at>=432 ? 2 : slot-at>=18 ? 1 : 0;

export function wardRecap({snapshot, since, slot, featured}) {
  if(!Number.isFinite(slot)) return [];
  const life=snapshot?.resident?.life;
  const items=[
    ...(snapshot?.city?.log ?? []).map(item=>({text:item.text,at:Math.floor(Date.parse(item.at)/WORLD_SLOT_MS)})),
    ...(snapshot?.workshop?.filter(item=>item.type!=='zine').slice(0,1).map(item=>({at:item.slot,text:`Rocky’s “${item.title}” is playable in the Arcade at Relay Net Café.`})) ?? []),
    ...(life?.dog?.completed ?? []).slice(0,1).map(item=>({at:item.at,text:`Ricky finished: ${item.title.toLowerCase()}.`})),
    ...((life?.dog?.cache ? [{at:life.dog.cache.at,text:'Ricky left a ball by the Lakeside Garden path.'}] : [])),
    ...(featured ? [{at:galleryChangedAt(slot),text:`Afterimage Gallery put “${featured.title}” in the front display.`}] : []),
    ...(life?.cafeChat ? [{at:mothPrint(slot).at,text:`Moth posted “${mothPrint(slot).title}” in After Hours.`}] : [])
  ];
  for(let at=weatherBoundary(slot);at>Math.max(since,slot-144);at-=weatherBlock) {
    const previous=weatherAt((at-weatherBlock)*WORLD_SLOT_MS).kind;
    const current=weatherAt(at*WORLD_SLOT_MS).kind;
    if (['fog','haze','rain'].includes(previous) && current==='clear') {
      items.push({at,text:'The sky cleared over Mercury Lake. The far bank came back into view.'});
      break;
    }
  }
  return items.filter(item=>item.at>since && item.at<=slot)
    .sort((a,b)=>b.at-a.at).filter((item,index,list)=>list.findIndex(other=>other.text===item.text)===index).slice(0,3);
}
