// Rocky's deep dives.
//
// While he has no fascination he explores widely, but only reads articles that score as specific and real-world
// (worker/specificity.js). When a strong one grabs him, or several related ones turn up in one visit, he adopts it as his
// current fascination: a specific topic like "1996 Mount Everest disaster", never a broad field. Then most study visits
// (80%) go deeper into it, working through a plan of angles built from the article's own sections, the specific pages it
// links to, related articles, and a Hacker News thread when there is one. It lasts days, then he wraps up with a
// "what I learned" journal entry and often picks something next to it.
//
// All of it uses the free Wikipedia and Hacker News APIs, inside the same caps as every other lookup. No Workers AI.
import { classifyArea, ensureInterests, hobbies as hobbyDefs, tagsFor } from './interests.js';
import { ensureKnowledge } from './memory.js';
import { selectable } from './topics.js';
import { scoreLimits, seriesKey, specificity, viewsOf, whyGrabbed } from './specificity.js';
import { articleUrl, excerpt, fetchJson, fullTextBytes, mixOf, scoredBytes, signalProps, slugOf, wikiJson } from './wiki.js';
import { diveLimits, ensureDives, utcOf } from './deepdive-store.js';

const DAY = 86400000;
const sqlTime = ms => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
const skipHeadings = /^(references|external links|see also|notes|further reading|bibliography|sources|citations|footnotes|gallery|works cited|explanatory notes|notes and references|references and notes|footnotes and references|awards|navigation)$/i;
const monthOrYear = /^(?:\d{1,4}|(?:january|february|march|april|may|june|july|august|september|october|november|december)(?: \d{1,2})?)$/i;
const kindInterest = { event: 'history', person: 'people', place: 'places', organisation: 'news', invention: 'tech', mystery: 'oddities', game: 'popculture', scene: 'music', food: 'cooking' };

const roles = [
  ['Timeline', /timeline|chronolog|events|history|background|origins?|early|formation|founding|\bthe (?:plan|race|match|day|night)\b/i],
  ['Causes', /cause|reason|why|factors|context|rivalry|religio|politic/i],
  ['People', /people|climbers|members|participants|crew|personnel|founders?|players?|cast|characters|figures|victims|survivors|leaders|managers/i],
  ['Aftermath', /aftermath|legacy|impact|consequences|reaction|response|investigation|inquiry|trial|fallout|recovery|memorial|rescue/i],
  ['In culture', /media|culture|popular|film|depiction|books?|documentar|music|references/i],
  ['Debate', /controvers|criticism|debate|dispute|theor/i]
];
const roleOf = heading => roles.find(([, pattern]) => pattern.test(heading))?.[0] ?? null;
const roleRank = role => ({ Timeline: 0, Causes: 1, People: 2, Aftermath: 3, Debate: 4, 'In culture': 5 })[role] ?? 6;

const blurb = text => {
  const clean = text.replace(/\s+/g, ' ').trim();
  const sentences = [...new Intl.Segmenter('en', { granularity: 'sentence' }).segment(clean.slice(0, 1400))].map(item => item.segment.trim()).filter(Boolean);
  let out = sentences[0] ?? clean;
  if (sentences[1] && (out + ' ' + sentences[1]).length <= 400) out += ' ' + sentences[1];
  return out.length <= 420 ? out : out.slice(0, 416).trimEnd() + '…';
};

// "== Aftermath ==" blocks from a whole-article plain-text extract.
export function parseSections(text) {
  const sections = [];
  let current = null;
  for (const line of String(text ?? '').split('\n')) {
    const match = /^(={2,4})\s*(.+?)\s*\1\s*$/.exec(line.trim());
    if (match) { current = { level: match[1].length, title: match[2].trim(), lines: [] }; sections.push(current); continue; }
    if (current) current.lines.push(line);
  }
  return sections.map(item => ({ level: item.level, title: item.title, body: item.lines.join(' ').replace(/\s+/g, ' ').trim() }))
    .filter(item => !skipHeadings.test(item.title) && item.body.length >= 150);
}

