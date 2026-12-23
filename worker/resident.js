import { approvedWishWork, wishOptions } from './wishlist.js';
import { wardCraftOptions } from './ward-craft.js';
import { roll } from './life.js';
import { cafeChatVisit, cafeChatWeight } from './cafe-chat.js';
import { fieldVisit, rememberedShelterVisit } from './fieldwork.js';
import { directedVisit } from './self-direction.js';
import { considerIntentions, intentionOptions } from './intentions.js';
import { chooseFreeLife, lifeState, publicLife, restoredLife } from './life.js';
import { pet, sleepNightId } from '../src/world-config.js';
import { thresholds } from '../src/status.js';
import { selectable } from './topics.js';
import { WORLD_SLOT_MS } from '../src/life-world.js';
import { weatherAt } from '../src/sky-clock.js';

const schema = `CREATE TABLE IF NOT EXISTS resident_memory (
  slot INTEGER PRIMARY KEY REFERENCES ticks(slot),
  state TEXT NOT NULL
)`;

export const beginning = {
  hydration: 78, fullness: 74, energy: 80, buzz: 0, visits: 0,
  // Rocky looks after Ricky: the dog has his own hunger and water, and Rocky keeps a stock of kibble and treats at home.
  ricky: { fullness: 80, water: 85 }, pantry: { dogFood: 4, treats: 3 },
  skepticism: 66, interests: { networks: 4, science: 2, cooking: 1, music: 5, coffee: 3, baking: -4, motivation: -5,
    history: 2, nature: 2, places: 2, sport: 1, tech: 2, oddities: 3,
    art: 2, people: 2, language: 2, popculture: 2 },
  beliefs: {}, experience: null, view: 'I like finding out how things work. Spare me the inspirational poster, though.',
  want: 'Something worth being curious about.'
};

const venues = { networks:'relay', science:'university', cooking:'kitchen', music:'pub', coffee:'diner', baking:'kitchen', motivation:'university',
  history:'pub', nature:'university', places:'relay', sport:'pub', tech:'relay', oddities:'diner',
  art:'pub', people:'university', language:'relay', popculture:'diner' };
const names = {
  networks:'networks', science:'city science', cooking:'food science', music:'music and nightlife',
  coffee:'coffee and drinks', baking:'baking', motivation:'motivational culture',
  history:'history', nature:'the natural world', places:'far-off places', sport:'sport', tech:'how gadgets work', oddities:'strange facts',
  art:'art and making things', people:'remarkable people', language:'words and languages', popculture:'films, games and pop culture'
};
// Older saved states still carry baking and motivation. They are no longer studied or shown.
const retired = new Set(['baking','motivation']);
export const interestsLabel = key => names[key] ?? key;
const cap = value => Math.round(Math.min(100,Math.max(0,value)));
export const rested = { hydration: 100, fullness: 100, energy: 100, buzz: 0 };
export const rickyRested = { fullness: 100, water: 100 };
export function restoreNeeds(state) {
  Object.assign(state, rested);
  state.ricky = { ...state.ricky, ...rickyRested };
  return state;
}
const random = (slot, salt) => (Math.imul((slot ^ (salt*104729)) >>> 0, 2654435761) >>> 0) / 4294967296;

export function disposition(state) {
  if (state.experience?.action === 'sleep') return 'Asleep. Mumbles if you poke him.';
  if (state.buzz >= 42) return 'Loose, talkative, a little reckless with jokes.';
  if (state.buzz >= 18) return 'Warm and irreverent, less guarded than usual.';
  if (state.energy < thresholds.sleep) return 'Tired, terse, dry.';
  if (state.hydration < 31 || state.fullness < 27) return 'Restless and blunt.';
  return state.skepticism > 65 ? 'Curious, sharp, and suspicious of hype.' : 'Dry humor, curious, and open to being surprised.';
}

