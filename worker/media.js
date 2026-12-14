import { artStudyFor } from '../src/art-studies.js';
import { strokesToPng, isPng } from '../src/png.js';
import { validStrokes } from '../src/drawings.js';
import { inspectMp3 } from '../src/mp3-info.js';
import { slug, validScore, TUNE } from '../src/music.js';
import { ensureMedia, TUNES_PER_DAY } from './music.js';

// Rocky's finished files. Drawings are rendered to PNG by the Worker from the stored strokes (see src/png.js); tunes are
// mastered to MP3 by a browser from the stored score (see src/mp3.js) and uploaded once, validated here.
// Storage: R2 would be the natural home, but it needs a payment method on this Cloudflare account, so files live in D1
// (base64 text, small: PNGs are a few KB, MP3s a few hundred KB). Rows are written once and never change.
export const MEDIA_CRON = '4-54/10 * * * *';
const DRAWINGS_KEPT = 2000, TUNES_KEPT = 400;
const MAX_MP3_BYTES = 480000;
export const CHUNK_CHARS = 72000;   // base64 characters per D1 row, so no value or statement gets large
const types = { drawing: 'image/png', tune: 'audio/mpeg' };
const safe = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Access-Control-Allow-Origin': '*' };
const json = (value, status = 200, headers = {}) => Response.json(value, { status, headers: { ...safe, 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; sandbox", 'Cache-Control': 'no-store', ...headers } });
const missing = error => /no such table/i.test(error?.message ?? '');

export function toBase64(bytes) {
  if (typeof bytes.toBase64 === 'function') return bytes.toBase64();
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  return btoa(text);
}
export function fromBase64(text) {
  if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(text);
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// A few recently served files stay in memory so Safari's several range requests don't each hit D1 and decode again.
const warm = new Map();
const remember = (key, value) => {
  warm.delete(key);
  warm.set(key, value);
  let bytes = 0;
  for (const item of warm.values()) bytes += item.bytes.length;
  for (const old of warm.keys()) { if (warm.size <= 1 || (warm.size <= 12 && bytes <= 3e6)) break; bytes -= warm.get(old).bytes.length; warm.delete(old); }
};

// Writes a file as base64 pieces plus its media_files row, in one batch. The row goes last: a file exists only when it does.
// Returns false if the file was already there.
export async function storeFile(db, { kind, ref, type, bytes, meta, createdAt = null }) {
  const text = toBase64(bytes);
  const statements = [];
  for (let idx = 0, at = 0; at < text.length; idx++, at += CHUNK_CHARS) {
    statements.push(db.prepare('INSERT OR IGNORE INTO media_chunks (kind, ref, idx, data) VALUES (?,?,?,?)').bind(kind, ref, idx, text.slice(at, at + CHUNK_CHARS)));
  }
  const pieces = statements.length;
  statements.push(db.prepare("INSERT OR IGNORE INTO media_files (kind, ref, content_type, size, data, chunks, meta, created_at) VALUES (?,?,?,?,'',?,?,COALESCE(?, CURRENT_TIMESTAMP))")
    .bind(kind, ref, type, bytes.length, pieces, JSON.stringify(meta), createdAt));
  const results = await db.batch(statements);
  return results.at(-1).meta?.changes > 0;
}

async function loadFile(db, kind, id) {
  const key = `${kind}:${id}`;
  const hit = warm.get(key);
  if (hit) return hit;
  const row = await db.prepare('SELECT content_type AS type, data, chunks, meta, created_at AS createdAt FROM media_files WHERE kind = ? AND ref = ?').bind(kind, id).first();
  if (!row) return null;
  let text = row.data;
  if (row.chunks > 0) {
    const pieces = await db.prepare('SELECT data FROM media_chunks WHERE kind = ? AND ref = ? ORDER BY idx').bind(kind, id).all();
    if ((pieces.results ?? []).length !== row.chunks) return null;
    text = pieces.results.map(piece => piece.data).join('');
  }
  const file = { type: row.type, bytes: fromBase64(text), meta: row.meta ? JSON.parse(row.meta) : {}, createdAt: row.createdAt };
  remember(key, file);
  return file;
}

// Renders a drawing's PNG once and stores it. Returns the file, or null if the drawing is gone or unreadable.
export async function renderDrawing(db, id) {
  const row = await db.prepare('SELECT id, slot, topic, interest, motif, caption, why, source_url AS source, strokes, created_at FROM drawings WHERE id = ?').bind(id).first();
  if (!row) return null;
  let strokes;
  try { strokes = JSON.parse(row.strokes); } catch { return null; }
  if (!validStrokes(strokes)) return null;
  const bytes = await strokesToPng(strokes, { text: { Title: row.topic, Description: row.caption, Author: 'Rocky', Software: 'Rocky Land chalk wall' } });
  const meta = { topic: row.topic, caption: row.caption, interest: row.interest, why: row.why, slot: row.slot, motif:row.motif, source:row.source };
  await storeFile(db, { kind: 'drawing', ref: row.id, type: types.drawing, bytes, meta, createdAt: row.created_at });
  return { type: types.drawing, bytes, meta, createdAt: row.created_at };
}

function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!match || (!match[1] && !match[2])) return null;
  let start = match[1] === '' ? Math.max(0, size - Number(match[2])) : Number(match[1]);
  let end = match[1] === '' || match[2] === '' ? size - 1 : Math.min(size - 1, Number(match[2]));
  if (!(start <= end) || start >= size) return 'bad';
  return [start, end];
}

function fileResponse(request, file, name, download) {
  const { bytes, type } = file;
  const headers = { ...safe, 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=31536000, immutable',
    'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${name}"`, 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; sandbox" };
  const range = request.headers.get('range') ? parseRange(request.headers.get('range'), bytes.length) : null;
  if (range === 'bad') return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${bytes.length}` } });
  const [start, end] = range ?? [0, bytes.length - 1];
  const body = request.method === 'HEAD' ? null : bytes.subarray(start, end + 1);
  return new Response(body, { status: range ? 206 : 200, headers: { ...headers, 'Content-Length': String(end - start + 1),
    ...(range ? { 'Content-Range': `bytes ${start}-${end}/${bytes.length}` } : {}) } });
}

async function serveDrawing(request, env, id) {
  let file = await loadFile(env.DB, 'drawing', id).catch(error => { if (!missing(error)) throw error; return null; });
  if (!file) {
    if (!await ensureMedia(env.DB)) return json({ error: 'Not found' }, 404);
    file = await renderDrawing(env.DB, id).catch(error => { if (!missing(error)) throw error; return null; });
    if (!file) return json({ error: 'Not found' }, 404);
    remember(`drawing:${id}`, file);
  }
  return fileResponse(request, file, `rocky-drawing-${id}-${slug(file.meta.topic)}.png`, new URL(request.url).searchParams.has('download'));
}

async function serveTune(request, env, id) {
  const file = await loadFile(env.DB, 'tune', id).catch(error => { if (!missing(error)) throw error; return null; });
  if (file) return fileResponse(request, file, `rocky-tune-${id}-${slug(file.meta.title)}.mp3`, new URL(request.url).searchParams.has('download'));
  const tune = await env.DB.prepare('SELECT id FROM tunes WHERE id = ?').bind(id).first().catch(() => null);
  return json({ error: tune ? 'This tune is still being recorded. Try again in a minute.' : 'Not found' }, 404, tune ? { 'Retry-After': '60' } : {});
}

async function readBytes(request, limit) {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > limit) return null;
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) { await reader.cancel(); return null; }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.length; }
  return bytes;
}

// A browser has mastered a tune and sends the MP3. Accepted once per tune, only if it is a clean mono 22.05 kHz 64 kbps MP3
// whose length matches the score.
async function acceptMp3(request, env, id) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, { Allow: 'POST' });
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return json({ error: 'Cross-origin request' }, 403);
  if (!/^audio\/mpeg\b/i.test(request.headers.get('content-type') ?? '')) return json({ error: 'Send audio/mpeg' }, 415);
  const tune = await env.DB.prepare('SELECT id, title, seconds FROM tunes WHERE id = ?').bind(id).first().catch(() => null);
  if (!tune) return json({ error: 'Not found' }, 404);
  if (await env.DB.prepare("SELECT 1 AS found FROM media_files WHERE kind = 'tune' AND ref = ?").bind(id).first('found')) return json({ error: 'Already recorded' }, 409);
  const bytes = await readBytes(request, MAX_MP3_BYTES);
  if (!bytes) return json({ error: 'File too large or empty' }, 413);
  const info = inspectMp3(bytes);
  if (!info || !info.clean || info.sampleRate !== TUNE.sampleRate || info.channels !== 1 || info.kbps !== TUNE.kbps || Math.abs(info.seconds - tune.seconds) > 0.8) {
    return json({ error: 'That is not the MP3 this tune needs' }, 422);
  }
  const meta = { title: tune.title, seconds: Math.round(info.seconds * 10) / 10 };
  if (!await storeFile(env.DB, { kind: 'tune', ref: id, type: types.tune, bytes, meta })) return json({ error: 'Already recorded' }, 409);
  return json({ ok: true, id, bytes: bytes.length, seconds: meta.seconds, mp3: `/media/music/${id}.mp3` }, 201);
}

const count = (value, fallback, max) => Math.max(0, Math.min(max, Number.parseInt(value, 10) || fallback));
const parseJson = text => { try { return JSON.parse(text); } catch { return {}; } };

// Everything the Gallery tab needs: the drawings (live ones plus the PNG archive of older ones) and the tunes.
export async function galleryReport(db, { drawings = 60, tunes = 40 } = {}) {
  if (!await ensureMedia(db)) return { drawings: [], tunes: [], totals: { drawings: 0, tunes: 0 }, limits: { tunesPerDay: TUNES_PER_DAY } };
  const [live, filed, filedCount, tuneRows, tuneCount, mastered] = await db.batch([
    db.prepare('SELECT id, slot, topic, interest, motif, caption, why, source_url AS source, created_at AS createdAt FROM drawings ORDER BY id DESC LIMIT ?').bind(drawings),
    db.prepare("SELECT ref AS id, meta, created_at AS createdAt FROM media_files WHERE kind = 'drawing' ORDER BY ref DESC LIMIT ?").bind(drawings),
    db.prepare("SELECT COUNT(*) AS n FROM media_files WHERE kind = 'drawing'"),
    db.prepare('SELECT id, title, topic, interest, hobby, mood, musical_key AS musicalKey, tempo, seconds, why, created_at AS createdAt FROM tunes ORDER BY id DESC LIMIT ?').bind(tunes),
    db.prepare('SELECT COUNT(*) AS n FROM tunes'),
    db.prepare("SELECT ref FROM media_files WHERE kind = 'tune' ORDER BY ref DESC LIMIT ?").bind(tunes)
  ]).catch(error => { if (missing(error)) return [{}, {}, {}, {}, {}, {}]; throw error; });
  const rendered = new Set((filed.results ?? []).map(row => row.id));
  const byId = new Map();
  for (const row of filed.results ?? []) byId.set(row.id, { id: row.id, ...parseJson(row.meta), createdAt: row.createdAt });
  for (const row of live.results ?? []) byId.set(row.id, row);
  const earlierDrawings = new Map([...byId.values()].map(item=>[item.slot,item.id]));
  const list = [...byId.values()].sort((a, b) => b.id - a.id).slice(0, drawings).map(item => ({
    id: item.id, topic: item.topic, interest: item.interest ?? null, caption: item.caption, why: item.why ?? null, createdAt: item.createdAt,
    painting:item.motif?.startsWith('painting-') ?? false, study:artStudyFor(item.motif), source:item.source ?? null,
    ready:rendered.has(item.id), png:`/media/drawings/${item.id}.png`, download:`/media/drawings/${item.id}.png?download=1`
  }));
  for (const item of list) {
    const earlier=earlierDrawings.get(item.study?.previousSlot);
    if (earlier) item.previousDrawing='/media/drawings/'+earlier+'.png';
  }
  const done = new Set((mastered.results ?? []).map(row => row.ref));
  const songs = (tuneRows.results ?? []).map(row => ({ ...row, ready: done.has(row.id),
    mp3: done.has(row.id) ? `/media/music/${row.id}.mp3` : null, download: done.has(row.id) ? `/media/music/${row.id}.mp3?download=1` : null }));
  return { storage: 'd1', drawings: list, tunes: songs, totals: { drawings: Math.max(filedCount.results?.[0]?.n ?? 0, list.length), tunes: tuneCount.results?.[0]?.n ?? 0 },
    limits: { tunesPerDay: TUNES_PER_DAY } };
}

async function pendingTunes(db) {
  const rows = await db.prepare("SELECT id, title, seconds, score FROM tunes WHERE id NOT IN (SELECT ref FROM media_files WHERE kind = 'tune') ORDER BY id DESC LIMIT 2").all()
    .catch(error => { if (missing(error)) return { results: [] }; throw error; });
  return (rows.results ?? []).flatMap(row => {
    const score = parseJson(row.score);
    return validScore(score) ? [{ id: row.id, title: row.title, seconds: row.seconds, score }] : [];
  });
}

// The Worker's side of /media/* and the gallery APIs. Returns null for anything that isn't ours.
export async function mediaRoutes(request, env) {
  const { pathname, searchParams } = new URL(request.url);
  const file = /^\/media\/(drawings\/(\d{1,9})\.png|music\/(\d{1,9})\.mp3)$/.exec(pathname);
  const upload = /^\/api\/rocky\/music\/(\d{1,9})\/mp3$/.exec(pathname);
  if (!file && !upload && pathname !== '/api/rocky/gallery' && pathname !== '/api/rocky/music/pending') return null;
  try {
    if (upload) return await acceptMp3(request, env, Number(upload[1]));
    if (!['GET', 'HEAD'].includes(request.method)) return json({ error: 'Method not allowed' }, 405, { Allow: 'GET, HEAD' });
    let response;
    if (file) response = file[2] ? await serveDrawing(request, env, Number(file[2])) : await serveTune(request, env, Number(file[3]));
    else if (pathname === '/api/rocky/music/pending') response = json({ tunes: await pendingTunes(env.DB) });
    else response = json(await galleryReport(env.DB, { drawings: count(searchParams.get('drawings'), 60, 120), tunes: count(searchParams.get('tunes'), 40, 80) }), 200, { 'Cache-Control': 'public, max-age=15' });
    return request.method === 'HEAD' && !file ? new Response(null, response) : response;
  } catch (error) {
    console.error('Media request failed', error?.name, error?.message);
    return json({ error: 'Media temporarily unavailable' }, 503);
  }
}

// Runs on its own cron so it never competes with the tick for CPU: renders the oldest drawing without a PNG (one per run,
// so none rotates off the wall before it is filed), and trims the archive.
export async function mediaUpkeep(env) {
  const db = env.DB;
  if (!await ensureMedia(db).catch(() => false)) return { rendered: null };
  let rendered = null;
  const next = await db.prepare("SELECT id FROM drawings WHERE id NOT IN (SELECT ref FROM media_files WHERE kind = 'drawing') ORDER BY id ASC LIMIT 1").first('id').catch(() => null);
  if (next) {
    const file = await renderDrawing(db, next).catch(error => { console.warn('PNG render failed', error?.message); return null; });
    if (file) rendered = next;
  }
  await db.batch([
    db.prepare("DELETE FROM media_chunks WHERE kind = 'drawing' AND ref < (SELECT MIN(ref) FROM (SELECT ref FROM media_files WHERE kind = 'drawing' ORDER BY ref DESC LIMIT ?))").bind(DRAWINGS_KEPT),
    db.prepare("DELETE FROM media_chunks WHERE kind = 'tune' AND ref < (SELECT MIN(ref) FROM (SELECT ref FROM media_files WHERE kind = 'tune' ORDER BY ref DESC LIMIT ?))").bind(TUNES_KEPT),
    db.prepare("DELETE FROM media_files WHERE kind = 'drawing' AND ref < (SELECT MIN(ref) FROM (SELECT ref FROM media_files WHERE kind = 'drawing' ORDER BY ref DESC LIMIT ?))").bind(DRAWINGS_KEPT),
    db.prepare("DELETE FROM media_files WHERE kind = 'tune' AND ref < (SELECT MIN(ref) FROM (SELECT ref FROM media_files WHERE kind = 'tune' ORDER BY ref DESC LIMIT ?))").bind(TUNES_KEPT),
    db.prepare('DELETE FROM tunes WHERE id NOT IN (SELECT id FROM tunes ORDER BY id DESC LIMIT ?)').bind(TUNES_KEPT)
  ]).catch(() => {});
  return { rendered };
}
