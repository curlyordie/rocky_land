import { providerPolicies, providerReport, setProvider, cloudflareProviderEnv, finishProvider, prepareProviders } from './provider-ledger.js';
import { checkInferenceProvider } from './intelligence.js';
import { checkJinaProvider } from './jina.js';
import { availability, runModel, neuronsFor, structuredValue } from './ai.js';
import { reserveLesson } from './learning.js';
import { checkGithubWorkspace, githubConfigured, githubTarget } from './github-workspace.js';
import { publishNextRelease, releaseReport, setWorldControl, worldControls } from './releases.js';
import { syncGithubCiDeployments } from './creative-loop.js';
import { changeInstallation, deployNextInstallation, installationPreview, installationReport } from './installations.js';
import { readTalk, talkSession } from './talk-memory.js';
import { saveWishDecision, withSavedWishDecision } from './wishlist.js';
import { usesAutonomy } from './life.js';
import { noticeVisitor } from './presence.js';
import { projectHtml, publicProject, workshopRows } from './workshop.js';
import { formats } from './artifacts.js';
import { routine, runTick } from './simulation.js';
import { answerChat, chatStatus, budgetStatus } from './chat.js';
import { cachedProfile, interestProfile } from './interests.js';
import { considering, loadBuildings, publicCity } from './city.js';
import { pickPosters } from '../src/posters.js';
import { liveRicky, pendingFeeds, publicResident, recentSessions, residentMemory, visitorFeed } from './resident.js';
import { readLimited } from './limits.js';
import { GALLERY_LIMIT } from '../src/drawings.js';
import { listDrawings } from './drawings.js';
import { visitorKey } from './chat.js';
import { recentRickyChats } from './ricky-chat.js';
import { MEDIA_CRON, mediaRoutes, mediaUpkeep } from './media.js';
import { learningProfile } from './learning.js';
import { publicState, publicStateSections } from './public-mind.js';

async function recoverMissedTick(env, timestamp) {
  if (env.LIFE_MODE!=='self-directed') return;
  const {slot}=routine(timestamp);
  const claimed=await env.DB.prepare('SELECT slot FROM ticks WHERE slot>=? LIMIT 1').bind(slot).first();
  if (!claimed) return runTick(env,timestamp);
  const failed=await env.DB.prepare('SELECT slot FROM rocky_tick_failures WHERE slot=? AND attempts=1').bind(slot).first().catch(error=>{
    if (!/no such table: (?:main\.)?rocky_tick_failures/.test(error?.message ?? '')) throw error;
    return null;
  });
  if (failed) return runTick(env,timestamp,{retry:true});
}

