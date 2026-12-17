import { landmarks, placeOf } from '../src/world-config.js';
import { weatherAt } from '../src/sky-clock.js';
import { WORLD_SLOT_MS } from '../src/life-world.js';
import { groundNear } from './artefacts.js';
import { roll } from './life.js';
import { cityLayout, pathBetween } from '../src/navigation.js';
import { surveyWard } from './ward-observation.js';

const places=Object.keys(landmarks);
const checkAfter=3;
const gap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

function chooseSite(state,previous) {
  const {life,slot}=state;
  const explored=life.fieldNotes ?? [];
  const current=previous?.location;
  const lead=life.dog?.stops?.find(stop=>places.includes(stop.location) && stop.location!==current)?.location;
  return places.filter(id=>id!==current).map(id=>{
    const latest=explored.find(note=>note.location===id)?.at;
    const novelty=latest==null ? 8 : Math.min(7,(slot-latest)/12);
    const nearby=placeOf(current)?.stop ? 1/(1+gap(landmarks[id].stop,placeOf(current).stop)/15) : 0;
    return {id,score:novelty+nearby+Number(id===lead)*1.2};
  }).sort((a,b)=>b.score-a.score)[0].id;
}

export function rememberedShelterVisit(state, previous, built=[]) {
  const {life,slot}=state;
  if (slot-(life.lastShelterUse ?? -Infinity)<18 || weatherAt(slot*WORLD_SLOT_MS).kind!=='rain') return null;
  const from=previous?.experience?.site ?? placeOf(previous?.location)?.stop;
  if (!from) return null;
  const layout=cityLayout();
  for (const note of life.fieldNotes ?? []) {
    if (note.criterion!=='cover' || note.objectId==null || !note.objectPoint) continue;
    const shelter=life.fieldBuilds.find(item=>item.id===note.objectId && item.kind==='shelter');
    if (!shelter || gap(shelter.point,note.objectPoint)>.25 || gap(shelter.point,from)>22 || !pathBetween(from,shelter.point,layout).length) continue;
    const obstructed=built.some(place=>place.center && gap(shelter.point,place.center)<Math.hypot(...place.size.slice(0,2))/2);
    if (obstructed) continue;
    return {action:'observe',location:note.location,site:shelter.point,interest:'places',
      activity:'Going back to a shelter he checked before',
      thought:'Rain again. I know somewhere nearby with a roof.',
      fieldwork:'reuse',shelterId:shelter.id};
  }
  return null;
}

export function fieldVisit(state,previous,built,{start=false,urgent=false}={}) {
  const {life,slot}=state;
  let project=life.fieldwork;
  if (!project || project.closedAt!=null) {
    if (!start) return null;
    const location=chooseSite(state,previous);
    const name=landmarks[location].name;
    const weather=weatherAt(slot*WORLD_SLOT_MS).kind;
    const rain=weather==='rain' || life.weather?.notices?.some(note=>note.kind==='rain' && slot-note.at<18);
    if (urgent && (!rain || life.fieldNotes?.some(note=>note.criterion==='cover' && slot-note.at<18))) return null;
    const recent=life.fieldNotes?.[0];
    const criterion=rain ? 'cover' :
      recent?.criterion==='access' || (!recent && life.traits.outdoors>life.traits.curiosity) ? 'seating' : 'access';
    const reasons={
      cover:'I’ve been caught out in the rain lately. I want to know where I could stop without getting wet.',
      seating:'I want somewhere I can stay a while and see what goes on.',
      access:'I’ve been taking the same paths. I want to see whether there’s another way through.'
    };
    const goals={cover:'Find a dry place to stop',seating:'Find somewhere worth sitting',access:'Find another way through'};
    const dogLead=life.dog?.stops?.some(stop=>stop.location===location);
    project={want:goals[criterion]+' near '+name,
      why:reasons[criterion]+(dogLead ? ' Ricky’s been over that way.' : ''),criterion,location,
      anchor:landmarks[location].stop,phase:'check',started:slot,readyAt:slot,results:[]};
    if (life.fieldwork?.closedAt!=null) {
      life.fieldworkHistory=[life.fieldwork,...(life.fieldworkHistory ?? [])].slice(0,6);
    }
    life.fieldwork=project;
  }
  if (slot<project.readyAt) return null;
  const {criterion,location,anchor}=project;
  const base={action:'observe',location,site:anchor,interest:'places',thought:project.why,fieldwork:project.phase};
  if (project.phase==='alternate') {
    const point=groundNear(anchor,slot,roll,{built,maxRadius:10});
    return point ? {...base,site:point,activity:'Trying a different approach on foot'} :
      {...base,fieldwork:'blocked',activity:'Looking for another way through'};
  }
  if (project.phase==='build') {
    // Recheck before changing the ward. Someone may already have addressed what he found.
    if (surveyWard(life,{location,site:anchor,criterion}).found) {
      return {...base,fieldwork:'verify',activity:'Checking what changed at '+landmarks[location].name};
    }
    const occupied=life.fieldBuilds.map(item=>item.point);
    const point=life.fieldBuilds.length<60 && groundNear(anchor,slot,roll,{occupied,built,maxRadius:5.9});
    if (point) {
      const kind=criterion==='cover' ? 'shelter' : 'bench';
      return {...base,action:'craftWard',site:point,activity:'Making a '+kind+' near '+landmarks[location].name,
        fieldBuild:{id:slot,kind,location,point,title:project.want,color:landmarks[location].color,rotation:0}};
    }
    return {...base,fieldwork:'blocked',activity:'Looking for another place to try'};
  }
  return {...base,activity:project.phase==='verify' ? 'Going back to check my work' : 'Checking the approach to '+landmarks[location].name};
}

