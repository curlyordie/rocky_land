import { activityPhase, activityWindows, STUDY_END, WORLD_SLOT_MS } from './life-world.js';

// What Rocky and Ricky are doing, and what they need, read straight from the simulation's own state.
// Nothing here is a control: the visitor can look, but never decide. Shared by the Worker (chat prompts) and the browser (bubbles).
export const thresholds = Object.freeze({ water: 37, food: 41, sleep: 35, rickyFood: 45, rickyWater: 35 });

const sad = new Set(['Sad', 'Uneasy']);
// The most pressing need for each of them, or null when nothing is nagging. Same thresholds the simulation uses for its own wants.
export function pressingNeeds(resident) {
  if (!resident) return { rocky: null, ricky: null };
  const dog = resident.ricky ?? {};
  const rocky =
    resident.hydration < thresholds.water ? { kind: 'water', label: 'Needs water' } :
    resident.fullness < thresholds.food ? { kind: 'food', label: 'Needs food' } :
    resident.energy < thresholds.sleep ? { kind: 'sleep', label: 'Needs sleep' } :
    sad.has(resident.life?.mood?.kind) && (resident.life?.mood?.strength ?? 0) >= 25 && !['talkDog', 'walkDog', 'pet'].includes(resident.experience?.action)
      ? { kind: 'company', label: 'Wants company' } : null;
  const ricky =
    dog.fullness < thresholds.rickyFood ? { kind: 'dogfood', label: 'Hungry' } :
    dog.water < thresholds.rickyWater ? { kind: 'water', label: 'Thirsty' } : null;
  return { rocky, ricky };
}

// Which actions already deal with a need: once he's at it, the bubble shows the activity instead of the worry.
const relief = {
  water: ['water', 'shop'], food: ['soup', 'burger', 'shop'], sleep: ['sleep'], company: ['talkDog', 'walkDog', 'pet'],
  dogfood: ['feed', 'shop', 'treat']
};

const doing = {
  sleep: ['sleep', 'Sleeping'], study: ['read', 'Reading'], quiet: ['rest', 'Taking a breather'], talkDog: ['chat', 'Chatting with Ricky'],
  draw: ['draw', 'Drawing'], garden: ['garden', 'Gardening'], walkDog: ['walkdog', 'Walking Ricky'], diary: ['diary', 'Writing in his diary'],
  venueMedia:['study','Browsing the collection'], arcade:['practice','Playing at the arcade'],
  watchFetch:['watch','Watching the play park'], cafeFlyer:['rest','Taking a breather outside the café'], wishDesk:['diary','Writing at his desk'], wishInspect:['lookout','Looking over a possible change'], cafeChat:['chat','Talking on the café terminal'], craftWard:['make','Working on the ward'], row: ['row', 'Rowing'], make: ['make', 'Making something'], practice: ['practice', 'Practising a hobby'], compose: ['music', 'Making music'],
  water: ['water', 'Getting water'], shop: ['shop', 'Shopping'], feed: ['dogfood', 'Feeding Ricky'], soup: ['food', 'Eating'],
  burger: ['food', 'Eating'], beer: ['beer', 'Having a beer'], coffee: ['coffee', 'Having a coffee'], pet: ['pet', 'Petting Ricky'], lookout: ['lookout', 'Sitting at the lookout'], treat: ['pet', 'Giving Ricky a treat']
};

// "Learning about tides", kept short enough for a bubble.
export const learningLabel = topic => {
  const text = `Learning about ${topic}`;
  return text.length <= 34 ? text : text.slice(0, 33).replace(/\s+\S*$/, '') + '…';
};

export function activityFinished(action, age, liveDrawing) {
  if (!Number.isFinite(age)) return false;
  if (age>=WORLD_SLOT_MS/1000) return true;
  if (action==='draw' && liveDrawing!=null) return !liveDrawing;
  return action!=='draw' && age>=(activityWindows[action]?.[1] ?? (action==='study' ? STUDY_END : 65));
}

const finishedVisit={observe:'Checked the ward',craftWard:'Changed the ward',draw:'Finished a drawing',
  study:'Finished reading',make:'Finished in the workshop',talkDog:'Spoke with Ricky',compose:'Finished composing'};

