import React, { useEffect, useState } from 'react';
import { placeOf } from './world-config.js';

const labels={curiosity:'Curiosity',expression:'Expression',company:'Company',exploration:'Exploration',quiet:'Quiet',accomplishment:'Accomplishment'};
const statuses={active:'On his mind',waiting:'Waiting room',completed:'Completed',abandoned:'Set aside'};
const when=slot=>new Date(slot*600000).toLocaleDateString(undefined,{month:'short',day:'numeric'});

export function BrainView({ open }) {
  const [record,setRecord]=useState(null);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const abort=new AbortController();
    async function load() {
      try {
        const response=await fetch('/api/v1/mind',{signal:abort.signal});
        if (!response.ok) throw new Error('Mind unavailable');
        setRecord(await response.json());
        setFailed(false);
      } catch {
        if (!abort.signal.aborted) setFailed(true);
      }
    }
    load();
    const refresh=setInterval(load,90000);
    return ()=>{abort.abort();clearInterval(refresh);};
  },[]);
  if (!record) return <p className="phone-empty" role="status">{failed ? 'Rocky’s mind is unavailable right now.' : 'Loading Rocky’s mind…'}</p>;
  const {mind,now,character,projects,recent,interests}=record;
  const threads=mind?.threads ?? [];
  const pending=threads.filter(item=>item.status==='active' || item.status==='waiting');
  return <div className="phone-page">
    {failed && <p className="phone-empty" role="status">Showing Rocky’s last saved state.</p>}
    {now && <section className="thought-card">
      <span className="thought-where">Right now</span>
      <h3>{now.activity ?? now.action}</h3><p>{[now.place,now.mood,now.energy==null ? null : Math.round(now.energy)+'% energy'].filter(Boolean).join(' · ')}</p>
      {now.intention && <p><strong>Next up</strong> · {now.intention}</p>}
      {mind?.decision && <p><strong>Last decision</strong> · {mind.decision.want}</p>}
      {mind?.stagnation && <p><strong>Looking for a new approach</strong> · {mind.stagnation.activity}</p>}
    </section>}
    {mind && <>
      <section className="thought-card">
        <h3>Attention</h3><p>{mind.attention.used} of {mind.attention.capacity} available</p>
        {pending.length ? pending.map(item=><div key={item.id}><span className="thought-where">{statuses[item.status]}</span><p>{item.title}</p></div>) :
          <p>His attention is free right now.</p>}
      </section>
      <details className="thought-card"><summary>Motivation</summary>
        {Object.entries(mind.needs).map(([key,value])=><p key={key}><strong>{labels[key]}</strong> · {Math.round(value)}%</p>)}
      </details>
      {mind.beliefs.length>0 && <details className="thought-card"><summary>Beliefs from experience</summary>
        {mind.beliefs.map(item=><div key={item.id}>
          <h3>{placeOf(item.location)?.name ?? item.location} · {item.topic}</h3>
          <p>{item.positive.length} observations in support · {item.negative.length} against</p>
          {[item.positive.at(-1),item.negative.at(-1)].filter(Boolean).map(entry=><p key={entry.id}>{entry.text}</p>)}
        </div>)}
      </details>}
      {mind.skills.length>0 && <details className="thought-card"><summary>Skills in practice</summary>
        {mind.skills.map(item=><div key={item.name}>
          <h3>{item.name}</h3><p>{item.works} saved works · {item.applied} linked to research · {item.revisions} revisions</p>
          {item.evidence.slice(0,2).map(work=><p key={work.id}>{work.link ? <a href={work.link} target="_blank" rel="noopener noreferrer">{work.title}</a> : work.title}</p>)}
        </div>)}
      </details>}
      {mind.consolidation.length>0 && <details className="thought-card"><summary>Sleep and memory</summary>
        {mind.consolidation.map(item=><p key={item.at}>{when(item.at)} · {item.reviewed} experiences reviewed · {item.reinforced.length} memories strengthened</p>)}
      </details>}
    </>}
    {recent.length>0 && <details className="thought-card"><summary>Recent experiences</summary>
      {recent.map(item=><div key={item.id}><span className="thought-where">{when(item.at)} · {item.kind}</span>
        <p>{item.text}</p>{item.source && <a href={item.source} target="_blank" rel="noopener noreferrer">Source</a>}</div>)}
    </details>}
    {interests?.length>0 && <details className="thought-card"><summary>Current interests</summary>
      {interests.map(item=><p key={item.label}>{item.label} · {item.trend}</p>)}
    </details>}
    <details className="thought-card"><summary>Character</summary>
      <h3>Original character</h3><p>{character.creator.identity}</p><p>{character.creator.personality}</p>
      <p>Ricky · {character.relationship.conversations} recorded conversations</p>
      {character.developed.length>0 && <h3>Learned through experience</h3>}
      {character.developed.map(trait=><div key={trait.kind}><p><strong>{trait.label}</strong></p><p>{trait.evidence[0]?.text}</p></div>)}
      {character.history.map(change=><p key={change.at+change.label}>{when(change.at)} · {change.label} · {change.change}</p>)}
    </details>
    {projects.length>0 && <button type="button" className="phone-text-link" onClick={()=>open('in-progress')}>Current projects</button>}
    <div className="phone-extra-links">
      <button type="button" className="phone-text-link" onClick={()=>open('learning')}>Research notebook</button>
      <button type="button" className="phone-text-link" onClick={()=>open('interests')}>Interests</button>
      <button type="button" className="phone-text-link" onClick={()=>open('studio')}>Creations and commits</button>
    </div>
  </div>;
}
