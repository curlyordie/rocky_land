import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import { Miniflare } from 'miniflare';
import { specificity, seriesKey, scoreLimits } from '../worker/specificity.js';
import { parseSections, sectionAngles, diveAfterVisit, wrapReason, adoptNeeded, summarize } from '../worker/deepdive.js';
import { diveLimits, loadDives, publicDives, ensureDives } from '../worker/deepdive-store.js';
import { pickTopic, studyVisit } from '../worker/research.js';
import { loadGuidance, recordGuidance } from '../worker/guidance.js';
import { interestProfile, conversationHints } from '../worker/interests.js';
import { pickPosters } from '../src/posters.js';
import { runTick, SLOT_MS } from '../worker/simulation.js';

const names = ['A', 'B', 'C'];
const runtime = new Miniflare({
  cf: false, enableDevRegistry: false, telemetry: { enabled: false },
  workers: [{ config: { name: 'dive-tests', compatibilityDate: '2025-11-01',
    manifest: { mainModule: 'index.js', modules: { 'index.js': { type: 'esm', contents: 'export default {fetch(){return new Response()}}' } } },
    env: Object.fromEntries(names.map(name => [name, { type: 'd1', id: name }])) } }]
});
const db = {};
before(async () => {
  const files = (await readdir(new URL('../migrations/', import.meta.url))).filter(file => file.endsWith('.sql')).sort();
  const sql = (await Promise.all(files.map(file => readFile(new URL('../migrations/' + file, import.meta.url), 'utf8')))).join('\n').split(';').filter(item => item.trim());
  for (const name of names) {
    db[name] = await runtime.getD1Database(name);
    if (name === 'C') continue;
    await db[name].batch(sql.map(item => db[name].prepare(item)));
  }
});
after(() => runtime.dispose());

const long = ' is described here at some length so the note is long enough to count as a proper excerpt for Rocky, who needs a couple of hundred characters before he treats a page as worth reading about at all, really.';
const fullText = `Intro text.\n== Timeline ==\n${'The climbers set out before dawn and reached the ridge late in the day. '.repeat(4)}\n== Causes of the disaster ==\n${'Crowding on the route and a late turnaround time made things worse. '.repeat(4)}\n== Aftermath ==\n${'Inquiries followed and the guiding industry changed its rules. '.repeat(4)}\n== In the media ==\n${'Several books and a documentary told the story again. '.repeat(4)}\n== References ==\n${'Ignore me. '.repeat(30)}`;
const linkPages = [
  { title: 'Rob Hall', description: 'New Zealand mountaineer (1961–1996)', length: 24000, categories: [{ title: 'Category:1961 births' }, { title: 'Category:Mountaineering deaths' }], pageviews: { a: 900, b: 950 } },
  { title: 'Jon Krakauer', description: 'American writer and mountaineer (born 1954)', length: 30000, categories: [{ title: 'Category:Living people' }], pageviews: { a: 1200 } },
  { title: 'Adventure Consultants', description: 'New Zealand guiding company', length: 12000, categories: [{ title: 'Category:Companies' }], pageviews: { a: 120 } },
  { title: 'Science', description: 'Systematic endeavour to gain knowledge', length: 170000, pageviews: { a: 1700 } },
  { title: 'USA-87', description: 'American navigation satellite used for GPS', length: 6511, pageviews: { a: 0, b: 0 } },
  { title: 'Sagarmatha National Park', description: 'National park in Nepal', length: 20000, categories: [{ title: 'Category:Parks' }], pageviews: { a: 400 } }
];
const hnHits = { hits: [{ objectID: '123', title: '1996 Everest disaster retrospective', points: 240, num_comments: 88 }] };

