import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { inflateSync } from 'node:zlib';
import { Miniflare } from 'miniflare';
import worker from '../worker/index.js';
import { mediaUpkeep, MEDIA_CRON, galleryReport, storeFile, CHUNK_CHARS } from '../worker/media.js';
import { chooseTuneSubject, dubaiDayStart, ensureMedia, planTune, tuneAllowed, TUNES_PER_DAY, TUNE_GAP_SLOTS } from '../worker/music.js';
import { drawingStatements, ensureDrawings, makeDrawing } from '../worker/drawings.js';
import { runTick, SLOT_MS } from '../worker/simulation.js';
import { composeTune, moods, renderTune, TUNE, validScore } from '../src/music.js';
import { crc32, isPng, strokesToPng, PNG_SCALE } from '../src/png.js';
import { SHEET } from '../src/drawings.js';
import { masterTune } from '../src/mp3.js';
import { inspectMp3 } from '../src/mp3-info.js';

const runtime = new Miniflare({
  cf: false, enableDevRegistry: false, telemetry: { enabled: false },
  workers: [{ config: {
    name: 'media-tests', compatibilityDate: '2025-11-01',
    manifest: { mainModule: 'index.js', modules: { 'index.js': { type: 'esm', contents: 'export default {fetch(){return new Response()}}' } } },
    env: { MEDIA: { type: 'd1', id: 'MEDIA' }, EMPTY: { type: 'd1', id: 'EMPTY' }, VIRGIN: { type: 'd1', id: 'VIRGIN' } }
  } }]
});
let DB, EMPTY, VIRGIN;
before(async () => {
  const sql = (await Promise.all(['0001_world.sql', '0002_chat.sql'].map(file => readFile(new URL('../migrations/' + file, import.meta.url), 'utf8'))))
    .join('\n').split(';').filter(statement => statement.trim());
  for (const name of ['MEDIA', 'EMPTY', 'VIRGIN']) {
    const db = await runtime.getD1Database(name);
    await db.batch(sql.map(statement => db.prepare(statement)));
    if (name === 'MEDIA') DB = db; else if (name === 'EMPTY') EMPTY = db; else VIRGIN = db;
  }
});
after(() => runtime.dispose());
const get = (path, init = {}, db = DB) => worker.fetch(new Request('https://x.test' + path, init), { DB: db, AI_MODE: 'mock' });
const bytesOf = async response => new Uint8Array(await response.arrayBuffer());

function readPng(bytes) {
  assert.ok(isPng(bytes));
  const chunks = [];
  for (let at = 8; at < bytes.length;) {
    const length = new DataView(bytes.buffer, bytes.byteOffset + at).getUint32(0);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const data = bytes.subarray(at + 8, at + 8 + length);
    const stored = new DataView(bytes.buffer, bytes.byteOffset + at + 8 + length).getUint32(0);
    assert.equal(crc32(bytes.subarray(at + 4, at + 8 + length)), stored, `${type} crc`);
    chunks.push({ type, data });
    at += 12 + length;
  }
  return chunks;
}

test('a drawing becomes a valid PNG, the same every time, with the sheet at the right size', async () => {
  const drawing = makeDrawing({ topic: 'Black hole', interest: 'science', why: null }, 77);
  const a = await strokesToPng(drawing.strokes, { text: { Title: 'Black hole' } });
  const b = await strokesToPng(drawing.strokes, { text: { Title: 'Black hole' } });
  assert.deepEqual(a, b);
  const chunks = readPng(a);
  assert.deepEqual(chunks.map(chunk => chunk.type).filter(type => type !== 'tEXt'), ['IHDR', 'PLTE', 'IDAT', 'IEND']);
  const header = new DataView(chunks[0].data.buffer, chunks[0].data.byteOffset);
  assert.equal(header.getUint32(0), SHEET.width * PNG_SCALE);
  assert.equal(header.getUint32(4), SHEET.height * PNG_SCALE);
  const raw = inflateSync(chunks.find(chunk => chunk.type === 'IDAT').data);
  const width = header.getUint32(0);
  assert.equal(raw.length, (width + 1) * header.getUint32(4));
  const used = new Set(raw.filter((_, i) => i % (width + 1) !== 0));
  assert.ok(used.size > 3, 'has chalk on the paper');
  assert.ok(a.length < 60000);
});

