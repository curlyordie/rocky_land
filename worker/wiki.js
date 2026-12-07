import { readLimited } from './limits.js';

// Shared Wikipedia plumbing for the research cron and the deep dives. Free, keyless, one descriptive User-Agent.
export const origin = 'https://en.wikipedia.org';
export const maxBytes = 32 * 1024;
export const scoredBytes = 110 * 1024;  // pages fetched with categories and pageviews are bigger
export const fullTextBytes = 190 * 1024; // a whole article, to read its sections
export const ua = 'RockyLand/1.0 (https://github.com/curlyordie/rocky_land)';

export const mixOf = (slot, salt) => (Math.imul((slot ^ (salt * 104729)) >>> 0, 2654435761) >>> 0) / 4294967296;

// Cloudflare Workers only accepts redirect 'follow' or 'manual'. 'error' throws, which used to send every
// scheduled lookup silently to the built-in fallback notes. A 3xx under 'manual' is treated as a failed lookup.
export async function fetchJson(request, url, limit = maxBytes, timeout = 3600) {
  const response = await request(url, {
    method: 'GET', headers: { Accept: 'application/json', 'User-Agent': ua },
    redirect: 'manual', signal: AbortSignal.timeout(timeout)
  });
  if (!response.ok || response.status >= 300 || response.redirected || !/^application\/json\b/i.test(response.headers.get('content-type') ?? '') ||
      Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    throw new Error('Wikipedia unavailable (' + response.status + ')');
  }
  return JSON.parse(await readLimited(response.body, limit));
}

export async function wikiJson(request, params, timeout = 3600, limit = maxBytes) {
  const endpoint = new URL('/w/api.php', origin);
  endpoint.search = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params }).toString();
  return fetchJson(request, endpoint.toString(), limit, timeout);
}

// The free signals used to judge how specific a page is: short description, visible categories, length, readers per day.
export const scoreProps = { prop: 'extracts|description|categories|info|pageviews', clshow: '!hidden', cllimit: 'max', pvipdays: '7' };
export const signalProps = { prop: 'description|categories|info|pageviews', clshow: '!hidden', cllimit: 'max', pvipdays: '7' };

export function excerpt(text, passage = 0) {
  const clean = text.slice(0, 1200).replace(/\s+/g, ' ').trim();
  const sentences = new Intl.Segmenter('en', { granularity: 'sentence' }).segment(clean)[Symbol.iterator]();
  let segment = sentences.next().value?.segment ?? clean;
  for (let i = 0; i < passage; i++) segment = sentences.next().value?.segment ?? segment;
  segment = segment.trim();
  return segment.length <= 420 ? segment : segment.slice(0, 416).trimEnd() + '…';
}

export const articleUrl = slug => origin + '/wiki/' + encodeURIComponent(slug).replace(/%2F/g, '/').replace(/%3A/g, ':');

export const slugOf = url => {
  const part = String(url).split('/wiki/')[1] ?? '';
  try { return decodeURIComponent(part).replace(/#.*$/, ''); } catch { return part.replace(/#.*$/, ''); }
};
