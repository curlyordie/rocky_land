import { artStyles, techniqueFromTitle } from '../src/art-studies.js';
import { weatherAt } from '../src/sky-clock.js';
import { gardenPlots, WORLD_SLOT_MS } from '../src/life-world.js';
import { placeOf } from '../src/world-config.js';

const lifetime = 288;
export const workshopCooldown = 8;
const text = (value, limit = 160) => String(value ?? '').trim().slice(0, limit);
const key = value => text(value).toLowerCase();
const isOpen = item => !item.status;
const arts = ['art', 'nature', 'places', 'history'];
const workshop = ['tech', 'networks', 'science', 'music', 'oddities', 'history'];

function candidate(source, subject, reason, area, at, extra = {}) {
  return { id:key(subject), source, subject:text(subject), reason:text(reason, 220), area:area ?? 'oddities', at, ...extra };
}

function direction(item, life) {
  if (life.selfDirected && item.area==='music') return 'compose';
  if (item.source==='practice') return item.medium==='art' ? 'draw' : 'make';
  if (item.source === 'chat') return 'learn';
  if (item.source === 'workshop') return 'make';
  if (item.application) return 'garden';
  if (item.style || item.area === 'art') return 'draw';
  if (item.source === 'ward' || item.area === 'nature' || item.area === 'places') return 'explore';
  if (workshop.includes(item.area)) return 'make';
  return life.traits.creativity > life.traits.curiosity ? 'draw' : 'learn';
}

const nextStep = {
  compose:'Turn it into a musical phrase.',
  draw:'Try it in a Chalk Wall sketch.',
  make:'Make a small prototype at the workshop.',
  garden:'Try it in the Lakeside Garden.',
  explore:'Take a closer look in the ward.',
  learn:'Read around the idea and see what holds up.',
  share:'Show Ricky what I tried and ask what stands out.',
  check:'Go back to see what changed.'
};

export function gardenApplication(title, reason) {
  const text = title + ' ' + reason;
  if (/\b(pollinat\w*|wildflowers?|butterfl\w*|bees)\b/i.test(text)) return {
    kind:'planter', design:'wildflowers', title:'Planting a patch for pollinators',
    result:'I left a patch of flowers instead of filling the bed with stone. I want to see what turns up.'
  };
  if (/\b(light pollution|dark skies|nocturnal|night sky|astronom\w*)\b/i.test(text)) return {
    kind:'lantern', design:'shielded', title:'Putting in a downlight at the lakeside',
    result:'I pointed the light where I put my feet. The lake can have its dark back.'
  };
  if (/\b(tree canopy|urban heat|heat islands?|shade trees?|canopy cover)\b/i.test(text)) return {
    kind:'tree', design:'shade', title:'Planting a shade tree by the lake',
    result:'I picked a spot where there’s nowhere to sit out of the sun. It’ll take time, but we can come back.'
  };
  return null;
}

