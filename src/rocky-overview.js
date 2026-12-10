import { buildingVisit, fieldVisit, tuneVisit, wardVisit, workshopVisit } from './project-destination.js';
import { WORLD_SLOT_MS } from './life-world.js';
import { placeOf } from './world-config.js';

const titles = {stencil:'Stencil',graffiti:'Street art',paint:'Repainted façade',banner:'Banner',architecture:'Roof remodel',awning:'Rain shelter'};
const slotAt = value => Math.floor(Date.parse(value)/WORLD_SLOT_MS);

export function rockyOverview({snapshot, live, progress, drawings=[]}) {
  const life=snapshot?.resident?.life;
  const world=snapshot?.world;
  const lesson=life?.lesson;
  const studying=!!live?.rocky && !progress?.walking && snapshot.resident?.experience?.action==='study' && live.rocky.icon==='read';
  const latest=snapshot?.research?.[0];
  const finding=latest?.session?.findings?.[0];
  const useLesson=lesson?.topic && (!latest || lesson.at>=latest.slot);
  const learning=useLesson ? {title:lesson.topic,summary:lesson.summary,slot:lesson.at} : latest ? {
    title:finding?.title ?? latest.source?.split(' · ')[0],summary:latest.observation,slot:latest.slot
  } : null;
  const gallery=snapshot?.city?.buildings ?? [];
  const activeCreation=!!progress?.creation && !progress.finished;
  const drawing=drawings.find(item=>item.slot!==world?.slot || !activeCreation);
  const project=snapshot?.workshop?.find(item=>item.type!=='zine' && (item.slot!==world?.slot || !activeCreation));
  const tune=snapshot?.resident?.latestTune;
  const [ward]=(life?.ward?.works ?? []).filter(item=>item.at!==world?.slot || !activeCreation);
  const field=life?.fieldBuilds?.filter(item=>item.at!==world?.slot || !activeCreation).at(-1);
  const ship=life?.ward?.lake;
  const newest=gallery.filter(item=>item.builtAt && slotAt(item.builtAt)<=world?.slot)
    .sort((a,b)=>slotAt(b.builtAt)-slotAt(a.builtAt))[0];
  const works=[
    drawing && {slot:drawing.slot,title:drawing.topic,place:drawing.slot===world?.slot ? 'Rocky’s Chalk Wall' : 'Rocky’s House · artwork on the wall',page:'studio',visit:drawing.slot===world?.slot ? {location:'wall'} : {location:'home',room:'home',drawingId:drawing.id,title:drawing.topic}},
    project && {slot:project.slot,title:project.title,place:'Relay Net Café · Arcade',page:'studio',visit:workshopVisit(project)},
    tune && (tune.slot!==world?.slot || !activeCreation) && {slot:tune.slot,title:tune.title,place:'The Last Light pub · Jukebox',page:'studio',visit:tuneVisit(tune)},
    field && {slot:field.at,title:field.kind[0].toUpperCase()+field.kind.slice(1),
      place:'Near '+placeOf(field.location)?.name,page:'in-progress',visit:fieldVisit(field)},
    ward && {slot:ward.at,title:titles[ward.kind] ?? ward.title,place:placeOf(ward.target)?.name,page:'city',visit:wardVisit(ward)},
    ship?.stage===3 && (ship.at!==world?.slot || !activeCreation) && {slot:ship.at,title:'Sailing ship',place:'Mercury Lake',page:'city',visit:{location:'lake'}},
    newest && {slot:slotAt(newest.builtAt),title:newest.name,place:newest.district,page:'city',visit:buildingVisit(newest)}
  ].filter(Boolean).sort((a,b)=>b.slot-a.slot);
  return {
    now:live?.rocky ?? null,
    making:progress?.creation ? {...progress.creation,finished:progress.finished} : progress?.projects?.[0],
    learning: learning?.title ? {...learning,active:studying && learning.slot===world?.slot} : null,
    recent:works[0] ?? null,
    ricky:live?.ricky ?? null
  };
}