export function sectionAngles(sections, limit = 9) {
  const ranked = sections.map((item, order) => ({ ...item, order, role: roleOf(item.title) }))
    .sort((a, b) => roleRank(a.role) - roleRank(b.role) || a.level - b.level || b.body.length - a.body.length || a.order - b.order);
  const out = [];
  const seen = new Set();
  for (const item of ranked) {
    if (out.length >= limit) break;
    if (seen.has(item.title.toLowerCase())) continue;
    seen.add(item.title.toLowerCase());
    out.push({ kind: 'section', label: item.role && item.role.toLowerCase() !== item.title.toLowerCase() ? `${item.role}: ${item.title}` : item.title, target: item.title, body: blurb(item.body), score: 55, order: item.order });
  }
  return out.sort((a, b) => roleRank(roleOf(a.target)) - roleRank(roleOf(b.target)) || a.order - b.order).map(({ order, ...rest }) => rest);
}

const roleLabel = { person: 'People', place: 'Places', organisation: 'Organisations', event: 'Related events', invention: 'Things', mystery: 'Mysteries', game: 'Games', scene: 'Scenes', food: 'Food' };

// The specific pages an article links to, scored; people, places, organisations and events become angles.
// Pages that are linked from almost everything: countries, identifiers, publishers, websites, big general references.
const junkLink = /\b(identifier|numbering|isbn|website|web portal|online (?:magazine|newspaper|publication)|publisher|publishing|encyclopedia|database|sovereign state|(?:island )?country|continent|capital city|language|scientific journal|news agency|magazine|library|cooperative|weekly|newspaper|broadcaster|search engine|social network|unit of|chemical element)\b/i;
async function linkAngles({ guarded, title, explored, avoid, exclude = new Set() }) {
  const data = await wikiJson(guarded, { prop: 'links', pllimit: '500', plnamespace: '0', redirects: '1', titles: title }, 3600, scoredBytes).catch(() => null);
  const names = (data?.query?.pages?.[0]?.links ?? []).map(item => item.title).filter(name => typeof name === 'string' && !monthOrYear.test(name) &&
    !/^(?:list|lists|index|outline|timeline)\b/i.test(name) && !/\((?:disambiguation|film|tv series|TV series|album|song|band)\)$/.test(name) && !exclude.has(name.replace(/ /g, '_')) &&
    !explored.has(name.replace(/ /g, '_')) && !avoid?.(name));
  if (!names.length) return [];
  const step = Math.max(1, Math.floor(names.length / 90));
  const sample = names.filter((_, index) => index % step === 0).slice(0, 90);
  const scored = [];
  for (let i = 0; i < sample.length; i += 45) {
    const chunk = sample.slice(i, i + 45);
    const result = await wikiJson(guarded, { ...signalProps, redirects: '1', titles: chunk.join('|') }, 4500, scoredBytes).catch(() => null);
    for (const page of result?.query?.pages ?? []) {
      if (page.missing || typeof page.title !== 'string') continue;
      const spec = specificity(page);
      if (!spec || spec.reject || !spec.kind || spec.score < scoreLimits.lead - 10 || junkLink.test(page.description ?? '') || (spec.kind === 'invention' && (viewsOf(page) ?? 0) > 3000)) continue;
      const slug = page.title.replace(/ /g, '_');
      if (explored.has(slug) || avoid?.(page.title + ' ' + (page.description ?? ''))) continue;
      scored.push({ title: page.title, slug, description: String(page.description ?? '').slice(0, 120), kind: spec.kind, score: spec.score });
    }
  }
  const seenKeys = new Set();
  return scored.sort((a, b) => b.score - a.score).filter(item => {
    const key = seriesKey(item.title);
    if (key && seenKeys.has(key)) return false;
    if (key) seenKeys.add(key);
    return true;
  });
}

