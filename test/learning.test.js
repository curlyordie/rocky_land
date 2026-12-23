import { composeChat } from '../worker/life.js';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import { Miniflare } from 'miniflare';
import worker from '../worker/index.js';
import { chooseCuriosity, extractLesson, fadedTopics, growFromLesson, learningPolicy, learnSpot, validLesson } from '../worker/learning-core.js';
import { ensureLearning, learningProfile, learningSession, reserveLesson } from '../worker/learning.js';
import { runTick, SLOT_MS } from '../worker/simulation.js';
import { neuronsFor } from '../worker/ai.js';
import { chooseFreeLife, lifeState, learnWeight } from '../worker/life.js';
import { beginning } from '../worker/resident.js';
import { rockyStatus } from '../src/status.js';

const names = ['DAY', 'AI', 'SHARE', 'HISTORY', 'CAFE', 'GROQ', 'STALE'];
const runtime = new Miniflare({
  cf: false, enableDevRegistry: false, telemetry: { enabled: false },
  workers: [{ config: { name: 'learning-tests', compatibilityDate: '2025-11-01',
    manifest: { mainModule: 'index.js', modules: { 'index.js': { type: 'esm', contents: 'export default {fetch(){return new Response()}}' } } },
    env: Object.fromEntries(names.map(name => [name, { type: 'd1', id: name }])) } }]
});
const db = {};
before(async () => {
  const files = (await readdir(new URL('../migrations/', import.meta.url))).filter(file => file.endsWith('.sql')).sort();
  const migrations = await Promise.all(files.map(file => readFile(new URL('../migrations/' + file, import.meta.url), 'utf8')));
  for (const name of names) {
    db[name] = await runtime.getD1Database(name);
    const sql = migrations.filter((_, i) => name !== 'HISTORY' || !files[i].endsWith('_learning.sql'))
      .join('\n').split(';').filter(item => item.trim());
    await db[name].batch(sql.map(item => db[name].prepare(item)));
  }
});
after(() => runtime.dispose());
const clocked = (database, time) => ({ prepare: sql => database.prepare(sql.replaceAll("'now'", `'${time}'`)), batch: database.batch.bind(database) });

// A tiny offline Wikipedia: every page has a two-sentence intro and a few "more like this" neighbours.
function fakeWiki() {
  const calls = [];
  const json = body => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  const request = async url => {
    const params = new URL(url).searchParams;
    calls.push(url);
    if (!url.startsWith('https://en.wikipedia.org/w/api.php')) return new Response('nope', { status: 404 });
    const titles = params.get('titles');
    if (titles && params.get('exintro')) return json({ query: { pages: [{ title: titles, description: 'a thing',
      pageimage:'Example study.jpg', extract: `${titles} is a real thing people have studied for a long time. It works because of a handful of surprisingly simple rules. Later sentences go further.` }] } });
    const search = params.get('srsearch') ?? '';
    if (search.startsWith('morelike:')) {
      const base = search.slice(9);
      return json({ query: { search: [{ title: 'List of things' }, { title: base + ' in culture' }, { title: base + ' (science)' }, { title: 'History of ' + base }] } });
    }
    if (search) return json({ query: { search: [{ title: search }] } });
    return json({ query: { pages: [] } });
  };
  return { request, calls };
}

test('curiosity is his own: follow-ups, branches, interests, his day, hobbies, Ricky and tangents all happen, and nothing repeats back to back', () => {
  const open = [{ id: 1, topic: 'Tide', label: 'tides', area: 'science', question: 'Why are there two tides a day?' }];
  const counts = {};
  for (let slot = 1000; slot < 1600; slot++) {
    const pick = chooseCuriosity({ slot, open: slot % 2 ? open : [], recent: ['Moss', 'moss'], lastAction: slot % 3 ? 'row' : 'walkDog',
      hobbies: ['stargazing'], interests: [{ id: 'nature', label: 'the natural world', score: 9 }], branches: [{ title: 'Lunar tide', from: 'Tide', fromLabel: 'tides', area: 'science' }],
      traits: { independence: 50 } });
    counts[pick.kind] = (counts[pick.kind] ?? 0) + 1;
    assert.ok(pick.question.endsWith('?'), pick.question);
    assert.ok(pick.title && pick.label && pick.reason);
    if (pick.kind !== 'followup') assert.notEqual(pick.title, 'Moss', 'a topic he just learned is not picked again straight away');
    assert.ok(['university', 'home', 'relay', 'lookout'].includes(learnSpot(pick, slot)));
  }
  for (const kind of ['followup', 'branch', 'interest', 'experience', 'ricky', 'hobby', 'tangent']) assert.ok(counts[kind] > 5, `${kind}: ${JSON.stringify(counts)}`);
  assert.ok(counts.followup > counts.tangent, 'open questions pull harder than random tangents');
});

