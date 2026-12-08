import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Ban, Brain, Compass, Heart, MessageCircle, Microscope, Sparkles, TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { StudioTeaser } from './studio-view.jsx';

const ago = value => {
  if (!value) return 'not yet';
  const seconds = Math.max(0, (Date.now() - Date.parse(value)) / 1000);
  if (seconds < 90) return 'just now';
  if (seconds < 3600) return Math.round(seconds / 60) + ' min ago';
  if (seconds < 172800) return Math.round(seconds / 3600) + ' h ago';
  return Math.round(seconds / 86400) + ' days ago';
};
const day = value => new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const modeNames = { suggest: 'You asked', curated: 'Curiosity pick', follow: 'Followed a thread', random: 'Random pick', search: 'Hobby dig', trending: 'In the news', story: 'Real story', dive: 'Deep dive' };
const trends = {
  rising: { icon: TrendingUp, text: 'Growing' },
  fading: { icon: TrendingDown, text: 'Fading' },
  steady: { icon: Minus, text: 'Steady' }
};

function useInterests() {
  const [state, setState] = useState({ data: null, error: false });
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function refresh() {
      try {
        const response = await fetch('/api/rocky/interests', { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('Interests request failed');
        const data = await response.json();
        if (!controller.signal.aborted) setState({ data, error: false });
      } catch (error) {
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


function DeepDive({ data }) {
  const dive = data.deepDive ?? { current: null, backburner: null, past: [], leading: null };
  const { current, backburner, past, leading } = dive;
  const percent = item => item.angles.total ? Math.round(item.angles.done / item.angles.total * 100) : 0;
  return <section className="deep-dive" aria-label="Current deep dive">
    <h2 className="mind-heading"><Microscope size={15}/> Current deep dive</h2>
    {current ? <article className="record deep-dive-card">
      <div className="record-date"><span>{current.source === 'suggest' ? 'You asked for this' : current.source === 'adjacent' ? 'Grew out of the last one' : 'Grabbed him while exploring'}{current.interestLabel && ' · ' + current.interestLabel}</span>
        <span>day {current.daysIn + 1} · started {day(current.startedAt)}</span></div>
      <h2><a href={current.url} target="_blank" rel="noopener noreferrer">{current.topic} <ArrowUpRight size={14}/></a></h2>
      {current.description && <p className="dive-sub">{current.description}</p>}
      <p className="why"><strong>Why it grabbed him:</strong> {current.why}</p>
      {current.planning ? <p className="mind-note">Working out a plan of angles on his next visit.</p> : <>
        <div className="bar-row"><span>{current.angles.done} of {current.angles.total} angles</span><div className="bar"><i style={{ width: Math.max(3, percent(current)) + '%' }}/></div><small>{percent(current)}%</small></div>
        {current.recent.length > 0 && <><h3 className="dive-h">Recent finds</h3><ul className="mind-links findings">{current.recent.map(item => <li key={item.url + item.at}>
          <a href={item.url} target="_blank" rel="noopener noreferrer">{item.title} <ArrowUpRight size={12}/></a>
          <small>{item.label} · {ago(item.at)}{item.note ? ' · ' + item.note.slice(0, 140) : ''}</small></li>)}</ul></>}
        <details className="dive-angles"><summary>Angles covered ({current.covered.length}) and still to go ({current.toGo.length})</summary>
          {current.covered.length > 0 && <ul className="mind-links">{current.covered.map(item => <li key={'c' + item.url + item.at}>✓ {item.label}: <a href={item.url} target="_blank" rel="noopener noreferrer">{item.title}</a></li>)}</ul>}
          {current.toGo.length > 0 && <ul className="mind-links dive-todo">{current.toGo.map((item, i) => <li key={'t' + i}>○ {item.label}</li>)}</ul>}
        </details></>}
      {backburner && <p className="mind-note">On the back burner: <a href={backburner.url} target="_blank" rel="noopener noreferrer">{backburner.topic}</a> ({backburner.angles.done}/{backburner.angles.total} angles).</p>}
    </article> : <article className="record deep-dive-card empty-dive">
      <h2>No fascination yet</h2>
      <p>He’s exploring real stories, people, places and events until one grabs him enough to dive into properly.</p>
      {leading ? <p className="why"><strong>Leading candidate:</strong> <a href={leading.url} target="_blank" rel="noopener noreferrer">{leading.topic} <ArrowUpRight size={12}/></a>
        {leading.description ? ` (${leading.description})` : ''} · strength {leading.score}{leading.related > 0 ? `, ${leading.related} related read${leading.related === 1 ? '' : 's'} in one visit` : ''}. {leading.why}</p>
        : <p className="mind-note">Nothing has stood out yet.</p>}
    </article>}
    {past.length > 0 && <><h3 className="dive-h">Past deep dives</h3><ol className="decision-feed past-dives">{past.map(item => <li key={item.id}>
      <div className="record-date"><span>{item.status === 'done' ? 'Wrapped up' : 'Let go'}{item.interestLabel && ' · ' + item.interestLabel}</span><span>{day(item.startedAt)} to {day(item.endedAt)} · {item.days} days · {item.angles.done}/{item.angles.total} angles</span></div>
      <a href={item.url} target="_blank" rel="noopener noreferrer">{item.topic} <ArrowUpRight size={12}/></a>
      {item.summary && <p className="why">{item.summary}</p>}
    </li>)}</ol></>}
  </section>;
}

export function InterestsView({ Link, habits = [] }) {
  const { data, error } = useInterests();
  if (!data) return <>
    <header className="page-intro inner"><div className="ui-label"><Brain size={15}/> Inside Rocky’s head</div><h1>Interests</h1>
      <p>What Rocky is curious about, and what he has decided to look into.</p></header>
    <div className="empty">{error ? 'Couldn’t reach Rocky’s notes just now. Trying again…' : 'Reading Rocky’s notes…'}</div></>;
  const { interests, hobbies, emerging, now, activity, feed, recentTopics, rules } = data;
  const guidance = data.guidance ?? { suggestions: [], avoiding: [] };
  const practiceById=new Map(habits.map(habit=>[habit.id,habit]));
  const top = Math.max(1, ...interests.map(item => item.score));
  const active = hobbies.filter(item => item.status === 'active');
  const lapsed = hobbies.filter(item => item.status !== 'active');
  return <div className="interests-page">
    <header className="page-intro inner"><div className="ui-label"><Brain size={15}/> Inside Rocky’s head</div><h1>Interests</h1>
      <p>What Rocky is curious about, what has become a hobby, and what he has decided to look into next. Updates every 30 seconds.</p></header>
    <DeepDive data={data}/>
    {Link && <StudioTeaser Link={Link}/>}

    <section className="mind-now" aria-label="What Rocky is investigating">
      <div className="mind-now-main">
        <span className="research-step"><Sparkles size={12}/> {now.reading ? 'Reading right now' : 'Last thing he looked into'}</span>
        {(now.reading ?? feed[0]) ? <>
          <h2><a href={(now.reading ?? feed[0]).url} target="_blank" rel="noopener noreferrer">{(now.reading ?? feed[0]).title} <ArrowUpRight size={14}/></a></h2>
          <p>{(now.reading ?? feed[0]).reason}</p>
          <small>{ago((now.reading ?? feed[0]).at)}</small></> : <p>He hasn’t picked anything to read yet.</p>}
      </div>
      <div className="mind-now-next">
        <span className="research-step"><Compass size={12}/> Deciding what’s next</span>
        <p>{now.next ? <>Leaning towards <strong>{now.next.label}</strong>.</> : 'No particular leaning yet.'}{now.want && <> He wants to {now.want.replace(/^to /, '')}.</>}</p>
      </div>
      <dl className="mind-stats">
        <div><dt>Last 24h</dt><dd>{activity.studies24h}</dd></div>
        <div><dt>Last 7 days</dt><dd>{activity.studies7d}</dd></div>
        <div><dt>Facts kept</dt><dd>{data.stats.knowledge}</dd></div>
        <div><dt>Used in chat</dt><dd>{data.stats.recalled}</dd></div>
      </dl>
    </section>

    {(guidance.suggestions.length > 0 || guidance.avoiding.length > 0) && <>
      <h2 className="mind-heading"><MessageCircle size={15}/> What you’ve steered</h2>
      <div className="mind-grid">
        {guidance.suggestions.map(item => <article className={'record guidance ' + item.status} key={'s' + item.id}>
          <div className="record-date"><span>You asked me to look into…</span><span>{ago(item.askedAt)}</span></div>
          <h2>{item.topic}</h2>
          {item.reason && <p>Because {item.reason.replace(/^(because|since)\s+/i, '')}.</p>}
          <p className="guidance-status">{item.status === 'done' ? <>Done: I read <a href={item.readUrl} target="_blank" rel="noopener noreferrer">{item.readTitle} <ArrowUpRight size={12}/></a> {ago(item.resolvedAt)}.</>
            : item.status === 'unfound' ? 'I couldn’t find anything readable on it, so I let it go.' : 'On my list for my next study visit.'}</p>
          {item.rockyThought && <p className="guidance-thought">Rocky: “{item.rockyThought}”</p>}
        </article>)}
        {guidance.avoiding.map(item => <article className="record guidance avoiding" key={'a' + item.id}>
          <div className="record-date"><span><Ban size={11}/> Steering clear of…</span><span>{ago(item.askedAt)}</span></div>
          <h2>{item.topic}</h2>
          {item.reason && <p>Because {item.reason.replace(/^(because|since)\s+/i, '')}.</p>}
          <p className="guidance-status">Filtered out of what I pick and what I follow, and its interest score is pushed down.</p>
          {item.rockyThought && <p className="guidance-thought">Rocky: “{item.rockyThought}”</p>}
        </article>)}
      </div>
    </>}

    <h2 className="mind-heading"><Heart size={15}/> Hobbies</h2>
    {active.length || lapsed.length ? <div className="mind-grid">{[...active, ...lapsed].map(item => { const habit=practiceById.get(item.id); return <article className={'record hobby ' + item.status} key={item.id}>
      <div className="record-date"><span>{item.status === 'active' ? 'Active hobby' : 'On a break'}</span><span>formed {day(item.formedAt)}</span></div>
      <h2>{item.label}</h2>
      {habit ? <p className="hobby-practice"><strong>{habit.count} {habit.count===1?'outing':'outings'}</strong> · {habit.activity} at {habit.where}, {ago(habit.at)}.</p> : <p>Built up from {item.sources} sources. He hasn’t practiced this pastime in the ward yet.</p>}
      {item.evidence.length > 0 && <ul className="mind-links">{item.evidence.map(e => <li key={e.url}><a href={e.url} target="_blank" rel="noopener noreferrer">{e.title} <ArrowUpRight size={12}/></a></li>)}</ul>}
    </article>; })}</div> : <div className="empty">No hobbies yet. They form once an area has built up enough.</div>}
    {emerging.length > 0 && <div className="emerging">
      <p className="mind-note">Becomes a hobby at {rules.hobbyFormScore} interest from at least {rules.hobbyFormSources} different sources. Building up:</p>
      {emerging.map(item => <div className="bar-row" key={item.id}>
        <span>{item.label}</span>
        <div className="bar"><i style={{ width: Math.max(3, item.progress * 100) + '%' }}/></div>
        <small>{item.score}/{item.needScore} · {item.sources}/{item.needSources}</small></div>)}
    </div>}

    <h2 className="mind-heading"><Brain size={15}/> Interests</h2>
    <div className="interest-list">{interests.map(item => {
      const trend = trends[item.trend] ?? trends.steady;
      const Trend = trend.icon;
      return <article className="interest-row" key={item.id}>
        <div className="interest-top"><h3>{item.label}</h3><span className={'trend ' + item.trend}><Trend size={13}/> {trend.text}</span></div>
        <div className="bar"><i style={{ width: Math.max(3, item.score / top * 100) + '%' }}/></div>
        <p className="interest-meta">strength {item.score} · {item.studies24h} read today · {item.studies7d} this week · last {ago(item.lastLearnedAt)}{item.fromVisitors > 0 && ` · ${item.fromVisitors} from visitors`}</p>
        {item.example && <a href={item.example.url} target="_blank" rel="noopener noreferrer">{item.example.title} <ArrowUpRight size={12}/></a>}
      </article>;
    })}</div>
    {!interests.length && <div className="empty">He hasn’t read enough yet to have favourites.</div>}

    <h2 className="mind-heading"><Compass size={15}/> What he decided to read, and why</h2>
    {feed.length ? <ol className="decision-feed">{feed.map(item => <li key={item.url + item.at}>
      <div className="record-date"><span>{modeNames[item.mode] ?? 'Reading'}{item.interestLabel && ' · ' + item.interestLabel}</span><span>{ago(item.at)}</span></div>
      <p className="why">{item.reason}</p>
      <a href={item.url} target="_blank" rel="noopener noreferrer">{item.title} <ArrowUpRight size={12}/></a>
    </li>)}</ol> : <div className="empty">No reading decisions recorded yet. The next research visit will show up here.</div>}

    <h2 className="mind-heading">Recent findings</h2>
    {recentTopics.length ? <ul className="mind-links findings">{recentTopics.map(item => <li key={item.url}>
      <a href={item.url} target="_blank" rel="noopener noreferrer">{item.title} <ArrowUpRight size={12}/></a>
      <small>{item.origin === 'chat' ? 'asked by a visitor' : 'researched'} · {ago(item.learnedAt)}</small></li>)}</ul> : <div className="empty">Nothing saved yet.</div>}
  </div>;
}