// A tiny fake of the Wikipedia and Hacker News APIs, enough for planning and reading a dive.
function fakeWeb(log = []) {
  return async url => {
    const parsed = new URL(url);
    if (parsed.hostname === 'hn.algolia.com') { log.push('hn'); return Response.json(hnHits); }
    const q = parsed.searchParams;
    log.push(q.get('prop') + '|' + (q.get('titles') ?? q.get('gsrsearch') ?? ''));
    if (q.get('prop') === 'links') return Response.json({ query: { pages: [{ title: q.get('titles'), links: linkPages.map(page => ({ title: page.title })) }] } });
    if (q.get('prop') === 'extracts' && !q.get('exintro') && q.get('explaintext')) return Response.json({ query: { pages: [{ title: q.get('titles'), extract: fullText }] } });
    if (q.get('gsrsearch')?.startsWith('morelike:')) return Response.json({ query: { pages: [{ title: 'Into Thin Air', index: 1, description: '1997 book by Jon Krakauer', length: 40000, extract: 'Into Thin Air' + long, categories: [{ title: 'Category:Mountaineering books' }], pageviews: { a: 700 } }] } });
    if (q.get('gsrsearch')) return Response.json({ query: { pages: [] } });
    if ((q.get('prop') ?? '').startsWith('description')) {
      const asked = q.get('titles').split('|');
      return Response.json({ query: { pages: linkPages.filter(page => asked.includes(page.title)) } });
    }
    return Response.json({ query: { pages: [{ title: q.get('titles'), extract: (q.get('titles') ?? 'x').replace(/_/g, ' ') + long }] } });
  };
}

const sqlNow = ms => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
const strong = (title, score = 72, kind = 'event') => ({ title, slug: title.replace(/ /g, '_'), url: 'https://en.wikipedia.org/wiki/' + title.replace(/ /g, '_'), observation: title + long, fixture: 0,
  description: 'A thing that happened', mode: 'story', spec: { score, kind, reasons: ['about 900 readers a day'] } });

test('specificity: real stories score high, broad fields, lists, numbered siblings and stubs are dropped', () => {
  const everest = specificity({ title: '1996 Mount Everest disaster', description: 'Death of eight climbers', length: 56651, categories: [{ title: 'Category:Mountaineering disasters' }], pageviews: { a: 1038, b: 955 } });
  assert.equal(everest.kind, 'event');
  assert.ok(everest.score >= scoreLimits.lead, 'a famous event is a lead: ' + everest.score);
  const oldFirm = specificity({ title: 'Old Firm', description: 'Prominent rivalry in Scottish football', length: 233738, categories: ['Football derbies in Scotland'], pageviews: { a: 293 } });
  assert.ok(oldFirm.score >= scoreLimits.lead);
  assert.equal(specificity({ title: 'Science', description: 'Systematic endeavour to gain knowledge', length: 171751, pageviews: { a: 1800 } }).reject, true);
  assert.ok(specificity({ title: 'Photosynthesis', description: 'Biological process to convert light energy into chemical energy', length: 100000, categories: ['Biological processes'], pageviews: { a: 3000 } }).score < scoreLimits.explore, 'a concept never clears the bar');
  assert.equal(specificity({ title: '2000–01 DFB-Pokal Frauen', description: 'Football tournament season', length: 9637, categories: ['DFB-Pokal Frauen seasons'], pageviews: { a: 0 } }).reject, true);
  assert.equal(specificity({ title: 'List of bank robbers and robberies', description: '', length: 29406 }).reject, true);
  assert.ok(specificity({ title: 'USA-87', description: 'American navigation satellite used for GPS', length: 6511, categories: ['GPS satellites'], pageviews: { a: 0, b: 0 } }).score < scoreLimits.follow);
  assert.ok(specificity({ title: 'Heist Society', description: '2010 novel by Ally Carter', length: 6998, pageviews: { a: 5 } }).score < scoreLimits.follow, 'fiction is not the real world');
  assert.equal(specificity({ title: 'Anything' }), null, 'no signals, no judgement');
  assert.equal(seriesKey('2019–20 DFB-Pokal Frauen'), seriesKey('2000–01 DFB-Pokal Frauen'));
  assert.equal(seriesKey('Old Firm'), null);
});

test('sections of a whole article become ordered angles, skipping references', () => {
  const sections = parseSections(fullText);
  assert.deepEqual(sections.map(item => item.title), ['Timeline', 'Causes of the disaster', 'Aftermath', 'In the media']);
  const angles = sectionAngles(sections);
  assert.equal(angles[0].label, 'Timeline');
  assert.match(angles[1].label, /^Causes: /);
  assert.ok(angles.every(item => item.body.length > 50 && item.body.length <= 420));
});