test('a lesson is distilled for free when AI is not used, and AI answers are checked against the page', () => {
  const pick = { kind: 'interest', title: 'Tide', label: 'tides', question: 'Why are there tides?' };
  const source = { extract: 'Tides are the rise and fall of sea levels caused by the Moon (and Sun). They repeat roughly twice a day. A third sentence.', related: ['Tidal force', 'Moon'] };
  const free = extractLesson(pick, source, 5);
  assert.equal(free.summary, 'Tides are the rise and fall of sea levels caused by the Moon. They repeat roughly twice a day.');
  assert.equal(free.ai, false);
  assert.ok(free.next.endsWith('?'));
  assert.equal(free.branch, 'Tidal force');
  const checked = validLesson({ summary: 'The Moon pulls the sea into a bulge, and the Earth turns under it.', confidence: 3, next: 'What about the Sun', branch: 'Made Up Page', reaction: 'Fair.' }, source);
  assert.equal(checked.confidence, 1);
  assert.equal(checked.next, 'What about the Sun?');
  assert.equal(checked.branch, null, 'he can only branch into a lead the page actually gave him');
  assert.equal(validLesson({ summary: 'short', confidence: .5, next: '', branch: '', reaction: '' }, source), null);
});

test('learning deepens topics, turns into interests, nudges traits slowly within bounds, and lets old topics fade', () => {
  const slot = 3000000;
  const life = { traits: { curiosity: 60, creativity: 40, empathy: 40, outdoors: 30, independence: 45 } };
  const pick = { kind: 'branch', title: 'Constellation', label: 'constellations', area: 'science' };
  const first = growFromLesson({ slot, pick, lesson: { confidence: .8 }, topic: null, parent: { name: 'Tide', label: 'tides' }, life });
  assert.equal(first.topic.depth, 1);
  assert.match(first.events[0].text, /Learning about tides led him to constellations/);
  const third = growFromLesson({ slot, pick, lesson: { confidence: .8 }, topic: { ...first.topic, depth: 2, last_slot: slot }, parent: { name: 'Tide', label: 'tides' }, life });
  assert.ok(third.events.some(event => event.text === 'Got into constellations after learning about tides.'));
  let state = life;
  for (let i = 0; i < 30; i++) {
    const grown = growFromLesson({ slot: slot + i, pick: { ...pick, kind: 'tangent' }, lesson: { confidence: .5 }, life: state });
    state = { traits: grown.traits, learnNudges: grown.nudges };
  }
  assert.ok(state.traits.curiosity <= 60 + learningPolicy.traitDailyCap + 1e-9, 'a day of learning moves a trait by at most the daily cap');
  assert.ok(state.traits.curiosity > 60);
  const tomorrow = growFromLesson({ slot: slot + 144, pick, lesson: { confidence: .5 }, life: state });
  assert.ok(tomorrow.traits.curiosity > state.traits.curiosity, 'the cap resets the next day');
  const ceiling = growFromLesson({ slot, pick, lesson: { confidence: .5 }, life: { traits: { ...life.traits, curiosity: 92 } } });
  assert.equal(ceiling.traits.curiosity, 92);
  const faded = fadedTopics([{ slug: 'Old', name: 'Old', label: 'old stuff', depth: 3, strength: 2, status: 'active', last_slot: slot - 144 * 30 },
    { slug: 'New', name: 'New', depth: 3, strength: 2, status: 'active', last_slot: slot - 10 }], slot);
  assert.deepEqual(faded.map(item => item.slug), ['Old']);
  assert.equal(faded[0].event.text, 'Drifted away from old stuff.');
});

test('learning is a frequent part of his free time, never two sessions within half an hour', () => {
  const base = { ...beginning, slot: 200000, energy: 85, hydration: 90, fullness: 85 };
  let learned = 0;
  for (let slot = 200000; slot < 200400; slot++) {
    const life = lifeState({ ...base, slot: slot - 1 }, slot);
    if (chooseFreeLife({ ...base, slot, life }, null)?.learn) learned++;
  }
  assert.ok(learned / 400 > 0.15, `learning share of free time ${learned / 400}`);
  const life = lifeState({ ...base, slot: 199999 }, 200000);
  assert.equal(learnWeight({ ...life, lastLearn: 199999 }, 200000), 0);
});

