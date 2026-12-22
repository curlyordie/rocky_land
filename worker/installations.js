import { landmarks } from '../src/world-config.js';
import { gardenPlots } from '../src/life-world.js';
import { slopeAt } from '../src/world-map.js';
import { groundNear, openSite } from './artefacts.js';
import { loadBuildings } from './city.js';
import { placeFor } from '../src/rocky-city.js';
import { assemblyParts } from './assembly.js';
import { roll } from './life.js';
import { commitArtifact, githubCommitLinks, githubConfigured, saveGithubReceipt } from './github-workspace.js';
import { ensureReleaseStore, releasePlayable, worldControls } from './releases.js';
import { projectHtml, workshopRows } from './workshop.js';
import { residentMemory } from './resident.js';

const schema=[
  `CREATE TABLE IF NOT EXISTS rocky_installations (
    slot INTEGER PRIMARY KEY, project INTEGER NOT NULL, base_slot INTEGER, title TEXT NOT NULL, note TEXT NOT NULL,
    manifest TEXT NOT NULL, shape TEXT NOT NULL UNIQUE, remote INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'queued',
    attempts INTEGER NOT NULL DEFAULT 0, retry_at INTEGER NOT NULL DEFAULT 0, commit_sha TEXT, error TEXT, verified_at INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS rocky_live_installations (
    project INTEGER PRIMARY KEY, slot INTEGER NOT NULL REFERENCES rocky_installations(slot)
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS rocky_installation_pending ON rocky_installations(project)
    WHERE status IN ('queued','checking')`
];
const absent=error=>/no such table: (?:main\.)?rocky_(?:live_)?installations/.test(error?.message ?? '');
const maxLive=12;
const epochSlot=number=>Number.isSafeInteger(number) && number>0 && number<1e12;
const short=(value,n)=>typeof value==='string' ? value.trim().replace(/\s+/g,' ').slice(0,n) : '';
const gap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

// The manifest is data for the existing model renderer and the fixed Workshop player.
function parseManifest(text) {
  if (typeof text!=='string' || new TextEncoder().encode(text).length>12_000) return null;
  let doc;
  try { doc=JSON.parse(text); } catch { return null; }
  if (doc?.version!==1 || !epochSlot(doc.workshop) || !assemblyParts(doc.parts) || !Array.isArray(doc.point) || doc.point.length!==2 ||
      !doc.point.every(Number.isFinite) || !Number.isFinite(doc.rotation) || Math.abs(doc.rotation)>2*Math.PI ||
      !short(doc.title,70) || short(doc.title,70)!==doc.title || !short(doc.why,150) || short(doc.why,150)!==doc.why ||
      Object.keys(doc).some(key=>!['version','workshop','parts','point','rotation','title','why'].includes(key))) return null;
  return doc;
}

async function liveRows(db) {
  try {
    const {results}=await db.prepare('SELECT i.* FROM rocky_live_installations l JOIN rocky_installations i USING(slot) ORDER BY i.slot').all();
    return results;
  } catch (error) {
    if (!absent(error)) throw error;
    return [];
  }
}

function nearest(point) {
  return Object.keys(landmarks).reduce((best,id)=>gap(landmarks[id].stop,point)<gap(landmarks[best].stop,point) ? id : best,'relay');
}

function publicInstallation(row,active,commit) {
  const doc=parseManifest(row.manifest);
  if (!doc) return null;
  const location=nearest(doc.point);
  return {slot:row.slot,project:row.project,title:doc.title,note:doc.why,active,status:row.status,error:row.error,remote:!!row.remote,
    commit:commit ?? null,
    preview:'/media/ward/'+row.slot+'.html',manifest:'/api/rocky/ward/'+row.slot,
    visit:{point:doc.point,location},build:{id:'ward-'+row.slot,at:row.slot,kind:'assembly',location,title:doc.title,
      parts:doc.parts,point:doc.point,rotation:doc.rotation,color:'#bfadca'}};
}

export async function installationReport(db) {
  try {
    const {results}=await db.prepare(`SELECT i.*, l.slot IS NOT NULL AS active FROM rocky_installations i
      LEFT JOIN rocky_live_installations l USING(slot) ORDER BY active DESC,i.slot DESC LIMIT 24`).all();
    const links=await githubCommitLinks(db,'ward',results);
    return results.map(row=>publicInstallation(row,!!row.active,links.get(row.slot))).filter(Boolean);
  } catch (error) {
    if (!absent(error)) throw error;
    return [];
  }
}

