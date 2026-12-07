import { landmarks, studyVenues } from '../src/world-config.js';
import { readLimited } from './limits.js';
import { chooseTopic, dynamicTopic, pickMode, safeToRead, selectable } from './topics.js';
import { interestLabels, seekWords } from './interests.js';
import { loadGuidance } from './guidance.js';

const articles = {
  relay: [['Wireless mesh network','Wireless_mesh_network'], ['Bulletin board system','Bulletin_board_system'], ['Domain Name System','Domain_Name_System']],
  university: [['Aperture','Aperture'], ['Urban heat island','Urban_heat_island'], ['Light-emitting diode','Light-emitting_diode']],
  kitchen: [['Umami','Umami'], ['Starch gelatinization','Starch_gelatinization'], ['Lactic acid fermentation','Lactic_acid_fermentation']],
  pub: [['Syncopation','Syncopation'], ['Ephemera','Ephemera'], ['Octave','Octave']],
  diner: [['Coffee extraction','Coffee_extraction'], ['Coffee preparation','Coffee_preparation'], ['Olfaction','Olfaction']]
};

const maxBytes = 32 * 1024;
const origin = 'https://en.wikipedia.org';

export function topicAt(location, slot, choice, interest) {
  if (!Object.hasOwn(articles, location)) return null;
  const interestVenue = { networks:'relay', science:'university', cooking:'kitchen', music:'pub', coffee:'diner' };
  location = interestVenue[interest] ?? location;
  const index = choice ?? Math.floor(slot / studyVenues.length) % articles[location].length;
  const [title, slug] = articles[location][index];
  const [activity, note] = landmarks[location].lessons[index];
  return { title, slug, activity, note, passage: Math.floor(slot / (studyVenues.length * 3)) % 3 };
}

const ua = 'RockyLand/1.0 (https://github.com/curlyordie/rocky_land)';

// Cloudflare Workers only accepts redirect 'follow' or 'manual'. 'error' throws, which used to send every
// scheduled lookup silently to the built-in fallback notes. A 3xx under 'manual' is treated as a failed lookup.
async function fetchJson(request, url, limit = maxBytes, timeout = 3600) {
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

async function wikiJson(request, params, timeout = 3600) {
  const endpoint = new URL('/w/api.php', origin);
  endpoint.search = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params }).toString();
  return fetchJson(request, endpoint.toString(), maxBytes, timeout);
}

function excerpt(text, passage = 0) {
  const clean = text.slice(0, 1200).replace(/\s+/g, ' ').trim();
  const sentences = new Intl.Segmenter('en', { granularity: 'sentence' }).segment(clean)[Symbol.iterator]();
  let segment = sentences.next().value?.segment ?? clean;
  for (let i = 0; i < passage; i++) segment = sentences.next().value?.segment ?? segment;
  segment = segment.trim();
  return segment.length <= 420 ? segment : segment.slice(0, 416).trimEnd() + '…';
}

const articleUrl = slug => origin + '/wiki/' + encodeURIComponent(slug).replace(/%2F/g, '/').replace(/%3A/g, ':');

// Turns a page list from the Wikipedia API into readable candidates, dropping stubs, lists, skipped pages and anything unsafe.
function candidates(pages, skip, minLength = 200) {
  const options = [];
  for (const page of [...pages].sort((a, b) => (a.index ?? 99) - (b.index ?? 99))) {
    const text = typeof page.extract === 'string' ? page.extract.replace(/\s+/g, ' ').trim() : '';
    const slug = typeof page.title === 'string' ? page.title.replace(/ /g, '_') : '';
    if (!slug || text.length < minLength || /\b(may|can) (also )?refer to\b/i.test(text.slice(0, 160)) ||
        /^(List|Lists|Index|Outline) of\b/i.test(page.title) || !safeToRead(page.title, text) || skip.has(slug) ||
        skip.avoid?.(page.title + ' ' + text.slice(0, 300))) continue;
    options.push({ source: page.title + ' · Wikipedia', title: page.title, slug, url: articleUrl(slug), observation: excerpt(text, 0), fixture: 0 });
  }
  return options;
}
const choose = (options, salt, spread = 4) => options.length ? options[Math.abs(Math.floor(salt)) % Math.min(options.length, spread)] : null;

async function searchPages(request, search, skip, salt, extra = {}, spread = 4) {
  try {
    const data = await wikiJson(request, {
      generator: 'search', gsrsearch: search, gsrnamespace: '0', gsrlimit: '12', prop: 'extracts', exintro: '1',
      explaintext: '1', exchars: '700', exlimit: '12', ...extra
    });
    return choose(candidates(data.query?.pages ?? [], skip), salt, spread);
  } catch (error) {
    console.warn('Wikipedia search failed', search.slice(0, 40), error?.message);
    return null;
  }
}

