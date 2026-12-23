import { gameShape, validGame } from '../worker/workshop-games.js';
import { MEDIA_CRON } from '../worker/media.js';
import { readDirection } from '../worker/self-direction.js';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { Miniflare } from 'miniflare';
import worker from '../worker/index.js';
import { artifactFor } from '../worker/artifacts.js';
import { collectVisitResearch, reserveLookup, studyVisit, topicAt } from '../worker/research.js';
import { reserveChat } from '../worker/chat.js';
import { normalizeResults, resetWebSearch, searchWeb, topicQuery, wantsWeb, webLimits } from '../worker/websearch.js';
import { reserve, routine, runTick as advanceWorld, SLOT_MS, validateDecision } from '../worker/simulation.js';
import { resetProfileCache } from '../worker/interests.js';
import { excavationDepth } from '../src/dig-sites.js';
import { lifeState, liveVisit } from '../worker/life.js';
import { operator } from '../worker/operator.js';
import { beginning, disposition, planResident, publicResident, remember, rested, rickyRested } from '../worker/resident.js';
import { isNight, landmarks as places, sleepNightId } from '../src/world-config.js';
import { pickPosters } from '../src/posters.js';

const runTick=(env,time)=>advanceWorld({LIFE_MODE:'legacy',...env},time);
const names = ['RICKY', 'TICKS', 'BUDGET', 'FAIL', 'MISSING', 'ROUTES', 'SUCCESS', 'AUTONOMY', 'INTENTIONS', 'DIRECTION', 'DIRECTION_FAILURE', 'CLOCK_RECOVERY', 'PRACTICE', 'FIELDWORK', 'CONTINUITY', 'CHAT', 'BOOT', 'WEB', 'WEB2', 'WEB3', 'RANDOM', 'LEARN', 'INTEREST', 'BUDGETAPI', 'SLEEP'];
const runtime = new Miniflare({
  cf: false,
  enableDevRegistry: false,
  telemetry: { enabled: false },
  workers: [{
    config: {
      name: 'rocky-tests', compatibilityDate: '2025-11-01',
      manifest: {
        mainModule: 'index.js',
        modules: { 'index.js': { type: 'esm', contents: 'export default {fetch(){return new Response()}}' } }
      },
      env: Object.fromEntries(names.map(name => [name, { type: 'd1', id: name }]))
    }
  }]
});
const databases = {};
before(async () => {
  const migrations = await Promise.all(['0001_world.sql','0002_chat.sql']
    .map(file => readFile(new URL('../migrations/' + file, import.meta.url), 'utf8')));
  const statements = migrations.join('\n').split(';').filter(sql => sql.trim());
  for (const name of names) {
    const db = databases[name] = await runtime.getD1Database(name);
    const selected = name === 'MISSING' ? statements.filter(sql => !/\b(ai_usage|chat_usage)\b/.test(sql)) :
      name === 'BOOT' ? statements.filter(sql => !/\bchat_usage\b/.test(sql)) : statements;
    await db.batch(selected.map(sql => db.prepare(sql)));
  }
});
after(() => runtime.dispose());

test('routine is stable within a slot and visits all landmarks', () => {
  const now = 1700000000000;
  const first = Math.floor(now / SLOT_MS) * SLOT_MS;
  assert.deepEqual(routine(first), routine(first + SLOT_MS - 1));
  assert.equal(new Set(Array.from({ length: 8 }, (_, i) => routine(first + i * SLOT_MS).location)).size, 5);
});

test('duplicate and stale ticks cannot recreate actions or roll state back', async () => {
  const DB = databases.TICKS;
  const artSlot = (1000 * 12 + 3) * 12;
  const now = artSlot * SLOT_MS;
  const env = { DB, AI_MODE: 'mock' };
  const results = await Promise.all([runTick(env, now), runTick(env, now + 1)]);
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(await runTick(env, now - SLOT_MS), false);
  assert.equal(await DB.prepare('SELECT COUNT(*) AS count FROM artifacts').first('count'), 1);
  assert.equal(await DB.prepare('SELECT MAX(slot) AS slot FROM ticks').first('slot'), artSlot);
});

test('decision shape and enabled actions are validated', () => {
  assert.deepEqual(validateDecision({ kind: 'art', choice: 0 }), { kind: 'art', choice: 0 });
  for (const value of [null, [], { kind: 'eval', choice: 1 }, { kind: 'midi', choice: '1' },
    { kind: 'research', choice: 2 }, { kind: 'walk', choice: 1, url: 'https://example.com' }]) {
    assert.equal(validateDecision(value), null);
  }
  assert.equal(validateDecision({ kind: 'art', choice: 0 }, ['walk']), null);
});

// Inject only the SQLite clock for deterministic cutoff and rollover assertions.
function withDatabaseClock(db, time) {
  return { prepare: sql => db.prepare(sql.replaceAll("'now'", `'${time}'`)) };
}

test('reservation is atomic, fails closed at the cap and UTC cutoff, and resets next day', async () => {
  const db = databases.BUDGET;
  const first = withDatabaseClock(db, '2026-12-07 12:00:00');
  const day = '2026-12-07';
  const tick = slot => db.prepare('INSERT INTO ticks VALUES (?, ?, ?)').bind(slot, 'pond', '2026-12-07').run();
  const settle = slot => db.prepare("UPDATE ai_usage SET status = 'complete' WHERE decision_slot = ?").bind(slot).run();
  await tick(10);
  assert.deepEqual((await Promise.all([reserve(first, 10, day), reserve(first, 10, day)])).sort(), [false, true]);
  await tick(11);
  assert.equal(await reserve(first, 11, day), true, 'one unfinished call does not stop the day');
  await tick(12);
  assert.equal(await reserve(first, 12, day), true);
  await tick(13);
  assert.equal(await reserve(first, 13, day), false, 'three unfinished calls pause AI until midnight');
  for (const slot of [10, 11, 12]) await settle(slot);
  assert.equal(await reserve(first, 10, day), false, 'stale tick');
  const smaller = { ...operator, dailyNeurons: 4 * operator.reservation };
  assert.equal(await reserve(first, 13, day, smaller), true);
  await settle(13);
  await tick(14);
  assert.equal(await reserve(first, 14, day, smaller), false, 'daily cap');
  const scheduled = { ...operator, dailyNeurons: 8000, scheduledNeurons: 4 * operator.reservation };
  assert.equal(await reserve(first, 14, day, scheduled), false, 'scheduled reflections stop before the chat reserve');
  assert.equal(await reserve(withDatabaseClock(db, '2026-12-07 23:45:00'), 14, day), false);
  const tomorrow = withDatabaseClock(db, '2026-12-08 00:01:00');
  assert.equal(await reserve(tomorrow, 14, day), false);
  assert.equal(await reserve(tomorrow, 14, '2026-12-08', smaller), true);
});

test('provider failure is charged, pauses additional calls, and preserves research activity', async t => {
  const now = Date.parse('2026-12-07T12:00:00Z');
  t.mock.method(Date, 'now', () => now);
  const DB = databases.FAIL;
  let calls = 0;
  const env = {
    DB: { ...withDatabaseClock(DB, '2026-12-07 12:00:00'), batch: DB.batch.bind(DB) },
    AI_MODE: 'cloudflare', AI_ACCOUNT_POLICY: 'dedicated-free-ledger-only',
    AI: { run: async () => { calls++; throw new Error('mock provider failure'); } }
  };
  assert.equal(await runTick(env, now), true);
  assert.equal(await runTick(env, now), false);
  assert.equal(calls, 1);
  const ledger = await DB.prepare('SELECT status, reserved FROM ai_usage').first();
  assert.deepEqual(ledger, { status: 'uncertain', reserved: operator.reservation });
  t.mock.method(Date, 'now', () => now + 7200000);
  assert.equal(await runTick(env, now + 7200000), true);
  assert.equal(calls, 2, 'one failed call does not stop the day, it only counts against the budget');
  assert.equal(await DB.prepare('SELECT COUNT(*) AS n FROM resident_memory').first('n'), 2);
});

test('missing budget table prevents real AI and permits routine activity', async t => {
  const now = Date.parse('2026-12-07T12:10:00Z');
  t.mock.method(Date, 'now', () => now);
  const DB = databases.MISSING;
  let calls = 0;
  await runTick({ DB, AI_MODE: 'cloudflare', AI_ACCOUNT_POLICY: 'dedicated-free-ledger-only',
    AI: { run: () => { calls++; } } }, now);
  assert.equal(calls, 0);
  assert.equal(await DB.prepare('SELECT kind FROM activity').first('kind'), 'learn');
});

test('research fetches a bounded, source-linked venue topic and falls back on failure', async () => {
  const topic = topicAt('relay', 10, 2);
  const show = async (url, options) => {
    const source = new URL(url);
    assert.equal(source.origin, 'https://en.wikipedia.org');
    assert.equal(source.pathname, '/w/api.php');
    assert.equal(source.searchParams.get('titles'), 'Domain_Name_System');
    assert.equal(source.searchParams.get('exchars'), '1200');
    assert.notEqual(options.redirect, 'error', 'Workers rejects redirect: error');
    assert.equal(options.redirect, 'manual');
    assert.ok(options.signal);
    return Response.json({ query: { pages: [{
      extract: 'DNS is a hierarchical naming system for internet resources. It uses distributed name servers.'
    }] } });
  };
  const live = await collectVisitResearch(topic, true, show);
  assert.equal(live.fixture, 0);
  assert.match(live.observation, /naming system/);
  assert.match(live.url, /wiki\/Domain_Name_System$/);
  assert.equal((await collectVisitResearch(topic, true, async () => new Response('x'.repeat(32769), {
    headers: { 'content-type': 'application/json' }
  }))).fixture, 1);
  assert.equal((await collectVisitResearch(topic, true, async () => new Response('', { status: 302 }))).fixture, 1);
  assert.equal((await collectVisitResearch(topic, false, show)).fixture, 1);
});

test('world routes stay read-only and artifact types and download headers are safe', async () => {
  const DB = databases.ROUTES;
  const base = 12000 * 12;
  for (const phase of [3, 4, 5]) {
    const slot=base+phase*12;
    await runTick({ DB, AI_MODE: 'mock' }, slot*SLOT_MS);
    // The mock artifact phases are two hours apart. Keep exhaustion out of this HTTP test.
    await DB.prepare("UPDATE resident_memory SET state=json_set(state,'$.energy',100) WHERE slot=?").bind(slot).run();
  }
  const get = (path, method = 'GET') => worker.fetch(new Request('https://local.test' + path, { method }), { DB, LIFE_MODE:'legacy' });
  assert.equal((await get('/api/snapshot', 'POST')).status, 405);
  assert.equal((await get('/api/tick')).status, 404);
  assert.equal((await get('/api/artifacts/1')).status, 404);
  const snapshot = await (await get('/api/snapshot')).json();
  assert.equal(snapshot.gallery.length, 3);
  assert.equal(snapshot.research.length,3);
  assert.ok(snapshot.research.every(item=>item.url.startsWith('https://en.wikipedia.org/wiki/')));
  assert.deepEqual(Object.keys(snapshot).sort(), ['activity', 'city', 'demo', 'diary', 'gallery', 'posters', 'research', 'resident', 'rickyChats', 'world']);
  for (const item of snapshot.gallery) {
    const response = await get('/api/artifacts/' + item.slot);
    assert.match(response.headers.get('content-disposition'), /^attachment;/);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    if (item.format === 'mid') assert.equal((await response.text()).slice(0, 4), 'MThd');
    if (item.format === 'js') {
      assert.match(response.headers.get('content-type'), /^text\/plain/);
      assert.match(await response.text(), /export default/);
      assert.equal((await get(`/api/artifacts/${item.slot}/preview`)).status, 404);
    }
    if (item.format === 'svg') {
      const preview = await get(`/api/artifacts/${item.slot}/preview`);
      assert.match(preview.headers.get('content-disposition'), /^inline;/);
      assert.match(await preview.text(), /^<svg/);
    }
  }
  assert.equal(await (await get('/api/snapshot', 'HEAD')).text(), '');
  assert.equal(artifactFor('art', 3), null);
});

