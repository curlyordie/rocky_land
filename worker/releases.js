import { commitArtifact, githubCommitLinks, githubConfigured, saveGithubReceipt } from './github-workspace.js';
import { markProjectTestingCommit } from './creative-loop.js';
import { projectHtml, workshopRows } from './workshop.js';
import { validGame, gameShape } from './workshop-games.js';
import { operator } from './operator.js';
import { compileProgram, programFrame } from './creative-program.js';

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
    const links=await githubCommitLinks(db,'workshop',result.results);
    return {active:current.liveRelease,releases:result.results.map(({commit_sha,...row})=>({
      ...row,commit:links.get(row.slot) ?? null,play:'/media/workshop/'+row.project+'.html'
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

export async function checkWorkshopProject(db,slot) {
  const item=await workshopRows(db,slot);
  const code=item?.type==='program' && compileProgram(item.program?.code);
  if (code) {
    const origin={x:40,y:80,n:0,wave:0};
    const frame=JSON.stringify(programFrame(code.commands,origin));
    const responds=Object.keys(origin).filter(key=>
      JSON.stringify(programFrame(code.commands,{...origin,[key]:key==='wave' ? 1 : key==='n' ? 4 : 120}))!==frame);
    const inputs=responds.map(key=>({x:'horizontal pointer',y:'vertical pointer',n:'Step button',wave:'time'}[key]));
    return {status:'completed',link:'/media/workshop/'+slot+'.html',
      text:'I ran “'+item.title+'” with four different inputs. '+(inputs.length ? 'Its output changed with '+inputs.join(', ')+'.' : 'The output stayed the same.')};
  }
  if (!validGame(item?.game)) return {status:'failed',text:'I couldn’t find a saved Workshop project to run.'};
  return releasePlayable(item.game) ? {status:'completed',link:'/media/workshop/'+slot+'.html',
    text:'I checked “'+item.title+'”. Each reachable state still has a way to an ending.'} :
    {status:'failed',text:'I found a reachable state with no way to an ending. The rules need another pass.'};
}

export async function stageRelease(db,slot,previous,note) {
  const item=Number.isSafeInteger(previous) && await workshopRows(db,previous);
  const program=item?.type==='program' ? compileProgram(item.program?.code) : null;
  if (!program && (!item || item.type!=='custom' || !validGame(item.game))) {
    return {status:'failed',text:'I need a saved Workshop game or a valid interactive program before I can release it.'};
  }
  if (!program && !releasePlayable(item.game)) return {status:'failed',text:'Some reachable game states have no way to an ending. I need to revise the rules.'};
  const html=projectHtml(item);
  if (new TextEncoder().encode(html).length>48_000) return {status:'failed',text:'The exported game is too large to release.'};
  await ensureReleaseStore(db);
  const shape=program ? 'program:'+program.shape : gameShape(item.game);
  const duplicate=await db.prepare('SELECT slot FROM rocky_releases WHERE project=? OR shape=? LIMIT 1').bind(item.slot,shape).first();
  if (duplicate) return {status:'failed',text:'Those rules are already in a workshop release. I can change how it plays and try again.'};
  const title=item.title;
  return {status:'completed',text:'I released “'+title+'” at the Workshop after '+(program ? 'validating its source code.' : 'checking its playable endings.'),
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
  try {
    const receipt=await commitArtifact(env,request,{path:projectPath(row.project),title:row.title,note:row.note,project:row.project,text:row.html});
    await saveGithubReceipt(db,'workshop',row.slot,receipt);
    sha=receipt.sha;
    await markProjectTestingCommit(db, { projectId: 'workshop-' + row.project, title: row.title, repoPath: projectPath(row.project), repoCommit: sha, bundleHtml: row.html }).catch(() => {});
  }
  catch (cause) {
    // Network/provider bodies can contain sensitive data. Only retain messages from our own checks.
    error=/^GitHub |^The committed/.test(cause.message) ? cause.message : 'GitHub request could not be verified.';
  }
  await db.prepare('UPDATE rocky_releases SET status=?,commit_sha=?,error=? WHERE slot=? AND attempts=?')
    .bind(sha ? 'published' : row.attempts>=3 ? 'failed' : 'queued',sha,error,row.slot,row.attempts).run();
  return !!sha;
}