test('learning has its own small slice of the AI budget and never eats into visitor chat', async () => {
  const DB = clocked(db.SHARE, '2026-12-08 12:00:00');
  const day = '2026-12-08';
  let granted = 0;
  for (let i = 0; i < 40; i++) if (await reserveLesson(DB, 'learn-' + i, day)) {
    granted++;
    await db.SHARE.prepare("UPDATE chat_usage SET status = 'complete' WHERE request_id = ?").bind('learn-' + i).run();
  }
  assert.equal(granted, learningPolicy.dailyCalls, 'capped by the daily call count');
  const DB2 = clocked(db.SHARE, '2026-12-09 12:00:00');
  await db.SHARE.prepare("INSERT INTO chat_usage (request_id, utc_day, visitor, reserved, status) VALUES ('v1', '2026-12-09', 'someone', 4980, 'complete')").run();
  assert.equal(await reserveLesson(DB2, 'learn-x', '2026-12-09'), false, 'stops while the day total is near the floor that protects chat');
});

test('the Learning API shows older takeaways and recovers a lesson saved only in the world visit', async t => {
  const DB = db.HISTORY;
  const start = Date.parse('2026-12-08T04:00:00Z');
  const slot = start / SLOT_MS;
  const tick = (at, kind) => [
    DB.prepare('INSERT INTO ticks VALUES (?, ?, ?)').bind(at, 'relay', new Date(at * SLOT_MS).toISOString()),
    DB.prepare('INSERT INTO activity VALUES (?, ?, ?)').bind(at, kind, 'A saved visit.')
  ];
  const researchUrl = 'https://en.wikipedia.org/wiki/Theremin';
  const sharedView = 'Most of history is somebody’s ordinary Tuesday that happened to get written down.';
  const thoughtAt = at => DB.prepare('INSERT INTO resident_memory VALUES (?, ?)').bind(at, JSON.stringify({ session: { view: sharedView } }));
  await DB.batch([
    ...tick(slot - 1, 'research'),
    ...tick(slot, 'learn'),
    DB.prepare('INSERT INTO research VALUES (?, ?, ?, ?, ?)').bind(slot, 'Theremin · Wikipedia', 'An instrument played without touching it.', researchUrl, 0),
    DB.prepare('CREATE TABLE resident_memory (slot INTEGER PRIMARY KEY, state TEXT NOT NULL)'),
    DB.prepare('INSERT INTO research VALUES (?, ?, ?, ?, ?)').bind(slot - 1, 'Tide · Wikipedia', 'The Moon’s pull moves the sea.', 'https://en.wikipedia.org/wiki/Tide', 0),
    thoughtAt(slot - 1),
    thoughtAt(slot)
  ]);
  t.mock.method(Date, 'now', () => start + 5000);
  const response = await worker.fetch(new Request('https://local.test/api/rocky/learning'), { DB });
  assert.equal(response.status, 200);
  const archived = await response.json();
  assert.equal(archived.now.topic, 'Theremin');
  assert.deepEqual(archived.recent.map(item => item.summary), [
    'An instrument played without touching it.',
    'The Moon’s pull moves the sea.'
  ]);
  assert.equal(archived.recent[0].url, researchUrl);
  assert.equal(archived.recent[0].confidence, undefined);

  const lesson = { at: slot + 1, kind: 'interest', topic: 'tides', title: 'Tide', question: 'Why are there tides?',
    summary: 'The Moon’s pull moves the sea.', url: 'https://en.wikipedia.org/wiki/Tide' };
  const memory = at => DB.prepare('INSERT INTO resident_memory VALUES (?, ?)').bind(at, JSON.stringify({ life: { lesson } }));
  await DB.batch([...tick(slot + 1, 'learn'), memory(slot + 1), ...tick(slot + 2, 'learn'), memory(slot + 2)]);
  const recovered = await learningProfile(DB, start + SLOT_MS + 5000);
  assert.equal(recovered.now, null, 'an earlier lesson is never labeled as the current activity');
  assert.deepEqual(recovered.recent.map(item => item.topic), ['tides', 'Theremin', 'Tide']);
  assert.equal(recovered.recent[0].summary, lesson.summary);

  assert.ok(await ensureLearning(DB));
  await DB.prepare(`INSERT INTO rocky_learnings (slot, topic, kind, question, summary, confidence, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(lesson.at, lesson.topic, lesson.kind, lesson.question, lesson.summary, .7,
    new Date(lesson.at * SLOT_MS).toISOString()).run();
  const merged = await learningProfile(DB, start + 2 * SLOT_MS + 5000);
  assert.deepEqual(merged.recent.map(item => item.topic), ['tides', 'Theremin', 'Tide']);
  assert.equal(merged.recent[0].confidence, .7, 'prefer the full notebook entry for the same visit');
});

test('a day of world ticks fills his notebook: lessons, deeper topics, branches, open questions, growth and the phone API', async t => {
  const { request } = fakeWiki();
  t.mock.method(globalThis, 'fetch', request);
  const DB = db.DAY;
  const env = { DB, AI_MODE: 'mock', RESEARCH_MODE: 'live' };
  const start = Math.floor(Date.parse('2026-12-08T04:00:00Z') / SLOT_MS);
  for (let slot = start; slot < start + 144; slot++) await runTick(env, slot * SLOT_MS + 1000);
  const sessions = await DB.prepare("SELECT COUNT(DISTINCT slot) AS n FROM rocky_learnings WHERE kind <> 'skim'").first('n');
  assert.ok(sessions >= 6, `several learning sessions a day, got ${sessions}`);
  assert.ok(await DB.prepare('SELECT COUNT(*) AS n FROM rocky_learnings WHERE kind = ?').bind('skim').first('n') > 0, 'he skims the lead he wants to follow');
  assert.ok(await DB.prepare('SELECT COUNT(*) AS n FROM rocky_topic_links').first('n') > 0);
  assert.ok(await DB.prepare('SELECT COUNT(*) AS n FROM rocky_questions').first('n') > 0);
  assert.equal(await DB.prepare('SELECT COUNT(*) AS n FROM rocky_learnings WHERE ai = 1').first('n'), 0, 'mock mode never calls AI');
  const activity = await DB.prepare("SELECT sentence FROM activity WHERE sentence LIKE 'Learning about %' LIMIT 1").first('sentence');
  assert.ok(activity, 'learning shows up in his activity');
  const memory = (await DB.prepare("SELECT state FROM resident_memory ORDER BY slot DESC").all()).results.map(row => JSON.parse(row.state));
  const learnt = memory.find(state => state.experience?.learning);
  assert.match(rockyStatus(learnt).label, /^Learning about /);
  assert.ok(memory[0].life.lesson?.summary);
  const chat = composeChat({ ...memory[0], hydration: 90, fullness: 90, energy: 90, ricky: { fullness: 90, water: 90 } }, memory[0].life.lesson.at + 1);
  assert.ok(chat.lines.length >= 3);
  const response = await worker.fetch(new Request('https://local.test/api/rocky/learning'), { DB });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(Object.keys(body).sort(), ['faded', 'growth', 'now', 'questions', 'recent', 'stats', 'topics', 'updatedAt']);
  assert.ok(body.recent.every(item => item.summary));
  assert.ok(body.recent.some(item => item.question));
  assert.ok(body.recent.some(item => item.area && item.areaLabel && item.reason), 'subject tabs can show the recorded reason');
  assert.ok(body.topics.length && body.topics.every(topic => topic.depth >= 1));
  assert.ok(body.stats.lessons >= sessions);
  assert.equal(body.stats.share, learningPolicy.shareNeurons);
});

test('with live AI a lesson is one small call on the shared ledger, settled to what it cost', async t => {
  const now = Date.parse('2026-12-08T12:00:05Z');
  t.mock.method(Date, 'now', () => now);
  const { request } = fakeWiki();
  t.mock.method(globalThis, 'fetch', request);
  const raw = db.AI;
  const DB = clocked(raw, '2026-12-08 12:00:05');
  let lessonCalls = 0;
  const AI = { run: async (_, body) => {
    const prompt = JSON.parse(body.messages[0].content);
    if (prompt.question) {
      lessonCalls++;
      assert.ok(new TextEncoder().encode(body.messages[0].content).length <= learningPolicy.maxPromptBytes);
      assert.equal(body.max_tokens, learningPolicy.maxTokens);
      return { response: { summary: 'It turns out the whole thing rests on a couple of simple rules.', confidence: .8, next: 'Who worked that out?', branch: prompt.leads[0] ?? '', reaction: 'Huh.' },
        usage: { prompt_tokens: 260, completion_tokens: 60 } };
    }
    return { response: { thought: 'Fine.', impulse: 'garden' }, usage: { prompt_tokens: 200, completion_tokens: 20 } };
  } };
  const env = { DB, AI, AI_MODE: 'cloudflare', AI_ACCOUNT_POLICY: 'dedicated-free-ledger-only', RESEARCH_MODE: 'live' };
  assert.equal(await runTick(env, Math.floor(now / SLOT_MS) * SLOT_MS), true);
  assert.equal(lessonCalls, 1, 'this visit is a learning session');
  const row = await raw.prepare("SELECT status, reserved FROM chat_usage WHERE visitor = 'rocky:learning'").first();
  assert.equal(row.status, 'complete');
  assert.equal(row.reserved, neuronsFor({ prompt_tokens: 260, completion_tokens: 60 }));
  const lesson = await raw.prepare("SELECT ai, summary, confidence FROM rocky_learnings WHERE kind <> 'skim'").first();
  assert.equal(lesson.ai, 1);
  assert.equal(lesson.confidence, .8);
  assert.equal(await raw.prepare('SELECT COUNT(*) AS n FROM ai_usage').first('n'), 0, 'no separate reflection call on a learning visit');
  const profile = await learningProfile(DB, now);
  assert.equal(profile.stats.aiToday, 1);
});

test('an overdue question and unread cover note compete with repeated outings',()=>{
  const slot=60000;
  const life=lifeState(null,slot);
  life.lastLearn=slot-9;
  assert.ok(learnWeight(life,slot+18)>learnWeight(life,slot));
  assert.equal(learnWeight({...life,lastLearn:slot-1},slot),0);
  const picked=new Set();
  for(let offset=0;offset<180;offset++) {
    const state={...beginning,slot:slot+offset,life:{...life,free:['walkDog','quiet','lookout'],
      wishlist:{active:null,sketches:[],archive:[]}}};
    picked.add(chooseFreeLife(state)?.action);
  }
  assert.ok(picked.has('wishDesk'));
  assert.ok(picked.has('study'));
  assert.ok(picked.has('walkDog'),'a walk is still a choice');
});


test('a café visit saves related excerpts and compares them on one budgeted call', async t => {
  const now = Date.parse('2026-12-08T12:00:05Z');
  const slot = Math.floor(now / SLOT_MS);
  t.mock.method(Date, 'now', () => now);
  const raw = db.CAFE;
  const DB = clocked(raw, '2026-12-08 12:00:05');
  const wiki = fakeWiki();
  const request = async (url,options) => url.startsWith('https://www.youtube.com/feeds/')
    ? new Response('<entry><yt:videoId>abcdefghijk</yt:videoId><title>Why the tide changes</title>' +
      '<media:description>The tide rises and falls across the day. This video compares observations at two different harbours.</media:description></entry>',
      {headers:{'content-type':'application/atom+xml'}})
    : wiki.request(url,options);
  let calls = 0;
  const AI = {run: async (_, body) => {
    calls++;
    const prompt = JSON.parse(body.messages[0].content);
    assert.equal(prompt.sources.length, 3);
    assert.ok(prompt.sources[2][1].includes('Tide in culture'));
    assert.ok(new TextEncoder().encode(body.messages[0].content).length <= learningPolicy.maxPromptBytes);
    return {response:{summary:'The two pages look at different sides of the same question.',confidence:.7,reaction:'I’d start with the mechanism.'},
      usage:{prompt_tokens:260,completion_tokens:60}};
  }};
  const pick={kind:'interest',title:'Tide',label:'tides',area:'science',question:'Why are there tides?'};
  const session = await learningSession({DB,AI, AI_MODE:'cloudflare', AI_ACCOUNT_POLICY:'dedicated-free-ledger-only', RESEARCH_MODE:'live'},
    {slot,plan:{location:'relay'},learning:{pick,inputs:{topics:[]}},life:lifeState(null,slot),request});
  await DB.batch(session.statements);
  assert.equal(calls,1);
  assert.equal(session.lesson.ai,true);
  const profile=await learningProfile(DB,now);
  const note=profile.recent.find(item=>item.kind==='interest');
  assert.deepEqual(note.sources.map(page=>page.title),['Tide','Why the tide changes','Tide in culture']);
  assert.ok(note.sources.every(page=>page.excerpt && page.url));
  assert.ok(profile.recent.some(item=>item.kind==='skim'));
});

test('café research uses Groq first and falls back to Cloudflare on errors or the daily cap', async t => {
  const now = Date.parse('2026-12-09T12:00:05Z');
  const slot = Math.floor(now / SLOT_MS);
  t.mock.method(Date, 'now', () => now);
  const DB = clocked(db.GROQ, '2026-12-09 12:00:05');
  const wiki = fakeWiki();
  let groqCalls = 0;
  let fallbackCalls = 0;
  const result = summary => ({summary, confidence:.8, next:'What happens at neap tide?', branch:'', reaction:'That explains the difference.'});
  const request = async (url, options) => {
    if (url !== 'https://api.groq.com/openai/v1/chat/completions') return wiki.request(url);
    groqCalls++;
    assert.equal(options.headers.Authorization, 'Bearer test-secret');
    assert.equal(options.redirect, 'manual'); // Workers rejects redirect: 'error'
    if (groqCalls===2) return new Response(null,{status:429});
    return Response.json({choices:[{message:{content:JSON.stringify(result('Groq compared the sources on tides.'))}}]});
  };
  const AI = {run:async ()=>{ fallbackCalls++; return {response:result('Cloudflare compared the sources on tides.')}; }};
  const visit = (offset,location='relay') => learningSession(
    {DB,AI,GROQ_API_KEY:'test-secret',AI_MODE:'cloudflare',AI_ACCOUNT_POLICY:'dedicated-free-ledger-only',RESEARCH_MODE:'live'},
    {slot:slot+offset,request,plan:{location},life:lifeState(null,slot),learning:{inputs:{topics:[]},
      pick:{kind:'interest',title:'Tide',label:'tides',area:'science',question:'Why are there tides?'}}}
  );
  assert.match((await visit(0)).lesson.summary,/^Groq/);
  assert.equal(fallbackCalls,0);
  assert.match((await visit(1)).lesson.summary,/^Cloudflare/);
  assert.equal(groqCalls,2);
  assert.match((await visit(3,'university')).lesson.summary,/^Cloudflare/);
  assert.equal(groqCalls,2);
  await DB.prepare("UPDATE research_budget SET used=12 WHERE provider='groq-learning'").run();
  assert.match((await visit(2)).lesson.summary,/^Cloudflare/);
  assert.equal(groqCalls,2);
});

test('an old notebook gets a new sourced lesson before the direction planner responds', async t => {
  const now=Date.parse('2026-12-14T12:00:00Z');
  const slot=now/SLOT_MS;
  const prior=Date.parse('2026-12-11T12:00:00Z')/SLOT_MS;
  t.mock.method(Date,'now',()=>now);
  t.mock.method(globalThis,'fetch',fakeWiki().request);
  const DB=clocked(db.STALE,'2026-12-14 12:00:00');
  const life=lifeState(null,slot-1);
  life.lesson={at:prior,title:'Tide',topic:'tides',area:'science',summary:'I read about tides.',url:'https://en.wikipedia.org/wiki/Tide'};
  await DB.batch([
    DB.prepare('INSERT INTO ticks VALUES (?,?,?)').bind(slot-1,'relay',new Date(now-SLOT_MS).toISOString()),
    DB.prepare('CREATE TABLE IF NOT EXISTS resident_memory (slot INTEGER PRIMARY KEY REFERENCES ticks(slot), state TEXT NOT NULL)'),
    DB.prepare('INSERT INTO resident_memory VALUES (?,?)').bind(slot-1,JSON.stringify({
      ...beginning,slot:slot-1,hydration:100,fullness:100,energy:100,ricky:{fullness:100,water:100},life
    }))
  ]);
  let notebookDuringPlanning;
  const env={DB,LIFE_MODE:'self-directed',RESEARCH_MODE:'live',AI_MODE:'cloudflare',AI_ACCOUNT_POLICY:'dedicated-free-ledger-only',
    AI:{run:async ()=>{
      notebookDuringPlanning=await DB.prepare('SELECT slot,url,ai FROM rocky_learnings WHERE slot=? AND url IS NOT NULL').bind(slot).first();
      throw new Error('Planner unavailable');
    }}};
  assert.equal(await runTick(env,now),true);
  assert.equal(notebookDuringPlanning?.slot,slot);
  assert.match(notebookDuringPlanning.url,/^https:\/\/en.wikipedia.org/);
  assert.equal(notebookDuringPlanning.ai,0);
  const notebook=await learningProfile(DB,now);
  assert.ok(notebook.recent.some(lesson=>lesson.slot===slot && lesson.url &&
    lesson.reference==='https://commons.wikimedia.org/wiki/File:Example_study.jpg'));
});
