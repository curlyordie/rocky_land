import { projectId } from './lifework.js';

// This state is checkpointed with the world visit. Older resident snapshots can be read as-is.
const day=144;
const initialNeeds={curiosity:35,expression:24,company:20,exploration:28,quiet:18,accomplishment:24};
const routine=new Set(['sleep','water','feed','shop','soup','burger','treat','pet']);
const clamp=(n,max=100)=>Math.max(0,Math.min(max,n));
const clean=(value,max=144)=>typeof value==='string' ? value.trim().replace(/\s+/g,' ').slice(0,max) : '';
const words=value=>new Set(clean(value,320).toLowerCase().match(/[\p{L}\d]{4,}/gu) ?? []);
const overlap=(query,value)=>[...words(value)].filter(word=>query.has(word)).length;
const novelty=memory=>memory.reinforcedAt ?? memory.at;
const cap=energy=>energy>=76 ? 6 : energy>=48 ? 4 : 2;
const costOf=horizon=>horizon==='long term' ? 3 : horizon==='several days' ? 2 : 1;
const usage=mind=>mind.threads.filter(item=>item.status==='active').reduce((n,item)=>n+item.cost,0);
const evidenceKinds=new Set(['research','application','creation','observation','conversation','setback','milestone']);

function blank(at) {
  return {started:at,needs:{...initialNeeds},threads:[],memory:[],beliefs:[],traits:[],history:[],skills:[],recent:[],events:[],consolidation:[]};
}
function event(mind,at,kind,text) {
  if (mind.events.at(-1)?.kind===kind && mind.events.at(-1)?.text===text) return;
  mind.events=[...mind.events,{at,kind,text}].slice(-8);
}

function remember(mind,entry) {
  if (!entry.text || !evidenceKinds.has(entry.kind)) return null;
  const key=entry.kind==='research' ? entry.source : entry.id;
  const prior=mind.memory.find(item=>item.key===key);
  const item={...entry,key,id:prior?.id ?? entry.id,at:prior?.at ?? entry.at,reinforcedAt:entry.at,
    strength:clamp((prior?.strength ?? 1)+1,8),recalls:prior?.recalls ?? 0,lastRecalled:prior?.lastRecalled};
  mind.memory=[item,...mind.memory.filter(item=>item.key!==key)].slice(0,30);
  return item;
}

function rememberThread(mind,thread) {
  if (!thread.title || mind.threads.some(item=>item.id===thread.id)) return;
  // Preserve commitments first. Old closed threads are still in historical visit snapshots.
  const open=mind.threads.filter(item=>['active','waiting'].includes(item.status));
  if (open.length>=18) return;
  mind.threads=[...open,thread,...mind.threads.filter(item=>!open.includes(item))].slice(0,22);
}

function observeBelief(mind,state,observation,evidence) {
  if (!observation || !['cover','seating','access'].includes(observation.criterion) || typeof observation.found!=='boolean') return;
  const id=observation.criterion+':'+state.location;
  const old=mind.beliefs.find(item=>item.id===id);
  const positive=(old?.positive ?? []).filter(item=>state.slot-item.at<8*day && item.at!==evidence.at);
  const negative=(old?.negative ?? []).filter(item=>state.slot-item.at<8*day && item.at!==evidence.at);
  (observation.found ? positive : negative).push({at:evidence.at,id:evidence.id,text:evidence.text});
  const support=positive.slice(-4),contrary=negative.slice(-4);
  const score=support.length-contrary.length;
  const belief={id,topic:observation.criterion,location:state.location,positive:support,negative:contrary,
    confidence:clamp(50+score*12),at:state.slot,established:support.length+contrary.length>=2};
  mind.beliefs=[belief,...mind.beliefs.filter(item=>item.id!==id)].slice(0,10);
  return !old?.established || (belief.confidence>=50)!==(old.confidence>=50);
}

