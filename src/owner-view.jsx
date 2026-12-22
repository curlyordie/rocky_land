import React, { useState } from 'react';

export function OwnerView() {
  const [key,setKey]=useState('');
  const [report,setReport]=useState(null);
  const [error,setError]=useState('');
  const [pending,setPending]=useState(false);
  const [planningCap,setPlanningCap]=useState('');
  async function request(action,value) {
    setPending(true);
    setError('');
    const headers={Authorization:'Bearer '+key,'Content-Type':'application/json'};
    try {
      if (action) {
        const response=await fetch('/api/rocky/owner',{method:'POST',headers,
          body:JSON.stringify(['rollback','retry-publish','ward-rollback','ward-hide'].includes(action) ? {action,slot:value} : {action,value})});
        if (!response.ok) throw new Error('The change could not be saved.');
      }
      const response=await fetch('/api/rocky/owner',{headers,cache:'no-store'});
      if (!response.ok) throw new Error(response.status===401 ? 'Enter your owner key.' : 'The owner report is unavailable.');
      const next=await response.json();
      setReport(next);
      setPlanningCap(String(next.planningCap));
    } catch (err) { setError(err.message); }
    finally { setPending(false); }
  }

  return <div className="phone-page">
    <form className="thought-card" onSubmit={event=>{event.preventDefault();request();}}>
      <label>Owner key <input type="password" autoComplete="off" value={key}
        onChange={event=>{setKey(event.target.value);setReport(null);}} required maxLength={256}/></label>
      <button type="submit" disabled={pending}>Load controls</button>
      {error && <p role="alert">{error}</p>}
    </form>
    {report && <>
      <section className="thought-card">
        <h3>{report.paused ? 'World paused' : 'World running'}</h3>
        <button type="button" disabled={pending} onClick={()=>request(report.paused ? 'resume' : 'pause')}>
          {report.paused ? 'Resume Rocky' : 'Pause Rocky'}
        </button>
        <p>{report.budget.neuronsUsed} of {report.budget.dailyCap} daily neurons used</p>
        <form onSubmit={event=>{event.preventDefault();request('planning-cap',Number(planningCap));}}>
          <label>Project planning cutoff <input type="number" min="0" max={report.budget.reflectionCap} step="1"
            value={planningCap} onChange={event=>setPlanningCap(event.target.value)} required/></label>
          <button type="submit" disabled={pending}>Save cutoff</button>
        </form>
        <p>{report.githubConfigured ? (report.githubDisabled ? 'GitHub publishing paused' : 'GitHub publishing enabled') : 'GitHub publishing awaits repository access'}</p>
        {report.githubConfigured && <button type="button" disabled={pending}
          onClick={()=>request(report.githubDisabled ? 'enable-github' : 'disable-github')}>
          {report.githubDisabled ? 'Enable GitHub publishing' : 'Pause GitHub publishing'}
        </button>}
      </section>
      {report.projects?.length>0 && <section className="thought-card">
        <h3>Projects and outcomes</h3>
        {report.projects.map(project=><div key={project.id}>
          <p>{project.title} · {project.status}</p>
          {project.milestones.slice(-2).map(item=><p key={item.at}>{item.status} · {item.text}</p>)}
        </div>)}
      </section>}
      <section className="thought-card">
        <h3>Workshop releases</h3>
        {report.releases.releases.map(item=><div key={item.slot}>
          <p>{item.title} · {item.slot===report.liveRelease ? 'Live' : 'Earlier version'}</p>
          <p>GitHub · {item.status}</p>
          {item.error && <p>{item.error}</p>}
          {item.commit && <a href={item.commit} target="_blank" rel="noopener noreferrer">Verified commit</a>}
          {report.githubConfigured && item.status==='failed' && <button type="button" disabled={pending}
            onClick={()=>request('retry-publish',item.slot)}>Retry GitHub upload</button>}
          {item.slot!==report.liveRelease && <button type="button" disabled={pending} onClick={()=>request('rollback',item.slot)}>Make this version live</button>}
        </div>)}
      </section>
      {report.installations?.length>0 && <section className="thought-card">
        <h3>Ward installations</h3>
        {report.installations.map(item=><div key={item.slot}>
          <p>{item.title} · {item.active ? 'In the ward' : item.status}</p>
          {item.error && <p>{item.error}</p>}
          <a href={item.preview} target="_blank" rel="noopener noreferrer">Play preview</a>
          {item.active && <button type="button" disabled={pending} onClick={()=>request('ward-hide',item.slot)}>Remove from ward</button>}
          {!item.active && item.status==='verified' && <button type="button" disabled={pending}
            onClick={()=>request('ward-rollback',item.slot)}>Make this version live</button>}
        </div>)}
      </section>}
      <details className="thought-card">
        <summary>Scheduled visits</summary>
        {report.ticks.map(tick=><p key={tick.slot}>{new Date(tick.created_at).toLocaleString()} · {tick.sentence ?? 'Claimed, awaiting a saved outcome'}</p>)}
      </details>
    </>}
  </div>;
}