test('confirmed policy records valid provider usage and dispatches the bounded action', async t => {
  const now = Date.parse('2026-12-08T12:00:00Z');
  t.mock.method(Date, 'now', () => now);
  const db = databases.SUCCESS;
  const DB = { ...withDatabaseClock(db, '2026-12-08 12:00:00'), batch: db.batch.bind(db) };
  let calls = 0;
  const AI = { run: async (model, request) => {
    calls++;
    assert.equal(model, operator.model);
    assert.equal(request.max_tokens, 128);
    assert.ok(Buffer.byteLength(request.messages[0].content) <= 1600);
    assert.equal(request.response_format.type, 'json_schema');
    return { response: { kind: 'art', choice: 2 }, usage: { prompt_tokens: 100, completion_tokens: 12 } };
  } };
  t.mock.method(Date, 'now', () => now - 7200000);
  await runTick({ DB, AI, AI_MODE: 'cloudflare', AI_ACCOUNT_POLICY: 'unconfirmed' }, now - 7200000);
  assert.equal(calls, 0);
  t.mock.method(Date, 'now', () => now);
  await runTick({ DB, AI, AI_MODE: 'cloudflare', AI_ACCOUNT_POLICY: 'dedicated-free-ledger-only' }, now);
  assert.equal(calls, 1);
  const record = await db.prepare('SELECT status, usage FROM ai_usage ORDER BY decision_slot DESC LIMIT 1').first();
  assert.equal(record.status, 'complete');
  assert.deepEqual(JSON.parse(record.usage), { prompt_tokens: 100, completion_tokens: 12 });
  assert.match(await db.prepare('SELECT title FROM projects').first('title'), /Little Horizons|Moss in the Morning|Blue Hour Study/);
});

test('Rocky can keep an original thought and a future impulse within his existing AI budget', async t => {
  // 13:00 is a free-time visit he voices himself (12:00 is now one of his learning sessions, which uses its own budget slice).
  const now=Date.parse('2026-12-08T13:00:00Z');
  t.mock.method(Date,'now',()=>now);
  const db=databases.AUTONOMY;
  const DB={...withDatabaseClock(db,'2026-12-08 13:00:00'),batch:db.batch.bind(db)};
  let prompted=false;
  const AI={run:async (_,request)=>{
    prompted=true;
    assert.equal(request.max_tokens,196);
    const prompt=JSON.parse(request.messages[0].content);
    assert.ok(prompt.activity);
    assert.ok(prompt.impulses.includes('garden'));
    return {response:{thought:'The ward looks different when I slow down.',impulse:'garden'},usage:{prompt_tokens:200,completion_tokens:24}};
  }};
  const env={DB,AI,AI_MODE:'cloudflare',AI_ACCOUNT_POLICY:'dedicated-free-ledger-only'};
  assert.equal(await advanceWorld(env,now),true);
  assert.ok(prompted);
  const state=JSON.parse(await db.prepare('SELECT state FROM resident_memory').first('state'));
  assert.equal(state.life.impulse.action,'garden');
  assert.equal(await db.prepare('SELECT status FROM ai_usage').first('status'),'complete');
  assert.equal(await db.prepare('SELECT COUNT(*) AS n FROM projects').first('n'),0);
  const next=Math.floor(now/SLOT_MS)+1;
  await db.prepare('INSERT INTO ticks VALUES (?,?,?)').bind(next,'relay',new Date(now+SLOT_MS).toISOString()).run();
  const snapshot=await (await worker.fetch(new Request('https://local.test/api/snapshot'),{DB})).json();
  assert.equal(snapshot.world.slot,next-1,'only a completed visit is visible during the next tick');
  assert.ok(snapshot.resident.life.thought.text);
  assert.ok(snapshot.resident.life.dog.stops.some(stop=>stop.mode!=='together'));
  assert.ok(snapshot.resident.life.asides.length);
});

test('notebook chat answers with a saved source while live AI is off', async () => {
  const DB = databases.CHAT;
  const base = 144036;
  await runTick({ DB, AI_MODE: 'mock' }, base * SLOT_MS);
  const request = (message, origin) => new Request('https://local.test/api/chat', {
    method: 'POST', headers: { 'Content-Type':'application/json', ...(origin ? { origin } : {}) },
    body: JSON.stringify({message})
  });
  const env = { DB, AI_MODE:'off' };
  const status = await worker.fetch(new Request('https://local.test/api/chat'),env);
  assert.deepEqual(await status.json(),{state:'disabled',lastReply:null});
  const result = await worker.fetch(request('What did you learn?'),env);
  const { mode, reply, source } = await result.json();
  assert.equal(mode,'notebook');
  assert.ok(reply.length>25);
  assert.match(source.url,/^https:\/\/en\.wikipedia\.org\/wiki\//);
  const dog = await (await worker.fetch(request('How is your dog?'),env)).json();
  assert.match(dog.reply,/Ricky/);
  assert.equal((await worker.fetch(request('Hello', 'https://different.test'),env)).status,403);
  assert.equal((await worker.fetch(request(' '.repeat(500)),env)).status,400);
});

test('chat can use Workers AI and scheduled inference shares its reservation ceiling', async t => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  t.mock.method(Date,'now',()=>now);
  const db=databases.CHAT;
  const DB={...withDatabaseClock(db,'2026-12-09 12:00:00'),batch:db.batch.bind(db)};
  const AI={run:async(_, {messages})=>{
    assert.ok(Buffer.byteLength(messages[0].content)<=1600);
    return {response:{reply:'I’m reading about mesh networks.'}};
  }};
  const env={DB,AI,AI_MODE:'cloudflare',AI_ACCOUNT_POLICY:'dedicated-free-ledger-only'};
  const req=new Request('https://local.test/api/chat',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:'What about mesh networks?'})
  });
  const answer=await (await worker.fetch(req,env)).json();
  assert.equal(answer.mode,'live');
  const day='2026-12-09';
  assert.equal(await db.prepare('SELECT status FROM chat_usage WHERE utc_day=?').bind(day).first('status'),'complete');
  const slot=Math.floor(now/SLOT_MS);
  await db.prepare('INSERT INTO ticks VALUES (?,?,?)').bind(slot,'relay',day).run();
  const one={...operator,dailyNeurons:operator.reservation};
  assert.equal(await reserve(DB,slot,day,one),false);
  assert.equal(await reserveChat(DB,'would-exceed-ceiling',day,'another',one),false);
  assert.equal(await reserveChat(DB,'second-reservation',day,'another'),true);
  assert.equal(await reserve(DB,slot,day),true,'one pending chat shares the ceiling but does not pause scheduled inference');
  await DB.prepare("UPDATE ai_usage SET status='complete'").run();
  await reserveChat(DB,'third',day,'v3'); await reserveChat(DB,'fourth',day,'v4');
  assert.equal(await DB.prepare("SELECT COUNT(*) AS n FROM chat_usage WHERE status='pending'").first('n'),3);
  const next=slot+1;
  await db.prepare('INSERT INTO ticks VALUES (?,?,?)').bind(next,'relay',day).run();
  assert.equal(await reserve(DB,next,day),false,'three unfinished calls pause the day');
});

test('café research follows a finding into new topics and charges bounded provider usage', async () => {
  const DB=databases.CHAT;
  const seen=[];
  const network=topicAt('relay',20,0,'networks');
  const env={DB,RESEARCH_MODE:'live'};
  const plan={location:'relay',interest:'networks',state:{slot:20}};
  const chain=await studyVisit(env,network,plan,async (url)=>{
    const request=new URL(url);
    if (request.searchParams.get('titles')) seen.push(request.searchParams.get('titles'));
    return Response.json({query:{pages:[{extract:'Local networks route traffic on different links and can recover when a signal is interrupted.'}]}});
  });
  assert.equal(chain.location,'relay');
  assert.ok(chain.findings.length>=5 && chain.findings.length<=7,'a chain of 4 to 6 articles at the café plus a fresh pick: '+chain.findings.length);
  assert.equal(new Set(seen).size,seen.length,'no topic is read twice in one visit');
  assert.match(chain.findings.at(-1).why,/^Changed tack/,'the visit ends on a fresh curiosity pick');
  assert.ok(chain.findings.slice(1,-1).every(item=>/^Followed a thread|^Kept going|^Went looking for a real story/.test(item.why)));
  assert.ok(chain.findings.every(item=>item.fixture===0));
  assert.equal(await reserveLookup(DB,'web'),false,'Brave is no longer part of scheduled research');
  const wiki=await DB.prepare("SELECT used FROM research_budget WHERE provider='wiki'").first('used');
  assert.ok(wiki>chain.findings.length && wiki<=34,'article reads plus related searches stay under the per-visit cap: '+wiki);
});

test('experiences change needs, temperament, and a skeptical starting interest', () => {
  const dry=planResident({...beginning,slot:99,hydration:15},100);
  assert.equal(dry.action,'water');
  assert.ok(remember(dry,null).hydration>40);
  const dinner=planResident({...beginning,slot:99,fullness:12},100);
  assert.ok(['burger','soup'].includes(dinner.action));
  const after=remember(dinner,null);
  assert.ok(after.fullness>40);
  assert.ok(after.energy<beginning.energy);
  const before={...beginning,slot:120,interests:{...beginning.interests},beliefs:{}};
  const interest={state:before,action:'study',interest:'baking',activity:'Investigating baking'};
  const proof={observation:'Experiments in food chemistry examine how heat changes baking outcomes.',fixture:0,
    source:'Test source',url:'https://example.com/baking'};
  const learned=remember(interest,proof,{findings:[proof]});
  assert.ok(learned.interests.baking>beginning.interests.baking);
  assert.equal(learned.beliefs.baking.source,'Test source');
  assert.match(learned.view,/timing, chemistry/);
  assert.notEqual(disposition({...beginning,buzz:38}),disposition(beginning));
});

