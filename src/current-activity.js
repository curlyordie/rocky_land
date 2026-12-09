import { activityPhase, activityWindows, STUDY_END, WORLD_SLOT_MS } from './life-world.js';
import { rockyStatus, rickyStatus } from './status.js';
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
  const context = { walking, bedtime, rowing: onWater, showNeeds: false };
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
    } else if (action === 'draw' ? !liveDrawing : age >= (activityWindows[action]?.[1] ?? (action === 'study' ? STUDY_END : 65))) {
      rocky = { ...rocky, label: 'Taking a breather', icon: 'rest' };
    } else {
      const title = experience?.drawing?.topic ?? experience?.composing?.title ?? experience?.project?.title;
      if (experience?.pursuit) {
        rocky.label = experience.pursuit.title;
        rocky.detail = experience.pursuit.reason;
        rocky.source = experience.pursuit.url;
        rocky.sourceName = experience.pursuit.subject;
      } else if (title) rocky.label = action==='make' ? `Making “${title}”` : action==='draw' ? `Drawing “${title}”` : `Composing “${title}”`;
      else rocky.detail = experience?.activity !== rocky.label ? experience?.activity : null;
    }
  }

  const ricky = rickyStatus(resident, { bedtime, age, dogMode: dog?.mode,
    rowing: onWater && dog?.mode === 'together', showNeeds: false });
  ricky.place = resting ? 'His kennel' : dog?.mode === 'together' ? place : placeOf(dog?.location)?.name;
  if (dog?.activity && !resting) ricky.label = dog.activity;
  return { rocky, ricky };
}