test('adoption needs a strong lead and a cooldown, gets easier with time, and is never a broad field', async () => {
  const DB = db.A;
  const topic = { kind: 'story' };
  const empty = () => ({ active: null, backburner: null, leads: [], lastEndedAt: null, visitsSince: 0, exists: true });
  const now = Date.now();
  const weak = { findings: [strong('A mildly interesting thing', 52)], dive: null };
  const one = await diveAfterVisit(DB, { slot: 1, now, session: weak, topic, state: { ...empty(), visitsSince: 9 }, guidance: null });
  assert.equal(one.adopted, null, 'below the lead score: not even a lead');
  const single = { findings: [strong('1996 Mount Everest disaster', 66)], dive: null };
  assert.equal((await diveAfterVisit(DB, { slot: 2, now, session: single, topic, state: { ...empty(), visitsSince: 9 }, guidance: null })).adopted, null, 'a good but lone lead does not grab him straight away');
  assert.ok(adoptNeeded(0) > adoptNeeded(48) && adoptNeeded(1000) === scoreLimits.adoptFloor);
  const trio = { findings: [strong('1996 Mount Everest disaster', 70), strong('Rob Hall', 64, 'person'), strong('Adventure Consultants', 62, 'organisation')], dive: null };
  const cooling = await diveAfterVisit(DB, { slot: 3, now, session: trio, topic, state: { ...empty(), visitsSince: 0 }, guidance: null });
  assert.equal(cooling.adopted, null, 'he explores a couple of visits after the last dive first');
  const blocked = await diveAfterVisit(DB, { slot: 3, now, session: trio, topic, state: { ...empty(), visitsSince: 5 }, guidance: { avoid: [{ topic: 'everest' }], blocks: text => /everest/i.test(text) } });
  assert.equal(blocked.adopted, null, 'the avoided topic is not a lead, and what is left is not strong enough');
  assert.equal(blocked.statements.length, 2, 'only the two unavoided pages are noted as leads');
  const adopted = await diveAfterVisit(DB, { slot: 4, now, session: trio, topic, state: { ...empty(), visitsSince: 5 }, guidance: null });
  assert.equal(adopted.adopted.title, '1996 Mount Everest disaster', 'three connected reads in one visit: he adopts the strongest');
  await DB.batch(adopted.statements);
  const state = await loadDives(DB);
  assert.equal(state.active.topic, '1996 Mount Everest disaster');
  assert.equal(state.active.source, 'explore');
  assert.ok(state.active.interest, 'it sits in one of his areas, not a broad label');
  const shown = await publicDives(DB);
  assert.equal(shown.current.topic, '1996 Mount Everest disaster');
  assert.equal(shown.current.planning, true);
  assert.notEqual(shown.leading?.topic, '1996 Mount Everest disaster', 'the adopted lead is removed from the candidates');
});