// Any article at all. Mostly plain random pages, with a share drawn from the Featured and Good articles so a surprise is often worth reading.
async function randomArticle(request, skip = new Set(), salt = 0) {
  const roll = Math.abs(Math.floor(salt)) % 10;
  if (roll < 3) return searchPages(request, 'incategory:"Featured articles"', skip, salt, { gsrsort: 'random' }, 6);
  if (roll < 5) return searchPages(request, 'incategory:"Good articles"', skip, salt, { gsrsort: 'random' }, 6);
  try {
    const data = await wikiJson(request, {
      generator: 'random', grnnamespace: '0', grnlimit: '20', prop: 'extracts', exintro: '1', explaintext: '1', exchars: '700', exlimit: '20'
    });
    return choose(candidates(data.query?.pages ?? [], skip), salt, 6);
  } catch (error) {
    console.warn('Random article lookup failed', error?.message);
    return null;
  }
}

// Articles that Wikipedia's own search says are most like this one: the rabbit hole.
const relatedArticle = (request, title, skip = new Set(), salt = 0) => searchPages(request, 'morelike:' + title, skip, salt, {}, 4);
// A theme from one of his hobbies, from a random page of the results so it is not always the same top hit.
const searchArticle = (request, query, skip = new Set(), salt = 0) => searchPages(request, query, skip, salt, { gsroffset: String((Math.abs(Math.floor(salt)) % 6) * 12) }, 6);

// What the world is reading: current events, pop culture, anniversaries. One feed per day, kept in memory.
const feeds = new Map();
const notArticle = /^(Main_Page|Special:|Wikipedia:|Portal:|File:|Category:|Help:|Template:|Talk:|Deaths_in_|List_of_)/;
async function trendingArticle(request, skip = new Set(), salt = 0, now = Date.now()) {
  try {
    const day = new Date(now - 86400000).toISOString().slice(0, 10);
    let items = feeds.get(day);
    if (!items) {
      const data = await fetchJson(request, `${origin}/api/rest_v1/feed/featured/${day.replace(/-/g, '/')}`, 900 * 1024, 4000);
      const pages = [...(data.mostread?.articles ?? []), ...(data.tfa ? [data.tfa] : []), ...(data.onthisday ?? []).flatMap(event => event.pages ?? [])];
      items = pages.filter(page => typeof page?.title === 'string' && !notArticle.test(page.title) && typeof page.extract === 'string')
        .map(page => ({ title: page.normalizedtitle ?? page.title.replace(/_/g, ' '), extract: page.extract }));
      feeds.clear();
      feeds.set(day, items);
    }
    const options = candidates(items, skip, 90);
    return choose(options, salt * 7, 12);
  } catch (error) {
    console.warn('Trending lookup failed', error?.message);
    return null;
  }
}
export const resetFeeds = () => feeds.clear();

export async function collectVisitResearch(topic, live, request = fetch) {
  const url = `${origin}/wiki/${topic.slug}`;
  const source = topic.title + ' · Wikipedia';
  const fallback = { source, title: topic.title, url, observation: topic.note, fixture: 1 };
  if (!live) return fallback;
  try {
    const data = await wikiJson(request, {
      prop: 'extracts', exintro: '1', explaintext: '1', exchars: '1200', redirects: '1', titles: topic.slug
    });
    const page = data.query?.pages?.[0];
    if (page?.missing || typeof page?.extract !== 'string' || page.extract.trim().length < 30) return fallback;
    return { source, title: topic.title, url, observation: excerpt(page.extract, topic.passage ?? 0), fixture: 0 };
  } catch (error) {
    console.warn('Research lookup failed, using the local note:', topic.slug, error?.message);
    return fallback;
  }
}

const budgetSchema = `CREATE TABLE IF NOT EXISTS research_budget (
  utc_day TEXT NOT NULL,
  provider TEXT NOT NULL,
  used INTEGER NOT NULL CHECK (used > 0),
  PRIMARY KEY(utc_day,provider)
)`;

