import React, { useEffect, useState } from 'react';
import { ArrowUpRight, CircleHelp, GitBranch, Sprout, TrendingUp } from 'lucide-react';
import './learning.css';

// The Learning app: what Rocky is learning now, what he found out, the topics he knows (and how deep), and how it changed him.
// Read-only like the rest of the phone: he picks every topic himself.
const ago = value => {
  const seconds = Math.max(0, (Date.now() - Date.parse(value)) / 1000);
  if (seconds < 90) return 'just now';
  if (seconds < 3600) return Math.round(seconds / 60) + ' min ago';
  if (seconds < 86400) return Math.round(seconds / 3600) + ' h ago';
  return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};
const growthIcons = { interest: TrendingUp, hobby: Sprout, 'new-topic': GitBranch, trait: TrendingUp, faded: TrendingUp };

function useLearning() {
  const [state, setState] = useState({ data: null, error: false });
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function refresh() {
      try {
        const response = await fetch('/api/rocky/learning', { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('Learning request failed');
        const data = await response.json();
        if (!controller.signal.aborted) setState({ data, error: false });
      } catch {
        if (!controller.signal.aborted) setState(previous => ({ ...previous, error: true }));
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 30000);
      }
    }
    refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, []);
  return state;
}

const Depth = ({ value }) => <span className="learn-depth" aria-label={`Depth ${value}`} title={`${value} session${value === 1 ? '' : 's'} on this`}>
  {Array.from({ length: 5 }, (_, i) => <i key={i} className={i < Math.min(5, value) ? 'on' : ''}/>)}
</span>;

function Lesson({ item, now = false }) {
  return <article className={'learn-card' + (now ? ' now' : '') + (item.kind === 'skim' ? ' skim' : '')}>
    <header><span>{now ? 'Learning now' : item.kindLabel}{item.place && ` · ${item.place}`}</span><time>{ago(item.at)}</time></header>
    <h3>{item.topic}</h3>
    <dl className="learn-details">
      {item.question && <div><dt>His question</dt><dd>{item.question}</dd></div>}
      <div><dt>Why he looked into it</dt><dd>{item.reason || (item.parent ? `It came up while he was reading about ${item.parent}.` : 'He didn’t record a reason for this entry.')}</dd></div>
      <div><dt>His takeaway</dt><dd>{item.summary}</dd></div>
    </dl>
    {item.reaction && item.kind !== 'skim' && <p className="learn-reaction">{item.reaction}</p>}
    {item.sources?.length > 1 && <details className="learn-overview learn-sources">
      <summary>{item.sources.length} sources he read</summary>
      {item.sources.map(page=><div key={page.url}>
        <a href={page.url} target="_blank" rel="noopener noreferrer">{page.source ?? page.title} <ArrowUpRight size={11}/></a>
        <p>{page.excerpt}</p>
      </div>)}
    </details>}
    <footer>
      {item.parent && <span><GitBranch size={11}/> from {item.parent}</span>}
      {item.reference && <a href={item.reference} target="_blank" rel="noopener noreferrer">Visual reference <ArrowUpRight size={11}/></a>}
      {item.url && !(item.sources?.length > 1) && <a href={item.url} target="_blank" rel="noopener noreferrer">{item.source?.split(' · ')[0] ?? 'Source'} <ArrowUpRight size={11}/></a>}
    </footer>
  </article>;
}

const artefactSubjects={art:'Art',history:'History',science:'Science',music:'Music'};

function ArtefactLesson({ item }) {
  return <article className="learn-card">
    <header><span>{item.understoodAt ? 'Artefact lesson' : 'Found by Ricky'}</span></header>
    <h3>{item.title}</h3>
    <dl className="learn-details">
      <div><dt>{item.understoodAt ? 'What he understood' : 'What Ricky brought him'}</dt>
        <dd>{item.understoodAt ? item.lesson : item.clue}</dd></div>
      {item.applied && <div><dt>How he used it</dt><dd>{item.applied.text}</dd></div>}
      {item.understoodAt && !item.applied && <div><dt>Next</dt><dd>He hasn’t used the idea yet.</dd></div>}
    </dl>
  </article>;
}