test('a dive visit builds a plan from the article, reads angles without repeats, and saves progress', async () => {
  const DB = db.A;
  const state = await loadDives(DB);
  const log = [];
  const slot = [...Array(200).keys()].find(n => { const x = Math.imul((n ^ (61 * 104729)) >>> 0, 2654435761) >>> 0; return x / 4294967296 < diveLimits.share; });
  const plan = { location: 'university', interest: 'history', state: { slot }, slot };
  const picked = await pickTopic(DB, slot, plan, null);
  assert.equal(picked.topic.kind, 'dive', 'most visits go deeper into the current dive');
  const reads = [];
  for (let visit = 0; visit < 3; visit++) {
    const current = (await pickTopic(DB, slot, { ...plan }, null));
    const session = await studyVisit({ DB, RESEARCH_MODE: 'live' }, current.topic, { ...plan, diveDepth: 3, now: Date.now() }, fakeWeb(log), []);
    assert.ok(session.findings.length >= 1 && session.findings.every(item => item.mode === 'dive'), 'every read is a dive angle');
    assert.ok(session.dive, 'bookkeeping travels with the session');
    assert.equal(Object.keys(session).includes('dive'), false, 'but is never serialised into resident memory');
    if (visit === 0) {
      assert.equal(session.dive.newPlan, true);
      assert.ok(session.dive.angles.length >= 6, 'sections, people, related, Hacker News and legacy angles: ' + session.dive.angles.length);
      const kinds = new Set(session.dive.angles.map(item => item.kind));
      for (const kind of ['section', 'link', 'related', 'hn', 'culture']) assert.ok(kinds.has(kind), 'plan has a ' + kind + ' angle');
      const targets = session.dive.angles.map(item => item.target);
      assert.ok(!targets.includes('Science') && !targets.includes('USA-87'), 'broad fields and stub satellites never make the plan');
      assert.ok(targets.includes('Rob Hall'));
      assert.ok(log.some(entry => entry.startsWith('links|')) && log.includes('hn'));
    }
    const out = await diveAfterVisit(DB, { slot: slot + visit, now: Date.now(), session, topic: current.topic, state: current.dives, guidance: current.guidance });
    await DB.batch(out.statements);
    reads.push(...session.findings.map(item => item.url));
  }
  assert.equal(new Set(reads).size, reads.length, 'no angle or article is read twice: ' + reads.join(', '));
  const shown = (await publicDives(DB)).current;
  assert.equal(shown.planning, false);
  assert.equal(shown.angles.done, reads.length);
  assert.ok(shown.angles.todo > 0 && shown.toGo.length > 0);
  assert.ok(shown.recent.length > 0 && shown.recent[0].url);
});

test('a dive wraps up after enough days and coverage: journal, knowledge, interest boost, and a next fascination next to it', async () => {
  const DB = db.A;
  await DB.prepare('INSERT OR IGNORE INTO ticks (slot, location, created_at) VALUES (?,?,?)').bind(9001, 'university', 'x').run();
  const state = await loadDives(DB);
  const dive = state.active;
  assert.equal(wrapReason(dive, dive.angles, Date.now()), null, 'just started: nothing to wrap');
  const old = { ...dive, started_at: sqlNow(Date.now() - 5 * 86400000) };
  const half = dive.angles.map((item, i) => ({ ...item, status: i % 2 ? 'done' : 'todo', note: item.note ?? 'A note. More.', found_title: item.found_title ?? item.label }));
  assert.equal(wrapReason(old, half, Date.now()), null, 'half read is not enough');
  const doneAll = dive.angles.map(item => ({ ...item, status: item.kind === 'link' ? 'todo' : 'done', note: item.note ?? 'Crowding made it worse. Other detail.', found_title: item.found_title ?? item.label }));
  assert.equal(wrapReason({ ...old, started_at: sqlNow(Date.now() - 9 * 86400000) }, half, Date.now()), 'time', 'never longer than the cap');
  const slot = 9000 + [...Array(300).keys()].find(n => ((Math.imul(((9000 + n) ^ (77 * 104729)) >>> 0, 2654435761) >>> 0) / 4294967296) < .7);
  await DB.prepare('INSERT OR IGNORE INTO ticks (slot, location, created_at) VALUES (?,?,?)').bind(slot, 'university', 'x').run();
  await DB.prepare('UPDATE rocky_dives SET started_at = ? WHERE id = ?').bind(sqlNow(Date.now() - 5 * 86400000), dive.id).run();
  // mark most non-link angles done in the database, keep link angles open so there is something adjacent to move on to
  const fresh = (await loadDives(DB)).active;
  const report = { id: fresh.id, angles: fresh.angles.map((item, i) => ({ ...item, status: item.kind === 'link' && fresh.angles.filter(a => a.kind === 'link').slice(0, 2).includes(item) ? 'todo' : 'done', found_title: item.found_title ?? item.label, note: item.note ?? 'Crowding made it worse. Other detail.' })), changed: new Set(), newPlan: false };
  for (const item of report.angles) { item.score = item.score ?? 70; }
  const out = await diveAfterVisit(DB, { slot, now: Date.now(), session: { findings: [], dive: report }, topic: { kind: 'dive' }, state: { ...(await loadDives(DB)) }, guidance: null });
  assert.equal(out.wrapped.reason, 'covered');
  const { journal } = summarize({ ...fresh, started_at: sqlNow(Date.now() - 5 * 86400000) }, report.angles, Date.now());
  assert.match(journal, /^Wrapped up my deep dive into 1996 Mount Everest disaster after 5 days/);
  await DB.batch(out.statements);
  const past = (await publicDives(DB)).past[0];
  assert.equal(past.topic, '1996 Mount Everest disaster');
  assert.equal(past.status, 'done');
  assert.match(past.summary, /Wrapped up/);
  assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM diary WHERE slot = ?').bind(slot).first('n')), 1, 'a journal entry for what he learned');
  assert.equal((await DB.prepare("SELECT COUNT(*) AS n FROM knowledge WHERE url LIKE '%what-i-learned%'").first('n')), 1);
  assert.ok((await DB.prepare("SELECT COUNT(*) AS n FROM rocky_tags WHERE url LIKE 'dive:%'").first('n')) >= 1, 'the interest it sits in gets a boost');
  const now = await loadDives(DB);
  assert.equal(now.active?.source, 'adjacent', 'he moves on to something next to it: ' + JSON.stringify(out.news));
  assert.notEqual(now.active.topic, '1996 Mount Everest disaster');
});

