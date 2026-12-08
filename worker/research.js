import { artStyles } from '../src/art-studies.js';
import { landmarks, studyVenues } from '../src/world-config.js';
import { articleUrl, excerpt, fetchJson, mixOf, origin, scoredBytes, scoreProps, slugOf, wikiJson } from './wiki.js';
import { blocked, chooseTopic, dynamicTopic, pickMode, safeToRead, selectable } from './topics.js';
import { interestLabels, seekWords } from './interests.js';
import { loadGuidance } from './guidance.js';
import { scoreLimits, seriesKey, specificity, storySeeds } from './specificity.js';
import { diveLimits, loadDives } from './deepdive-store.js';
import { diveVisit } from './deepdive.js';
import { communityReading, readingKey } from './community-reading.js';

const articles = {
  relay: [['Wireless mesh network','Wireless_mesh_network'], ['Bulletin board system','Bulletin_board_system'], ['Domain Name System','Domain_Name_System']],
  university: [['Aperture','Aperture'], ['Urban heat island','Urban_heat_island'], ['Light-emitting diode','Light-emitting_diode']],
  kitchen: [['Umami','Umami'], ['Starch gelatinization','Starch_gelatinization'], ['Lactic acid fermentation','Lactic_acid_fermentation']],
  pub: [['Syncopation','Syncopation'], ['Ephemera','Ephemera'], ['Octave','Octave']],
  diner: [['Coffee extraction','Coffee_extraction'], ['Coffee preparation','Coffee_preparation'], ['Olfaction','Olfaction']]
};

export function topicAt(location, slot, choice, interest) {
  if (!Object.hasOwn(articles, location)) return null;
  const interestVenue = { networks:'relay', science:'university', cooking:'kitchen', music:'pub', coffee:'diner' };
  location = interestVenue[interest] ?? location;
  const index = choice ?? Math.floor(slot / studyVenues.length) % articles[location].length;
  const [title, slug] = articles[location][index];
  const [activity, note] = landmarks[location].lessons[index];
  return { title, slug, activity, note, passage: Math.floor(slot / (studyVenues.length * 3)) % 3 };
}

// Turns a page list from the Wikipedia API into readable candidates, dropping stubs, lists, skipped pages and anything unsafe.
// When the page carries the free specificity signals (description, categories, readers, length) it is also scored, broad fields,
// lists, numbered siblings and obscure stubs are dropped, and the best-scoring come first (minScore set). Without signals nothing changes.
function candidates(pages, skip, minLength = 200, minScore = null) {
  const options = [];
  for (const page of [...pages].sort((a, b) => (a.index ?? 99) - (b.index ?? 99))) {
    const text = typeof page.extract === 'string' ? page.extract.replace(/\s+/g, ' ').trim() : '';
    const slug = typeof page.title === 'string' ? page.title.replace(/ /g, '_') : '';
    const spec = specificity(page);
    if (!slug || text.length < minLength || /\b(may|can) (also )?refer to\b/i.test(text.slice(0, 160)) ||
        /^(List|Lists|Index|Outline) of\b/i.test(page.title) || skip.has(slug) || skip.avoid?.(page.title + ' ' + text.slice(0, 300))) continue;
    // Scored pages are judged on specificity (so a famous club or a company is welcome); the safety filter always applies.
    if (spec ? blocked.test(page.title) || blocked.test(text.slice(0, 400)) : !safeToRead(page.title, text)) continue;
    if (spec && (spec.reject || (minScore !== null && spec.score < minScore))) continue;
    const key = seriesKey(page.title);
    if (key && skip.series?.has(key)) continue;
    options.push({ source: page.title + ' · Wikipedia', title: page.title, slug, url: articleUrl(slug), observation: excerpt(text, 0), fixture: 0,
      ...(spec ? { spec: { score: spec.score, kind: spec.kind, reasons: spec.reasons.slice(0, 3) }, description: String(page.description ?? '').slice(0, 120) } : {}) });
  }
  // With scores, the strongest come first so choosing among the top few favours real stories, with the search order as tie-break.
  return minScore !== null && options.some(item => item.spec) ? options.map((item, order) => ({ item, order }))
    .sort((a, b) => (b.item.spec?.score ?? 0) - (a.item.spec?.score ?? 0) || a.order - b.order).map(entry => entry.item) : options;
}
const choose = (options, salt, spread = 4) => options.length ? options[Math.abs(Math.floor(salt)) % Math.min(options.length, spread)] : null;

