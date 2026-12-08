import { landmarks, pet } from '../src/world-config.js';
import { gardenPlots, dogStops, WORLD_SLOT_MS } from '../src/life-world.js';

export const usesAutonomy = env => env.LIFE_MODE !== 'legacy';
export const lifeImpulses=['study','quiet','talkDog','draw','garden','walkDog','diary','row','make','practice','compose'];
const traits = { curiosity: 61, creativity: 34, empathy: 39, outdoors: 28, independence: 46 };
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export function roll(slot, salt) {
  let v = Math.imul(slot ^ Math.imul(salt, 0x9e3779b9), 0x85ebca6b);
  v = Math.imul(v ^ v >>> 13, 0xc2b2ae35);
  return ((v ^ v >>> 16) >>> 0) / 4294967296;
}
const pick = (items, slot, salt) => items[Math.floor(roll(slot,salt)*items.length)];

export function lifeState(previous, slot) {
  const memory = previous?.life;
  const elapsed = Math.max(1,slot-(previous?.slot ?? slot));
  const felt = memory?.mood;
  const strength = Math.max(0,(felt?.strength ?? 0)-elapsed*7);
  return {
    mood: strength ? {...felt,strength} : {kind:'Settled',strength:0,reason:'Had a moment to settle.',at:slot},
    traits:{...traits,...memory?.traits}, habits:{...memory?.habits}, journal:memory?.journal ?? [],
    impulse:memory?.impulse ?? null, idea:memory?.idea ?? null, encounter:memory?.encounter ?? null,
    free:memory?.free ?? [], favorite:memory?.favorite ?? null, garden:memory?.garden ?? [],
    thought:memory?.thought ?? null, exchange:memory?.exchange ?? null, dog:memory?.dog ?? null,
    asides:memory?.asides ?? [], recentAsides:memory?.recentAsides ?? memory?.asides?.map(aside=>aside.text) ?? [],
    lastDive:memory?.lastDive, lastVoice:memory?.lastVoice, lastDiary:memory?.lastDiary,
    paintings:memory?.paintings ?? [], artMemories:memory?.artMemories ?? []
  };
}

export function restoredLife(state, slot, location) {
  const saved=state.life;
  if(saved?.thought && saved.dog?.stops) return saved;
  const life=lifeState(state,slot);
  if(saved?.mood) life.mood=saved.mood;
  const action=state.experience?.action;
  const where=landmarks[location]?.name ?? state.experience?.place ?? 'Neon Ward';
  const thought=state.view || state.want || 'I’m taking in the ward for a minute.';
  if(!saved?.thought) {
    const kind=action==='study' ? 'Curious' : action==='sleep' || state.energy<34 ? 'Tired' : 'Settled';
    life.mood={kind,strength:26,reason:thought,at:slot};
    life.thought={text:thought,where,activity:state.experience?.activity ?? 'Taking in the ward',at:slot};
  }
  life.dog=chooseDog({slot,action,location,dog:life.dog});
  return life;
}

const hobbyActions = {
  stargazing:['practice','garden','Watching the sky from the lakeside', 'I stayed long enough to see which lights actually moved. Ricky was more interested in the grass.'],
  birdwatching:['practice','garden','Watching birds from the lakeside','I kept still until the birds came back down. The loudest one had the smallest patch.'],
  brewing:['practice','diner','Comparing two brews','Same drink, different grind. I could tell which cup was mine with my eyes shut.'],
  cooking:['practice','kitchen','Trying a different broth','I tasted it halfway through and changed the seasoning. Better than assuming the first version was right.'],
  music:['compose','pub','Working out a melody','I took the rhythm out for a bar. Turns out the gap is what makes the next note land.'],
  lightspotting:['draw','wall','Sketching the light on the pavement','The colors break up as soon as something moves across the puddle. I kept the gaps.'],
  sketching:['draw','wall','Working in the sketchbook','I tried carrying the eye across the page with the bright edges.'],
  gardening:['garden','garden','Tending the lakeside garden','I wanted somewhere for things to grow.'],
  hiking:['walkDog','garden','Exploring the paths with Ricky','We took the long way. I thought I knew the waterfront until I followed his nose.'],
  oceanwatching:['row','lake','Watching the water from the boat','The ripples crossing behind the oar made a pattern I could actually follow.'],
  history:['make','home','Making something from an old story','I wanted to give a story I kept returning to a form of its own.'],
  tinkering:['make','home','Prototyping an idea','I wanted to find out what it would feel like to actually make the thing.'],
  watchingsport:['practice','garden','Trying footwork drills by the water','I tried the same turn a little slower. Once I stopped rushing it, I could hold my balance.'],
  puzzles:['make','home','Building a puzzle','The first rule was more fun once I took half of it out.'],
  armchairtravel:['make','home','Putting together a pocket atlas','I wanted a little artifact I could revisit.'],
  wordplay:['make','home','Putting together a small zine','I played with the words until they sounded like something I’d actually say.'],
  gaming:['make','home','Prototyping a little game','The idea felt better in my hands than it did in my notes.']
};