export function considerIntentions(state, profile, visitorTopic) {
  const {life, slot} = state;
  const ideas = (life.intentions ?? []).filter(item => slot - (item.closedAt ?? item.at) < lifetime)
    .map(item => isOpen(item) && slot-item.at >= (item.source === 'chat' ? 36 : 144)
      ? {...item, status:'faded', closedAt:slot} : item);
  const lesson = life.lesson;
  const idea = life.idea;
  const weather = life.weather?.notices?.[0];
  const ward = life.venueVisits?.find(visit => visit.topic);
  const hobby = profile?.hobbies?.find(item => item.status === 'active' && item.evidence?.[0]?.title);
  const build = life.fieldBuilds?.at(-1);
  const otherHobbies=life.selfDirected ? (profile?.hobbies ?? []).filter(item=>item!==hobby && item.status==='active').slice(0,4) : [];
  const favorite = life.selfDirected && life.favorite;
  const sky = life.selfDirected && weatherAt(slot*WORLD_SLOT_MS).kind;
  const print = life.cafeChat?.exchanges?.find(exchange => exchange.print);
  const work=life.selfDirected && (life.practice ?? []).find(item=>
    !item.parent && slot-item.at>=8 && !(life.practice ?? []).some(later=>later.parent===item.at));
  const candidates = [
    work && candidate('practice',work.subject ?? work.title,
      work.kind==='art' ? 'I want to see what would happen if I changed the way I framed this.' :
        'I want to play a version of this where the first choice has a different consequence.',
      work.kind==='art' ? 'art' : 'tech',work.at,{id:'revisit:'+work.at,medium:work.kind,previous:work.at,url:work.source?.url}),
    ...life.opinions.filter(item => item.stance !== 'pass').slice(0, 3).map(item =>
      candidate('research', item.title, item.text, item.interest, item.at, {url:item.url})),
    lesson && candidate('research', lesson.title ?? lesson.topic, lesson.reason || lesson.summary, lesson.area, lesson.at, {url:lesson.url}),
    idea && candidate('workshop', idea.title, idea.design || 'I still want to see whether this idea works in my hands.', 'tech', idea.at, {format:idea.type}),
    ...Object.values(life.artefacts).slice(-3).map(item =>
      candidate('ricky', item.title, item.lesson || item.clue, item.area, item.understoodAt ?? item.toldAt)),
    print && candidate('conversation', print.print.title, print.lines[2]?.text || print.print.detail, 'art', print.slot),
    weather && candidate('ward', weather.topic, weather.observation, weather.area, weather.at, {location:'lookout'}),
    ward && candidate('ward', ward.topic, ward.detail, ward.area, ward.at, {location:ward.location}),
    build && candidate('ward', 'The '+build.kind+' by '+(placeOf(build.location)?.name ?? 'the path'),
      'I changed this spot. I wanted to see how it feels on another visit.', 'places', build.at,
      {location:build.location, site:build.point, buildId:build.id}),
    ...otherHobbies.filter(item=>item.evidence?.[0]?.title).map(item=>candidate('taste',item.evidence[0].title,
      'I want to try something from my '+item.label+' habit.',item.interest,slot,{url:item.evidence[0].url})),
    hobby && candidate('taste', hobby.evidence[0].title, 'I keep coming back to '+hobby.label+' in my spare time.', hobby.interest, slot),
    favorite && candidate('taste', favorite.title, 'I kept this in my notebook. I want to see what else I can do with it.', favorite.area ?? 'art', slot, {url:favorite.url}),
    sky && candidate('ward', sky+' sky over Mercury Lake', 'I want to see what this light does to the water before it changes.', 'nature', slot, {location:'lake'}),
    visitorTopic && candidate('chat', visitorTopic, 'Someone mentioned this in conversation. I might see what interests me about it.', 'oddities', slot)
  ].filter(item => item?.id && Number.isFinite(item.at) && slot-item.at < 72 && !ideas.some(old => old.id === item.id));

  const score = item => Math.max(0, 3 - (slot-item.at)/24) +
    Math.min(3, (state.interests[item.area] ?? 0)/5) +
    (item.subject===favorite?.title ? 1 : 0) + (item.subject===sky+' sky over Mercury Lake' ? -4 : 0) +
    (item.source === 'chat' ? -4 : item.source === 'taste' ? -1 : 1) +
    (life.opinions.some(view => view.title === item.subject && view.stance === 'try') ? 2 : 0);
  candidates.sort((a,b) => score(b)-score(a));
  for (const item of candidates) {
    if (ideas.filter(isOpen).length >= 3) break;
    if (ideas.some(old => old.id === item.id) || (item.source === 'chat' && ideas.some(old => old.source === 'chat' && isOpen(old)))) continue;
    const style = techniqueFromTitle(item.subject);
    const application = gardenApplication(item.subject, item.reason);
    const opened = {...item, style, application, readyAt:slot, attempts:0, results:[]};
    opened.step = direction(opened, life);
    ideas.push(opened);
  }
  life.intentions = [...ideas.filter(isOpen), ...ideas.filter(item => !isOpen(item)).sort((a,b) => b.closedAt-a.closedAt).slice(0, 12)];
}

export function intentionOptions(state, repetitive) {
  const {life, slot, energy} = state;
  if (energy < 42 || slot-(life.lastIntention ?? -Infinity) < 2) return [];
  return (life.intentions ?? []).filter(item => isOpen(item) && item.readyAt <= slot &&
    (item.step !== 'make' || slot-(life.lastWorkshop ?? -Infinity) >= workshopCooldown) &&
    (item.step !== 'learn' || slot-(life.lastLearn ?? -Infinity) >= 3)).map(item => {
    const {subject, step, reason, area, site} = item;
    const location = placeOf(item.location) ? item.location : 'lookout';
    const [action, destination, activity] = {
      compose:['compose','pub','Working out a phrase from '+subject],
      draw:['draw','wall','Sketching '+subject],
      make:['make','home','Prototyping '+subject],
      garden:['garden','garden',item.application?.title],
      explore:['lookout',location,'Taking another look at '+subject],
      learn:['study','university','Looking into '+subject],
      share:['talkDog','garden','Showing Ricky what I tried'],
      check:['lookout','garden','Checking what changed in the garden']
    }[step];
    const canPlant = life.garden.length < gardenPlots.length && !life.garden.some(plot => plot.design === item.application?.design);
    const weight = (item.source === 'chat' ? 1.1 : 4.5 + Math.min(2, (state.interests[area] ?? 0)/6)) *
      (energy >= 62 && repetitive && item.source !== 'chat' ? 1.8 : 1) * (item.results.length ? 1.25 : 1);
    return [{action, location:destination, interest:area, activity, thought:reason, intention:item,
      site:step === 'explore' ? site : undefined,
      ...(step === 'garden' && canPlant ? {application:item.application,pursuit:{title:activity,subject,reason}} : {}),
      ...(step === 'garden' && !canPlant ? {action:'lookout',activity:'Looking for room for '+subject} : {}),
      ...(step === 'learn' ? {learn:true, intentionPick:{title:subject,label:subject,area,kind:item.source === 'chat' ? 'visitor' : 'followup',
        question:'What can I learn about '+subject+'?',reason}} : {})}, weight];
  });
}