async function searchList(request, search, skip, extra = {}, minScore = null) {
  try {
    const data = await wikiJson(request, {
      generator: 'search', gsrsearch: search, gsrnamespace: '0', gsrlimit: '12', ...scoreProps,
      exintro: '1', explaintext: '1', exchars: '700', exlimit: '12', ...extra
    }, 3600, scoredBytes);
    return candidates(data.query?.pages ?? [], skip, 200, minScore);
  } catch (error) {
    console.warn('Wikipedia search failed', search.slice(0, 40), error?.message);
    return [];
  }
}
const searchPages = async (request, search, skip, salt, extra = {}, spread = 4, minScore = null) => choose(await searchList(request, search, skip, extra, minScore), salt, spread);

// A real story from the seed list: a heist, a rivalry, a disaster, a scene, a company, a place. Always scored, never a broad field.
async function storyArticle(request, skip = new Set(), salt = 0) {
  const seed = storySeeds[Math.floor(mixOf(Math.abs(Math.floor(salt)), 71) * storySeeds.length)];
  const extra = seed.random ? { gsrsort: 'random' } : { gsroffset: String((Math.abs(Math.floor(salt)) % 4) * 12) };
  return searchPages(request, seed.q, skip, salt, extra, 3, scoreLimits.explore + 5);
}

// Any article at all. Mostly plain random pages, with a share drawn from the Featured and Good articles, all scored so a surprise is worth reading.
async function randomArticle(request, skip = new Set(), salt = 0) {
  const roll = Math.abs(Math.floor(salt)) % 10;
  const rare = scoreLimits.explore;
  if (roll < 3) return await searchPages(request, 'incategory:"Featured articles"', skip, salt, { gsrsort: 'random' }, 6, rare) ?? storyArticle(request, skip, salt);
  if (roll < 5) return await searchPages(request, 'incategory:"Good articles"', skip, salt, { gsrsort: 'random' }, 6, rare) ?? storyArticle(request, skip, salt);
  try {
    const data = await wikiJson(request, {
      generator: 'random', grnnamespace: '0', grnlimit: '20', ...scoreProps, exintro: '1', explaintext: '1', exchars: '700', exlimit: '20'
    }, 3600, scoredBytes);
    return choose(candidates(data.query?.pages ?? [], skip, 200, rare), salt, 4) ?? await storyArticle(request, skip, salt);
  } catch (error) {
    console.warn('Random article lookup failed', error?.message);
    return null;
  }
}

// Articles that Wikipedia's own search says are most like this one: the rabbit hole.
const relatedArticle = (request, title, skip = new Set(), salt = 0) => searchPages(request, 'morelike:' + title, skip, salt, {}, 4, scoreLimits.follow);
// A theme from one of his hobbies, from a random page of the results so it is not always the same top hit.
const searchArticle = (request, query, skip = new Set(), salt = 0) => searchPages(request, query, skip, salt, { gsroffset: String((Math.abs(Math.floor(salt)) % 6) * 12) }, 6, scoreLimits.explore);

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
        .map(page => ({ title: page.normalizedtitle ?? page.title.replace(/_/g, ' '), extract: page.extract, description: page.description,
          ...(Number.isFinite(page.views) ? { views: Math.round(page.views / 1) } : {}) }));
      feeds.clear();
      feeds.set(day, items);
    }
    const options = candidates(items, skip, 90, scoreLimits.follow);
    return choose(options, salt * 7, 8);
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


