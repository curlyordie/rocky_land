import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import { Miniflare } from 'miniflare';
import worker from '../worker/index.js';
import { buildMessages, reserveChat } from '../worker/chat.js';
import { areasFor, loadGuidance, publicGuidance, recordGuidance, settleGuidance, steerGate, steerIntent, steerIntents } from '../worker/guidance.js';
import { pickTopic, studyVisit } from '../worker/research.js';
import { affinity, interestProfile, noteLearning, resetProfileCache } from '../worker/interests.js';
import { chooseTopic } from '../worker/topics.js';
import { operator } from '../worker/operator.js';
import { resetWebSearch } from '../worker/websearch.js';

const names = ['A', 'B', 'C', 'D', 'E'];
const runtime = new Miniflare({
  cf: false, enableDevRegistry: false, telemetry: { enabled: false },
  workers: [{ config: { name: 'guidance-tests', compatibilityDate: '2025-11-01',
    manifest: { mainModule: 'index.js', modules: { 'index.js': { type: 'esm', contents: 'export default {fetch(){return new Response()}}' } } },
    env: Object.fromEntries(names.map(name => [name, { type: 'd1', id: name }])) } }]
});
const db = {};
before(async () => {
  const files = (await readdir(new URL('../migrations/', import.meta.url))).filter(file => file.endsWith('.sql')).sort();
  const sql = (await Promise.all(files.map(file => readFile(new URL('../migrations/' + file, import.meta.url), 'utf8')))).join('\n').split(';').filter(item => item.trim());
  for (const name of names) {
    db[name] = await runtime.getD1Database(name);
    await db[name].batch(sql.map(item => db[name].prepare(item)));
  }
});
after(() => runtime.dispose());

test('steering phrases are understood, ordinary questions are not', () => {
  const read = text => steerIntent(text);
  assert.deepEqual(read("Stop researching football because it's boring"), { kind: 'avoid', topic: 'football', reason: "it's boring" });
  assert.deepEqual(read("You shouldn't be researching celebrity gossip because it's a waste of time"), { kind: 'avoid', topic: 'celebrity gossip', reason: "it's a waste of time" });
  assert.equal(read('No more football, it is boring').kind, 'avoid');
  assert.equal(read('Enough about volcanoes').topic, 'volcanoes');
  assert.deepEqual(read('Research quantum computing next'), { kind: 'suggest', topic: 'quantum computing', reason: '' });
  assert.deepEqual(read("You should look into octopus intelligence because it's wild"), { kind: 'suggest', topic: 'octopus intelligence', reason: "it's wild" });
  assert.equal(read("Why don't you read about the history of Dubai?").kind, 'suggest');
  assert.equal(read('Next time look into medieval castles').topic, 'medieval castles');
  for (const text of ['What are you researching?', 'Did you research Scotland?', "Don't read too much into it", "What's the capital of France?", 'stop that']) assert.equal(read(text), null, text);
  assert.equal(steerGate('How tall is Everest?'), false);
  assert.equal(steerGate('Enough about volcanoes'), true);
  assert.equal(steerIntent('Stop researching sexual content because I said so'), null, 'unsafe topics are never saved');
  const both = steerIntents('Stop researching cats since they make me sneeze and I want you to learn about dogs instead');
  assert.deepEqual(both.map(item => item.kind + ':' + item.topic), ['avoid:cats', 'suggest:dogs']);
});

