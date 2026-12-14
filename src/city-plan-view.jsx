import { ProjectVisit } from './project-visit.jsx';
import { buildingVisit, fieldVisit, wardVisit } from './project-destination.js';
import { placeOf } from './world-config.js';
import React, { useEffect, useState } from 'react';
import { Building2, Compass, Hammer, Lightbulb, MapPin } from 'lucide-react';

const when = value => value ? new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
const ago = value => {
  if (!value) return '';
  const minutes = Math.round((Date.now() - Date.parse(value)) / 60000);
  if (minutes < 0) return 'in ' + (-minutes < 90 ? -minutes + ' min' : Math.round(-minutes / 60) + ' h');
  if (minutes < 90) return minutes + ' min ago';
  if (minutes < 2880) return Math.round(minutes / 60) + ' h ago';
  return Math.round(minutes / 1440) + ' days ago';
};

function useCity() {
  const [state, setState] = useState({ data: null, error: false });
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function refresh() {
      try {
        const response = await fetch('/api/rocky/city', { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('City request failed');
        const data = await response.json();
        if (!controller.signal.aborted) setState({ data, error: false });
      } catch {
        if (!controller.signal.aborted) setState(previous => ({ ...previous, error: true }));
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 45000);
      }
    }
    refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, []);
  return state;
}