test('first live message initializes chat on an existing production schema', async t => {
  const now=Date.parse('2026-12-08T12:00:00Z');
  t.mock.method(Date,'now',()=>now);
  const db=databases.BOOT;
  const DB={...withDatabaseClock(db,'2026-12-08 12:00:00'),batch:db.batch.bind(db)};
  const env={DB,AI_MODE:'cloudflare',AI_ACCOUNT_POLICY:'dedicated-free-ledger-only',
    AI:{run:async()=>({response:{reply:'I’m just getting started.'}})}};
  const url='https://local.test/api/chat';
  const before=await worker.fetch(new Request(url),env);
  assert.equal((await before.json()).state,'initializing');
  const after=await worker.fetch(new Request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:'{"message":"Hello"}'}),env);
  assert.equal((await after.json()).mode,'live');
  assert.equal(await db.prepare('SELECT status FROM chat_usage').first('status'),'complete');
});

const braveBody = {web:{results:[
  {title:'<b>Mars</b> rover',url:'https://www.example.org/mars',description:'The rover landed on Mars and has been sending photographs back for several years.'},
  {title:'Bad scheme',url:'http://insecure.example/x',description:'This result is plain http so it must be dropped from the list entirely.'},
  {title:'Too short',url:'https://short.example/',description:'tiny'},
  {title:'Second',url:'https://docs.example.com/page',description:'A second page that explains how the rover travels across the surface of the planet.'}
]}};
const wikiBody = {query:{pages:[
  {title:'Curiosity (rover)',index:2,fullurl:'https://en.wikipedia.org/wiki/Curiosity_(rover)',extract:'Curiosity is a car-sized Mars rover exploring Gale crater as part of NASA&#039;s Mars Science Laboratory mission.'},
  {title:'Mars rover',index:1,fullurl:'https://en.wikipedia.org/wiki/Mars_rover',extract:'A Mars rover is a remote-controlled motor vehicle designed to travel on the surface of Mars.'},
  {title:'Rover',index:3,fullurl:'https://en.wikipedia.org/wiki/Rover',extract:'Rover may refer to: a vehicle, a dog name, and several other things people use.'}
]}};
const hnBody = {hits:[{objectID:'123',title:'A Collage of Curiosity Mars Rover Drill Holes',url:'https://www.nasa.gov/x',created_at:'2026-11-16T10:00:00Z',points:61,num_comments:9}]};
// Routes each provider URL to a fixture and records the calls.
function fakeNetwork({brave=()=>Response.json(braveBody),wiki=()=>Response.json(wikiBody),hn=()=>Response.json(hnBody)}={}) {
  const calls=[];
  const request=async (url,options={})=>{
    const target=new URL(url);
    calls.push({url:target,options});
    if(target.hostname==='api.search.brave.com') return brave();
    if(target.hostname==='en.wikipedia.org') return wiki();
    if(target.hostname==='hn.algolia.com') return hn();
    throw new Error('unexpected host '+target.hostname);
  };
  return {request,calls};
}

test('web search decides when to look things up and cleans results', () => {
  assert.equal(wantsWeb('search for the latest mars news',{general:true}),true);
  assert.equal(wantsWeb('Who won the 2026 world cup?',{}),true);
  assert.equal(wantsWeb('What did you learn?',{general:true}),false);
  assert.equal(wantsWeb('How are you feeling? hungry?',{}),false);
  assert.equal(wantsWeb('what about mesh networks?',{explicit:true}),false);
  assert.equal(topicQuery('Search for the latest Mars rover news?'),'mars rover');
  assert.equal(topicQuery('Who is Keir Starmer?'),'keir starmer');
  const found=normalizeResults(braveBody);
  assert.deepEqual(found.map(item=>item.host),['example.org','docs.example.com']);
  assert.equal(found[0].title,'Mars rover');
});

test('free search needs no key: Wikipedia for facts, plus Hacker News for news, with a descriptive User-Agent', async () => {
  resetWebSearch();
  const DB=databases.WEB;
  const network=fakeNetwork();
  const fact=await searchWeb({DB},'Who is Keir Starmer?',{request:network.request,visitor:'a',now:1e6});
  assert.equal(fact.state,'ok');
  assert.deepEqual(fact.results.map(item=>item.title),['Mars rover','Curiosity (rover)'],'ranked by Wikipedia index, disambiguation pages dropped');
  assert.equal(fact.results[1].snippet.includes("NASA's"),true,'HTML entities decoded');
  assert.deepEqual(network.calls.map(call=>call.url.hostname),['en.wikipedia.org']);
  assert.equal(network.calls[0].url.searchParams.get('gsrsearch'),'keir starmer');
  assert.ok(network.calls.every(call=>call.options.redirect==='manual'),"workerd rejects redirect:'error' without a compat flag");
  assert.match(network.calls[0].options.headers['User-Agent'],/^RockyLand\/1\.0 \(https:\/\/github\.com\/curlyordie\/rocky_land/);
  resetWebSearch();
  const news=await searchWeb({DB},'Latest Mars rover news',{request:network.request,visitor:'b',now:1e6});
  assert.deepEqual(news.results.map(item=>item.provider),['Wikipedia','Hacker News','Wikipedia']);
  assert.equal(news.results[1].url,'https://news.ycombinator.com/item?id=123');
  resetWebSearch();
  const hnDown=fakeNetwork({hn:()=>new Response('nope',{status:503})});
  const partial=await searchWeb({DB},'Latest Mars rover news',{request:hnDown.request,visitor:'c',now:1e6});
  assert.equal(partial.state,'ok','one source failing does not break the others');
  resetWebSearch();
  const allDown=fakeNetwork({wiki:()=>new Response('nope',{status:500}),hn:()=>{ throw new Error('network'); }});
  assert.equal((await searchWeb({DB},'Latest Mars rover news',{request:allDown.request,visitor:'d',now:1e6})).state,'error');
  resetWebSearch();
  await DB.prepare("UPDATE research_budget SET used=? WHERE provider='chatfree'").bind(webLimits.freeDailySearches).run();
  assert.equal((await searchWeb({DB},'Who is Keir Starmer?',{request:network.request,visitor:'e',now:1e6})).state,'budget');
  resetWebSearch();
  assert.equal(await DB.prepare("SELECT COUNT(*) AS n FROM research_budget WHERE provider='chatweb'").first('n'),0,'Brave budget untouched without a key');
});

test('Brave is optional: used first when keyed, budgeted, backed off on quota errors, free sources as fallback', async () => {
  resetWebSearch();
  const DB=databases.WEB3;
  const network=fakeNetwork();
  const env={DB,BRAVE_SEARCH_API_KEY:'secret-key'};
  const first=await searchWeb(env,'mars rover news',{request:network.request,visitor:'a',now:1e6});
  assert.equal(first.state,'ok');
  assert.equal(first.results.length,2);
  assert.equal(first.results[0].provider,'Brave Search');
  const brave=network.calls[0];
  assert.equal(brave.url.origin+brave.url.pathname,'https://api.search.brave.com/res/v1/web/search');
  assert.equal(brave.options.headers['X-Subscription-Token'],'secret-key');
  assert.equal(brave.url.searchParams.get('q'),'mars rover news');
  assert.ok(!brave.url.search.includes('secret-key'));
  assert.equal(network.calls.length,1,'free sources are not called when Brave answers');
  assert.equal((await searchWeb(env,'Mars rover news',{request:network.request,visitor:'b',now:1e6+2000})).state,'ok');
  assert.equal(network.calls.length,1,'a repeat inside a minute is answered from the transient memory');
  assert.equal((await searchWeb(env,'another question',{request:network.request,visitor:'a',now:1e6+3000})).state,'throttled');
  const quota=fakeNetwork({brave:()=>Response.json({error:{code:'QUOTA_LIMITED'}},{status:429})});
  const fallback=await searchWeb(env,'quota one',{request:quota.request,visitor:'c',now:2e6});
  assert.equal(fallback.results[0].provider,'Wikipedia','quota error falls back to the free sources');
  const hosts=quota.calls.map(call=>call.url.hostname);
  await searchWeb(env,'quota two',{request:quota.request,visitor:'d',now:2e6+1000});
  assert.equal(quota.calls.filter(call=>call.url.hostname==='api.search.brave.com').length,1,'no Brave calls while backing off');
  assert.deepEqual(hosts,['api.search.brave.com','en.wikipedia.org']);
  const later=2e6+webLimits.backoffMs+1;
  const recovered=await searchWeb(env,'recovered',{request:network.request,visitor:'e',now:later});
  assert.equal(recovered.results[0].provider,'Brave Search');
  await DB.prepare("UPDATE research_budget SET used=? WHERE provider='chatweb'").bind(webLimits.dailySearches).run();
  const capped=fakeNetwork();
  const over=await searchWeb(env,'over budget',{request:capped.request,visitor:'g',now:9e6});
  assert.equal(over.results[0].provider,'Wikipedia','Brave daily cap reached, free sources answer');
  assert.ok(!capped.calls.some(call=>call.url.hostname==='api.search.brave.com'));
  resetWebSearch();
  const rows=await DB.prepare("SELECT COUNT(*) AS n FROM research_budget WHERE provider IN ('chatweb','chatfree')").first('n');
  assert.equal(rows,3,'only counters are stored, never results');
});

test('chat answers from web sources with and without Workers AI, and with no key at all', async t => {
  resetWebSearch();
  t.mock.method(Date,'now',()=>Date.parse('2026-12-10T12:00:00Z'));
  const DB={...withDatabaseClock(databases.WEB2,'2026-12-10 12:00:00'),batch:databases.WEB2.batch.bind(databases.WEB2)};
  const network=fakeNetwork();
  t.mock.method(globalThis,'fetch',network.request);
  const ask=(env,message)=>worker.fetch(new Request('https://local.test/api/chat',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message})}),env).then(r=>r.json());
  const plain=await ask({DB,AI_MODE:'off'},'Search for Mars rover news');
  assert.equal(plain.mode,'web');
  assert.match(plain.reply,/Mars rover is a remote-controlled/);
  assert.deepEqual(plain.providers,['Wikipedia','Hacker News']);
  assert.equal(plain.sources.length,3);
  assert.equal(plain.source.url,'https://en.wikipedia.org/wiki/Mars_rover');
  resetWebSearch();
  const prompts=[];
  const AI={run:async(_,{messages})=>{ prompts.push(messages[0].content); return {response:{reply:'Mars rover is still rolling, per Wikipedia.'}}; }};
  const live=await ask({DB,AI,AI_MODE:'cloudflare',AI_ACCOUNT_POLICY:'dedicated-free-ledger-only'},'Search for Mars rover news');
  assert.equal(live.mode,'live');
  assert.equal(live.searched,true);
  assert.equal(live.sources.length,3);
  assert.ok(Buffer.byteLength(prompts[0])<=operator.maxPromptBytes);
  assert.match(prompts[0],/en\.wikipedia\.org/);
  resetWebSearch();
  const down=fakeNetwork({wiki:()=>new Response('x',{status:500}),hn:()=>new Response('x',{status:500})});
  t.mock.method(globalThis,'fetch',down.request);
  const notebook=await ask({DB,AI_MODE:'off'},'Search for Mars rover news');
  assert.equal(notebook.mode,'notebook','every source down falls back to the notebook');
  assert.ok(!JSON.stringify(live).includes('secret'));
});