function fits(doc,buildings,fieldBuilds,live,project) {
  return openSite(doc.point,buildings,2.2) && slopeAt(...doc.point)<.4 &&
    gardenPlots.every(point=>gap(doc.point,point)>3.4) &&
    fieldBuilds.every(item=>!item.point || gap(doc.point,item.point)>Math.max(3.5,(item.radius ?? 0)+2)) &&
    live.every(item=>item.project===project || gap(doc.point,parseManifest(item.manifest)?.point ?? doc.point)>4.5);
}

export async function stageInstallation(env,slot,step,why,buildings,fieldBuilds) {
  const db=env.DB;
  const title=short(step.subject || step.doing,70);
  await Promise.all([ensureReleaseStore(db),db.batch(schema.map(sql=>db.prepare(sql)))]);
  const old=epochSlot(step.id) ? await db.prepare('SELECT project FROM rocky_installations WHERE slot=?').bind(step.id).first() : null;
  if (step.id!=null && !old) return {status:'failed',text:'I couldn’t find that version of the installation.'};
  const project=old?.project ?? slot;
  const live=await liveRows(db);
  const base=live.find(item=>item.project===project)?.slot ?? null;
  if (!base && live.length>=maxLive) return {status:'failed',text:'The ward’s installation spaces are full.'};
  const sites=buildings.map(placeFor);
  const anchor=landmarks[step.place]?.stop;
  const suitable=point=>fits({point},sites,fieldBuilds,live,project);
  const point=step.point ?? (anchor && groundNear(anchor,slot,roll,{built:sites,accept:suitable}));
  const manifest=JSON.stringify({version:1,title,why:short(why,150),point,rotation:step.rotation ?? 0,parts:step.parts,workshop:step.previous});
  const doc=parseManifest(manifest);
  if (!doc || !suitable(doc.point)) return {status:'failed',text:'The installation needs clear, level grass, valid parts, and a saved Workshop game.'};
  const item=await workshopRows(db,doc.workshop);
  if (!releasePlayable(item?.game)) return {status:'failed',text:'I need a Workshop game with a reachable ending from every playable state.'};
  const shape=JSON.stringify([doc.point,doc.rotation,doc.parts,doc.workshop]);
  const conflict=await db.prepare(`SELECT slot FROM rocky_installations WHERE shape=? OR (project=? AND status IN ('queued','checking'))`)
    .bind(shape,project).first();
  if (conflict) return {status:'failed',text:'This design is already saved or has a pending version.'};
  return {status:'completed',text:'I saved “'+title+'” for a preview and placement check.',link:'/media/ward/'+slot+'.html',statements:[
    db.prepare('INSERT INTO rocky_installations(slot,project,base_slot,title,note,manifest,shape,remote) VALUES (?,?,?,?,?,?,?,?)')
      .bind(slot,project,base,title,doc.why,manifest,shape,Number(!!env.ROCKY_GITHUB_TOKEN))
  ]};
}

export async function installationPreview(db,slot) {
  let row;
  try { row=await db.prepare('SELECT * FROM rocky_installations WHERE slot=?').bind(slot).first(); }
  catch (error) { if (!absent(error)) throw error; }
  const doc=parseManifest(row?.manifest);
  if (!doc) return null;
  const game=await workshopRows(db,doc.workshop);
  if (!releasePlayable(game?.game)) return null;
  return {doc,html:projectHtml({...game,title:doc.title,note:doc.why})};
}

export async function changeInstallation(db,action,slot) {
  let row;
  try { row=await db.prepare('SELECT * FROM rocky_installations WHERE slot=?').bind(slot).first(); }
  catch (error) { if (absent(error)) return false; throw error; }
  if (action==='ward-retry') {
    const queued=await db.prepare(`UPDATE rocky_installations SET status='queued',attempts=0,retry_at=0,error=NULL
      WHERE slot=? AND remote=1 AND status='failed' AND (error LIKE 'GitHub %' OR error LIKE 'The committed%')
      AND NOT EXISTS (SELECT 1 FROM rocky_installations pending WHERE pending.project=rocky_installations.project
        AND pending.status IN ('queued','checking')) RETURNING slot`).bind(slot).first();
    return !!queued;
  }
  if (!row?.verified_at || !['ward-rollback','ward-hide'].includes(action)) return false;
  if (action==='ward-rollback') {
    const [recent,buildings,live]=await Promise.all([residentMemory(db),loadBuildings(db),liveRows(db)]);
    const doc=parseManifest(row.manifest);
    if (!doc || (!live.some(item=>item.project===row.project) && live.length>=maxLive) ||
        !fits(doc,buildings.map(placeFor),recent?.life?.fieldBuilds ?? [],live,row.project)) return false;
  } else if (!await db.prepare('SELECT slot FROM rocky_live_installations WHERE project=? AND slot=?').bind(row.project,slot).first()) {
    return false;
  }
  const cancel=db.prepare(`UPDATE rocky_installations SET status='failed', error='Superseded by an owner change.'
    WHERE project=? AND status IN ('queued','checking')`).bind(row.project);
  const update=action==='ward-hide' ? db.prepare('DELETE FROM rocky_live_installations WHERE project=? AND slot=?').bind(row.project,slot) :
    db.prepare('INSERT INTO rocky_live_installations(project,slot) VALUES (?,?) ON CONFLICT(project) DO UPDATE SET slot=excluded.slot')
      .bind(row.project,slot);
  await db.batch([cancel,update]);
  return true;
}

