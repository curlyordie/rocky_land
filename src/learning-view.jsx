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
    <footer>
      {item.parent && <span><GitBranch size={11}/> from {item.parent}</span>}
      {Number.isFinite(item.confidence) && <span className="learn-sure" title="How sure he is">{Math.round(item.confidence * 100)}% sure</span>}
      {item.url && <a href={item.url} target="_blank" rel="noopener noreferrer">{item.source?.split(' · ')[0] ?? 'Source'} <ArrowUpRight size={11}/></a>}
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

export function LearningView({ artefacts=[] }) {
  const { data, error } = useLearning();
  const [subject,setSubject]=useState('all');
  if (!data && !artefacts.length) return <p className="phone-empty">{error ? 'His notebook is out of reach right now.' : 'Opening his notebook…'}</p>;
  const {now,recent=[],topics=[],faded=[],questions=[],growth=[],stats={}}=data ?? {};
  const groups=new Map();
  for(const item of recent) groups.set(item.area ?? 'other',item.areaLabel ?? 'Other');
  for(const item of artefacts) if(!groups.has(item.area)) groups.set(item.area,artefactSubjects[item.area]);
  const tabs=[['all','All subjects'],...[...groups].sort((a,b)=>a[1].localeCompare(b[1]))];
  const selected=tabs.some(([id])=>id===subject) ? subject : 'all';
  const shown=recent.filter(item=>selected==='all' || (item.area ?? 'other')===selected);
  const current=shown.find(item=>item.id===now?.id);
  const past=shown.filter(item=>item.id!==current?.id);
  if (!recent.length && !artefacts.length) return <p className="phone-empty">There are no saved learning notes yet.</p>;
  return <div className="phone-page learning-page">
    <div className="learn-subjects" role="tablist" aria-label="Subjects" onKeyDown={event=>{
      const step=event.key==='ArrowRight' ? 1 : event.key==='ArrowLeft' ? -1 : 0;
      if (!step && !['Home','End'].includes(event.key)) return;
      event.preventDefault();
      const index=tabs.findIndex(([id])=>id===selected);
      const next=event.key==='Home' ? 0 : event.key==='End' ? tabs.length-1 : (index+step+tabs.length)%tabs.length;
      setSubject(tabs[next][0]);
      event.currentTarget.querySelectorAll('button')[next]?.focus();
    }}>
      {tabs.map(([id,label])=><button key={id} type="button" id={'learn-tab-'+id} role="tab"
        aria-controls="learn-subject-results" aria-selected={selected===id} tabIndex={selected===id ? 0 : -1}
        onClick={()=>setSubject(id)}>{label}</button>)}
    </div>
    <div id="learn-subject-results" role="tabpanel" aria-labelledby={'learn-tab-'+selected} className="learn-list">
      {current && <Lesson item={current} now/>}
      {artefacts.filter(item=>selected==='all' || selected===item.area).slice().reverse().map(item=><ArtefactLesson key={item.id} item={item}/>)}
      {past.map(item=><Lesson key={item.id} item={item}/>)}
    </div>
    <details className="learn-overview">
      <summary>Topics, open questions and progress</summary>
      {stats.lessons > 0 && <p className="learn-stats">{stats.today} lesson{stats.today === 1 ? '' : 's'} today · {stats.topics} topics</p>}

    {growth.length > 0 && <section aria-label="How learning changed him">
      <h3 className="learn-h">How it’s changing him</h3>
      <ul className="learn-growth">{growth.slice(0, 6).map(item => {
        const Icon = growthIcons[item.kind] ?? TrendingUp;
        return <li key={item.at + item.text} className={item.kind}><Icon size={13}/><span>{item.text}</span><time>{ago(item.at)}</time></li>;
      })}</ul>
    </section>}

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
