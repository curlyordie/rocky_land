import { buildingVisit, fieldVisit, tuneVisit, wardVisit, workshopVisit } from './project-destination.js';
import { gardenPlots } from './life-world.js';
import { activityPhase, STUDY_END, WORLD_SLOT_MS } from './life-world.js';
import { activityFinished, rockyStatus, rickyStatus } from './status.js';
import { placeOf } from './world-config.js';

export function makingReport(resident, city, age) {
  const experience=resident?.experience;
  const details=[];
  if (age < WORLD_SLOT_MS / 1000 && experience && !resident.asleep) {
    const title=experience.project?.title ?? experience.drawing?.topic ?? experience.composing?.title;
    if (title) details.push({title,label:experience.project ? 'Workshop this visit' : experience.drawing ? 'Artwork this visit' : 'Music this visit'});
    else if (experience.action==='craftWard' && experience.pursuit?.title) {
      details.push({title:experience.pursuit.title,label:'Ward work this visit'});
    } else if (experience.action==='make') details.push({title:'Rocky hasn’t recorded a finished piece for this visit.',label:'Workshop this visit'});
  }
  const ship=resident?.life?.ward?.lake;
  if (ship?.stage===1 || ship?.stage===2) {
    details.push({title:'Mercury Lake sailing ship',label:ship.stage===1 ? 'Surveyed the inlet' : 'Inlet open · rigging still to do'});
  }
  for (const building of city?.underConstruction ?? []) {
    details.push({title:building.name,label:[building.stageName,building.district].filter(Boolean).join(' · ')});
  }
  if(city?.plan?.name) details.push({title:city.plan.name,label:'Planned'});
  return details;
}

export function currentActivity({ resident, age, place, reading, liveDrawing, dog, walking, bedtime, rowing }) {
  if (!resident || age >= WORLD_SLOT_MS / 1000) return null;

  const experience = resident.experience;
  const action = experience?.action;
  const onWater = rowing || (action === 'row' && activityPhase(action, age) !== null);
  const context = { walking, bedtime, rowing: onWater, showNeeds: false, age, liveDrawing };
  const resting = resident.asleep || action === 'sleep' || (bedtime && bedtime !== 'awake');
  let rocky = { ...rockyStatus(resident, context), place };
  if (!resting) {
    if (walking) {
      rocky.label = place ? `Walking to ${place}` : 'Walking around';
      rocky.place = null;
    } else if (action === 'study' && experience?.learning && age < STUDY_END) {
      // A learning session: the bubble says what he is learning about, and the detail is the question he set himself.
      rocky = { ...rocky, detail: experience.learning.question };
    } else if (action === 'study' && age < STUDY_END) {
      const item = reading?.item;
      rocky = { ...rocky, label: 'Researching', detail: item?.title ?? item?.source?.split(' · ')[0],
        source: item?.url, sourceName: item?.fixture ? 'Library note' : item?.provider ?? 'Source' };
    } else if (!activityFinished(action,age,liveDrawing)) {
      const title = experience?.drawing?.topic ?? experience?.composing?.title ?? experience?.project?.title;
      if (experience?.pursuit) {
        rocky.label = experience.pursuit.title;
        rocky.detail = experience.pursuit.reason;
        rocky.source = experience.pursuit.url;
        rocky.sourceName = experience.pursuit.subject;
      } else if (title) {
        const verb=action==='make' ? 'Making' : action==='draw' ? (experience.drawing?.motif?.startsWith('painting-') ? 'Painting' : 'Drawing') : 'Composing';
        rocky.label=`${verb} “${title}”`;
      }
      else rocky.detail = experience?.activity !== rocky.label ? experience?.activity : null;
    }
  }

  const ricky = rickyStatus(resident, { bedtime, age, dogMode: dog?.mode,
    rowing: onWater && dog?.mode === 'together', showNeeds: false });
  ricky.place = resting ? 'His kennel' : dog?.mode === 'together' ? place : placeOf(dog?.location)?.name;
  if (dog?.activity && !resting) ricky.label = dog.activity;
  return { rocky, ricky };
}