// seen: slugs Rocky has already studied, newest first, so he never repeats a topic while there is something new.
export async function studyVisit(env, topic, plan, request = fetch, seen = []) {
  // A visit is a proper rabbit hole: a chain of 3 to 6 related articles (longer at the café or on a growing interest),
  // then a change of tack to something fresh. plan.depth fixes the chain length and turns the fresh pick off.
  const chain = plan.depth ?? Math.min(6, 3 + Math.floor(mixOf(plan.state?.slot ?? plan.slot ?? 0, 41) * 3) + (plan.location==='relay' || plan.deep ? 1 : 0));
  const depth = chain + (plan.depth === undefined ? 1 : 0);
  const findings = [];
  const explored = new Set([topic.slug, ...seen]);
  // Numbered siblings ("2019–20 DFB-Pokal Frauen", "USA-87") he has already read: a second of the same series is never a new thread.
  explored.series = new Set([...explored].map(item => seriesKey(String(item ?? '').replace(/_/g, ' '))).filter(Boolean));
  // Topics a visitor told him to steer clear of: filtered out of every article search and every topic pick in this visit.
  const avoid = plan.avoid ?? null;
  explored.avoid = avoid;
  const history = [...seen];
  const slot = plan.state?.slot ?? plan.slot ?? 0;
  const live = env.RESEARCH_MODE==='live';
  let requests = 0;
  const maxRequests = plan.autonomous ? 8 : 34;
  const guarded = async (url, options) => {
    if (requests>=maxRequests) throw new Error('Research request cap reached');
    if (new URL(url).hostname !== 'en.wikipedia.org' || !await reserveLookup(env.DB, 'wiki')) throw new Error('Research allowance reached');
    // The free plan allows 50 outside requests per run; stay well inside it.
    requests++;
    return request(url, options);
  };
  const dynamic = async (kind, found) => {
    if (found.related || !live) return null;
    if (kind === 'random') return randomArticle(guarded, explored, slot + 3);
    if (kind === 'story') return storyArticle(guarded, explored, slot + 5);
    if (kind === 'follow') return found.from ? relatedArticle(guarded, found.from, explored, slot) : null;
    if (kind === 'search') return found.query ? searchArticle(guarded, found.query, explored, slot) : null;
    if (kind === 'trending') return trendingArticle(guarded, explored, slot);
    if (kind === 'suggest') return found.query ? searchPages(guarded, found.query, explored, 0, {}, 1) : null;
    return null;
  };
  if (topic.artStyle) {
    const sequence=[topic,...topic.leads.map(([title,slug,activity,note])=>({title,slug,activity,note}))].slice(0,plan.autonomous ? 2 : undefined);
    for (const entry of sequence) {
      const result=await collectVisitResearch(entry,live,guarded);
      findings.push({question:entry.activity,mode:'curated',why:'Try this technique at the Chalk Wall.',...result});
    }
    return {location:plan.location,interest:'art',artStyle:topic.artStyle,findings};
  }
  if(live && plan.autonomous && topic.kind!=='dive' && mixOf(slot,89)<.49) {
    const post=await communityReading({interest:plan.interest,slot,request,seen:explored,
      reserve:provider=>reserveBudget(env.DB,'reading-'+provider,36)});
    if(post) return {location:plan.location,interest:plan.interest,findings:[post]};
  }
  let current = topic;
  // A deep dive visit: he goes further into his current fascination, one planned angle after another.
  let diveReport = null;
  if (topic.kind === 'dive') {
    const out = live ? await diveVisit({ dive: topic.dive, slot, guarded, db: env.DB, request, explored, avoid, now: plan.now ?? Date.now(), depth: plan.diveDepth ?? 3,
      exhausted: () => requests >= maxRequests, helpers: { searchList, searchPages, relatedArticle, collect: collectVisitResearch, reserve: reserveBudget } }) : { findings: [], report: null };
    diveReport = out.report;
    if (out.findings.length) return withDive({ location:plan.location, interest:topic.dive.interest ?? plan.interest, findings: out.findings }, diveReport);
    // The plan could not be built or read right now (offline, allowance used): this visit is an ordinary one instead.
    current = dynamicTopic('story', plan.interest);
  }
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
    const siblings = seriesKey(result.title ?? current.title);
    if (siblings) explored.series.add(siblings);
    if (step+1===depth) break;
    if (plan.depth === undefined && step+2===depth) {
      // Last article of the visit: change tack to something unrelated, from an area he is not already deep in.
      const area = selectable[Math.floor(mixOf(slot, 43) * selectable.length)];
      const roll = mixOf(slot, 44);
      current = live && roll < .5 ? dynamicTopic('story', area, { fresh: true }) : live && roll < .72 ? dynamicTopic('random', area, { fresh: true })
        : live && roll < .88 ? dynamicTopic('trending', area, { fresh: true }) : { ...chooseTopic(area, slot + 91, history, avoid), fresh: true };
      continue;
    }
    // The follow-up is something genuinely related to what he just read, falling back to an unread topic in the same subject.
    const related = live ? await relatedArticle(guarded, result.title ?? current.title, explored, slot + step) : null;
    if (related) current = { title: related.title, slug: related.slug, activity: 'Following a thread from ' + (result.title ?? current.title), note: '', passage: 0, related, kind: 'follow' };
    else current = live ? dynamicTopic('story', plan.interest) : chooseTopic(plan.interest, slot + step + 1, history, avoid);
  }
  return withDive({ location:plan.location, interest:plan.interest, findings }, diveReport);
}