test('chat prompt: system rules, recent turns, then the question last, within the policy limit', () => {
  const turns = [{ role: 'user', content: 'Who manages Reading F.C.?' }, { role: 'assistant', content: 'Not sure, no.' }];
  const web = { results: [{ host: 'en.wikipedia.org', title: 'Reading F.C.', snippet: 'Reading Football Club is a professional football club in Reading, Berkshire, England. '.repeat(3) }] };
  const info = { place: 'Moss Café', resident: { disposition: 'curious', interests: [], experience: { activity: 'reading' } }, hints: { hobbies: ['stargazing'], likes: ['science'] },
    recalled: { source: 'Aperture · Wikipedia', observation: 'Aperture is the opening of a lens. '.repeat(10) } };
  const messages = buildMessages({ question: 'And how old is the club?', turns, info, web, steer: false, plan: { self: false, note: false, steering: null } });
  assert.equal(messages[0].role, 'system');
  assert.deepEqual(messages.slice(1).map(item => item.role), ['user', 'assistant', 'user']);
  assert.equal(messages.at(-1).content, 'And how old is the club?');
  assert.match(messages[0].content, /en\.wikipedia\.org/);
  assert.doesNotMatch(messages[0].content, /Aperture|stargazing|Moss Café/, 'research, hobbies and place stay out unless relevant');
  const full = buildMessages({ question: 'Rocky, what are you reading lately?', turns, info, web: { results: [] }, steer: false, plan: { self: true, note: true, steering: { suggestions: [], avoiding: [] } } });
  assert.match(full[0].content, /Aperture/);
  assert.match(full[0].content, /Hobbies: stargazing/);
  assert.doesNotMatch(full[0].content, /steer clear of|look into “/, 'ordinary reading questions do not get steering instructions');
  const directed = buildMessages({ question: "Stop researching football because it's boring", turns: [], info, web: { results: [] },
    steer: [{ kind: 'avoid', topic: 'football', reason: "it's boring" }], plan: { self: false, note: false, steering: null } });
  assert.match(directed[0].content, /steer clear of “football”/);
  assert.doesNotMatch(directed[0].content, /set steer\.kind/);
  const bytes = list => list.reduce((sum, item) => sum + Buffer.byteLength(item.content), 0);
  assert.ok(bytes(full) <= operator.maxPromptBytes);
  const crowded = buildMessages({ question: 'x'.repeat(400), turns: Array.from({ length: 6 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'y'.repeat(220) })), info,
    web: { results: [web.results[0], web.results[0], web.results[0]].map(item => ({ ...item, snippet: 'z'.repeat(300) })) }, steer: false, plan: { self: true, note: true, steering: { suggestions: [], avoiding: [] } } });
  assert.ok(bytes(crowded) <= operator.maxPromptBytes, 'trimmed to fit: ' + bytes(crowded));
  assert.equal(crowded.at(-1).content, 'x'.repeat(400), 'the question is never trimmed');
});

const ask = (env, message, extra = {}) => worker.fetch(new Request('https://local.test/api/chat', {
  method: 'POST', headers: { 'content-type': 'application/json', 'CF-Connecting-IP': extra.ip ?? '1.1.1.1' },
  body: JSON.stringify({ message, ...extra.body }) }), {LIFE_MODE:'legacy',...env}).then(response => response.json());
const liveEnv = (DB, AI) => ({ DB, AI, AI_MODE: 'cloudflare', AI_ACCOUNT_POLICY: 'dedicated-free-ledger-only' });

test('live chat sends history, answers the question, and saves a steer the model reports', async () => {
  resetWebSearch();
  const seen = [];
  const AI = { run: async (_, request) => {
    seen.push(request);
    const text = request.messages.at(-1).content.includes('football')
      ? 'Fair, football is mostly shouting. Off the list, because you said it bores you.'
      : 'Roughly four million, because that is the last count I trust.';
    return { response: text, usage: { prompt_tokens: 400, completion_tokens: 40 } };
  } };
  const env = liveEnv(db.A, AI);
  const first = await ask(env, 'Do you know the population of Scotland?', { body: { history: [{ role: 'visitor', text: 'Hi' }, { role: 'rocky', text: 'Alright.' }] } });
  assert.equal(first.mode, 'live');
  assert.match(first.reply, /because/);
  assert.deepEqual(seen[0].messages.map(item => item.role), ['system', 'user', 'assistant', 'user']);
  assert.equal(seen[0].messages.at(-1).content, 'Do you know the population of Scotland?');
  assert.equal(seen[0].response_format, undefined, 'ordinary replies are plain text, not JSON');
  await new Promise(resolve => setTimeout(resolve, 10));
  const steer = await ask(env, "Stop researching football because it's boring", { ip: '2.2.2.2' });
  assert.equal(steer.mode, 'live');
  assert.deepEqual(steer.steering, [{ kind: 'avoid', topic: 'football', reason: "it's boring", status: 'saved' }]);
  assert.equal(seen[1].response_format, undefined, 'steering uses the classifier, not a JSON schema');
  assert.match(seen[1].messages[0].content, /steer clear of “football”/);
  const rows = (await db.A.prepare('SELECT kind, topic, reason, status, reply FROM research_guidance').all()).results;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, 'avoid');
  assert.match(rows[0].reply, /Off the list/);
});

