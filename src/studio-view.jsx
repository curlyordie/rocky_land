import { ProjectVisit } from './project-visit.jsx';
import { drawingVisit, tuneVisit, workshopVisit } from './project-destination.js';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, Music2, Palette } from 'lucide-react';
import { masterPendingTunes } from './mastering.js';

const when = value => {
  const date = new Date(String(value).replace(' ', 'T') + (String(value).endsWith('Z') ? '' : 'Z'));
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};
const length = seconds => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;

export function useGallery() {
  const [state, setState] = useState({ data: null, error: false });
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function refresh() {
      try {
        const response = await fetch('/api/rocky/gallery', { signal: controller.signal });
        if (!response.ok) throw new Error('Studio request failed');
        const data = await response.json();
        if (controller.signal.aborted) return;
        setState({ data, error: false });
        // Tunes still waiting for their MP3 are finished here too, then the list refreshes.
        if (data.tunes.some(tune => !tune.ready)) masterPendingTunes();
      } catch (error) {
        if (!controller.signal.aborted) setState(previous => ({ ...previous, error: true }));
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 20000);
      }
    }
    const onReady = () => { clearTimeout(timer); refresh(); };
    window.addEventListener('rocky:tune-ready', onReady);
    refresh();
    return () => { controller.abort(); clearTimeout(timer); window.removeEventListener('rocky:tune-ready', onReady); };
  }, []);
  return state;
}

export function Tune({ tune,onVisit }) {
  const audio = useRef(null);
  return <article className="tune-card">
    <div className="tune-head"><span className="tune-icon"><Music2 size={18}/></span>
      <div><h3>{tune.title}</h3>
        <p className="tune-meta">{tune.mood} · {tune.musicalKey} · {tune.tempo} bpm · {length(tune.seconds)} · {when(tune.createdAt)}</p></div></div>
    <p className="tune-why">{tune.why}</p>
    <ProjectVisit visit={tuneVisit(tune)} onVisit={onVisit}/>
    {tune.ready
      ? <div className="tune-play">
          <audio ref={audio} controls preload="none" src={tune.mp3} aria-label={`Play ${tune.title}`}
            onPlay={event => document.querySelectorAll('.tune-card audio').forEach(other => { if (other !== event.currentTarget) other.pause(); })}/>
          <a className="download" href={tune.download} download aria-label={`Download ${tune.title} as MP3`} title="Download MP3"><ArrowDownToLine size={19}/></a>
        </div>
      : <p className="tune-wait">Recording the MP3… this page will finish it in a moment.</p>}
  </article>;
}

