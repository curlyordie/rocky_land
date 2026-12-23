import { publicProjects } from './lifework.js';
import { publicFieldwork } from './fieldwork.js';
import { publicPractice } from './practice.js';
import { gardenApplication, intentionOptions, publicIntentions } from './intentions.js';
import { archaeologyAt, artefactChat, artefactOption, checkLake, digStop, rememberArtefact } from './artefacts.js';
import { freeBuildOption } from './free-build.js';
import { weatherAt } from '../src/sky-clock.js';
import { companionOuting, companionThreadChat, companionThreadLifetime, finishCompanionOuting, rememberCompanionChat } from './companion-threads.js';
import { recordVenueVisit, venueOptions } from './venue-visits.js';
import { celebrations, seasonAt } from '../src/seasons.js';
import { updateWish, wishOptions } from './wishlist.js';
import { cafeChatVisit, cafeChatWeight, cafeDiscoveryVisit, cafeFlyerVisit, cafeFlyerWeight, discoverCafeChat, noticeCafeFlyer, recordCafeChat } from './cafe-chat.js';
import { noticeWeather } from './weather-memory.js';
import { discoverWardEditing, finishWardCraft, wardCraftOptions } from './ward-craft.js';
import { pressingNeeds } from '../src/status.js';
import { cottagePlaces, landmarks, pet, placeOf } from '../src/world-config.js';
import { gardenPlots, dogStops, WORLD_SLOT_MS } from '../src/life-world.js';

export const usesAutonomy = env => env.LIFE_MODE !== 'legacy';
export const lifeImpulses=['study','quiet','talkDog','draw','garden','walkDog','diary','row','make','practice','compose','lookout'];
export const creatorTraits = Object.freeze({ curiosity: 61, creativity: 34, empathy: 39, outdoors: 28, independence: 46 });
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export function roll(slot, salt) {
  let v = Math.imul(slot ^ Math.imul(salt, 0x9e3779b9), 0x85ebca6b);
  v = Math.imul(v ^ v >>> 13, 0xc2b2ae35);
  return ((v ^ v >>> 16) >>> 0) / 4294967296;
}
const pick = (items, slot, salt) => items[Math.floor(roll(slot,salt)*items.length)];

// Each reply belongs to Ricky. He can engage with what Rocky brought up, disagree, or bring his own day into it.
export function composeChat(resident, slot, location = null) {
  const life = resident.life ?? {};
  const mood = life.mood?.kind ?? 'Settled';
  const needs = pressingNeeds(resident);
  const lesson = life.lesson;
  const topic = life.favorite?.title ?? null;
  const discovery = life.dog?.learned?.at(-1);
  const rickyResult = life.dog?.completed?.[0]?.result;
  const discoveryPlace = landmarks[discovery?.location]?.name;
  const place = landmarks[location]?.name ?? null;
  const subjects = [
    ['company', 'Ricky, fancy staying here a minute?', 'A minute, sure. Then I’m picking where we go.', 'Deal. You lead.'],
    ['company', 'What are you in the mood for, Ricky?', 'A walk where I can stop when I feel like it.', 'I can wait if you find something worth stopping for.'],
    ['company', 'Did you find anywhere worth going today?', rickyResult ?? (discoveryPlace ? `I’d go back to ${discoveryPlace}. I noticed something there you walked straight past.` : 'I want to see what the ward looks like when everybody else has gone home.'), 'Show me next time. I’ll pay attention.']
  ];
  const tried = life.pursuits?.[0];
  const opinion = life.opinions?.[0];
  if (tried && slot-tried.at<144) subjects.push(['experience',
    `I went to see for myself. ${tried.result}`,
    'You sound surprised it didn’t go the way it did in your head.', 'I am. Annoyingly.']);
  if (opinion && slot-opinion.at<144) subjects.push(['opinion',
    opinion.text, 'Is that what you think, or what you wanted to think before you started?',
    opinion.stance==='doubt' ? 'Bit of both. Doesn’t make it wrong.' : 'Give me a minute. I’d like those to be the same thing.']);
  if (topic) subjects.push(['fascination', `Ricky, what do you make of ${topic}?`, 'Tell me the weird bit first. That’s usually the one you left out.', 'All right. Here’s where it gets good.']);
  if (lesson?.summary && slot - lesson.at < 18) subjects.push(['lesson', `Hear me out. ${lesson.summary}`,
    'Hang on. What made you believe that?', 'Good question. I should check before I get attached to it.']);
  if (life.bond?.talks >= 2) subjects.push(['company', 'You know you can tell me to shut up when I get carried away, yeah?',
    'I know. You’re finally getting better at hearing it.', 'Fair. Your turn.']);
  if (['Sad', 'Uneasy'].includes(mood)) subjects.push(['mood', 'Can I walk with you, Ricky? My head’s loud today.',
    'Yeah. We can leave the talking for later.', 'That sounds good.']);
  const aboutWater = needs.rocky?.kind === 'water';
  const find=!aboutWater && artefactChat(life);
  if(find) return {...find,mood,place};
  const thread=!aboutWater && companionThreadChat(life,slot,roll);
  if (thread) return {...thread,mood,place};
  const [kind, rocky, ricky, after] = aboutWater
    ? ['need', 'Ricky, I’m parched. Coming to get water?', 'Go ahead. I’m staying here a little longer.', 'See you in a bit, then.']
    : pick(subjects.filter(([, line]) => line !== life.exchange?.rocky), slot, 321);
  return { kind, topic: kind === 'fascination' ? topic : kind === 'lesson' ? lesson.topic : null, mood, place,
    lines: [{ who: 'rocky', text: rocky }, { who: 'ricky', text: ricky }, { who: 'rocky', text: after }] };
}

