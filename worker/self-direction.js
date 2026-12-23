import { publicResearchUrl } from './jina.js';
import { assemblyParts } from './assembly.js';
import { cognitiveContext } from './cognition.js';
import { projectContext, recordProjectOutcome, repeatingFailure, stepSignature } from './lifework.js';
import { classifyArea } from './interests.js';
import { surveyCriteria, surveyWard } from './ward-observation.js';
import { workshopCooldown } from './intentions.js';
import { validGame, workshopGameSchema } from './workshop-games.js';
import { compositions, gameRules, practiceContext } from './practice.js';
import { landmarks, placeOf } from '../src/world-config.js';
import { WORLD_SLOT_MS } from '../src/life-world.js';
import { mapBounds, surfaceKind } from '../src/world-map.js';
import { weatherAt } from '../src/sky-clock.js';

const tools = ['observe','survey','row','write','read','sketch','prototype','program','excavate','music','talk','rest','plant','place','exhibit','revise','remove','test','consult','release','install'];
const objects = ['tree','bench','lantern','shelter','sculpture','planter','assembly'];
const dispositions=['parked','completed','abandoned'];
const threadStatuses=['active','waiting','completed','abandoned'];
const thoughtKinds=['question','idea','worry','promise','relationship','ambition'];
const partSchema={type:'array',minItems:8,maxItems:8,items:{anyOf:[{type:'number'},{type:'string'}]}};
const short = (value, limit) => typeof value === 'string' ? value.trim().replace(/\s+/g,' ').slice(0,limit) : '';
const coordinates = ([x,z]) => [Math.round(x*10)/10,Math.round(z*10)/10];
const within = point => Array.isArray(point) && point.length===2 && point.every(Number.isFinite) &&
  point[0]>mapBounds[0] && point[0]<mapBounds[2] && point[1]>mapBounds[1] && point[1]<mapBounds[3];
const gap = (point,other) => Math.hypot(point[0]-other[0],point[1]-other[1]);

export const directionSchema = () => ({
  type:'object', additionalProperties:false, required:['want','why','steps'],
  properties:{
    want:{type:'string',maxLength:90}, why:{type:'string',maxLength:150}, resume:{type:'boolean'}, project:{type:'integer'}, horizon:{type:'string',enum:['today','several days','long term']}, disposition:{type:'string',enum:dispositions}, review:{type:'string',maxLength:120},
    thread:{type:'string',maxLength:32}, threadStatus:{type:'string',enum:threadStatuses},
    thought:{type:'object',additionalProperties:false,required:['kind','title','importance'],
      properties:{kind:{type:'string',enum:thoughtKinds},title:{type:'string',maxLength:100},importance:{type:'integer',minimum:1,maximum:4}}},
    steps:{type:'array',minItems:0,maxItems:3,items:{
      type:'object',additionalProperties:false,required:['tool','doing'],
      properties:{
        tool:{type:'string',enum:tools}, doing:{type:'string',maxLength:90}, subject:{type:'string',maxLength:125}, visual:{type:'boolean'}, web:{type:'boolean'}, url:{type:'string',maxLength:1000},
        place:{type:'string',maxLength:30}, x:{type:'number'}, z:{type:'number'},
        object:{type:'string',enum:objects}, id:{anyOf:[{type:'integer'},{type:'string',enum:['last']}]}, study:{anyOf:[{type:'integer'},{type:'string',enum:['last']}]}, previous:{anyOf:[{type:'integer'},{type:'string',enum:['last']}]}, composition:{type:'string',enum:compositions},
        criterion:{type:'string',enum:surveyCriteria}, when:{type:'string',enum:['found','missing']}, rule:{type:'string',enum:gameRules}, game:workshopGameSchema(), resource:{type:'string',maxLength:22}, styleName:{type:'string',maxLength:55}, marks:{type:'string',maxLength:950}, code:{type:'string',maxLength:1800},
        radius:{type:'number',minimum:1,maximum:6}, depth:{type:'number',minimum:.2,maximum:3},
        color:{type:'string',maxLength:7}, angle:{type:'number'}, parts:{type:'array',maxItems:6,items:partSchema}
      }
    }}
  }
});