function consolidate(mind,at) {
  const since=mind.consolidation[0]?.at ?? mind.started-1;
  const fresh=mind.memory.filter(item=>novelty(item)>since && novelty(item)<=at);
  const reinforced=new Set(fresh.filter(item=>['application','creation','milestone'].includes(item.kind)).slice(0,5).map(item=>item.id));
  mind.memory=mind.memory.map(item=>({...item,strength:clamp(item.strength+(reinforced.has(item.id) ? 1 :
    at-Math.max(novelty(item),item.lastRecalled ?? 0)>2*day ? -1 : 0),8)})).filter(item=>item.strength>0);
  mind.beliefs=mind.beliefs.filter(item=>at-item.at<8*day);
  const traits=[];
  for (const [kind,label] of [['application','Tests what he learns'],['creation','Keeps making things']]) {
    const support=mind.memory.filter(item=>item.kind===kind && at-novelty(item)<5*day);
    if (support.length<3 || new Set(support.map(item=>Math.floor(item.at/day))).size<2) continue;
    const existing=mind.traits.find(item=>item.kind===kind);
    traits.push({kind,label,since:existing?.since ?? at,evidence:support.slice(0,4).map(({id,text,at})=>({id,text,at}))});
    if (!existing) mind.history=[{at,label,change:'emerged',evidence:support.slice(0,3).map(item=>item.id)},...mind.history].slice(0,10);
  }
  for (const old of mind.traits.filter(item=>!traits.some(trait=>trait.kind===item.kind))) {
    mind.history=[{at,label:old.label,change:'faded',evidence:old.evidence.map(item=>item.id)},...mind.history].slice(0,10);
  }
  mind.traits=traits;
  mind.consolidation=[{at,reviewed:fresh.length,reinforced:[...reinforced],unresolved:mind.threads.filter(item=>
    item.status==='waiting' || item.status==='active').length},...mind.consolidation].slice(0,6);
  if (fresh.length) event(mind,at,'rested','Reviewed recent experiences during sleep.');
}

function adjustAttention(mind,energy) {
  const capacity=cap(energy);
  let remaining=capacity;
  mind.threads=mind.threads.map(item=>{
    if (item.status!=='active') return item;
    if (item.cost>remaining) return {...item,status:'waiting'};
    remaining-=item.cost;
    return item;
  });
  return capacity;
}

