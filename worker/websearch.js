import { readLimited } from './limits.js';
import { reserveBudget } from './research.js';

// Live web search for chat, using the Brave Search API (https://api-dashboard.search.brave.com/documentation).
// The API key is a Worker secret (BRAVE_SEARCH_API_KEY) and is only ever sent to api.search.brave.com.
// Brave's terms forbid storing or caching search results beyond transient use, so nothing here is written to D1:
// D1 only counts how many searches were made. The tiny in-memory map below dies with the isolate.
export const webLimits = Object.freeze({
  dailySearches: 20,     // chat searches per UTC day, on top of the 8/day the scheduled research uses
  monthlySearches: 600,  // chat searches per UTC month; with research that stays under the 1,000 the $5 credit covers
  results: 3,
  maxBytes: 48 * 1024,
  timeoutMs: 3000,
  visitorCooldownMs: 8000,
  visitorPerDay: 8,
  dedupeMs: 60_000,
  backoffMs: 10 * 60_000
});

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
    found.push({ title: clean(result.title, 90) || host, host, url: url.href, snippet });
  }
  return found;
}

export function wantsWeb(question, info) {
  const text = question.trim();
  if (/\b(how are you|how do you feel|your (mood|name|personality)|who are you|are you (ok|real|a robot)|hungry|thirsty|tired|drunk|sober)\b/i.test(text)) return false;
  if (/\b(search|google|look\s?up|look it up|online|on the web|news)\b/i.test(text)) return true;
  if (info.explicit || info.general) return false;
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

// Returns { state, results }. state: 'ok' | 'off' | 'throttled' | 'budget' | 'paused' | 'error'.
// Never throws, so chat always has the notebook to fall back on.
export async function searchWeb(env, question, { visitor = 'local', request = fetch, now = Date.now() } = {}) {
  const key = env.BRAVE_SEARCH_API_KEY;
  if (!key || typeof key !== 'string') return { state: 'off', results: [] };
  const query = question.replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!query) return { state: 'off', results: [] };
  if (now < pausedUntil) return { state: 'paused', results: [] };
  const cached = recent.get(query.toLowerCase());
  if (cached && now - cached.at < webLimits.dedupeMs) return { state: 'ok', results: cached.results };
  if (throttled(visitor, now)) return { state: 'throttled', results: [] };
  if (!await reserveBudget(env.DB, 'chatweb', webLimits.dailySearches, 'day') ||
      !await reserveBudget(env.DB, 'chatweb', webLimits.monthlySearches, 'month')) return { state: 'budget', results: [] };
  try {
    const endpoint = new URL('https://api.search.brave.com/res/v1/web/search');
    endpoint.search = new URLSearchParams({
      q: query, count: String(webLimits.results), search_lang: 'en', safesearch: 'strict',
      text_decorations: 'false', result_filter: 'web', extra_snippets: 'false'
    }).toString();
    const response = await request(endpoint.toString(), {
      method: 'GET', redirect: 'error', signal: AbortSignal.timeout(webLimits.timeoutMs),
      headers: { Accept: 'application/json', 'X-Subscription-Token': key }
    });
    if (response.status === 429 || response.status === 402 || response.status === 401 || response.status === 403 || response.status === 422) {
      // Quota/credit/key problems will not fix themselves in seconds. A plain per-second 429 retries on the next question.
      const body = await response.text().then(text => text.slice(0, 400)).catch(() => '');
      if (!/RATE_LIMITED/.test(body)) pausedUntil = now + webLimits.backoffMs;
      return { state: 'paused', results: [] };
    }
    if (!response.ok || Number(response.headers.get('content-length')) > webLimits.maxBytes) {
      await response.body?.cancel();
      return { state: 'error', results: [] };
    }
    const results = normalizeResults(JSON.parse(await readLimited(response.body, webLimits.maxBytes)));
    if (!results.length) return { state: 'error', results: [] };
    recent.set(query.toLowerCase(), { at: now, results });
    if (recent.size > 50) recent.delete(recent.keys().next().value);
    return { state: 'ok', results };
  } catch {
    return { state: 'error', results: [] };
  }
}