// Who is worth a look first: people, then the places, organisations and events around the topic, mixed so the plan isn't a single run of one kind.
function linkQueue(found, limit = 14) {
  const byKind = new Map();
  for (const item of found) byKind.set(item.kind, [...(byKind.get(item.kind) ?? []), item]);
  const order = ['person', 'event', 'organisation', 'place', 'mystery', 'invention', 'scene', 'game', 'food'];
  const caps = { person: 5, event: 4, organisation: 3, place: 3, mystery: 2, invention: 2, scene: 2, game: 2, food: 1 };
  const picked = [];
  for (let round = 0; picked.length < limit && round < 5; round++) {
    for (const kind of order) {
      const item = (byKind.get(kind) ?? [])[round];
      if (item && round < caps[kind] && picked.length < limit) picked.push(item);
    }
  }
  return picked.map(item => ({ kind: 'link', label: `${roleLabel[item.kind] ?? 'Related'}: ${item.title}`, target: item.title, body: item.description, score: item.score }));
}

async function hackerNewsAngle({ request, reserve, dive }) {
  try {
    if (!await reserve()) return null;
    const endpoint = new URL('https://hn.algolia.com/api/v1/search');
    endpoint.search = new URLSearchParams({ query: dive.topic.replace(/\(.*?\)/g, '').trim().slice(0, 80), tags: 'story', hitsPerPage: '5', restrictSearchableAttributes: 'title', numericFilters: 'points>15' }).toString();
    const data = await fetchJson(request, endpoint.toString(), 48 * 1024, 3000);
    const words = dive.topic.toLowerCase().match(/[a-z0-9]{4,}/g) ?? [];
    const hit = (data.hits ?? []).find(item => /^\d+$/.test(String(item.objectID)) && typeof item.title === 'string' && words.some(word => item.title.toLowerCase().includes(word)));
    if (!hit) return null;
    const title = hit.title.replace(/\s+/g, ' ').slice(0, 120);
    return { kind: 'hn', label: 'What people online are saying', target: `https://news.ycombinator.com/item?id=${hit.objectID}`,
      body: `On Hacker News, “${title}” got ${hit.points} points and ${hit.num_comments ?? 0} comments, so people are still talking about it.`.slice(0, 420), score: 50, title };
  } catch (error) {
    console.warn('Hacker News angle skipped', error?.message);
    return null;
  }
}