// Only the scheduler calls this. Tool receipts are passed in after execution, then stored atomically with the visit.
export function advanceMind(state,previous,plan,{study,creation,visitor,appearance,where}={}) {
  const {life,slot}=state;
  const mind=structuredClone(life.mind ?? blank(slot));
  life.mind=mind;
  const action=plan.action;
  const outcome=life.direction?.results.at(-1);
  const recorded=outcome?.at===slot ? outcome : null;
  const field=life.fieldwork?.results.at(-1);
  const observation=recorded?.survey ?? (field?.at===slot ? {...field,criterion:life.fieldwork.criterion} : null);
  const project=projectId(life.direction);
  const base={at:slot,location:plan.location,place:where,project:recorded ? project : undefined};

  const sourced=study?.url && study.summary;
  const known=sourced && mind.memory.some(item=>item.kind==='research' && item.source===study.url);
  if (sourced) {
    const lesson=remember(mind,{...base,id:'study-'+slot,kind:'research',topic:clean(study.title ?? study.topic,90),text:clean(study.summary),source:study.url});
    if (!known) event(mind,slot,'learning',lesson.topic);
    if (study.next && lesson) rememberThread(mind,{id:'q-'+lesson.at,title:clean(study.next,120),kind:'question',status:'waiting',
      importance:2,cost:1,origin:'research',at:slot,updatedAt:slot,evidence:[lesson.id]});
  }
  if (creation?.title) {
    const practice=life.practice.find(item=>item.at===slot);
    const applied=practice?.source?.url;
    const technique=practice?.style ?? practice?.rule ?? creation.medium;
    const work=remember(mind,{...base,id:'work-'+slot,kind:applied ? 'application' : 'creation',topic:clean(creation.title,90),
      text:clean(practice?.change || creation.title),source:applied,artifact:creation.link,technique});
    const prior=mind.skills.find(skill=>skill.name===technique);
    mind.skills=[{name:technique,medium:creation.medium,at:slot,works:(prior?.works ?? 0)+1,
      applied:(prior?.applied ?? 0)+Number(!!applied),revisions:(prior?.revisions ?? 0)+Number(!!practice?.parent),
      evidence:[{id:work.id,title:work.topic,at:slot,link:work.artifact},...(prior?.evidence ?? [])].slice(0,4)},
    ...mind.skills.filter(skill=>skill.name!==technique)].slice(0,12);
    event(mind,slot,'creation',work.topic);
  } else if (recorded?.status==='failed') {
    remember(mind,{...base,id:'setback-'+slot,kind:'setback',topic:recorded.tool,text:clean(recorded.text)});
    event(mind,slot,'setback',clean(recorded.text,90));
  } else if (recorded?.status==='completed' && !['observe','survey','read','rest'].includes(recorded.tool)) {
    remember(mind,{...base,id:'milestone-'+slot,kind:'milestone',topic:recorded.tool,text:clean(recorded.text),artifact:recorded.link});
    event(mind,slot,'milestone',clean(recorded.text,90));
  }
  let learnedFromPlace=false;
  if (observation?.text) {
    const observationMemory=remember(mind,{...base,id:'observation-'+slot,kind:'observation',topic:clean(observation.criterion,45),text:clean(observation.text)});
    learnedFromPlace=observeBelief(mind,state,observation,observationMemory);
    if (learnedFromPlace) event(mind,slot,'observation',clean(observation.text,90));
  }
  const privatePresence=visitor!=null && visitor!==mind.lastVisitor && slot-(mind.lastVisitorEvent ?? -Infinity)>=18;
  if (privatePresence) {
    mind.lastVisitor=visitor;
    mind.lastVisitorEvent=slot;
    event(mind,slot,'visitor','Someone stopped by the ward.');
  }
  if (appearance && life.exchange?.at===slot) {
    remember(mind,{...base,id:'company-'+slot,kind:'conversation',topic:appearance,text:'Rocky spent time talking with '+appearance+'.'});
  }
  if (life.direction) {
    const id='project-'+project;
    rememberThread(mind,{id,title:life.direction.want,kind:'project',status:'waiting',cost:costOf(life.direction.horizon),importance:3,
      origin:'intention',at:life.direction.at,updatedAt:slot,project,evidence:[]});
    mind.threads=mind.threads.map(item=>item.id!==id ? (item.kind==='project' && item.status==='active' ? {...item,status:'waiting'} : item) : {...item,
      status:life.direction.disposition==='parked' ? 'waiting' : life.direction.disposition ?? (life.direction.steps.length ? 'active' : item.status),
      ...(recorded && {updatedAt:slot,evidence:mind.memory.filter(entry=>entry.project===project).slice(0,4).map(entry=>entry.id)})});
  }
  const progressed=!!(creation || learnedFromPlace || (sourced && !known) ||
    (recorded?.status==='completed' && !['observe','survey','rest','read'].includes(recorded.tool)));
  const signature=plan.location+':'+action+(sourced ? ':'+clean(study.title,45).toLowerCase() : '');
  if (!routine.has(action)) mind.recent=[...mind.recent,{at:slot,key:signature,progressed}].slice(-10);
  const repeats=mind.recent.filter(item=>item.key===signature && !item.progressed && slot-item.at<24).length;
  if (progressed) mind.stagnation=null;
  else if (!routine.has(action) && repeats>=3) {
    const prior=mind.stagnation;
    mind.stagnation={at:prior?.key===signature ? prior.at : slot,key:signature,count:repeats,activity:clean(plan.activity,70)};
    if (repeats===3) event(mind,slot,'stagnation','The same activity came up repeatedly without a new result.');
  }
  const delta={curiosity:sourced ? -18 : 1,expression:creation ? -18 : 1,company:appearance ? -17 : 1,
    exploration:previous?.location!==plan.location && !routine.has(action) ? -7 : 1,
    quiet:action==='sleep' || action==='quiet' ? -12 : 1,accomplishment:progressed ? -13 : 1};
  for (const [need,change] of Object.entries(delta)) {
    const before=mind.needs[need];
    mind.needs[need]=clamp(before+change);
    if (before<72 && mind.needs[need]>=72) event(mind,slot,'need',need+' is becoming more pressing.');
  }
  if (action==='sleep' && previous?.experience?.action!=='sleep') consolidate(mind,slot);
  adjustAttention(mind,state.energy);
}

export function cognitiveTrigger(state) {
  const mind=state.life.mind;
  if (!mind) return null;
  const last=state.life.lastDirection ?? -Infinity;
  const pending=mind.events.filter(item=>item.at>last && state.slot-item.at<24);
  return pending.findLast(event=>event.kind==='setback') ?? pending.filter(event=>event.kind!=='rested').at(-1) ??
    (state.slot-last>=9 ? {at:state.slot,kind:'open-time',text:'There is time to return to an unfinished idea.'} : null);
}

