const schema = `CREATE TABLE IF NOT EXISTS resident_memory (
  slot INTEGER PRIMARY KEY REFERENCES ticks(slot),
  state TEXT NOT NULL
)`;

export const beginning = {
  hydration: 78, fullness: 74, energy: 80, buzz: 0, visits: 0,
  skepticism: 66, interests: { networks: 4, science: 2, cooking: 1, music: 5, coffee: 3, baking: -4, motivation: -5 },
  beliefs: {}, experience: null, view: 'I like finding out how things work. Spare me the inspirational poster, though.',
  want: 'Something worth being curious about.'
};

const venues = { networks:'relay', science:'university', cooking:'kitchen', music:'pub', coffee:'diner', baking:'kitchen', motivation:'university' };
const names = {
  networks:'networks', science:'city science', cooking:'food science', music:'music and nightlife',
  coffee:'coffee', baking:'baking', motivation:'motivational culture'
};
export const interestsLabel = key => names[key] ?? key;
const cap = value => Math.round(Math.min(100,Math.max(0,value)));
const random = (slot, salt) => (Math.imul((slot ^ (salt*104729)) >>> 0, 2654435761) >>> 0) / 4294967296;

export function disposition(state) {
  if (state.buzz >= 42) return 'Loose, talkative, a little reckless with jokes.';
  if (state.buzz >= 18) return 'Warm and irreverent, less guarded than usual.';
  if (state.energy < 34) return 'Tired, terse, dry.';
  if (state.hydration < 31 || state.fullness < 27) return 'Restless and blunt.';
  return state.skepticism > 65 ? 'Curious, sharp, and suspicious of hype.' : 'Dry humor, curious, and open to being surprised.';
}

const actions = {
  water: { location:'relay', name:'Drinking water', change:{hydration:52,energy:2}, flavor:'Plain water. Actual relief, zero branding.' },
  soup: { location:'kitchen', name:'Eating noodle soup', change:{fullness:48,hydration:15,energy:-3}, flavor:'Hot broth turns out to be a decent plan when I feel wrecked.' },
  burger: { location:'diner', name:'Eating a double burger and fries', change:{fullness:65,hydration:-8,energy:-17}, flavor:'The burger was great. The food coma is less impressive.' },
  beer: { location:'pub', name:'Having a beer', change:{hydration:-10,fullness:7,energy:-13,buzz:38}, flavor:'One beer in and everyone’s stories sound a little better, including mine.' },
  coffee: { location:'diner', name:'Drinking a coffee', change:{hydration:4,fullness:3,energy:18}, flavor:'Good coffee. Still no substitute for an actual rest.' },
  rest: { location:'relay', name:'Taking a quiet break', change:{energy:53}, flavor:'Doing nothing for a few minutes is underrated. I might even have a coherent thought now.' }
};

export function planResident(previous, slot) {
  const base=previous ?? beginning;
  const elapsed=previous ? Math.min(12,Math.max(1,slot-previous.slot)) : 1;
  const state={
    ...base, slot, visits:base.visits+1, interests:{...base.interests}, beliefs:{...base.beliefs},
    hydration:cap(base.hydration-5*elapsed), fullness:cap(base.fullness-4*elapsed),
    energy:cap(base.energy-2.5*elapsed), buzz:cap(base.buzz-8*elapsed)
  };
  const tastes=Object.entries(state.interests);
  let interest=tastes.reduce((best,[key,score],i)=>{
    const preference=score*.045+random(slot,i+1)*1.22-(key===base.experience?.interest ? .62 : 0)+(key===base.nextFocus ? .56 : 0);
    return preference>best[1] ? [key,preference] : best;
  },['networks',-Infinity])[0];
  if(slot%7===0) interest=random(slot,81)>.5 ? 'baking' : 'motivation';
  const chosen = random(slot,39);
  let action;
  if (state.hydration < 33) action='water';
  else if (state.fullness < 38) {
    const curiosity=Math.max(-.23,Math.min(.23,(state.interests.cooking-state.interests.coffee)*.017));
    action=chosen>.44+curiosity ? 'burger' : 'soup';
  } else if (state.energy < 31) action='rest';
  else if (state.energy < 58 && chosen>.68) action='coffee';
  else if (state.buzz < 21 && state.energy>48 && state.hydration>53 && chosen>.78-Math.min(.16,state.interests.music*.008)) action='beer';
  else action='study';

  const experience=actions[action];
  // The café is his default place to read, even when the topic comes from somewhere else.
  const cafe=!experience && (random(slot,64)<.73 || base.experience?.action!=='study');
  const location=experience?.location ?? (cafe ? 'relay' : venues[interest]);
  if (action==='study' && interest===base.nextFocus) state.nextFocus=null;
  if (experience) interest=({water:'networks',soup:'cooking',burger:'cooking',beer:'music',coffee:'coffee',rest:'networks'})[action];
  const want=experience?.name ?? `Look into ${names[interest]}`;
  return { state, location, interest, action, want, activity:experience?.name ?? `Looking into ${names[interest]}` };
}

export function remember(plan, evidence, session) {
  const {state,action,interest,activity}=plan;
  const effect=actions[action];
  for (const [need,delta] of Object.entries(effect?.change ?? {})) state[need]=cap(state[need]+delta);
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
    motivation:'I’m still allergic to motivational posters. I’m curious about when advice gives people more agency and when it’s just noise.'
  };
  if (effect) state.view=effect.flavor;
  else if (hasEvidence && (surprise || (session?.findings.length ?? 0)>1)) {
    state.view=interpretations[interest];
  } else if (hasEvidence) {
    state.view='I’m filing this under ' + names[interest] + '. ' + interpretations[interest];
  } else state.view='Still curious about ' + names[interest] + '. I need a better source before I decide what I think.';
  const top=Object.entries(state.interests).sort((a,b)=>b[1]-a[1]);
  state.want=state.hydration<37 ? 'Find a glass of water.' : state.fullness<41 ? 'Get something to eat.' :
    state.energy<35 ? 'Find somewhere quiet to rest.' : `See where ${names[top[0][0]]} leads next.`;
  state.experience={action,interest,activity};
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
      ? db.prepare('SELECT state FROM resident_memory ORDER BY slot DESC LIMIT 1')
      : db.prepare('SELECT state FROM resident_memory WHERE slot < ? ORDER BY slot DESC LIMIT 1').bind(beforeSlot);
    const row=await query.first();
    return row ? JSON.parse(row.state) : null;
  } catch (error) {
    if (!/no such table: (?:main\.)?resident_memory/i.test(error?.message ?? '')) throw error;
    if (initialize) await db.prepare(schema).run();
    return null;
  }
}

export function publicResident(state) {
  if (!state) return null;
  const interests=Object.entries(state.interests).sort((a,b)=>b[1]-a[1]);
  return {
    hydration:state.hydration, fullness:state.fullness, energy:state.energy,
    buzz:state.buzz, visits:state.visits, view:state.view, want:state.want, disposition:disposition(state),
    interests:interests.map(([key,score])=>({name:names[key],score,evidence:state.beliefs?.[key] ?? null})),
    experience:state.experience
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
