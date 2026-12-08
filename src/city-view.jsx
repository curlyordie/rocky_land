import { dogAgenda, dogModeLabel, STUDY_END, thoughtAt, worldSeconds } from './life-world.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown, ArrowLeft, Brain, Building2, Hammer, ArrowRight, ArrowUp, Bone, ChevronRight, Cookie, HandHeart, Coffee, Compass, Crosshair,
  DoorOpen, GraduationCap, House, Images, Map, MapPin, Palette, ShoppingCart, MessageSquare, Monitor, Mouse, Music2, Sprout, Utensils, Waves, X
} from 'lucide-react';
import { builtPlaces, cityLocation, district, landmarks, pet, placeOf, rocky, setBuiltPlaces } from './world-config.js';
import { openDistricts, placeFor } from './rocky-city.js';
import { RockyChat } from './rocky-chat.jsx';
import { strokesToSvg } from './drawings.js';
import { drawingProgress } from './wall.js';
import rockyPortrait from './assets/rocky-portrait.webp';

const placeIcons = { garden: Sprout, lake: Waves, relay: Monitor, university: GraduationCap, kitchen: Utensils, pub: Music2, diner: Coffee, market: ShoppingCart, home: House, wall: Palette };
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
      <div><span className="ui-label"><Compass size={14}/> District map</span><h2 id="map-title">{district.name}</h2></div>
      <button className="icon-button close-map" type="button" aria-label="Close map" onClick={onClose}><X size={20}/></button>
    </div>
    <ul className="destination-list">
      {Object.entries(landmarks).map(([id,place]) => {
        const Icon = placeIcons[id];
        return <li key={id}><button type="button" className={placeClass(id)} onClick={() => onWaypoint(id)}>
          <span className="destination-icon"><Icon size={20}/></span>
          <span><strong>{place.name}</strong><small>{place.subject}</small></span>
          <ChevronRight size={18} />
        </button></li>;
      })}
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
  return <dialog ref={ref} className="map-dialog wall-gallery" onCancel={event => { event.preventDefault(); onClose(); }} aria-labelledby="wall-title">
    <div className="map-head">
      <div><span className="ui-label"><Palette size={14}/> Chalk wall</span><h2 id="wall-title">Rocky’s drawings</h2></div>
      <button className="icon-button" type="button" aria-label="Close gallery" onClick={onClose}><X size={20}/></button>
    </div>
    {state.error && <p>The gallery won’t load right now. Try again in a moment.</p>}
    {!state.items && !state.error && <p>Fetching the wall…</p>}
    {state.items && !state.items.length && <p>Rocky hasn’t drawn anything yet. Give him a bit.</p>}
    {state.items && state.items.length > 0 && <ul className="wall-grid">{state.items.map(item => <li key={item.id}>
      <Chalk drawing={item}/>
      <strong>{item.topic}</strong>
      <small>{item.why ? item.why : item.caption}</small>
      <span>{when(item.created_at)}{item.url && <> · <a href={item.url} target="_blank" rel="noopener noreferrer">Source</a></>} · <a href={`/media/drawings/${item.id}.png?download=1`} download>PNG</a></span>
    </li>)}</ul>}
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

const meters = [['hydration','Water'], ['fullness','Food'], ['energy','Energy'], ['ricky',pet.name]];
const level = (state,key) => key==='ricky' ? state.ricky?.fullness ?? 0 : state[key];

function Needs({ state }) {
  return <div className="needs" aria-label="Rocky’s needs">{meters.map(([key,label])=>
    <div key={key}><label title={key==='ricky' ? `How fed ${pet.name} is` : undefined}>{label} <span>{level(state,key)}%</span><meter min={0} max={100} low={33} optimum={100}
      value={level(state,key)} aria-label={key==='ricky' ? `${pet.name}’s food` : label}/></label></div>
  )}</div>;
}