const actions = {
  water: { location:'market', name:'Grabbing water at Night Owl Market', change:{hydration:52,energy:2}, ricky:{water:40},
    flavor:`Plain water. Actual relief, zero branding. ${pet.name} got a bowl too.` },
  shop: { location:'market', name:`Shopping at Night Owl Market for food, water and ${pet.name}’s kibble`, change:{fullness:42,hydration:30,energy:-2},
    pantry:{dogFood:6,treats:4}, flavor:`Got water, something to eat, and a bag of kibble for ${pet.name}. He supervised the dog food aisle personally.` },
  feed: { location:'home', name:`Feeding ${pet.name} at home`, change:{}, ricky:{fullness:58,water:100}, pantry:{dogFood:-1},
    flavor:`${pet.name}’s fed. He ate like it was his first meal in a decade. It’s been about four hours.` },
  sleep: { location:'home', name:'Asleep at Rocky’s House', change:{energy:16},
    flavor:`Lights off. ${pet.name}’s already snoring in his kennel. Back in a bit.` },
  soup: { location:'kitchen', name:'Eating noodle soup', change:{fullness:48,hydration:15,energy:-3}, flavor:'Hot broth turns out to be a decent plan when I feel wrecked.' },
  burger: { location:'diner', name:'Eating a double burger and fries', change:{fullness:65,hydration:-8,energy:-17}, flavor:'The burger was great. The food coma is less impressive.' },
  beer: { location:'pub', name:'Having a beer', change:{hydration:-10,fullness:7,energy:-13,buzz:38}, flavor:'One beer in and everyone’s stories sound a little better, including mine.' },
  pet: { location:'relay', name:`Scratching ${pet.name} behind the ears`, change:{}, flavor:`He leaned so hard I nearly lost a foot.` },
  treat: { location:'relay', name:`Giving ${pet.name} a treat`, change:{}, ricky:{fullness:7}, pantry:{treats:-1},
    flavor:`One treat. Somehow this makes me responsible for every treat he’s ever missed.` },
  row: { location:'lake', name:'Rowing on Mercury Lake', change:{energy:-7,hydration:-5},
    flavor:'Took the boat out. I’m stealing the way the shore lights broke into strips on the water.' },
  draw: { location:'wall', name:'Drawing at Rocky’s Chalk Wall', change:{energy:-3}, flavor:'Chalk on my hands, a picture on the wall. Best way I know to think something through.' },
  coffee: { location:'diner', name:'Drinking a coffee', change:{hydration:4,fullness:3,energy:18}, flavor:'Good coffee. Still no substitute for an actual rest.' },
};
const limits = { dogFood: 12, treats: 8 };
const rickyHungry = ricky => ricky.fullness < 45 || ricky.water < 35;

// Visitor feeds and treats since the last tick come out of the same kibble and treat stock Rocky buys.
export function applyVisitorFeeds(state, feeds = {}) {
  for (let i = 0; i < (feeds.feed ?? 0) && state.pantry.dogFood > 0; i++) {
    state.pantry.dogFood--;
    state.ricky.fullness = cap(state.ricky.fullness + 35);
  }
  for (let i = 0; i < (feeds.treat ?? 0) && state.pantry.treats > 0; i++) {
    state.pantry.treats--;
    state.ricky.fullness = cap(state.ricky.fullness + 6);
  }
  return state;
}

function sailingVisit(state, previous) {
  const {slot,life,energy}=state;
  const ship=life.ward?.lake;
  if (ship?.stage!==3 || energy<=45) return null;
  const elapsed=slot-(state.lastRow ?? ship.at ?? slot);
  if (elapsed<24 || weatherAt(slot*WORLD_SLOT_MS).kind==='rain') return null;
  const nearLake=['lake','garden'].includes(previous?.location);
  const chance=Math.min(.45,.12+(elapsed-24)/240+(nearLake ? .12 : 0));
  if (roll(slot,901)>=chance) return null;
  return {action:'row',location:'lake',interest:'nature',activity:'Taking the sailing ship out on Mercury Lake',
    thought:nearLake ? 'I could see the mast from the path. It’s been a while since I took her out.' :
      'I’ve been thinking about that stretch of water beyond the old shore. I feel like taking the ship out.'};
}

