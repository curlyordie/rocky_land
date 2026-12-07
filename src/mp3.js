// Mastering: score -> samples -> MP3 file (with an ID3 tag), entirely in JavaScript so it runs in any browser or Node.
import { renderTune, TUNE } from './music.js';

const latin1 = text => Array.from(String(text).normalize('NFKD').replace(/[^\x20-\x7e]/g, '')).map(ch => ch.charCodeAt(0));
function frame(id, text) {
  const body = [0, ...latin1(text).slice(0, 120)];
  return [...id.split('').map(ch => ch.charCodeAt(0)), (body.length >>> 24) & 255, (body.length >>> 16) & 255, (body.length >>> 8) & 255, body.length & 255, 0, 0, ...body];
}
export function id3Tag({ title, artist = 'Rocky', album = 'Rocky Land' }) {
  const frames = [...frame('TIT2', title), ...frame('TPE1', artist), ...frame('TALB', album)];
  const n = frames.length;
  return new Uint8Array([0x49, 0x44, 0x33, 3, 0, 0, (n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127, ...frames]);
}

export async function encodeMp3(samples, { title = 'Untitled', sampleRate = TUNE.sampleRate, kbps = TUNE.kbps, yieldNow, onProgress } = {}) {
  const { Mp3Encoder } = await import('@breezystack/lamejs');
  const encoder = new Mp3Encoder(1, sampleRate, kbps);
  const parts = [id3Tag({ title })];
  const block = 1152 * 8;
  const pcm = new Int16Array(block);
  for (let from = 0; from < samples.length; from += block) {
    const size = Math.min(block, samples.length - from);
    for (let i = 0; i < size; i++) pcm[i] = Math.max(-32768, Math.min(32767, Math.round(samples[from + i] * 32767)));
    const out = encoder.encodeBuffer(size === block ? pcm : pcm.subarray(0, size));
    if (out.length) parts.push(new Uint8Array(out));
    if (yieldNow && (from / block) % 6 === 5) { await yieldNow(); onProgress?.(from / samples.length); }
  }
  const tail = encoder.flush();
  if (tail.length) parts.push(new Uint8Array(tail));
  const bytes = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of parts) { bytes.set(part, at); at += part.length; }
  return bytes;
}

export async function masterTune(tune, hooks = {}) {
  const samples = await renderTune(tune.score, { yieldNow: hooks.yieldNow });
  return encodeMp3(samples, { title: tune.title, ...hooks });
}