test('the PNG route renders a drawing on first request, then serves the stored file with correct headers and ranges', async () => {
  assert.equal(await ensureDrawings(DB), true);
  await DB.batch(drawingStatements(DB, 9001, makeDrawing({ topic: 'Tardigrade', interest: 'nature', why: 'microscopic' }, 9001)));
  const id = await DB.prepare('SELECT id FROM drawings WHERE slot = 9001').first('id');
  const response = await get(`/media/drawings/${id}.png`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Type'), 'image/png');
  assert.match(response.headers.get('Content-Disposition'), new RegExp(`inline; filename="rocky-drawing-${id}-tardigrade.png"`));
  assert.equal(response.headers.get('Accept-Ranges'), 'bytes');
  assert.match(response.headers.get('Cache-Control'), /immutable/);
  const bytes = await bytesOf(response);
  readPng(bytes);
  assert.equal(await DB.prepare("SELECT size FROM media_files WHERE kind='drawing' AND ref = ?").bind(id).first('size'), bytes.length);
  const again = await bytesOf(await get(`/media/drawings/${id}.png`));
  assert.deepEqual(again, bytes);
  const download = await get(`/media/drawings/${id}.png?download=1`);
  assert.match(download.headers.get('Content-Disposition'), /^attachment; filename=/);
  const part = await get(`/media/drawings/${id}.png`, { headers: { Range: 'bytes=0-7' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('Content-Range'), `bytes 0-7/${bytes.length}`);
  assert.deepEqual([...await bytesOf(part)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal((await get(`/media/drawings/${id}.png`, { headers: { Range: 'bytes=99999999-' } })).status, 416);
  const head = await get(`/media/drawings/${id}.png`, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('Content-Length'), String(bytes.length));
  assert.equal((await get('/media/drawings/999999.png')).status, 404);
  assert.equal((await get(`/media/drawings/${id}.png`, { method: 'POST' })).status, 405);
});

test('the media cron backfills every drawing one by one, oldest first, and keeps older PNGs after the wall rotates them off', async () => {
  for (let i = 0; i < 4; i++) await DB.batch(drawingStatements(DB, 9100 + i, makeDrawing({ topic: 'Backfill ' + i, interest: '' }, 9100 + i)));
  const missing = async () => (await DB.prepare("SELECT id FROM drawings WHERE id NOT IN (SELECT ref FROM media_files WHERE kind='drawing') ORDER BY id").all()).results.map(row => row.id);
  const before = await missing();
  assert.ok(before.length >= 4);
  assert.equal((await mediaUpkeep({ DB })).rendered, before[0]);
  assert.deepEqual(await missing(), before.slice(1));
  for (let i = 0; i < before.length; i++) await mediaUpkeep({ DB });
  assert.deepEqual(await missing(), []);
  // The scheduled handler routes the media cron to the upkeep and the other to the world tick.
  const calls = [];
  await worker.scheduled({ cron: MEDIA_CRON, scheduledTime: Date.now(), noRetry() {} }, { DB: VIRGIN }, { waitUntil: promise => calls.push(promise) });
  assert.deepEqual(await Promise.all(calls), [{ rendered: null }]);
  // Rotated-off drawings keep their PNGs and still list in the gallery.
  for (let i = 0; i < 30; i++) await DB.batch(drawingStatements(DB, 9200 + i, makeDrawing({ topic: 'Rotating ' + i, interest: '' }, 9200 + i)));
  const first = await DB.prepare("SELECT MIN(ref) AS id FROM media_files WHERE kind='drawing'").first('id');
  assert.equal(await DB.prepare('SELECT COUNT(*) AS n FROM drawings WHERE id = ?').bind(first).first('n'), 0);
  assert.equal((await get(`/media/drawings/${first}.png`)).status, 200);
  const report = await galleryReport(DB, { drawings: 60 });
  assert.ok(report.drawings.some(item => item.id === first && item.ready));
  assert.ok(report.drawings.every(item => item.png === `/media/drawings/${item.id}.png`));
  assert.ok(report.drawings.length > 24);
});

test('composing is deterministic, within the length and mood the interest calls for, and uses no AI', async () => {
  for (const interest of Object.keys(moods)) {
    const tune = composeTune({ topic: 'Reading F.C.', interest, seed: 4242 });
    assert.deepEqual(tune, composeTune({ topic: 'Reading F.C.', interest, seed: 4242 }));
    assert.ok(validScore(tune.score));
    assert.ok(tune.seconds >= TUNE.minSeconds && tune.seconds <= TUNE.maxSeconds, `${interest} ${tune.seconds}s`);
    assert.ok(tune.title.length > 3 && tune.why.includes(String(tune.tempo)));
    const [low, high] = moods[interest].bpm;
    assert.ok(tune.tempo >= low && tune.tempo <= high);
  }
  assert.notDeepEqual(composeTune({ topic: 'Ramen', interest: 'cooking', seed: 1 }).score, composeTune({ topic: 'Ramen', interest: 'cooking', seed: 2 }).score);
  assert.equal(composeTune({ topic: 'x', interest: 'unknown' }).interest, 'music');
  const samples = await renderTune(composeTune({ topic: 'Ramen', interest: 'cooking', seed: 3 }).score);
  assert.ok(samples.some(value => Math.abs(value) > .3) && samples.every(value => Math.abs(value) <= 1));
});

test('tunes are limited to a few a day and hours apart, and are about what he has been reading or into', async () => {
  assert.equal(await ensureMedia(DB), true);
  const now = Date.parse('2026-12-07T08:00:00Z');
  assert.equal(dubaiDayStart(now), '2026-12-06 20:00:00');
  assert.equal(dubaiDayStart(Date.parse('2026-12-07T19:59:59Z')), '2026-12-06 20:00:00');
  assert.equal(dubaiDayStart(Date.parse('2026-12-07T20:00:00Z')), '2026-12-07 20:00:00');
  const reading = [{ title: 'Kessler syndrome', interest: 'science', observation: 'Orbital collisions.', url: 'u' }];
  const profile = { interests: [{ id: 'history', label: 'history', score: 9 }], hobbies: [{ id: 'stargazing', label: 'stargazing', interest: 'science', status: 'active' }] };
  const subjects = Array.from({ length: 60 }, (_, i) => chooseTuneSubject({ slot: 4000 + i, reading, profile }));
  assert.ok(subjects.some(item => item.topic === 'Kessler syndrome' && item.interest === 'science'));
  assert.ok(subjects.some(item => item.hobby === 'stargazing'));
  assert.ok(subjects.every(item => moods[item.interest]));
  assert.ok(chooseTuneSubject({ slot: 1, reading: [], profile: null }).interest === 'music');
  assert.equal(chooseTuneSubject({ slot: 5, reading, profile: { interests: [] }, recent: ['Kessler syndrome'] }).topic !== 'Kessler syndrome', true);
  const slot = Math.floor(now / SLOT_MS);
  let made = 0, slots = [];
  for (let s = slot; s < slot + 400 && made < 6; s++) {
    const tune = await planTune(DB, { slot: s, now: s * SLOT_MS, reading, profile });
    if (!tune) continue;
    await tune.statement.run();
    slots.push(s);
    made++;
  }
  const today = slots.filter(s => s * SLOT_MS < Date.parse('2026-12-07T20:00:00Z'));
  assert.ok(today.length >= 1 && today.length <= TUNES_PER_DAY, `today ${today}`);
  slots.slice(1).forEach((s, i) => assert.ok(s - slots[i] >= TUNE_GAP_SLOTS));
  assert.equal(await tuneAllowed(DB, slots.at(-1) + 1, (slots.at(-1) + 1) * SLOT_MS), false);
  assert.equal(await planTune(DB, { slot: slots.at(-1) + 1, now: (slots.at(-1) + 1) * SLOT_MS, reading, profile }), null);
  const forced = await planTune(DB, { slot: slots.at(-1) + 2, now: 0, reading, profile, force: true });
  assert.ok(forced.title);
});

test('a tick can compose a tune, shows it in Rocky’s state and activity, and spends no neurons', async () => {
  const fresh = EMPTY;
  assert.equal(await ensureMedia(fresh),true);
  const base = Date.parse('2026-12-08T12:00:00Z');
  let calls = 0, found = null;
  for (let i = 0; i < 80 && !found; i++) {
    const at = base + i * SLOT_MS;
    await runTick({ DB: fresh, AI_MODE: 'cloudflare', AI: { run: () => { calls++; } } }, at);
    found = await fresh.prepare('SELECT * FROM tunes ORDER BY id DESC LIMIT 1').first();
  }
  assert.ok(found, 'a tune was composed within 80 ticks');
  assert.equal(calls, 0);
  const state = JSON.parse(await fresh.prepare('SELECT state FROM resident_memory WHERE slot = ?').bind(found.slot).first('state'));
  assert.equal(state.experience.composing.title, found.title);
  assert.match(await fresh.prepare('SELECT sentence FROM activity WHERE slot = ?').bind(found.slot).first('sentence'), /wrote a tune/);
  assert.ok(validScore(JSON.parse(found.score)));
});

test('the MP3 upload accepts one valid file per tune and rejects everything else', async () => {
  await ensureMedia(DB);
  const tune = composeTune({ topic: 'Black hole', interest: 'science', seed: 99 });
  await DB.prepare('INSERT INTO tunes (slot, title, topic, interest, mood, musical_key, tempo, seconds, why, score) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(777001, tune.title, tune.topic, tune.interest, tune.mood, tune.key, tune.tempo, tune.seconds, tune.why, JSON.stringify(tune.score)).run();
  const id = await DB.prepare('SELECT id FROM tunes WHERE slot = 777001').first('id');
  const pending = await (await get('/api/rocky/music/pending')).json();
  const mine = pending.tunes.find(item => item.id === id);
  assert.ok(mine && validScore(mine.score));
  assert.equal((await get(`/media/music/${id}.mp3`)).status, 404);
  const mp3 = await masterTune(mine);
  assert.equal(inspectMp3(mp3).kbps, 64);
  const post = (body, headers = { 'Content-Type': 'audio/mpeg' }) => get(`/api/rocky/music/${id}/mp3`, { method: 'POST', body, headers });
  assert.equal((await post(mp3, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await post(mp3, { 'Content-Type': 'audio/mpeg', Origin: 'https://evil.test' })).status, 403);
  assert.equal((await post(new Uint8Array(2000))).status, 422);
  assert.equal((await post(new Uint8Array(600000))).status, 413);
  assert.equal((await post(mp3.subarray(0, mp3.length >> 1))).status, 422, 'truncated is refused');
  const other = await masterTune({ ...mine, score: { ...mine.score, bars: mine.score.bars - 2, events: mine.score.events.filter(e => e[0] < (mine.score.bars - 2) * 4) } });
  assert.equal((await post(other)).status, 422, 'wrong length is refused');
  assert.equal((await get('/api/rocky/music/424242/mp3', { method: 'POST', body: mp3, headers: { 'Content-Type': 'audio/mpeg' } })).status, 404);
  const accepted = await post(mp3);
  assert.equal(accepted.status, 201);
  assert.equal((await post(mp3)).status, 409);
  const served = await get(`/media/music/${id}.mp3`);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get('Content-Type'), 'audio/mpeg');
  assert.match(served.headers.get('Content-Disposition'), /rocky-tune-\d+-.*black-hole/);
  const bytes = await bytesOf(served);
  assert.deepEqual(bytes, mp3);
  assert.equal(String.fromCharCode(...bytes.subarray(0, 3)), 'ID3');
  const range = await get(`/media/music/${id}.mp3`, { headers: { Range: 'bytes=0-1' } });
  assert.equal(range.status, 206);
  assert.equal(range.headers.get('Content-Range'), `bytes 0-1/${bytes.length}`);
  const tail = await get(`/media/music/${id}.mp3`, { headers: { Range: 'bytes=-100' } });
  assert.equal((await bytesOf(tail)).length, 100);
  assert.ok(!(await (await get('/api/rocky/music/pending')).json()).tunes.some(item => item.id === id));
  const report = await (await get('/api/rocky/gallery')).json();
  const listed = report.tunes.find(item => item.id === id);
  assert.equal(listed.mp3, `/media/music/${id}.mp3`);
  assert.equal(listed.ready, true);
  assert.ok(report.drawings.length >= 1 && report.limits.tunesPerDay === TUNES_PER_DAY);
  assert.equal((await get('/api/rocky/gallery?drawings=1&tunes=1')).status, 200);
});

test('the MP3 inspector reads real files and refuses junk', async () => {
  const tune = composeTune({ topic: 'Ramen', interest: 'cooking', seed: 8 });
  const mp3 = await masterTune(tune);
  const info = inspectMp3(mp3);
  assert.deepEqual([info.sampleRate, info.channels, info.kbps, info.clean], [22050, 1, 64, true]);
  assert.ok(Math.abs(info.seconds - tune.seconds) < .3);
  assert.equal(inspectMp3(new Uint8Array(500)), null);
  assert.equal(inspectMp3(new TextEncoder().encode('RIFF....WAVEfmt ')), null);
});

test('everything works on a database that has never seen the media tables', async () => {
  const empty = VIRGIN;
  const report = await (await get('/api/rocky/gallery', {}, empty)).json();
  assert.deepEqual([report.drawings.length, report.tunes.length], [0, 0]);
  assert.equal((await get('/media/drawings/123456.png', {}, empty)).status, 404);
  assert.equal((await get('/media/music/1.mp3', {}, empty)).status, 404);
  assert.deepEqual((await (await get('/api/rocky/music/pending', {}, empty)).json()).tunes, []);
});

test('files are stored in pieces of at most 72,000 characters and come back byte for byte', async () => {
  assert.equal(CHUNK_CHARS, 72000);
  await ensureMedia(DB);
  const bytes = new Uint8Array(300000).map((_, i) => (i * 31 + (i >> 8)) & 255);
  assert.equal(await storeFile(DB, { kind: 'tune', ref: 555001, type: 'audio/mpeg', bytes, meta: { title: 'Big one' } }), true);
  const pieces = (await DB.prepare("SELECT idx, LENGTH(data) AS n FROM media_chunks WHERE kind = 'tune' AND ref = 555001 ORDER BY idx").all()).results;
  assert.equal(pieces.length, Math.ceil(Math.ceil(300000 / 3) * 4 / CHUNK_CHARS));
  assert.ok(pieces.length >= 5 && pieces.every(piece => piece.n <= CHUNK_CHARS));
  const row = await DB.prepare("SELECT data, chunks, size FROM media_files WHERE kind = 'tune' AND ref = 555001").first();
  assert.deepEqual([row.data, row.chunks, row.size], ['', pieces.length, 300000]);
  assert.equal(await storeFile(DB, { kind: 'tune', ref: 555001, type: 'audio/mpeg', bytes, meta: {} }), false, 'second write is refused');
  const served = await bytesOf(await get('/media/music/555001.mp3'));
  assert.deepEqual(served, bytes);
});
