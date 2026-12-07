import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronRight, Coffee, Compass, Crosshair,
  DoorOpen, GraduationCap, Map, MapPin, Monitor, Music2, Utensils, X
} from 'lucide-react';
import { cityLocation, district, landmarks, lessonAt, rocky } from './world-config.js';

const placeIcons = { relay: Monitor, university: GraduationCap, kitchen: Utensils, pub: Music2, diner: Coffee };
const placeClass = id => `place-${id}`;
const arrows = { up: ArrowUp, left: ArrowLeft, down: ArrowDown, right: ArrowRight };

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
    </ul>
  </dialog>;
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

export function CityView({ snapshot, status, mapOpen, setMapOpen, Link }) {
  const world=snapshot?.world;
  const surface=useRef(null);
  const scene=useRef(null);
  const pin=useRef(null);
  const minimap=useRef(null);
  const latest=useRef(world);
  const [ready,setReady]=useState(false);
  const [unavailable,setUnavailable]=useState(false);
  const [context,setContext]=useState({ room:null, near:null, walking:false, follow:false });
  const { room,near,walking,follow }=context;
  const location=cityLocation(world?.location);
  const place=location ? landmarks[location] : null;
  const lesson=world && lessonAt(world.location,world.slot);
  const roomPlace=room ? landmarks[room] : null;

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
      scene.current=createWorld(element,{initialWorld:latest.current,pin:pin.current,minimap:minimap.current,onContext:setContext});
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
  useEffect(()=>{
    latest.current=world;
    scene.current?.update(world);
  },[world]);
  useEffect(()=>{
    if(mapOpen) scene.current?.clear();
  },[mapOpen]);

  const subtitle=roomPlace?.description || 'Explore the streets and see what Rocky gets up to after dark.';
  const activity=walking ? `Walking to ${place?.name ?? district.name}.`
    : world?.kind==='learn' && lesson ? lesson.activity : world?.sentence ||
      (status==='connected' ? 'Waiting for the next world update.' : 'Connecting to the neighborhood…');
  const prompt=near==='exit' ? 'Return to the street' : near ? `Enter ${landmarks[near].name}` : null;

  return <section className={`game-view${room ? ' game-interior' : ''}`} aria-label="Playable city">
    <div className="city-surface" ref={surface} role="region" tabIndex={0} aria-label="3D city. Move with WASD or arrow keys, and enter with E."/>
    <div className="game-vignette" aria-hidden="true"/>
    <span className="rocky-pin" ref={pin} hidden aria-hidden="true"><i/>{rocky.name}</span>
    <header className="district-title">
      <div className="ui-label"><MapPin size={14}/>{room ? district.name : 'City exploration'}</div>
      <h1>{roomPlace?.name || district.name}</h1>
      <p>{subtitle}</p>
      {room && <button className="text-button" type="button" onClick={()=>scene.current?.exit()}><ArrowLeft size={15}/> Back to street</button>}
    </header>
    <button className="mini-map" type="button" aria-label="Open district map" onClick={()=>setMapOpen(true)} hidden={!!room}>
      <span><Compass size={14}/> District map <span className="north">N</span></span>
      <canvas ref={minimap} width={192} height={118} aria-hidden="true"/>
      <span className="map-key"><i className="you-dot"/> You <i className="rocky-dot"/> Rocky</span>
    </button>
    {unavailable && <div className="world-fallback"><Map size={34}/><p>The 3D city couldn’t load on this device.</p><button type="button" onClick={()=>setMapOpen(true)}>View district map</button></div>}
    {!ready && !unavailable && <p className="loading-city" role="status">Loading {district.name}…</p>}

    <aside className="resident-dock" aria-label="Rocky’s activity">
      <div className="resident-main">
        <div className="resident-portrait" aria-hidden="true"><span className="portrait-head"><i/><i/></span><span className="portrait-scarf"/></div>
        <div className="resident-copy" aria-live="polite">
          <div className="resident-title">{rocky.name}<span>{walking ? 'On the move' : place?.name ?? 'Awaiting first tick'}</span></div>
          <p>{activity}</p>
          {!walking && lesson && <small>{lesson.note}</small>}
        </div>
      </div>
      <div className="resident-actions">
        <button type="button" disabled={!ready} aria-pressed={follow} onClick={()=>scene.current?.focus()}>
          <Crosshair size={15}/>{follow ? 'Stop following' : 'Find Rocky'}
        </button>
        <Link to="activity" aria-label="Open Rocky’s activity journal">Activity <ArrowRight size={14}/></Link>
      </div>
    </aside>
    {ready && <>
      {prompt && <button className="interact-prompt" type="button" onClick={()=>scene.current?.interact()}>
        <kbd>E</kbd><DoorOpen size={17}/>{prompt}
      </button>}
      <div className="game-controls">
        <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> <span>Move</span></span>
        <span><kbd>E</kbd> <span>Enter</span></span>
      </div>
      <DirectionPad scene={scene}/>
    </>}
    {mapOpen && <DistrictMap onClose={()=>setMapOpen(false)} onWaypoint={id=>{
      setMapOpen(false);
      scene.current?.waypoint(id);
      requestAnimationFrame(()=>surface.current?.focus({preventScroll:true}));
    }}/>}
  </section>;
}
