import { readLimited } from './limits.js';
import { projectHtml, workshopRows } from './workshop.js';
import { validGame, gameShape } from './workshop-games.js';
import { operator } from './operator.js';

const repository='curlyordie/rocky-workshop';
const branch='main';
const root='https://api.github.com/repos/'+repository;
const schema=[
  `CREATE TABLE IF NOT EXISTS rocky_releases (
    slot INTEGER PRIMARY KEY, project INTEGER NOT NULL UNIQUE, title TEXT NOT NULL, note TEXT NOT NULL,
    shape TEXT NOT NULL UNIQUE, html TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, retry_at INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'queued', commit_sha TEXT, error TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS rocky_controls (
    id INTEGER PRIMARY KEY CHECK(id=1), paused INTEGER NOT NULL DEFAULT 0, live_release INTEGER,
    planning_cap INTEGER, github_disabled INTEGER NOT NULL DEFAULT 0
  )`,
  'INSERT OR IGNORE INTO rocky_controls(id) VALUES (1)'
];
const absent=error=>/no such table: (?:main\.)?rocky_(?:releases|controls)/i.test(error?.message ?? '');
const projectPath=slot=>'projects/'+slot+'.html';
const commitUrl=sha=>/^[a-f0-9]{40}$/.test(sha ?? '') ? 'https://github.com/'+repository+'/commit/'+sha : null;

export const githubConfigured=env=>env.ROCKY_GITHUB_REPO===repository && !!env.ROCKY_GITHUB_TOKEN;
export async function ensureReleaseStore(db) {
  await db.batch(schema.map(sql=>db.prepare(sql)));
}
export async function worldControls(db) {
  try {
    const row=await db.prepare('SELECT paused,live_release,planning_cap,github_disabled FROM rocky_controls WHERE id=1').first();
    return {paused:!!row?.paused,liveRelease:row?.live_release ?? null,
      planningCap:row?.planning_cap ?? operator.scheduledNeurons,githubDisabled:!!row?.github_disabled};
  } catch (error) {
    if (!absent(error)) throw error;
    return {paused:false,liveRelease:null,planningCap:operator.scheduledNeurons,githubDisabled:false};
  }
}

export async function releaseReport(db) {
  try {
    const current=await worldControls(db);
    const result=await db.prepare('SELECT slot,project,title,note,status,commit_sha,error,attempts,retry_at FROM rocky_releases ORDER BY slot=COALESCE((SELECT live_release FROM rocky_controls WHERE id=1),-1) DESC,slot DESC LIMIT 20').all();
    return {active:current.liveRelease,releases:(result.results ?? []).map(({commit_sha,...row})=>({
      ...row,commit:commitUrl(commit_sha),play:'/media/workshop/'+row.project+'.html'
    }))};
  } catch (error) {
    if (!absent(error)) throw error;
    return {active:null,releases:[]};
  }
}

// The workshop's graph is executable data. Check every reachable state can still reach an ending.
export function releasePlayable(game) {
  if (!validGame(game)) return false;
  const pending=[game.start];
  const movesByState=new Map();
  const exits=new Set();
  while (pending.length) {
    const state=pending.pop();
    if (movesByState.has(state)) continue;
    const scene=game.scenes[Math.floor(state/10)];
    const amount=state%10;
    const next=scene.moves.filter(([, ,cost])=>amount+cost>=0)
      .map(([,target,cost])=>target*10+Math.min(9,amount+cost));
    movesByState.set(state,next);
    if (!scene.moves.length) exits.add(state);
    pending.push(...next);
  }
  let previousSize;
  do {
    previousSize=exits.size;
    for (const [state,moves] of movesByState) if (moves.some(move=>exits.has(move))) exits.add(state);
  } while (exits.size>previousSize);
  return exits.size===movesByState.size;
}