// The dive's bookkeeping travels with the session but is not enumerable, so it is never saved into the resident memory JSON.
function withDive(session, report) {
  if (report) Object.defineProperty(session, 'dive', { value: report, enumerable: false });
  return session;
}

const label = id => interestLabels[id] ?? id;
function whyText(step, kind, topic, fellBack, prior, actual = topic) {
  if (topic.fresh && step > 0) return `Changed tack for a fresh curiosity pick: ${kind === 'story' ? 'a real story' : kind === 'random' ? 'any random article' : kind === 'trending' ? 'what the world is reading' : label(topic.interest)}`;
  if (step > 0 && kind === 'story') return 'Went looking for a real story: nothing related to follow, so he found something specific instead';
  if (step > 0 && kind === 'follow') return `Followed a thread from “${prior}”`;
  if (step > 0) return `Kept going in ${label(topic.interest)}, nothing there he had read yet`;
  const base = { suggest: `You asked me to look into “${topic.query}”${topic.reason ? ' (' + topic.reason + ')' : ''}, so I started there`, follow: `Followed a link from “${topic.from}”, something he liked earlier`,
    search: `Digging into his ${topic.hobby ?? 'favourite'} hobby: searched “${topic.query}”`,
    story: 'Went looking for a real story: something specific that actually happened',
    trending: 'Catching up on what the world is reading today', random: 'Random pick: opened any article to see what turns up',
    curated: `Curiosity pick in ${label(topic.interest)}, something he had never read` }[kind];
  return fellBack ? `${base} (nothing turned up, so he picked from ${label(actual.interest)} instead)` : base;
}

const oneOf = (list, slot, salt) => list.length ? list[Math.floor(mixOf(slot, salt) * list.length)] : null;