export function planResident(previous, slot, { night = false, feeds, affinity = {}, built = [], autonomous = false, selfDirected = false, profile, visitorTopic } = {}) {
  const base=previous ?? beginning;
  const elapsed=previous ? Math.min(12,Math.max(1,slot-previous.slot)) : 1;
  // Asleep, everyone burns through food and water far more slowly.
  const asleep=base.experience?.action==='sleep';
  const slow=asleep ? .3 : 1;
  // Time in bed still restores energy if one or more scheduled visits are missed.
  const sleepRecovery=asleep ? (elapsed-1)*actions.sleep.change.energy : 0;
  const ricky={...beginning.ricky,...base.ricky};
  const state={
    ...base, slot, visits:base.visits+1, interests:{...beginning.interests,...base.interests}, beliefs:{...base.beliefs},
    hydration:cap(base.hydration-5*elapsed*slow), fullness:cap(base.fullness-4*elapsed*slow),
    energy:cap(base.energy+sleepRecovery-2.5*elapsed), buzz:cap(base.buzz-8*elapsed),
    ricky:{ fullness:cap(ricky.fullness-3*elapsed*slow), water:cap(ricky.water-4*elapsed*slow) },
    pantry:{...beginning.pantry,...base.pantry}
  };
  if(autonomous) {
    state.life=lifeState(base,slot);
    state.life.selfDirected=selfDirected;
    if (selfDirected) state.life.intentions=state.life.intentions.filter(item=>item.source!=='chat');
    considerIntentions(state,profile,visitorTopic);
    const current=profile?.deepDive?.current;
    if(current?.topic && !state.life.favorite) state.life.favorite={title:current.topic,url:current.url};
  }
  applyVisitorFeeds(state,feeds);
  // Curiosity is wide: every subject starts with a fair chance, a growing interest only helps a little (capped),
  // and anything he studied in the last few visits is held back so one theme can never take over.
  const recent=base.recentInterests ?? (base.experience?.interest ? [base.experience.interest] : []);
  const tastes=Object.entries(state.interests).filter(([key])=>selectable.includes(key));
  let interest=tastes.reduce((best,[key,score],i)=>{
    const lastSeen=recent.indexOf(key);
    const preference=Math.min(score,12)*.03+random(slot,i+1)*1.4-(lastSeen>=0 ? .9-lastSeen*.12 : 0)+(key===base.nextFocus ? .5 : 0)+(affinity[key] ?? 0);
    return preference>best[1] ? [key,preference] : best;
  },[selectable[0],-Infinity])[0];
  const chosen = random(slot,39);
  let action, free, queued;
  const { pantry } = state;
  // Bedtime and exhaustion start a sleep visit. Once in bed, he stays until rested.
  if ((!selfDirected && night) || state.energy < thresholds.sleep || (asleep && state.energy < 90)) action='sleep';
  else if (state.hydration < 20) action='water';
  else if (state.ricky.fullness < 20) action=pantry.dogFood>0 ? 'feed' : 'shop';
  else if (state.fullness < 15) action=pantry.dogFood<3 ? 'shop' : 'soup';
  // Queued self-directed steps come before mild needs (mild thirst, a hungry Ricky, mild hunger), so a plan is not
  // stalled by small dips. If the step cannot be carried out right now, the usual mild-needs order applies.
  else if (autonomous && selfDirected && state.life?.direction?.steps?.length>0 &&
    (state.hydration < 33 || rickyHungry(state.ricky) || state.fullness < 38) &&
    (queued=directedVisit(state,base,built))?.directed) {
    free=queued;
    action=free.action ?? 'study';
  }
  else if (state.hydration < 33) action='water';
  // Ricky comes first: feed him from the stock at home, or do a shop run if the kibble has run out.
  else if (rickyHungry(state.ricky)) action=pantry.dogFood>0 ? 'feed' : 'shop';
  else if (state.fullness < 38) {
    const curiosity=Math.max(-.23,Math.min(.23,(state.interests.cooking-state.interests.coffee)*.017));
    action=pantry.dogFood<3 ? 'shop' : chosen>.44+curiosity ? 'burger' : 'soup';
  } else if (pantry.dogFood <= 1 || (!selfDirected && pantry.treats <= 0 && chosen>.5)) action='shop';
  else if (autonomous) {
    if (selfDirected) {
      const direction=state.life.direction;
      const takingABreak=direction && !direction.steps.length && !direction.results.length && slot-direction.at<2;
      const authored=directedVisit(state,base,built);
      const remembered=authored.directed || takingABreak ? null :
        intentionOptions(state,false).sort((a,b)=>b[1]-a[1])[0]?.[0];
      const life=state.life;
      life.studyGapStarted ??= slot;
      if (life.lesson?.url) life.lastSourcedStudy ??= life.lesson.at;
      const studyGap=slot-(life.lastSourcedStudy ?? life.studyGapStarted);
      const canRead=!authored.directed && !takingABreak && studyGap>=36 &&
        slot-(life.lastStudyAttempt ?? -Infinity)>=6;
      const crafts=wardCraftOptions(life,slot,roll);
      const wish=authored.directed || takingABreak ? null :
        (life.wishlist ? wishOptions(life,slot,roll,crafts)
          .filter(([item])=>item.wish.kind!=='inspect' && (item.wish.kind!=='sketch' || !!item.wish.craft.url))
          .sort((a,b)=>b[1]-a[1])[0]?.[0] : life.lesson?.url && crafts.some(([item])=>item.craft.kind==='ship' && item.craft.url) ?
          {action:'wishDesk',location:'home',interest:'places',activity:'Opening the Wishbook',thought:'I want to try something from my reading.'} : null);
      const approved=approvedWishWork(life,crafts);
      const sail=authored.directed || takingABreak || canRead ? null : sailingVisit(state,base);
      const shelter=authored.directed || takingABreak || canRead || approved ? null : rememberedShelterVisit(state,base,built);
      const social=authored.directed || takingABreak || canRead || approved || shelter ? null :
        slot-(life.cafeChat?.lastAt ?? -Infinity)>=24 && cafeChatWeight(life,slot)>0 && roll(slot,902)<.16 ? cafeChatVisit : null;
      const field=authored.directed || takingABreak || shelter || social ? null : fieldVisit(state,base,built,{start:true,urgent:true});
      free=approved ?? (authored.directed || takingABreak ? authored : sail ?? wish ?? shelter ?? social ?? field ??
        (canRead ? {action:'study',location:'relay',interest:'oddities',activity:'Picking up my reading',
          thought:'I want to see where the questions I’ve been keeping lead.',learn:true} : remembered) ??
        fieldVisit(state,base,built,{start:true}) ?? authored);
    } else free=chooseFreeLife(state,profile,built);
    action=free?.action ?? 'study';
  }
  else if (state.energy < 58 && chosen>.68) action='coffee';
  else if (state.buzz < 21 && state.energy>48 && state.hydration>53 && chosen>.78-Math.min(.16,state.interests.music*.008)) action='beer';
  else if (state.energy>45 && state.hydration>44 && state.buzz<18 &&
    ((state.lastRow===undefined && state.visits>=5) || state.lastRow!==undefined && slot-state.lastRow>=16 && random(slot,52)>.65)) action='row';
  // Pending techniques make him more likely to visit the wall in his free time.
  else if (state.energy>42 && random(slot,71)>(Object.values(state.art ?? {}).some(study=>!study.practices) ? .64 : .74)) {
    const dogBreak=state.visits>12 && slot-(state.lastDogBreak ?? -Infinity)>=13 && random(slot,97)>.68;
    action=!dogBreak ? 'draw' : pantry.treats>0 && state.ricky.fullness<75 && random(slot,98)>.38 ? 'treat' : 'pet';
  }
  else action='study';

  // A finished sleep (night or nap) restores both of them once, and never twice for the same night.
  const when = slot * 600000;
  if (action === 'sleep' && !asleep) {
    state.sleepNight = night ? (sleepNightId(when) ?? `night:${slot}`) : `nap:${slot}`;
  } else if (asleep && action !== 'sleep') {
    const key = base.sleepNight ?? sleepNightId(when) ?? `nap:${base.slot ?? slot}`;
    if (state.sleepResetNight !== key) {
      restoreNeeds(state);
      state.sleepResetNight = key;
    }
    state.sleepNight = null;
  }
  const experience=free ?? actions[action];
  // The café is his default place to read, even when the topic comes from somewhere else.
  const cafe=!experience && (random(slot,64)<.73 || base.experience?.action!=='study');
  let location=experience?.location ?? (cafe ? 'relay' : venues[interest]);
  // His own buildings: he usually reads in the one he built for the subject, and now and then wanders over to one just
  // because he built it, picking up that building's subject while he's there.
  let place=null;
  if (action==='study' && !selfDirected && built.length) {
    const own=built.filter(item=>item.area===interest);
    const proud=random(slot,84)<.15 ? built[Math.floor(random(slot,85)*built.length)] : null;
    const chosenPlace=own.length && random(slot,83)<.6 ? own[Math.floor(random(slot,86)*own.length)] : proud;
    if (chosenPlace) {
      place=chosenPlace;
      location=chosenPlace.id;
      if (chosenPlace.area && selectable.includes(chosenPlace.area)) interest=chosenPlace.area;
    }
  }
  if (action==='study' && interest===base.nextFocus) state.nextFocus=null;
  if (free) interest=free.interest;
  else if (experience) interest=({water:'networks',shop:'cooking',feed:'nature',sleep:'networks',soup:'cooking',burger:'cooking',beer:'music',coffee:'coffee',row:'nature',pet:'nature',treat:'nature',draw:'oddities'})[action];
  else state.recentInterests=[interest,...recent].slice(0,5);
  const want=free?.activity ?? experience?.name ?? `Look into ${names[interest]}`;
  const activity=free?.activity ?? experience?.name ?? (place ? `Looking into ${names[interest]} at ${place.name}` : `Looking into ${names[interest]}`);
  return { state, location, interest, action, want, activity, place:place?.name ?? null, free, autonomous, built };
}