test('research covers many subjects, never repeats, and never drifts into self-help', async () => {
  const { pools, selectable, chooseTopic } = await import('../worker/topics.js');
  assert.ok(selectable.length>=10);
  assert.ok(!selectable.includes('motivation') && !selectable.includes('baking'));
  assert.ok(!Object.values(pools).flat().some(slug=>/self-help|motivation|inspirational/i.test(slug)));
  const interests=new Map();
  let state=null;
  for (let slot=1000; slot<1400; slot++) {
    const plan=planResident(state,slot);
    state=remember(plan,null);
    if (plan.action==='study') interests.set(plan.interest,(interests.get(plan.interest)??0)+1);
  }
  const studied=[...interests.values()];
  assert.ok(interests.size>=9,'he studies nearly every subject: '+[...interests.keys()]);
  assert.ok(Math.max(...studied)/studied.reduce((a,b)=>a+b,0)<.2,'no subject takes over');
  const seen=[];
  for (let slot=0; slot<pools.science.length; slot++) {
    const topic=chooseTopic('science',slot,seen);
    assert.ok(!seen.includes(topic.slug),'repeated '+topic.slug);
    seen.unshift(topic.slug);
  }
  assert.equal(chooseTopic('science',99,seen).slug, seen.at(-1) && chooseTopic('science',99,seen).slug, 'falls back to something he has not touched lately');
  assert.ok(!seen.slice(0,3).includes(chooseTopic('science',99,seen).slug));
});

test('random articles are filtered and fall back to a curated topic when Wikipedia is down', async () => {
  const DB=databases.RANDOM;
  const env={DB,RESEARCH_MODE:'live'};
  const plan={location:'relay',interest:'oddities',state:{slot:50},depth:1};
  const topic={ title:'a random article', slug:null, interest:'oddities', random:true, activity:'Opening a random article', note:'x', passage:0 };
  const good='The quokka is a small marsupial found on islands off Western Australia, known for its friendly appearance and its habit of looking permanently pleased. It is a herbivore that lives mostly on leaves, grasses and bark, and it has become a famous selfie subject for visitors to Rottnest Island.';
  const pages=[
    { title:'Little Wickham', extract:'Little Wickham is a village and civil parish in the English county of Norfolk. '+good },
    { title:'Genocide example', extract:'This article is about a massacre. '+good },
    { title:'List of rivers', extract:good },
    { title:'Quokka', extract:good }
  ];
  const result=await studyVisit(env,topic,{...plan,location:'kitchen'},async url=>{
    assert.equal(new URL(url).searchParams.get('generator'),'search');
    assert.equal(new URL(url).searchParams.get('gsrsort'),'random');
    return Response.json({query:{pages}});
  });
  assert.equal(result.findings.length,1);
  assert.equal(result.findings[0].title,'Quokka');
  assert.equal(result.findings[0].fixture,0);
  assert.equal(result.findings[0].url,'https://en.wikipedia.org/wiki/Quokka');
  const down=await studyVisit(env,topic,{...plan,location:'kitchen'},async()=>{ throw new Error('offline'); });
  assert.equal(down.findings.length,1);
  assert.equal(down.findings[0].fixture,1);
  assert.match(down.findings[0].url,/^https:\/\/en\.wikipedia\.org\/wiki\//);
});


test('what Rocky reads is saved once, never repeated, searchable later and used in answers', async t => {
  const DB=databases.LEARN;
  const requested=[];
  t.mock.method(globalThis,'fetch',async url=>{
    const query=new URL(url).searchParams;
    const title=(query.get('titles') ?? 'Random_thing').replace(/_/g,' ');
    requested.push(title);
    return Response.json({query:{pages:[{title,extract:`${title} is a subject Rocky read about today and found properly interesting. It has several odd details.`}]}});
  });
  const base=13000*12;
  const env={DB,AI_MODE:'off',RESEARCH_MODE:'live'};
  for (let i=0; i<30; i++) await runTick(env,(base+i)*SLOT_MS);
  const rows=await DB.prepare('SELECT url, origin, recalled FROM knowledge').all();
  assert.ok(rows.results.length>=15,'learning accumulates: '+rows.results.length);
  assert.equal(new Set(rows.results.map(row=>row.url)).size,rows.results.length,'one row per source');
  assert.ok(rows.results.every(row=>row.origin==='research'));
  const research=await DB.prepare('SELECT url, fixture FROM research').all();
  assert.ok(research.results.every(row=>row.fixture===0),'live lookups, not fallback notes');
  assert.equal(new Set(research.results.map(row=>row.url)).size,research.results.length,'no topic studied twice');
  const subjects=new Set(research.results.map(row=>row.url.split('/wiki/')[1]));
  assert.ok(subjects.size>=12);
  assert.ok(![...subjects].some(slug=>/self-help|motivation/i.test(slug)));

  // Something learnt long ago, well outside the 30 most recent visits, is still found and cited.
  await DB.prepare("INSERT INTO knowledge (url,title,interest,source,observation,origin,learned_at) VALUES (?,?,?,?,?,?,?)")
    .bind('https://en.wikipedia.org/wiki/Quokka','Quokka','nature','Quokka · Wikipedia',
      'The quokka is a small marsupial from islands off Western Australia and looks like it is always smiling.','research','2026-01-01 00:00:00').run();
  const ask=message=>worker.fetch(new Request('https://local.test/api/chat',{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({message,context:''})}),env).then(response=>response.json());
  const answer=await ask('Do you know anything about the quokka marsupial?');
  assert.equal(answer.mode,'notebook');
  assert.equal(answer.source.url,'https://en.wikipedia.org/wiki/Quokka');
  assert.match(answer.reply,/smiling/);
  assert.equal(await DB.prepare("SELECT recalled FROM knowledge WHERE title='Quokka'").first('recalled'),1);
});

test('web lookups made for visitors are saved when from Wikipedia, never when from Brave', async () => {
  const { learnFromChat } = await import('../worker/memory.js');
  const DB=databases.WEB3;
  const saved=await learnFromChat(DB,[
    {provider:'Wikipedia',title:'Mars rover',url:'https://en.wikipedia.org/wiki/Mars_rover',snippet:'A Mars rover is a remote-controlled vehicle that travels on Mars.'},
    {provider:'Brave Search',title:'Brave thing',url:'https://example.com/brave',snippet:'Not storable under Brave terms at all, ever.'},
    {provider:'Hacker News',title:'News item',url:'https://news.ycombinator.com/item?id=1',snippet:'A news item'}
  ]);
  assert.equal(saved,1);
  assert.equal(await learnFromChat(DB,[{provider:'Wikipedia',title:'Mars rover',url:'https://en.wikipedia.org/wiki/Mars_rover',snippet:'Again.'}]),0,'duplicates are ignored');
  const rows=await DB.prepare('SELECT url, origin FROM knowledge').all();
  assert.deepEqual(rows.results,[{url:'https://en.wikipedia.org/wiki/Mars_rover',origin:'chat'}]);
});

test('Rocky shops for himself and Ricky, feeds Ricky at home, and sleeps at night or when worn out', () => {
  const fresh = slot => ({ ...beginning, slot: slot - 1, interests: { ...beginning.interests }, beliefs: {},
    ricky: { ...beginning.ricky }, pantry: { ...beginning.pantry } });
  const bedtime = planResident(fresh(100), 100, { night: true });
  assert.equal(bedtime.action, 'sleep');
  assert.equal(places[bedtime.location].name, 'Rocky’s House');
  const tired = bedtime.state.energy;
  const rested = remember(bedtime, null);
  assert.ok(rested.energy > tired);
  assert.match(disposition(rested), /Asleep/);
  assert.equal(publicResident(rested).asleep, true);
  assert.equal(planResident({ ...fresh(100), energy: 12 }, 100).action, 'sleep', 'worn out means bed, even in the day');
  // Asleep, he burns through food and water far more slowly than awake.
  const awake = planResident({ ...fresh(100), experience: { action: 'study' } }, 100).state;
  const dozing = planResident({ ...fresh(100), energy: 50, experience: { action: 'sleep' } }, 100);
  assert.equal(dozing.action, 'sleep', 'stays in bed until rested');
  assert.ok(dozing.state.hydration > awake.hydration && dozing.state.ricky.fullness > awake.ricky.fullness);

  const hungryDog = planResident({ ...fresh(100), ricky: { fullness: 30, water: 70 } }, 100);
  assert.equal(hungryDog.action, 'feed');
  assert.equal(hungryDog.location, 'home');
  const fed = remember(hungryDog, null);
  assert.ok(fed.ricky.fullness > 80);
  assert.equal(fed.pantry.dogFood, beginning.pantry.dogFood - 1);

  const noKibble = planResident({ ...fresh(100), ricky: { fullness: 30, water: 70 }, pantry: { dogFood: 0, treats: 0 } }, 100);
  assert.equal(noKibble.action, 'shop', 'Ricky going hungry means a shop run comes first');
  assert.equal(places[noKibble.location].name, 'Night Owl Market');
  const [full, drunk] = [noKibble.state.fullness, noKibble.state.hydration];
  const shopped = remember(noKibble, null);
  assert.ok(shopped.pantry.dogFood > 0 && shopped.pantry.treats > 0);
  assert.ok(shopped.fullness > full && shopped.hydration > drunk);
  assert.match(shopped.view, /kibble/);

  const thirsty = planResident({ ...fresh(100), hydration: 15 }, 100);
  assert.equal(thirsty.action, 'water');
  assert.equal(thirsty.location, 'market');
  assert.equal(planResident({ ...fresh(100), hydration: 15, fullness: 10, ricky: { fullness: 10, water: 10 } }, 100, { night: true }).action, 'sleep', 'night beats hunger and thirst');
  // Older saved states without Ricky's needs still load.
  const legacy = { ...beginning, slot: 99 };
  delete legacy.ricky; delete legacy.pantry;
  assert.ok(planResident(legacy, 100).state.pantry.dogFood >= 0);
  assert.equal(isNight(Date.parse('2026-12-07T22:30:00Z')), true, '2:30am in Dubai');
  assert.equal(isNight(Date.parse('2026-12-07T08:00:00Z')), false);
  assert.equal(sleepNightId(Date.parse('2026-12-07T22:30:00Z')), '2026-12-07');
  assert.equal(sleepNightId(Date.parse('2026-12-08T01:00:00Z')), '2026-12-07');
  assert.equal(sleepNightId(Date.parse('2026-12-07T08:00:00Z')), null);
});

test('a completed sleep resets Rocky and Ricky once per night, and the new values persist', async () => {
  const worn = {
    ...beginning, slot: 99, hydration: 20, fullness: 18, energy: 30, buzz: 40,
    interests: { ...beginning.interests }, beliefs: {},
    ricky: { fullness: 22, water: 25 }, pantry: { dogFood: 3, treats: 2 }
  };
  const first = remember(planResident(worn, 100, { night: true }), null);
  assert.equal(first.experience.action, 'sleep');
  assert.ok(first.hydration < 30, 'stats are not reset just by going to bed');
  assert.equal(first.pantry.dogFood, 3);
  let mid = first;
  for (let slot = 101; slot <= 108; slot++) {
    mid = remember(planResident(mid, slot, { night: true }), null);
    assert.equal(mid.experience.action, 'sleep');
  }
  assert.equal(mid.sleepNight, first.sleepNight);
  assert.ok(mid.energy >= 90, 'a night in bed leaves him rested enough to wake');
  const morning = remember(planResident(mid, 109, { night: false }), null);
  assert.notEqual(morning.experience.action, 'sleep');
  assert.equal(morning.hydration, rested.hydration);
  assert.equal(morning.fullness, rested.fullness);
  assert.equal(morning.energy, rested.energy);
  assert.equal(morning.buzz, rested.buzz);
  assert.deepEqual(morning.ricky, rickyRested);
  assert.equal(morning.pantry.dogFood, 3, 'the cupboard is not restocked by sleep');
  assert.equal(morning.sleepResetNight, first.sleepNight);
  const later = remember(planResident({ ...morning, slot: morning.slot, hydration: 40, energy: 60, ricky: { fullness: 40, water: 40 } }, morning.slot + 1, { night: false }), null);
  assert.equal(later.sleepResetNight, first.sleepNight);
  assert.notEqual(later.hydration, rested.hydration, 'no second reset the same day');

  const DB = databases.SLEEP;
  const nightTime = Date.parse('2026-12-07T22:00:00Z');
  const morningTime = Date.parse('2026-12-08T03:00:00Z');
  const prior = Math.floor(Date.parse('2026-12-07T18:00:00Z') / SLOT_MS);
  await DB.prepare('INSERT INTO ticks (slot, location, created_at) VALUES (?, ?, ?)').bind(prior, 'relay', '2026-12-07T18:00:00.000Z').run();
  await DB.prepare(`CREATE TABLE IF NOT EXISTS resident_memory (
    slot INTEGER PRIMARY KEY REFERENCES ticks(slot),
    state TEXT NOT NULL
  )`).run();
  await DB.prepare('INSERT INTO resident_memory (slot, state) VALUES (?, ?)').bind(prior, JSON.stringify({
    ...beginning, slot: prior, hydration: 22, fullness: 20, energy: 25, buzz: 30,
    ricky: { fullness: 24, water: 20 }, pantry: { dogFood: 2, treats: 1 },
    experience: { action: 'study', interest: 'music', activity: 'Looking into music' }
  })).run();
  const env = { DB, AI_MODE: 'mock' };
  assert.equal(await advanceWorld(env, nightTime), true);
  const nightSnap = await (await worker.fetch(new Request('https://local.test/api/snapshot'), { DB })).json();
  assert.equal(nightSnap.resident.asleep, true);
  assert.equal(nightSnap.world.location, 'home');
  assert.ok(nightSnap.posters.length >= 3 && nightSnap.posters.length <= 4);
  assert.ok(nightSnap.posters.every(item => item.title && item.strokes?.length));
  assert.equal(nightSnap.resident.journey.continuingSleep,false);
  assert.equal(await advanceWorld(env, nightTime+SLOT_MS),true);
  const sleeping = await (await worker.fetch(new Request('https://local.test/api/snapshot'), { DB })).json();
  assert.equal(sleeping.resident.journey.continuingSleep,true);
  assert.equal(await advanceWorld(env, morningTime), true);
  const daySnap = await (await worker.fetch(new Request('https://local.test/api/snapshot'), { DB })).json();
  assert.equal(daySnap.resident.asleep, false);
  const saved = JSON.parse(await DB.prepare('SELECT state FROM resident_memory ORDER BY slot DESC LIMIT 1').first('state'));
  assert.equal(saved.sleepResetNight, '2026-12-07');
  assert.equal(saved.ricky.fullness, 100);
  assert.equal(saved.ricky.water, 100);
  assert.ok(saved.energy >= 80 && saved.hydration >= 80 && saved.fullness >= 80, 'morning needs are rested');
  assert.equal(daySnap.resident.pantry.dogFood, 2);
  const nightSaved = JSON.parse(await DB.prepare('SELECT state FROM resident_memory WHERE slot = ?').bind(Math.floor(nightTime / SLOT_MS)).first('state'));
  assert.equal(nightSaved.experience.action, 'sleep');
  assert.ok(!nightSaved.session?.findings, 'he does not research in his sleep');
});

test('bedroom posters are titled with current hobbies and top interests', () => {
  const posters = pickPosters({
    hobbies: [
      { id: 'stargazing', label: 'stargazing', status: 'active', interest: 'science', drawIdeas: ['a ringed planet over the skyline'] },
      { id: 'cooking', label: 'cooking', status: 'active', interest: 'cooking', drawIdeas: ['a steaming bowl of noodles'] },
      { id: 'puzzles', label: 'puzzles and paradoxes', status: 'lapsed', interest: 'oddities', drawIdeas: ['an impossible staircase'] }
    ],
    interests: [
      { id: 'music', label: 'music', score: 8 },
      { id: 'science', label: 'science', score: 6 },
      { id: 'history', label: 'history', score: 5 },
      { id: 'baking', label: 'baking', score: -4 }
    ]
  }, 12);
  assert.ok(posters.length === 3 || posters.length === 4);
  assert.deepEqual(posters.slice(0, 2).map(item => item.title), ['stargazing', 'cooking']);
  assert.ok(posters.some(item => item.title === 'music'));
  assert.equal(posters.some(item => item.title === 'baking' || item.id === 'puzzles'), false);
  assert.ok(posters.every(item => item.title && item.motif && item.strokes.length));
  assert.equal(pickPosters({}, 1).length, 4, 'the house still has posters before any hobbies form');
});

test('visitors feed Ricky from the same stock Rocky buys, and the next tick applies it', async () => {
  const DB = databases.RICKY;
  const slot = Math.floor(Date.parse('2026-12-07T08:00:00Z') / SLOT_MS);
  await runTick({ DB, AI_MODE: 'mock' }, slot * SLOT_MS);
  const before = (await (await worker.fetch(new Request('https://local.test/api/snapshot'), { DB })).json()).resident;
  assert.equal(before.asleep, false);
  const feed = kind => worker.fetch(new Request('https://local.test/api/ricky', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind }) }), { DB });
  const treat = await (await feed('treat')).json();
  assert.equal(treat.ok, true);
  assert.equal(treat.pantry.treats, before.pantry.treats - 1);
  assert.equal((await feed('nonsense')).status, 400);
  assert.equal((await worker.fetch(new Request('https://local.test/api/ricky', { method: 'POST', headers: { origin: 'https://evil.test' }, body: '{}' }), { DB })).status, 403);
  const shown = (await (await worker.fetch(new Request('https://local.test/api/snapshot'), { DB })).json()).resident;
  assert.equal(shown.pantry.treats, before.pantry.treats - 1, 'the snapshot already reflects the treat');
  await runTick({ DB, AI_MODE: 'mock' }, (slot + 1) * SLOT_MS);
  assert.equal(await DB.prepare('SELECT COUNT(*) AS n FROM ricky_feeds WHERE slot IS NULL').first('n'), 0);
  const after = (await (await worker.fetch(new Request('https://local.test/api/snapshot'), { DB })).json()).resident;
  assert.ok(after.pantry.treats <= before.pantry.treats - 1 || after.experience.action === 'shop');

});