const option = (action, location, interest, activity, thought) => ({action,location,interest,activity,thought});
const quiet = option('quiet','garden','nature','Taking a breather at Mercury Lake','I sat with it for a while. The lake helped.');
const together = option('talkDog','garden','nature',`Talking with ${pet.name}`,'Good to have a friend here.');
const bench = option('make','home','tech','Making something in the workshop','I kept coming back to the same idea. I wanted to make something out of it.');
const journal = option('diary','home','art','Writing in the diary','I wanted to put the day down while I could still remember how it felt.');
const gardening = option('garden','garden','nature','Working in the lakeside garden','I wanted to leave the waterfront a little more alive.');
const draw = option('draw','wall','art','Drawing at Rocky’s Chalk Wall','I could see the composition better once I started moving the chalk.');

export function chooseFreeLife(state, profile) {
  const life=state.life, slot=state.slot;
  const mood=life.mood.kind;
  const last=life.free;
  const weight=(action,value)=>value*(last[0]===action ? .16 : last.includes(action) ? .66 : 1)*
    (life.impulse?.action===action && slot-life.impulse.at<8 ? 1+life.traits.independence/55 : 1);
  const candidates=[
    [null, last.slice(0,2).includes('study') ? 0 : 1.4+life.traits.curiosity/100],
    [quiet, mood==='Sad' ? 5 : mood==='Uneasy' ? 4 : 1.1],
    [together, mood==='Sad' ? 4 : 1+life.traits.empathy/50],
    [draw, 1.1+life.traits.creativity/80],
    [gardening, mood==='Happy' || mood==='Motivated' ? 2.7 : 1.1+life.traits.outdoors/100],
    [option('walkDog','garden','nature',`Taking ${pet.name} out for a walk`,'We followed the long path past the water.'), 1+life.traits.outdoors/50],
    [journal, life.lastDiary==null ? 3.5 : slot-life.lastDiary>=18 ? 3 : .4],
    [option('row','lake','nature','Rowing on Mercury Lake',`The water went quiet after two strokes. ${pet.name} took the bow again.`), slot-(state.lastRow ?? 0)>12 && state.energy>45 ? (mood==='Happy' ? 3 : 1.2) : 0],
    [option('compose','pub','music','Working out a melody','A few notes came to me on the way here. I wanted to see if they went anywhere.'),
      mood==='Motivated' ? 1.5 : .5+life.traits.creativity/110],
    [bench, life.favorite ? (mood==='Motivated' ? 4.2 : 1.5+life.traits.creativity/70) : .45]
  ];
  for(const hobby of (profile?.hobbies ?? []).filter(item=>item.status==='active').slice(0,4)) {
    const match=hobbyActions[hobby.id];
    if(!match) continue;
    if(match[0]==='row' && (slot-(state.lastRow ?? 0)<=12 || state.energy<=45)) continue;
    const [action,location,activity,thought]=match;
    candidates.push([{...option(action,location,hobby.interest,activity,thought),hobby:{id:hobby.id,label:hobby.label,evidence:hobby.evidence?.[0]}},
      .85+Math.min(2,hobby.strength/6)]);
  }
  const weights=candidates.map(([item,value])=>[item,weight(item?.action ?? 'study', value)]);
  let needle=roll(slot,201)*weights.reduce((sum,[,value])=>sum+value,0);
  for(const [item,value] of weights) {
    needle-=value;
    if(needle<0) return item;
  }
  return quiet;
}

function findingTitle(finding) {
  return String(finding?.title ?? finding?.source?.split(' · ')[0] ?? '').replace(/[\u0000-\u001f]/g,' ').trim().slice(0,95);
}