test('a suggestion seeds a dive and shelves the current one; an avoid ends a dive; a failed dive write cannot hurt the tick', async () => {
  const DB = db.B;
  await ensureDives(DB);
  const mk = async (title, status) => DB.prepare("INSERT INTO rocky_dives (topic, slug, url, source, why, status) VALUES (?,?,?,?,?,?)").bind(title, title.replace(/ /g, '_'), 'https://en.wikipedia.org/wiki/' + title.replace(/ /g, '_'), 'explore', 'because', status).run();
  await mk('Celtic–Rangers rivalry', 'active');
  const empty = async () => ({ ...(await loadDives(DB)), leads: [] });
  const asked = { ...strong('Octopus Intelligence Project', 64, 'event'), mode: 'suggest' };
  const out = await diveAfterVisit(DB, { slot: 5, now: Date.now(), session: { findings: [asked], dive: null }, topic: { kind: 'suggest', query: 'octopus intelligence', reason: 'it is wild', guidanceId: 7 }, state: await empty(), guidance: null });
  assert.equal(out.adopted.title, 'Octopus Intelligence Project');
  await DB.batch(out.statements);
  let state = await loadDives(DB);
  assert.equal(state.active.source, 'suggest');
  assert.equal(state.backburner.topic, 'Celtic–Rangers rivalry', 'the old dive waits on the back burner');
  assert.match(state.active.why, /You asked me to look into “octopus intelligence” \(it is wild\)/);
  // an avoid: the active dive ends and the back-burner one comes back
  await recordGuidance(DB, { kind: 'avoid', topic: 'octopus', reason: 'boring', reply: 'fine' });
  const guidance = await loadGuidance(DB);
  const dropped = await diveAfterVisit(DB, { slot: 6, now: Date.now(), session: { findings: [], dive: null }, topic: { kind: 'story' }, state, guidance });
  assert.match(dropped.news.join(' '), /dropped his deep dive into “Octopus Intelligence Project”/);
  await DB.batch(dropped.statements);
  state = await loadDives(DB);
  assert.equal(state.active.topic, 'Celtic–Rangers rivalry', 'back burner resumes');
  const picked = await pickTopic(DB, 7, { location: 'university', interest: 'history', state: { slot: 7 }, slot: 7 }, null);
  assert.notEqual(picked.topic.dive?.topic, 'Octopus Intelligence Project');
  // an avoided active dive is never gone back into
  await recordGuidance(DB, { kind: 'avoid', topic: 'celtic', reason: 'meh', reply: 'ok' });
  const blocked = await pickTopic(DB, 8, { location: 'university', interest: 'history', state: { slot: 8 }, slot: 8 }, null);
  assert.notEqual(blocked.topic.kind, 'dive');
  assert.equal(blocked.blockedDive.topic, 'Celtic–Rangers rivalry');
  // unrelated: with the tables broken, a whole tick still completes
  const BAD = db.C;
  await BAD.batch(['CREATE TABLE ticks (slot INTEGER PRIMARY KEY, location TEXT NOT NULL, created_at TEXT NOT NULL)'].map(sql => BAD.prepare(sql)));
  const miss = await diveAfterVisit(BAD, { slot: 1, now: Date.now(), session: { findings: [strong('X Y', 80)], dive: null }, topic: { kind: 'story' }, state: { active: null, backburner: null, leads: [], visitsSince: 9, exists: false }, guidance: null });
  assert.ok(Array.isArray(miss.statements), 'never throws');
  const now = Date.parse('2026-12-07T12:00:00Z');
  const conv = conversationHints({ deepDive: { current: { topic: 'Old Firm', why: 'rivalry', daysIn: 2, angles: { done: 4, total: 12 }, recent: [{ title: 'Old Firm: Origins' }] } }, hobbies: [], interests: [] });
  assert.equal(conv.fascination.topic, 'Old Firm');
  assert.equal(conv.fascination.total, 12);
  assert.equal(typeof now, 'number');
});