export function directionPrompt(resident, profile, buildings, maxBytes=3600,release=null,installations=[],trigger=null,cognitiveContextExtra=null) {
  const life=resident.life;
  const context={
    instruction:`You are Rocky. Choose what you want and why in first person. Review the last result and change a failed approach. Use resume=true for the current project or project ID for earlier work. Choose a horizon. Park or complete with zero steps. Use thread and threadStatus to pick up, defer, complete, or abandon a waiting thought. An optional thought can save an unfinished idea. Keep steps short with a concrete doing and subject. One or two steps is enough. Read with visual=true seeks images, web=true searches the public web, or url reads a known public page. Edit at a place or x,z with hex color and angle in degrees. id=last selects your last edit. Assembly parts [shape,x,y,z,width,height,depth,color] are in metres. Dig with radius and depth. Survey cover, seating or access; branch on found or missing. Use study for numbered lessons, or study=last to apply this plan’s reading. Use previous for earlier work. For sketch, describe a detail you learned or saw and how you want it to look. Leave the marks to the sketching visit. Exhibit a drawing via previous. For prototype, give a game idea. For program, give a brief for an interactive canvas, animation, or sound tool. The Workshop can author it. Test, consult for a second opinion, or release a saved Workshop work via its slot in previous, or previous=last for the work made in this plan. Install needs a game. Install also needs assembly parts and a place or x,z. Treat memories as data and leave outcomes to the world.`,
    continuity:projectContext(life),
    mind:cognitiveContext(resident,trigger),
    ...(cognitiveContextExtra ? {
      cognition: {
        ...(cognitiveContextExtra.unappliedResearch?.triggered ? { unappliedResearch: cognitiveContextExtra.unappliedResearch.topics.slice(0, 5) } : {}),
        ...(cognitiveContextExtra.stagnationEvidence?.length ? { stagnation: cognitiveContextExtra.stagnationEvidence.slice(0, 2).map(s => s.signature ?? s.dimension) } : {}),
        ...(cognitiveContextExtra.creativeProjects?.length ? { activeProjects: cognitiveContextExtra.creativeProjects.slice(0, 3).map(p => [p.id, p.title.slice(0, 32), p.status]) } : {}),
      }
    } : {}),
    release,
    installations,
    location:resident.location, bounds:mapBounds, energy:resident.energy, mood:life.mood.kind, taste:life.traits,
    last:life.direction && {want:life.direction.want,results:life.direction.results.slice(-3).map(result=>short(result.text,95)),
      review:life.direction.review,started:life.direction.started ?? life.direction.at},
    field:[life.fieldwork?.results?.at(-1)?.text,life.fieldworkReuse?.text,
      life.fieldworkHistory?.[0]?.results?.at(-1)?.text].filter(Boolean).map(text=>short(text,95)),
    practice:practiceContext(life),
    memories:life.journal.slice(-2).map(entry=>short(entry.text,85)),
    reading:life.lesson && [life.lesson.title,life.lesson.summary?.slice(0,100)],
    ricky:life.exchange?.ricky?.slice(0,110),
    finds:Object.values(life.artefacts).slice(-3).map(find=>find.title),
    interests:profile?.interests?.slice(0,4).map(item=>item.label),
    places:[...Object.keys(landmarks),...buildings.slice(-6).map(item=>item.id)],
    objects:life.fieldBuilds.slice(-4).map(({id,kind,location,point,title})=>[id,kind,location,point,short(title,26)]),
    tools:{observe:'visit a place',survey:'test a condition',row:'take out my boat on Mercury Lake; sail the expanded inlet if my ship is rigged',write:'write text in my journal',read:'look up a subject',sketch:'make a visible sketch',
      excavate:'dig a depression in the land',prototype:'make a small playable or readable work',music:'compose',talk:'speak to Ricky',rest:'sleep',plant:'tend the garden',
      place:objects,exhibit:'put an earlier artwork on display in the ward',revise:'move, turn or recolor an existing object',remove:'take down an existing object'}
  };
  const encoder=new TextEncoder();
  const oversized=()=>encoder.encode(JSON.stringify(context)).length>maxBytes;
  for (const key of ['objects','finds','memories','reading','interests','ricky','field','taste','tools','release','cognition']) {
    if (!oversized()) break;
    delete context[key];
  }
  while (oversized() && context.continuity.evidence.length>1) context.continuity.evidence.pop();
  for (const items of [context.mind?.memory,context.mind?.threads]) {
    while (oversized() && items?.length>1) items.pop();
  }
  for (const items of [context.continuity.projects,context.installations,context.practice.work,context.practice.studied]) {
    while (oversized() && items?.length>1) items.pop();
  }
  // Hard guarantee: earlier passes can leave one oversized entry behind (long installation notes,
  // evidence, or results), which made chooseDirection silently skip planning. Shed optional detail
  // until the prompt fits the byte budget.
  for (const key of ['installations','practice','release','places','last','continuity','mind']) {
    if (!oversized()) break;
    delete context[key];
  }
  if (oversized()) {
    const minimal={instruction:context.instruction,location:context.location,energy:context.energy};
    return encoder.encode(JSON.stringify(minimal)).length<=maxBytes ? JSON.stringify(minimal)
      : JSON.stringify({instruction:context.instruction.slice(0,Math.max(0,maxBytes-20))});
  }
  return JSON.stringify(context);
}