export function cognitiveContext(state,trigger) {
  const mind=state.life.mind;
  if (!mind) return undefined;
  const query=words([state.life.direction?.want,state.life.lesson?.title,state.experience?.activity,trigger?.text].filter(Boolean).join(' '));
  const matches=mind.memory.map(item=>[item,overlap(query,item.topic+' '+item.text)*4+item.strength-Math.min(5,(state.slot-novelty(item))/day)])
    .sort((a,b)=>b[1]-a[1] || novelty(b[0])-novelty(a[0])).slice(0,3);
  return {event:trigger?.kind,attention:[usage(mind),cap(state.energy)],needs:Object.entries(mind.needs).sort((a,b)=>b[1]-a[1]).slice(0,3),
    threads:mind.threads.filter(item=>item.status==='active' || item.status==='waiting').slice(0,4).map(item=>[item.id,clean(item.title,54),item.status]),
    memory:matches.map(([item])=>[item.id,item.kind,clean(item.text,88)]),
    beliefs:mind.beliefs.filter(item=>item.established && item.location===state.location).slice(0,2).map(item=>[item.topic,item.confidence]),
    learned:mind.traits.map(item=>item.label),
    stagnation:mind.stagnation && [mind.stagnation.activity,mind.stagnation.count],
    unusedStudies:mind.memory.filter(item=>item.kind==='research' && !mind.memory.some(entry=>entry.kind==='application' && entry.source===item.source)).length};
}

export function admitMindPlan(state,direction) {
  const {life,slot}=state;
  const mind=life.mind;
  if (!mind || !direction.steps.length || direction.resume || (Number.isSafeInteger(direction.project) && direction.project===projectId(life.direction))) return true;
  const active=mind.threads.filter(item=>item.status==='active');
  const reserved=active.filter(item=>item.kind!=='project' && item.id!==direction.thread).reduce((sum,item)=>sum+item.cost,0);
  const cost=costOf(direction.horizon);
  if (reserved+cost<=cap(state.energy)) return true;
  if (!mind.threads.some(item=>item.title===direction.want && item.status==='waiting')) {
    rememberThread(mind,{id:'idea-'+slot,title:direction.want,kind:'idea',status:'waiting',
      cost,importance:3,origin:'intention',at:slot,updatedAt:slot,evidence:[]});
  }
  return false;
}

export function mindDecision(state,direction,trigger,promptMind,accepted) {
  const mind=state.life.mind;
  if (!mind) return;
  const recalled=new Set(promptMind?.memory?.map(([id])=>id));
  mind.memory=mind.memory.map(item=>recalled.has(item.id) ? {...item,recalls:item.recalls+1,lastRecalled:state.slot,
    strength:clamp(item.strength+1,8)} : item);
  if (!accepted) return;
  const thread=mind.threads.find(item=>item.id===direction.thread && item.kind!=='project');
  if (thread && !['completed','abandoned'].includes(thread.status)) {
    const status=direction.threadStatus==='active' && usage(mind)+Number(thread.status!=='active')*thread.cost>cap(state.energy) ?
      'waiting' : direction.threadStatus;
    if (status) Object.assign(thread,{status,updatedAt:state.slot,...(direction.steps.length && {project:projectId(state.life.direction)})});
  }
  if (direction.thought) {
    rememberThread(mind,{...direction.thought,id:'idea-'+state.slot,status:'waiting',at:state.slot,updatedAt:state.slot,
      cost:direction.thought.importance>=3 ? 2 : 1,origin:'decision',
      evidence:[...recalled].slice(0,3),project:projectId(state.life.direction)});
  }
  adjustAttention(mind,state.energy);
  mind.decision={at:state.slot,event:trigger.kind,want:direction.want,next:direction.steps[0]?.doing ?? null};
}

export function publicMind(state) {
  const mind=state?.life?.mind;
  if (!mind) return null;
  return {needs:mind.needs,attention:{used:usage(mind),capacity:cap(state.energy)},threads:mind.threads,beliefs:mind.beliefs.filter(item=>item.established),
    skills:mind.skills,traits:mind.traits,history:mind.history,consolidation:mind.consolidation,decision:mind.decision ?? null,
    stagnation:mind.stagnation ? {at:mind.stagnation.at,activity:mind.stagnation.activity,count:mind.stagnation.count} : null};
}

export function publicMemories(state) {
  return (state?.life?.mind?.memory ?? []).map(({key,...memory})=>memory);
}