export function remember(plan, evidence, session) {
  const {state,action,interest,activity,free}=plan;
  const effect=actions[action];
  if(action==='row') state.lastRow=state.slot;
  if(action==='pet' || action==='treat') state.lastDogBreak=state.slot;
  for (const [need,delta] of Object.entries(effect?.change ?? {})) state[need]=cap(state[need]+delta);
  if (state.ricky) for (const [need,delta] of Object.entries(effect?.ricky ?? {})) state.ricky[need]=cap(state.ricky[need]+delta);
  if (state.pantry) for (const [item,delta] of Object.entries(effect?.pantry ?? {})) {
    state.pantry[item]=Math.max(0,Math.min(limits[item],state.pantry[item]+delta));
  }
  const prior=state.beliefs[interest];
  const fresh=evidence && evidence.observation!==prior?.point;
  const challengedBias=interest==='baking' || interest==='motivation';
  const detail=evidence?.observation.match(/\b(chemistry|chemical|ferment|heat|memory|context|psychology|community|culture|precision|experiment|evidence)\w*/i);
  const surprise=challengedBias && fresh && (detail || random(state.slot,22)>.63);
  const engaged=action==='study' && fresh ? (evidence.fixture ? 1 : 2) : (action==='beer' || action==='coffee' || action==='soup' ? 1 : 0);
  state.interests[interest]=Math.max(-10,Math.min(30,state.interests[interest]+engaged+(surprise?2:0)));
  if (fresh) {
    state.beliefs[interest]={
      point:evidence.observation.slice(0,280), source:evidence.source,
      url:evidence.url, notes:Math.min(999,(prior?.notes??0)+1)
    };
  }
  if (action==='study') {
    state.skepticism=cap(state.skepticism+(surprise?-3:random(state.slot,30)>.66?1:0));
  }
  const hasEvidence=!!evidence?.observation;
  const interpretations={
    networks:'I care more about who can keep a network running than how fast its hardware is on paper.',
    science:'A city-wide average can hide what it feels like on one block. I’d compare the shaded side with the sunny side.',
    cooking:'I want to change one thing in a dish at a time and taste the difference instead of repeating what chefs say.',
    music:'The room and the people are part of the sound. A technically clean recording can miss what made the set work.',
    coffee:'I’ll change one variable in the brew and see if I can pick out the difference without being told which cup is which.',
    baking:'I still don’t need a cute caption. The timing, chemistry, and failure rate make baking more interesting than I expected.',
    motivation:'I’m still allergic to motivational posters. I’m curious about when advice gives people more agency and when it’s just noise.',
    history:'Most of history is somebody’s ordinary Tuesday that happened to get written down. I want the odd detail the textbook dropped.',
    nature:'Nature keeps solving problems nobody asked it to. I’d rather watch one animal properly than skim ten summaries.',
    places:'A place is mostly its small habits: what’s cheap, what’s open late, who sits where. I want to know what an ordinary day there feels like.',
    sport:'I care less about who won than why people keep turning up in the rain to watch.',
    tech:'Every gadget is a pile of old ideas that finally got cheap. I like finding the boring idea underneath.',
    oddities:'Some facts are just strange, and that’s reason enough. I’ll save this one for when the pub goes quiet.',
    art:'Somebody looked at a blank wall and saw something else. I want to see how they got there, then have a go myself.',
    people:'Everyone remarkable started out as someone a bit lost. I like the bits the biography skips.',
    language:'Words are tiny machines that nobody designed on purpose. I’m starting a collection.',
    popculture:'Plenty of what people love is daft, and that’s exactly why it’s worth taking seriously.'
  };
  if (plan.free) state.view=plan.free.thought;
  else if (effect) state.view=effect.flavor;
  else if (hasEvidence && (surprise || (session?.findings.length ?? 0)>1)) {
    state.view=interpretations[interest];
  } else if (hasEvidence) {
    state.view='I’m filing this under ' + names[interest] + '. ' + interpretations[interest];
  } else state.view='Still curious about ' + names[interest] + '. I need a better source before I decide what I think.';
  const top=Object.entries(state.interests).filter(([key])=>!retired.has(key)).sort((a,b)=>b[1]-a[1]);
  const dog=state.ricky, pantry=state.pantry;
  state.want=action==='sleep' ? 'Sleep. Then breakfast for me and ' + pet.name + '.' :
    state.energy<thresholds.sleep ? 'Get home and sleep.' :
    state.hydration<37 ? 'Find a glass of water.' :
    dog && rickyHungry(dog) ? (pantry?.dogFood>0 ? `Get ${pet.name} fed.` : `Pick up kibble for ${pet.name}.`) :
    state.fullness<41 ? 'Get something to eat.' :
    pantry && pantry.dogFood<=1 ? `Grab more kibble for ${pet.name}.` : `See where ${names[top[0][0]]} leads next.`;
  state.experience={action,interest,activity,...(free?.directed ? {directed:true} : {}),...(free?.site ? {site:free.site} : {}),...(free?.thought && ['draw','compose','make'].includes(action) ? {intent:free.thought} : {}),...(plan.place ? {place:plan.place} : {})};
  state.session=session ? {
    ...session,
    view:effect ? interpretations[interest] : state.view,
    interestDelta:engaged+(surprise?2:0)
  } : null;
  return state;
}

