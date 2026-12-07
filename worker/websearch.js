import { readLimited } from './limits.js';
import { reserveBudget } from './research.js';

// Live web search for chat.
//
// Default (no key, no cost): Wikipedia, plus Hacker News for news-style questions. Both are free, keyless public APIs. Wikimedia asks for a descriptive User-Agent and low request rates; both are respected here.
//   https://api.wikimedia.org/wiki/Documentation  ·  https://hn.algolia.com/api
// Optional upgrade: if the Worker secret BRAVE_SEARCH_API_KEY is set, Brave Search is tried first and the free sources
// are the fallback. Brave's terms forbid storing or caching its results beyond transient use, so no search results are
// ever written to D1: it only counts searches. The tiny in-memory map below dies with the isolate.
export const webLimits = Object.freeze({
  dailySearches: 20,      // Brave chat searches per UTC day, on top of the 8/day scheduled research uses
  monthlySearches: 600,   // Brave chat searches per UTC month, which with research stays under the $5 credit (~1,000)
  freeDailySearches: 400, // free-source chat searches per UTC day, a courtesy cap to avoid hammering volunteer APIs
  results: 3,
  maxBytes: 48 * 1024,
  timeoutMs: 3000,
  freeTimeoutMs: 4000,
  visitorCooldownMs: 8000,
  visitorPerDay: 10,
  dedupeMs: 60_000,
  backoffMs: 10 * 60_000
});
export const userAgent = 'RockyLand/1.0 (https://github.com/curlyordie/rocky_land; chat lookups)';

const recent = new Map();
const visitors = new Map();
let pausedUntil = 0;

export const resetWebSearch = () => { recent.clear(); visitors.clear(); pausedUntil = 0; };

const clean = (value, limit) => typeof value === 'string'
  ? value.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, limit) : '';

export function normalizeResults(payload, limit = webLimits.results) {
  const found = [];
  for (const result of payload?.web?.results ?? []) {
    if (found.length >= limit) break;
    let url;
    try { url = new URL(result?.url); } catch { continue; }
    if (url.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.')) continue;
    const snippet = clean(result.description, 240);
    if (snippet.length < 30) continue;
    const host = url.hostname.replace(/^www\./, '');
    found.push({ title: clean(result.title, 90) || host, host, url: url.href, snippet, provider: 'Brave Search' });
  }
  return found;
}

export function wantsWeb(question, info) {
  const text = question.trim();
  if (/\b(how are you|how do you feel|your (mood|name|personality|hobbies|hobby|interests)|what do you (do for fun|like)|who are you|hobbies|pastimes|free time|are you (ok|real|a robot)|hungry|thirsty|tired|drunk|sober|asleep|awake|your (house|home|bed|dog|shopping)|going to (the )?(shop|supermarket|bed|sleep)|been shopping|rocky.?s house|kennel)\b/i.test(text)) return false;
  if (/\b(search|google|look\s?up|look it up|online|on the web|news)\b/i.test(text)) return true;
  if (info.explicit || info.general) return false;
  // Opinions and advice are for Rocky to give, not for Wikipedia to answer.
  if (/\b(do you|would you|are you|did you|should (?:i|we|you)|what do you think|your (?:opinion|view|favou?rite)|why (?:do|did|would) you|how do you)\b/i.test(text)) return false;
  return /\b(latest|current|currently|today|tonight|this (week|year|month)|right now|price of|weather|score|released?|who won|2025|2026)\b/i.test(text) ||
    /^(who|what|when|where|which|why|how (many|much|old|tall|far|long|do|does|did|to))\b/i.test(text) || /\?$/.test(text);
}

function throttled(visitor, now) {
  const entry = visitors.get(visitor) ?? { last: 0, count: 0 };
  if (now - entry.last < webLimits.visitorCooldownMs || entry.count >= webLimits.visitorPerDay) return true;
  visitors.set(visitor, { last: now, count: entry.count + 1 });
  if (visitors.size > 500) visitors.delete(visitors.keys().next().value);
  return false;
}

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = text => text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, code) => {
  if (code[0] === '#') {
    const value = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return Number.isFinite(value) && value > 0 && value < 0x10ffff ? String.fromCodePoint(value) : match;
  }
  return entities[code.toLowerCase()] ?? match;
});
const plain = (value, limit) => decode(clean(value, limit * 2)).slice(0, limit);