// Picks what Rocky reads this visit. He may follow a thread from something he liked, dig into a hobby, read a random
// article, catch up on the news, or take one of the subject areas, always avoiding anything he has already read.
export async function pickTopic(db, slot, plan, profile = null) {
  const seen = await studiedSlugs(db,plan.autonomous ? 180 : 1500);
  // What visitors have told him: topics to steer clear of, and things to look into. He is still the one choosing, so a
  // suggestion starts the visit and the rest of the chain follows his own threads from it.
  const guidance = plan.autonomous ? {suggest:[],avoid:[],blocks:()=>false,avoidedHobbies:new Set()} : await loadGuidance(db);
  const avoid = guidance.avoid.length ? guidance.blocks : null;
  plan.avoid = avoid;
  const interest = selectable.includes(plan.interest) ? plan.interest : 'oddities';
  const liked = [...(profile?.interests ?? []).slice(0, 5).map(item => item.example?.title),
    ...(profile?.hobbies ?? []).filter(item => item.status === 'active').flatMap(item => item.evidence.map(e => e.title))].filter(Boolean)
    .filter(title => !avoid?.(title));
  const active = (profile?.hobbies ?? []).filter(item => item.status === 'active' && !guidance.avoidedHobbies.has(item.id)).map(item => item.id);
  const asked = guidance.suggest.find(item => !avoid?.(item.topic));
  // His current deep dive, unless he was told to steer clear of it. Most visits go deeper into it; the rest still explore.
  const dives = await loadDives(db);
  const dive = dives.active && !avoid?.(dives.active.topic + ' ' + (dives.active.description ?? '')) ? dives.active : null;
  const learned=plan.state?.art ?? {};
  const waiting=Object.values(learned).some(study=>!study.practices);
  const wantsArt=plan.autonomous ? interest==='art' || (active.includes('sketching') && mixOf(slot,66)<.22) : !waiting;
  const availableStyles=Object.keys(artStyles).filter(id=>!learned[id] && !avoid?.(artStyles[id].name)
    && artStyles[id].leads.every(([title])=>!avoid?.(title)));
  const styleId=plan.action==='study' && !asked && wantsArt && slot-(plan.state?.lastArtStudy ?? -Infinity)>=9
    ? (plan.autonomous ? oneOf(availableStyles,slot,67) : availableStyles[0]) : null;
  if(styleId) {
    const style=artStyles[styleId];
    plan.interest='art';
    return {topic:{title:style.name,slug:style.slug,activity:style.question,note:style.note,leads:style.leads,artStyle:styleId},
      seen,guidance,dives,blockedDive:dives.active && !dive ? dives.active : null};
  }
  const goDeep = !asked && dive && (plan.autonomous
    ? slot-(plan.state?.life?.lastDive ?? -Infinity)>=12 && mixOf(slot,61)<.20
    : mixOf(slot,61)<diveLimits.share);
  if (goDeep) plan.diveDepth = plan.autonomous ? 1 : diveLimits.perVisit + (mixOf(slot,63)<.4 ? 1 : 0);
  const mode = asked ? 'suggest' : goDeep ? 'dive' : pickMode(slot, { follow: liked.length > 0, search: active.length > 0 });
  let topic;
  if (mode === 'dive') topic = dynamicTopic('dive', selectable.includes(dive.interest) ? dive.interest : interest, { dive, query: dive.topic });
  else if (mode === 'suggest') topic = dynamicTopic('suggest', interest, { query: asked.topic, reason: asked.reason, guidanceId: asked.id });
  else if (mode === 'follow') topic = dynamicTopic('follow', interest, { from: oneOf(liked, slot, 21) });
  else if (mode === 'search') {
    const id = oneOf(active, slot, 22);
    const words = seekWords(id).filter(word => !avoid?.(word));
    topic = dynamicTopic('search', interest, { query: oneOf(words.length ? words : seekWords(id), slot, 23), hobby: (profile.hobbies.find(item => item.id === id) ?? {}).label });
  } else if (mode === 'random' || mode === 'trending') topic = dynamicTopic(mode, interest);
  else topic = chooseTopic(interest, slot, seen, avoid);
  return { topic, seen, guidance, dives, blockedDive: dives.active && !dive ? dives.active : null };
}

export async function studiedSlugs(db, limit = 1500) {
  const slugs = [];
  try {
    const rows = await db.prepare('SELECT url FROM research WHERE fixture=0 ORDER BY slot DESC LIMIT ?').bind(limit).all();
    for (const row of rows.results ?? []) slugs.push(readingKey(row.url));
    const facts = await db.prepare('SELECT url FROM knowledge ORDER BY learned_at DESC LIMIT ?').bind(limit).all();
    for (const row of facts.results ?? []) slugs.push(readingKey(row.url));
  } catch { /* the knowledge table may not exist yet */ }
  return [...new Set(slugs.filter(Boolean))];
}