function projectProgress({ resident, city, age, liveDrawing, location, workshop=[] }) {
  const experience = resident?.experience;
  const action = experience?.action;
  const items = [];
  if (experience && !resident.asleep && age < WORLD_SLOT_MS/1000) {
    const { drawing, composing, project, pursuit, wardTarget, gardenWork } = experience;
    if (drawing && action==='draw') items.push({
      title:drawing.topic, kind:'Painting', reason:[pursuit?.reason,drawing.why].filter(Boolean).join(' '), url:drawing.url ?? pursuit?.url, destination:'Chalk Wall',visit:{location:'wall'}
    });
    else if (composing && action==='compose') items.push({
      title:composing.title, kind:'Music', reason:composing.why ?? experience.intent, destination:'The Last Light pub · Jukebox',visit:tuneVisit(composing)
    });
    else if (action==='compose') items.push({
      title:'Working out a melody',kind:'Music',reason:pursuit?.reason ?? experience.intent,destination:'Studio · Tunes'
    });
    else if (action==='draw') items.push({
      title:'Working on a painting',kind:'Painting',reason:pursuit?.reason ?? experience.intent,destination:'Chalk Wall'
    });
    else if (project && action==='make') {
      const saved = workshop.find(item=>item.slot===project.slot);
      const topic = project.topic ?? saved?.topic;
      items.push({title:project.title,kind:saved?.format ?? 'Workshop project',
        reason:project.why ?? saved?.note,inspiration:topic,url:project.url ?? saved?.source,destination:'Studio · Workshop',
        visit:workshopVisit(saved ?? project), read:saved?.type==='zine' ? saved.play : null});
    } else if (action==='craftWard') items.push({
      title:pursuit?.title ?? experience.activity ?? 'Ward work', kind:'Ward work', reason:pursuit?.reason,url:pursuit?.url,
      visit:fieldVisit({point:experience.site,location}) ?? wardVisit(resident.life?.ward?.works?.find(item=>item.target===wardTarget && item.at===resident.journey?.slot))
        ?? {location:wardTarget ?? location},
      destination:experience.site && placeOf(location) ? 'Near '+placeOf(location).name : placeOf(wardTarget ?? location)?.name ?? experience.place
    });
    else if (action==='garden' && gardenWork) items.push({
      ...gardenWork,kind:'Garden work',destination:'Lakeside Garden',visit:{location:'garden',point:gardenPlots[gardenWork.plot]}
    });
    else if (action==='make') items.push({title:'Workshop session · no piece recorded',kind:'Workshop',reason:experience.intent,destination:'Studio · Workshop'});
  }

  const creation=items.shift() ?? null;
  const ship = resident?.life?.ward?.lake;
  if ((ship?.stage===1 || ship?.stage===2) && !(action==='craftWard' && (experience.wardTarget ?? location)==='lake' && creation)) {
    items.push({title:'Mercury Lake sailing ship',kind:ship.stage===1 ? 'Inlet surveyed' : 'Inlet open · rigging to do',
      reason:ship.reason,url:ship.url,destination:'Mercury Lake',visit:{location:'lake'}});
  }
  for (const building of city?.underConstruction ?? []) {
    items.push({title:building.name,kind:building.stageName ?? 'Under construction',
      reason:building.reason,destination:building.district,visit:buildingVisit(building)});
  }
  if (city?.plan?.name) items.push({
    title:city.plan.name,kind:'Planned',reason:city.plan.reason,inspiration:city.plan.why,
    destination:city.plan.district ? `${city.plan.district} · proposed site` : null
  });
  return {creation, projects:items, finished:activityFinished(action,age,liveDrawing)};
}

export function inProgressProjects(options) {
  const {creation,projects}=projectProgress(options);
  return creation ? [creation,...projects] : projects;
}

export function inProgressReport(options, now) {
  return { ...projectProgress(options), now:now?.rocky ?? null, walking:options.walking };
}
