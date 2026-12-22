import React, { useState } from 'react';

export function OwnerView() {
  const [key,setKey]=useState('');
  const [report,setReport]=useState(null);
  const [error,setError]=useState('');
  const [githubCheck,setGithubCheck]=useState('');
  const [pending,setPending]=useState(false);
  const [planningCap,setPlanningCap]=useState('');
  async function request(action,value) {
    setPending(true);
    setError('');
    setGithubCheck('');
    const headers={Authorization:'Bearer '+key,'Content-Type':'application/json'};
    try {
      if (action) {
        const response=await fetch('/api/rocky/owner',{method:'POST',headers,
          body:JSON.stringify(['rollback','retry-publish','ward-rollback','ward-hide','ward-retry'].includes(action) ? {action,slot:value} : {action,value})});
        if (!response.ok) throw new Error(action==='check-github' ? 'Could not check GitHub access.' : 'The change could not be saved.');
        if (action==='check-github') {
          const check=await response.json();
          const messages={
            readable:'GitHub confirmed access to the repository and branch.',
            'branch-missing':'GitHub confirmed repository access. Rocky will try to create the branch on the first publish.',
            'invalid-target':'Check the repository owner, name, and branch in the Worker settings.',
            'missing-secret':'Add the GitHub token as an encrypted Worker secret.',
            'invalid-secret-format':'The Worker secret is malformed. Paste the token itself, without quotes or a Bearer prefix.'
          };
          const failures={
            authentication:'GitHub rejected the token. Check whether it has expired or been revoked.',
            permission:'GitHub refused access. Check the token’s repository selection and Contents permission.',
            'repository-not-found':'GitHub could not find the repository with this token. Check that the token includes the configured workspace.',
            'rate-limit':'GitHub rate-limited the access check. Try again later.',
            timeout:'The Worker waited eight seconds for GitHub without completing the check.',
            network:'The Worker could not connect to GitHub.',
            redirect:'GitHub redirected the request. Check whether the repository was renamed or transferred.',
            response:'The Worker received a GitHub response it could not verify.'
          };
          const detail=check.http ? ' (HTTP '+check.http+')' : '';
          setGithubCheck(messages[check.status] ?? ((failures[check.reason] ?? 'GitHub access check failed.')+detail));
          return;
        }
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
        onChange={event=>{setKey(event.target.value);setReport(null);setGithubCheck('');}} required maxLength={256}/></label>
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
        <p>{report.githubConfigured ? (report.githubDisabled ? 'GitHub publishing paused' : 'GitHub publishing configured') : 'GitHub publishing awaits workspace settings'}</p>
        {report.githubTarget && <p>{report.githubTarget.repository} · {report.githubTarget.branch}</p>}
        {report.githubConfigured && <button type="button" disabled={pending} onClick={()=>request('check-github')}>Check GitHub access</button>}
        {githubCheck && <p role="status">{githubCheck}</p>}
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
          {report.githubConfigured && item.remote && item.status==='failed' && /^(GitHub |The committed)/.test(item.error ?? '') &&
            <button type="button" disabled={pending} onClick={()=>request('ward-retry',item.slot)}>Retry GitHub upload</button>}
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