test('with AI off a steer is still understood and saved, and a repeat updates instead of duplicating', async () => {
  const env = { DB: db.B, AI_MODE: 'off' };
  const one = await ask(env, 'Research quantum computing next');
  assert.equal(one.mode, 'notebook');
  assert.equal(one.steering[0].status, 'saved');
  assert.match(one.reply, /quantum computing/i);
  const two = await ask(env, 'You should look into quantum computing because it is wild', { ip: '3.3.3.3' });
  assert.equal(two.steering[0].status, 'updated');
  assert.equal((await db.B.prepare('SELECT COUNT(*) AS n FROM research_guidance').first('n')), 1);
  assert.equal(await db.B.prepare('SELECT reason FROM research_guidance').first('reason'), 'it is wild');
  const plain = await ask(env, 'What are you researching?', { ip: '4.4.4.4' });
  assert.equal(plain.steering, undefined);
  const both = await ask(env, 'Stop researching cats since they make me sneeze and I want you to learn about dogs instead', { ip: '5.5.5.5' });
  assert.deepEqual(both.steering.map(item => item.kind + ':' + item.topic), ['avoid:cats', 'suggest:dogs']);
  assert.equal((await db.B.prepare('SELECT COUNT(*) AS n FROM research_guidance').first('n')), 3);
});

test('a visitor gets many live chats a day, and a blocked one says why', async () => {
  const policy = { ...operator };
  const clock = time => ({ prepare: sql => db.C.prepare(sql.replaceAll("'now'", `'${time}'`)), batch: db.C.batch.bind(db.C) });
  const first = clock('2026-12-07 12:00:00');
  await first.prepare("INSERT INTO ai_usage (decision_slot, utc_day, reserved, status) VALUES (1,'2026-12-06',1,'complete')").run().catch(() => {});
  const { prepareChatLedger } = await import('../worker/ai.js');
  await prepareChatLedger(first);
  for (let i = 0; i < 12; i++) {
    const later = clock(`2026-12-07 12:${String(i).padStart(2, '0')}:30`);
    assert.equal(await reserveChat(later, 'r' + i, '2026-12-07', 'euan', policy), true, 'message ' + (i + 1));
    await db.C.prepare("UPDATE chat_usage SET status='complete', reserved=40, requested_at=? WHERE request_id = ?").bind(`2026-12-07 12:${String(i).padStart(2, '0')}:30`, 'r' + i).run();
  }
  assert.equal(await reserveChat(clock('2026-12-07 12:11:31'), 'x1', '2026-12-07', 'euan', policy), false, 'too soon after the last one');
  assert.equal(await reserveChat(clock('2026-12-07 12:30:00'), 'x2', '2026-12-07', 'euan', { ...policy, visitorDaily: 12 }), false, 'daily allowance');
  assert.equal(await reserveChat(clock('2026-12-07 12:30:00'), 'x3', '2026-12-07', 'euan', policy), true);
});

test('avoiding a topic filters it from picks and articles, lowers its interest, and lifts when asked for', async () => {
  const DB = db.D;
  await noteLearning(DB, [
    { url: 'https://en.wikipedia.org/wiki/Association_football', title: 'Association football', observation: 'Association football is a team sport played between two teams of players, a league and tournament game.', interest: 'sport' },
    { url: 'https://en.wikipedia.org/wiki/Cricket', title: 'Cricket', observation: 'Cricket is a team sport played with bat and ball between two teams of eleven players at a stadium.', interest: 'sport' }
  ], 'research');
  resetProfileCache();
  const before = (await interestProfile(DB)).interests.find(item => item.id === 'sport').score;
  const saved = await recordGuidance(DB, { kind: 'avoid', topic: 'football', reason: 'it is boring', from: 'abc' });
  assert.equal(saved.status, 'saved');
  assert.deepEqual(areasFor('football').interests, ['sport']);
  resetProfileCache();
  const profile = await interestProfile(DB);
  assert.ok(profile.interests.find(item => item.id === 'sport').score < before, 'interest score is pushed down');
  assert.equal(profile.interests.find(item => item.id === 'sport').sources, 2, 'the penalty is not a source');
  assert.equal(profile.guidance.avoiding[0].topic, 'football');
  assert.equal(profile.guidance.avoiding[0].reason, 'it is boring');
  assert.ok(affinity(profile).sport < 0, 'the area is less likely to be picked next');

  const guidance = await loadGuidance(DB);
  assert.equal(guidance.blocks('Association football'), true);
  assert.equal(guidance.blocks('Footballer of the year'), false, 'a different word is not blocked');
  assert.equal(guidance.blocks('Octopus'), false);
  for (let slot = 0; slot < 60; slot++) assert.notEqual(chooseTopic('sport', slot, [], guidance.blocks).slug, 'Association_football');

  const long = ' is a thing described at some length so the note is long enough to count as a proper excerpt for Rocky, who needs at least two hundred characters before he treats a stub as worth reading about at all.';
  const plan = { location: 'university', interest: 'sport', state: { slot: 5 }, depth: 2 };
  plan.avoid = guidance.blocks;
  const result = await studyVisit({ DB, RESEARCH_MODE: 'live' }, { title: 'Curling', slug: 'Curling', interest: 'sport', activity: 'x', note: 'n', passage: 0 }, plan, async url => {
    const query = new URL(url).searchParams;
    if (query.get('gsrsearch')?.startsWith('morelike:')) return Response.json({ query: { pages: [
      { title: 'Football pitch', index: 1, extract: 'A football pitch' + long }, { title: 'Stone skipping', index: 2, extract: 'Stone skipping' + long }] } });
    return Response.json({ query: { pages: [{ extract: 'Curling' + long }] } });
  });
  assert.deepEqual(result.findings.map(item => item.title), ['Curling', 'Stone skipping'], 'the football article is skipped in the chain');

  const lift = await recordGuidance(DB, { kind: 'suggest', topic: 'football', reason: 'actually fine' });
  assert.equal(lift.status, 'saved');
  assert.equal((await loadGuidance(DB)).avoid.length, 0, 'asking for it lifts the ban');
  resetProfileCache();
  assert.equal((await interestProfile(DB)).interests.find(item => item.id === 'sport').score, before, 'and the score penalty goes with it');
});