export async function deployNextInstallation(env,now=Date.now(),request=fetch) {
  const db=env.DB;
  const control=await worldControls(db);
  if (control.paused) return false;
  const canPublish=githubConfigured(env) && !control.githubDisabled;
  let row;
  try {
    await db.prepare(`UPDATE rocky_installations SET status='failed', error='The preview check was interrupted.'
      WHERE status='checking' AND attempts>=3 AND retry_at<=?`).bind(now).run();
    row=await db.prepare(`UPDATE rocky_installations SET status='checking',attempts=attempts+1,retry_at=?
      WHERE slot=(SELECT slot FROM rocky_installations WHERE status IN ('queued','checking') AND retry_at<=? AND attempts<3
        AND (remote=0 OR ?) ORDER BY slot LIMIT 1)
      AND NOT EXISTS (SELECT 1 FROM rocky_installations WHERE status='checking' AND retry_at>?) RETURNING *`)
      .bind(now+15*60_000,now,Number(canPublish),now).first();
  } catch (error) { if (absent(error)) return false; throw error; }
  if (!row) return false;
  try {
    const preview=await installationPreview(db,row.slot);
    if (!preview?.html) throw new Error('The isolated Workshop preview did not pass validation.');
    let sha=null;
    let doc=preview.doc;
    if (row.remote) {
      const receipt=await commitArtifact(env,request,{path:'ward/'+row.project+'/'+row.slot+'.json',
        title:row.title,note:row.note,project:row.project,text:row.manifest});
      doc=parseManifest(receipt.text);
      if (!doc) throw new Error('The committed installation manifest did not pass validation.');
      await saveGithubReceipt(db,'ward',row.slot,receipt);
      sha=receipt.sha;
    }
    const [recent,buildings,live,settings]=await Promise.all([residentMemory(db),loadBuildings(db),liveRows(db),worldControls(db)]);
    const base=live.find(item=>item.project===row.project)?.slot ?? null;
    if (base!==row.base_slot || (!base && live.length>=maxLive) ||
        !fits(doc,buildings.map(placeFor),recent?.life?.fieldBuilds ?? [],live,row.project)) {
      throw new Error('The site or active version changed during the preview check.');
    }
    if (settings.paused || (row.remote && settings.githubDisabled)) throw new Error('Publishing was paused during the preview check.');
    const results=await db.batch([
      db.prepare(`UPDATE rocky_installations SET status='verified',commit_sha=?,verified_at=?,error=NULL
        WHERE slot=? AND status='checking' AND attempts=?
        AND NOT EXISTS (SELECT 1 FROM rocky_controls WHERE paused=1 OR (github_disabled=1 AND rocky_installations.remote=1))
        AND COALESCE(base_slot,-1)=COALESCE((SELECT slot FROM rocky_live_installations WHERE project=rocky_installations.project),-1)
        RETURNING slot`).bind(sha,now,row.slot,row.attempts),
      db.prepare(`INSERT INTO rocky_live_installations(project,slot)
        SELECT project,slot FROM rocky_installations WHERE slot=? AND verified_at=? AND status='verified'
        ON CONFLICT(project) DO UPDATE SET slot=excluded.slot`).bind(row.slot,now)
    ]);
    return !!results[0]?.results?.length;
  } catch (error) {
    const message=/^(GitHub |The committed|The isolated|The site|Publishing was paused)/.test(error?.message ?? '') ?
      error.message : 'The installation could not be verified.';
    const retry=/^(GitHub |The committed|Publishing was paused)/.test(message);
    await db.prepare(`UPDATE rocky_installations SET status=?,error=? WHERE slot=? AND status='checking' AND attempts=?`)
      .bind(retry && row.attempts<3 ? 'queued' : 'failed',message,row.slot,row.attempts).run();
    return false;
  }
}