function reaction(finding, interest, state) {
  const title=findingTitle(finding);
  if(!title) return null;
  const text=title+' '+finding.observation;
  const reactions=[
    ['Sad', /\b(died|deaths?|mourning|famine|tragedy|massacre|disaster|extinct(?:ion)?|bereavement|destroyed)\b/i,58,
      `I keep thinking about what was lost in “${title}”. I could use a bit of quiet.`],
    ['Uneasy', /\b(danger|collapse|crisis|threat|failure|catastrophe|unresolved|dangerous)\b/i,48,
      `The part about “${title}” stuck with me. I want a minute to sit with it.`],
    ['Motivated', /\b(invent\w*|design\w*|build\w*|creativ\w*|restor\w*|experiment\w*|discover\w*|technique\w*)\b/i,56,
      `“${title}” gave me an idea I want to try with my own hands.`],
    ['Happy', /\b(celebrat\w*|friendship|reunited|recov\w*|playful|improv\w*|protect\w*|success\w*|festival)\b/i,50,
      `“${title}” put me in a good mood. I’d like to get out of the café for a bit.`]
  ];
  const matched=reactions.find(([,rule])=>rule.test(text));
  const interested=state.interests[interest]>=8;
  const [kind,,strength,line]=matched ?? (interested && roll(state.slot,216)>.45
    ? ['Motivated',null,43,`I’ve been circling “${title}”. There’s something there I want to try.`]
    : ['Curious',null,29,`I’m still mulling over “${title}”.`]);
  return {kind,strength,line,title};
}

function changeTrait(life, trait, amount) {
  life.traits[trait]=clamp(life.traits[trait]+amount,0,100);
}

function chooseDog({slot,action,location,dog}) {
  const from=dog?.stops?.at(-1)?.location ?? dog?.location ?? (action==='sleep' ? 'home' : location);
  const places=Object.keys(dogStops);
  const first=pick(places.filter(place=>place!==from),slot,211);
  const second=pick(places.filter(place=>place!==first),slot,212);
  if(action==='sleep') return {slot,from,stops:[{mode:'sleep',location:'home',at:0}]};
  const joining=['feed','row','talkDog','walkDog','pet','treat'].includes(action);
  const leave=action==='row' ? 282 : action==='walkDog' ? 220 : action==='talkDog' ? 155 : 84;
  const modes=['sniff','play','watch','explore','nap'];
  const mode=pick(modes,slot,213);
  const next=pick(modes.filter(item=>item!==mode),slot,214);
  return {slot,from,stops:[
    ...(joining ? [{mode:'together',location,at:0}] : []),
    {mode,location:first,at:joining ? leave : 12+Math.floor(roll(slot,216)*24)},
    {mode:next,location:next==='nap' && roll(slot,217)<.45 ? 'home' : second,at:390+Math.floor(roll(slot,218)*45)}
  ]};
}

const observations = {
  relay:['That sign makes the windows look colder than they are.','There’s a tiny gap between the hum of the machines and the street outside.','The café feels different once I stop looking at the screen.'],
  garden:['The reeds nearest the path bend before anything else moves.','I like how the water keeps borrowing the color of the signs.','The far side of the lake looks like another district when the lights are on.'],
  lake:['There are two trails behind an oar if you look for them.','It’s quieter when I let the boat drift for a bit.','The city looks like a drawing from this side of the pier.'],
  wall:['The bits of slate I leave blank do more than I give them credit for.','A chalk line looks completely different from across the street.','That was the wrong angle. I can use it somewhere else.'],
  home:['I can hear the ward from here without having to go back out.','Some ideas look better when I leave them on the bench for a minute.','I’m going to leave myself one thing to come back to.'],
  pub:['I like the room in the gap between two notes.','The light on the stage never seems to reach the back wall.','There’s a rhythm to this place even when nobody’s playing.']
};

function makeAsides(plan, thought, where, voice) {
  if(plan.action==='sleep') return [];
  const {state,location}=plan, slot=state.slot;
  const {life}=state;
  const recent=life.journal.filter(entry=>entry.text!==thought && entry.where!==where).slice(-3);
  const local=observations[location] ?? [
    'It’s a good spot to stand still for a second.',
    'The ward always sounds louder when I’m in a hurry.',
    'I think I’d notice different things here if I came the other way.'
  ];
  const {project,drawing,composing}=state.experience ?? {};
  const followup=state.session?.findings?.[1];
  const firstStop=life.dog?.stops?.find(stop=>stop.mode!=='together');
  const destination=landmarks[firstStop?.location]?.name;
  const saved=new Set([thought,...life.recentAsides]);
  const topics=[voice?.aside,
    followup && `I’m glad I followed the link to “${findingTitle(followup)}”. That’s one I’ll take away from the café.`,
    project && `I wonder who’ll be the first to try “${project.title}”.`,
    composing && `I might try “${composing.title}” at a different tempo next time.`,
    drawing && 'The odd thing about a sketch is I only see what I was trying to do after I put the chalk down.',
    ...recent.map(entry=>`I’m still carrying something from ${entry.where} with me. ${entry.text}`),
    life.favorite && `There’s a bit of “${life.favorite.title}” I keep returning to. I’ll see where it takes me.`,
    destination && `If Ricky goes past ${destination}, I’ll probably run into him there.`];
  const groups=[local,topics,topics.slice(1)];
  const asides=[];
  groups.forEach((lines,i)=>{
    const choices=lines.filter(line=>line && !saved.has(line));
    if(!choices.length) return;
    const text=(i===1 && choices.includes(voice?.aside)) ? voice.aside : pick(choices,slot,264+i);
    saved.add(text);
    asides.push({text,where,activity:plan.activity,at:72+i*167+Math.floor(roll(slot,267+i)*49)});
  });
  return asides;
}