export async function reserveBudget(db, provider, cap, period = 'day') {
  if (!provider || !Number.isSafeInteger(cap) || cap < 1) return false;
  const key = period === 'month' ? "strftime('%Y-%m','now')" : "date('now')";
  const statement=()=>db.prepare(`
    INSERT INTO research_budget (utc_day,provider,used) VALUES (${key},?,1)
    ON CONFLICT(utc_day,provider) DO UPDATE SET used=used+1 WHERE used < ?
    RETURNING used
  `).bind(provider,cap).first();
  try {
    return !!await statement();
  } catch (error) {
    if (!/no such table: (?:main\.)?research_budget/i.test(error?.message ?? '')) return false;
    try {
      await db.prepare(budgetSchema).run();
      return !!await statement();
    } catch {
      return false;
    }
  }
}

export function reserveLookup(db, provider) {
  return reserveBudget(db, provider, provider==='wiki' ? 3500 : 0);
}

const slugOf = url => {
  const part = String(url).split('/wiki/')[1] ?? '';
  try { return decodeURIComponent(part); } catch { return part; }
};

// seen: slugs Rocky has already studied, newest first, so he never repeats a topic while there is something new.
export async function studyVisit(env, topic, plan, request = fetch, seen = []) {
  // A visit is a proper rabbit hole: a chain of 3 to 6 related articles (longer at the café or on a growing interest),
  // then a change of tack to something fresh. plan.depth fixes the chain length and turns the fresh pick off.
  const chain = plan.depth ?? Math.min(6, 3 + Math.floor(mixOf(plan.state?.slot ?? plan.slot ?? 0, 41) * 3) + (plan.location==='relay' || plan.deep ? 1 : 0));
  const depth = chain + (plan.depth === undefined ? 1 : 0);
  const findings = [];
  const explored = new Set([topic.slug, ...seen]);
  // Topics a visitor told him to steer clear of: filtered out of every article search and every topic pick in this visit.
  const avoid = plan.avoid ?? null;
  explored.avoid = avoid;
  const history = [...seen];
  const slot = plan.state?.slot ?? plan.slot ?? 0;
  const live = env.RESEARCH_MODE==='live';
  let requests = 0;
  const maxRequests = 34;
  const guarded = async (url, options) => {
    if (new URL(url).hostname !== 'en.wikipedia.org' || !await reserveLookup(env.DB, 'wiki')) throw new Error('Research allowance reached');
    // The free plan allows 50 outside requests per run; stay well inside it.
    if (++requests > maxRequests) throw new Error('Research request cap reached');
    return request(url, options);
  };
  const dynamic = async (kind, found) => {
    if (found.related || !live) return null;
    if (kind === 'random') return randomArticle(guarded, explored, slot + 3);
    if (kind === 'follow') return found.from ? relatedArticle(guarded, found.from, explored, slot) : null;
    if (kind === 'search') return found.query ? searchArticle(guarded, found.query, explored, slot) : null;
    if (kind === 'trending') return trendingArticle(guarded, explored, slot);
    if (kind === 'suggest') return found.query ? searchPages(guarded, found.query, explored, 0, {}, 1) : null;
    return null;
  };
  let current = topic;
  for (let step=0; step<depth; step++) {
    const kind = current.kind ?? (current.random ? 'random' : 'curated');
    let result = current.related ?? null;
    let fellBack = false;
    const wanted = current;
    if (!result && kind !== 'curated') {
      result = await dynamic(kind, current);
      if (!result) { fellBack = true; current = chooseTopic(plan.interest, slot + step * 31, history, avoid); }
    }
    const prior = findings.at(-1)?.title ?? null;
    try {
      result ??= await collectVisitResearch(current, live, guarded);
    } catch (error) {
      if (findings.length && /cap reached|allowance/.test(error?.message ?? '')) break;
      throw error;
    }
    findings.push({ question: current.activity, mode: fellBack ? 'curated' : kind, why: whyText(step, kind, wanted, fellBack, prior, current), ...result });
    const slug = result.url ? slugOf(result.url) : current.slug;
    explored.add(current.slug ?? slug); explored.add(slug); history.unshift(slug);
    if (step+1===depth) break;
    if (plan.depth === undefined && step+2===depth) {
      // Last article of the visit: change tack to something unrelated, from an area he is not already deep in.
      const area = selectable[Math.floor(mixOf(slot, 43) * selectable.length)];
      const roll = mixOf(slot, 44);
      current = live && roll < .45 ? dynamicTopic('random', area, { fresh: true }) : live && roll < .6 ? dynamicTopic('trending', area, { fresh: true })
        : { ...chooseTopic(area, slot + 91, history, avoid), fresh: true };
      continue;
    }
    // The follow-up is something genuinely related to what he just read, falling back to an unread topic in the same subject.
    const related = live ? await relatedArticle(guarded, result.title ?? current.title, explored, slot + step) : null;
    if (related) current = { title: related.title, slug: related.slug, activity: 'Following a thread from ' + (result.title ?? current.title), note: '', passage: 0, related, kind: 'follow' };
    else current = chooseTopic(plan.interest, slot + step + 1, history, avoid);
  }
  return { location:plan.location, interest:plan.interest, findings };
}