export async function residentMemory(db, beforeSlot, { initialize = false } = {}) {
  try {
    const query=beforeSlot===undefined
      ? db.prepare('SELECT m.state,t.location FROM resident_memory m LEFT JOIN ticks t USING(slot) ORDER BY m.slot DESC LIMIT 1')
      : db.prepare('SELECT m.state,t.location FROM resident_memory m LEFT JOIN ticks t USING(slot) WHERE m.slot < ? ORDER BY m.slot DESC LIMIT 1').bind(beforeSlot);
    const row=await query.first();
    return row ? {...JSON.parse(row.state),location:row.location} : null;
  } catch (error) {
    if (!/no such table: (?:main\.)?resident_memory/i.test(error?.message ?? '')) throw error;
    if (initialize) await db.prepare(schema).run();
    return null;
  }
}

export function publicResident(state, world=null) {
  if (!state) return null;
  const interests=Object.entries(state.interests).filter(([key])=>!retired.has(key)).sort((a,b)=>b[1]-a[1]);
  return {
    hydration:state.hydration, fullness:state.fullness, energy:state.energy,
    buzz:state.buzz, visits:state.visits, view:state.view, want:state.want, disposition:disposition(state),
    ricky:{...beginning.ricky,...state.ricky}, pantry:{...beginning.pantry,...state.pantry}, asleep:state.experience?.action==='sleep',
    interests:interests.map(([key,score])=>({name:names[key],score,evidence:state.beliefs?.[key] ?? null})),
    experience:state.experience,
    journey:state.journey ?? {from:state.location ?? world?.location,slot:state.slot ?? world?.slot},
    life:publicLife(restoredLife(state,state.slot ?? world?.slot ?? 0,state.location ?? world?.location))
  };
}