export function finishIntention(state, plan, {drawing, workshop, tune, lesson, dialogue}) {
  const item = plan.free?.intention;
  if (!item) return;
  const {life, slot, experience} = state;
  const plot = item.plot == null ? null : life.garden.find(entry => entry.plot === item.plot);
  const build = life.fieldBuilds.find(entry => entry.id === item.buildId);
  const sky = item.step === 'explore' || item.step === 'check' ? weatherAt(slot*WORLD_SLOT_MS).kind : null;
  const result = {
    compose:tune && {text:'I turned '+item.subject+' into “'+tune.title+'”.',destination:'pub'},
    draw:drawing && {text:'I tried “'+drawing.topic+'” on the Chalk Wall. '+drawing.caption, destination:'wall'},
    make:workshop && {text:'I made “'+workshop.project.title+'” in the workshop.', link:'/media/workshop/'+slot+'.html'},
    garden:experience.gardenWork && {text:experience.gardenWork.title,destination:'garden'},
    explore:{text:item.buildId != null
      ? (build ? 'The '+build.kind+' is still where I left it.' : 'The spot has changed since I worked here.')
      : 'I looked at '+(placeOf(plan.location)?.name ?? 'the ward')+' under '+sky+' conditions. I want to keep that view in a sketch.'},
    learn:lesson && {text:lesson.summary},
    share:dialogue && {text:'I showed Ricky what I tried. '+dialogue.lines[1].text},
    check:{text:plot ? 'I went back. The '+plot.kind+' is still in the bed where I left it.' : 'I went back. The bed has changed since I worked on it.'}
  }[item.step];
  let next;
  if (!result) {
    next = {...item, attempts:item.attempts+1, readyAt:slot+workshopCooldown};
    if (item.step === 'garden') {
      next.step = 'explore';
      next.location = 'garden';
      next.results = [...item.results, {text:'The garden had no room for that change, so I went to look for another way to try it.', at:slot}];
    } else if (next.attempts >= 2) Object.assign(next, {status:'faded',closedAt:slot});
  } else {
    const follow = {
      draw:'share', make:'share', compose:'share', garden:'check',
      explore:item.buildId == null ? 'draw' : null,
      learn:item.source !== 'chat' && lesson?.confidence > .35 ? (arts.includes(item.area) ? 'draw' : 'make') : null
    }[item.step];
    next = {...item, results:[...item.results, {...result,at:slot}].slice(-3), attempts:0, readyAt:slot+(follow === 'check' ? 18 : 4)};
    if (follow) next.step = follow;
    else Object.assign(next, {status:'done',closedAt:slot});
    if (experience.gardenWork) next.plot = experience.gardenWork.plot;
  }
  if (item.step === 'explore' && item.site) experience.site = item.site;
  life.lastIntention = slot;
  life.intentions = life.intentions.map(entry => entry.id === item.id ? next : entry);
}

export function intentionDrawing(item, art) {
  const style = item.style && artStyles[item.style] ? item.style : null;
  return style ? {style, practices:0, ...art?.[style], source:art?.[style]?.source ?? item.url ?? null} : null;
}

export function intentionDialogue(item) {
  const last = item.results.at(-1)?.text;
  return {kind:'intention', topic:item.subject, lines:[
    {who:'rocky',text:last+' What would you come back to first?'},
    {who:'ricky',text:item.results.some(result => result.link)
      ? 'The part I can try for myself. Leave that bit in.'
      : 'The bit you went back to look at twice. I’d start there.'},
    {who:'rocky',text:'That gives me something to keep in mind next time.'}
  ]};
}

export function publicIntentions(items = []) {
  return items.filter(isOpen).concat(items.filter(item => !isOpen(item)).slice(0, 3))
    .map(({id,source,subject,reason,step,status,results}) => ({
      id,source,subject,reason,status:status ?? 'considering',next:status ? null : nextStep[step],results
    }));
}
