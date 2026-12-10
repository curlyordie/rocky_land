import { Tune, useGallery } from './studio-view.jsx';
import React, { useState } from 'react';
import { ArrowUpRight, RotateCcw, X } from 'lucide-react';
import { arcadeMove, lightPuzzle, lineWinner, pressLight } from './venue-resources.js';

function Arcade({ visit }) {
  const [board,setBoard]=useState(()=>Array(9).fill(null));
  const winner=lineWinner(board), full=board.every(Boolean);
  function play(index) {
    if (board[index] || winner || full) return;
    const next=board.slice();
    next[index]='X';
    const reply=arcadeMove(next,'O',index+next.filter(Boolean).length);
    if (reply!=null) next[reply]='O';
    setBoard(next);
  }
  const replay=Array(9).fill(null);
  visit?.moves?.forEach((cell,i)=>{replay[cell]=i%2===0 ? 'X' : 'O';});
  return <section className="thought-card">
    <h3>Three in a Row</h3>
    <p aria-live="polite">{winner==='X' ? 'You won.' : winner==='O' ? 'The terminal won.' : full ? 'Draw.' : 'You play X against the terminal.'}</p>
    <div className="arcade-board">{board.map((mark,i)=><button type="button" key={i} disabled={!!mark || !!winner || full}
      aria-label={mark ? `Cell ${i+1}, ${mark}` : `Play cell ${i+1}`} onClick={()=>play(i)}>{mark ?? '·'}</button>)}</div>
    <button type="button" className="hud-button hud-text" onClick={()=>setBoard(Array(9).fill(null))}><RotateCcw size={14}/> Reset</button>
    {visit && <><h3>Rocky’s last game</h3><p>{visit.detail}</p>
      <div className="arcade-board" aria-label="Rocky’s final board">{replay.map((mark,i)=><span key={i}>{mark ?? '·'}</span>)}</div></>}
  </section>;
}

function Lights({ visit }) {
  const [seed,setSeed]=useState(2);
  const [board,setBoard]=useState(()=>lightPuzzle(2));
  const clear=board.every(lit=>!lit);
  return <section className="thought-card">
    <h3>Lights Out</h3>
    <p aria-live="polite">{clear ? 'All lights out.' : 'Turn off every light. Each press flips its neighbours too.'}</p>
    <div className="arcade-board">{board.map((lit,i)=><button type="button" key={i} disabled={clear}
      aria-label={`Light ${i+1}, ${lit ? 'on' : 'off'}`} onClick={()=>setBoard(current=>pressLight(current,i))}>{lit ? '●' : '○'}</button>)}</div>
    <button type="button" className="hud-button hud-text" onClick={()=>{setSeed(seed+1);setBoard(lightPuzzle(seed+1));}}>New puzzle</button>
    {visit && <p>Rocky’s last round · {visit.detail}</p>}
  </section>;
}

function VenueShowcase({ room, selection }) {
  const {data,error}=useGallery();
  const tune=selection?.title ? data?.tunes?.find(item=>selection.tuneId!=null ? item.id===selection.tuneId : item.title===selection.title) : data?.tunes?.[0];
  const drawing=selection?.drawingId!=null ? data?.drawings?.find(item=>item.id===selection.drawingId) : data?.drawings?.[0];
  return <section className="thought-card">
    <span className="thought-where">{room==='pub' ? 'On the jukebox' : 'On Rocky’s wall'}</span>
    {room==='pub' && tune ? <Tune tune={tune}/> : room==='home' && drawing ? <>
      <h3>{drawing.topic}</h3><img src={drawing.png} alt={drawing.topic}/>
      <p>{drawing.why ?? drawing.caption}</p>
    </> : <p>{error ? 'The display is temporarily unavailable.' : !data ? 'Loading Rocky’s work…' : 'Nothing on display yet.'}</p>}
  </section>;
}

export function VenueView({ collection, visit, room, workshop, selection, onClose }) {
  const [video,setVideo]=useState(null);
  return <section className="activity-panel venue-panel" aria-labelledby="venue-title">
    <header><h2 id="venue-title">{collection.title}</h2>
      <button type="button" className="icon-button" aria-label="Close collection" onClick={onClose}><X size={17}/></button></header>
    <div className="venue-items">
      {['pub','home'].includes(room) && <VenueShowcase room={room} selection={selection}/>}
      {room==='relay' && workshop && <article className="thought-card">
        <span className="thought-where">Rocky’s game · Relay Net Café</span>
        <h3>{workshop.title}</h3><p>{workshop.note}</p>
        <a href={workshop.play} target="_blank" rel="noopener noreferrer">Open {workshop.format} <ArrowUpRight size={13}/></a>
      </article>}
      {collection.game && <><Arcade visit={visit?.id==='three' ? visit : null}/><Lights visit={visit?.id==='lights' ? visit : null}/></>}
      {collection.items.map(item=><article className="thought-card" key={item.id}>
        {collection.featured?.id===item.id && <span className="thought-where">In the front display</span>}
        <h3>{item.title}</h3><p>{item.credit}</p>
        {item.image && <img loading="lazy" src={item.image} alt={item.title} onError={event=>{event.currentTarget.hidden=true;}}/>}
        {item.video && (video===item.id ? <iframe title={item.title} src={`https://www.youtube-nocookie.com/embed/${item.video}`} allowFullScreen/>
          : <button type="button" className="hud-button hud-text" onClick={()=>setVideo(item.id)}>Load video</button>)}
        <p>{item.detail}</p>
        {visit?.id===item.id && <p>Rocky looked at this recently.</p>}
        <a href={item.url} target="_blank" rel="noopener noreferrer">Open source <ArrowUpRight size={13}/></a>
      </article>)}
      {collection.catalog && <a href={collection.catalog} target="_blank" rel="noopener noreferrer">Browse The Met’s collection <ArrowUpRight size={13}/></a>}
    </div>
  </section>;
}
