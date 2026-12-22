import { rockyOverview } from './rocky-overview.js';
import { venueResources } from './venue-resources.js';
import { VenueView } from './venue-view.jsx';
import { dogAgenda, STUDY_END, thoughtAt, WORLD_SLOT_MS, worldSeconds } from './life-world.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, ArrowDown, ArrowLeft, ArrowUpRight, Building2, Hammer, ArrowRight, ArrowUp, Bone, ChevronRight, Cookie, HandHeart, Coffee, Compass, Crosshair,
  PawPrint, GraduationCap, House, Images, Map, Palette, ShoppingCart, MessageSquare, Monitor, Mouse, Music2, Smartphone, Sprout, Utensils, Waves, X
} from 'lucide-react';
import { builtPlaces, cityLocation, cottagePlaces, landmarks, pet, placeOf, rocky, setBuiltPlaces } from './world-config.js';
import { openDistricts, placeFor } from './rocky-city.js';
import { Phone } from './phone.jsx';
import { StatusBubble } from './bubble.jsx';
import { rickyStatus, rockyStatus } from './status.js';
import { strokesToSvg } from './drawings.js';
import { look } from './look.js';
import { drawingProgress, groupWallDrawings } from './wall.js';
import { currentActivity, inProgressReport } from './current-activity.js';

const placeIcons = { gallery: Images, garden: Sprout, lake: Waves, relay: Monitor, university: GraduationCap, kitchen: Utensils, pub: Music2, diner: Coffee, market: ShoppingCart, home: House, wall: Palette, lookout: Compass, playpark: PawPrint };
const placeClass = id => `place-${id}`;
const arrows = { up: ArrowUp, left: ArrowLeft, down: ArrowDown, right: ArrowRight };

const shortDate = value => value ? new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
// The plaque by the door of anything Rocky built, shown when a visitor walks up to it.
function Plaque({ place }) {
  if (!place) return null;
  return <aside className="rocky-plaque" style={{ '--place': place.color }} aria-live="polite">
    <span className="ui-label">{place.stage >= 4 ? <><Building2 size={13}/> Built by Rocky{place.builtAt && ' · ' + shortDate(place.builtAt)}</> : <><Hammer size={13}/> Rocky is building this · {Math.round(place.progress * 100)}%</>}</span>
    <h3>{place.name}</h3>
    <p>“{place.reason}”</p>
    <small>For his {place.origin === 'hobby' ? 'hobby' : 'interest in'} {place.subject} · {place.district}</small>
  </aside>;
}

function DistrictMap({ onClose, onWaypoint }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  return <dialog ref={ref} className="map-dialog" onCancel={event => { event.preventDefault(); onClose(); }}
    aria-labelledby="map-title">
    <div className="map-head">
      <div><h2 id="map-title">Map</h2></div>
      <button className="icon-button close-map" type="button" aria-label="Close map" onClick={onClose}><X size={20}/></button>
    </div>
    <ul className="destination-list">
      {Object.entries(landmarks).map(([id,place]) => {
        const Icon = placeIcons[id] ?? Map;
        return <li key={id}><button type="button" className={placeClass(id)} onClick={() => onWaypoint(id)}>
          <span className="destination-icon"><Icon size={20}/></span>
          <span><strong>{place.name}</strong><small>{place.subject}</small></span>
          <ChevronRight size={18} />
        </button></li>;
      })}
      {cottagePlaces.map(place=><li key={place.id}><button type="button" onClick={()=>onWaypoint(place.id)}>
        <span className="destination-icon"><House size={20}/></span><strong>{place.name}</strong><ChevronRight size={18}/>
      </button></li>)}
      {builtPlaces().map(place => <li key={place.id}><button type="button" className="place-rocky" style={{ '--place': place.color }} onClick={() => onWaypoint(place.id)}>
          <span className="destination-icon">{place.stage >= 4 ? <Building2 size={20}/> : <Hammer size={20}/>}</span>
          <span><strong>{place.name}</strong><small>{place.stage >= 4 ? `Built by Rocky · ${place.district}` : `Under construction · ${Math.round(place.progress * 100)}%`}</small></span>
          <ChevronRight size={18} />
        </button></li>)}
    </ul>
  </dialog>;
}


