import { artStyles, techniqueFromTitle } from '../src/art-studies.js';

export const compositions=['close','open','off-center'];
export const gameRules=['tradeoff','feedback','sequence'];
export const practiceText=(value,length)=>typeof value==='string' ? value.trim().replace(/\s+/g,' ').slice(0,length) : '';

export function saveInsight(life,lesson) {
  if (!lesson?.url || !lesson.summary) return;
  const insight={at:lesson.at,title:lesson.title,area:lesson.area,summary:lesson.summary,url:lesson.url,reference:lesson.reference,thumbnail:lesson.thumbnail,visual:lesson.visual,
    style:techniqueFromTitle(lesson.title) ?? techniqueFromTitle(lesson.topic)};
  life.insights=[insight,...(life.insights ?? []).filter(item=>item.title!==insight.title)].slice(0,12);
}

export async function restoreInsights(db,life) {
  if (life.insightsRestored) return;
  const notes=await db.prepare(`SELECT l.slot AS at,t.name AS title,t.label AS topic,t.area,l.summary,l.url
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
  return insights.find(item=>title && item.title?.toLowerCase()===title) ??
    (kind==='art' ? insights.find(item=>item.style) : null);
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
    studied:(life.insights ?? []).slice(0,3).map(item=>[item.at,practiceText(item.title,44),practiceText(item.summary,76),item.reference]),
    work:(life.practice ?? []).slice(0,3).map(item=>[item.at,item.kind,practiceText(item.title,42),
      practiceText(item.style ? artStyles[item.style]?.name : item.rule,24),practiceText(item.change,64)])
  };
}