export function LearningView({ artefacts=[], life, onDetails }) {
  const { data, error } = useLearning();
  const [subject,setSubject]=useState('all');
  const [limit,setLimit]=useState(5);
  if (!data && !artefacts.length) return <p className="phone-empty">{error ? 'His notebook is out of reach right now.' : 'Opening his notebook…'}</p>;
  const {now,recent=[],topics=[],faded=[],questions=[],growth=[],stats={}}=data ?? {};
  const groups=new Map();
  for (const item of recent) groups.set(item.area ?? 'other',item.areaLabel ?? 'Other');
  for (const item of artefacts) {
    const area=item.area ?? 'other';
    if (!groups.has(area)) groups.set(area,artefactSubjects[area] ?? 'Other');
  }
  const subjects=[...groups].sort((a,b)=>a[1].localeCompare(b[1]));
  const selected=groups.has(subject) ? subject : 'all';
  const matches=item=>selected==='all' || (item.area ?? 'other')===selected;
  const notes=recent.filter(matches);
  const current=notes.find(item=>item.id===now?.id) ?? notes[0];
  const past=notes.filter(item=>item.id!==current?.id);
  const finds=artefacts.filter(matches).reverse();
  const changes=growth.filter(item=>['interest','hobby','trait','faded'].includes(item.kind)).slice(0,3);
  const turningPoint=life?.turningPoints?.[0];
  const applied=life?.pursuits?.find(item=>item.result);
  return <div className="phone-page learning-page">
    {subjects.length>0 && <label className="learn-subject-control">Subject
      <select value={selected} onChange={event=>{setSubject(event.target.value);setLimit(5);}}>
        <option value="all">All subjects</option>
        {subjects.map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select>
    </label>}
    {current && <Lesson item={current} now={current.id===now?.id}/>}
    <section className="thought-card soft" aria-label="Personality changes">
      <h3>How learning has changed him</h3>
      {turningPoint?.text && <p><strong>Changed his mind</strong> · {turningPoint.text}</p>}
      {applied && <p><strong>Put it into practice</strong> · {applied.result}</p>}
      {changes.length>0 && <ul className="learn-growth">{changes.map(item=>{
        const Icon=growthIcons[item.kind] ?? TrendingUp;
        return <li key={item.at+item.text} className={item.kind}><Icon size={13}/><span>{item.text}</span><time>{ago(item.at)}</time></li>;
      })}</ul>}
      {!turningPoint?.text && !applied && changes.length===0 && <p>No personality changes from learning have been recorded yet.</p>}
    </section>
    {past.length>0 && <section className="learn-list" aria-label="Earlier research">
      <h3 className="learn-h">Earlier research</h3>
      {past.slice(0,limit).map(item=><Lesson key={item.id} item={item}/>)}
      {past.length>limit && <button type="button" className="phone-text-link" onClick={()=>setLimit(limit+5)}>Show more research</button>}
    </section>}
    {finds.length>0 && <details className="learn-overview">
      <summary>Artefacts from Ricky</summary>
      <div className="learn-list">{finds.map(item=><ArtefactLesson key={item.id} item={item}/>)}</div>
    </details>}
    {!current && !finds.length && <p className="phone-empty">There are no saved learning notes yet.</p>}
    <details className="learn-overview">
      <summary>Topics, interests and open questions</summary>
      {onDetails && <div className="phone-extra-links">
        <button type="button" className="phone-text-link" onClick={()=>onDetails('interests')}>Interests</button>
        <button type="button" className="phone-text-link" onClick={()=>onDetails('hobbies')}>Hobbies</button>
      </div>}
      {stats.lessons>0 && <p className="learn-stats">{stats.today} today · {stats.topics} topics</p>}

    {(topics.length > 0 || faded.length > 0) && <section aria-label="What he knows">
      <h3 className="learn-h">What he knows</h3>
      <ul className="learn-topics">{topics.slice(0, 14).map(topic => <li key={topic.slug}>
        <div><b>{topic.label}</b>{topic.parentLabel && <small><GitBranch size={10}/> {topic.parentLabel}</small>}</div>
        <Depth value={topic.depth}/>
      </li>)}</ul>
      {faded.length > 0 && <p className="learn-faded">Drifted away from: {faded.map(item => item.label).join(', ')}</p>}
    </section>}

    {questions.length > 0 && <section aria-label="Questions he still has">
      <h3 className="learn-h">Still wondering</h3>
      <ul className="learn-questions">{questions.slice(0, 4).map(item => <li key={item.question}><CircleHelp size={13}/><span>{item.question}</span></li>)}</ul>
    </section>}
    </details>
  </div>;
}