// A picture from the wall, drawn as inline SVG straight from the stored strokes.
function Chalk({ drawing }) {
  return <div className="chalk-art" role="img" aria-label={`Rocky’s drawing of ${drawing.topic}`}
    dangerouslySetInnerHTML={{ __html: strokesToSvg(drawing.strokes, { width: '100%' }) }}/>;
}

function WallGallery({ onClose }) {
  const ref = useRef(null);
  const [state, setState] = useState({ items: null, error: false });
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/rocky/drawings', { signal: controller.signal })
      .then(response => response.ok ? response.json() : Promise.reject(new Error('Gallery request failed')))
      .then(data => setState({ items: data.drawings ?? [], error: false }))
      .catch(error => { if (!controller.signal.aborted) { console.warn('Could not load the gallery', error?.message); setState({ items: null, error: true }); } });
    return () => controller.abort();
  }, []);
  const when = value => new Date(value.replace(' ', 'T') + (value.endsWith('Z') ? '' : 'Z')).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const grid=items=><ul className="wall-grid">{items.map(item => <li key={item.id}>
      <Chalk drawing={item}/>
      <strong>{item.topic}</strong>
      <small>{item.why ? item.why : item.caption}</small>
      <span>{when(item.created_at)}{item.url && <> · <a href={item.url} target="_blank" rel="noopener noreferrer">Source</a></>} · <a href={`/media/drawings/${item.id}.png?download=1`} download>PNG</a></span>
    </li>)}</ul>;
  const {distinct,similar}=groupWallDrawings(state.items ?? []);
  return <dialog ref={ref} className="map-dialog wall-gallery" onCancel={event => { event.preventDefault(); onClose(); }} aria-labelledby="wall-title">
    <div className="map-head">
      <div><span className="ui-label"><Palette size={14}/> Chalk wall</span><h2 id="wall-title">Rocky’s drawings</h2></div>
      <button className="icon-button" type="button" aria-label="Close gallery" onClick={onClose}><X size={20}/></button>
    </div>
    {state.error && <p>The gallery won’t load right now. Try again in a moment.</p>}
    {!state.items && !state.error && <p>Fetching the wall…</p>}
    {state.items && !state.items.length && <p>Rocky hasn’t drawn anything yet. Give him a bit.</p>}
    {distinct.length>0 && grid(distinct)}
    {similar.length>0 && <details><summary>Similar drawings ({similar.length})</summary>{grid(similar)}</details>}
  </dialog>;
}

function WallCard({ drawing, live, onOpen }) {
  return <div className="wall-card" role="status">
    <span className="ui-label"><Palette size={13}/> {live ? 'Rocky’s drawing now' : 'Rocky’s latest drawing'}</span>
    {drawing ? <>
      <strong>{drawing.topic}</strong>
      <p>{drawing.caption}{drawing.why && <small>{drawing.why}</small>}</p>
    </> : <p>The wall’s blank. Rocky hasn’t picked up the chalk yet.</p>}
    {drawing && <a className="wall-save" href={`/media/drawings/${drawing.id}.png?download=1`} download>Save as PNG</a>}
    <button className="interact-prompt" type="button" onClick={onOpen}><Images size={16}/>See all his drawings</button>
  </div>;
}

function DirectionPad({ scene }) {
  return <div className="direction-pad" aria-label="Move">
    {Object.entries(arrows).map(([direction, Icon]) => {
      const release = () => scene.current?.direction(direction,false);
      return <button key={direction} type="button" className={`direction ${direction}`} aria-label={`Walk ${direction}`}
        onPointerDown={event => {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          scene.current?.direction(direction,true);
        }}
        onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}
        onKeyDown={event => {
          if (!['Enter',' '].includes(event.key)) return;
          event.preventDefault();
          scene.current?.direction(direction,true);
        }}
        onKeyUp={release} onBlur={release}>
        <Icon size={18}/>
      </button>;
    })}
  </div>;
}

function useWorldTime() {
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{
    const timer=setInterval(()=>setNow(Date.now()),1500);
    return ()=>clearInterval(timer);
  },[]);
  return now;
}

function readingAt(research,age) {
  if(age>=STUDY_END) return null;
  const findings=research?.session?.findings ?? (research ? [research] : []);
  if(!findings.length) return null;
  const index=Math.min(findings.length-1,Math.floor(age/(STUDY_END/findings.length)));
  return {item:findings[index],index,total:findings.length};
}

