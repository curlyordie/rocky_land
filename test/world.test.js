import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { Miniflare } from 'miniflare';
import worker from '../worker/index.js';
import { artifactFor } from '../worker/artifacts.js';
import { collectResearch } from '../worker/research.js';
import { reserve, routine, runTick, SLOT_MS, validateDecision } from '../worker/simulation.js';
import { operator } from '../worker/operator.js';

const names = ['TICKS', 'BUDGET', 'FAIL', 'MISSING', 'ROUTES', 'SUCCESS'];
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
  const migration = await readFile(new URL('../migrations/0001_world.sql', import.meta.url), 'utf8');
  for (const name of names) {
    const db = databases[name] = await runtime.getD1Database(name);
    if (name === 'MISSING') {
      await db.prepare('CREATE TABLE ticks (slot INTEGER PRIMARY KEY, location TEXT, created_at TEXT)').run();
      await db.prepare('CREATE TABLE diary (slot INTEGER PRIMARY KEY, body TEXT)').run();
      await db.prepare('CREATE TABLE activity (slot INTEGER PRIMARY KEY, kind TEXT, sentence TEXT)').run();
    } else {
      await db.batch(migration.split(';').filter(sql => sql.trim()).map(sql => db.prepare(sql)));
    }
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
  assert.equal(await reserve(first, 11, day), false, 'outstanding reservation pauses same day');
  await settle(10);
  assert.equal(await reserve(first, 10, day), false, 'stale tick');
  const smaller = { ...operator, dailyNeurons: 2 * operator.reservation };
  assert.equal(await reserve(first, 11, day, smaller), true);
  await settle(11);
  await tick(12);
  assert.equal(await reserve(first, 12, day, smaller), false, 'daily cap');
  assert.equal(await reserve(withDatabaseClock(db, '2026-12-07 23:45:00'), 12, day), false);
  const tomorrow = withDatabaseClock(db, '2026-12-08 00:01:00');
  assert.equal(await reserve(tomorrow, 12, day), false);
  assert.equal(await reserve(tomorrow, 12, '2026-12-08', smaller), true);
});

test('provider failure is charged, pauses additional calls, and preserves deterministic activity', async t => {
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
  assert.equal(calls, 1);
  assert.equal(await DB.prepare("SELECT COUNT(*) AS n FROM activity WHERE kind = 'learn'").first('n'), 2);
});

test('missing budget table prevents real AI and permits routine activity', async t => {
  const now = Date.parse('2026-12-07T12:00:00Z');
  t.mock.method(Date, 'now', () => now);
  const DB = databases.MISSING;
  let calls = 0;
  await runTick({ DB, AI_MODE: 'cloudflare', AI_ACCOUNT_POLICY: 'dedicated-free-ledger-only',
    AI: { run: () => { calls++; } } }, now);
  assert.equal(calls, 0);
  assert.equal(await DB.prepare('SELECT kind FROM activity').first('kind'), 'learn');
});

test('research limits requests and returned data', async () => {
  const request = async (url, options) => {
    assert.equal(url, 'https://openlibrary.org/subjects/botany.json?limit=1');
    assert.equal(options.redirect, 'error');
    assert.equal(options.method, 'GET');
    assert.ok(options.signal);
    return Response.json({ key: '/subjects/botany', work_count: 102 });
  };
  assert.match((await collectResearch(0, false, request)).observation, /102/);
  assert.equal(await collectResearch('https://example.com', false, request), null);
  assert.equal((await collectResearch(1, true, request)).fixture, 1);
  await assert.rejects(collectResearch(0, false, async () => new Response('x'.repeat(65537), {
    headers: { 'content-type': 'application/json' }
  })), /too large/);
  await assert.rejects(collectResearch(0, false, async () => new Response('', { status: 302 })), /Unexpected/);
  await assert.rejects(collectResearch(0, false, async () => Response.json({ work_count: 100 })), /Invalid/);
  const atom = '<feed xmlns="http://www.w3.org/2005/Atom"><entry></entry></feed>';
  assert.match((await collectResearch(1, false, async () => new Response(atom, {
    headers: { 'content-type': 'application/atom+xml' }
  }))).observation, /listed 1 earthquakes/);
});

test('only read routes exist and artifact types and download headers are safe', async () => {
  const DB = databases.ROUTES;
  const base = 12000 * 12;
  for (const phase of [3, 4, 5]) await runTick({ DB, AI_MODE: 'mock' }, (base + phase * 12) * SLOT_MS);
  const get = (path, method = 'GET') => worker.fetch(new Request('https://local.test' + path, { method }), { DB });
  assert.equal((await get('/api/snapshot', 'POST')).status, 405);
  assert.equal((await get('/api/tick')).status, 404);
  assert.equal((await get('/api/artifacts/1')).status, 404);
  const snapshot = await (await get('/api/snapshot')).json();
  assert.equal(snapshot.gallery.length, 3);
  assert.deepEqual(Object.keys(snapshot).sort(), ['activity', 'demo', 'diary', 'gallery', 'research', 'world']);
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
  assert.equal(await db.prepare('SELECT title FROM projects').first('title'), 'Blue Hour Study');
});