test('interests decay, hobbies form from enough different sources, persist, and no subject takes over', async () => {
  const { tagsFor, noteLearning, interestProfile, scores, affinity, hobbyFormScore, resetProfileCache } = await import('../worker/interests.js');
  const { ensureKnowledge } = await import('../worker/memory.js');
  resetProfileCache();
  const DB = databases.INTEREST;
  await ensureKnowledge(DB);
  assert.deepEqual(tagsFor({ title: 'Black hole', observation: 'A black hole is a region of spacetime where gravity is so strong that even a star or light cannot escape.', interest: 'science' }),
    [{ tag: 'science', kind: 'interest' }, { tag: 'stargazing', kind: 'hobby' }]);
  assert.deepEqual(tagsFor({ title: 'Shopping', observation: 'Plain text with nothing in it.' }), []);
  const now = Date.parse((await DB.prepare("SELECT datetime('now') AS n").first('n')).replace(' ', 'T') + 'Z');
  const read = (n, title, extra) => ({ url: `https://en.wikipedia.org/wiki/${title}_${n}`, title: `${title} ${n}`,
    observation: `${extra} A long enough sentence so that it is a real note about the subject.`, interest: 'science' });
  // Three sources are not enough for a hobby; a fourth forms it.
  for (let n = 0; n < 3; n++) await noteLearning(DB, [read(n, 'Planet', 'The planet orbits a star and astronomers study it with a telescope.')], 'research', now);
  assert.equal((await interestProfile(DB, now)).hobbies.length, 0);
  const formed = await noteLearning(DB, [read(3, 'Planet', 'This planet and its moon orbit a star, seen through a telescope.')], 'research', now);
  assert.deepEqual(formed.formed, ['stargazing']);
  // Re-reading the same page does not inflate anything.
  const again = await noteLearning(DB, [read(3, 'Planet', 'This planet and its moon orbit a star, seen through a telescope.')], 'research', now);
  assert.equal(again.tags, 0);
  let profile = await interestProfile(DB, now);
  assert.equal(profile.hobbies[0].id, 'stargazing');
  assert.equal(profile.hobbies[0].status, 'active');
  assert.ok(profile.hobbies[0].strength >= hobbyFormScore - .05);
  assert.ok(profile.hobbies[0].drawIdeas.length >= 3);
  assert.equal(profile.interests[0].id, 'science');
  // Visitors count double.
  await noteLearning(DB, [{ url: 'https://en.wikipedia.org/wiki/Jazz', title: 'Jazz', observation: 'Jazz is a music genre with swing, blue notes and improvisation.' }], 'chat', now);
  const visited = (await scores(DB, now)).interests.get('music');
  assert.equal(visited.score, 2);
  assert.equal(visited.visitors, 1);
  // Two months later the interest has faded to a fraction but the hobby is still his, now lapsed.
  const later = now + 60 * 86400000;
  profile = await interestProfile(DB, later);
  assert.ok(profile.interests.find(item => item.id === 'science').score < 0.3);
  assert.equal(profile.hobbies[0].id, 'stargazing');
  assert.equal(profile.hobbies[0].status, 'lapsed');
  assert.ok(profile.hobbies[0].peak >= hobbyFormScore - .05, 'what he once reached is remembered');
  // A subject that already dominates is held back, a modest one is not.
  const bonus = affinity({ interests: [{ id: 'science', score: 20, share: .6, trend: 'rising' }, { id: 'music', score: 4, share: .1, trend: 'steady' }] });
  assert.ok(bonus.science < 0 && bonus.music > 0);
  assert.equal(profile.stats.knowledge, 0, 'tags never write to knowledge by themselves');
});