function ActivityPanel({ overview, onClose, onOpen, onVisit }) {
  const {now,making,learning,recent,ricky}=overview;
  const madeThisVisit=making?.finished && making.title===recent?.title;
  const destination=madeThisVisit ? recent.place : making?.destination;
  return <section className="activity-panel rocky-overview" id="current-activity" aria-labelledby="activity-title">
    <header><h2 id="activity-title">Rocky at a glance</h2>
      <button type="button" className="icon-button" aria-label="Hide overview" onClick={onClose}><X size={16}/></button>
    </header>
    <div className="overview-now">
      <StatusBubble status={now} who="rocky"/>
      <div><span>Right now</span><strong>{now?.label ?? 'Waiting for a world update'}</strong>{now?.place && <small>{now.place}</small>}</div>
    </div>
    {learning && <button type="button" className="overview-row" onClick={()=>onOpen('learning')}>
      <GraduationCap size={17}/><span><small>{learning.active ? 'Learning now' : 'Last researched'}</small><strong>{learning.title}</strong>
        {learning.summary && <span className="overview-takeaway">{learning.summary}</span>}</span><ChevronRight size={14}/>
    </button>}
    {making && <button type="button" className="overview-row" onClick={()=>onOpen('in-progress')}>
      <Hammer size={17}/><span><small>{madeThisVisit ? 'Made this visit' : making.finished ? 'Worked on this visit' : making.kind==='Planned' ? 'Planned' : 'Making'}</small>
        <strong>{making.title}</strong>{destination && <span>{destination}</span>}</span><ChevronRight size={14}/>
    </button>}
    {recent && !madeThisVisit && <button type="button" className="overview-row" onClick={()=>recent.visit && onVisit ? onVisit(recent.visit) : onOpen(recent.page)}>
      <Map size={17}/><span><small>Last thing he made</small><strong>{recent.title}</strong>{recent.place && <span>{recent.place}</span>}</span><ChevronRight size={14}/>
    </button>}
    {ricky && <button type="button" className="overview-ricky" onClick={()=>onOpen('ricky')}><PawPrint size={14}/> <span>Ricky · {ricky.label}</span><ChevronRight size={13}/></button>}
  </section>;
}

