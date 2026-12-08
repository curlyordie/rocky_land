import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { Miniflare } from 'miniflare';
import { beginning } from '../worker/resident.js';
import { lifeState } from '../worker/life.js';
import { composeChat, recentRickyChats, rickyChatStep } from '../worker/ricky-chat.js';
import { pressingNeeds, rickyStatus, rockyStatus } from '../src/status.js';

const runtime = new Miniflare({
  cf: false, enableDevRegistry: false, telemetry: { enabled: false },
  workers: [{ config: {
    name: 'phone-tests', compatibilityDate: '2025-11-01',
    manifest: { mainModule: 'index.js', modules: { 'index.js': { type: 'esm', contents: 'export default {fetch(){return new Response()}}' } } },
    env: { DB: { type: 'd1', id: 'PHONE' } }
  } }]
});
let DB;
before(async () => {
  const sql = (await readFile(new URL('../migrations/0001_world.sql', import.meta.url), 'utf8')).split(';').filter(statement => statement.trim());
  DB = await runtime.getD1Database('DB');
  await DB.batch(sql.map(statement => DB.prepare(statement)));
});
after(() => runtime.dispose());

const rested = slot => ({ ...beginning, slot, hydration: 80, fullness: 80, energy: 80, experience: { action: 'study' }, life: lifeState({ ...beginning, slot: slot - 1 }, slot) });

test('a pressing need wins the bubble, and the activity returns once he is dealing with it', () => {
  const thirsty = { ...rested(500), hydration: 20 };
  assert.deepEqual(rockyStatus(thirsty), { icon: 'water', label: 'Needs water', kind: 'need' });
  assert.equal(rockyStatus({ ...thirsty, experience: { action: 'water' } }).icon, 'water');
  assert.equal(rockyStatus({ ...thirsty, experience: { action: 'water' } }).kind, 'activity');
  assert.equal(rockyStatus({ ...rested(500), energy: 20 }).icon, 'sleep');
  assert.equal(rockyStatus(rested(500)).icon, 'read');
  assert.equal(rockyStatus(rested(500), { walking: true }).icon, 'walk');
  assert.equal(rockyStatus({ ...rested(500), experience: { action: 'compose' } }).icon, 'music');
});

test('bedtime and sleep show in both bubbles', () => {
  assert.equal(rockyStatus(rested(500), { bedtime: 'inside' }).label, 'Sleeping');
  assert.equal(rickyStatus({ ...rested(500), asleep: true }).label, 'Asleep');
  assert.equal(rickyStatus({ ...rested(500), ricky: { fullness: 10, water: 90 } }).icon, 'dogfood');
  assert.equal(rickyStatus({ ...rested(500), ricky: { fullness: 90, water: 10 } }).icon, 'water');
  const dog = { ...rested(500), life: { ...rested(500).life, dog: { mode: 'sniff' } } };
  assert.equal(rickyStatus(dog).icon, 'sniff');
  assert.deepEqual(pressingNeeds(null), { rocky: null, ricky: null });
});

test('Ricky only ever answers with noises and actions', () => {
  for (let slot = 1000; slot < 1060; slot++) {
    const chat = composeChat({ ...rested(slot), hydration: slot % 3 ? 80 : 20, life: { ...rested(slot).life, favorite: slot % 2 ? { title: 'Easter Island' } : null } }, slot, 'garden');
    assert.equal(chat.lines.length, 4);
    for (const line of chat.lines.filter(item => item.who === 'ricky')) assert.match(line.text, /^\*[^*]+\*$/, line.text);
    for (const line of chat.lines.filter(item => item.who === 'rocky')) assert.ok(line.text.length > 5 && !line.text.includes('*'));
  }
  assert.match(composeChat({ ...rested(7), hydration: 10 }, 7).lines[0].text, /parched/);
});

test('chats are stored a few a day, never while asleep, and read back newest first', async () => {
  assert.deepEqual(await recentRickyChats(DB), [], 'no table yet reads as empty');
  let made = 0;
  for (let slot = 2000; slot < 2000 + 144; slot++) {
    if (await rickyChatStep(DB, { slot, resident: rested(slot), action: 'study', location: 'relay' })) made++;
  }
  assert.ok(made >= 2 && made <= 9, `a day holds a handful of chats, got ${made}`);
  assert.equal(await rickyChatStep(DB, { slot: 3000, resident: rested(3000), action: 'sleep' }), false);
  const rows = await recentRickyChats(DB);
  assert.equal(rows.length, made);
  assert.ok(rows[0].at > rows.at(-1).at);
  assert.equal(rows[0].lines.length, 4);
});

test('a dog-talk exchange is filed as it happened', async () => {
  const slot = 5000, resident = rested(slot);
  resident.life.exchange = { rocky: 'I told him about the walk.', ricky: 'He tipped his head and stayed close.', after: 'Fair enough.', where: 'Mercury Lake', at: slot };
  assert.equal(await rickyChatStep(DB, { slot, resident, action: 'talkDog', location: 'garden' }), true);
  const [newest] = await recentRickyChats(DB, 1);
  assert.equal(newest.kind, 'walk-and-talk');
  assert.equal(newest.place, 'Mercury Lake');
  assert.equal(newest.lines[1].text, 'He tipped his head and stayed close.');
});
