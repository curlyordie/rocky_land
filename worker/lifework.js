// Persistent project summaries use the same resident snapshot as actions and their results.
const words=value=>new Set((String(value ?? '').toLowerCase().match(/[a-z0-9]{3,}/g) ?? [])
  .filter(word=>!['this','that','with','from','the','and','what','how','want','make','try','another'].includes(word)));
const overlap=(query,value)=>[...words(value)].filter(word=>query.has(word)).length;
const similar=(left,right)=>{
  const a=words(left),b=words(right);
  const common=[...a].filter(word=>b.has(word)).length;
  return common>0 && common/Math.max(a.size,b.size)>=.75;
};
export const projectId=direction=>direction?.started ?? direction?.at;
const historyLimit=12;

export function adoptDirection(life,next,slot) {
  // Parked projects can be picked up after any number of scheduled visits.
  const current=life.direction;
  const projects=life.personalProjects ?? [];
  const requested=Number.isSafeInteger(next.project);
  let prior=requested ? [current,...projects].find(item=>item && projectId(item)===next.project) : next.resume ? current : null;
  if (requested && !prior) return false;
  if (!prior && next.steps.length && current && !current.steps.length && !current.disposition &&
      similar(current.want,next.want) && !current.results.some(result=>result.signature===stepSignature(next.steps[0]))) {
    // An adjusted method can continue the same open project even if the model omitted resume.
    prior=current;
  }
  if (next.disposition && (!prior || next.steps.length || prior.disposition===next.disposition)) return false;
  if (next.disposition==='completed' && !prior.results.some(result=>result.status==='completed')) return false;
  if (!prior && next.steps.length && [current,...projects].some(item=>item &&
      slot-(item.at ?? projectId(item))<72 && similar(item.want,next.want))) {
    return false;
  }
  if (current && projectId(current)!==projectId(prior)) {
    if (current.results?.length) life.directionHistory=[...(life.directionHistory ?? []),...current.results].slice(-4);
    life.personalProjects=[{...current,disposition:current.disposition ?? 'parked'},
      ...projects.filter(item=>projectId(item)!==projectId(current) && projectId(item)!==projectId(prior))].slice(0,historyLimit);
  } else {
    life.personalProjects=projects.filter(item=>projectId(item)!==projectId(prior));
  }
  life.direction={...next,started:projectId(prior) ?? slot,
    horizon:next.horizon ?? prior?.horizon ?? 'today',
    results:prior?.results.slice(-12) ?? []};
  return true;
}

export function stepSignature(step) {
  return JSON.stringify([step.tool,step.subject?.toLowerCase(),step.place,step.point,step.previous,step.id,
    step.study,step.criterion,step.when,step.object,step.parts,step.marks,step.game,step.code,step.rule,step.resource,
    step.color,step.rotation,step.composition,step.radius,step.depth,step.visual]);
}

export function repeatingFailure(life,step,slot) {
  const signature=stepSignature(step);
  const results=[life.direction,...(life.personalProjects ?? [])].flatMap(item=>item?.results ?? []);
  return results.filter(item=>item.signature===signature && item.status==='failed' && slot-item.at<144).length>=2;
}

export function recordProjectOutcome(life,status,slot) {
  if (status==='skipped') return;
  const prior=life.projectMomentum ?? {successes:0,setbacks:0};
  const success=status==='completed';
  life.projectMomentum={
    successes:success ? Math.min(5,prior.successes+1) : Math.max(0,prior.successes-1),
    setbacks:success ? Math.max(0,prior.setbacks-1) : Math.min(5,prior.setbacks+1),
    lastProgress:success ? slot : prior.lastProgress
  };
}

export function projectContext(life) {
  const direction=life.direction;
  const query=words([direction?.want,direction?.steps?.[0]?.subject,life.lesson?.title].filter(Boolean).join(' '));
  const candidates=[
    ...(life.insights ?? []).map(item=>({at:item.at,text:item.title+' · '+item.summary,kind:'research',url:item.url})),
    ...(life.practice ?? []).map(item=>({at:item.at,text:item.title+' · '+item.change,kind:'practice'})),
    ...(life.fieldNotes ?? []).map(item=>({at:item.at,text:item.text,kind:'observation'})),
    ...[direction,...(life.personalProjects ?? [])].flatMap(item=>(item?.results ?? [])
      .filter(result=>result.status!=='skipped').map(result=>({
        at:result.at,text:result.text,kind:result.status ?? 'outcome'
      })))
  ];
  const seen=new Set();
  const relevant=candidates.filter(item=>item.text && !seen.has(item.text) && seen.add(item.text))
    .map(item=>({...item,score:overlap(query,item.text)}))
    .sort((a,b)=>b.score-a.score || b.at-a.at).slice(0,4);
  return {
    projects:(life.personalProjects ?? []).slice(0,4).map(item=>[projectId(item),item.want,item.disposition,item.horizon]),
    evidence:relevant.map(item=>[item.at,item.kind,item.text.slice(0,120)]),
    momentum:life.projectMomentum?.setbacks>=2 ? 'Frustrated by recent failures. Change a method or park the project.' :
      life.projectMomentum?.successes>=2 ? 'Recent work made progress. Consider building on it.' : undefined,
    setbacks:(direction?.results ?? []).filter(result=>result.status==='failed').slice(-2).map(result=>result.text)
  };
}

export function publicProjects(life) {
  return [life.direction,...(life.personalProjects ?? [])].filter(Boolean).map(item=>({
    id:projectId(item),title:item.want,why:item.why,horizon:item.horizon ?? 'today',status:item.disposition ?? 'active',
    steps:item.steps.map(step=>step.doing),
    milestones:item.results.slice(-8).map(({signature,...result})=>result)
  }));
}