export function lifeState(previous, slot) {
  const memory = previous?.life;
  const elapsed = Math.max(1,slot-(previous?.slot ?? slot));
  const felt = memory?.mood;
  const strength = Math.max(0,(felt?.strength ?? 0)-elapsed*7);
  return {
    fieldwork:memory?.fieldwork ?? null, fieldNotes:memory?.fieldNotes ?? [], fieldworkHistory:memory?.fieldworkHistory ?? [],
    lastShelterUse:memory?.lastShelterUse, fieldworkReuse:memory?.fieldworkReuse, lastFieldShare:memory?.lastFieldShare,
    practice:memory?.practice ?? [], insights:memory?.insights ?? [], insightsRestored:memory?.insightsRestored, mind:memory?.mind,
    mood: strength ? {...felt,strength} : {kind:'Settled',strength:0,reason:'Had a moment to settle.',at:slot},
    traits:{...creatorTraits,...memory?.traits}, habits:{...memory?.habits}, journal:memory?.journal ?? [],
    impulse:memory?.impulse ?? null, idea:memory?.idea ?? null, encounter:memory?.encounter ?? null,
    free:memory?.free ?? [], intentions:memory?.intentions ?? [], direction:memory?.direction ?? null, personalProjects:memory?.personalProjects ?? [], projectMomentum:memory?.projectMomentum, directionHistory:memory?.directionHistory ?? [], lastDirection:memory?.lastDirection, lastDirectionAttempt:memory?.lastDirectionAttempt,lastPlanningProvider:memory?.lastPlanningProvider,lastVisualStudy:memory?.lastVisualStudy,lastVisualReference:memory?.lastVisualReference, lastIntention:memory?.lastIntention, lastWorkshop:memory?.lastWorkshop, favorite:memory?.favorite ?? null, ward:memory?.ward ?? null, wishlist:memory?.wishlist ? {...memory.wishlist} : null, cafeChat:memory?.cafeChat ?? null, rockBookSeenAt:memory?.rockBookSeenAt, fetchObservedAt:memory?.fetchObservedAt, garden:memory?.garden ?? [],
    bond:memory?.bond ?? {talks:0}, thought:memory?.thought ?? null, exchange:memory?.exchange ?? null, dog:memory?.dog ?? null,
    asides:memory?.asides ?? [], recentAsides:memory?.recentAsides ?? memory?.asides?.map(aside=>aside.text) ?? [],
    turningPoints:memory?.turningPoints ?? [], pursuits:memory?.pursuits ?? [], lastDive:memory?.lastDive, lastVoice:memory?.lastVoice, lastDiary:memory?.lastDiary,
    artefacts:{...memory?.artefacts}, fieldBuilds:memory?.fieldBuilds ?? [], lastFieldBuild:memory?.lastFieldBuild,
    companionThreads:(memory?.companionThreads ?? []).filter(item=>slot-item.at<companionThreadLifetime), venueVisits:memory?.venueVisits ?? [], paintings:memory?.paintings ?? [], artMemories:memory?.artMemories ?? [], opinions:memory?.opinions ?? [],
    seasonNotices:memory?.seasonNotices ?? [], weather:memory?.weather ?? null, lastLearn:memory?.lastLearn, lastSourcedStudy:memory?.lastSourcedStudy, lastStudyAttempt:memory?.lastStudyAttempt, studyGapStarted:memory?.studyGapStarted, lesson:memory?.lesson ?? null, learnNudges:memory?.learnNudges ?? null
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
  stargazing:['lookout','lookout','Watching the sky from the lookout', 'I stayed on the bench long enough to see which lights actually moved. Ricky was more interested in the grass.'],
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

// Sunset over the town (Dubai evening, roughly 16:00–19:00 local).
const sunsetHour = slot => { const h=new Date(slot*WORLD_SLOT_MS).getUTCHours(); return h>=12 && h<15; };
const option = (action, location, interest, activity, thought) => ({action,location,interest,activity,thought});
const quiet = option('quiet','garden','nature','Taking a breather at Mercury Lake','I sat with it for a while. The lake helped.');
const together = option('talkDog','garden','nature',`Talking with ${pet.name}`,'Good to have a friend here.');
const bench = option('make','home','tech','Making something in the workshop','I kept coming back to the same idea. I wanted to make something out of it.');
const journal = option('diary','home','art','Writing in the diary','I wanted to put the day down while I could still remember how it felt.');
const gardening = option('garden','garden','nature','Working in the lakeside garden','I wanted to leave the waterfront a little more alive.');
const lookout = option('lookout','lookout','nature','Sitting at the lookout','I climbed up to the bench and let the whole town sit still for a minute.');
const draw = option('draw','wall','art','Drawing at Rocky’s Chalk Wall','I could see the composition better once I started moving the chalk.');
// A learning session: he picks the question and the place himself once the tick knows his notebook (worker/learning.js).
const learn = {...option('study','university','science','Learning something new','I had a question I wanted answered.'),learn:true};
export const learnWeight = (life, slot) => {
  const gap=slot-(life.lastLearn ?? -Infinity);
  return gap<3 ? 0 : 4.4+life.traits.curiosity/38+Math.min(3,Math.max(0,gap-6)*.23)+
    (life.lesson?.next ? .75 : 0)+(life.mood.kind==='Curious' ? .65 : 0);
};

const pursuits = {
  history: ['lookout','lookout','Looking for the ward’s older corners','The skyline makes the whole place look like it went up at once. From the bench I can pick out which bits the newer streets had to bend around.'],
  places: ['walkDog','garden','Looking at the ward from the back paths','From the back path the lake does more for getting around than half the signs. I’d start there if I were showing someone the ward.'],
  nature: ['quiet','garden','Watching the lakeside at water level','I sat low enough to see the reeds move before I felt the wind. I usually walk straight past that.'],
  music: ['quiet','pub','Listening for what gets lost in a recording','I stayed for the gaps between songs. All the little changes in volume were half the point.'],
  art: ['lookout','lookout','Studying the city’s silhouettes','I let the skyline go dark before I looked for detail. The shapes that still read are the ones I want to remember.'],
  coffee: ['coffee','relay','Paying attention to how the coffee tastes','I let the cup cool. The first sip just tasted hot. The later one actually gave me something to think about.'],
  tech: ['quiet','relay','Listening to the café’s old equipment','I could tell which fans were on without looking at the machines. I like a machine that gives you a clue when something’s about to go wrong.'],
  science: ['row','lake','Comparing the ripples with and without the oars','I gave the water one stroke and waited. The ripples coming off the shore were still there when mine had gone.']
};

export function chooseFreeLife(state, profile, built=[]) {
  const life=state.life, slot=state.slot;
  const mood=life.mood.kind;
  const last=life.free;
  const key=item=>item?.learn ? 'learn' : item?.action ?? 'study';
  const weight=(action,value)=>value*(last[0]===action ? .16 : last.includes(action) ? .66 : 1)*
    (life.impulse?.action===action && slot-life.impulse.at<8 ? 1+life.traits.independence/55 : 1);
  const stewardship=Math.min(1.2,(life.garden ?? []).filter(item=>item.source).length*.35);
  const crafts=wardCraftOptions(life,slot,roll);
  const reserved=[life.wishlist?.active,...(life.wishlist?.sketches ?? []),
    ...(life.wishlist?.archive ?? []).filter(item=>item.status==='declined')].filter(Boolean);
  const houses=[...cottagePlaces,...built];
  const room=pick(houses,slot,751);
  const onRepeat=last.slice(0,3).filter(key=>['quiet','lookout','walkDog','study','learn'].includes(key)).length>=2;
  const wandering=onRepeat ? .42 : 1;
  const cafeWeight=cafeChatWeight(life,slot,{company:pressingNeeds(state).rocky?.kind==='company',repetitive:onRepeat});
  const lookInside=cafeDiscoveryVisit(life,slot);
  const candidates=[
    ...intentionOptions(state,onRepeat),
    [option('wishDesk','home','places','Looking through the notebook','I wondered what was on the inside cover.'),
      life.wishlist && life.wishlist.noteReadAt==null ? 1.7 : 0],
    ...wishOptions(life,slot,roll,crafts),
    [option('quiet',room.id,'places',`Looking around ${room.name}`,'I wanted to see what it was like inside.'),.62],
    [null, last.slice(0,2).includes('study') ? 0 : 1.4+life.traits.curiosity/100],
    // Learning is the core of his day: several sessions, spaced at least half an hour apart.
    [learn, learnWeight(life,slot)],
    [option('watchFetch','playpark','nature','Stopping by the play park','I wanted to sit by the play park for a minute.'),
      life.dog?.familiarity?.playpark ? .7 : 0],
    [cafeChatVisit,cafeWeight],
    [cafeFlyerVisit,cafeFlyerWeight(life,slot)],
    [quiet, (mood==='Sad' ? 3.1 : mood==='Uneasy' ? 2.6 : 1.1)*wandering],
    [together, (mood==='Sad' ? 4 : 1+life.traits.empathy/50) + Math.min(.4,(life.bond?.talks ?? 0)*.05)],
    [draw, 1.1+life.traits.creativity/80],
    // The bench on the hill: best around sunset, and where he goes when something is weighing on him.
    [lookout, wandering*(mood==='Sad' || mood==='Uneasy' ? 2.6 : mood==='Settled' ? 1.2 : .7)*(sunsetHour(slot) ? 2.4 : 1)*(state.energy<30 ? .4 : 1)],
    [gardening, (mood==='Happy' || mood==='Motivated' ? 2.7 : 1.1+life.traits.outdoors/100)+stewardship],
    [option('walkDog','garden','nature',`Taking ${pet.name} out for a walk`,'We followed the long path past the water.'), (1+life.traits.outdoors/50)*wandering],
    [journal, life.lastDiary==null ? 3.5 : slot-life.lastDiary>=18 ? 3 : .4],
    [option('row','lake','nature','Rowing on Mercury Lake','Two strokes and the shore went quiet. I stayed out a bit.'), slot-(state.lastRow ?? 0)>12 && state.energy>45 ? (mood==='Happy' ? 3 : 1.2) : 0],
    [option('compose','pub','music','Working out a melody','A few notes came to me on the way here. I wanted to see if they went anywhere.'),
      mood==='Motivated' ? 1.5 : .5+life.traits.creativity/110],
    ...crafts.filter(([plan])=>plan.craft.stage>1 || !reserved.some(item=>item.craft.kind===plan.craft.kind &&
      item.craft.target===plan.craft.target)),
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
  if (slot-(life.pursuits?.[0]?.at ?? -Infinity)>=9) {
    const acted = new Set((life.pursuits ?? []).map(item=>item.opinionAt));
    const lesson=life.lesson;
    const views=[...(life.opinions ?? []).slice(0,4)];
    if (lesson?.area && !views.some(view=>view.at===lesson.at)) views.push({
      interest:lesson.area,title:lesson.topic,text:lesson.summary,url:lesson.url,at:lesson.at
    });
    for (const view of views) {
      if (life.intentions?.some(item=>item.subject===view.title) || acted.has(view.at) || view.stance==='pass' || slot-view.at>=144) continue;
      const application=gardenApplication(view.title, view.text);
      if (application && life.garden.length<gardenPlots.length && !life.garden.some(item=>item.design===application.design)) {
        const pursuit={title:application.title,subject:view.title,reason:view.text,url:view.url,opinionAt:view.at};
        candidates.push([{...option('garden','garden','nature',application.title,application.result),pursuit,application},5]);
        continue;
      }
      const plan = pursuits[view.interest];
      if (!plan) continue;
      const [action,location,activity,thought] = plan;
      if (life.pursuits?.some(item=>item.title===activity && slot-item.at<54)) continue;
      if (action==='row' && (state.energy<=45 || slot-(state.lastRow ?? 0)<=12)) continue;
      const pursuit={title:activity,subject:view.title,reason:view.text,url:view.url,opinionAt:view.at};
      candidates.push([{...option(action,location,view.interest,activity,thought),pursuit},
        view.stance==='try' ? 3.2 : 1.7]);
    }
  }
  const weights=candidates.map(([item,value])=>{
    const view=life.opinions?.find(opinion=>opinion.interest===item?.interest && slot-opinion.at<96);
    const stance=(view ?? life.turningPoints?.find(point=>point.interest===item?.interest))?.stance;
    const influence=stance==='try' ? 1.35 : stance==='pass' ? .78 : 1;
    return [item,weight(key(item),value*influence)];
  });
  let needle=roll(slot,201)*weights.reduce((sum,[,value])=>sum+value,0);
  for(const [item,value] of weights) {
    needle-=value;
    if(needle<0) {
      if (item?.intention) return item;
      if (['quiet','lookout','draw'].includes(item?.action) && !item.pursuit && roll(slot,819)<.52) {
        const followUp=artefactOption(life,slot,roll) ?? companionOuting(life,slot,roll);
        if(followUp) return followUp;
      }
      if (['garden','quiet','lookout'].includes(item?.action) && !item.pursuit && !item.application &&
          roll(slot,854)<(item.action==='garden' ? .48 : .19)) {
        const construction=freeBuildOption(state,built,roll);
        if(construction) return construction;
      }
      if (lookInside && ['quiet','lookout'].includes(item?.action) && !item.pursuit && roll(slot,825)<.54) return lookInside;
      if (item?.action==='quiet' && !item.pursuit && roll(slot,833)<.37 &&
          weatherAt((slot-18)*WORLD_SLOT_MS).kind==='fog' && weatherAt(slot*WORLD_SLOT_MS).kind==='clear') {
        return option('lookout','lookout','nature','Looking at the lake after the fog','The sky cleared. I want to see how much of the far bank I can make out.');
      }
      // A low-key outing can turn into a stop at an exhibit or terminal.
      if (['quiet','lookout'].includes(item?.action) && !item.pursuit && roll(slot,804)<.48) {
        const visits=venueOptions(state,roll);
        let preference=roll(slot,805)*visits.reduce((total,[,score])=>total+score,0);
        const stop=visits.find(([,score])=>(preference-=score)<0);
        if (stop) return stop[0];
      }
      return item;
    }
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
    ['Sad', /\b(died|deaths?|mourning|famine|tragedy|massacre|disaster|extinct(?:ion)?|bereavement|destroyed)\b/i,58],
    ['Uneasy', /\b(danger|collapse|crisis|threat|failure|catastrophe|unresolved|dangerous)\b/i,48],
    ['Motivated', /\b(invent\w*|design\w*|build\w*|creativ\w*|restor\w*|experiment\w*|discover\w*|technique\w*)\b/i,56],
    ['Happy', /\b(celebrat\w*|friendship|reunited|recov\w*|playful|improv\w*|protect\w*|success\w*|festival)\b/i,50]
  ];
  const matched=reactions.find(([,rule])=>rule.test(text));
  const interested=state.interests[interest]>=8;
  const [kind,,strength]=matched ?? (interested && roll(state.slot,216)>.45 ? ['Motivated',null,43] : ['Curious',null,29]);
  return {kind,strength,title};
}

function researchOpinion(state,interest,finding,feel,voice) {
  const evidence=(feel.title+' '+finding.observation).toLowerCase();
  const used=new Set(state.life.opinions.map(item=>item.text));
  const ideas=[
    [/repair|repairing|repairable|maintenance|broken|tinkering/, 'I’m starting to like things I can fix myself. It’s harder to get attached to something sealed shut.', 'try'],
    [/steam|roast|brew|ferment|ingredient|broth/, 'I’d change one thing and taste it again. My tongue doesn’t care how good the theory sounds.', 'try'],
    [/sketch|paint|composition|contrast|pigment|shadow/, 'I could try leaving more of the page alone. I tend to cover the best bit because it looks unfinished.', 'try'],
    [/theremin/, 'Playing with nothing under your hands sounds impossible. I’d like to know how long it takes before you can hit the same note twice.', 'try'],
    [/record|melody|rhythm|tune|guitar|music/, 'It makes me want to play something with a bit of room in it. I keep filling the silence before I hear it.', 'try'],
    [/braille|sensory|sign language/, 'I keep assuming everyone gets the same information from a room. I wonder how much of this one I’d miss if I had to read it by touch.', 'try'],
    [/petra|carved into|rock-cut|ancient city/, 'I got hung up on the stone at first. Then I started wondering where they got their water.', 'curious'],
    [/crispr|gene editing/, 'I want to know how they tell whether a small change caused the whole effect. That’s the part I’d have trouble believing straight away.', 'doubt'],
    [/river|lake|plant|bird|wildlife|ecosystem|species/, 'I want to take Ricky out and pay attention for once. There’s a lot going on at knee height.', 'try'],
    [/founder|profit|price|marketing|productivity|inspirational|advertis/, 'I keep looking for who gets something out of this. The pitch usually leaves that part until last.', 'doubt'],
    [/city|district|road|building|street|architecture|island/, 'Now I want to look at the ward from the back streets. You get a different idea of who a place was built for.', 'try']
  ];
  const matched=ideas.find(([pattern,text])=>pattern.test(evidence) && !used.has(text));
  const angle={
    history:'I want to know who kept the record. That changes whose version I’m hearing.',
    science:'I want to know where the result stops holding up. That would tell me more than another clean example.',
    language:'I’m checking what happens when ordinary people use it. The tidy definition only gets me so far.',
    places:'I’d look at where people actually spend time there. The landmark can wait.',
    art:'I’d like to see what someone tried before the piece worked. The finished version makes it look too easy.',
    coffee:'I’d try it once and compare the taste. The fancy kit can wait.',
    nature:'I’d watch for a while before trusting the neat explanation. Most things I see by the lake take a minute to show themselves.',
    tech:'I want to find the cheap version someone built that still works. That’s usually where the clever bit is.',
    music:'I want to hear someone do it live. A clean recording can hide half the work.',
    people:'I’d like to know what they did on an ordinary day. That’s usually the part the profile skips.'
  }[interest];
  const community=finding.mode==='community';
  const ordinary=community ? ['One person’s experience. I like hearing how it actually went for them.',
    'I’d want to see whether the same thing happens for someone else.'] :
    ['The version I had in my head was a bit too tidy. I’m changing my mind on that one.',
      'I’m keeping that in the back of my head. I’d want to see it happen before I started telling anyone how it works.',
      'I thought I was done with this subject. Turns out I’d been paying attention to the wrong bit.'];
  const heavy=feel.kind==='Sad' ? pick(['Damn. I had to put that down for a minute.',
    'I keep coming back to the part about what was lost. I could do with some quiet.'],state.slot,296) : null;
  const model=voice?.thought && !/^(?:(?:it|that)[’']s fascinating|how fascinating|in today[’']s world|what a fascinating|that’s incredibly interesting)/i.test(voice.thought)
    ? voice.thought : null;
  const options=[model,heavy,matched?.[1],angle,pick(ordinary,state.slot,295),...ordinary];
  const response=options.find(text=>text && !used.has(text)) ?? `I’d sit with “${feel.title}” a little longer. ${angle ?? 'There’s something I still want to check for myself.'}`;
  return {interest,title:feel.title,url:finding.url,text:response,stance:voice?.stance ?? matched?.[2] ?? (community ? 'doubt' : 'curious'),at:state.slot};
}

function changeTrait(life, trait, amount) {
  life.traits[trait]=clamp(life.traits[trait]+amount,0,100);
}

const dogFinds={
  playpark:['explore','There’s a box with a round mouth by the rails. I want to see what falls out.'],
  wall:['watch','The wall stays quiet between drawings. Ricky has started looking for a warm patch below it.'],
  garden:['sniff','The planted beds smell different after they’ve been watered. Ricky keeps checking the nearest one.'],
  home:['nap','Ricky found the sheltered side of the house and comes back when the ward gets loud.'],
  relay:['explore','Ricky noticed people gathering by the café door. He’s learned where to stand to watch without getting stepped on.'],
  pub:['watch','Ricky can hear the music through the pub wall. He’s worked out where it sounds quietest.'],
  market:['sniff','The market seems worth a sniff around the crates. Ricky checks it when he’s hungry.'],
  lake:['explore','Ricky has been testing which bits of the shore feel safe under his paws.'],
  university:['play','Ricky found space for a sprint by the university after the front steps clear.'],
  diner:['sniff','Ricky checks the pavement outside the diner for new smells. He now knows which corner to start with.'],
  lookout:['watch','Ricky has claimed the warm stone by the lookout bench. He watches the town like it owes him something.']
};

const rickyProjects = [
  {id:'quiet-music',title:'Find the best place to hear the pub',places:['pub','lookout'],modes:['watch','watch'],
    steps:['Listening to the pub from outside','Comparing how the music carries uphill'],
    result:'I’d stay by the pub for the whole song. Up at the lookout you get the bass and lose everything else.'},
  {id:'lake',title:'Find a quiet spot by the lake',places:['lake','garden'],modes:['watch','nap'],
    steps:['Watching the shore for a sheltered spot','Trying the garden when the shore gets noisy'],
    result:'I’d take the garden when I want quiet. I like the shore better when I’ve got something to think through.'},
  {id:'evening',title:'Find where the ward settles down first',places:['relay','wall'],modes:['watch','watch'],
    steps:['Watching the café entrance','Comparing the chalk wall with the café'],
    result:'I’d go to the chalk wall to sit with someone. The café door’s better if I feel like seeing who turns up.'},
  {id:'sprint',title:'Find a good place to practice short sprints',places:['university','garden'],modes:['play','play'],
    steps:['Trying a sprint by the university','Testing a tighter turn by the garden'],
    result:'I can go faster by the university. I like the garden better anyway. The turn makes me think.'}
];

function chooseDog({slot,action,location,dog,needs,built=[],fieldBuilds=[]}) {
  const from=dog?.stops?.at(-1)?.location ?? dog?.location ?? (action==='sleep' ? 'home' : location);
  const familiarity={...dog?.familiarity};
  const previous=(dog?.stops ?? []).filter(stop=>stop.discovery && slot>dog.slot);
  const learned=[...(dog?.learned ?? [])];
  for(const stop of previous) {
    const count=(familiarity[stop.location] ?? 0)+1;
    familiarity[stop.location]=count;
    if(count===1) learned.push({location:stop.location,mode:stop.mode,text:stop.discovery,slot:dog.slot});
  }
  const lastFetch=slot>dog?.slot ? dog.stops?.find(stop=>stop.mode==='fetch') : null;
  const fetchAttempts=(dog?.fetchAttempts ?? 0)+Number(!!lastFetch);
  // A fetch stop includes several throws and at least one return.
  const broughtBack=!!lastFetch;
  const fetched=dog?.fetched || broughtBack;
  if (broughtBack && !dog.fetched) learned.push({
    location:'playpark',mode:'fetch',slot:dog.slot,text:'I chased it first. Turns out I can carry it back instead of leaving it in the grass.'
  });
  let project=dog?.project ?? null;
  const completed=[...(dog?.completed ?? [])];
  if (project && slot>dog.slot && dog.stops?.some(stop=>stop.projectId===project.id && stop.stage===project.stage)) {
    const definition=rickyProjects.find(item=>item.id===project.id);
    if (!definition) project=null;
    else if (project.stage+1===definition.steps.length) {
      completed.unshift({id:project.id,title:definition.title,result:definition.result,at:slot});
      project=null;
    } else project={...project,stage:project.stage+1};
  }
  const dropped=dog?.stops?.some(stop=>stop.mode==='stash') && slot>dog.slot;
  const cache=dropped ? {at:dog.slot,location:'garden'} : dog?.cache;
  if(dropped && dog.cache?.at!==dog.slot) learned.push({location:'garden',mode:'stash',slot:dog.slot,text:'I left the ball by the garden path. I know where to look next time.'});
  const archaeology=needs ? archaeologyAt(dog,slot,roll,built,fieldBuilds.map(item=>item.point)) : dog?.archaeology;
  const history={archaeology,fetchAttempts,fetched,cache,familiarity,learned:learned.slice(-5),project,completed:completed.slice(0,6)};
  const places=Object.keys(dogStops);
  if(action==='sleep') return {slot,from,...history,stops:[{mode:'sleep',location:'home',at:0}]};
  const waterFamiliarity=(familiarity.lake ?? 0)+(familiarity.garden ?? 0);
  const boatCompanion=action==='row' && roll(slot,210)<.2+Math.min(.45,waterFamiliarity*.04);
  const lookoutCompanion=action==='lookout' && roll(slot,211)<.65;
  const joining=boatCompanion || lookoutCompanion || ['feed','talkDog','walkDog','pet','treat'].includes(action);
  if(!joining && archaeology && (needs?.fullness ?? 0)>45 && (needs?.water ?? 0)>35) {
    const digging=digStop(archaeology,dog,slot,roll,built);
    if(digging) return {slot,from,...history,stops:[digging]};
  }
  if (!joining && broughtBack && slot-(cache?.at ?? -Infinity)>72 && roll(slot,831)<.65) {
    return {slot,from,...history,stops:[{mode:'stash',location:'garden',at:20,activity:'Carrying a ball to the garden'}]};
  }
  if (!joining && (familiarity.playpark ?? 0)>0 && (needs?.fullness ?? 100)>45 &&
      (needs?.water ?? 100)>35 && roll(slot,741)<(action==='watchFetch' ? .52 : .13)) {
    const target=Math.floor(roll(slot,742)*3);
    const returns=roll(slot,743)<Math.min(.78,.36+fetchAttempts*.13);
    return {slot,from,...history,stops:[{mode:'fetch',location:'playpark',at:20,target,returns,
      activity:'Playing fetch with the ball launcher'}]};
  }
  if (!joining && roll(slot,752)<.10) {
    const open=[...Object.entries(landmarks).filter(([,place])=>!place.outdoor && place.enter!==false).map(([id,place])=>({...place,id})),
      ...cottagePlaces,...built].filter(place=>place.id!==from && place.id!==location);
    const place=pick(open,slot,753);
    if(place) return {slot,from,...history,stops:[{mode:'explore',inside:true,location:place.id,at:18,
      activity:`Exploring inside ${place.name}`}]};
  }
  if (!project && slot-(completed[0]?.at ?? -Infinity)>=5 && roll(slot,329)<.55) {
    const candidates=rickyProjects.filter(item=>item.id!==completed[0]?.id);
    const score=item=>roll(slot,330+rickyProjects.indexOf(item))+
      Math.min(.32,item.places.reduce((total,place)=>total+(familiarity[place] ?? 0)*.055,0));
    const definition=candidates.sort((a,b)=>score(b)-score(a))[0];
    project={id:definition.id,title:definition.title,stage:0};
  }
  const projectPlan=rickyProjects.find(item=>item.id===project?.id);
  if (projectPlan && !joining && projectPlan.places[project.stage]!==location) {
    const stage=project.stage;
    return {slot,from,...history,project,stops:[{mode:projectPlan.modes[stage],location:projectPlan.places[stage],
      at:18,projectId:project.id,stage,activity:projectPlan.steps[stage]}]};
  }
  const modes=['sniff','play','watch','explore','nap'];
  const pickPlace=(skip,salt)=>{
    const candidates=places.filter(place=>!skip.includes(place));
    return candidates.sort((a,b)=>{
      const score=place=>roll(slot,salt+places.indexOf(place))*2.5+
        Math.min(.8,(familiarity[place] ?? 0)*.14)+(!familiarity[place] ? .27 : 0)+
        ((needs?.fullness ?? 100)<55 && ['market','diner'].includes(place) ? .6 : 0);
      return score(b)-score(a);
    })[0];
  };
  const first=pickPlace([from,location],304);
  const second=pickPlace([first,location],316);
  const leave=action==='row' ? 282 : action==='lookout' ? 240 : action==='walkDog' ? 220 : action==='talkDog' ? 155 : 84;
  const outing=(where,at,salt,exclude)=>{
    const [habit,discovery]=dogFinds[where];
    const familiar=familiarity[where] ?? 0;
    const mode=habit!==exclude && roll(slot,salt)<.52+Math.min(.24,familiar*.06)
      ? habit : pick(modes.filter(mode=>mode!==exclude),slot,salt+1);
    return {mode,location:where,at,...(mode===habit ? {discovery} : {})};
  };
  const firstChoice=outing(first,joining ? leave : 12+Math.floor(roll(slot,216)*24),213);
  const secondChoice=outing(second,390+Math.floor(roll(slot,218)*45),214,firstChoice.mode);
  return {slot,from,...history,project,stops:[
    ...(joining ? [{mode:'together',location,at:0}] : []),
    firstChoice,secondChoice
  ]};
}

const observations = {
  relay:['That sign makes the windows look colder than they are.','There’s a tiny gap between the hum of the machines and the street outside.','The café feels different once I stop looking at the screen.'],
  garden:['The reeds nearest the path bend before anything else moves.','I like how the water keeps borrowing the color of the signs.','The far side of the lake looks like another district when the lights are on.'],
  lake:['There are two trails behind an oar if you look for them.','It’s quieter when I let the boat drift for a bit.','The city looks like a drawing from this side of the pier.'],
  wall:['The bits of slate I leave blank do more than I give them credit for.','A chalk line looks completely different from across the street.','That was the wrong angle. I can use it somewhere else.'],
  home:['I can hear the ward from here without having to go back out.','Some ideas look better when I leave them on the bench for a minute.','I’m going to leave myself one thing to come back to.'],
  lookout:['From up here the streets finally line up.','The lake looks small enough to hold from this bench.','I can see the whole walk home from here. It looks shorter than it feels.'],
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

export function liveVisit(plan, finding, { voice, visitor, dialogue, cafeExchange }={}) {
  const {state,action,location,interest,free}=plan;
  const life=state.life, slot=state.slot;
  const before=life.thought;
  if(free || action==='study') life.free=[free?.learn ? 'learn' : action,...life.free].slice(0,5);
  const feel=action==='study' ? reaction(finding,interest,state) : null;
  let thought=free?.thought ?? state.view;
  if(state.experience?.drawing || state.experience?.project) thought=state.view;
  if(state.experience?.composing) thought=`I wrote “${state.experience.composing.title}”. ${thought}`;
  const where=placeOf(location)?.name ?? plan.place ?? 'Neon Ward';
  const setMood=(kind,strength,reason,source)=>{life.mood={kind,strength,reason,source:source??null,at:slot};};
  if(feel) {
    const view=researchOpinion(state,interest,finding,feel,voice);
    const kind=voice?.mood ?? feel.kind;
    setMood(kind,feel.strength,view.text,finding.url);
    thought=view.text;
    life.opinions=[view,...life.opinions.filter(item=>item.interest!==interest)].slice(0,8);
    if(state.session) state.session.view=view.text;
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
    if(action==='quiet' || action==='observe') state.energy=clamp(state.energy+8,0,100);
    if(action==='lookout') state.energy=clamp(state.energy+4,0,100);
    if(action==='walkDog' || action==='garden') state.energy=clamp(state.energy-4,0,100);
    if(['make','draw','compose','diary'].includes(action)) changeTrait(life,'creativity',1);
    if(['garden','row','walkDog','lookout'].includes(action)) changeTrait(life,'outdoors',1);
    if(['talkDog','walkDog','pet','treat'].includes(action)) changeTrait(life,'empathy',1);
    if(free && roll(slot,214)>.66) changeTrait(life,'independence',1);
    if(action==='quiet' || action==='diary' || action==='lookout') {
      if(life.mood.strength>=25) life.mood={...life.mood,strength:Math.max(12,life.mood.strength-15)};
      else setMood('Settled',18,thought);
    } else if(action==='talkDog' || action==='walkDog' || action==='pet') setMood('Happy',45,thought);
    else if(['make','garden','draw','compose'].includes(action)) setMood('Proud',49,thought);
  }
  if(action==='talkDog') {
    const chat=dialogue ?? composeChat(state,slot,location);
    const lines=chat.lines ?? [{who:'rocky',text:chat.rocky},{who:'ricky',text:chat.ricky},{who:'rocky',text:chat.after}];
    const rocky=lines.find(item=>item.who==='rocky')?.text;
    const ricky=lines.find(item=>item.who==='ricky')?.text;
    const after=lines.at(-1).text;
    rememberCompanionChat(life,chat,slot);
    rememberArtefact(life,chat,slot);
    life.bond={talks:(life.bond?.talks ?? 0)+1};
    life.exchange={rocky,ricky,after,lines,topic:chat.topic,where,at:slot};
    const revision=dialogue?.revision;
    const prior=revision && life.opinions.find(item=>item.at===revision.at && item.interest===revision.interest);
    if (prior) {
      const updated={...prior,at:slot,stance:revision.stance,text:revision.thought,previous:prior.text};
      life.opinions=[updated,...life.opinions.filter(item=>item!==prior)];
      life.turningPoints=[updated,...(life.turningPoints ?? []).filter(item=>item.interest!==updated.interest)].slice(0,6);
      thought=updated.text;
    } else thought=after;
  }
  if(action==='garden') {
    let changed=null, changedPlot;
    const occupied=new Set(life.garden.map(item=>item.plot));
    const vacant=gardenPlots.map((_,i)=>i).filter(i=>!occupied.has(i));
    const removable=life.garden.filter(item=>!item.source);
    if(free?.application && vacant.length) {
      const {kind,design,result}=free.application;
      const plot=pick(vacant,slot,230);
      changedPlot=plot;
      life.garden=[...life.garden,{kind,design,plot,at:slot,source:free.pursuit}];
      changeTrait(life,'outdoors',2);
      thought=result;
      changed=`${free.application.title}. Inspired by ${free.pursuit.subject}.`;
    } else if(removable.length && life.garden.length>=2 && (vacant.length===0 || roll(slot,227)>.78)) {
      const old=pick(removable,slot,228);
      changedPlot=old.plot;
      life.garden=life.garden.filter(item=>item.plot!==old.plot);
      thought=`I cleared the old ${old.kind} to give the rest more room.`;
      changed=`Cleared a ${old.kind} from the Lakeside Garden.`;
    } else if(vacant.length) {
      const front=vacant.filter(plot=>plot<4);
      const kind=pick(['tree','planter','lantern'],slot,229), plot=pick(front.length ? front : vacant,slot,230);
      changedPlot=plot;
      life.garden=[...life.garden,{kind,plot,at:slot}];
      thought=kind==='tree' ? 'I planted a tree. I want to see its shadow on the water when it gets taller.'
        : kind==='planter' ? 'I put in a planter for some color by the path.' : 'I set a lantern by the path for whoever walks through after dark.';
      changed=`Added a ${kind} to the Lakeside Garden.`;
    }
    if(changed) {
      state.experience.gardenWork={title:changed,plot:changedPlot,reason:free?.pursuit?.reason ?? thought,url:free?.pursuit?.url};
      state.city={...state.city,log:[{slot,text:changed},...(state.city?.log ?? [])].slice(0,12)};
    }
  }
  if(voice?.idea && voice?.title) life.idea={type:voice.idea,title:voice.title,design:voice.design,at:slot};
  if(voice?.impulse && lifeImpulses.includes(voice.impulse)) life.impulse={action:voice.impulse,at:slot};
  if(free?.fieldBuild) {
    const build=free.fieldBuild;
    const others=(life.fieldBuilds ?? []).filter(item=>item.id!==build.id);
    life.fieldBuilds=build.remove ? others : [...others,{...build,at:slot}];
    life.lastFieldBuild=slot;
    state.experience.site=free.site;
    state.experience.pursuit={title:plan.activity,reason:free.thought};
    state.city={...state.city,log:[{slot,text:plan.activity+'.'},...(state.city?.log ?? [])].slice(0,12)};
  }
  if(action==='craftWard' && free?.craft) {
    thought=finishWardCraft(life,free.craft,slot);
    state.city={...state.city,log:[{slot,text:`${plan.activity}. ${thought}`},...(state.city?.log ?? [])].slice(0,12)};
    state.experience.wardTarget=free.craft.target;
    state.experience.pursuit={title:plan.activity,reason:free.craft.reason,subject:free.craft.title,url:free.craft.url};
  }
  if(action==='row' && life.ward?.lake?.stage===3) {
    state.experience.sailing=true;
    state.experience.activity='Sailing on Mercury Lake';
    plan.activity='Sailing on Mercury Lake';
    thought='I took her past the old shoreline and back under sail.';
  }
  if(free?.pursuit && action===free.action) {
    thought=free.thought;
    life.pursuits=[{...free.pursuit,result:thought,where,at:slot},...(life.pursuits ?? [])].slice(0,8);
    state.experience.pursuit=free.pursuit;
  }
  if(voice?.thought && !free?.pursuit && !free?.craft && !state.experience.sailing && !feel && !['garden','make','talkDog'].includes(action)) thought=voice.thought;
  const foundCafe=discoverCafeChat(life,{action,location,slot},roll);
  const noticedFlyer=noticeCafeFlyer(life,{action,location,slot},roll);
  if (foundCafe && !feel) thought='There was a chat room open on one of the café screens. Looked like a few people actually use it.';
  else if (noticedFlyer && !feel) thought='Someone put up a RockBook flyer outside Relay. Wonder who actually hangs around on there.';
  if (action==='cafeChat' && cafeExchange) {
    recordCafeChat(life,cafeExchange);
    thought=`I caught ${cafeExchange.handle} in After Hours. ${cafeExchange.lines.at(-1).text}`;
  }
  if(action!=='sleep' && roll(slot,763)<.24) {
    const season=seasonAt(slot*WORLD_SLOT_MS);
    const unseen=[...season.events,...(season.snow ? ['winter'] : [])].filter(id=>!(life.seasonNotices ?? []).some(notice=>notice.id===id && notice.year===season.year));
    const id=pick(unseen,slot,764);
    if(id) {
      const event=celebrations[id];
      life.seasonNotices=[{id,year:season.year,at:slot},...(life.seasonNotices ?? [])].slice(0,12);
      if(!feel && !foundCafe && !noticedFlyer && ['quiet','lookout','walkDog','row'].includes(action)) thought=event.observation;
    }
  }
  const outside=action!=='sleep' && (placeOf(location)?.outdoor || ['cafeFlyer','craftWard','wishInspect'].includes(action));
  if(outside) {
    const sky=noticeWeather(life,slot);
    if(sky && ['quiet','lookout','walkDog','row'].includes(action)) thought=sky.observation;
  }
  const editDiscovery=discoverWardEditing(life,action,slot,roll);
  if(editDiscovery && !feel) thought=editDiscovery;
  if (['venueMedia','arcade'].includes(action)) {
    const visit=recordVenueVisit(life,plan,slot,roll);
    if (visit) {
      state.experience.pursuit={title:plan.activity,reason:visit.detail,subject:visit.title,url:visit.url};
      thought=visit.detail;
    }
  }
  if(free?.understand) {
    const find=life.artefacts[free.understand];
    life.artefacts[find.id]={...find,understoodAt:slot};
    if(find.style && !state.art?.[find.style]) state.art={...state.art,[find.style]:{source:null,practices:0}};
    thought=find.lesson;
  }
  const applied=life.artefacts?.[free?.applyArtefact];
  if(applied) {
    const outcome=applied.skill==='weather' ? checkLake(life,applied,slot,weatherAt) : free.thought;
    if(outcome) thought=outcome;
    if(applied.skill==='evidence' && !applied.comparison) life.artefacts[applied.id]={...applied,comparison:slot};
    else if(outcome && (applied.skill!=='weather' || applied.prediction)) life.artefacts[applied.id]={...applied,applied:{at:slot,text:outcome}};
  }
  if(free?.craft?.artefact) {
    const find=life.artefacts[free.craft.artefact];
    life.artefacts[find.id]={...find,applied:{at:slot,text:'I put the stencil on a solid panel near '+where+' and left a clear gap around it so it reads from the street.'}};
  }
  const musicFind=Object.values(life.artefacts ?? {}).find(item=>item.skill==='phrasing' && item.understoodAt && !item.applied);
  if(musicFind && action==='compose' && state.experience.composing?.artefact===musicFind.id) {
    life.artefacts[musicFind.id]={...musicFind,applied:{at:slot,text:'Left a deliberate rest before the repeated phrase in “'+state.experience.composing.title+'”.'}};
  }
  const followUp=finishCompanionOuting(life,plan,slot);
  if(followUp) {
    thought=followUp;
    if(life.pursuits[0]?.at===slot) life.pursuits[0]={...life.pursuits[0],result:followUp};
  }
  const wishThought=updateWish(life,plan,slot,life.lesson?.at===slot ? life.lesson : null,roll,cafeExchange);
  if(wishThought) thought=wishThought;
  const fulfilled=life.wishlist?.archive?.find(item=>item.status==='added' && item.touched===slot);
  if (fulfilled) {
    thought='I got to build “'+fulfilled.title+'”. Seeing it here makes the reading feel worthwhile.';
    setMood('Happy',65,thought,fulfilled.evidence?.url);
  }
  if(visitor!=null && visitor!==life.encounter?.minute) {
    life.encounter={minute:visitor,at:slot,text:roll(slot,231)>.5
      ? 'I saw you around the ward earlier. Nice having someone else here.'
      : 'I noticed you nearby. Ricky probably noticed you first.'};
    if(!feel && action!=='sleep' && roll(slot,232)>.48) thought=life.encounter.text+' '+thought;
    changeTrait(life,'empathy',1);
  }
  life.dog=chooseDog({slot,action,location,dog:life.dog,needs:state.ricky,built:plan.built,fieldBuilds:life.fieldBuilds});
  if(action==='watchFetch' && life.dog.stops.some(stop=>stop.mode==='fetch')) {
    life.fetchObservedAt=slot;
    thought='Ricky chased the ball as soon as it moved. I wonder how he decides whether to bring it back.';
  }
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
  if (free?.directed?.tool==='write' && free.directed.subject) {
    life.lastDiary=slot;
    return free.directed.subject;
  }
  const journalDue=action==='diary' || (!life.selfDirected && action!=='sleep' &&
    ((!life.lastDiary && state.visits>=3) || (life.lastDiary && slot-life.lastDiary>=18)));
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
  const activeDig=life.dog?.stops?.find(stop=>stop.mode==='dig');
  const direction=life.direction;
  return {selfDirected:life.selfDirected, personalProjects:publicProjects(life),fieldwork:publicFieldwork(life.fieldwork), fieldworkHistory:(life.fieldworkHistory ?? []).map(publicFieldwork),
    fieldworkReuse:life.fieldworkReuse,practice:publicPractice(life.practice), direction:direction ? {
      want:direction.want,why:direction.why,review:direction.review,next:direction.steps[0]?.doing,
      results:[...(life.directionHistory ?? []),...direction.results].slice(-4).map(({signature,...result})=>result)
    } : null,
    mood:life.mood, traits:life.traits, bond:life.bond,lesson:life.lesson,idea:life.idea ? {title:life.idea.title,design:life.idea.design} : null,
    thought:life.thought ? {...life.thought,at:stamp(life.thought.at)} : null,
    exchange:life.exchange ? {...life.exchange,at:stamp(life.exchange.at)} : null,
    habits:Object.entries(life.habits ?? {}).map(([id,habit])=>({id,...habit,at:stamp(habit.at)})).sort((a,b)=>b.at.localeCompare(a.at)),
    encounter:life.encounter ? {text:life.encounter.text,at:stamp(life.encounter.at)} : null,
    garden:life.garden, ward:life.ward, wishlist:life.wishlist, cafeChat:life.cafeChat, rockBookSeenAt:life.rockBookSeenAt, dog:life.dog ? {...life.dog,archaeology:life.dog.archaeology ? {knows:life.dog.archaeology.knows,digs:life.dog.archaeology.digs,
      pending:activeDig ? {at:life.dog.slot,point:activeDig.point} : null} : undefined,
      stops:life.dog.stops?.map(({relic,...stop})=>stop)} : null,
    intentions:publicIntentions(life.intentions), artefacts:Object.values(life.artefacts ?? {}),fieldBuilds:life.fieldBuilds ?? [], asides:life.asides ?? [], favorite:life.favorite,
    companionThreads:(life.companionThreads ?? []).slice(0,4), venueVisits:(life.venueVisits ?? []).slice(0,8), seasonNotices:(life.seasonNotices ?? []).slice(0,4), weatherNotices:(life.weather?.notices ?? []).slice(0,3), turningPoints:(life.turningPoints ?? []).slice(0,3), pursuits:(life.pursuits ?? []).slice(0,4), opinions:(life.opinions ?? []).slice(0,4)};
}