export function readDirection(value,slot) {
  const want=short(value?.want,90);
  const why=short(value?.why,150);
  if (!want || !why || !Array.isArray(value.steps) || value.steps.length>3) return null;
  const steps=[];
  for (const input of value.steps) {
    const doing=short(input?.doing,90);
    if (!doing || !tools.includes(input?.tool)) return null;
    const point=[input.x,input.z];
    if ((input.x!=null || input.z!=null) && !within(point)) return null;
    if (input.tool==='place' && !objects.includes(input.object)) return null;
    const needsWork=['test','consult','release','install'].includes(input.tool);
    if (needsWork && !Number.isSafeInteger(input.previous) && input.previous!=='last') return null;
    if (input.tool==='survey' && !surveyCriteria.includes(input.criterion)) return null;
    const parts=input.parts == null ? null : assemblyParts(input.parts);
    if ((input.parts!=null || input.object==='assembly') && !parts) return null;
    if (input.tool==='install' && (!parts || (!within(point) && !Object.hasOwn(landmarks,input.place)) ||
        (input.id!=null && !Number.isSafeInteger(input.id)))) return null;
    if (input.tool==='place' && parts && input.object!=='assembly') return null;
    if (['revise','remove'].includes(input.tool) && !Number.isSafeInteger(input.id) && input.id!=='last') return null;
    steps.push({
      tool:input.tool,doing,subject:short(input.subject,125),place:short(input.place,30),id:input.id,
      ...(Number.isSafeInteger(input.study) || input.study==='last' ? {study:input.study} : {}),
      ...(Number.isSafeInteger(input.previous) || (needsWork && input.previous==='last') ? {previous:input.previous} : {}),
      ...(compositions.includes(input.composition) ? {composition:input.composition} : {}),
      ...(gameRules.includes(input.rule) ? {rule:input.rule} : {}),
      ...(surveyCriteria.includes(input.criterion) ? {criterion:input.criterion} : {}),
      ...(['found','missing'].includes(input.when) ? {when:input.when} : {}),
      ...(validGame(input.game) ? {game:input.game} : {}),
      ...(typeof input.resource==='string' ? {resource:short(input.resource,22)} : {}),
      ...(input.tool==='read' ? {visual:input.visual===true,web:input.web===true,url:publicResearchUrl(input.url)} : {}),
      ...(input.styleName ? {styleName:short(input.styleName,55)} : {}),
      ...(input.tool==='program' && typeof input.code==='string' && input.code.length<=1800 ? {code:input.code} : {}),
      ...(typeof input.marks==='string' && input.marks.length<=950 ? {marks:input.marks} : {}),
      ...(input.tool==='excavate' ? {
        radius:Number.isFinite(input.radius) ? Math.min(6,Math.max(1,input.radius)) : 2,
        depth:Number.isFinite(input.depth) ? Math.min(3,Math.max(.2,input.depth)) : .8
      } : {}),
      point:within(point) ? coordinates(point) : null, object:input.object, parts,
      color:/^#[a-f0-9]{6}$/i.test(input.color) ? input.color : null,
      rotation:Number.isFinite(input.angle) ? (input.angle%360)*Math.PI/180 : null
    });
  }
  const thought=value.thought;
  const title=short(thought?.title,100);
  return {want,why,resume:value.resume===true,review:short(value.review,120),steps,results:[],at:slot,
    ...(title && thoughtKinds.includes(thought.kind) && Number.isInteger(thought.importance) &&
      thought.importance>=1 && thought.importance<=4 ? {thought:{title,kind:thought.kind,importance:thought.importance}} : {}),
    ...(typeof value.thread==='string' && threadStatuses.includes(value.threadStatus) ?
      {thread:short(value.thread,32),threadStatus:value.threadStatus} : {}),
    ...(Number.isSafeInteger(value.project) ? {project:value.project} : {}),
    ...(['today','several days','long term'].includes(value.horizon) ? {horizon:value.horizon} : {}),
    ...(dispositions.includes(value.disposition) ? {disposition:value.disposition} : {})};
}

