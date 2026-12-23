import { publicMemories, publicMind } from './cognition.js';
import { publicCharacterSheet } from './character-sheet.js';
import { creatorTraits } from './life.js';
import { publicProjects } from './lifework.js';
import { publicIntentions } from './intentions.js';
import { cachedProfile } from './interests.js';
import { listDrawings } from './drawings.js';
import { installationReport } from './installations.js';
import { releaseReport } from './releases.js';
import { operator } from './operator.js';
import { residentMemory } from './resident.js';
import { publicProject, workshopRows } from './workshop.js';
import { placeOf, pet, rocky } from '../src/world-config.js';

export const publicStateSections={now:45,feed:90,mind:90,memories:180,who:300,interests:300,projects:90,creations:180};
const latestActivity=db=>db.prepare('SELECT a.slot,a.kind,a.sentence,t.location,t.created_at FROM activity a JOIN ticks t USING(slot) ORDER BY a.slot DESC LIMIT 1').first();
const optional=async statement=>{
  try { return (await statement.all()).results; }
  catch (error) { if (!/no such table:/.test(error?.message ?? '')) throw error; return []; }
};

function current(state,activity) {
  if (!state && !activity) return null;
  return {slot:state?.slot ?? activity.slot,at:activity?.created_at ?? null,action:state?.experience?.action ?? activity?.kind ?? null,
    place:state?.experience?.place ?? placeOf(activity?.location)?.name ?? null,
    activity:state?.experience?.activity ?? activity?.sentence ?? null,energy:state?.energy ?? null,mood:state?.life?.mood?.kind ?? null,
    intention:state?.life?.direction?.steps[0]?.doing ?? state?.life?.fieldwork?.want ?? null};
}

function character(state,mind,sheet=null) {
  return {name:rocky.name,creator:{identity:operator.identity,personality:operator.personality,traits:creatorTraits,
    relationships:[{name:pet.name,role:'companion'}]},developed:mind?.traits ?? [],history:mind?.history ?? [],
    currentTraits:state?.life?.traits ?? null,relationship:{name:pet.name,conversations:state?.life?.bond?.talks ?? 0},
    ...(sheet ? {sheet} : {})};
}

export async function publicState(db,section) {
  if (section==='feed') {
    const {results}=await db.prepare('SELECT a.slot,a.kind,a.sentence,t.location,t.created_at FROM activity a JOIN ticks t USING(slot) ORDER BY slot DESC LIMIT 20').all();
    return {events:results};
  }
  if (section==='creations') {
    const [workshop,releases,installations,drawings,tunes]=await Promise.all([
      workshopRows(db),releaseReport(db),installationReport(db),listDrawings(db,12),
      optional(db.prepare("SELECT t.id,t.slot,t.title,t.created_at FROM tunes t JOIN media_files m ON m.kind='tune' AND m.ref=t.id ORDER BY t.id DESC LIMIT 12"))
    ]);
    const contributions=[...releases.releases,...installations].filter(item=>item.commit).map(({slot,title,commit})=>({slot,title,commit}))
      .sort((a,b)=>b.slot-a.slot).slice(0,12);
    return {workshop:workshop.slice(0,12).map(publicProject),releases:releases.releases.map(({slot,title,play,commit})=>({slot,title,play,commit})),
      installations:installations.filter(item=>item.active).map(({slot,title,preview,commit})=>({slot,title,play:preview,commit})),
      drawings:drawings.map(({id,slot,topic,caption,url})=>({id,slot,title:topic,caption,source:url,image:'/media/drawings/'+id+'.png'})),
      tunes:tunes.map(({id,slot,title,created_at})=>({id,slot,title,created_at,play:'/media/music/'+id+'.mp3'})),contributions};
  }
  const state=await residentMemory(db);
  const mind=publicMind(state);
  if (section==='now') return {now:current(state,await latestActivity(db))};
  if (section==='who') return {character:character(state,mind,await publicCharacterSheet(db).catch(()=>null))};
  if (section==='memories') {
    const notebook=await optional(db.prepare(`SELECT l.slot,t.name AS topic,l.question,l.summary,l.url AS source
      FROM rocky_learnings l JOIN rocky_topics t ON t.slug=l.topic WHERE l.url IS NOT NULL
      AND l.kind NOT IN ('visitor','skim') ORDER BY l.slot DESC LIMIT 12`));
    return {memories:publicMemories(state),notebook};
  }
  if (section==='projects') return {projects:state?.life ? publicProjects(state.life) : [],
    intentions:publicIntentions((state?.life?.intentions ?? []).filter(item=>item.source!=='chat'))};
  if (section==='interests') {
    const profile=await cachedProfile(db);
    return {interests:(profile?.interests ?? []).slice(0,12).map(({id,label,score,trend,sources})=>({id,label,score,trend,sources})),
      hobbies:(profile?.hobbies ?? []).map(({id,label,status,strength})=>({id,label,status,strength})),skills:mind?.skills ?? []};
  }
  const [activity,profile,sheet]=await Promise.all([latestActivity(db),cachedProfile(db),publicCharacterSheet(db).catch(()=>null)]);
  return {now:current(state,activity),mind,character:character(state,mind,sheet),
    interests:(profile?.interests ?? []).slice(0,5).map(({label,trend})=>({label,trend})),
    projects:state?.life ? publicProjects(state.life).slice(0,5) : [],
    recent:publicMemories(state).slice(0,6)};
}
