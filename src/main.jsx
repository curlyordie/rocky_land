import { artStyles } from './art-studies.js';
import React, { createContext, useContext, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity, ArrowDownToLine, ArrowUpRight, BookOpen, Brain, Compass, FlaskConical,
  Building2, Footprints, Gamepad2, Map, Music2, Palette, Shapes
} from 'lucide-react';
import '@fontsource-variable/space-grotesk';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import { CityView } from './city-view.jsx';
import { InterestsView } from './interests-view.jsx';
import { CityPlanView } from './city-plan-view.jsx';
import { StudioView } from './studio-view.jsx';
import { masterPendingTunes } from './mastering.js';
import { cityLocation, landmarks } from './world-config.js';
import './style.css';

const tabs = [
  { id: 'world', label: 'Explore', icon: Compass },
  { id: 'interests', label: 'Interests', icon: Brain },
  { id: 'city', label: 'His city', icon: Building2 },
  { id: 'studio', label: 'Studio', icon: Palette },
  { id: 'activity', label: 'Activity', icon: Activity },
  { id: 'diary', label: 'Diary', icon: BookOpen },
  { id: 'research', label: 'Research', icon: FlaskConical },
  { id: 'gallery', label: 'Gallery', icon: Shapes }
];
const labels = { row:'Rowing trip', learn: 'Research visit', life: 'Daily life', walk: 'Walk', diary: 'Diary entry', research: 'Research note', art: 'Illustration', midi: 'MIDI composition', score: 'Melody score' };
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

const titles = {
  activity: ['Activity', 'The latest footsteps, discoveries, and things Rocky made.'],
  diary: ['Diary', 'Small observations, written down by Rocky.'],
  research: ['Research', 'Rocky’s research notes and the sources he used.'],
  gallery: ['Gallery', 'Illustrations and little melodies made in Neon Ward.']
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

function ResearchEntry({ item }) {
  const session=item.session;
  const place=landmarks[cityLocation(item.location)]?.name;
  const findings=session?.findings ?? [{...item, question:item.source}];
  return <article className="record research-entry">
    <div className="record-date"><DateLabel value={item.created_at}/>{place && <span>{place}</span>}{session?.artStyle && <span>{artStyles[session.artStyle]?.name}</span>}</div>
    <h2>{session ? findings[0].question : item.source}</h2>
    <ol className="research-path">
      {findings.map((finding,i)=><li key={finding.question}>
        <p className="research-step">{i===0 ? 'Starting point' : 'Follow-up'}{i>0 && <strong>{finding.question}</strong>}</p>
        {finding.why && <p className="research-why">{finding.why}</p>}
        <p>{finding.observation}</p>
        <a href={finding.url} target="_blank" rel="noopener noreferrer">{finding.source} <ArrowUpRight size={13}/></a>
        {finding.fixture && <small className="reference-type">Library note</small>}
      </li>)}
    </ol>
    {session?.view && <div className="research-takeaway"><span>Rocky’s takeaway</span><p>{session.view}</p>
      {session.interestDelta>0 && <small>Interest grew in {session.interest==='motivation' ? 'motivational culture' : session.interest}.</small>}
    </div>}
  </article>;
}

function Records({ tab, snapshot, status }) {
  const rows = snapshot?.[tab] ?? [];
  return <>
    <header className="page-intro inner"><div className="ui-label"><BookOpen size={15}/> World journal</div>
      <h1>{titles[tab][0]}</h1><p>{titles[tab][1]}</p></header>
    {!rows.length ? <div className="empty">{snapshot ? empties[tab] : status === 'connecting' ? 'Connecting to Neon Ward…' : empties[tab]}</div>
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

const Navigation = createContext(null);
function Link({ to, children, ...props }) {
  const { tab, setTab, setMapOpen } = useContext(Navigation);
    return <a {...props} href={route(to)} onClick={event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (tab === to) return;
      history.pushState(null, '', route(to));
      setMapOpen(false);
      setTab(to);
      window.scrollTo(0, 0);
      if (!event.currentTarget.closest('nav')) requestAnimationFrame(() => document.querySelector('main')?.focus());
    }}>{children}</a>;
  }

function App() {
  const [tab, setTab] = useState(currentTab);
  const [mapOpen, setMapOpen] = useState(false);
  const { snapshot, status } = useSnapshot();
  // When a tune is waiting for its MP3, whichever page is open finishes it, a little after loading.
  useEffect(() => {
    const timer = setTimeout(() => { if (document.visibilityState === 'visible') masterPendingTunes(); }, 6000);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    const onPop = () => { setTab(currentTab()); setMapOpen(false); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const connection = status === 'connected' ? (snapshot?.world ? 'World online' : 'Awaiting first tick') :
    status === 'reconnecting' ? 'Reconnecting' : 'Connecting';
  function showMap() {
    if (tab !== 'world') {
      history.pushState(null, '', '/');
      setTab('world');
    }
    setMapOpen(true);
  }
  return <Navigation.Provider value={{ tab, setTab, setMapOpen }}>
    <div className={tab==='world' ? 'app game' : 'app journal'}>
      <header className="site-header"><div className="header-wrap">
        <Link to="world" className="brand"><span><Gamepad2 size={20}/></span><strong>ROCKY<span> LAND</span></strong></Link>
        <nav aria-label="Main navigation">
          <Link to="world" className={tab==='world' ? 'selected' : ''} aria-current={tab==='world' ? 'page' : undefined}><Compass size={17}/>Explore</Link>
          <button type="button" onClick={showMap} aria-haspopup="dialog"><Map size={17}/>Map</button>
          <Link to="interests" className={tab==='interests' ? 'selected' : ''} aria-current={tab==='interests' ? 'page' : undefined}><Brain size={17}/>Interests</Link>
          <Link to="city" className={tab==='city' ? 'selected' : ''} aria-current={tab==='city' ? 'page' : undefined}><Building2 size={17}/>City</Link>
          <Link to="studio" className={tab==='studio' ? 'selected' : ''} aria-current={tab==='studio' ? 'page' : undefined}><Palette size={17}/>Studio</Link>
          <Link to="activity" className={!['world','interests','city','studio'].includes(tab) ? 'selected' : ''} aria-current={!['world','interests','city','studio'].includes(tab) ? 'page' : undefined}><BookOpen size={17}/>Journal</Link>
        </nav>
        <div className="connection" aria-live="polite"><i className={status}/>{connection}</div>
      </div></header>
      <main className={tab==='world' ? 'game-main' : 'wrap'} tabIndex={-1}>
        {tab === 'world'
          ? <CityView snapshot={snapshot} status={status} mapOpen={mapOpen} setMapOpen={setMapOpen}/>
          : <>
              <nav className="journal-tabs" aria-label="Journal">
                {tabs.filter(item=>item.id!=='world').map(({id,label,icon:Icon})=>
                  <Link key={id} to={id} className={tab===id ? 'selected' : ''} aria-current={tab===id ? 'page' : undefined}><Icon size={16}/>{label}</Link>
                )}
              </nav>
              {tab==='interests' ? <InterestsView Link={Link} habits={snapshot?.resident?.life?.habits}/> : tab==='city' ? <CityPlanView/> : tab==='studio' ? <StudioView projects={snapshot?.workshop}/> : <Records tab={tab} snapshot={snapshot} status={status}/>}
            </>}
      </main>
    </div>
  </Navigation.Provider>;
}

createRoot(document.getElementById('root')).render(<App/>);