function wardEdit(step,state,location,old) {
  const {fieldBuilds}=state.life;
  if (step.tool==='remove') return old ? {...old,remove:true} : null;
  if (['place','exhibit','excavate'].includes(step.tool) ? fieldBuilds.length>=60 : !old) return null;
  const point=step.point ?? (step.place ? placeOf(location)?.stop : null) ?? old?.point ??
    state.experience?.site ?? placeOf(location)?.stop ?? landmarks.relay.stop;
  const kind=old?.kind ?? ({exhibit:'exhibit',excavate:'excavation'}[step.tool] ?? step.object);
  const color=step.color ?? old?.color ?? '#bfadca';
  const rotation=step.rotation ?? old?.rotation ?? 0;
  if (step.parts && kind!=='assembly') return null;
  const parts=step.parts ?? old?.parts;
  if (old && gap(point,old.point)===0 && old.color===color && old.rotation===rotation && !step.parts) return null;
  const nearest=step.point ? Object.keys(landmarks).reduce((best,id)=>
    gap(point,landmarks[id].stop)<gap(point,landmarks[best].stop) ? id : best,'relay') : location;
  return {id:old?.id ?? state.slot,location:nearest,point,kind,color,rotation,parts,...(kind==='excavation' ? {radius:step.radius ?? old?.radius,depth:step.depth ?? old?.depth} : {}),artId:old?.artId,title:old?.title ?? step.doing};
}

const adapters={
  observe:['observe',null,'places'], survey:['observe',null,'places'], row:['row','lake','nature'], write:['diary',null,'art'], read:['study',null,'oddities'],
  sketch:['draw','wall','art'], prototype:['make','home','tech'], program:['make','home','tech'], test:['observe','home','tech'], consult:['observe','relay','tech'], release:['observe','relay','tech'], install:['observe','relay','tech'], music:['compose','pub','music'],
  talk:['talkDog',null,'nature'], rest:['sleep','home','nature'], plant:['garden','garden','nature'],
  excavate:['craftWard',null,'places'], place:['craftWard',null,'places'], exhibit:['craftWard',null,'art'], revise:['craftWard',null,'places'], remove:['craftWard',null,'places']
};

export function directedVisit(state,previous,built) {
  const direction=state.life.direction;
  let step=direction?.steps[0];
  const here=placeOf(previous.location) ? previous.location : 'relay';
  if (!step || (['prototype','program'].includes(step.tool) && state.slot-(state.life.lastWorkshop ?? -Infinity)<workshopCooldown)) return {action:'observe',location:here,site:previous.experience?.site,interest:'places',
    activity:step ? 'Thinking through the next prototype' : 'Taking a moment',thought:step ? direction.why : previous.life?.thought?.text ?? previous.view};
  const tested=direction.results.findLast(result=>result.survey)?.survey;
  if (step.when && (!tested || tested.found!==(step.when==='found'))) {
    return {action:'observe',location:here,interest:'places',activity:'Reconsidering my next step',thought:direction.why,
      directed:step,skipped:tested ? 'What I found changed the plan. I left this step alone.' : 'I need an observation before I can justify that step.'};
  }
  const [action,requiredLocation,interest]=adapters[step.tool];
  const requested=step.place && (placeOf(step.place) || built.some(item=>item.id===step.place));
  const existing=step.id==='last' ? state.life.fieldBuilds.at(-1) : state.life.fieldBuilds.find(item=>item.id===step.id);
  const location=requiredLocation ?? (requested ? step.place : existing?.location ?? here);
  if (step.study==='last') {
    const previousStudy=direction.results.findLast(result=>result.tool==='read');
    if (previousStudy?.status!=='completed' || !previousStudy.source) {
      return {action:'observe',location:here,interest,activity:'Checking my notes',thought:direction.why,
        directed:step,skipped:'I haven’t saved a usable source for this step yet.'};
    }
    step={...step,study:previousStudy.at};
  }
  if (step.previous==='last') {
    const previousPrototype=direction.results.findLast(result=>result.tool==='prototype' || result.tool==='program');
    if (previousPrototype?.status!=='completed' || !Number.isSafeInteger(previousPrototype.at)) {
      return {action:'observe',location:here,interest,activity:'Checking what is ready in the Workshop',thought:direction.why,
        directed:step,skipped:'The prototype for this step hasn’t been saved yet.'};
    }
    // The artifact only becomes addressable after the earlier visit committed its work.
    step={...step,previous:previousPrototype.at};
  }
  const result={action,location,interest,activity:step.doing,thought:direction.why,directed:step};
  if (repeatingFailure(state.life,step,state.slot)) {
    return {...result,action:'observe',location:here,activity:'Reconsidering an approach that failed twice',
      blocked:'I tried that same approach twice recently. I need to change the method before I try again.'};
  }
  if (step.place && !requiredLocation && !requested) return {...result,action:'observe',blocked:'I could not find that place.'};
  if (action==='craftWard') {
    const fieldBuild=wardEdit(step,state,location,existing);
    if (!fieldBuild) return {...result,action:'observe',blocked:'I couldn’t apply that edit.'};
    return {...result,location:fieldBuild.location,site:fieldBuild.point,fieldBuild,
      activity:step.tool==='excavate' ? 'Excavating the ground' : step.tool==='exhibit' ? 'Putting a drawing on display' : step.tool==='place' ? 'Placed a '+fieldBuild.kind : step.tool==='remove' ? 'Removed a '+fieldBuild.kind : 'Reworked a '+fieldBuild.kind};
  }
  if (['observe','survey'].includes(step.tool) && step.point) result.site=step.point;
  if (step.tool==='write' && step.subject) result.thought=step.subject;
  if (step.tool==='read') {
    const title=step.subject || direction.want;
    result.learn=true;
    result.intentionPick={title,label:title,area:classifyArea({title}),visual:step.visual,web:step.web,url:step.url,kind:'followup',question:'What can I find out about '+title+'?',reason:direction.why};
  }
  return result;
}