test('the interests and budget APIs have a stable shape and chat uses hobbies', async t => {
  const { resetProfileCache } = await import('../worker/interests.js');
  resetProfileCache();
  const real = databases.INTEREST;
  t.mock.method(Date, 'now', () => Date.parse('2026-12-12T12:00:00Z') );
  const DB = { ...withDatabaseClock(real, '2026-12-12 12:00:00'), batch: real.batch.bind(real) };
  const get = path => worker.fetch(new Request('https://local.test' + path), { DB, AI_MODE: 'off', LIFE_MODE:'legacy' });
  const response = await get('/api/rocky/interests');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), '*');
  const body = await response.json();
  assert.deepEqual(Object.keys(body).sort(), ['activity', 'deepDive', 'emerging', 'feed', 'guidance', 'hobbies', 'interests', 'now', 'recentTopics', 'rules', 'stats', 'updatedAt']);
  assert.deepEqual(Object.keys(body.hobbies[0]).sort(), ['activity', 'drawIdeas', 'evidence', 'formedAt', 'id', 'interest', 'label', 'lastActiveAt', 'peak', 'sources', 'status', 'strength']);
  assert.deepEqual(Object.keys(body.interests[0]).sort(), ['example', 'fromVisitors', 'id', 'label', 'lastLearnedAt', 'score', 'share', 'sources', 'studies24h', 'studies7d', 'trend']);
  const { ensureInterests, logStatements } = await import('../worker/interests.js');
  assert.ok(await ensureInterests(real));
  await real.batch(logStatements(real, 9001, [{ title: 'Tardigrade', url: 'https://en.wikipedia.org/wiki/Tardigrade', why: 'Followed a link from “Aperture”', mode: 'follow',
    observation: 'Tardigrades are microscopic animals.' }, { title: 'Built-in', url: 'https://example.com/x', fixture: 1 }], null));
  resetProfileCache();
  const withFeed = await (await get('/api/rocky/interests')).json();
  assert.equal(withFeed.feed.length, 1, 'fallback notes are not logged as decisions');
  assert.equal(withFeed.feed[0].reason, 'Followed a link from “Aperture”');
  assert.equal(withFeed.feed[0].mode, 'follow');
  assert.ok(withFeed.interests.some(item => item.studies7d >= 0 && item.studies24h >= 0));
  assert.equal(typeof withFeed.activity.studies7d, 'number');
  assert.equal((await worker.fetch(new Request('https://local.test/api/rocky/interests', { method: 'POST' }), { DB })).status, 405);
  const reply = await worker.fetch(new Request('https://local.test/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'What are your hobbies?', context: '' }) }), { DB, AI_MODE: 'off' }).then(r => r.json());
  assert.match(reply.reply, /stargazing/i);
  assert.equal(reply.mode, 'notebook');

  let prompt = '';
  const AI = { run: async (_, { messages }) => { prompt = messages[0].content; return { response: { reply: 'Mostly stargazing, if you must know.' }, usage: { prompt_tokens: 350, completion_tokens: 30 } }; } };
  const live = await worker.fetch(new Request('https://local.test/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'Rocky, tell me how you spend a quiet night', context: 'earlier we spoke about the pub quiz and the weather today' }) }),
    { DB, AI, AI_MODE: 'cloudflare', AI_ACCOUNT_POLICY: 'dedicated-free-ledger-only' }).then(r => r.json());
  assert.equal(live.mode, 'live');
  assert.match(prompt, /Hobbies: stargazing/);
  assert.ok(Buffer.byteLength(prompt) <= operator.maxPromptBytes, 'prompt fits the policy: ' + Buffer.byteLength(prompt));

  const budget = await (await worker.fetch(new Request('https://local.test/api/rocky/budget'), { DB, AI_MODE: 'off' })).json();
  assert.equal(budget.dailyCap, 8500);
  assert.equal(budget.freeNeuronsPerDay, 10000);
  assert.ok(budget.dailyCap <= budget.freeNeuronsPerDay - 1500);
});

test('neuron accounting uses the published prices and settles to measured use', async t => {
  const { neuronsFor, worstCaseNeurons, validPolicy } = await import('../worker/ai.js');
  assert.equal(neuronsFor({ prompt_tokens: 2976, completion_tokens: 932 }), 271, 'matches the 270.2 neurons Cloudflare reported for 11 live calls');
  assert.equal(neuronsFor({ prompt_tokens: 'x', completion_tokens: 3 }), null);
  assert.equal(worstCaseNeurons(operator), 142);
  assert.ok(operator.reservation >= worstCaseNeurons(operator) && validPolicy(operator));
  assert.equal(validPolicy({ ...operator, reservation: 10 }), false);
  assert.ok(operator.scheduledNeurons <= operator.dailyNeurons && operator.dailyNeurons <= 8500);
  const now = Date.parse('2026-12-11T12:00:00Z');
  t.mock.method(Date, 'now', () => now);
  const db = databases.BUDGETAPI;
  const DB = { ...withDatabaseClock(db, '2026-12-11 12:00:00'), batch: db.batch.bind(db) };
  const AI = { run: async () => ({ response: { reply: 'Quick one.' }, usage: { prompt_tokens: 300, completion_tokens: 40 } }) };
  const env = { DB, AI, AI_MODE: 'cloudflare', AI_ACCOUNT_POLICY: 'dedicated-free-ledger-only' };
  const answer = await worker.fetch(new Request('https://local.test/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'Hi Rocky' }) }), env).then(r => r.json());
  assert.equal(answer.mode, 'live');
  assert.equal(await db.prepare("SELECT reserved FROM chat_usage WHERE utc_day='2026-12-11'").first('reserved'), neuronsFor({ prompt_tokens: 300, completion_tokens: 40 }));
  const status = await (await worker.fetch(new Request('https://local.test/api/rocky/budget'), env)).json();
  assert.equal(status.chatCalls, 1);
  assert.ok(status.neuronsUsed > 0 && status.neuronsUsed < 30);
});

test('follow-ups follow Wikipedia\'s related articles, falling back to unread topics', async () => {
  const DB = databases.RANDOM;
  const env = { DB, RESEARCH_MODE: 'live' };
  const long = 'is a thing that is described at some length so that the note is long enough to count as a proper excerpt for Rocky, who needs at least two hundred characters before he will treat a stub as something worth reading about.';
  const calls = [];
  const result = await studyVisit(env, { title: 'Aperture', slug: 'Aperture', interest: 'science', activity: 'x', note: 'n', passage: 0 },
    { location: 'university', interest: 'science', state: { slot: 77 }, depth: 3 }, async url => {
      const query = new URL(url).searchParams;
      calls.push(query.get('gsrsearch') ?? query.get('titles'));
      if (query.get('gsrsearch')?.startsWith('morelike:')) {
        const base = query.get('gsrsearch').slice(9);
        return Response.json({ query: { pages: [{ title: base + ' II', index: 1, extract: base + ' II ' + long }] } });
      }
      return Response.json({ query: { pages: [{ extract: 'Aperture ' + long }] } });
    });
  assert.equal(result.findings.length, 3);
  assert.deepEqual(result.findings.map(item => item.title), ['Aperture', 'Aperture II', 'Aperture II II']);
  assert.ok(calls.includes('morelike:Aperture'));
  assert.ok(result.findings.every(item => item.fixture === 0));
});

test('unattended ticks persist intentions and turn early interests into different visible results', async () => {
  resetProfileCache();
  const DB = databases.INTENTIONS;
  const start = Date.parse('2026-12-07T20:50:00Z') / SLOT_MS;
  const life = lifeState(null,start);
  life.free = ['walkDog','lookout','quiet'];
  life.opinions = [
    {title:'Chiaroscuro',text:'I want to see what happens if I leave the brightest edge alone.',interest:'art',stance:'try',at:start},
    {title:'Wildflowers and pollinators',text:'The garden could give insects a place to land.',interest:'nature',stance:'try',at:start}
  ];
  life.idea = {title:'A switchboard study',design:'Try a board where each switch affects its neighbors.',type:'circuit',at:start};
  await DB.batch([
    DB.prepare('INSERT INTO ticks VALUES (?,?,?)').bind(start,'home',new Date(start*SLOT_MS).toISOString()),
    DB.prepare('CREATE TABLE resident_memory (slot INTEGER PRIMARY KEY REFERENCES ticks(slot), state TEXT NOT NULL)'),
    DB.prepare('INSERT INTO resident_memory VALUES (?,?)').bind(start,JSON.stringify({...beginning,slot:start,life}))
  ]);
  const env = {DB,AI_MODE:'mock'};
  const snapshot = async () => (await worker.fetch(new Request('https://local.test/api/snapshot'),env)).json();
  const tick = slot => advanceWorld(env,slot*SLOT_MS);
  assert.equal(await tick(start+1),true);
  const night = await snapshot();
  assert.ok(night.resident.asleep);
  const intentions = night.resident.life.intentions;
  assert.equal(intentions.length,3);
  assert.ok(intentions.every(item=>item.next && item.reason && !item.results.length));
  assert.deepEqual((await snapshot()).resident.life.intentions,intentions);

  const observed = new Map();
  for (let slot=start+31; slot<start+110; slot++) {
    await tick(slot);
    const current = await DB.prepare('SELECT state FROM resident_memory WHERE slot=?').bind(slot).first('state');
    for (const item of JSON.parse(current).life.intentions) {
      if (item.results.length) observed.set(item.subject,item);
    }
    if (observed.get('Chiaroscuro')?.results.length >= 2 &&
        observed.get('Wildflowers and pollinators')?.results.length >= 2 &&
        observed.get('A switchboard study')?.results.length) break;
  }
  const sketch = observed.get('Chiaroscuro');
  const planting = observed.get('Wildflowers and pollinators');
  const prototype = observed.get('A switchboard study');
  assert.equal(sketch?.results[0].destination,'wall');
  assert.match(sketch.results[1]?.text ?? '',/showed Ricky/);
  assert.equal(planting?.results[0].destination,'garden');
  assert.match(planting.results[1]?.text ?? '',/went back/);
  assert.ok(planting.results[1].at-planting.results[0].at >= 18);
  assert.ok(prototype?.results[0].link);
  const download = await worker.fetch(new Request('https://local.test'+prototype.results[0].link),env);
  assert.equal(download.status,200);
  assert.match(await download.text(),/A switchboard study/);
  const motif = await DB.prepare('SELECT motif FROM drawings WHERE topic = ?').bind('Chiaroscuro').first('motif');
  assert.match(motif,/^study-chiaroscuro-/);
});

test('Rocky follows an authored direction at night, edits occupied ground, and keeps his results', async t => {
  const raw=databases.DIRECTION;
  const DB={...withDatabaseClock(raw,'2026-12-08 21:00:00'),batch:raw.batch.bind(raw)};
  const start=Date.parse('2026-12-08T21:00:00Z');
  const firstSlot=start/SLOT_MS;
  let now=start;
  t.mock.method(Date,'now',()=>now);
  const old={id:19,location:'relay',point:[0,0],kind:'bench',rotation:0,color:'#aaaaaa'};
  await DB.batch([
    DB.prepare('INSERT INTO ticks VALUES (?,?,?)').bind(firstSlot-1,'relay',new Date(start-SLOT_MS).toISOString()),
    DB.prepare('CREATE TABLE resident_memory (slot INTEGER PRIMARY KEY REFERENCES ticks(slot), state TEXT NOT NULL)'),
    DB.prepare('INSERT INTO resident_memory VALUES (?,?)').bind(firstSlot-1,JSON.stringify({
      ...beginning,slot:firstSlot-1,hydration:100,fullness:100,energy:100,
      ricky:{fullness:100,water:100},life:{fieldBuilds:[old]}
    }))
  ]);
  const want='Leave a crooked blue marker beside the bench.';
  const why='I want to see what the crossing looks like with a deliberate interruption.';
  const parts=[['box',0,0,0,.7,.4,.7,'#2255cc'],['sphere',.2,.4,0,.3,.3,.3,'#55bbff']];
  const steps=[
    {tool:'place',doing:'Raising a crooked marker',object:'assembly',x:0,z:0,parts},
    {tool:'revise',doing:'Turning the marker away from the windows',id:'last',angle:105},
    {tool:'write',doing:'Writing down why I turned it',subject:'The marker was too square to the windows. I turned it.'}
  ];
  let calls=0;
  const env={DB,LIFE_MODE:'self-directed',AI_MODE:'cloudflare',AI_ACCOUNT_POLICY:'dedicated-free-ledger-only',
    AI:{run:async (_, request)=>{
      calls++;
      assert.equal(await DB.prepare('SELECT MAX(slot) AS slot FROM activity').first('slot'),firstSlot,
        'the visit is visible while Rocky is still waiting on the model');
      assert.ok(request.max_tokens<=operator.maxTokens);
      assert.ok(JSON.parse(request.messages[0].content).tools.place.includes('assembly'));
      return {response:{want,why,steps},usage:{prompt_tokens:220,completion_tokens:120}};
    }}};
  const snapshot=async ()=>(await worker.fetch(new Request('https://local.test/api/snapshot'),env)).json();
  assert.equal(await advanceWorld(env,now),true);
  let state=(await snapshot()).resident;
  assert.equal(state.asleep,false,'nightfall alone does not send him to bed');
  assert.equal(state.life.direction.want,want);
  assert.equal(state.life.direction.next,steps[0].doing);
  for (let i=1;i<=3;i++) {
    now=start+i*SLOT_MS;
    assert.equal(await advanceWorld(env,now),true);
    assert.equal(await advanceWorld(env,now),false,'duplicate ticks do not repeat edits');
  }
  state=(await snapshot()).resident;
  const marker=state.life.fieldBuilds.find(item=>item.kind==='assembly');
  assert.deepEqual(marker.point,old.point,'he chose an occupied location on pavement');
  assert.deepEqual(marker.parts,parts);
  assert.equal(marker.rotation,105*Math.PI/180);
  assert.equal(state.life.direction.results.length,3);
  assert.equal(state.life.direction.results.at(-1).text,steps[2].subject);
  assert.equal(await DB.prepare('SELECT body FROM diary WHERE slot=?').bind(firstSlot+3).first('body'),steps[2].subject);
  const talk=async (message,history=[])=>(await worker.fetch(new Request('https://local.test/api/chat',{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({message,history})
  }),env)).json();
  const art=await talk('Did Ricky paint the murals?');
  assert.match(art.reply,/I make the Chalk Wall drawings/);
  assert.equal(art.source,null);
  const work=await talk('if he did them then what do you do?',[
    {role:'visitor',text:'Nice murals.'},
    {role:'rocky',text:'Ricky painted those. I only watch people.'}
  ]);
  assert.match(work.reply,/The marker was too square to the windows/);
  assert.equal(work.source,null);
  assert.equal(calls,1,'attribution and activity answers use the world record without model calls');
  assert.equal(await DB.prepare("SELECT COUNT(*) AS n FROM ai_usage WHERE status='complete'").first('n'),1);
  assert.equal(readDirection({want,why,steps:[{...steps[0],x:999}]},firstSlot),null);
  assert.equal(readDirection({want,why,steps:[{...steps[0],parts:[['box',0,0,0,99,1,1,'#223344']]}]},firstSlot),null);
});

test('Rocky keeps working from memory while his direction provider fails', async t => {
  resetProfileCache();
  const raw=databases.DIRECTION_FAILURE;
  const DB={...withDatabaseClock(raw,'2026-12-08 14:00:00'),batch:raw.batch.bind(raw)};
  const start=Date.parse('2026-12-08T14:00:00Z');
  const prior=start/SLOT_MS-1;
  let now=start;
  t.mock.method(Date,'now',()=>now);
  const life=lifeState(null,prior);
  life.opinions=[
    {title:'Chiaroscuro',text:'I want to see what happens if I leave the brightest edge alone.',interest:'art',stance:'try',at:prior},
    {title:'Wildflowers and pollinators',text:'The garden could give insects a place to land.',interest:'nature',stance:'try',at:prior}
  ];
  await DB.batch([
    DB.prepare('INSERT INTO ticks VALUES (?,?,?)').bind(prior,'relay',new Date(prior*SLOT_MS).toISOString()),
    DB.prepare('CREATE TABLE resident_memory (slot INTEGER PRIMARY KEY REFERENCES ticks(slot), state TEXT NOT NULL)'),
    DB.prepare('INSERT INTO resident_memory VALUES (?,?)').bind(prior,JSON.stringify({
      ...beginning,slot:prior,hydration:100,fullness:100,energy:100,ricky:{fullness:100,water:100},life
    }))
  ]);
  let calls=0;
  const env={DB,LIFE_MODE:'self-directed',AI_MODE:'cloudflare',AI_ACCOUNT_POLICY:'dedicated-free-ledger-only',
    AI:{run:async ()=>{
      if (++calls%2===0) return {response:{unexpected:true}};
      throw new Error('Provider unavailable');
    }}};
  for (let i=0;i<24;i++) {
    now=start+i*SLOT_MS;
    assert.equal(await advanceWorld(env,now),true);
  }
  const snapshot=await (await worker.fetch(new Request('https://local.test/api/snapshot'),env)).json();
  const intentions=snapshot.resident.life.intentions;
  assert.ok(!snapshot.resident.life.practice.some(item=>item.title==='Chiaroscuro' && item.kind==='art'), 'a failed authoring call does not publish a stock painting');
  assert.ok(intentions.find(item=>item.subject==='Wildflowers and pollinators').results.some(result=>result.destination==='garden'));
  assert.ok(calls>3 && calls<=operator.dailyDecisions);
  const usage=await DB.prepare("SELECT COUNT(*) AS n FROM ai_usage WHERE reserved=? AND status='complete'").bind(operator.reservation).first('n');
  assert.equal(usage,calls,'each failed or malformed response uses its full reservation');
});

test('the second cron advances a missed world tick once', async () => {
  const DB=databases.CLOCK_RECOVERY;
  const env={DB,LIFE_MODE:'self-directed',AI_MODE:'off'};
  const time=Date.parse('2026-12-08T14:04:00Z');
  async function scheduled(cron, scheduledTime) {
    const promises=[];
    worker.scheduled({cron,scheduledTime,noRetry(){}},env,{waitUntil:promise=>promises.push(promise)});
    await Promise.all(promises);
  }
  await scheduled(MEDIA_CRON,time);
  const slot=Math.floor(time/SLOT_MS);
  assert.equal(await DB.prepare('SELECT MAX(slot) AS slot FROM activity').first('slot'),slot);
  await scheduled(MEDIA_CRON,time);
  await scheduled('*/10 * * * *',slot*SLOT_MS);
  assert.equal(await DB.prepare('SELECT COUNT(*) AS n FROM activity').first('n'),1);
});

test('Rocky uses a lesson, revises his work, and can put it on display in the ward', async t => {
  resetProfileCache();
  const raw=databases.PRACTICE;
  const DB={...withDatabaseClock(raw,'2026-12-14 12:00:00'),batch:raw.batch.bind(raw)};
  const start=Date.parse('2026-12-14T12:00:00Z');
  const first=start/SLOT_MS;
  const artLesson=first-5, gameLesson=first-6;
  const artSource='https://en.wikipedia.org/wiki/Pointillism';
  const gameSource='https://en.wikipedia.org/wiki/Positive_feedback';
  const life=lifeState(null,first-1);
  life.insightsRestored=true;
  life.lesson={at:artLesson,title:'Pointillism',area:'art',url:artSource,
    thumbnail:'https://upload.wikimedia.org/wikipedia/commons/reference.png'};
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(url,life.lesson.thumbnail);
    return new Response(Uint8Array.of(137,80,78,71,13,10,26,10),{headers:{'content-type':'image/png'}});
  });
  life.insights=[
    {at:artLesson,title:'Pointillism',style:'pointillism',area:'art',summary:'Separate warm and cool dots blend from a distance.',url:artSource},
    {at:gameLesson,title:'Positive feedback',area:'science',summary:'An amplified result can become the next input.',url:gameSource}
  ];
  life.direction=readDirection({want:'Try the reflected light from two distances.',why:'I want to see which edge still reads across the path.',steps:[
    {tool:'sketch',subject:'Late light at the pier',doing:'Painting at a distance',study:artLesson,composition:'open',marks:'b stipple fc8 3 1 15,45 50,45;b stipple 48c 2 1 10,52 70,52'},
    {tool:'sketch',subject:'Late light at the pier',doing:'Moving closer',previous:first,study:artLesson,composition:'close'},
    {tool:'exhibit',doing:'Showing the second version where I began',previous:first+1,place:'lake'}
  ]},first-1);
  await DB.batch([
    DB.prepare('INSERT INTO ticks VALUES (?,?,?)').bind(first-1,'relay',new Date(start-SLOT_MS).toISOString()),
    DB.prepare('CREATE TABLE resident_memory (slot INTEGER PRIMARY KEY REFERENCES ticks(slot), state TEXT NOT NULL)'),
    DB.prepare('INSERT INTO resident_memory VALUES (?,?)').bind(first-1,JSON.stringify({
      ...beginning,slot:first-1,hydration:100,fullness:100,energy:100,ricky:{fullness:100,water:100},life
    }))
  ]);
  const initialGame={resource:'Signal',start:1,scenes:[
    {text:'The new signal arrives.',moves:[['Amplify',1,1],['Let it fade',2,0]]},
    {text:'The crossing hears an echo.',moves:[]}, {text:'The signal faded.',moves:[]}
  ]};
  const revisedGame={...initialGame,scenes:[
    {text:'Compare the crossing’s two signals.',moves:[['Amplify',1,1],['Let it fade',2,0],['Send a test pulse',3,-1]]},
    ...initialGame.scenes.slice(1),{text:'Now the crossing has a baseline.',moves:[]}
  ]};
  let now=start, calls=0;
  t.mock.method(Date,'now',()=>now);
  const env={DB,LIFE_MODE:'self-directed',AI_MODE:'cloudflare',AI_ACCOUNT_POLICY:'dedicated-free-ledger-only',
    AI:{run:async (model,request)=>{
      calls++;
      const content=request.messages[0].content;
      if (calls===1) {
        assert.match(model,/vision-instruct$/);
        assert.equal(content[1].image_url.url,'data:image/png;base64,iVBORw0KGgo=');
      }
      const context=JSON.parse(typeof content==='string' ? content : content[0].text.split('\n')[0]);
      if (calls===1) {
        assert.ok(context.practice.studied.some(([at])=>at===gameLesson));
        assert.ok(context.practice.work.some(([,kind])=>kind==='art'));
      }
      return {response:calls>1 ? {want:'Leave it a while.',why:'I want to see what I remember later.',steps:[]} : {
        want:'Make a game where choices can amplify themselves.',why:'I want to make feedback something a player can use.',
        steps:[{tool:'prototype',doing:'Testing an amplifying loop',subject:'Signal at the crossing',study:gameLesson,rule:'feedback',game:initialGame},
          {tool:'prototype',doing:'Adding a comparison to the loop',subject:'Signal at the crossing',game:revisedGame}]
      }};
    }}};
  for (let i=0;i<24;i++) {
    now=start+i*SLOT_MS;
    await advanceWorld(env,now);
    if ((await DB.prepare("SELECT COUNT(*) AS n FROM rocky_workshop WHERE topic='Signal at the crossing'").first('n').catch(()=>0))===2) break;
  }
  const fetchWorld=path=>worker.fetch(new Request('https://local.test'+path),env);
  const snapshot=await (await fetchWorld('/api/snapshot')).json();
  assert.equal(snapshot.resident.life.direction.next,undefined,'both authored prototype steps were completed');
  const art=await DB.prepare('SELECT id,slot,motif,strokes,source_url FROM drawings WHERE slot BETWEEN ? AND ? ORDER BY slot').bind(first,first+1).all();
  assert.equal(art.results.length,2);
  const [original,revision]=art.results;
  assert.match(original.motif,/^painting-pointillism-1$/);
  assert.equal(revision.motif,'painting-pointillism-2~'+first);
  assert.equal(revision.source_url,artSource);
  assert.notDeepEqual(JSON.parse(original.strokes),JSON.parse(revision.strokes));
  const exhibit=snapshot.resident.life.fieldBuilds.find(item=>item.kind==='exhibit');
  assert.equal(exhibit?.artId,revision.id);
  const picture=await fetchWorld('/media/drawings/'+revision.id+'.png');
  assert.equal(picture.headers.get('Content-Type'),'image/png');
  const games=(await DB.prepare('SELECT slot,game FROM rocky_workshop_designs ORDER BY slot').all()).results;
  assert.equal(games.length,2);
  const [firstGame,secondGame]=games.map(item=>JSON.parse(item.game));
  assert.ok(validGame(firstGame) && validGame(secondGame));
  assert.notEqual(gameShape(firstGame),gameShape(secondGame));
  assert.equal(secondGame.lineage.parent,games[0].slot);
  assert.equal(secondGame.lineage.source.url,gameSource);
  assert.ok(secondGame.scenes[0].moves.some(([label])=>label==='Send a test pulse'));
  const page=await fetchWorld('/media/workshop/'+games[1].slot+'.html');
  assert.match(await page.text(),/Play the earlier version/);
});

test('Rocky pursues a practical goal from weather and Ricky’s route without a planner', async () => {
  resetProfileCache();
  const DB=databases.FIELDWORK;
  const start=Date.parse('2026-12-14T10:00:00Z')/SLOT_MS;
  const life=lifeState(null,start-1);
  life.weather={samples:[],notices:[{kind:'rain',at:start-1,topic:'Rain',area:'science',observation:'It rained on the way home.'}]};
  life.dog={stops:[{location:'garden',mode:'sniff'}]};
  await DB.batch([
    DB.prepare('INSERT INTO ticks VALUES (?,?,?)').bind(start-1,'home',new Date((start-1)*SLOT_MS).toISOString()),
    DB.prepare('CREATE TABLE resident_memory (slot INTEGER PRIMARY KEY REFERENCES ticks(slot), state TEXT NOT NULL)'),
    DB.prepare('INSERT INTO resident_memory VALUES (?,?)').bind(start-1,JSON.stringify({
      ...beginning,slot:start-1,hydration:52,fullness:100,energy:100,ricky:{fullness:100,water:100},life
    }))
  ]);
  const env={DB,LIFE_MODE:'self-directed',AI_MODE:'off'};
  let completed;
  for (let slot=start;slot<start+20;slot++) {
    assert.equal(await advanceWorld(env,slot*SLOT_MS),true);
    const {resident}=await (await worker.fetch(new Request('https://local.test/api/snapshot'),env)).json();
    if (resident.life.fieldwork && !resident.life.fieldwork.active) {
      completed=resident;
      break;
    }
  }
  const project=completed?.life.fieldwork;
  assert.ok(project,'a goal survives multiple unattended visits');
  assert.match(project.want,/Find a dry place/);
  assert.equal(project.results[0].found,false);
  assert.ok(completed.life.fieldBuilds.some(item=>item.kind==='shelter'));
  assert.match(project.results[1].text,/I put a shelter/);
  assert.equal(project.results.at(-1).found,true);
  assert.ok(project.results.at(-1).at>project.results[1].at);
  const locations=await DB.prepare('SELECT COUNT(DISTINCT location) AS n FROM ticks WHERE slot>=?').bind(start).first('n');
  assert.ok(locations>=2,'he leaves the same spot while following the goal and caring for himself');
  const latest=await DB.prepare('SELECT MAX(slot) AS slot FROM activity').first('slot');
  for (let slot=latest+1;slot<start+144;slot++) await advanceWorld(env,slot*SLOT_MS);
  const activity=await DB.prepare('SELECT COUNT(DISTINCT t.location) AS places, COUNT(*) AS visits, SUM(a.sentence LIKE ?) AS idle FROM activity a JOIN ticks t USING(slot) WHERE a.slot>=?')
    .bind('Taking a moment%',start).first();
  assert.equal(activity.visits,144);
  assert.ok(activity.places>=6,'he seeks different places across a day without model calls');
  assert.ok(activity.idle<12,'short gaps do not become his main activity');
  const saved=JSON.parse(await DB.prepare('SELECT state FROM resident_memory ORDER BY slot DESC LIMIT 1').first('state'));
  assert.ok(saved.life.fieldNotes.length>=3);
  assert.ok(new Set(saved.life.fieldNotes.map(note=>note.criterion)).size>=2);
});

test('a continued direction remembers a survey, acts on a matching condition, and skips the other branch', async t => {
  resetProfileCache();
  const raw=databases.CONTINUITY;
  const DB={...withDatabaseClock(raw,'2026-12-14 12:00:00'),batch:raw.batch.bind(raw)};
  const start=Date.parse('2026-12-14T12:00:00Z')/SLOT_MS;
  let now=start*SLOT_MS;
  t.mock.method(Date,'now',()=>now);
  const life=lifeState(null,start-1);
  life.direction=readDirection({want:'Make the lake walk easier to stay on.',why:'I want a dry stop nearby.',steps:[
    {tool:'survey',doing:'Looking for a dry stop',place:'lake',criterion:'cover'},
    {tool:'place',doing:'Adding cover if the approach is bare',place:'lake',object:'shelter',when:'missing'},
    {tool:'place',doing:'Adding a second shelter if there was already one',place:'lake',object:'shelter',when:'found'}
  ]},start-1);
  await DB.batch([
    DB.prepare('INSERT INTO ticks VALUES (?,?,?)').bind(start-1,'relay',new Date((start-1)*SLOT_MS).toISOString()),
    DB.prepare('CREATE TABLE resident_memory (slot INTEGER PRIMARY KEY REFERENCES ticks(slot), state TEXT NOT NULL)'),
    DB.prepare('INSERT INTO resident_memory VALUES (?,?)').bind(start-1,JSON.stringify({
      ...beginning,slot:start-1,hydration:100,fullness:100,energy:100,ricky:{fullness:100,water:100},life
    }))
  ]);
  let calls=0;
  const env={DB,LIFE_MODE:'self-directed',AI_MODE:'cloudflare',AI_ACCOUNT_POLICY:'dedicated-free-ledger-only',
    AI:{run:async (_,request)=>{
      calls++;
      const context=JSON.parse(request.messages[0].content);
      assert.ok(context.last.results.some(result=>/couldn’t find a shelter/.test(result)));
      assert.ok(context.last.results.some(result=>/left this step alone/.test(result)));
      return {response:{resume:true,want:'Make the lake walk easier to stay on.',why:'I want to see whether the stop is usable now.',
        review:'I found the approach bare and put cover there.',steps:[{tool:'survey',doing:'Checking the approach again',place:'lake',criterion:'cover'}]}};
    }}};
  for (let slot=start;slot<start+4;slot++) {
    now=slot*SLOT_MS;
    assert.equal(await advanceWorld(env,now),true);
  }
  const state=JSON.parse(await DB.prepare('SELECT state FROM resident_memory ORDER BY slot DESC LIMIT 1').first('state'));
  assert.equal(calls,1);
  assert.equal(state.life.direction.started,start-1);
  assert.equal(state.life.fieldBuilds.filter(item=>item.kind==='shelter').length,1);
  assert.deepEqual(state.life.direction.results.filter(result=>result.survey).map(result=>result.survey.found),[false,true]);
  assert.match(state.experience.outcome,/I found a shelter/);
});

test('Rocky can excavate and fill land without a Wishlist decision', () => {
  const slot = 2994480;
  const life = lifeState(null,slot-1);
  life.direction = readDirection({want:'Make a shallow hollow.',why:'I want to see the slope at a different level.',steps:[
    {tool:'excavate',doing:'Dig out the hollow',x:23.4,z:18.1,radius:2,depth:1.2},
    {tool:'remove',doing:'Fill the hollow back in',id:'last'}
  ]},slot-1);
  const before = {...beginning,slot:slot-1,location:'relay',energy:100,fullness:100,hydration:100,life};
  const dig = planResident(before,slot,{autonomous:true,selfDirected:true});
  assert.equal(dig.free.fieldBuild.kind,'excavation');
  remember(dig,null,null);
  liveVisit(dig,null);
  const saved = JSON.parse(JSON.stringify(dig.state));
  const [hollow] = saved.life.fieldBuilds;
  assert.deepEqual(hollow.point,[23.4,18.1]);
  assert.equal(excavationDepth(hollow,23.4,18.1),1.2);
  assert.equal(excavationDepth(hollow,26,18.1),0);
  saved.life.direction.steps.shift();
  const fill = planResident(saved,slot+1,{autonomous:true,selfDirected:true});
  assert.equal(fill.free.fieldBuild.remove,true);
  remember(fill,null,null);
  liveVisit(fill,null);
  assert.deepEqual(fill.state.life.fieldBuilds,[]);
});