export async function recentSessions(db, slots) {
  if (!slots.length) return new Map();
  try {
    const markers = slots.map(() => '?').join(',');
    const rows = await db.prepare('SELECT slot, state FROM resident_memory WHERE slot IN ('+markers+')')
      .bind(...slots).all();
    return new Map(rows.results.flatMap(row => {
      const session = JSON.parse(row.state).session;
      return session ? [[row.slot,session]] : [];
    }));
  } catch (error) {
    if (!/no such table: (?:main\.)?resident_memory/i.test(error?.message ?? '')) throw error;
    return new Map();
  }
}

// Feeds and treats visitors give Ricky between ticks. slot stays NULL until a tick has applied them.
const feedSchema = `CREATE TABLE IF NOT EXISTS ricky_feeds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('feed','treat')),
  visitor TEXT NOT NULL,
  utc_day TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  slot INTEGER
)`;
const missingFeeds = error => /no such table: (?:main\.)?ricky_feeds/i.test(error?.message ?? '');

export async function pendingFeeds(db, { create = false } = {}) {
  try {
    const rows = await db.prepare('SELECT kind, COUNT(*) AS n, MAX(id) AS last FROM ricky_feeds WHERE slot IS NULL GROUP BY kind').all();
    const feeds = { feed: 0, treat: 0, last: 0 };
    for (const row of rows.results) { feeds[row.kind] = row.n; feeds.last = Math.max(feeds.last, row.last); }
    return feeds;
  } catch (error) {
    if (!missingFeeds(error)) throw error;
    if (create) await db.prepare(feedSchema).run();
    return { feed: 0, treat: 0, last: 0 };
  }
}
export const claimFeeds = (db, slot, last) =>
  db.prepare('UPDATE ricky_feeds SET slot = ? WHERE slot IS NULL AND id <= ?').bind(slot, last);