// Persist observations separately from narration, so a return visit can change the next action.
export function finishFieldwork(state,plan,visitor=null) {
  const phase=plan.free?.fieldwork;
  if (!phase) return;
  const {life,slot}=state;
  if (phase==='reuse') {
    const shelter=life.fieldBuilds.find(item=>item.id===plan.free.shelterId && item.kind==='shelter');
    if (!shelter) return;
    life.lastShelterUse=slot;
    const place=placeOf(plan.location)?.name ?? 'the ward';
    const text='I came back to the shelter near '+place+' when it started raining. I knew where to stop this time.';
    life.fieldworkReuse={at:slot,text,visit:{location:plan.location,point:shelter.point}};
    state.view=text;
    state.experience.outcome=text;
    if (life.thought) life.thought={...life.thought,text};
    if (life.journal.at(-1)?.slot===slot) life.journal=[...life.journal.slice(0,-1),{...life.journal.at(-1),text}];
    return;
  }
  const project=life.fieldwork;
  const {location,anchor,criterion}=project;
  const observed=surveyWard(life,{location,site:phase==='alternate' ? plan.free.site : anchor,criterion});
  const made=plan.free.fieldBuild && life.fieldBuilds.find(item=>item.id===plan.free.fieldBuild.id && item.at===slot);
  const text=made ? 'I put a '+made.kind+' within reach of the approach. I’ll come back and check it.' :
    phase==='blocked' ? 'I didn’t find a usable spot on this visit.' : observed.text;
  let next={...project,results:[...project.results,{...observed,text,at:slot,visit:{location,point:made?.point ?? observed.point}}].slice(-4)};
  if (made) {
    next={...next,phase:'verify',readyAt:slot+checkAfter};
  } else if ((phase==='verify' || phase==='blocked') && ['cover','seating'].includes(criterion) &&
      !observed.found && !project.retried && life.fieldBuilds.length<60) {
    next={...next,phase:'build',retried:true,readyAt:slot+checkAfter};
  } else if (phase==='check' && !observed.found) {
    next={...next,phase:criterion==='access' ? 'alternate' : 'build',readyAt:slot+1};
  } else {
    next={...next,closedAt:slot};
    life.fieldNotes=[{...observed,at:slot,text},...(life.fieldNotes ?? []).filter(note=>note.location!==location || note.criterion!==criterion)].slice(0,12);
    if (visitor!=null && phase==='verify' && observed.found && slot-(life.lastFieldShare ?? -Infinity)>=36) {
      life.lastFieldShare=slot;
      life.asides=[{text:'I went back to check something. '+text,where:placeOf(location)?.name,activity:plan.activity,at:95}];
    }
  }
  life.fieldwork=next;
  state.view=text;
  if (life.thought) life.thought={...life.thought,text};
  if (life.journal.at(-1)?.slot===slot) life.journal=[...life.journal.slice(0,-1),{...life.journal.at(-1),text}];
  state.experience.outcome=text;
}

export function publicFieldwork(project) {
  if (!project) return null;
  return {want:project.want,why:project.why,results:project.results,active:project.closedAt==null,
    next:project.closedAt!=null ? null : {check:'Check the approach',build:'Try a change',verify:'Return to see what changed',alternate:'Try another approach'}[project.phase]};
}