function RockyProfile({ state,thought,dogStatus,stale,onClose }) {
  const ref=useRef(null);
  useEffect(()=>{
    const dialog=ref.current;
    dialog.showModal();
    return ()=>{if(dialog.open) dialog.close();};
  },[]);
  const life=state?.life;
  const mood=life?.mood?.kind ?? (state?.asleep ? 'Tired' : state?.disposition ?? 'Settled');
  return <dialog className="map-dialog rocky-profile" ref={ref} aria-labelledby="profile-title"
    onCancel={event=>{event.preventDefault();onClose();}}>
    <div className="map-head">
      <div><h2 id="profile-title">Rocky’s thoughts</h2></div>
      <button className="icon-button" aria-label="Close thoughts" onClick={onClose}><X size={19}/></button>
    </div>
    {!state ? <p>Rocky is waiting for his next visit.</p> : <>
      <section className="thought-panel" aria-label="Current mood and thought">
        <div className="thought-status"><strong>{mood}</strong><span>{thought?.where}{stale ? ' · Last saved visit' : ''}</span></div>
        <blockquote>{thought?.text ?? state.view ?? state.want}</blockquote>
        <p>{thought?.activity ?? state.experience?.activity}</p>
        {life?.mood?.strength>0 && life.mood.reason!==thought?.text && <p>{life.mood.reason}</p>}
        {life?.mood?.source && <a href={life.mood.source} target="_blank" rel="noopener noreferrer">What he read</a>}
      </section>
      {dogStatus && <section className="thought-panel"><h3>{pet.name} right now</h3><p>{dogStatus}</p></section>}
      {life?.exchange && <section className="thought-panel">
        <h3>With {pet.name}</h3><p>{life.exchange.rocky}</p><p>{life.exchange.ricky}</p>{life.exchange.after!==life.thought?.text && <p>{life.exchange.after}</p>}
      </section>}
      {life?.encounter && <section className="thought-panel"><h3>A familiar face</h3><p>{life.encounter.text}</p></section>}
      {life?.traits && <section className="thought-panel">
        <h3>Personality</h3>
        <dl className="life-traits">{Object.entries(life.traits).map(([trait,score])=><div key={trait}>
          <dt>{trait}</dt><dd><meter min={0} max={100} value={score} aria-label={trait}/></dd>
        </div>)}</dl>
      </section>}
      <Needs state={state}/>
      <div className="profile-view"><p>{state.disposition}</p><small>{state.want}</small>
        {state.buzz>=18 && <small>Currently buzzed</small>}
        {state.pantry && <small>{pet.name}’s cupboard: {state.pantry.dogFood} scoops of kibble, {state.pantry.treats} treats</small>}
      </div>
      <h3>Interests</h3>
      <div className="interest-list">{state.interests.map(interest=><details key={interest.name}>
        <summary>{interest.name} <span>{interest.score<0 ? 'Skeptical' : interest.score<5 ? 'Curious' : interest.score<11 ? 'Growing interest' : 'Strong interest'}</span></summary>
        {interest.evidence ? <p>{interest.evidence.point} <a href={interest.evidence.url} target="_blank" rel="noopener noreferrer">Source</a></p> : <p>No research notes on this interest yet.</p>}
      </details>)}</div>
    </>}
  </dialog>;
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

export function CityView({ snapshot, status, mapOpen, setMapOpen }) {
  const world=snapshot?.world;
  const surface=useRef(null);
  const scene=useRef(null);
  const pin=useRef(null);
  const minimap=useRef(null);
  const latest=useRef({world,resident:snapshot?.resident});
  const [chatOpen,setChatOpen]=useState(false);
  const [profileOpen,setProfileOpen]=useState(false);
  const [ready,setReady]=useState(false);
  const [unavailable,setUnavailable]=useState(false);
  const [context,setContext]=useState({ room:null, near:null, walking:false, follow:false, canTalk:false, nearDog:false, nearWall:false, plaque:null, bedtime:'awake',atLake:false,atGarden:false,rowing:false });
  const { room,near,walking,follow,canTalk,nearDog,nearWall,plaque,bedtime,atLake,atGarden,rowing }=context;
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
  const drawingVisit=residentState?.experience?.action==='draw';
  const liveDrawing=drawingVisit && drawingProgress(world?.slot,now)<1;
  const roomPlace=room ? placeOf(room) : null;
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
    import('./scene.js').then(({createWorld})=>{
      if (!active) return;
      scene.current=createWorld(element,{initialWorld:latest.current.world,pin:pin.current,minimap:minimap.current,onContext:setContext,onTalk:()=>setChatOpen(true),onDog:showDogNote,onDogFood:dogFood,onDogFed:dogFed});
      scene.current.setCity(latest.current.city);
      scene.current.update(latest.current.world,latest.current.resident);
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
    latest.current={...latest.current,world,resident:residentState};
    scene.current?.update(world,residentState);
  },[world,residentState]);
  useEffect(()=>{
    if(mapOpen || chatOpen || profileOpen || galleryOpen) scene.current?.pause();
  },[mapOpen,chatOpen,profileOpen,galleryOpen]);

  const visitorPlace=roomPlace ?? (atGarden ? landmarks.garden : atLake ? landmarks.lake : null);
  const currentThought=thoughtAt(residentState?.life,world?.slot,now);
  const dogNow=dogAgenda(residentState?.life?.dog,world?.slot,now);
  const dogWhere=dogNow ? placeOf(dogNow.location)?.name : null;
  const dogStatus=dogNow ? [dogModeLabel[dogNow.mode],dogWhere && 'near '+dogWhere].filter(Boolean).join(' ') : null;
  const aside=currentThought && currentThought!==residentState?.life?.thought;
  const stale=age>840;
  const withRicky=residentState?.experience?.action==='talkDog' && residentState?.life?.exchange;
  const subtitle=visitorPlace?.description || 'Walk the streets at eye level. Find Rocky or choose a stop on the map.';
  const visit=world?.kind==='learn' && research && world.sentence?.endsWith(research.observation)
    ? world.sentence.slice(0,-research.observation.length).trim()
    : world?.sentence;
  const sleepLine=bedtime==='inside' || (asleep && (!bedtime || bedtime==='awake'))
    ? 'Rocky is asleep. Ricky is asleep in his kennel.'
    : bedtime==='toKennel' || bedtime==='tuckingIn' ? 'Rocky is walking Ricky to his kennel.'
    : bedtime==='entering' ? 'Ricky is asleep in his kennel. Rocky is heading to bed.'
    : bedtime==='waking' || bedtime==='collecting' ? 'Rocky is collecting Ricky.'
    : walking && location==='home' && asleep ? 'Heading home to bed.'
    : null;
  const activity=sleepLine || (walking ? `Walking to ${place?.name ?? district.name}.`
    : !visit ? (status==='connected' ? 'Waiting for the next world update.' : 'Connecting to the neighborhood…')
    : world?.kind==='learn' && !reading ? `Taking a break near ${place?.name ?? 'the café'}.`
    : residentState?.experience?.action==='row' && age>=270 ? 'Back on dry land.'
    : drawingVisit && !liveDrawing ? 'Finished drawing at the Chalk Wall.' : visit);
  const prompt=near==='exit' ? 'Return to the street' : near==='lake' ? 'Watch the rowboat' : near ? `Enter ${placeOf(near)?.name}` : null;

  return <section className={`game-view${room ? ' game-interior' : ''}`} aria-label="Playable city">
    <div className="city-surface" ref={surface} role="region" tabIndex={0} aria-label="First-person city. Move with WASD, drag or use the left and right arrows to look, and interact with E."/>
    <div className="game-vignette" aria-hidden="true"/>
    {ready && <span className="reticle" aria-hidden="true"/>}
    <span className="rocky-pin" ref={pin} hidden aria-hidden="true"><i/>{rocky.name}</span>
    <header className="district-title">
      <div className="ui-label"><MapPin size={14}/>{room ? district.name : 'Street level'}</div>
      <h1>{visitorPlace?.name || district.name}</h1>
      <p>{subtitle}</p>
      {room && <button className="text-button" type="button" onClick={()=>scene.current?.exit()}><ArrowLeft size={15}/> Back to street</button>}
    </header>
    <button className="mini-map" type="button" aria-label="Open district map" onClick={()=>setMapOpen(true)} hidden={!!room}>
      <span><Compass size={14}/> District map <span className="north">N</span></span>
      <canvas ref={minimap} width={192} height={118} aria-hidden="true"/>
      <span className="map-key"><i className="you-dot"/> You <i className="rocky-dot"/> Rocky <i className="ricky-dot"/> {pet.name}</span>
    </button>
    {unavailable && <div className="world-fallback"><Map size={34}/><p>The 3D city couldn’t load on this device.</p><button type="button" onClick={()=>setMapOpen(true)}>View district map</button></div>}
    {!ready && !unavailable && <p className="loading-city" role="status">Loading {district.name}…</p>}

    <aside className="resident-dock" aria-label="Rocky’s activity">
      <div className="resident-main">
        <img className="resident-portrait" src={rockyPortrait} width="46" height="47" alt="" />
        <div className="resident-copy" aria-live="polite">
          <div className="resident-title">{rocky.name}<span>{sleepLine && (bedtime==='inside' || asleep) ? `Asleep · ${place?.name ?? 'home'}` : walking ? 'On the move' : place?.name ?? 'Awaiting first tick'}</span></div>
          <p>{activity}</p>
          {!walking && !sleepLine && reading && <>
            {reading.total>1 && <span className="reading-step" key={reading.index}><b>Reading {reading.index+1} of {reading.total}</b>{reading.item.why && ' · '+reading.item.why}</span>}
            <small key={'t'+reading.index}>{reading.item.observation}</small>
            <a className="dock-source" href={reading.item.url} target="_blank" rel="noopener noreferrer">{reading.item.fixture ? 'Local note' : 'Retrieved source'}: {reading.item.source}</a>
          </>}
          {aside && !sleepLine && !walking && <small className="rocky-aside">“{currentThought.text}”</small>}
          {stale && <small>Last world update {Math.floor(age/60)} min ago</small>}
        </div>
      </div>
      {residentState?.life && <p className="resident-life"><strong>{residentState.life.mood.kind}</strong> {dogStatus && !rowing && <span>{pet.name} · {dogStatus}</span>}</p>}
      {withRicky && canTalk && !walking && <p className="boat-status">{withRicky.ricky}</p>}
      {rowing && <p className="boat-status">{pet.name} is in the boat with Rocky</p>}
      {residentState && <Needs state={residentState}/>}
      <div className="resident-actions">
        <button type="button" className="profile-button thoughts-button" aria-label="Rocky’s thoughts" onClick={()=>setProfileOpen(true)}><Brain size={15}/><span>Thoughts</span></button>
        <button type="button" disabled={!ready} aria-pressed={follow} onClick={()=>scene.current?.focus()}>
          <Crosshair size={15}/>{follow ? 'Stop following' : 'Find Rocky'}
        </button>
        <button type="button" onClick={()=>setChatOpen(true)}><MessageSquare size={15}/>Talk to Rocky</button>
      </div>
    </aside>
    {ready && <>
      {dogNote && <p className="dog-note" key={dogNote.key} role="status">{dogNote.text}</p>}
      {plaque && !room && <Plaque place={placeOf(plaque)}/>}
      {nearWall && !room && <WallCard drawing={drawings[0]} live={liveDrawing && drawings[0]?.slot===world?.slot} onOpen={()=>setGalleryOpen(true)}/>}
      {(prompt || canTalk || nearDog) && <div className="nearby-actions">
        {canTalk && <button className="interact-prompt" type="button" onClick={()=>scene.current?.talk()}><kbd>E</kbd><MessageSquare size={17}/>Talk to Rocky here</button>}
        {prompt && <button className="interact-prompt" type="button" onClick={()=>scene.current?.enterNearest()}>
          {!canTalk && <kbd>E</kbd>}{near==='lake' ? <Waves size={16}/> : <DoorOpen size={16}/>}{prompt}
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
        <span><kbd>E</kbd> <span>Interact</span></span>
        <span><kbd>F</kbd><kbd>G</kbd><kbd>T</kbd> <span>{pet.name}</span></span>
      </div>
      <DirectionPad scene={scene}/>
    </>}
    {galleryOpen && <WallGallery onClose={()=>{setGalleryOpen(false); requestAnimationFrame(()=>surface.current?.focus({preventScroll:true}));}}/>}
    {profileOpen && <RockyProfile state={residentState} thought={currentThought} dogStatus={dogStatus} stale={stale} onClose={()=>setProfileOpen(false)}/>}
    <RockyChat open={chatOpen} onClose={()=>{setChatOpen(false); requestAnimationFrame(()=>surface.current?.focus({preventScroll:true}));}}/>
    {mapOpen && <DistrictMap onClose={()=>setMapOpen(false)} onWaypoint={id=>{
      setMapOpen(false);
      scene.current?.waypoint(id);
      requestAnimationFrame(()=>surface.current?.focus({preventScroll:true}));
    }}/>}
  </section>;
}