export function liveVisit(plan, finding, { voice, visitor }={}) {
  const {state,action,location,interest,free}=plan;
  const life=state.life, slot=state.slot;
  const before=life.thought;
  const earlierMood=life.mood.kind;
  if(free || action==='study') life.free=[action,...life.free].slice(0,5);
  const feel=action==='study' ? reaction(finding,interest,state) : null;
  let thought=free?.thought ?? state.view;
  if(state.experience?.drawing || state.experience?.project) thought=state.view;
  if(state.experience?.composing) thought=`I wrote “${state.experience.composing.title}”. ${thought}`;
  const where=landmarks[location]?.name ?? plan.place ?? 'Neon Ward';
  const setMood=(kind,strength,reason,source)=>{life.mood={kind,strength,reason,source:source??null,at:slot};};
  if(feel) {
    const kind=voice?.mood ?? feel.kind;
    setMood(kind,feel.strength,voice?.thought || feel.line,finding.url);
    thought=feel.line;
    changeTrait(life,kind==='Sad' ? 'empathy' : kind==='Motivated' ? 'creativity' : 'curiosity',1);
    const subject={title:feel.title,url:finding.url};
    if(!life.favorite || feel.kind==='Motivated' || roll(slot,215)>.61) life.favorite=subject;
    if(state.session?.findings.some(item=>item.mode==='dive')) life.lastDive=slot;
  } else {
    if(free?.hobby) {
      const old=life.habits[free.hobby.id];
      life.habits[free.hobby.id]={label:free.hobby.label,count:(old?.count ?? 0)+1,activity:plan.activity,where,at:slot};
      state.interests[interest]=Math.min(30,(state.interests[interest]??0)+1);
    }
    if(action==='quiet') state.energy=clamp(state.energy+8,0,100);
    if(action==='walkDog' || action==='garden') state.energy=clamp(state.energy-4,0,100);
    if(['make','draw','compose','diary'].includes(action)) changeTrait(life,'creativity',1);
    if(['garden','row','walkDog'].includes(action)) changeTrait(life,'outdoors',1);
    if(['talkDog','walkDog','pet','treat'].includes(action)) changeTrait(life,'empathy',1);
    if(free && roll(slot,214)>.66) changeTrait(life,'independence',1);
    if(action==='quiet' || action==='diary') {
      if(life.mood.strength>=25) life.mood={...life.mood,strength:Math.max(12,life.mood.strength-15)};
      else setMood('Settled',18,thought);
    } else if(action==='talkDog' || action==='walkDog' || action==='pet') setMood('Happy',45,thought);
    else if(['make','garden','draw','compose'].includes(action)) setMood('Proud',49,thought);
  }
  if(action==='talkDog') {
    const subject=life.favorite?.title;
    const moved=earlierMood;
    const lines=[
      [subject ? `I told him why “${subject}” has been on my mind.` : 'I told him what I liked about the walk here.', 'He tipped his head, gave a short huff, and stayed close.', 'I took that as “keep going.”'],
      [`I told him I’d been feeling ${moved.toLowerCase()} and asked if he fancied the long way back.`, 'His ears went up. Then he leaned his whole body towards the path.', 'That was a fairly clear answer.'],
      [before ? `I was still thinking about ${before.where}. I told him what had stayed with me on the walk over.` :
        'I told him the lake looked bigger at this time of day.', 'He sniffed my hand and sat on my foot.', 'Fair. We can start with a walk.'],
      [subject ? `I asked him what he’d make out of “${subject}” if the whole thing was up to him.` :
        'I asked which way he’d take me if I wasn’t always getting there first.', 'One bark, then he looked away towards the water.', 'I can make some room for that.']
    ];
    const available=lines.filter(([,response])=>response!==life.exchange?.ricky);
    const [backup,ricky,after]=pick(available,slot,220);
    const rocky=voice?.remark || backup;
    life.exchange={rocky,ricky,after,where,at:slot};
    thought=after;
  }
  if(action==='garden') {
    let changed=null;
    const occupied=new Set(life.garden.map(item=>item.plot));
    const vacant=gardenPlots.map((_,i)=>i).filter(i=>!occupied.has(i));
    if(life.garden.length>=2 && (vacant.length===0 || roll(slot,227)>.78)) {
      const old=pick(life.garden,slot,228);
      life.garden=life.garden.filter(item=>item.plot!==old.plot);
      thought=`I cleared the old ${old.kind} to give the rest more room.`;
      changed=`Cleared a ${old.kind} from the Lakeside Garden.`;
    } else if(vacant.length) {
      const front=vacant.filter(plot=>plot<4);
      const kind=pick(['tree','planter','lantern'],slot,229), plot=pick(front.length ? front : vacant,slot,230);
      life.garden=[...life.garden,{kind,plot,at:slot}];
      thought=kind==='tree' ? 'I planted a tree. I want to see its shadow on the water when it gets taller.'
        : kind==='planter' ? 'I put in a planter for some color by the path.' : 'I set a lantern by the path for whoever walks through after dark.';
      changed=`Added a ${kind} to the Lakeside Garden.`;
    }
    if(changed) state.city={...state.city,log:[{slot,text:changed},...(state.city?.log ?? [])].slice(0,12)};
  }
  if(voice?.idea && voice?.title) life.idea={type:voice.idea,title:voice.title,design:voice.design,at:slot};
  if(voice?.impulse && lifeImpulses.includes(voice.impulse)) life.impulse={action:voice.impulse,at:slot};
  if(voice?.thought && !['garden','make','talkDog'].includes(action)) thought=voice.thought;
  if(visitor!=null && visitor!==life.encounter?.minute) {
    life.encounter={minute:visitor,at:slot,text:roll(slot,231)>.5
      ? 'I saw you around the ward earlier. Nice having someone else here.'
      : 'I noticed you nearby. Ricky probably noticed you first.'};
    if(!feel && action!=='sleep' && roll(slot,232)>.48) thought=life.encounter.text+' '+thought;
    changeTrait(life,'empathy',1);
  }
  life.dog=chooseDog({slot,action,location,dog:life.dog});
  if(voice) life.lastVoice=slot;
  life.asides=makeAsides(plan,thought,where,voice);
  life.recentAsides=[...life.recentAsides,...life.asides.map(aside=>aside.text)].slice(-18);
  state.experience.activity=plan.activity;
  life.thought={text:thought,activity:plan.activity,where,at:slot};
  if(action!=='sleep' && action!=='diary') {
    life.journal=[...life.journal,{text:thought,activity:plan.activity,where,slot}].slice(-8);
  }
  if(action!=='sleep' && action!=='draw') {
    const memory={text:thought.slice(0,180),where,location,slot};
    life.artMemories=[...life.artMemories.filter(item=>item.location!==location || item.text!==memory.text),memory].slice(-12);
  }
  const journalDue=action!=='sleep' && (action==='diary' || (!life.lastDiary && state.visits>=3) ||
    (life.lastDiary && slot-life.lastDiary>=18));
  let diary=null;
  if(journalDue) {
    const recent=life.journal.slice(-3);
    const opening=recent.at(-1) ?? before;
    const earlier=recent.slice(0,-1).find(entry=>entry.text!==opening?.text);
    if(opening) {
      diary=`I was at ${opening.where}. ${opening.text}`+(earlier ? ` Earlier, over at ${earlier.where}: ${earlier.text}` : '');
      if(life.exchange && slot-life.exchange.at<10) diary+=` ${pet.name}’s contribution: ${life.exchange.ricky}`;
      life.lastDiary=slot;
      life.journal=[];
    }
  }
  return diary;
}

export function publicLife(life) {
  if(!life) return null;
  const stamp=slot=>new Date(slot*WORLD_SLOT_MS).toISOString();
  return {mood:life.mood, traits:life.traits,
    thought:life.thought ? {...life.thought,at:stamp(life.thought.at)} : null,
    exchange:life.exchange ? {...life.exchange,at:stamp(life.exchange.at)} : null,
    habits:Object.entries(life.habits ?? {}).map(([id,habit])=>({id,...habit,at:stamp(habit.at)})).sort((a,b)=>b.at.localeCompare(a.at)),
    encounter:life.encounter ? {text:life.encounter.text,at:stamp(life.encounter.at)} : null,
    garden:life.garden, dog:life.dog, asides:life.asides ?? [], favorite:life.favorite};
}
