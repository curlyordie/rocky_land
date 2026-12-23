import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { Miniflare } from 'miniflare';
import { reserve } from '../worker/simulation.js';
import { operator } from '../worker/operator.js';
import { validPolicy } from '../worker/ai.js';
import { directionPrompt } from '../worker/self-direction.js';

const runtime = new Miniflare({
  cf: false, enableDevRegistry: false, telemetry: { enabled: false },
  workers: [{ config: { name: 'lockout-tests', compatibilityDate: '2025-11-01',
    manifest: { mainModule: 'index.js', modules: { 'index.js': { type: 'esm', contents: 'export default {fetch(){return new Response()}}' } } },
    env: { CALLS: { type: 'd1', id: 'CALLS' }, NEURONS: { type: 'd1', id: 'NEURONS' } } } }]
});
const dbs = {};
before(async () => {
  const migrations = await Promise.all(['0001_world.sql','0002_chat.sql']
    .map(file => readFile(new URL('../migrations/' + file, import.meta.url), 'utf8')));
  const statements = migrations.join('\n').split(';').filter(sql => sql.trim());
  for (const name of ['CALLS','NEURONS']) {
    dbs[name] = await runtime.getD1Database(name);
    await dbs[name].batch(statements.map(sql => dbs[name].prepare(sql)));
  }
});
after(() => runtime.dispose());

const withClock = (db, time) => ({ prepare: sql => db.prepare(sql.replaceAll("'now'", `'${time}'`)) });

test('the scheduled call-count guard allows well over 12 AI calls a day', () => {
  assert.ok(operator.dailyDecisions >= 100, 'dailyDecisions must not be the old 12-call cap');
  assert.ok(operator.dailyDecisions * operator.fastReservation >= operator.scheduledNeurons,
    'the count guard must not bind before the scheduled neuron ceiling for cheap calls');
  assert.equal(operator.scheduledNeurons, 5500);
  assert.equal(operator.dailyNeurons, 8500);
  assert.equal(validPolicy(operator), true);
});

test('more than 12 scheduled calls are reserved in one day while the neuron ceilings still hold', async () => {
  const db = dbs.CALLS;
  const day = new Date().toISOString().slice(0, 10);
  const clock = withClock(db, day + ' 12:00:00');
  const fast = { ...operator, model: operator.fastModel, reservation: operator.fastReservation };
  let reserved = 0;
  for (let slot = 1; slot <= operator.dailyDecisions + 5; slot++) {
    await db.prepare('INSERT INTO ticks VALUES (?, ?, ?)').bind(slot, 'pond', day).run();
    if (await reserve(clock, slot, day, fast)) reserved++;
    await db.prepare("UPDATE ai_usage SET status='complete' WHERE decision_slot=?").bind(slot).run();
  }
  assert.ok(reserved > 12, `expected more than 12 reservations, got ${reserved}`);
  const used = await db.prepare('SELECT COALESCE(SUM(reserved),0) AS n FROM ai_usage').first('n');
  assert.ok(used <= operator.scheduledNeurons, `scheduled neurons ${used} exceeded ${operator.scheduledNeurons}`);
  assert.ok(used <= operator.dailyNeurons);
  // The neuron ceiling, not the count, is what stopped further calls.
  assert.ok(used + operator.fastReservation > operator.scheduledNeurons || reserved === operator.dailyDecisions);
});

test('quality calls stop at the scheduled neuron ceiling even with call count left', async () => {
  const db = dbs.NEURONS;
  const day = new Date().toISOString().slice(0, 10);
  const clock = withClock(db, day + ' 12:00:00');
  let reserved = 0;
  for (let slot = 1; slot <= 80; slot++) {
    await db.prepare('INSERT INTO ticks VALUES (?, ?, ?)').bind(slot, 'pond', day).run();
    if (await reserve(clock, slot, day, operator)) reserved++;
    await db.prepare("UPDATE ai_usage SET status='complete' WHERE decision_slot=?").bind(slot).run();
  }
  const used = await db.prepare('SELECT COALESCE(SUM(reserved),0) AS n FROM ai_usage').first('n');
  assert.ok(reserved > 12);
  assert.ok(reserved < operator.dailyDecisions);
  assert.ok(used <= operator.scheduledNeurons);
  assert.ok(used + operator.reservation > operator.scheduledNeurons);
});

test('directionPrompt with a large cognition block stays within maxPromptBytes', async () => {
  const resident = JSON.parse(await readFile(new URL('./fixtures/live-resident-2996688.json', import.meta.url), 'utf8'));
  const long = 'garden sculptures with historical themes and a long trailing description '.repeat(5);
  const extra = {
    unappliedResearch: { triggered: true, topics: Array.from({ length: 5 }, (_, i) => long + i) },
    stagnationEvidence: [{ signature: long }, { signature: long }],
    creativeProjects: Array.from({ length: 3 }, (_, i) => ({ id: i, title: long, status: 'active' }))
  };
  const profile = { interests: Array.from({ length: 4 }, (_, i) => ({ label: long + i })) };
  const buildings = Array.from({ length: 6 }, (_, i) => ({ id: 'rocky-' + i }));
  const bytes = text => new TextEncoder().encode(text).length;
  for (const context of [null, extra]) {
    const prompt = directionPrompt(resident, profile, buildings, operator.maxPromptBytes,
      { project: 1, title: long, publishing: long }, [[1, long, 'live', long]],
      { kind: 'open-time', text: long }, context);
    assert.ok(bytes(prompt) <= operator.maxPromptBytes, 'directionPrompt is ' + bytes(prompt) + ' bytes');
    assert.doesNotThrow(() => JSON.parse(prompt));
  }
});