export function StudioView({ projects = [], releases, installations=[], onVisit }) {
  const { data, error } = useGallery();
  const tunes = data?.tunes ?? [], drawings = data?.drawings ?? [];
  return <>
    <header className="page-intro inner"><div className="ui-label"><Palette size={15}/> Rocky’s studio</div>
      <h1>Studio</h1>
      <p>Play the games, read the zines, and save what Rocky makes.</p></header>
    {error && !data && <div className="empty">The studio won’t load right now. Try again in a moment.</div>}
    {!data && !error && <div className="empty">Opening the studio…</div>}
    {installations.length>0 && <section>
      <h2 className="mind-heading">Ward installations</h2>
      <div className="mind-grid">{installations.map(item=><article key={item.slot} className="record workshop-project">
        <div className="record-date">{item.active ? 'In the ward' : {verified:'Earlier version',queued:'Awaiting checks',checking:'Checking',failed:'Didn’t pass checks'}[item.status]}</div>
        <h3>{item.title}</h3><p>{item.note}</p>
        {item.error && <p>{item.error}</p>}
        {item.active && <ProjectVisit visit={item.visit} onVisit={onVisit}/>}
        <div className="workshop-links">
          <a href={item.preview} target="_blank" rel="noopener noreferrer">Play preview</a>
          <a href={item.manifest} target="_blank" rel="noopener noreferrer">Design file</a>
          {item.commit && <a href={item.commit} target="_blank" rel="noopener noreferrer">Verified GitHub commit</a>}
        </div>
      </article>)}</div>
    </section>}
    <h2 className="mind-heading">Workshop</h2>
    {projects.length ? <div className="mind-grid">{projects.map(project=><article className="record workshop-project" key={project.slot}>
      <div className="record-date"><span>{project.format}</span><span>{when(project.date)}</span></div>
      <h2>{project.title}</h2><p>{project.note}</p>
      <ProjectVisit visit={workshopVisit(project)} onVisit={onVisit}/>
      <div className="workshop-links">
        <a href={project.play} target="_blank" rel="noopener noreferrer">{project.type==='zine' ? 'Read zine' : project.type==='program' ? 'Run program' : 'Play game'}</a>
        {project.code && <a href={project.code} target="_blank" rel="noopener noreferrer">Source code</a>}
        <a href={project.download} download><ArrowDownToLine size={14}/> HTML source</a>
        {project.lineage?.parent && <a href={'/media/workshop/'+project.lineage.parent+'.html'} target="_blank" rel="noopener noreferrer">Earlier version</a>}
        {project.source && <a href={project.source} target="_blank" rel="noopener noreferrer">Inspiration</a>}
      </div>
    </article>)}</div> : <div className="empty">His workshop is quiet for now.</div>}
    {releases?.releases.length>0 && <section>
      <h2 className="mind-heading">Workshop releases</h2>
      <div className="mind-grid">{releases.releases.map(item=><article className="record workshop-project" key={item.slot}>
        <h3>{item.title}</h3><p>{item.note}</p>
        <div className="workshop-links">
          <a href={item.play} target="_blank" rel="noopener noreferrer">{item.slot===releases.active ? 'Play current release' : 'Play this version'}</a>
          {item.commit && <a href={item.commit} target="_blank" rel="noopener noreferrer">Verified GitHub commit</a>}
        </div>
      </article>)}</div>
    </section>}
    {data && <>
      <h2 className="mind-heading"><Music2 size={15}/> Tunes <small className="count">{data.totals.tunes} so far · up to {data.limits.tunesPerDay} a day</small></h2>
      {tunes.length ? <div className="tune-list">{tunes.map(tune => <Tune key={tune.id} tune={tune} onVisit={onVisit}/>)}</div>
        : <div className="empty">He hasn’t composed anything yet. Every few hours, on a free visit, he might.</div>}
      <h2 className="mind-heading"><Palette size={15}/> Drawings <small className="count">{data.totals.drawings} saved as PNG</small></h2>
      {drawings.length ? <div className="drawing-grid">{drawings.map(item => <article className="drawing-card" key={item.id}>
        <a href={item.png} target="_blank" rel="noopener noreferrer" aria-label={`Open ${item.topic}`}>
          <img src={item.png} width="500" height="320" loading="lazy" decoding="async" alt={`${item.topic}, artwork by Rocky`}/></a>
        <div className="drawing-info"><div><h3>{item.topic}</h3><p>{item.why ?? item.caption}</p><small>{when(item.createdAt)}</small></div>
          <a className="download" href={item.download} download aria-label={`Download the drawing of ${item.topic} as PNG`} title="Download PNG"><ArrowDownToLine size={19}/></a></div>
        <ProjectVisit visit={drawingVisit(item)} onVisit={onVisit}/>
        {(item.study || item.painting) && <details className="studio-study"><summary>{item.study?.style ?? 'Rocky’s reflection'}{item.study?.revision>1 && ' · Version '+item.study.revision}</summary>
          <blockquote>{item.caption}</blockquote>
          {item.previousDrawing && <a href={item.previousDrawing} target="_blank" rel="noopener noreferrer">Earlier version</a>}
          {item.source && <a href={item.source} target="_blank" rel="noopener noreferrer">What Rocky read</a>}
        </details>}
      </article>)}</div> : <div className="empty">Nothing on the wall yet.</div>}
    </>}
  </>;
}

// A small card for the Interests tab: how much he has made, and a way into the studio.
export function StudioTeaser({ Link }) {
  const { data } = useGallery();
  if (!data) return null;
  const latest = data.tunes[0];
  return <section className="studio-teaser" aria-label="What he has made">
    <div><span className="ui-label"><Music2 size={13}/> What he makes</span>
      <p>{data.totals.drawings} chalk drawings (PNG) and {data.totals.tunes} tunes (MP3){latest && <> · latest tune “{latest.title}”</>}</p></div>
    <Link to="studio" className="download-link">Open the studio</Link>
  </section>;
}
