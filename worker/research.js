import { landmarks, studyVenues } from '../src/world-config.js';
import { readLimited } from './limits.js';
import { chooseTopic, randomTopic, safeToRead, selectable, wantsRandom } from './topics.js';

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
async function wikiJson(request, params, timeout = 3600) {
  const endpoint = new URL('/w/api.php', origin);
  endpoint.search = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params }).toString();
  const response = await request(endpoint.toString(), {
    method: 'GET', headers: { Accept: 'application/json', 'User-Agent': ua },
    redirect: 'manual', signal: AbortSignal.timeout(timeout)
  });
  if (!response.ok || response.status >= 300 || response.redirected || !/^application\/json\b/i.test(response.headers.get('content-type') ?? '') ||
      Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel();
    throw new Error('Wikipedia unavailable (' + response.status + ')');
  }
  return JSON.parse(await readLimited(response.body, maxBytes));
}

function excerpt(text, passage = 0) {
  const clean = text.slice(0, 1200).replace(/\s+/g, ' ').trim();
  const sentences = new Intl.Segmenter('en', { granularity: 'sentence' }).segment(clean)[Symbol.iterator]();
  let segment = sentences.next().value?.segment ?? clean;
  for (let i = 0; i < passage; i++) segment = sentences.next().value?.segment ?? segment;
  segment = segment.trim();
  return segment.length <= 420 ? segment : segment.slice(0, 416).trimEnd() + '…';
}

// A random Wikipedia article, drawn from the Featured and Good articles so a surprise is also worth reading. Returns null (never throws) when nothing suitable turns up.
async function randomArticle(request, skip = new Set()) {
  try {
    const data = await wikiJson(request, {
      generator: 'search', gsrsearch: Math.random() < 0.7 ? 'incategory:"Featured articles"' : 'incategory:"Good articles"', gsrsort: 'random',
      gsrnamespace: '0', gsrlimit: '12', prop: 'extracts', exintro: '1', explaintext: '1',
      exchars: '700', exlimit: '12'
    });
    for (const page of data.query?.pages ?? []) {
      const text = typeof page.extract === 'string' ? page.extract.replace(/\s+/g, ' ').trim() : '';
      const slug = typeof page.title === 'string' ? page.title.replace(/ /g, '_') : '';
      if (!slug || text.length < 200 || /\b(may|can) (also )?refer to\b/i.test(text.slice(0, 160)) ||
          /^(List|Lists|Index|Outline) of\b/i.test(page.title) || !safeToRead(page.title, text) || skip.has(slug)) continue;
      return { source: page.title + ' · Wikipedia', title: page.title, slug,
        url: origin + '/wiki/' + encodeURIComponent(slug).replace(/%2F/g, '/').replace(/%3A/g, ':'),
        observation: excerpt(text, 0), fixture: 0 };
    }
  } catch (error) {
    console.warn('Random article lookup failed', error?.message);
  }
  return null;
}

// Articles that Wikipedia's own search says are most like this one: the rabbit hole.
async function relatedArticle(request, title, skip = new Set(), salt = 0) {
  try {
    const data = await wikiJson(request, {
      generator: 'search', gsrsearch: 'morelike:' + title, gsrnamespace: '0', gsrlimit: '10', prop: 'extracts',
      exintro: '1', explaintext: '1', exchars: '700', exlimit: '10'
    });
    const options = [];
    for (const page of (data.query?.pages ?? []).sort((a, b) => (a.index ?? 99) - (b.index ?? 99))) {
      const text = typeof page.extract === 'string' ? page.extract.replace(/\s+/g, ' ').trim() : '';
      const slug = typeof page.title === 'string' ? page.title.replace(/ /g, '_') : '';
      if (!slug || text.length < 200 || /\b(may|can) (also )?refer to\b/i.test(text.slice(0, 160)) ||
          /^(List|Lists|Index|Outline) of\b/i.test(page.title) || !safeToRead(page.title, text) || skip.has(slug)) continue;
      options.push({ source: page.title + ' · Wikipedia', title: page.title, slug,
        url: origin + '/wiki/' + encodeURIComponent(slug).replace(/%2F/g, '/').replace(/%3A/g, ':'), observation: excerpt(text, 0), fixture: 0 });
    }
    return options.length ? options[Math.abs(Math.floor(salt)) % Math.min(options.length, 4)] : null;
  } catch (error) {
    console.warn('Related article lookup failed', error?.message);
    return null;
  }
}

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
  return reserveBudget(db, provider, provider==='wiki' ? 900 : 0);
}

const slugOf = url => {
  const part = String(url).split('/wiki/')[1] ?? '';
  try { return decodeURIComponent(part); } catch { return part; }
};

// seen: slugs Rocky has already studied, newest first, so he never repeats a topic while there is something new.
export async function studyVisit(env, topic, plan, request = fetch, seen = []) {
  // A visit is a small rabbit hole: 3 articles at the café or when the subject is a growing interest, otherwise 2.
  const depth = plan.depth ?? (plan.location==='relay' || plan.deep ? 3 : 2);
  const findings = [];
  const explored = new Set([topic.slug, ...seen]);
  const history = [...seen];
  const slot = plan.state?.slot ?? plan.slot ?? 0;
  const live = env.RESEARCH_MODE==='live';
  const guarded = async (url, options) => {
    if (new URL(url).hostname !== 'en.wikipedia.org' || !await reserveLookup(env.DB, 'wiki')) throw new Error('Research allowance reached');
    return request(url, options);
  };
  let current = topic;
  for (let step=0; step<depth; step++) {
    let result = current.related ?? null;
    if (current.random && live) {
      result = await randomArticle(guarded, explored);
      if (!result) current = chooseTopic(plan.interest, slot + step * 31, history);
    }
    result ??= await collectVisitResearch(current, live, guarded);
    findings.push({ question: current.activity, ...result });
    const slug = result.url ? slugOf(result.url) : current.slug;
    explored.add(current.slug ?? slug); explored.add(slug); history.unshift(slug);
    if (step+1===depth) break;
    // The follow-up is something genuinely related to what he just read, falling back to an unread topic in the same subject.
    const related = live ? await relatedArticle(guarded, result.title ?? current.title, explored, slot + step) : null;
    if (related) { current = { title: related.title, slug: related.slug, activity: 'Following a thread from ' + (result.title ?? current.title), note: '', passage: 0, related }; }
    else current = chooseTopic(plan.interest, slot + step + 1, history);
  }
  return { location:plan.location, interest:plan.interest, findings };
}

// Picks what Rocky studies this visit: usually a topic he has never covered, sometimes a random article.
export async function pickTopic(db, slot, plan) {
  const seen = await studiedSlugs(db);
  const interest = selectable.includes(plan.interest) ? plan.interest : 'oddities';
  const topic = wantsRandom(slot) ? randomTopic(interest) : chooseTopic(interest, slot, seen);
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