// context: { walking, bedtime, rowing } come from the scene (where he physically is right now).
export function rockyStatus(resident, { walking = false, bedtime = 'awake', rowing = false, showNeeds = true, age, liveDrawing } = {}) {
  if (!resident) return null;
  const action = resident.experience?.action;
  if (bedtime === 'toKennel' || bedtime === 'tuckingIn' || bedtime === 'waking' || bedtime === 'collecting') return { icon: 'walkdog', label: 'Seeing to Ricky', kind: 'activity' };
  if (bedtime === 'entering') return { icon: 'sleep', label: 'Heading to bed', kind: 'activity' };
  if (resident.asleep || bedtime === 'inside') return { icon: 'sleep', label: 'Sleeping', kind: 'activity' };
  const need = showNeeds ? pressingNeeds(resident).rocky : null;
  if (need && (walking || !relief[need.kind]?.includes(action))) return { icon: need.kind, label: need.label, kind: 'need' };
  if (rowing) return { icon: 'row', label: resident.experience?.sailing ? 'Sailing' : 'Rowing', kind: 'activity' };
  if (walking) return { icon: 'walk', label: 'Walking', kind: 'activity' };
  if (activityFinished(action,age,liveDrawing) && resident.experience?.outcome) {
    return {icon:doing[action]?.[0] ?? 'think',label:finishedVisit[action] ?? 'This visit',kind:'activity',detail:resident.experience.outcome};
  }
  if (activityFinished(action,age,liveDrawing)) return {icon:'rest',label:'Taking a breather',kind:'activity'};
  if (resident.experience?.directed) return {icon:doing[action]?.[0] ?? 'think',label:resident.experience.activity,kind:'activity'};
  if (action === 'study' && resident.experience?.learning?.topic) return { icon: 'read', label: learningLabel(resident.experience.learning.topic), kind: 'activity' };
  const [icon, label] = doing[action] ?? ['think', 'Thinking'];
  return { icon, label, kind: 'activity' };
}

// dogMode is Ricky's current stop on the world clock (dogAgenda): sniff, play, nap, watch, explore, together or sleep.
export function rickyStatus(resident, { bedtime = 'awake', rowing = false, dogMode, age, showNeeds = true } = {}) {
  if (!resident) return null;
  const action = resident.experience?.action;
  const mode = dogMode ?? resident.life?.dog?.mode;
  if (bedtime === 'toKennel') return { icon: 'walk', label: 'Heading to his kennel', kind: 'activity' };
  if (resident.asleep || ['inside', 'entering', 'tuckingIn'].includes(bedtime)) return { icon: 'sleep', label: 'Asleep', kind: 'activity' };
  const need = showNeeds ? pressingNeeds(resident).ricky : null;
  if (need && !relief[need.kind]?.includes(action)) return { icon: need.kind, label: need.label, kind: 'need' };
  if (mode === 'sleep' || mode === 'nap') return { icon: 'sleep', label: 'Having a nap', kind: 'activity' };
  if (mode === 'sniff') return { icon: 'sniff', label: 'Following a scent', kind: 'activity' };
  if (mode === 'dig') return {icon:'sniff',label:'Digging up loose soil',kind:'activity'};
  if (mode === 'fetch') return { icon:'treat', label:'Playing with the ball launcher', kind:'activity' };
  if (mode === 'play') return { icon: 'treat', label: 'Playing', kind: 'activity' };
  if (mode === 'watch') return { icon: 'watch', label: 'Watching the street', kind: 'activity' };
  if (mode === 'explore') return { icon: 'walk', label: 'Exploring', kind: 'activity' };
  const active = age === undefined || activityPhase(action, age) !== null;
  if (active && action === 'feed') return { icon: 'dogfood', label: 'Eating', kind: 'activity' };
  if (active && action === 'treat') return { icon: 'treat', label: 'Having a treat', kind: 'activity' };
  if (active && action === 'pet') return { icon: 'love', label: 'Being petted', kind: 'activity' };
  if (rowing || (active && action === 'row' && dogMode === undefined)) return { icon: 'row', label: 'In the boat', kind: 'activity' };
  if (active && action === 'talkDog') return { icon: 'love', label: 'Talking with Rocky', kind: 'activity' };
  if (active && action === 'walkDog') return { icon: 'walk', label: 'Walking with Rocky', kind: 'activity' };
  return { icon: 'follow', label: mode === 'together' ? 'With Rocky' : 'Taking it easy', kind: 'activity' };
}