const newsIntent = /\b(news|latest|today|tonight|this (week|month)|right now|recent|recently|breaking|headlines|happening)\b/i;
const fillers = new Set(('who whos what whats when where which why how is are was were do does did can could would you your tell me ' +
  'about search google look lookup up find info information on online web latest news current currently today tonight ' +
  'right now recent recently breaking headlines happening please a an the for it').split(' '));

// Turns a chat question into keywords: "Search for the latest Mars rover news?" becomes "mars rover".
export function topicQuery(question) {
  const words = (question.toLowerCase().replace(/[’']s\b/g, '').match(/[\p{L}\p{N}][\p{L}\p{N}.\-]*/gu) ?? []);
  const kept = words.filter(word => !fillers.has(word));
  return (kept.length ? kept : words).join(' ').slice(0, 100);
}

async function getJson(request, url, timeout, extra = {}) {
  const response = await request(url, {
    method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(timeout),
    headers: { Accept: 'application/json', 'User-Agent': userAgent, ...extra }
  });
  // redirect: 'manual' means a 3xx comes back as-is; none of these APIs should redirect, so treat it as a failure.
  if (!response.ok || response.status >= 300 || Number(response.headers.get('content-length')) > webLimits.maxBytes) {
    await response.body?.cancel();
    throw new Error('Provider unavailable');
  }
  return JSON.parse(await readLimited(response.body, webLimits.maxBytes));
}

async function wikipedia(query, request, timeout) {
  const endpoint = new URL('https://en.wikipedia.org/w/api.php');
  endpoint.search = new URLSearchParams({
    action: 'query', generator: 'search', gsrsearch: query, gsrlimit: '4', gsrnamespace: '0', prop: 'extracts|info',
    exintro: '1', explaintext: '1', exsentences: '2', exlimit: '4', inprop: 'url', format: 'json', formatversion: '2'
  }).toString();
  const data = await getJson(request, endpoint.toString(), timeout);
  return (data.query?.pages ?? []).sort((a, b) => (a.index ?? 9) - (b.index ?? 9)).flatMap(page => {
    const snippet = plain(page.extract, 300);
    if (snippet.length < 30 || /\b(may|can) (also )?refer to\b/i.test(snippet.slice(0, 160)) || typeof page.fullurl !== 'string') return [];
    return [{ title: plain(page.title, 90), host: 'en.wikipedia.org', url: page.fullurl, snippet, provider: 'Wikipedia' }];
  });
}

async function hackerNews(query, request, timeout, now) {
  const endpoint = new URL('https://hn.algolia.com/api/v1/search');
  endpoint.search = new URLSearchParams({
    query, tags: 'story', hitsPerPage: '3', restrictSearchableAttributes: 'title',
    numericFilters: `created_at_i>${Math.floor(now / 1000) - 365 * 86400},points>5`
  }).toString();
  const data = await getJson(request, endpoint.toString(), timeout);
  return (data.hits ?? []).flatMap(hit => {
    const title = plain(hit.title, 120);
    if (!title || !/^\d+$/.test(String(hit.objectID))) return [];
    let domain = '';
    try { domain = new URL(hit.url).hostname.replace(/^www\./, ''); } catch { /* text post */ }
    const date = typeof hit.created_at === 'string' ? hit.created_at.slice(0, 10) : '';
    return [{ title, host: 'news.ycombinator.com', url: 'https://news.ycombinator.com/item?id=' + hit.objectID,
      snippet: `${date}: “${title}”${domain ? ' (' + domain + ')' : ''}, ${hit.points ?? 0} points and ${hit.num_comments ?? 0} comments on Hacker News.`,
      provider: 'Hacker News' }];
  });
}

// Free, keyless search. Sources run in parallel and one failing never blocks the other.
export async function freeSearch(question, { request = fetch, now = Date.now() } = {}) {
  const query = topicQuery(question) || question.slice(0, 100);
  const news = newsIntent.test(question);
  const timeout = webLimits.freeTimeoutMs;
  const [wiki, hn] = await Promise.allSettled([
    wikipedia(query, request, timeout),
    news ? hackerNews(query, request, timeout, now) : Promise.resolve([])
  ]);
  const list = settled => settled.status === 'fulfilled' ? settled.value : [];
  const [pages, posts] = [list(wiki), list(hn)];
  // For news-style questions lead with the freshest source, but keep the encyclopedia entry for background.
  const order = news ? [pages[0], posts[0], posts[1], pages[1]] : [pages[0], pages[1], pages[2]];
  const results = order.filter(Boolean).slice(0, webLimits.results);
  return { results, failed: !results.length };
}

async function braveSearch(env, query, request, now) {
  if (now < pausedUntil) return { state: 'paused', results: [] };
  if (!await reserveBudget(env.DB, 'chatweb', webLimits.dailySearches, 'day') ||
      !await reserveBudget(env.DB, 'chatweb', webLimits.monthlySearches, 'month')) return { state: 'budget', results: [] };
  try {
    const endpoint = new URL('https://api.search.brave.com/res/v1/web/search');
    endpoint.search = new URLSearchParams({
      q: query, count: String(webLimits.results), search_lang: 'en', safesearch: 'strict',
      text_decorations: 'false', result_filter: 'web', extra_snippets: 'false'
    }).toString();
    const response = await request(endpoint.toString(), {
      method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(webLimits.timeoutMs),
      headers: { Accept: 'application/json', 'X-Subscription-Token': env.BRAVE_SEARCH_API_KEY }
    });
    if ([401, 402, 403, 422, 429].includes(response.status)) {
      // Quota/credit/key problems will not fix themselves in seconds. A plain per-second 429 retries on the next question.
      const body = await response.text().then(text => text.slice(0, 400)).catch(() => '');
      if (!/RATE_LIMITED/.test(body)) pausedUntil = now + webLimits.backoffMs;
      return { state: 'paused', results: [] };
    }
    if (!response.ok || response.status >= 300 || Number(response.headers.get('content-length')) > webLimits.maxBytes) {
      await response.body?.cancel();
      return { state: 'error', results: [] };
    }
    const results = normalizeResults(JSON.parse(await readLimited(response.body, webLimits.maxBytes)));
    return results.length ? { state: 'ok', results } : { state: 'error', results: [] };
  } catch {
    return { state: 'error', results: [] };
  }
}

// Returns { state, results }. state: 'ok' | 'off' | 'throttled' | 'budget' | 'error'.
// Never throws, so chat always has the notebook to fall back on.
export async function searchWeb(env, question, { visitor = 'local', request = fetch, now = Date.now() } = {}) {
  const query = question.replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!query) return { state: 'off', results: [] };
  const cached = recent.get(query.toLowerCase());
  if (cached && now - cached.at < webLimits.dedupeMs) return { state: 'ok', results: cached.results };
  if (throttled(visitor, now)) return { state: 'throttled', results: [] };
  let outcome = { state: 'error', results: [] };
  if (typeof env.BRAVE_SEARCH_API_KEY === 'string' && env.BRAVE_SEARCH_API_KEY) {
    outcome = await braveSearch(env, query, request, now);
  }
    if (!outcome.results.length) {
    if (!await reserveBudget(env.DB, 'chatfree', webLimits.freeDailySearches, 'day')) return { state: 'budget', results: [] };
    const free = await freeSearch(query, { request, now });
    outcome = free.results.length ? { state: 'ok', results: free.results } : { state: 'error', results: [] };
  }
  if (outcome.results.length) {
    recent.set(query.toLowerCase(), { at: now, results: outcome.results });
    if (recent.size > 50) recent.delete(recent.keys().next().value);
  }
  return outcome;
}