export async function stageRelease(db,slot,previous,note) {
  const item=Number.isSafeInteger(previous) && await workshopRows(db,previous);
  if (!item || item.type!=='custom' || !validGame(item.game)) {
    return {status:'failed',text:'I need a saved playable workshop project before I can release it.'};
  }
  if (!releasePlayable(item.game)) return {status:'failed',text:'Some reachable game states have no way to an ending. I need to revise the rules.'};
  const html=projectHtml(item);
  if (new TextEncoder().encode(html).length>48_000) return {status:'failed',text:'The exported game is too large to release.'};
  await ensureReleaseStore(db);
  const shape=gameShape(item.game);
  const duplicate=await db.prepare('SELECT slot FROM rocky_releases WHERE project=? OR shape=? LIMIT 1').bind(item.slot,shape).first();
  if (duplicate) return {status:'failed',text:'Those rules are already in a workshop release. I can change how it plays and try again.'};
  const title=item.title;
  return {status:'completed',text:'I released “'+title+'” at the Workshop after checking its playable endings.',
    link:'/media/workshop/'+item.slot+'.html',
    statements:[
      db.prepare('INSERT INTO rocky_releases(slot,project,title,note,shape,html) VALUES (?,?,?,?,?,?)')
        .bind(slot,item.slot,title,note || item.note,shape,html),
      db.prepare('UPDATE rocky_controls SET live_release=? WHERE id=1').bind(slot)
    ]};
}

export async function setWorldControl(db,action,value) {
  await ensureReleaseStore(db);
  if (action==='rollback') {
    const row=await db.prepare('UPDATE rocky_controls SET live_release=? WHERE id=1 AND EXISTS (SELECT 1 FROM rocky_releases WHERE slot=?) RETURNING id')
      .bind(value,value).first();
    return !!row;
  }
  if (action==='retry-publish') {
    const row=await db.prepare("UPDATE rocky_releases SET status='queued',attempts=0,retry_at=0,error=NULL WHERE slot=? AND status='failed' RETURNING slot")
      .bind(value).first();
    return !!row;
  }
  if (action==='planning-cap') {
    if (!Number.isInteger(value) || value<0 || value>operator.scheduledNeurons) return false;
    await db.prepare('UPDATE rocky_controls SET planning_cap=? WHERE id=1').bind(value).run();
    return true;
  }
  if (action==='enable-github' || action==='disable-github') {
    await db.prepare('UPDATE rocky_controls SET github_disabled=? WHERE id=1').bind(Number(action==='disable-github')).run();
    return true;
  }
  if (action!=='pause' && action!=='resume') return false;
  await db.prepare('UPDATE rocky_controls SET paused=? WHERE id=1').bind(action==='pause' ? 1 : 0).run();
  return true;
}

const encode=value=>btoa(Array.from(new TextEncoder().encode(value),byte=>String.fromCharCode(byte)).join(''));

async function githubRequest(env,request,path,options={}) {
  const response=await request(root+path,{
    ...options,redirect:'error',signal:AbortSignal.timeout(4500),
    headers:{Authorization:'Bearer '+env.ROCKY_GITHUB_TOKEN,Accept:'application/vnd.github+json',
      'User-Agent':'Rocky-Land', 'X-GitHub-Api-Version':'2022-11-28','Content-Type':'application/json'}
  });
  if (!response.ok) {
    await response.body?.cancel();
    return {status:response.status};
  }
  return {status:response.status,json:JSON.parse(await readLimited(response.body,110_000))};
}

