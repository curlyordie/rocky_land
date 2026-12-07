import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity, ArrowDownToLine, ArrowDownRight, ArrowRight, ArrowUpRight, BookOpen, Clock3,
  FlaskConical, Footprints, Image, Leaf, MapPin, Mountain, Music2, Shapes, Sprout
} from 'lucide-react';
import { landmarks, rocky } from './world-config.js';
import './style.css';

const tabs = [
  { id: 'world', label: 'World', icon: Mountain },
  { id: 'activity', label: 'Activity', icon: Activity },
  { id: 'diary', label: 'Diary', icon: BookOpen },
  { id: 'research', label: 'Research', icon: FlaskConical },
  { id: 'gallery', label: 'Gallery', icon: Shapes }
];
const labels = { walk: 'Walk', diary: 'Diary entry', research: 'Research note', art: 'Illustration', midi: 'MIDI composition', score: 'Melody score' };
const formatLabels = { svg: 'SVG illustration', mid: 'MIDI composition', js: 'JavaScript score' };
const route = id => id === 'world' ? '/' : '/' + id;
const currentTab = () => tabs.find(item => route(item.id) === (window.location.pathname.replace(/\/$/, '') || '/'))?.id ?? 'world';
const date = value => new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const clock = value => new Date(value).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

function useSnapshot() {
  const [state, setState] = useState({ snapshot: null, status: 'connecting' });
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function refresh() {
      try {
        const response = await fetch('/api/snapshot', { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('Snapshot request failed');
        const data = await response.json();
        if (!controller.signal.aborted) {
          setState(previous => previous.snapshot?.world && (!data.world || previous.snapshot.world.slot > data.world.slot)
            ? { ...previous, status: 'connected' } : { snapshot: data, status: 'connected' });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.warn('Could not refresh Rocky Land', error);
          setState(previous => ({ ...previous, status: previous.snapshot ? 'reconnecting' : 'connecting' }));
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 45000);
      }
    }
    refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, []);
  return state;
}

function DateLabel({ value, time = false }) {
  return <time dateTime={value}>{date(value)}{time && ' · ' + clock(value)}</time>;
}

function Island({ world }) {
  const surface = useRef(null);
  const scene = useRef(null);
  const last = useRef(world);
  const [fallback, setFallback] = useState(false);
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    let active = true;
    const surfaceElement = surface.current;
    const onLost = () => setFallback(true);
    import('./scene.js').then(({ createWorld }) => {
      if (!active) return;
      scene.current = createWorld(surfaceElement);
      scene.current.update(last.current?.location);
      surfaceElement.querySelector('canvas')?.addEventListener('webglcontextlost', onLost);
    }).catch(error => {
      if (!active) return;
      console.warn('3D world unavailable', error);
      setFallback(true);
    });
    return () => {
      active = false;
      surfaceElement.querySelector('canvas')?.removeEventListener('webglcontextlost', onLost);
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);
  useEffect(() => {
    scene.current?.update(world?.location);
    const changed = last.current && world && last.current.location !== world.location;
    last.current = world;
    if (!changed || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setMoving(true);
    const timer = setTimeout(() => setMoving(false), 2150);
    return () => { clearTimeout(timer); setMoving(false); };
  }, [world]);
  return <div className="island">
    <div className="island-caption"><Mountain size={15}/> Rocky’s island</div>
    <div className="canvas" ref={surface}/>
    {fallback && <div className="island-fallback"><Mountain size={58}/><p>The 3D view is unavailable.</p><small>{world ? `${rocky.name} was last seen at ${landmarks[world.location].name}.` : 'Waiting for the first world update.'}</small></div>}
    {moving && !fallback && <span className="movement"><Footprints size={14}/> Moving to the latest location</span>}
    <div className="island-key"><span><i className="key-rocky"/> {rocky.name}</span><span><i className="key-pond"/> Bluebell Pond</span><span><i className="key-garden"/> Little Garden</span></div>
  </div>;
}

function World({ snapshot, status, Link }) {
  const world = snapshot?.world;
  const project = world?.kind === 'walk' ? snapshot.gallery[0] : null;
  return <>
    <header className="page-intro">
      <div className="eyebrow"><Sprout size={16}/> A LITTLE WORLD WITH A LIFE OF ITS OWN</div>
      <h1>Rocky Land</h1>
      <p>A quiet island, a curious little resident, and small things made along the way.</p>
    </header>
    <div className="world-layout">
      <Island world={world}/>
      <aside className="status-card" aria-live="polite">
        <div className="status-heading"><span className="status-icon"><Footprints size={22}/></span><span>CURRENT ACTIVITY</span></div>
        <h2>What is {rocky.name}<br className="desktop-break"/> doing?</h2>
        <div className="location"><MapPin size={16}/>{world ? landmarks[world.location].name : 'Location pending'}</div>
        <p className="action">{world ? world.sentence || `${rocky.name} arrived at ${landmarks[world.location].name}.` :
          status === 'connected' ? 'Waiting for the first scheduled tick.' : 'Connecting to the island…'}</p>
        <div className="updated"><Clock3 size={14}/>{world ? <>Updated <DateLabel value={world.created_at} time/></> : 'Updates every 10 minutes'}</div>
        <div className="status-bottom">
          {project && <p className="project-line"><Image size={15}/><span>Recently made <Link to="gallery">{project.title}</Link></span></p>}
          <Link to="activity" className="activity-link">View activity <ArrowRight size={16}/></Link>
        </div>
      </aside>
    </div>
  </>;
}

const titles = {
  activity: ['Activity', 'The latest footsteps, discoveries, and things Rocky made.'],
  diary: ['Diary', 'Small observations, written down by Rocky.'],
  research: ['Research', 'A few things Rocky learned beyond the island.'],
  gallery: ['Gallery', 'Illustrations and little melodies made on the island.']
};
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

function Records({ tab, snapshot, status }) {
  const rows = snapshot?.[tab] ?? [];
  return <>
    <header className="page-intro inner"><div className="eyebrow"><Sprout size={16}/> ROCKY LAND</div>
      <h1>{titles[tab][0]}</h1><p>{titles[tab][1]}</p></header>
    {!rows.length ? <div className="empty">{snapshot ? empties[tab] : status === 'connecting' ? 'Connecting to the island…' : empties[tab]}</div>
      : tab === 'gallery' ? <Gallery rows={rows}/> :
      <div className={tab === 'activity' ? 'timeline' : 'record-grid'}>{rows.map(item =>
        tab === 'activity' ? <article className={`timeline-row ${item.kind}`} key={item.slot}>
          <div className="timeline-icon">{item.kind === 'walk' ? <Footprints size={17}/> : item.kind === 'diary' ? <BookOpen size={17}/> :
            item.kind === 'research' ? <FlaskConical size={17}/> : <Shapes size={17}/>}</div>
          <div><h2>{labels[item.kind]}</h2><p>{item.sentence}</p></div><DateLabel value={item.created_at} time/>
        </article> : <article className="record" key={item.slot}>
          <div className="record-date"><DateLabel value={item.created_at}/>{!!item.fixture && <span className="fixture">Mock fixture</span>}</div>
          {tab === 'research' && <h2>{item.source}</h2>}
          <p>{item.body || item.observation}</p>
          {tab === 'research' && <a href={item.url} target="_blank" rel="noopener noreferrer">Original source <ArrowUpRight size={14}/></a>}
        </article>)}</div>}
  </>;
}

const Navigation = createContext(null);
function Link({ to, children, ...props }) {
  const { tab, setTab } = useContext(Navigation);
    return <a {...props} href={route(to)} onClick={event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (tab === to) return;
      history.pushState(null, '', route(to));
      setTab(to);
      window.scrollTo(0, 0);
      if (!event.currentTarget.closest('nav')) requestAnimationFrame(() => document.querySelector('main')?.focus());
    }}>{children}</a>;
  }

function App() {
  const [tab, setTab] = useState(currentTab);
  const { snapshot, status } = useSnapshot();
  useEffect(() => {
    const onPop = () => setTab(currentTab());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const connection = status === 'connected' ? (snapshot?.world ? 'World online' : 'Awaiting first tick') :
    status === 'reconnecting' ? 'Reconnecting' : 'Connecting';
  return <Navigation.Provider value={{ tab, setTab }}>
    <header className="site-header"><div className="header-wrap">
      <Link to="world" className="brand"><span><Mountain size={21} strokeWidth={2}/></span>Rocky Land</Link>
      <nav aria-label="Main navigation">{tabs.map(({ id, label, icon: Icon }) =>
        <Link key={id} to={id} className={tab === id ? 'selected' : ''} aria-current={tab === id ? 'page' : undefined}><Icon size={16}/>{label}</Link>)}
      </nav>
      <div className="connection" aria-live="polite"><i className={status}/>{connection}</div>
    </div></header>
    <main className="wrap" tabIndex={-1}>
      {tab === 'world' ? <World snapshot={snapshot} status={status} Link={Link}/> : <Records tab={tab} snapshot={snapshot} status={status}/>}
    </main>
    <footer className="wrap"><span><Leaf size={15}/> Rocky Land</span><span>{snapshot?.demo ? 'Local demo · Mock decisions' : 'Island time advances every 10 minutes'} <ArrowDownRight size={13}/></span></footer>
  </Navigation.Provider>;
}

createRoot(document.getElementById('root')).render(<App/>);