test('posters lead with the current fascination', () => {
  const profile = { hobbies: [{ id: 'hiking', label: 'hiking and exploring', status: 'active', interest: 'places', drawIdeas: ['a path'] }], interests: [],
    deepDive: { current: { topic: '1996 Mount Everest disaster', interest: 'history' } } };
  const posters = pickPosters(profile, 3);
  assert.equal(posters[0].title, '1996 Mount Everest disaster');
  assert.equal(posters[0].kind, 'fascination');
  assert.ok(posters.length >= 3 && posters.length <= 4);
  assert.ok(pickPosters({}, 3).every(item => item.kind !== 'fascination'));
});

test('chat knows the current deep dive: prompt lines and a notebook answer', async () => {
  const { asksAboutFascination, fascinationReply, buildMessages } = await import('../worker/chat.js');
  const hints = { hobbies: [], likes: [], fascination: { topic: '1996 Mount Everest disaster', why: 'It grabbed me.', days: 1, done: 4, total: 12, latest: ['Rob Hall'] } };
  assert.ok(asksAboutFascination('What are you obsessed with right now?'));
  assert.ok(!asksAboutFascination('How tall is Everest?'));
  assert.match(fascinationReply(hints), /1996 Mount Everest disaster/);
  assert.match(fascinationReply(hints), /4 of 12 angles/);
  assert.equal(fascinationReply({}), null);
  const info = { place: 'Moss Café', resident: { disposition: 'curious', interests: [], experience: { activity: 'reading' } }, hints, recalled: null };
  const mentions = buildMessages({ question: 'Did the 1996 Everest thing really happen?', turns: [], info, web: { results: [] }, steer: false, plan: { self: false, note: false, steering: null } });
  assert.match(mentions[0].content, /deep-diving into "1996 Mount Everest disaster"/);
  const quiet = buildMessages({ question: 'What is the capital of France?', turns: [], info, web: { results: [] }, steer: false, plan: { self: false, note: false, steering: null } });
  assert.doesNotMatch(quiet[0].content, /deep-diving/);
  const self = buildMessages({ question: 'What are you up to?', turns: [], info, web: { results: [] }, steer: false, plan: { self: true, note: false, steering: null } });
  assert.match(self[0].content, /Current deep dive: 1996 Mount Everest disaster \(4\/12 angles, day 2\)/);
});

test('drawings and tunes often pick the current fascination', async () => {
  const { chooseSubject } = await import('../worker/drawings.js');
  const { chooseTuneSubject } = await import('../worker/music.js');
  const fascination = { topic: '1996 Mount Everest disaster', interest: 'history' };
  const drawn = [...Array(60).keys()].map(slot => chooseSubject({ slot, reading: [], drawn: [{ topic: 'Ricky', motif: 'dog' }], interests: ['history'], fascination }).topic);
  assert.ok(drawn.filter(topic => topic === fascination.topic).length >= 10, 'drawn regularly');
  assert.ok(drawn.some(topic => topic !== fascination.topic), 'but not every time');
  const profile = { deepDive: { current: fascination }, interests: [{ id: 'history', label: 'history', score: 3 }], hobbies: [] };
  const tunes = [...Array(60).keys()].map(slot => chooseTuneSubject({ slot, reading: [], profile, recent: [] }).topic);
  assert.ok(tunes.includes(fascination.topic));
});