// The whole plan for a new dive. Costs about four Wikipedia requests (full text, links, two scoring batches), one more for related pages, one Hacker News lookup.
export async function buildAngles({ dive, guarded, request, reserveHn, explored, avoid, helpers }) {
  const root = dive.slug;
  const rootKey = seriesKey(dive.topic);
  let sections = [];
  try {
    const data = await wikiJson(guarded, { prop: 'extracts', explaintext: '1', exsectionformat: 'wiki', redirects: '1', titles: root }, 4500, fullTextBytes);
    sections = sectionAngles(parseSections(data.query?.pages?.[0]?.extract));
  } catch (error) {
    console.warn('Dive sections unavailable', root, error?.message);
  }
  const links = linkQueue(await linkAngles({ guarded, title: root, explored, avoid, exclude: new Set([root]) }).catch(() => []));
  const extras = [];
  try {
    const related = (await helpers.searchList(guarded, 'morelike:' + dive.topic, explored, {}, scoreLimits.follow)).filter(item => !(rootKey && seriesKey(item.title) === rootKey)).slice(0, 3);
    for (const item of related) extras.push({ kind: 'related', label: `Similar story: ${item.title}`, target: item.title, body: item.description ?? '', score: item.spec?.score ?? 50 });
  } catch { /* optional */ }
  extras.push({ kind: 'culture', label: 'Legacy and culture', target: `${dive.topic} documentary OR book OR legacy`, body: '', score: 45 });
  const hn = await hackerNewsAngle({ request, reserve: reserveHn, dive });
  if (hn) extras.splice(1, 0, hn);
  // Weave: sections give the shape of the story, links give the cast, extras give the reach.
  const queues = [sections, links, extras];
  const rhythm = [0, 1, 0, 1, 2, 0, 1, 0, 1, 2];
  const out = [];
  const seen = new Set([root]);
  for (let guard = 0; out.length < diveLimits.maxAngles && guard < 200 && queues.some(queue => queue.length); guard++) {
    const queue = queues[rhythm[guard % rhythm.length]];
    const next = queue.shift();
    if (!next) continue;
    const key = `${next.kind}:${String(next.target).toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...next, status: 'todo' });
  }
  return out.map((item, idx) => ({ ...item, idx }));
}

// More angles when a short plan runs out early: pages linked from the last thing he read.
async function expandAngles({ dive, angles, guarded, explored, avoid }) {
  const last = [...angles].reverse().find(item => item.status === 'done' && (item.kind === 'link' || item.kind === 'related'));
  const from = last?.target ?? dive.topic;
  const taken = new Set(angles.map(item => String(item.target).toLowerCase()));
  const found = (await linkAngles({ guarded, title: from, explored, avoid, exclude: new Set([dive.slug]) }).catch(() => [])).filter(item => !taken.has(item.title.toLowerCase())).slice(0, 6);
  const start = angles.length;
  return found.map((item, offset) => ({ kind: 'link', label: `Going further: ${item.title}`, target: item.title, body: item.description, score: item.score, status: 'todo', idx: start + offset }));
}

const anchor = text => encodeURIComponent(String(text).replace(/\s+/g, '_')).replace(/%3A/g, ':');

// One visit inside a dive: build the plan if there is none, then read the next few angles. Returns findings shaped like any other visit
// plus a report of what changed, which diveStatements turns into database writes.
export async function diveVisit({ dive, slot, guarded, db, request, explored, avoid, now, depth, exhausted, helpers }) {
  const findings = [];
  let angles = (dive.angles ?? []).map(item => ({ ...item }));
  const changed = new Set();
  const report = { id: dive.id, topic: dive.topic, newPlan: false, planFailed: false, expanded: false, angles, changed, interest: dive.interest };
  const reserveHn = () => helpers.reserve(db, 'hn', 30).catch(() => false);
  if (!dive.planned) {
    angles = await buildAngles({ dive, guarded, request, reserveHn, explored, avoid, helpers });
    report.angles = angles;
    if (!angles.length) { report.planFailed = true; return { findings, report }; }
    report.newPlan = true;
    for (const item of angles) changed.add(item.idx);
  } else if (angles.filter(item => item.status === 'todo').length <= 2 && (dive.expansions ?? 0) < diveLimits.maxExpansions &&
             (now - utcOf(dive.started_at)) < diveLimits.maxDays * DAY) {
    const more = await expandAngles({ dive, angles, guarded, explored, avoid });
    if (more.length) { angles = [...angles, ...more]; report.angles = angles; report.expanded = true; for (const item of more) changed.add(item.idx); }
    else report.expandedEmpty = true;
  }
  const label = dive.topic;
  for (const angle of angles) {
    if (findings.length >= depth) break;
    if (angle.status !== 'todo') continue;
    if (exhausted()) break;
    const why = `Deep dive on “${label}”: ${angle.label}`.slice(0, 200);
    let result = null;
    if (angle.kind === 'section') {
      result = { source: `${label} · ${angle.target} · Wikipedia`, title: `${label}: ${angle.target}`, url: `${articleUrl(dive.slug)}#${anchor(angle.target)}`, observation: angle.body, fixture: 0 };
    } else if (angle.kind === 'hn') {
      result = { source: 'Hacker News', title: 'Hacker News: ' + (angle.target.match(/id=(\d+)/)?.[1] ?? label), url: angle.target, observation: angle.body, fixture: 0 };
    } else if (angle.kind === 'link' || angle.kind === 'related') {
      const slug = String(angle.target).replace(/ /g, '_');
      if (explored.has(slug) || avoid?.(angle.target)) { angle.status = 'skipped'; changed.add(angle.idx); continue; }
      const read = await helpers.collect({ title: angle.target, slug, passage: 0, note: '' }, true, guarded);
      if (read.fixture) {
        if (exhausted()) break;
        angle.status = 'skipped'; changed.add(angle.idx); continue;
      }
      result = read;
      explored.add(slug);
    } else if (angle.kind === 'culture') {
      result = await helpers.searchPages(guarded, angle.target, explored, slot, {}, 2, scoreLimits.follow);
      if (!result) { angle.status = 'skipped'; changed.add(angle.idx); continue; }
      explored.add(result.slug);
    }
    if (!result) { angle.status = 'skipped'; changed.add(angle.idx); continue; }
    angle.status = 'done'; angle.found_title = String(result.title ?? result.source).slice(0, 120); angle.found_url = result.url; angle.note = String(result.observation ?? '').slice(0, 420); angle.done_at = sqlTime(now);
    changed.add(angle.idx);
    findings.push({ question: 'Going deeper into ' + label, mode: 'dive', why, ...result });
  }
  return { findings, report };
}