// Rocky's city: what he has built, what is going up, and what he is planning next and why.
export function CityPlanView({ fieldBuilds=[],editing,onVisit }={}) {
  const { data, error } = useCity();
  const intro = <header className="page-intro inner"><div className="ui-label"><Building2 size={15}/> Built by Rocky</div><h1>His city</h1>
    <p>When an interest sticks or turns into a hobby, Rocky decides to build something for it, picks a plot, and opens new districts when he runs out of room. He’s in charge.</p></header>;
  if (!data) return <>{intro}<div className="empty">{error ? 'Couldn’t reach the city planners just now. Trying again…' : 'Unrolling the plans…'}</div></>;
  const { buildings, underConstruction, plan, considering, districts, log, rules, ward, garden=[] } = data;
  const open = buildings.filter(b => b.stage >= 4);
  return <div className="interests-page city-page">
    {intro}
    {editing && <p className="mind-note"><strong>Rocky discovered he can rework the ward.</strong> “{editing.text}”</p>}
    <section className="mind-now" aria-label="What Rocky is building">
      <div className="mind-now-main">
        <span className="research-step"><Hammer size={12}/> {underConstruction.length ? 'Going up now' : 'Building site'}</span>
        {underConstruction.length ? underConstruction.map(b => <div key={b.id}>
          <h2>{b.name}</h2>
          <div className="bar"><i style={{ width: Math.max(3, b.progress * 100) + '%' }}/></div>
          <p>{b.stageName} · {Math.round(b.progress * 100)}% · ready {ago(b.readyAt)} · {b.district}</p>
          <p className="why">“{b.reason}”</p>
          <ProjectVisit visit={buildingVisit(b)} onVisit={onVisit}/>
        </div>) : <p>Nothing under construction right now.</p>}
      </div>
      <div className="mind-now-next">
        <span className="research-step"><Lightbulb size={12}/> Planning next</span>
        {plan ? <p><strong>{plan.name}</strong>, a {plan.kindLabel?.toLowerCase()} for {plan.interestLabel}. “{plan.reason}”{plan.why && <> ({plan.why}.)</>} Breaks ground {ago(plan.breaksGroundAfter)} at the earliest.</p>
          : considering ? <p>Nothing settled. Closest so far: <strong>{considering.label}</strong> ({Math.round(considering.progress * 100)}% of the way) — {considering.note}{considering.kind && `, probably a ${considering.kind.toLowerCase()}`}.</p>
          : <p>No plans yet. Once an interest properly hooks him, it gets a building.</p>}
      </div>
      <dl className="mind-stats">
        <div><dt>Built</dt><dd>{open.length}</dd></div>
        <div><dt>Going up</dt><dd>{underConstruction.length}</dd></div>
        <div><dt>Districts</dt><dd>{districts.length}</dd></div>
        <div><dt>Max a day</dt><dd>{rules.perDay}</dd></div>
      </dl>
    </section>

    <h2 className="mind-heading"><Building2 size={15}/> What he’s built</h2>
    {open.length ? <div className="mind-grid">{open.map(b => <article className="record hobby active" key={b.id}>
      <div className="record-date"><span>{b.kindLabel} · {b.district}</span><span>opened {when(b.builtAt)}</span></div>
      <h2>{b.name}</h2>
      <p>“{b.reason}”</p>
      <ProjectVisit visit={buildingVisit(b)} onVisit={onVisit}/>
      <small>For his {b.origin === 'hobby' ? 'hobby' : 'interest in'} {b.interestLabel}. Started {when(b.startedAt)}.</small>
    </article>)}</div> : <div className="empty">Nothing finished yet.</div>}

    <h2 className="mind-heading"><MapPin size={15}/> Districts</h2>
    {districts.length ? <p className="mind-note">{districts.map(d => d.name).join(' · ')}. New districts open off the ends of the main roads, {rules.plotsPerDistrict} plots each.</p>
      : <p className="mind-note">Only the first district so far. His first building opens Eastside, off the east end of the main road.</p>}

    <h2 className="mind-heading"><Compass size={15}/> How he decides</h2>
    <p className="mind-note">Every active hobby earns a building, and so does any subject that reaches strength {rules.interestScore} from {rules.interestSources} sources and {Math.round(rules.interestShare * 100)}% of his reading. He picks the kind from what he’s actually been reading (pulsars make an observatory, octopuses an aquarium), names it after a topic, thinks it over for {rules.planMinutes} minutes, then builds: {rules.buildHours[0]}–{rules.buildHours[1]} hours, one site at a time, at most {rules.perDay} new buildings a day, {rules.maxBuildings} in total. No AI is used for any of it.</p>

    <h2 className="mind-heading">Lakeside Garden</h2>
    <p className="mind-note">{garden.length ? `${garden.length} ${garden.length===1?'addition':'additions'} along the lakeside path. Rocky plants, moves on, and clears space when he feels like a change.` : 'Rocky has room to change the path beside Mercury Lake.'}</p>
    {(ward?.works?.length > 0 || ward?.lake) && <section>
      <h2 className="mind-heading">Changes around the ward</h2>
      <ol className="decision-feed">{[...(ward.lake ? [ward.lake] : []), ...(ward.works ?? [])].map(item => <li key={item.kind+item.target}>
        <h3>{item.kind==='ship' ? ['','Lake survey','New inlet','Sailing ship'][item.stage] : item.kind==='architecture' ? 'Roof remodel' : ({paint:'Repaint',graffiti:'Street art',stencil:'Stencil',banner:'Banner',awning:'Rain shelter'})[item.kind]}</h3>
        <p>{item.result}</p>
        <p>{item.reason}</p>
        <ProjectVisit visit={wardVisit(item)} onVisit={onVisit}/>
        {item.url && <a href={item.url} target="_blank" rel="noopener noreferrer">{item.title}</a>}
      </li>)}</ol>
    </section>}
    {fieldBuilds.length>0 && <section>
      <h2 className="mind-heading">Projects outside</h2>
      <ol className="decision-feed">{[...fieldBuilds].reverse().map(item=><li key={item.id}>
        <h3>{item.title ?? item.kind[0].toUpperCase()+item.kind.slice(1)}</h3><p>Near {placeOf(item.location)?.name ?? 'the ward'}</p>
        <ProjectVisit visit={fieldVisit(item)} onVisit={onVisit}/>
      </li>)}</ol>
    </section>}
    {log.length > 0 && <>
      <h2 className="mind-heading">City log</h2>
      <ol className="decision-feed">{log.map(item => <li key={item.at + item.text}><div className="record-date"><span>{when(item.at)}</span></div><p className="why">{item.text}</p></li>)}</ol>
    </>}
  </div>;
}
