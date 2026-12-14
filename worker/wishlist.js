import { landmarks } from '../src/world-config.js';

const ideas = {
  ship:['A boat with sails','Sailing','How much room do I need to turn under sail?',/tack|turn|wind|manoeuv|maneuv/i,
    'The old shore closes in beside the pier. I’d leave the main lake alone and make turning room on the far side.'],
  banner:['Something that catches the wind','Bunting','What makes fabric readable when it moves?',/fabric|cloth|wind|flag/i,
    'There’s a gap above the windows where cloth could hang clear. I’d use one large mark. Anything fiddly would get lost.'],
  architecture:['A different roofline','Gable','What makes a roof’s shape readable from the street?',/roof|silhouette|gable|slope/i,
    'At pavement height the roof is mostly a silhouette. I’d change one section and keep the walking space below clear.'],
  paint:['A new coat of paint','Color contrast','Which colours can I still pick out in shade?',/contrast|light|colour|color/i,
    'The glass is already doing plenty. I’d use the colour on one solid panel where it can actually be seen.']
};
const fulfilled = (life, craft) => craft.kind==='ship'
  ? !!life.ward?.lake : life.ward?.works?.some(work=>work.kind===craft.kind && work.target===craft.target && work.origin===craft.origin);

function firstWish(life,list,slot,roll) {
  if(list.noteReadAt==null || slot-list.noteReadAt<4 || list.active || list.sketches.length || list.archive.length) return null;
  const target=roll(slot,860)<.5 ? 'relay' : 'pub';
  const reason='I want something of my own hanging where I pass it on the way out.';
  return {kind:'banner',target,title:ideas.banner[0],reason,color:landmarks[target].color,origin:'wishbook-first'};
}

export function approvedWishWork(life, crafts = []) {
  const active = life.wishlist?.active;
  if (active?.status === 'building') {
    return crafts.find(([plan]) => plan.craft.wishId === active.id)?.[0] ?? null;
  }
  if (active?.status !== 'accepted') return null;
  // A saved approval can adopt an inlet already started by an older version of the ward.
  const lake = active.craft.kind === 'ship' ? life.ward?.lake : null;
  const craft = {...active.craft, ...(lake ? {stage:lake.stage} : {}), wishId:active.id};
  return {action:'craftWard',location:craft.target,interest:'places',
    activity:'Starting '+active.title.toLowerCase(),thought:active.change,wish:{kind:'build'},craft};
}

export function wishOptions(life, slot, roll, crafts) {
  const list=life.wishlist;
  const active=list?.active;
  const options=[];
  const add=(action,location,activity,thought,wish,weight,extra={})=>{
    options.push([{action,location,interest:'places',activity,thought,wish,...extra},weight]);
  };
  if (!list) return options;
  const approved = approvedWishWork(life);
  if (active?.status === 'accepted' && approved) options.push([approved,5.2]);
  const streetArt=[active,...list.sketches].filter(item=>item?.craft.kind==='graffiti');
  for (const item of streetArt) {
    if (fulfilled(life,item.craft) || slot-(life.ward?.last ?? -Infinity)<9) continue;
    const craft=item.craft;
    add('craftWard',craft.target,'Painting street art on '+landmarks[craft.target].name,craft.reason,
      {kind:'paint',id:item.id},2.4,{craft,interest:'art'});
  }
  if (slot-(list.lastNote ?? -Infinity)<9) return options;
  const visible = crafts.map(([plan])=>plan.craft).filter(craft=>(life.selfDirected ? craft.kind==='ship' : ideas[craft.kind]) && !craft.edit && craft.stage!==2 && craft.stage!==3);
  const used = new Set([active,...list.sketches,...list.archive].filter(Boolean).map(item=>item.craft.origin));
  const idea=visible.find(craft=>!used.has(craft.origin)) ?? (life.selfDirected ? null : firstWish(life,list,slot,roll));
  if (idea && list.sketches.length<4) add('wishDesk','home','Writing a wish in the Wishbook','One sketch and one useful finding. If Euan approves it, the reward is getting to put it in the ward.',
    {kind:'sketch',craft:idea},active ? 1.2 : 6.2);
  const sketches=list.sketches.filter(item=>item.craft.kind!=='graffiti');
  if ((!active || active.craft.kind==='graffiti') && sketches.length) add('wishDesk','home','Picking up an old sketch','That one’s been sitting here a while.',
    {kind:'open',id:sketches[Math.floor(roll(slot,714)*sketches.length)].id},2.8);
  if (active?.craft.kind==='graffiti') return options;
  if (active?.status==='exploring' && slot-active.touched>=6) {
    if (slot-active.touched>=36) add('wishDesk','home','Putting a wish aside','I can come back to it if it still matters.',
      {kind:'park'},1.55);
    const [,topic,question]=ideas[active.craft.kind];
    add('study','relay','Researching a Wishbook idea',active.question,{kind:'read'},
      ['Sad','Uneasy'].includes(life.mood.kind) ? 2 : 4.8,{learn:true,wishPick:{title:topic,label:topic,area:'places',kind:'followup',
        question,reason:active.question}});
    if (life.cafeChat) add('cafeChat','relay','Talking through a wish',active.question,{kind:'ask'},1.6);
    add('wishInspect',active.craft.target,'Checking the site for his Wishbook idea',active.question,
      {kind:'inspect'},3.5);
  }
  if (active?.status==='ready' && slot-active.touched>=72) add('wishDesk','home','Putting an old proposal aside',
    'I’ve sat with it long enough. I can pick it back up if it still matters.',{kind:'park'},1);
  return options;
}