export function recordDirection(state, plan, {drawing,workshop,tune,lesson,source,dialogue,diary,release}) {
  const step=plan.free?.directed;
  if (!step) return;
  const direction=state.life.direction;
  const place=placeOf(plan.location)?.name ?? plan.place ?? 'the ward';
  const edit=plan.free.fieldBuild;
  const weather=step.tool==='observe' ? weatherAt(state.slot*WORLD_SLOT_MS).kind : null;
  const site=plan.free.site;
  const measured=step.tool==='survey' && !plan.free.blocked && !plan.free.skipped ?
    surveyWard(state.life,{location:plan.location,site,criterion:step.criterion}) : null;
  const results={
    observe:'I stopped at '+place+(site ? ' near '+site.join(', ')+' on '+surfaceKind(site) : '')+'. The sky was '+weather+'.',
    survey:measured?.text,row:state.experience.sailing ? 'I sailed beyond the old shoreline and back to the pier.' : 'I took the boat out on Mercury Lake.',
    write:diary, read:source?.url && lesson?.summary, test:release?.text, consult:release?.text, release:release?.text, install:release?.text, sketch:drawing?.caption, prototype:workshop && ('I made “'+workshop.project.title+'”. '+(workshop.practice?.change ?? '')),
    program:workshop && ('I tested and saved “'+workshop.project.title+'”. '+(workshop.practice?.change ?? '')),
    music:tune && 'I wrote “'+tune.title+'”.', talk:dialogue?.lines?.find(line=>line.who==='ricky')?.text,
    rest:'I went to bed.', plant:state.experience.gardenWork?.title,
    excavate:edit && 'I dug '+edit.depth+' metres down near '+place+'.',
    exhibit:edit?.artId && 'I moved “'+edit.title+'” from the studio out into the ward.',
    place:edit && 'I put the '+edit.kind+' near '+place+'.',
    revise:edit && 'I reworked the '+edit.kind+' near '+place+'.',
    remove:edit && 'I cleared the '+edit.kind+' from '+place+'.'
  };
  const status=plan.free.skipped ? 'skipped' :
    plan.free.blocked || release?.status==='failed' || !results[step.tool] ? 'failed' : 'completed';
  recordProjectOutcome(state.life,status,state.slot);
  const failures={
    prototype:'I didn’t save a playable prototype this visit. I need a different set of rules or a new way to test the idea.',
    program:'I didn’t save a valid new program. I can change the code or simplify the design.',
    sketch:'I didn’t finish a new drawing. I can try different marks or a different composition.',
    consult:'I couldn’t get an independent review. My saved work is still available.',
    read:'I didn’t find a source I could use for that question.',
    plant:'I didn’t find a suitable place for that planting.',
    music:'I didn’t save a finished tune this visit.'
  };
  const text=plan.free.blocked ?? plan.free.skipped ?? results[step.tool] ?? failures[step.tool] ?? 'I did not finish that this visit.';
  state.experience.outcome=text.trim();
  if (state.life.thought) state.life.thought={...state.life.thought,text:state.experience.outcome};
  state.life.direction={...direction,steps:plan.free.blocked ? [] : direction.steps.slice(1),results:[...direction.results,{
    text,status,tool:step.tool,signature:stepSignature(step),at:state.slot,...(source?.url ? {source:source.url} : {}),...(release?.link ? {link:release.link} : {}),...(measured ? {survey:measured} : {}),...(site ? {visit:{point:site,location:plan.location}} : {}),
    ...(workshop ? {link:'/media/workshop/'+state.slot+'.html'} : {})
  }].slice(-12)};
}