// ---------- database writes ----------

export function angleStatements(db, report) {
  const statements = [];
  for (const angle of report.angles.filter(item => report.changed.has(item.idx))) {
    statements.push(db.prepare(`INSERT INTO rocky_dive_angles (dive_id, idx, kind, label, target, body, score, status, found_title, found_url, note, done_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(dive_id, idx) DO UPDATE SET status = excluded.status, found_title = excluded.found_title, found_url = excluded.found_url, note = excluded.note, done_at = excluded.done_at`)
      .bind(report.id, angle.idx, angle.kind, String(angle.label).slice(0, 120), String(angle.target ?? '').slice(0, 300), String(angle.body ?? '').slice(0, 420), angle.score ?? null, angle.status,
        angle.found_title ?? null, angle.found_url ?? null, angle.note ?? null, angle.done_at ?? null));
  }
  if (report.newPlan) statements.push(db.prepare('UPDATE rocky_dives SET planned = 1 WHERE id = ?').bind(report.id));
  if (report.expanded) statements.push(db.prepare('UPDATE rocky_dives SET expansions = expansions + 1 WHERE id = ?').bind(report.id));
  if (report.expandedEmpty) statements.push(db.prepare('UPDATE rocky_dives SET expansions = ? WHERE id = ?').bind(diveLimits.maxExpansions, report.id));
  if (report.planFailed) statements.push(db.prepare('UPDATE rocky_dives SET plan_attempts = plan_attempts + 1 WHERE id = ?').bind(report.id));
  return statements;
}

// ---------- wrapping up ----------

const days = (dive, now) => (now - utcOf(dive.started_at)) / DAY;
export function wrapReason(dive, angles, now, failedNow = false) {
  const elapsed = days(dive, now);
  const open = angles.filter(item => item.status === 'todo').length;
  const live = angles.filter(item => item.status !== 'skipped');
  const done = angles.filter(item => item.status === 'done').length;
  if (!dive.planned && !angles.length) return (dive.plan_attempts ?? 0) + (failedNow ? 1 : 0) >= 3 ? 'no plan' : null;
  if (elapsed >= diveLimits.maxDays) return 'time';
  if (open === 0 && ((dive.expansions ?? 0) >= diveLimits.maxExpansions || elapsed >= diveLimits.minDays)) return 'covered';
  if (elapsed >= diveLimits.minDays && live.length && done / live.length >= diveLimits.coverage) return 'covered';
  return null;
}

const first = text => String(text ?? '').split(/(?<=[.!?])\s+/)[0]?.trim() ?? '';
export function summarize(dive, angles, now) {
  const elapsed = Math.max(1, Math.round(days(dive, now)));
  const done = angles.filter(item => item.status === 'done');
  const pick = pattern => done.find(item => pattern.test(item.label) && item.note);
  const key = [pick(/Timeline/), pick(/Causes/), pick(/Aftermath/), pick(/People/)].filter(Boolean).slice(0, 3);
  const people = done.filter(item => /^People|^Going|link/.test(item.label) || item.kind === 'link').slice(0, 4).map(item => item.found_title).filter(Boolean);
  const learned = (key.length ? key : done.filter(item => item.note).slice(0, 3)).map(item => first(item.note)).filter(Boolean);
  const journal = [`Wrapped up my deep dive into ${dive.topic} after ${elapsed} day${elapsed === 1 ? '' : 's'} and ${done.length} angle${done.length === 1 ? '' : 's'}.`,
    learned.length ? `What stuck: ${learned.join(' ')}` : '', people.length ? `Along the way I met ${people.join(', ')}.` : '', 'Time to see what that one leads to.'].filter(Boolean).join(' ').slice(0, 900);
  const short = [`Deep dive into ${dive.topic}, ${elapsed} day${elapsed === 1 ? '' : 's'}, ${done.length} angles.`, learned[0] ?? ''].filter(Boolean).join(' ').slice(0, 420);
  return { journal, short };
}