// What visitors see: Rocky's stock and Ricky's hunger, with feeds not yet applied by a tick taken into account.
export function liveRicky(state, feeds) {
  const preview = applyVisitorFeeds({ ricky:{...beginning.ricky,...state?.ricky}, pantry:{...beginning.pantry,...state?.pantry} }, feeds);
  return { ...preview, asleep: state?.experience?.action === 'sleep' };
}

export async function visitorFeed(db, kind, visitor, day) {
  if (!['feed','treat'].includes(kind)) return { ok: false, reason: 'invalid' };
  const state = await residentMemory(db);
  const feeds = await pendingFeeds(db, { create: true });
  const live = liveRicky(state, feeds);
  const out = reason => ({ ok: false, reason, ...live });
  if (live.asleep) return out('asleep');
  if (kind === 'feed' && live.pantry.dogFood < 1) return out('empty');
  if (kind === 'treat' && live.pantry.treats < 1) return out('empty');
  if (kind === 'feed' && live.ricky.fullness >= 88) return out('full');
  const row = await db.prepare(`
    INSERT INTO ricky_feeds (kind, visitor, utc_day)
    SELECT ?, ?, ? WHERE (SELECT COUNT(*) FROM ricky_feeds WHERE utc_day = ? AND visitor = ?) < 10
    RETURNING id`).bind(kind, visitor, day, day, visitor).first();
  if (!row) return out('limit');
  return { ok: true, ...liveRicky(state, { ...feeds, [kind]: feeds[kind] + 1 }) };
}