const label = id => interestLabels[id] ?? id;
function whyText(step, kind, topic, fellBack, prior, actual = topic) {
  if (topic.fresh && step > 0) return `Changed tack for a fresh curiosity pick: ${kind === 'random' ? 'any random article' : kind === 'trending' ? 'what the world is reading' : label(topic.interest)}`;
  if (step > 0 && kind === 'follow') return `Followed a thread from “${prior}”`;
  if (step > 0) return `Kept going in ${label(topic.interest)}, nothing there he had read yet`;
  const base = { suggest: `You asked me to look into “${topic.query}”${topic.reason ? ' (' + topic.reason + ')' : ''}, so I started there`, follow: `Followed a link from “${topic.from}”, something he liked earlier`,
    search: `Digging into his ${topic.hobby ?? 'favourite'} hobby: searched “${topic.query}”`,
    trending: 'Catching up on what the world is reading today', random: 'Random pick: opened any article to see what turns up',
    curated: `Curiosity pick in ${label(topic.interest)}, something he had never read` }[kind];
  return fellBack ? `${base} (nothing turned up, so he picked from ${label(actual.interest)} instead)` : base;
}

const mixOf = (slot, salt) => (Math.imul((slot ^ (salt * 104729)) >>> 0, 2654435761) >>> 0) / 4294967296;
const oneOf = (list, slot, salt) => list.length ? list[Math.floor(mixOf(slot, salt) * list.length)] : null;

// Picks what Rocky reads this visit. He may follow a thread from something he liked, dig into a hobby, read a random
// article, catch up on the news, or take one of the subject areas, always avoiding anything he has already read.
export async function pickTopic(db, slot, plan, profile = null) {
  const seen = await studiedSlugs(db);
  // What visitors have told him: topics to steer clear of, and things to look into. He is still the one choosing, so a
  // suggestion starts the visit and the rest of the chain follows his own threads from it.
  const guidance = await loadGuidance(db);
  const avoid = guidance.avoid.length ? guidance.blocks : null;
  plan.avoid = avoid;
  const interest = selectable.includes(plan.interest) ? plan.interest : 'oddities';
  const liked = [...(profile?.interests ?? []).slice(0, 5).map(item => item.example?.title),
    ...(profile?.hobbies ?? []).filter(item => item.status === 'active').flatMap(item => item.evidence.map(e => e.title))].filter(Boolean)
    .filter(title => !avoid?.(title));
  const active = (profile?.hobbies ?? []).filter(item => item.status === 'active' && !guidance.avoidedHobbies.has(item.id)).map(item => item.id);
  const asked = guidance.suggest.find(item => !avoid?.(item.topic));
  const mode = asked ? 'suggest' : pickMode(slot, { follow: liked.length > 0, search: active.length > 0 });
  let topic;
  if (mode === 'suggest') topic = dynamicTopic('suggest', interest, { query: asked.topic, reason: asked.reason, guidanceId: asked.id });
  else if (mode === 'follow') topic = dynamicTopic('follow', interest, { from: oneOf(liked, slot, 21) });
  else if (mode === 'search') {
    const id = oneOf(active, slot, 22);
    const words = seekWords(id).filter(word => !avoid?.(word));
    topic = dynamicTopic('search', interest, { query: oneOf(words.length ? words : seekWords(id), slot, 23), hobby: (profile.hobbies.find(item => item.id === id) ?? {}).label });
  } else if (mode === 'random' || mode === 'trending') topic = dynamicTopic(mode, interest);
  else topic = chooseTopic(interest, slot, seen, avoid);
  return { topic, seen };
}

export async function studiedSlugs(db, limit = 1500) {
  const slugs = [];
  try {
    const rows = await db.prepare('SELECT url FROM research WHERE fixture=0 ORDER BY slot DESC LIMIT ?').bind(limit).all();
    for (const row of rows.results ?? []) slugs.push(slugOf(row.url));
    const facts = await db.prepare('SELECT url FROM knowledge ORDER BY learned_at DESC LIMIT ?').bind(limit).all();
    for (const row of facts.results ?? []) slugs.push(slugOf(row.url));
  } catch { /* the knowledge table may not exist yet */ }
  return [...new Set(slugs.filter(Boolean))];
}