// ---------- adoption ----------

export const adoptNeeded = hoursExploring => Math.max(scoreLimits.adoptFloor, scoreLimits.adopt - Math.floor(Math.max(0, hoursExploring) / 4));

function profileFor(lead) {
  const text = { title: lead.title, observation: `${lead.description ?? ''} ${lead.observation ?? ''}` };
  const area = classifyArea(text);
  const interest = area && selectable.includes(area) ? area : kindInterest[lead.kind] && selectable.includes(kindInterest[lead.kind]) ? kindInterest[lead.kind] : 'oddities';
  const hobby = tagsFor({ ...text, interest }).find(item => item.kind === 'hobby')?.tag ?? null;
  return { interest, hobby };
}

const adoptStatement = (db, slot, lead, source, why, status = 'active', guidanceId = null) => {
  const { interest, hobby } = profileFor(lead);
  return db.prepare(`INSERT INTO rocky_dives (topic, slug, url, description, kind, interest, hobby, source, why, status, score, started_slot, guidance_id)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(lead.title.slice(0, 120), lead.slug, lead.url, (lead.description ?? '').slice(0, 160), lead.kind ?? null, interest, hobby, source, why.slice(0, 300), status, lead.score ?? 0, slot, guidanceId);
};

const leadFrom = item => ({ slug: item.slug ?? slugOf(item.url), title: item.title, url: item.url, description: item.description ?? '', kind: item.spec?.kind ?? null, score: item.spec?.score ?? 0,
  observation: item.observation, reasons: item.spec?.reasons ?? [] });

// After a visit: record what he found, adopt a fascination, move a dive along, and wrap one up. Returns statements for the tick's batch plus a news line.
export async function diveAfterVisit(db, { slot, now = Date.now(), session, topic, state, guidance }) {
  const out = { statements: [], news: [], adopted: null, wrapped: null, afterBatch: [] };
  try {
    if (!await ensureDives(db)) return out;
    const avoid = guidance?.avoid?.length ? guidance.blocks : null;
    const rows = new Map();
    let active = state.active;
    // He was told to steer clear of his current dive: it ends there and then.
    if (active && avoid?.(active.topic + ' ' + (active.description ?? ''))) {
      out.statements.push(db.prepare("UPDATE rocky_dives SET status = 'dropped', ended_at = CURRENT_TIMESTAMP, summary = ? WHERE id = ? AND status = 'active'")
        .bind('You told me to steer clear of this, so I let it go.', active.id));
      out.news.push(`He dropped his deep dive into “${active.topic}” because he was asked to.`);
      active = null;
      if (state.backburner) { out.statements.push(db.prepare("UPDATE rocky_dives SET status = 'active' WHERE id = ? AND status = 'backburner'").bind(state.backburner.id)); }
    }
    const report = session?.dive ?? null;
    if (report && report.id === active?.id) {
      out.statements.push(...angleStatements(db, report));
      const wrap = wrapReason(active, report.angles, now, report.planFailed);
      if (wrap) await wrapUp(db, { out, slot, now, dive: active, angles: report.angles, state, avoid, wrap });
      return out;
    }
    if (!session) return out;
    // A visitor's suggestion seeds a dive straight away, putting any current dive on the back burner.
    const asked = topic?.kind === 'suggest' && session.findings[0] && !session.findings[0].fixture && session.findings[0].mode === 'suggest' ? session.findings[0] : null;
    if (active && !asked) return out;
    // Exploring: note the strong specific pages he read, and possibly adopt one.
    const real = session.findings.filter(item => !item.fixture && item.url && item.spec && item.mode !== 'dive' && !item.url.includes('#'));
    const strong = real.filter(item => item.spec.score >= scoreLimits.lead && !avoid?.(item.title + ' ' + item.observation));
    const related = Math.min(3, Math.max(0, strong.length - 1));
    if (!active) for (const item of strong) {
      const lead = leadFrom(item);
      rows.set(lead.slug, { ...lead, related, why: whyGrabbed({ description: lead.description }, item.spec, related) });
      out.statements.push(db.prepare(`INSERT INTO rocky_leads (slug, title, url, description, kind, score, related, why, seen_at) VALUES (?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)
        ON CONFLICT(slug) DO UPDATE SET score = MAX(score, excluded.score), related = MAX(related, excluded.related), why = excluded.why, seen_at = CURRENT_TIMESTAMP`)
        .bind(lead.slug, lead.title.slice(0, 120), lead.url, lead.description.slice(0, 160), lead.kind, lead.score, related, rows.get(lead.slug).why.slice(0, 300)));
    }
    let adopt = null;
    if (asked) {
      const lead = leadFrom({ ...asked, spec: asked.spec ?? { score: 0, kind: null } });
      if (!asked.spec?.reject && !(await knownSlug(db, lead.slug))) {
        adopt = { lead, source: 'suggest', why: `You asked me to look into “${topic.query}”${topic.reason ? ` (${topic.reason})` : ''}, and it turned out to be properly interesting, so I’m going deep.`, guidanceId: topic.guidanceId ?? null };
      }
    } else if (strong.length || state.leads.length) {
      const known = new Set((await db.prepare('SELECT slug FROM rocky_dives').all()).results?.map(row => row.slug) ?? []);
      const fresh = state.leads.filter(item => now - utcOf(item.seen_at) < diveLimits.leadDays * DAY && !avoid?.(item.title + ' ' + (item.description ?? '')))
        .map(item => ({ slug: item.slug, title: item.title, url: item.url, description: item.description, kind: item.kind, score: item.score, related: item.related, why: item.why }));
      const pool = new Map(fresh.map(item => [item.slug, item]));
      for (const [slug, item] of rows) pool.set(slug, { ...pool.get(slug), ...item, score: Math.max(item.score, pool.get(slug)?.score ?? 0), related: Math.max(item.related, pool.get(slug)?.related ?? 0) });
      const best = [...pool.values()].filter(item => !known.has(item.slug)).sort((a, b) => (b.score + 8 * b.related) - (a.score + 8 * a.related))[0];
      const since = state.lastEndedAt ? utcOf(state.lastEndedAt) : now - 6 * 3600000;
      const hours = (now - since) / 3600000;
      if (best && state.visitsSince + 1 >= diveLimits.cooldownVisits && best.score + 8 * best.related >= adoptNeeded(hours)) {
        adopt = { lead: best, source: 'explore', why: best.why ?? whyGrabbed({ description: best.description }, null, best.related) };
      }
    }
    if (adopt) {
      if (adopt.source === 'suggest') {
        if (state.backburner) out.statements.push(db.prepare("UPDATE rocky_dives SET status = 'dropped', ended_at = CURRENT_TIMESTAMP, summary = 'Put aside for good when something new came up.' WHERE id = ? AND status = 'backburner'").bind(state.backburner.id));
        if (active) out.statements.push(shelveStatement(db, active));
      }
      out.statements.push(adoptStatement(db, slot, adopt.lead, adopt.source, adopt.why, 'active', adopt.guidanceId));
      out.adopted = adopt.lead;
      out.news.push(`He has started a deep dive into “${adopt.lead.title}”.${active ? ` “${active.topic}” is on the back burner.` : ''}`);
      out.statements.push(db.prepare('DELETE FROM rocky_leads WHERE slug = ?').bind(adopt.lead.slug));
    }
  } catch (error) {
    console.warn('Deep dive step skipped', error?.message);
    return { statements: [], news: [], adopted: null, wrapped: null, afterBatch: [] };
  }
  return out;
}

async function knownSlug(db, slug) {
  return !!(await db.prepare('SELECT 1 AS x FROM rocky_dives WHERE slug = ? AND status IN (\'active\',\'backburner\')').bind(slug).first());
}

// A suggestion replaces the current dive when one is active: the old one goes to the back burner first so the unique index holds.
export function shelveStatement(db, dive) {
  return db.prepare("UPDATE rocky_dives SET status = 'backburner' WHERE id = ? AND status = 'active'").bind(dive.id);
}

async function wrapUp(db, { out, slot, now, dive, angles, state, avoid, wrap }) {
  if (wrap === 'no plan') {
    out.statements.push(db.prepare("UPDATE rocky_dives SET status = 'dropped', ended_at = CURRENT_TIMESTAMP, summary = ? WHERE id = ? AND status = 'active'")
      .bind('I couldn’t find enough to build a proper plan on this one, so I let it go.', dive.id));
    out.news.push(`He let go of “${dive.topic}”: not enough to dig into.`);
    return;
  }
  const { journal, short } = summarize(dive, angles, now);
  await ensureInterests(db); await ensureKnowledge(db);
  out.statements.push(db.prepare("UPDATE rocky_dives SET status = 'done', ended_at = CURRENT_TIMESTAMP, summary = ? WHERE id = ? AND status = 'active'").bind(journal, dive.id));
  out.statements.push(db.prepare('INSERT OR IGNORE INTO diary (slot, body) VALUES (?, ?)').bind(slot, journal));
  try {
    out.statements.push(db.prepare('INSERT OR IGNORE INTO knowledge (url, title, interest, source, observation, origin, slot) VALUES (?,?,?,?,?,?,?)')
      .bind(`${dive.url}#what-i-learned-${dive.id}`, `What I learned: ${dive.topic}`.slice(0, 120), dive.interest ?? null, `${dive.topic} · deep dive`, short, 'research', slot));
  } catch { /* knowledge table is created before the batch runs */ }
  // A finished fascination feeds his interests and hobbies: the area it sits in, and the pastime it points to (Everest, say, adds to hiking).
  const tags = [];
  if (dive.interest) tags.push([dive.interest, 'interest']);
  if (dive.hobby && hobbyDefs[dive.hobby]) tags.push([dive.hobby, 'hobby']);
  for (const [tag, kind] of tags) {
    out.statements.push(db.prepare("INSERT OR IGNORE INTO rocky_tags (url, tag, kind, origin, weight) VALUES (?,?,?,'research',?)").bind(`dive:${dive.id}`, tag, kind, 3));
  }
  out.wrapped = { id: dive.id, topic: dive.topic, reason: wrap };
  out.news.push(`He wrapped up his deep dive into “${dive.topic}”.`);
  out.afterBatch.push('hobbies');
  // What next: a dive that was put on the back burner, otherwise something next to this one (most of the time).
  if (state.backburner) {
    out.statements.push(db.prepare("UPDATE rocky_dives SET status = 'active' WHERE id = ? AND status = 'backburner'").bind(state.backburner.id));
    out.news.push(`He picked “${state.backburner.topic}” back up.`);
    return;
  }
  const options = angles.filter(item => item.status !== 'done' && (item.kind === 'link' || item.kind === 'related') && (item.score ?? 0) >= scoreLimits.lead - 5 && !avoid?.(item.target))
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  if (options.length && mixOf(slot, 77) < 0.7) {
    const next = options[0];
    const lead = { slug: String(next.target).replace(/ /g, '_'), title: next.target, url: articleUrl(String(next.target).replace(/ /g, '_')), description: next.body ?? '', kind: null, score: next.score ?? 60, observation: next.body ?? '' };
    out.statements.push(adoptStatement(db, slot, lead, 'adjacent', `It came up in my deep dive into “${dive.topic}” and I never got to it, so now I’m starting there.`));
    out.adopted = lead;
    out.news.push(`Next up: “${lead.title}”.`);
  }
}