export async function commitArtifact(env,request,{path,branch,title,note,project,text}) {
  if (!githubConfigured(env) || !(
    branch==='main' && /^projects\/\d{1,12}\.html$/.test(path) ||
    branch==='rocky-development' && /^ward\/\d{1,12}\/\d{1,12}\.json$/.test(path)
  )) throw new Error('GitHub path is outside the workspace.');
  const file='/contents/'+path;
  const content=encode(text);
  const get=ref=>githubRequest(env,request,file+'?ref='+ref);
  const head=await get(branch);
  let sha;
  if (head.status===404) {
    const message='Release '+title.replace(/\s+/g,' ').slice(0,90)+'\n\n'+note.slice(0,350)+'\n\nRocky Land project '+project;
    const written=await githubRequest(env,request,file,{method:'PUT',body:JSON.stringify({branch,message,content})});
    if (written.status!==201) throw new Error('GitHub rejected the write (HTTP '+written.status+').');
    sha=written.json.commit?.sha;
  } else if (head.status===200 && head.json?.content?.replace(/\s/g,'')===content) {
    // Recover an accepted commit if the Worker stopped before saving its receipt.
    const log=await githubRequest(env,request,'/commits?'+new URLSearchParams({sha:branch,path,per_page:'1'}));
    sha=log.json?.[0]?.sha;
  } else {
    throw new Error('GitHub file unavailable or different (HTTP '+head.status+').');
  }
  if (!commitUrl(sha)) throw new Error('GitHub did not provide a valid commit.');
  const checked=await get(sha);
  if (checked.status!==200 || checked.json?.content?.replace(/\s/g,'')!==content) {
    throw new Error('The committed file could not be verified.');
  }
  return {sha,text:new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(checked.json.content),char=>char.charCodeAt(0)))};
}

export async function ensureDevelopmentBranch(env,request) {
  if (!githubConfigured(env)) throw new Error('GitHub is awaiting workspace credentials.');
  const dev=await githubRequest(env,request,'/git/ref/heads/rocky-development');
  if (dev.status===200) return;
  if (dev.status!==404) throw new Error('GitHub could not read the development branch (HTTP '+dev.status+').');
  const base=await githubRequest(env,request,'/git/ref/heads/main');
  const sha=base.json?.object?.sha;
  if (!commitUrl(sha)) throw new Error('GitHub workspace needs an initialized main branch.');
  const created=await githubRequest(env,request,'/git/refs',{method:'POST',body:JSON.stringify({ref:'refs/heads/rocky-development',sha})});
  if (created.status===201) return;
  if (created.status===422 && (await githubRequest(env,request,'/git/ref/heads/rocky-development')).status===200) return;
  throw new Error('GitHub could not create the development branch (HTTP '+created.status+').');
}

export async function publishNextRelease(env,now=Date.now(),request=fetch) {
  if (!githubConfigured(env)) return false;
  const control=await worldControls(env.DB);
  if (control.paused || control.githubDisabled) return false;
  const db=env.DB;
  let row;
  try {
    await db.prepare("UPDATE rocky_releases SET status='failed',error='Publishing stopped before verification.' WHERE status='publishing' AND attempts>=3 AND retry_at<=?").bind(now).run();
    row=await db.prepare(`UPDATE rocky_releases SET status='publishing',attempts=attempts+1,retry_at=?
      WHERE slot=(SELECT slot FROM rocky_releases WHERE status IN ('queued','publishing') AND retry_at<=? AND attempts<3
        ORDER BY slot LIMIT 1) RETURNING *`).bind(now+15*60_000,now).first();
  } catch (error) {
    if (!absent(error)) throw error;
    return false;
  }
  if (!row) return false;
  let sha=null,error=null;
  try { ({sha}=await commitArtifact(env,request,{path:projectPath(row.project),branch,title:row.title,note:row.note,project:row.project,text:row.html})); }
  catch (cause) {
    // Network/provider bodies can contain sensitive data. Only retain messages from our own checks.
    error=/^GitHub |^The committed/.test(cause.message) ? cause.message : 'GitHub request could not be verified.';
  }
  await db.prepare('UPDATE rocky_releases SET status=?,commit_sha=?,error=? WHERE slot=? AND attempts=?')
    .bind(sha ? 'published' : row.attempts>=3 ? 'failed' : 'queued',sha,error,row.slot,row.attempts).run();
  return !!sha;
}