test('a suggestion starts the next visit, he follows his own threads from it, and it is marked done', async () => {
  const DB = db.E;
  await recordGuidance(DB, { kind: 'suggest', topic: 'octopus intelligence', reason: 'it is wild', reply: 'Go on then.' });
  const plan = { location: 'university', interest: 'science', state: { slot: 9 }, slot: 9 };
  const picked = await pickTopic(DB, 9, plan, null);
  assert.equal(picked.topic.kind, 'suggest');
  assert.equal(picked.topic.query, 'octopus intelligence');
  const long = ' is a thing described at some length so the note is long enough to count as a proper excerpt for Rocky, who needs at least two hundred characters before he treats a stub as worth reading about at all.';
  const queries = [];
  const visit = await studyVisit({ DB, RESEARCH_MODE: 'live' }, picked.topic, { ...plan, depth: 3 }, async url => {
    const query = new URL(url).searchParams;
    queries.push(query.get('gsrsearch') ?? query.get('titles'));
    const search = query.get('gsrsearch') ?? '';
    if (search === 'octopus intelligence') return Response.json({ query: { pages: [{ title: 'Cephalopod intelligence', index: 1, extract: 'Cephalopod intelligence' + long }] } });
    if (search.startsWith('morelike:')) return Response.json({ query: { pages: [{ title: search.slice(9) + ' II', index: 1, extract: search.slice(9) + ' II' + long }] } });
    return Response.json({ query: { pages: [{ extract: 'x' + long }] } });
  });
  assert.equal(queries[0], 'octopus intelligence', 'first article comes from the suggestion');
  assert.equal(visit.findings[0].title, 'Cephalopod intelligence');
  assert.equal(visit.findings[0].mode, 'suggest');
  assert.match(visit.findings[0].why, /You asked me to look into “octopus intelligence” \(it is wild\)/);
  assert.equal(visit.findings.length, 3);
  assert.equal(visit.findings[1].mode, 'follow', 'the rest of the chain follows his own threads');
  assert.equal(await settleGuidance(DB, picked.topic, visit.findings, true), 'done');
  const shown = await publicGuidance(DB);
  assert.equal(shown.suggestions[0].status, 'done');
  assert.equal(shown.suggestions[0].readTitle, 'Cephalopod intelligence');
  assert.equal((await pickTopic(DB, 10, plan, null)).topic.kind === 'suggest', false, 'done suggestions are not picked again');
  // nothing readable: retried, then given up on
  await recordGuidance(DB, { kind: 'suggest', topic: 'zzzz nothing' });
  for (let i = 0; i < 3; i++) {
    const again = (await pickTopic(DB, 20 + i, plan, null)).topic;
    assert.equal(again.query, 'zzzz nothing');
    await settleGuidance(DB, again, [{ mode: 'curated', fixture: 0, url: 'https://en.wikipedia.org/wiki/Other' }], true);
  }
  assert.equal((await publicGuidance(DB)).suggestions.find(item => item.topic === 'zzzz nothing').status, 'unfound');
  const profile = await (await worker.fetch(new Request('https://local.test/api/rocky/interests'), { DB, AI_MODE: 'off', LIFE_MODE:'legacy' })).json();
  assert.ok(profile.guidance.suggestions.some(item => item.topic === 'octopus intelligence' && item.status === 'done'));
});
