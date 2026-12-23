import { artStyles, techniqueFromTitle } from '../src/art-studies.js';

export const compositions=['close','open','off-center'];
export const gameRules=['tradeoff','feedback','sequence'];
export const practiceText=(value,length)=>typeof value==='string' ? value.trim().replace(/\s+/g,' ').slice(0,length) : '';
const common=new Set(['this','that','from','want','make','with','project','learn','trying','about','looking','testing']);
const termsOf=value=>(practiceText(value,900).toLowerCase().match(/[a-z0-9]{4,}/g) ?? []).filter(word=>!common.has(word));

export function saveInsight(life,lesson) {
  if (!lesson?.url || !lesson.summary) return;
  const insight={at:lesson.at,title:lesson.title,area:lesson.area,summary:lesson.summary,reaction:lesson.reaction,url:lesson.url,reference:lesson.reference,thumbnail:lesson.thumbnail,visual:lesson.visual,
    style:techniqueFromTitle(lesson.title) ?? techniqueFromTitle(lesson.topic)};
  life.insights=[insight,...(life.insights ?? []).filter(item=>item.title!==insight.title)].slice(0,12);
}

export async function restoreInsights(db,life) {
  if (life.insightsRestored) return;
  const notes=await db.prepare(`SELECT l.slot AS at,t.name AS title,t.label AS topic,t.area,l.summary,l.reaction,l.url
    FROM rocky_learnings l JOIN rocky_topics t ON t.slug=l.topic WHERE l.url IS NOT NULL AND l.kind<>'skim'
    ORDER BY l.slot DESC LIMIT 10`).all().catch(()=>null);
  if (!notes) return;
  life.insightsRestored=true;
  for (const lesson of (notes.results ?? []).reverse()) saveInsight(life,lesson);
  saveInsight(life,life.lesson);
}

export function practiceSource(life,step,subject,kind) {
  const latest=life.lesson?.url ? {...life.lesson,style:techniqueFromTitle(life.lesson.title)} : null;
  const insights=[...(life.insights ?? []),latest].filter(Boolean);
  const explicit=insights.find(item=>Number.isSafeInteger(step?.study) && item.at===step.study);
  if (explicit) return explicit;
  const title=subject?.toLowerCase();
  const exact=insights.find(item=>title && item.title?.toLowerCase()===title);
  if (exact) return exact;
  const query=new Set(termsOf(subject));
  const score=item=>[...new Set(termsOf(item.title))].filter(word=>query.has(word)).length;
  return insights.filter(item=>score(item)>0 && (kind!=='art' || item.style || item.area==='art'))
    .sort((a,b)=>score(b)-score(a) || b.at-a.at)[0] ?? null;
}

export function rememberPractice(state,record) {
  const practice=state.life.practice ?? [];
  state.life.practice=[{...record,at:state.slot},...practice].slice(0,12);
}

export function publicPractice(items=[]) {
  return items.slice(0,5).map(({kind,title,at,parent,change,source,style,rule})=>({kind,title,at,parent,change,source,style,rule}));
}

export function practiceContext(life) {
  return {
    studied:(life.insights ?? []).slice(0,3).map(item=>[item.at,practiceText(item.title,44),practiceText(item.summary,76),item.reference,practiceText(item.reaction,60)]),
    work:(life.practice ?? []).slice(0,3).map(item=>[item.at,item.kind,practiceText(item.title,42),
      practiceText(item.style ? artStyles[item.style]?.name : item.rule,24),practiceText(item.change,64)])
  };
}

// Select older sourced lessons from the durable notebook using the current project's vocabulary.
export async function restoreStudy(db,life,slot) {
  if (!Number.isSafeInteger(slot) || life.insights?.some(item=>item.at===slot)) return;
  try {
    const lesson=await db.prepare("SELECT l.slot AS at,t.name AS title,t.area,l.summary,l.reaction,l.url FROM rocky_learnings l JOIN rocky_topics t ON t.slug=l.topic WHERE l.slot=? AND l.url IS NOT NULL AND l.kind<>'skim' LIMIT 1").bind(slot).first();
    saveInsight(life,lesson);
  } catch (error) {
    if (!/no such table/.test(error?.message ?? '')) console.warn('Workshop lesson could not be restored',error?.name);
  }
}

export async function recallStudies(db, life, subject=null) {
  const phrase=[subject,life.direction?.want,life.direction?.steps[0]?.subject,life.favorite?.title,life.lesson?.title]
    .filter(Boolean).join(' ').toLowerCase();
  const terms=[...new Set(termsOf(phrase))].slice(0,6);
  if (!terms.length) return [];
  const clause="lower(t.name || ' ' || l.summary) LIKE ?";
  try {
    const {results}=await db.prepare(`SELECT l.slot AS at,t.name AS title,t.area,l.summary,l.reaction,l.url
      FROM rocky_learnings l JOIN rocky_topics t ON t.slug=l.topic
      WHERE l.url IS NOT NULL AND l.kind<>'skim' AND (${terms.map(()=>clause).join(' OR ')})
      ORDER BY (${terms.map(()=>clause).join(' + ')}) DESC,l.slot DESC LIMIT 6`)
      .bind(...terms.map(term=>'%'+term+'%'),...terms.map(term=>'%'+term+'%')).all();
    const seen=new Set((life.insights ?? []).map(item=>item.url));
    return (results ?? []).filter(item=>!seen.has(item.url) && seen.add(item.url)).slice(0,3);
  } catch (error) {
    if (!/no such table/.test(error?.message ?? '')) console.warn('Notebook recall unavailable',error?.name);
    return [];
  }
}
