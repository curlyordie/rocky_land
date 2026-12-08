import React, { useState } from 'react';
import { ArrowDownToLine, ArrowUpRight, BookOpen, FlaskConical, Footprints, Music2, Shapes } from 'lucide-react';
import { artStyles } from './art-studies.js';
import { cityLocation, landmarks } from './world-config.js';

const labels = { row:'Rowing trip', learn: 'Research visit', life: 'Daily life', walk: 'Walk', diary: 'Diary entry', research: 'Research note', art: 'Illustration', midi: 'MIDI composition', score: 'Melody score' };
const formatLabels = { svg: 'SVG illustration', mid: 'MIDI composition', js: 'JavaScript score' };
const date = value => new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const clock = value => new Date(value).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

function DateLabel({ value, time = false }) {
  return <time dateTime={value}>{date(value)}{time && ' · ' + clock(value)}</time>;
}

const empties = {
  activity: 'Rocky hasn’t taken a first step yet.', diary: 'Rocky hasn’t written anything yet.',
  research: 'Rocky hasn’t collected any notes yet.', gallery: 'Rocky hasn’t made anything yet.'
};

function Gallery({ rows }) {
  return <div className="gallery-grid">{rows.map(item => {
    const url = `/api/artifacts/${item.slot}`;
    return <article className="gallery-card" key={item.slot}>
      <div className={`artifact-preview ${item.format}`}>
        {item.format === 'svg' ? <img src={url + '/preview'} alt={item.title}/> :
          <div className="score-art"><Music2 size={38}/><span>♪</span><span>♫</span></div>}
      </div>
      <div className="artifact-info"><div><h2>{item.title}</h2><p>{formatLabels[item.format]}</p></div>
        <a href={url} className="download" aria-label={`Download ${item.title}`} title={`Download ${item.title}`}><ArrowDownToLine size={19}/></a></div>
    </article>;
  })}</div>;
}

function ResearchEntry({ item }) {
  const session=item.session;
  const place=landmarks[cityLocation(item.location)]?.name;
  const first=session?.findings?.[0] ?? item;
  const title=first.title ?? item.source.split(' · ')[0];
  const provider=first.fixture ? 'Library note' : first.provider ?? first.source?.split(' · ').at(-1) ?? 'Source';
  return <article className="record research-entry">
    <div className="record-date"><DateLabel value={item.created_at}/>{place && <span>{place}</span>}{session?.artStyle && <span>{artStyles[session.artStyle]?.name}</span>}</div>
    <h2>{title}</h2>
    {session?.view && <div className="research-takeaway"><p>{session.view}</p></div>}
    {first.url && <a href={first.url} target="_blank" rel="noopener noreferrer">{provider} <ArrowUpRight size={13}/></a>}
  </article>;
}

export function Records({ tab, snapshot, status }) {
  const rows = snapshot?.[tab] ?? [];
  return <>
    {!rows.length ? <div className="empty">{snapshot ? empties[tab] : status === 'connecting' ? 'Connecting…' : empties[tab]}</div>
      : tab === 'gallery' ? <Gallery rows={rows}/> :
      <div className={tab === 'activity' ? 'timeline' : tab==='research' ? 'research-grid' : 'record-grid'}>{rows.map(item =>
        tab === 'activity' ? <article className={`timeline-row ${item.kind}`} key={item.slot}>
          <div className="timeline-icon">{['learn','walk'].includes(item.kind) ? <Footprints size={17}/> : item.kind === 'diary' ? <BookOpen size={17}/> :
            item.kind === 'research' ? <FlaskConical size={17}/> : <Shapes size={17}/>}</div>
          <div><h2>{labels[item.kind]}</h2><p>{item.sentence}</p></div><DateLabel value={item.created_at} time/>
        </article> : tab==='research' ? <ResearchEntry key={item.slot} item={item}/> : <article className="record" key={item.slot}>
          <div className="record-date"><DateLabel value={item.created_at}/></div><p>{item.body}</p>
        </article>)}</div>}
  </>;
}


export const journalTabs = [['activity', 'Activity', Footprints], ['diary', 'Diary', BookOpen], ['research', 'Research', FlaskConical], ['gallery', 'Gallery', Shapes]];
export function JournalView({ snapshot, status }) {
  const [tab, setTab] = useState('activity');
  return <div className="journal-page">
    <div className="journal-tabs" role="tablist" aria-label="Journal">
      {journalTabs.map(([id, label, Icon]) => <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'selected' : ''} onClick={() => setTab(id)}><Icon size={14}/>{label}</button>)}
    </div>
    <Records tab={tab} snapshot={snapshot} status={status}/>
  </div>;
}