export function CityView({ snapshot, status, initialPage=null }) {
  const world=snapshot?.world;
  const surface=useRef(null);
  const scene=useRef(null);
  const pin=useRef(null);
  const rickyPin=useRef(null);
  const minimap=useRef(null);
  const activityButton=useRef(null);
  const latest=useRef({world,resident:snapshot?.resident});
  // The phone: null when closed, 'home' or an app id when open. Old page addresses open straight onto their app.
  const [phonePage,setPhonePage]=useState(initialPage);
  const [activityOpen,setActivityOpen]=useState(true);
  const [mapOpen,setMapOpen]=useState(false);
  const [ready,setReady]=useState(false);
  const [unavailable,setUnavailable]=useState(false);
  const [context,setContext]=useState({ room:null, near:null, walking:false, follow:false, followRicky:false, canTalk:false, nearDog:false, nearWall:false, plaque:null, bedtime:'awake',atLake:false,atGarden:false,rowing:false });
  const [openVenue,setOpenVenue]=useState(null);
  const { room,near,walking,follow,followRicky,canTalk,nearDog,nearWall,plaque,bedtime,rowing,flying }=context;
  const pendingProject=useRef(null);
  const [shownProject,setShownProject]=useState(null);
  const [visitError,setVisitError]=useState('');
  useEffect(()=>{
    const pending=pendingProject.current;
    const chosen=room && pending?.room===room ? pending : null;
    if(chosen) pendingProject.current=null;
    setShownProject(chosen);
    setOpenVenue(chosen ? room : null);
  },[room]);
  const refocus=()=>requestAnimationFrame(()=>surface.current?.focus({preventScroll:true}));
  const closeActivity=()=>{
    setActivityOpen(false);
    activityButton.current?.focus({preventScroll:true});
  };
  function openPhone(page='home') {
    setVisitError('');
    setPhonePage(page);
    history.replaceState(null,'',page==='home' ? '/' : '/'+page);
  }
  function closePhone() {
    setPhonePage(null);
    history.replaceState(null,'','/');
    refocus();
  }
  function visitProject(destination) {
    if(!scene.current?.visitProject(destination)) {
      setVisitError('I couldn’t find a walkable way to that spot.');
      return;
    }
    pendingProject.current=destination.room && destination.room!==room ? destination : null;
    if(destination.room && destination.room===room) {
      setShownProject(destination);
      setOpenVenue(room);
    }
    setVisitError('');
    setActivityOpen(false);
    closePhone();
  }
  // Rocky's own buildings, registered before anything below looks a place up.
  const cityKey=(snapshot?.city?.buildings ?? []).map(b=>b.id+':'+b.stage).join(',');
  const cityPlaces=useMemo(()=>{
    const buildings=snapshot?.city?.buildings ?? [];
    const places=buildings.map(b=>({...placeFor(b),origin:b.origin,builtAt:b.builtAt}));
    setBuiltPlaces(places);
    return { places, districts:openDistricts(buildings) };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[cityKey]);
  const [galleryOpen,setGalleryOpen]=useState(false);
  const [drawings,setDrawings]=useState([]);
  const [dogNote,setDogNote]=useState(null);
  const dogTimer=useRef(0);
  const showDogNote=text=>{
    clearTimeout(dogTimer.current);
    setDogNote({text,key:Date.now()});
    dogTimer.current=setTimeout(()=>setDogNote(null),3600);
  };
  useEffect(()=>()=>clearTimeout(dogTimer.current),[]);
  // Visitors feed Ricky from the same kibble and treats Rocky buys, so the stock and his hunger stay in step with the world.
  const larder=useRef(null);
  const dogFood=kind=>{
    const stock=larder.current;
    if(!stock?.pantry) return null;
    if(kind==='feed' && stock.pantry.dogFood<1) return 'empty';
    if(kind==='treat' && stock.pantry.treats<1) return 'empty';
    if(kind==='feed' && stock.ricky.fullness>=88) return 'full';
    return null;
  };
  const dogFed=kind=>{
    const stock=larder.current;
    if(stock?.pantry) {
      if(kind==='feed') { stock.pantry.dogFood--; stock.ricky.fullness=Math.min(100,stock.ricky.fullness+35); }
      else stock.pantry.treats--;
    }
    fetch('/api/ricky',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind})})
      .then(response=>response.ok ? response.json() : null)
      .then(result=>{ if(result?.pantry) larder.current={pantry:{...result.pantry},ricky:{...result.ricky},asleep:result.asleep}; })
      .catch(()=>{});
  };
  const location=cityLocation(world?.location);
  const place=location ? placeOf(location) : null;
  const research=snapshot?.research.find(note=>note.slot===world?.slot);
  const now=useWorldTime();
  const age=worldSeconds(world?.slot,now);
  const reading=readingAt(research,age);
  const residentState=snapshot?.resident;
  const installations=useMemo(()=>(snapshot?.installations ?? []).filter(item=>item.active),[snapshot?.installations]);
  const nearbyInstallation=installations.find(item=>item.slot===context.nearbyInstallation);
  const drawingVisit=residentState?.experience?.action==='draw' && !!residentState.experience.drawing;
  const liveDrawing=drawingVisit && drawingProgress(world?.slot,now)<1;
  useEffect(()=>{
    larder.current=residentState?.pantry ? { pantry:{...residentState.pantry}, ricky:{...residentState.ricky}, asleep:residentState.asleep } : null;
  },[residentState]);
  const asleep=!!residentState?.asleep;
  const lastEncounter=useRef(-Infinity);
  useEffect(()=>{
    if(!canTalk || asleep || !residentState?.life || performance.now()-lastEncounter.current<140000) return;
    lastEncounter.current=performance.now();
    fetch('/api/rocky/presence',{method:'POST',keepalive:true}).catch(()=>{});
  },[canTalk,asleep,residentState?.life]);

  useEffect(() => {
    let active=true;
    const element=surface.current;
    const onLost=event=>{
      event.preventDefault();
      scene.current?.dispose();
      scene.current=null;
      setUnavailable(true);
      setReady(false);
    };
    // The storybook look (default) fetches its own chunk; ?look=v1 never downloads it.
    Promise.all([import('./scene.js'),look.v2 ? import('./v2/index.js') : null]).then(([{createWorld},storybook])=>{
      if (!active) return;
      scene.current=createWorld(element,{storybook,initialWorld:latest.current.world,pin:pin.current,rickyPin:rickyPin.current,minimap:minimap.current,
        onContext:setContext,onTalk:()=>openPhone('talk'),onDog:showDogNote,onDogFood:dogFood,onDogFed:dogFed,
        onPlayInstallation:slot=>{
          if (latest.current.installations?.some(item=>item.slot===slot)) window.open('/media/ward/'+slot+'.html','_blank','noopener,noreferrer');
        }});
      scene.current.setCity(latest.current.city);
      scene.current.update(latest.current.world,latest.current.resident,latest.current.installations);
      element.querySelector('canvas')?.addEventListener('webglcontextlost',onLost,{once:true});
      setReady(true);
    }).catch(error=>{
      if (!active) return;
      console.warn('3D city unavailable',error);
      setUnavailable(true);
    });
    return ()=>{
      active=false;
      element.querySelector('canvas')?.removeEventListener('webglcontextlost',onLost);
      scene.current?.dispose();
      scene.current=null;
    };
  },[]);
  // Rocky's pictures: the latest few hang on the wall, and a new one arrives each time he finishes a visit.
  useEffect(()=>{
    const controller=new AbortController();
    fetch('/api/rocky/drawings?limit=5',{signal:controller.signal})
      .then(response=>response.ok ? response.json() : null)
      .then(data=>{ if(data?.drawings) setDrawings(data.drawings); })
      .catch(error=>{ if(!controller.signal.aborted) console.warn('Could not load the wall',error?.message); });
    return ()=>controller.abort();
  },[world?.slot]);
  useEffect(()=>{ scene.current?.drawings(drawings); },[drawings,ready]);
  useEffect(()=>{ latest.current.city=cityPlaces; scene.current?.setCity(cityPlaces); },[cityPlaces]);
  useEffect(()=>{ scene.current?.posters(snapshot?.posters ?? []); },[world?.slot,ready,snapshot?.posters]);
  useEffect(()=>{
    latest.current={...latest.current,world,resident:residentState,installations};
    scene.current?.update(world,residentState,installations);
  },[world,residentState,installations]);
  useEffect(()=>{
    if(mapOpen || phonePage!==null || galleryOpen) scene.current?.pause();
  },[mapOpen,phonePage,galleryOpen]);
  useEffect(()=>{
    if(!activityOpen || mapOpen || phonePage!==null || galleryOpen) return;
    function dismiss(event) {
      if(event.key!=='Escape') return;
      event.preventDefault();
      event.stopPropagation();
      closeActivity();
    }
    window.addEventListener('keydown',dismiss,true);
    return ()=>window.removeEventListener('keydown',dismiss,true);
  },[activityOpen,mapOpen,phonePage,galleryOpen]);

  const currentThought=thoughtAt(residentState?.life,world?.slot,now);
  const dogNow=dogAgenda(residentState?.life?.dog,world?.slot,now);
  const visit=world?.kind==='learn' && place
    ? `Studying at ${place.name}.`
    : world?.sentence;
  const sleepLine=bedtime==='inside' || (asleep && (!bedtime || bedtime==='awake'))
    ? 'Rocky is asleep. Ricky is asleep in his kennel.'
    : bedtime==='toKennel' || bedtime==='tuckingIn' ? 'Rocky is walking Ricky to his kennel.'
    : bedtime==='entering' ? 'Ricky is asleep in his kennel. Rocky is heading to bed.'
    : bedtime==='waking' || bedtime==='collecting' ? 'Rocky is collecting Ricky.'
    : walking && location==='home' && asleep ? 'Heading home to bed.'
    : null;
  const staleWorld=world && age>=3*WORLD_SLOT_MS/1000;
  const activity=staleWorld ? 'The ward has missed several updates. Showing Rocky’s last recorded visit.' : sleepLine || (walking ? `Walking to ${place?.name ?? 'somewhere new'}.`
    : !visit ? (status==='connected' ? 'Waiting for the next world update.' : 'Connecting to the neighborhood…')
    : world?.kind==='learn' && !reading ? `Taking a break near ${place?.name ?? 'the café'}.`
    : residentState?.experience?.action==='row' && age>=270 ? 'Back on dry land.'
    : drawingVisit && !liveDrawing ? 'Finished drawing at the Chalk Wall.' : visit);
  // What the bubbles show comes straight from the simulation's state and where they physically are. Nothing here is a control.
  const rockyNow=useMemo(()=>rockyStatus(residentState,{walking,bedtime,rowing,age,liveDrawing}),[residentState,walking,bedtime,rowing,age,liveDrawing]);
  const rickyNow=useMemo(()=>{
    const status=rickyStatus(residentState,{bedtime,age,rowing:rowing && dogNow?.mode==='together',dogMode:dogNow?.mode});
    return status?.kind==='activity' && bedtime==='awake' && dogNow?.activity ? {...status,label:dogNow.activity} : status;
  },[residentState,bedtime,age,rowing,dogNow?.mode,dogNow?.activity]);
  const prompt=near==='lake' ? 'Watch the boat' : null;

  const live=activityOpen || phonePage==='in-progress' ? currentActivity({resident:residentState,age,
    place:place?.name,reading,liveDrawing,dog:dogNow,walking,bedtime,rowing}) : null;
  const progress=activityOpen || phonePage==='in-progress' ? inProgressReport({resident:residentState,city:snapshot?.city,age,
    liveDrawing,location,walking,workshop:snapshot?.workshop},live) : null;
  const collection=room ? venueResources(placeOf(room),Math.floor(now/600000)) : null;
  const overview=activityOpen || phonePage==='in-progress' ? rockyOverview({snapshot,live,progress,drawings}) : null;
  const venueVisit=snapshot?.resident?.life?.venueVisits?.find(item=>item.location===room);
  const liveRelease=snapshot?.releases?.releases.find(item=>item.slot===snapshot.releases.active);
  const workshop=snapshot?.workshop ?? [];
  const arcadeProject=workshop.find(item=>item.type!=='zine' && item.slot===(shownProject?.slot ?? liveRelease?.project))
    ?? (shownProject?.slot == null ? workshop.find(item=>item.type!=='zine') : null);
  return <section className={`game-view${room ? ' game-interior' : ''}`} aria-label="Playable city">
    <div className="city-surface" ref={surface} role="region" tabIndex={0} aria-label="First-person city. Move with WASD, drag or use the left and right arrows to look, jump with Space, double-tap Space to fly or land outdoors, and interact with E."/>
    <div className="game-vignette" aria-hidden="true"/>
    {ready && <span className="reticle" aria-hidden="true"/>}
    <span className="status-pin rocky-pin" ref={pin} hidden><StatusBubble status={rockyNow} who="rocky"/></span>
    <span className="status-pin ricky-pin" ref={rickyPin} hidden><StatusBubble status={rickyNow} who="ricky"/></span>
    <h1 className="sr-only">Rocky Land</h1>
    <div className="hud" role="toolbar" aria-label="Game">
      <button className="hud-button phone-button" type="button" aria-label="Open Rocky’s phone" aria-haspopup="dialog" onClick={()=>openPhone('home')}>
        <Smartphone size={21}/><i className={`dot ${status}`} aria-hidden="true"/>
      </button>
      <button className="hud-button hud-text" type="button" ref={activityButton} aria-expanded={activityOpen}
        aria-controls={activityOpen ? 'current-activity' : undefined} onClick={()=>setActivityOpen(open=>!open)}>
        <Activity size={16}/> Overview
      </button>
      <button className="hud-button" type="button" disabled={!ready} aria-pressed={follow} aria-label={follow ? 'Stop following Rocky' : 'Find Rocky'} title={follow ? 'Stop following' : 'Find Rocky'} onClick={()=>scene.current?.focus()}>
        <Crosshair size={19}/>
      </button>
      <button className="hud-button hud-ricky" type="button" disabled={!ready} aria-pressed={followRicky} aria-label={followRicky ? 'Stop following Ricky' : 'Find Ricky'} title={followRicky ? 'Stop following' : 'Find Ricky'} onClick={()=>scene.current?.focusDog()}>
        <PawPrint size={19}/>
      </button>
      {collection && <button className="hud-button hud-text" type="button" aria-expanded={openVenue===room}
        onClick={()=>setOpenVenue(openVenue===room ? null : room)}><Images size={16}/> {collection.game ? 'Arcade' : room==='pub' ? 'Jukebox' : room==='home' ? 'Artwork' : 'Collection'}</button>}
      {room && <button className="hud-button hud-text" type="button" onClick={()=>scene.current?.exit()}><ArrowLeft size={16}/> Outside</button>}
    </div>
    {collection && openVenue===room && <VenueView key={room} collection={collection} visit={venueVisit} room={room} selection={shownProject}
      workshop={arcadeProject} onClose={()=>setOpenVenue(null)}/>}
    {activityOpen && (!room || openVenue!==room) && <ActivityPanel onClose={closeActivity} overview={overview} onOpen={openPhone} onVisit={ready ? visitProject : null}/>}
    <button className="mini-map" type="button" aria-label="Open map" onClick={()=>setMapOpen(true)} hidden={!!room}>
      <canvas ref={minimap} width={192} height={118} aria-hidden="true"/>
    </button>
    {unavailable && <div className="world-fallback"><Map size={34}/><p>The 3D city couldn’t load on this device.</p><button type="button" onClick={()=>setMapOpen(true)}>View map</button></div>}
    {!ready && !unavailable && <p className="loading-city" role="status">Loading…</p>}
    <Phone page={phonePage} setPage={openPhone} onClose={closePhone} snapshot={snapshot} status={status}
      rockyNow={rockyNow} rickyNow={rickyNow} activity={activity} reading={!walking && !sleepLine && research ? reading : null}
      progress={progress} recent={overview?.recent} onVisit={ready ? visitProject : null} visitError={visitError}
      thought={currentThought} dogNow={dogNow} slot={world?.slot} now={now}/>
    {visitError && phonePage===null && <p className="dog-note" role="status">{visitError}</p>}
    {ready && <>
      {dogNote && <p className="dog-note" key={dogNote.key} role="status">{dogNote.text}</p>}
      {plaque && !room && <Plaque place={placeOf(plaque)}/>}
      {nearWall && !room && <WallCard drawing={drawings[0]} live={liveDrawing && drawings[0]?.slot===world?.slot} onOpen={()=>setGalleryOpen(true)}/>}
      {(prompt || canTalk || nearDog || nearbyInstallation) && <div className="nearby-actions">
        {canTalk && <button className="interact-prompt" type="button" onClick={()=>scene.current?.talk()}>{!prompt && !nearbyInstallation && <kbd>E</kbd>}<MessageSquare size={17}/>Talk to Rocky here</button>}
        {nearbyInstallation && <a className="interact-prompt" href={nearbyInstallation.preview} target="_blank" rel="noopener noreferrer">
          {!prompt && <kbd>E</kbd>}<Monitor size={17}/>Play {nearbyInstallation.title}
        </a>}
        {prompt && <button className="interact-prompt" type="button" onClick={()=>scene.current?.enterNearest()}>
          <kbd>E</kbd><Waves size={16}/>{prompt}
        </button>}
        {nearDog && <div className="dog-actions" role="group" aria-label={`Play with ${pet.name}`}>
          <button className="interact-prompt" type="button" onClick={()=>scene.current?.dog('pet')}><kbd>F</kbd><HandHeart size={16}/>Pet {pet.name}</button>
          <button className="interact-prompt" type="button" onClick={()=>scene.current?.dog('feed')}><kbd>G</kbd><Cookie size={16}/>Feed</button>
          <button className="interact-prompt" type="button" onClick={()=>scene.current?.dog('treat')}><kbd>T</kbd><Bone size={16}/>Treat</button>
        </div>}
      </div>}
      <div className="game-controls">
        <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> <span>Move</span></span>
        <span><Mouse size={15}/><span>Drag to look</span></span>
        <span><kbd>Space</kbd> <span>{flying ? 'Hold to rise' : 'Jump'}</span></span>
        {!room && <span><kbd>Space</kbd> ×2 <span>{flying ? 'Land' : 'Fly'}</span></span>}
        {flying && <span><kbd>Shift</kbd> <span>Descend</span></span>}
        <span><kbd>E</kbd> <span>Interact</span></span>
        <span><kbd>F</kbd><kbd>G</kbd><kbd>T</kbd> <span>{pet.name}</span></span>
      </div>
      <DirectionPad scene={scene}/>
    </>}
    {galleryOpen && <WallGallery onClose={()=>{setGalleryOpen(false); requestAnimationFrame(()=>surface.current?.focus({preventScroll:true}));}}/>}
    {mapOpen && <DistrictMap onClose={()=>setMapOpen(false)} onWaypoint={id=>{
      setMapOpen(false);
      scene.current?.waypoint(id);
      requestAnimationFrame(()=>surface.current?.focus({preventScroll:true}));
    }}/>}
  </section>;
}
