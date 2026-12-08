import React, { useEffect, useState } from 'react';
import { ArrowUpRight, CircleHelp, GitBranch, GraduationCap, Sprout, TrendingUp } from 'lucide-react';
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
    <p className="learn-q">“{item.question}”</p>
    <p>{item.summary}</p>
    {item.reaction && item.kind !== 'skim' && <p className="learn-reaction">{item.reaction}</p>}
    <footer>
      {item.parent && <span><GitBranch size={11}/> from {item.parent}</span>}
      <span className="learn-sure" title="How sure he is">{Math.round((item.confidence ?? 0) * 100)}% sure</span>
      {item.url && <a href={item.url} target="_blank" rel="noopener noreferrer">{item.source?.split(' · ')[0] ?? 'Source'} <ArrowUpRight size={11}/></a>}
    </footer>
  </article>;
}

export function LearningView() {
  const { data, error } = useLearning();
  if (!data) return <p className="phone-empty">{error ? 'His notebook is out of reach right now.' : 'Opening his notebook…'}</p>;
  const { now, recent, topics, faded, questions, growth, stats } = data;
  const past = recent.filter(item => item.id !== now?.id);
  if (!recent.length) return <p className="phone-empty">Rocky hasn’t had a learning session yet. He picks his own questions, so give him a bit.</p>;
  return <div className="phone-page learning-page">
    {now ? <Lesson item={now} now/> : <section className="learn-idle">
      <GraduationCap size={16}/><p>Not studying right now. Last session was {recent[0].topic}, {ago(recent[0].at)}.</p>
    </section>}

    <p className="learn-stats">{stats.today} lesson{stats.today === 1 ? '' : 's'} today · {stats.topics} topics · deepest {stats.deepest}</p>

    {growth.length > 0 && <section aria-label="How learning changed him">
      <h3 className="learn-h">How it’s changing him</h3>
      <ul className="learn-growth">{growth.slice(0, 6).map(item => {
        const Icon = growthIcons[item.kind] ?? TrendingUp;
        return <li key={item.at + item.text} className={item.kind}><Icon size={13}/><span>{item.text}</span><time>{ago(item.at)}</time></li>;
      })}</ul>
    </section>}

    <section aria-label="Recent discoveries">
      <h3 className="learn-h">Recent discoveries</h3>
      <div className="learn-list">{past.slice(0, 6).map(item => <Lesson key={item.id} item={item}/>)}</div>
    </section>

    <section aria-label="What he knows">
      <h3 className="learn-h">What he knows</h3>
      <ul className="learn-topics">{topics.slice(0, 14).map(topic => <li key={topic.slug}>
        <div><b>{topic.label}</b>{topic.parentLabel && <small><GitBranch size={10}/> {topic.parentLabel}</small>}</div>
        <Depth value={topic.depth}/>
      </li>)}</ul>
      {faded.length > 0 && <p className="learn-faded">Drifted away from: {faded.map(item => item.label).join(', ')}</p>}
    </section>

    {questions.length > 0 && <section aria-label="Questions he still has">
      <h3 className="learn-h">Still wondering</h3>
      <ul className="learn-questions">{questions.slice(0, 4).map(item => <li key={item.question}><CircleHelp size={13}/><span>{item.question}</span></li>)}</ul>
    </section>}
  </div>;
}