const safety = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; sandbox",
  'Cache-Control': 'no-store'
};
const json = (value, status = 200, headers = {}) => Response.json(value, { status, headers: { ...safety, ...headers } });
const projectSafety={...safety,'Content-Type':'text/html; charset=utf-8',
  'Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; sandbox allow-scripts allow-popups"};

async function matchesOwner(request, env) {
  if (!env.WISH_APPROVAL_KEY) return false;
  const key=request.headers.get('authorization')?.replace(/^Bearer /,'') ?? '';
  if (!key || key.length>256) return false;
  const digest=async value=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
  const [actual,expected]=await Promise.all([digest(key),digest(env.WISH_APPROVAL_KEY)]);
  return actual.reduce((diff,byte,i)=>diff | (byte ^ expected[i]),0)===0;
}

async function checkCloudflare(env) {
  const runtime=await cloudflareProviderEnv(env);
  const state=availability(runtime);
  if (state!=='ready') return {status:state};
  const day=new Date().toISOString().slice(0,10), id='provider-check-'+day;
  if (!await reserveLesson(env.DB,id,day)) return {status:'local-limit-or-disabled'};
  await prepareProviders(env.DB);
  await env.DB.prepare(`INSERT INTO rocky_provider_calls(id,provider,task,model,at,status)
    VALUES (?,'cloudflare','connection-check','@cf/meta/llama-3.3-70b-instruct-fp8-fast',?,'pending')`).bind(id,Date.now()).run();
  let result, status='unavailable';
  try {
    result=await runModel(runtime.AI,'Return JSON with ok set to true.',{
      type:'object',properties:{ok:{type:'boolean'}},required:['ok']},{maxTokens:32});
    status=structuredValue(result)?.ok===true ? 'ok' : 'invalid-output';
  } catch { /* The native reservation is kept if usage is unavailable. */ }
  await env.DB.prepare("UPDATE chat_usage SET status='complete',reserved=COALESCE(?,reserved) WHERE request_id=?")
    .bind(neuronsFor(result?.usage),id).run();
  const {prompt_tokens:input,completion_tokens:output}=result?.usage ?? {};
  await finishProvider(env.DB,id,{status,input,output});
  return {status};
}

async function snapshot(db, mode, autonomous) {
  const queries = [
    'SELECT t.slot, t.location, t.created_at, a.kind, a.sentence FROM activity a JOIN ticks t USING(slot) ORDER BY a.slot DESC LIMIT 1',
    'SELECT a.*, t.created_at, t.location FROM activity a JOIN ticks t USING(slot) ORDER BY a.slot DESC LIMIT 14',
    'SELECT d.*, t.created_at FROM diary d JOIN ticks t USING(slot) ORDER BY d.slot DESC LIMIT 12',
    'SELECT r.*, t.created_at, t.location FROM research r JOIN ticks t USING(slot) ORDER BY r.slot DESC LIMIT 12',
    'SELECT p.*, t.created_at FROM projects p JOIN ticks t USING(slot) ORDER BY p.slot DESC LIMIT 12'
  ];
  const [world, activity, diary, research, gallery] = await db.batch(queries.map(query => db.prepare(query)));
  const current=world.results[0] ?? null;
  const latestTuneQuery=db.prepare('SELECT slot, title FROM tunes ORDER BY id DESC LIMIT 1').first().catch(error=>{
    if (!/no such table: (?:main\.)?tunes/i.test(error?.message ?? '')) throw error;
    return null;
  });
  const [memory, sessions, feeds, buildings, profile, rickyChats, latestTune] = await Promise.all([current ? residentMemory(db,current.slot+1) : null,recentSessions(db,research.results.map(note=>note.slot)),pendingFeeds(db),loadBuildings(db),cachedProfile(db),recentRickyChats(db),latestTuneQuery]);
  const resident = publicResident(await withSavedWishDecision(db,memory),current);
  if (resident) Object.assign(resident, liveRicky(memory, feeds), { latestTune });
  const posters = pickPosters(profile, memory?.slot ?? 0);
  const [releases,workshop,installations]=autonomous ? await Promise.all([releaseReport(db),workshopRows(db),installationReport(db)]) : [null,[],[]];
  const live=releases?.releases.find(item=>item.slot===releases.active);
  if (live && !workshop.some(item=>item.slot===live.project)) {
    const released=await workshopRows(db,live.project);
    if (released) workshop.push(released);
  }
  return { world:current, resident, activity: activity.results, diary: diary.results,
    research: research.results.map(note=>({ ...note, session:sessions.get(note.slot) ?? null })),
    gallery: gallery.results, rickyChats, ...(autonomous ? {workshop:workshop.map(publicProject),releases,installations} : {}), posters, demo: mode === 'mock', city: publicCity(buildings, world.results[0]?.slot, memory) };
}

// Rocky's city: his buildings, what's going up, what he's planning and what he's closest to wanting next.
async function cityReport(db) {
  const [buildings, memory, latest] = await Promise.all([loadBuildings(db), residentMemory(db),
    db.prepare('SELECT MAX(slot) AS slot FROM ticks').first('slot')]);
  const report = publicCity(buildings, latest ?? 0, memory);
  report.considering = report.plan ? null : considering(await cachedProfile(db), buildings);
  return report;
}

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/v1/')) {
      const section=pathname.slice('/api/v1/'.length);
      if (!Object.hasOwn(publicStateSections,section)) return json({error:'Not found'},404);
      if (!['GET','HEAD'].includes(request.method)) return json({error:'Method not allowed'},405,{Allow:'GET, HEAD'});
      try {
        const cache=ctx && globalThis.caches?.default;
        const key=cache && new Request(new URL(pathname,request.url));
        const cached=cache && await cache.match(key).catch(()=>null);
        if (cached) return request.method==='HEAD' ? new Response(null,cached) : cached;
        const response=json({version:1,...await publicState(env.DB,section)},200,
          {'Cache-Control':'public, max-age='+publicStateSections[section],'Access-Control-Allow-Origin':'*'});
        if (cache) ctx.waitUntil(cache.put(key,response.clone()).catch(()=>{}));
        return request.method==='HEAD' ? new Response(null,response) : response;
      } catch (error) {
        console.warn('Mind API read failed',error?.name);
        return json({error:'Rocky’s state is temporarily unavailable'},503);
      }
    }
    const wardManifest=/^\/api\/rocky\/ward\/(\d{1,12})$/.exec(pathname);
    const wardPreview=/^\/media\/ward\/(\d{1,12})\.html$/.exec(pathname);
    if (pathname==='/api/rocky/ward' || wardManifest || wardPreview) {
      if (!['GET','HEAD'].includes(request.method)) return json({error:'Method not allowed'},405,{Allow:'GET, HEAD'});
      try {
        const match=wardManifest ?? wardPreview;
        const item=match ? await installationPreview(env.DB,Number(match[1])) : null;
        const response=!match ? json({installations:await installationReport(env.DB)}) : !item ? json({error:'Not found'},404) :
          wardPreview ? new Response(item.html,{headers:projectSafety}) : json(item.doc);
        return request.method==='HEAD' ? new Response(null,response) : response;
      } catch(error) {
        console.warn('Ward installation unavailable',error?.name);
        return json({error:'Ward installations temporarily unavailable'},503);
      }
    }
    if (pathname==='/api/rocky/releases' && ['GET','HEAD'].includes(request.method)) {
      const response=await releaseReport(env.DB).then(
        report=>json(report),()=>json({error:'Releases temporarily unavailable'},503));
      return request.method==='HEAD' ? new Response(null,response) : response;
    }
    if (pathname==='/api/rocky/owner') {
      if (!['GET','POST'].includes(request.method)) return json({error:'Method not allowed'},405,{Allow:'GET, POST'});
      const origin=request.headers.get('origin');
      if (origin && origin!==new URL(request.url).origin) return json({error:'Cross-origin request'},403);
      if (!await matchesOwner(request,env)) return json({error:'Owner key required'},401);
      try {
        if (request.method==='POST') {
          let input;
          try { input=JSON.parse(await readLimited(request.body,256)); }
          catch { return json({error:'Invalid control request'},400); }
          if (input?.action==='check-github') return json(await checkGithubWorkspace(env));
          if (input?.action==='provider-settings') {
            return await setProvider(env,input.value) ? json({saved:true}) : json({error:'Invalid provider limits or free-tier confirmation'},400);
          }
          if (input?.action==='provider-check') {
            const id=input.value;
            if (!Object.hasOwn(providerPolicies,id)) return json({error:'Unknown provider'},400);
            if (id==='cloudflare') return json(await checkCloudflare(env));
            return json(await (id.startsWith('jina-') ? checkJinaProvider(env,id) : checkInferenceProvider(env,id)));
          }
          const wardChange=['ward-rollback','ward-hide','ward-retry'].includes(input?.action);
          const releaseChange=wardChange || ['rollback','retry-publish'].includes(input?.action);
          if ((!releaseChange && !['pause','resume','planning-cap','enable-github','disable-github'].includes(input?.action)) ||
              (releaseChange && !Number.isSafeInteger(input.slot))) return json({error:'Invalid control request'},400);
          const saved=wardChange ? await changeInstallation(env.DB,input.action,input.slot) :
            await setWorldControl(env.DB,input.action,input.slot ?? input.value);
          if (!saved) {
            return releaseChange ? json({error:'No release available for that change'},404) : json({error:'Invalid planning cap'},400);
          }
          return json(await worldControls(env.DB));
        }
        const [control,releases,ticks,budget,memory,installations,providers]=await Promise.all([
          worldControls(env.DB),releaseReport(env.DB),
          env.DB.prepare('SELECT t.slot,t.location,t.created_at,a.sentence FROM ticks t LEFT JOIN activity a USING(slot) ORDER BY t.slot DESC LIMIT 14').all(),
          budgetStatus(env),residentMemory(env.DB),installationReport(env.DB),providerReport(env).catch(()=>null)
        ]);
        return json({...control,githubConfigured:githubConfigured(env),githubTarget:githubTarget(env),releases,ticks:ticks.results,budget,installations,providers,
          projects:memory?.life ? publicResident(memory)?.life?.personalProjects : []});
      } catch (error) {
        console.warn('Owner control unavailable',error?.name);
        return json({error:'Owner controls temporarily unavailable'},503);
      }
    }
    const project=/^\/media\/workshop\/(\d{1,12})\.html$/.exec(pathname);
    const projectCode=/^\/api\/rocky\/workshop\/(\d{1,12})\/code$/.exec(pathname);
    if(project || projectCode || pathname==='/api/rocky/workshop') {
      if(!['GET','HEAD'].includes(request.method)) return json({error:'Method not allowed'},405,{Allow:'GET, HEAD'});
      try {
        if(!project && !projectCode) {
          const response=json({projects:(await workshopRows(env.DB)).map(publicProject)});
          return request.method==='HEAD' ? new Response(null,response) : response;
        }
        const item=await workshopRows(env.DB,Number((project ?? projectCode)[1]));
        if(!item) return json({error:'Not found'},404);
        if (projectCode) {
          if (!item.program) return json({error:'Not found'},404);
          return new Response(request.method==='HEAD' ? null : item.program.code,{headers:{...safety,'Content-Type':'text/plain; charset=utf-8'}});
        }
        const save=new URL(request.url).searchParams.has('download');
        return new Response(request.method==='HEAD' ? null : projectHtml(item),{headers:{...projectSafety,
          'Content-Disposition':save ? `attachment; filename="rocky-${item.slot}.html"` : 'inline'
        }});
      } catch(error) {
        console.warn('Workshop read failed',error?.name);
        return json({error:'Workshop temporarily unavailable'},503);
      }
    }
    if(pathname==='/api/rocky/presence') {
      if(request.method!=='POST') return json({error:'Method not allowed'},405,{Allow:'POST'});
      if(request.headers.get('origin')!==new URL(request.url).origin) return json({error:'Cross-origin request'},403);
      try {
        await noticeVisitor(env.DB);
        return new Response(null,{status:204,headers:safety});
      } catch(error) {
        console.warn('Could not record Rocky encounter',error?.name);
        return json({error:'Encounter temporarily unavailable'},503);
      }
    }
    const media = await mediaRoutes(request, env);
    if (media) return media;
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (pathname === '/api/chat') {
      try {
        if (request.method === 'GET') {
          if (usesAutonomy(env) && new URL(request.url).searchParams.has('history')) {
            const {token,cookie}=talkSession(request);
            return json({turns:cookie ? [] : (await readTalk(env.DB,token)).reverse()});
          }
          return json(await chatStatus(await cloudflareProviderEnv(env)));
        }
        if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, { Allow: 'GET, POST' });
        const {memoryCookie,...result} = await answerChat(request,await cloudflareProviderEnv(env));
        return result.error ? json({ error: result.error }, result.status) : json(result,200,memoryCookie ? {'Set-Cookie':memoryCookie} : {});
      } catch (error) {
        console.error('Rocky chat failed', error?.name);
        return json({ error: 'Rocky is temporarily unavailable' }, 503);
      }
    }
    if (pathname === '/api/ricky') {
      if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, { Allow: 'POST' });
      const origin = request.headers.get('origin');
      if (origin && origin !== new URL(request.url).origin) return json({ error: 'Cross-origin request' }, 403);
      try {
        const input = JSON.parse(await readLimited(request.body, 200));
        const day = new Date(Date.now()).toISOString().slice(0, 10);
        const result = await visitorFeed(env.DB, input?.kind, await visitorKey(request, day), day);
        return result.reason === 'invalid' ? json({ error: 'Unknown action' }, 400) : json(result);
      } catch (error) {
        if (error instanceof SyntaxError) return json({ error: 'Unknown action' }, 400);
        console.error('Feeding Ricky failed', error?.name);
        return json({ error: 'Ricky is temporarily unavailable' }, 503);
      }
    }
    if (pathname === '/api/rocky/drawings') {
      if (!['GET', 'HEAD'].includes(request.method)) return json({ error: 'Method not allowed' }, 405, { Allow: 'GET, HEAD' });
      try {
        const limit = new URL(request.url).searchParams.get('limit');
        const response = json({ limit: GALLERY_LIMIT, drawings: await listDrawings(env.DB, limit) }, 200, { 'Cache-Control': 'public, max-age=20' });
        return request.method === 'HEAD' ? new Response(null, response) : response;
      } catch (error) {
        console.error('Drawings read failed', error?.name);
        return json({ error: 'Drawings temporarily unavailable' }, 503);
      }
    }
    if (pathname === '/api/rocky/wishlist/decision') {
      if (request.method !== 'POST') return json({error:'Method not allowed'},405,{Allow:'POST'});
      const origin=request.headers.get('origin');
      if (origin && origin!==new URL(request.url).origin) return json({error:'Cross-origin request'},403);
      if (!env.WISH_APPROVAL_KEY) return json({error:'Set WISH_APPROVAL_KEY in the Worker to review proposals.'},503);
      const key=request.headers.get('authorization')?.replace(/^Bearer /,'') ?? '';
      if (!key || key.length>256) return json({error:'Owner key required'},401);
      const digest=async value=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
      const [actual,expected]=await Promise.all([digest(key),digest(env.WISH_APPROVAL_KEY)]);
      if (actual.reduce((diff,byte,i)=>diff | (byte ^ expected[i]),0)) return json({error:'Owner key did not match'},401);
      try {
        const input=JSON.parse(await readLimited(request.body,256));
        if (!Number.isSafeInteger(input?.id) || !['approve','decline'].includes(input?.choice)) return json({error:'Invalid decision'},400);
        if (!await saveWishDecision(env.DB,input.id,input.choice)) return json({error:'This proposal is no longer open for review.'},409);
        return json({saved:true});
      } catch (error) {
        if (error instanceof SyntaxError) return json({error:'Invalid decision'},400);
        console.error('Wish decision failed',error?.name);
        return json({error:'The decision could not be saved.'},503);
      }
    }
    if (pathname === '/api/rocky/city') {
      if (!['GET', 'HEAD'].includes(request.method)) return json({ error: 'Method not allowed' }, 405, { Allow: 'GET, HEAD' });
      try {
        const response = json(await cityReport(env.DB), 200, { 'Cache-Control': 'public, max-age=30', 'Access-Control-Allow-Origin': '*' });
        return request.method === 'HEAD' ? new Response(null, response) : response;
      } catch (error) {
        console.error('City read failed', error?.name);
        return json({ error: 'City temporarily unavailable' }, 503);
      }
    }
    if (pathname === '/api/rocky/learning') {
      if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405, { Allow: 'GET' });
      try {
        return json(await learningProfile(env.DB), 200, { 'Cache-Control': 'public, max-age=30', 'Access-Control-Allow-Origin': '*' });
      } catch (error) {
        console.error('Learning read failed', error?.name);
        return json({ error: 'Learning temporarily unavailable' }, 503);
      }
    }
    if (pathname === '/api/rocky/interests' || pathname === '/api/rocky/budget') {
      if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405, { Allow: 'GET' });
      try {
        const body = pathname.endsWith('interests') ? await interestProfile(env.DB) : await budgetStatus(env);
        if(usesAutonomy(env) && pathname.endsWith('interests')) delete body.guidance;
        return json(body, 200, { 'Cache-Control': 'public, max-age=30', 'Access-Control-Allow-Origin': '*' });
      } catch (error) {
        console.error('Rocky profile failed', error?.name);
        return json({ error: 'Rocky is temporarily unavailable' }, 503);
      }
    }
    const match = pathname.match(/^\/api\/artifacts\/(\d{1,12})(\/preview)?$/);
    if (pathname !== '/api/snapshot' && !match) return json({ error: 'Not found' }, 404);
    if (!['GET', 'HEAD'].includes(request.method)) return json({ error: 'Method not allowed' }, 405, { Allow: 'GET, HEAD' });
    try {
      let response;
      if (!match) response = json(await snapshot(env.DB,env.AI_MODE,usesAutonomy(env)));
      else {
        const row = await env.DB.prepare('SELECT p.format, a.body FROM artifacts a JOIN projects p USING(slot) WHERE a.slot = ?')
          .bind(Number(match[1])).first();
        if (!row || !formats[row.format] || (match[2] && row.format !== 'svg')) return json({ error: 'Not found' }, 404);
        response = new Response(Uint8Array.from(atob(row.body), char => char.charCodeAt(0)), {
          headers: { ...safety, 'Content-Type': formats[row.format].type,
            'Content-Disposition': `${match[2] ? 'inline' : 'attachment'}; filename="rocky-${match[1]}.${row.format}"` }
        });
      }
      return request.method === 'HEAD' ? new Response(null, response) : response;
    } catch (error) {
      console.error('Public read failed', error?.name);
      return json({ error: 'World temporarily unavailable' }, 503);
    }
  },
  scheduled(event, env, ctx) {
    event.noRetry();
    if (event.cron !== MEDIA_CRON) {
      ctx.waitUntil(runTick(env,event.scheduledTime));
      return;
    }
    ctx.waitUntil(recoverMissedTick(env,event.scheduledTime).catch(error=>{
      console.error('Missed world tick recovery failed',error?.name);
    }).then(async()=>{
      const upkeep=await mediaUpkeep(env);
      try { await publishNextRelease(env,event.scheduledTime); }
      catch (error) { console.error('Workshop publishing failed',error?.name); }
      try { await syncGithubCiDeployments(env); }
      catch (error) { console.error('GitHub CI deployment sync failed',error?.name); }
      try { await deployNextInstallation(env,event.scheduledTime); }
      catch (error) { console.error('Ward installation publishing failed',error?.name); }
      return upkeep;
    }));
  }
};