export function updateWish(life, plan, slot, lesson, roll, cafeExchange) {
  const atDesk=plan.location==='home' && ['diary','make','quiet','wishDesk'].includes(plan.action);
  if (!life.wishlist) {
    if (!atDesk || roll(slot,711)>=.55) return null;
    life.wishlist={discovered:slot,lastNote:null,active:null,sketches:[],archive:[]};
  }
  const list=life.wishlist;
  let noteThought=null;
  if (atDesk && list.noteReadAt==null) {
    list.noteReadAt=slot;
    noteThought=life.selfDirected ? 'Euan left a note about bigger projects. I can work out what I want, research it, and bring him a plan when I need something new for the ward.' : 'Euan left a note. Sketch something I want, find one thing that makes the plan better, then ask him to approve it. The reward is seeing it go up in the ward.';
  }
  const active=list.active;
  const step=plan.free?.wish;
  if (active?.status==='building' && life.ward?.lake?.wishId===active.id && life.ward.lake.stage===3) {
    list.archive=[{...active,status:'added',touched:slot},...list.archive].slice(0,8);
    list.active=null;
  }
  const painted=[list.active,...list.sketches].filter(item=>item?.craft.kind==='graffiti' && fulfilled(life,item.craft));
  if (painted.length) {
    if (painted.includes(list.active)) list.active=null;
    list.sketches=list.sketches.filter(item=>!painted.includes(item));
    list.archive=[...painted.map(item=>({...item,status:'added',touched:slot})),...list.archive].slice(0,8);
  }
  if (!step || step.kind==='paint') return noteThought;
  if (step.kind==='sketch') {
    const craft=step.craft;
    if (!ideas[craft.kind]) return null;
    const [title,,question]=ideas[craft.kind];
    const note={id:slot,craft,title,question,status:'exploring',touched:slot};
    if (list.active) list.sketches=[...list.sketches,note];
    else list.active=note;
  } else if (step.kind==='open') {
    const sketch=list.sketches.find(item=>item.id===step.id);
    if (!sketch || (list.active && list.active.craft.kind!=='graffiti')) return null;
    list.sketches=list.sketches.filter(item=>item.id!==step.id);
    if (list.active) list.sketches.push(list.active);
    list.active={...sketch,status:sketch.change ? 'ready' : 'exploring',touched:slot};
  } else if (step.kind==='park' && active) {
    list.active=null;
    if (list.sketches.length<4) list.sketches=[...list.sketches,active];
    else list.archive=[{...active,status:'parked'},...list.archive].slice(0,8);
  } else if (['inspect','read','ask'].includes(step.kind)) {
    if (active?.status!=='exploring') return null;
    const [,,,criterion,change]=ideas[active.craft.kind];
    const fromReading=step.kind==='read';
    if (fromReading && (!lesson?.url || !criterion.test(lesson.summary))) {
      if (life.selfDirected) list.lastNote=slot;
      return null;
    }
    const reply=step.kind==='ask' ? cafeExchange?.lines?.[2]?.text : null;
    if (step.kind==='ask' && (!cafeExchange?.discussedWish || !reply || !criterion.test(reply))) return null;
    const evidence=fromReading ? {text:lesson.summary,url:lesson.url} :
      {text:reply ?? change,place:reply ? `${cafeExchange.handle} at Relay Net Café` : landmarks[plan.location]?.name};
    list.active={...active,evidence,change,status:'ready',touched:slot};
    list.lastNote=slot;
    return change;
  } else if (step.kind==='build' && active?.status==='accepted') {
    if (active.craft.kind==='ship' && life.ward?.lake?.stage!==3) list.active={...active,status:'building',touched:slot};
    else {
      list.archive=[{...active,status:'added',touched:slot},...list.archive].slice(0,8);
      list.active=null;
    }
    return null;
  }
  list.lastNote=slot;
  return plan.free.thought;
}

const schema=`CREATE TABLE IF NOT EXISTS wish_decisions (id INTEGER PRIMARY KEY, choice TEXT NOT NULL CHECK(choice IN ('approve','decline')))`;

export async function wishDecision(db,id) {
  try { return await db.prepare('SELECT choice FROM wish_decisions WHERE id=?').bind(id).first('choice'); }
  catch (error) { if (!/no such table: (?:main\\.)?wish_decisions/i.test(error?.message ?? '')) throw error; return null; }
}

export function applyWishDecision(list,choice) {
  if (list?.active?.status!=='ready' || !choice) return list;
  const item={...list.active,status:choice==='approve' ? 'accepted' : 'declined'};
  return choice==='approve' ? {...list,active:item} : {...list,active:null,archive:[item,...list.archive].slice(0,8)};
}

export async function withSavedWishDecision(db, resident) {
  const wish = resident?.life?.wishlist?.active;
  if (wish?.status !== 'ready') return resident;
  const choice = await wishDecision(db, wish.id);
  if (!choice) return resident;
  return {...resident, life:{...resident.life, wishlist:applyWishDecision(resident.life.wishlist, choice)}};
}

export async function saveWishDecision(db,id,choice) {
  await db.prepare(schema).run();
  // Authorize the transition against the most recent fully committed world state.
  const saved=await db.prepare(`INSERT OR IGNORE INTO wish_decisions(id,choice) SELECT ?,?
    WHERE EXISTS(SELECT 1 FROM (SELECT state FROM resident_memory ORDER BY slot DESC LIMIT 1)
      WHERE json_extract(state,'$.life.wishlist.active.id')=?
        AND json_extract(state,'$.life.wishlist.active.craft.kind')<>'graffiti'
        AND json_extract(state,'$.life.wishlist.active.status')='ready') RETURNING id`).bind(id,choice,id).first();
  return !!saved || await wishDecision(db,id)===choice;
}
