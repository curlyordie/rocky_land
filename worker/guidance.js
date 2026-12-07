// Visitors can steer Rocky from chat: "stop researching X because Y" or "research Z next".
//
// Chat detects it (the live model returns a structured steer, or a plain-text pattern does when AI is off) and saves a row in
// research_guidance. The research cron then reads the active rows on every visit:
//   suggest  the next visit opens on that topic (he is still in charge: the rest of the chain follows his own threads)
//   avoid    topics are filtered out of topic picking and the article chain, and the matching interest score is pushed down
import { hobbies, interestLabels } from './interests.js';
import { pools, blocked } from './topics.js';

const maxActive = 10;
export const guidanceStatuses = ['active', 'done', 'unfound', 'dropped', 'lifted'];

const ACTIVITY = String.raw`(?:research(?:ing)?|read(?:ing)?(?:\s+up)?|stud(?:y|ying)|look(?:ing)?\s+(?:into|up|at)|investigat(?:e|ing)|learn(?:ing)?|dig(?:ging)?\s+(?:into|around)|going\s+(?:down|on\s+about)|bother(?:ing)?\s+with|obsess(?:ing)?\s+(?:over|about)|check(?:ing)?\s+out|explor(?:e|ing)|get(?:ting)?\s+into|try(?:ing)?|focus(?:ing)?\s+on|waste\s+time\s+on|wasting\s+time\s+on)`;
const AFTER = String.raw`(?:\s+(?:about|into|on|up|more\s+about|up\s+on|at|with))?\s+(?:the\s+|some\s+|any\s+|anything\s+(?:about\s+)?)?`;
const STOP = String.raw`(?:stop|quit|cease|no\s+more|enough|(?<!why\s)(?<!how\s)don'?t|do\s+not|never|avoid|skip|steer\s+clear\s+of|lay\s+off|give\s+up\s+on|drop|ditch|leave\s+off|(?:shouldn'?t|should\s+not|mustn'?t)(?:\s+be)?)`;
const WANT = String.raw`(?:you\s+should|you\s+could|you\s+ought\s+to|you\s+might|why\s+not|why\s+don'?t\s+you|how\s+about|what\s+about|try|go\s+and|go\s+on|can\s+you|could\s+you|would\s+you|will\s+you|please|i\s+want\s+you\s+to|i'?d\s+like\s+you\s+to|i\s+would\s+like\s+you\s+to|let'?s|have\s+a\s+(?:look|read)\s+(?:at|into)|next\s+time|for\s+(?:your\s+)?next|maybe|perhaps|i'?d\s+love\s+you\s+to|go\s+look)`;
const REASON = String.raw`\s*(?:,|;|\.|!|\?|—|–|\s-\s|\bbecause\b|\bsince\b|\bcos\b|\bcoz\b|\bcuz\b|\bcause\b|\bas\s+(?:it|they|that)\b|\bit'?s\b|\bit\s+is\b|\bthat'?s\b|\bthey'?re\b|\bthey\s+are\b|\bwhich\b|\bnext\b|\bfor\s+(?:a\s+(?:bit|while)|now)\b|\bright\s+now\b|\bplease\b|\band\s+(?:look|read|research)\b|$)`;
const TOPIC = String.raw`(?<topic>[^,;.!?—–]{2,70}?)`;
const REASON_AFTER = /(?:\bbecause\b|\bsince\b|\bcos\b|\bcoz\b|\bcuz\b|\bcause\b|\bas\s+(?:it|they|that)\b|—|–|\s-\s|\bit'?s\b|\bit\s+is\b|\bthat'?s\b|\bthey'?re\b|\bthey\s+are\b|\bwhich\s+is\b)\s*(?<reason>.{3,200})$/i;

const avoidPatterns = [
  new RegExp(String.raw`\b${STOP}\s+${ACTIVITY}${AFTER}${TOPIC}(?=${REASON})`, 'i'),
  new RegExp(String.raw`\b${STOP}\s+(?:researching|reading|studying)?\s*${TOPIC}(?=\s+(?:and|because|since|cos|coz|cuz|please)\b|[,;.!?—–]|$)`, 'i')
];
const suggestPatterns = [
  new RegExp(String.raw`\b${WANT}\s+(?:and\s+|to\s+)?${ACTIVITY}${AFTER}${TOPIC}(?=${REASON})`, 'i'),
  new RegExp(String.raw`^\s*(?:rocky[,:]?\s+)?${ACTIVITY}${AFTER}${TOPIC}(?=${REASON})`, 'i'),
  new RegExp(String.raw`\bnext\b[^.?!]{0,30}${ACTIVITY}${AFTER}${TOPIC}(?=${REASON})`, 'i')
];

// A broad gate: only messages that talk about researching / reading / topics pay for the steering instructions in the prompt.
export const steerGate = text => /\b(research\w*|read(?:ing)?|stud(?:y|ying|ies)|investigat\w+|look(?:ing)?\s+(?:into|up)|learn\w*|dig(?:ging)?\s+into|topics?|explor\w+|waste of time|steer clear|avoid|stop|quit|no more|enough about|sick of|next time|check out|go down)\b/i.test(text);

const tidyTopic = value => String(value ?? '').replace(/["“”‘’`]/g, '').replace(/\s+/g, ' ')
  .replace(/^(?:researching|research|reading|read|studying|study|looking into|look into|learning about|learn about|learning|investigating|exploring|trying)\s+/i, '')
  .replace(/^(?:about|into|on|up on|of|the|any|some|anything about|more about)\s+/i, '')
  .replace(/\s+(?:anymore|any more|again|now|please|for now|next|today|tomorrow|so much|so often|all the time|all day|too much|altogether|completely|instead)\s*$/i, '')
  .replace(/\s+(?:and|but|or|so)\s*$/i, '').trim().slice(0, 60);
const tidyReason = value => String(value ?? '').replace(/\s+/g, ' ').replace(/^[\s,;:.\-—–]+|[\s,;:\-—–]+$/g, '').slice(0, 160);

export function validTopic(topic) {
  const clean = tidyTopic(topic);
  if (clean.length < 2 || !/[\p{L}\p{N}]/u.test(clean) || blocked.test(clean) || /\b(?:too|so) much\b|^you\b|\binto it$/i.test(clean)) return null;
  if (/^(?:it|that|this|them|those|these|things?|stuff|something|anything|everything|so much|too much|much|more|a lot|doing that|that stuff|so)$/i.test(clean)) return null;
  return clean;
}

// One match of a pattern against a sentence, with the reason taken from what follows.
function matchSteer(sentence, patterns, kind) {
  for (const pattern of patterns) {
    const found = sentence.match(pattern);
    const topic = found?.groups ? validTopic(found.groups.topic) : null;
    if (!topic) continue;
    const tail = sentence.slice((found.index ?? 0) + found[0].length);
    const reason = tidyReason((tail.match(REASON_AFTER) ?? found.groups.topic.match(REASON_AFTER))?.groups?.reason ?? '');
    return { kind, topic, reason, index: found.index ?? 0, length: found[0].length };
  }
  return null;
}

// Every steer in a message, in order. A message can both avoid one topic and suggest another.
export function steerIntents(text) {
  const message = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!message) return [];
  const found = [];
  const seen = new Set();
  const add = item => {
    const key = item.kind + ':' + item.topic.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    found.push({ kind: item.kind, topic: item.topic, reason: item.reason });
  };
  const collect = (patterns, kind, source) => {
    for (const sentence of [source, ...source.split(/(?<=[.!?])\s+/)]) {
      let rest = sentence;
      for (let guard = 0; guard < 4 && rest; guard++) {
        const hit = matchSteer(rest, patterns, kind);
        if (!hit) break;
        add(hit);
        rest = (rest.slice(0, hit.index) + ' ' + rest.slice(hit.index + hit.length)).replace(/\s+/g, ' ').trim();
      }
    }
  };
  collect(avoidPatterns, 'avoid', message);
  collect(suggestPatterns, 'suggest', message);
  // Stopping X must not also be read as a request to research X.
  const avoided = new Set(found.filter(item => item.kind === 'avoid').map(item => item.topic.toLowerCase()));
  return found.filter(item => item.kind === 'avoid' || !avoided.has(item.topic.toLowerCase()));
}

// The first steer, or null. Kept for callers that only need to know whether this is a steering message.
export const steerIntent = text => steerIntents(text)[0] ?? null;

// Words in a topic matched against the text of an article. "football" matches "Football" and "footballs", not "footballer".
const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const topicPattern = topic => new RegExp('(?<![\\p{L}\\p{N}])' + escape(tidyTopic(topic).toLowerCase()) + '(?:s|es)?(?![\\p{L}\\p{N}])', 'iu');

// Which of his subject areas and hobbies a topic belongs to, so avoiding it can lower the right scores.
export function areasFor(topic) {
  const clean = tidyTopic(topic).toLowerCase();
  if (!clean) return { interests: [], hobbies: [] };
  const pattern = topicPattern(clean);
  const interests = new Set();
  for (const [id, label] of Object.entries(interestLabels)) if (pattern.test(id) || pattern.test(label)) interests.add(id);
  for (const [id, slugs] of Object.entries(pools)) if (slugs.some(slug => pattern.test(slug.replace(/_/g, ' ')))) interests.add(id);
  const found = new Set();
  for (const [id, def] of Object.entries(hobbies)) {
    if (pattern.test(id) || pattern.test(def.label)) found.add(id);
    else if ((clean.match(def.words) ?? []).length) found.add(id);
  }
  return { interests: [...interests].slice(0, 2), hobbies: [...found].slice(0, 2) };
}

const tableSql = `CREATE TABLE IF NOT EXISTS research_guidance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('avoid','suggest')), topic TEXT NOT NULL, reason TEXT, from_visitor TEXT, reply TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','done','unfound','dropped','lifted')),
  attempts INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TEXT, resolved_title TEXT, resolved_url TEXT)`;
export async function ensureGuidance(db) {
  try {
    await db.prepare(tableSql).run();
    return true;
  } catch (error) {
    console.warn('Guidance table unavailable', error?.message);
    return false;
  }
}

// Interest and hobby scores read rocky_tags, so a negative-weight tag per guidance row pushes the avoided areas down (and
// decays like any other tag). They never count as a source, and removing the guidance removes them.
const penalty = -3;
const penaltyStatements = (db, id, areas) => [
  ...areas.interests.map(tag => db.prepare("INSERT OR REPLACE INTO rocky_tags (url, tag, kind, origin, weight) VALUES (?,?,'interest','chat',?)").bind('guidance:' + id, tag, penalty)),
  ...areas.hobbies.map(tag => db.prepare("INSERT OR REPLACE INTO rocky_tags (url, tag, kind, origin, weight) VALUES (?,?,'hobby','chat',?)").bind('guidance:' + id, tag, penalty))
];
const clearPenalty = (db, id) => db.prepare("DELETE FROM rocky_tags WHERE url = ?").bind('guidance:' + id);

// Saves one steer. Returns { status: 'saved'|'updated'|'rejected', id?, kind, topic, reason }.
export async function recordGuidance(db, { kind, topic, reason, from = null, reply = null }) {
  const clean = validTopic(topic);
  if (!['avoid', 'suggest'].includes(kind) || !clean) return { status: 'rejected', kind, topic: null, reason: null };
  if (!await ensureGuidance(db)) return { status: 'rejected', kind, topic: clean, reason: null };
  const why = tidyReason(reason) || null;
  const said = typeof reply === 'string' ? reply.trim().slice(0, 300) : null;
  const other = kind === 'avoid' ? 'suggest' : 'avoid';
  const pattern = topicPattern(clean);
  try {
    const rows = (await db.prepare("SELECT id, kind, topic FROM research_guidance WHERE status = 'active' ORDER BY id").all()).results ?? [];
    const statements = [];
    let existing = null;
    for (const row of rows) {
      if (row.kind === kind && row.topic.toLowerCase() === clean.toLowerCase()) existing = row;
      // The newest word wins: asking for something he was told to avoid lifts the ban, and the reverse drops the request.
      else if (row.kind === other && (pattern.test(row.topic) || topicPattern(row.topic).test(clean))) {
        statements.push(db.prepare("UPDATE research_guidance SET status = ?, resolved_at = CURRENT_TIMESTAMP WHERE id = ?").bind(kind === 'suggest' ? 'lifted' : 'dropped', row.id));
        statements.push(clearPenalty(db, row.id));
      }
    }
    const same = rows.filter(row => row.kind === kind && row !== existing);
    for (const old of same.slice(0, Math.max(0, same.length - (maxActive - 1)))) {
      statements.push(db.prepare("UPDATE research_guidance SET status = 'dropped', resolved_at = CURRENT_TIMESTAMP WHERE id = ?").bind(old.id), clearPenalty(db, old.id));
    }
    let id;
    if (existing) {
      id = existing.id;
      statements.push(db.prepare("UPDATE research_guidance SET reason = COALESCE(?, reason), reply = COALESCE(?, reply), created_at = CURRENT_TIMESTAMP, attempts = 0 WHERE id = ?").bind(why, said, id));
    } else {
      const inserted = await db.prepare("INSERT INTO research_guidance (kind, topic, reason, from_visitor, reply) VALUES (?,?,?,?,?) RETURNING id")
        .bind(kind, clean, why, from ? String(from).slice(0, 8) : null, said).first();
      id = inserted.id;
    }
    if (kind === 'avoid') {
      const areas = areasFor(clean);
      if (areas.interests.length || areas.hobbies.length) {
        statements.push(db.prepare(`CREATE TABLE IF NOT EXISTS rocky_tags (
          url TEXT NOT NULL, tag TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('interest','hobby')),
          origin TEXT NOT NULL CHECK (origin IN ('research','chat')), weight REAL NOT NULL,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (url, tag, origin))`));
        statements.push(...penaltyStatements(db, id, areas));
      }
    }
    if (statements.length) await db.batch(statements);
    return { status: existing ? 'updated' : 'saved', id, kind, topic: clean, reason: why };
  } catch (error) {
    console.warn('Could not save guidance', error?.message);
    return { status: 'rejected', kind, topic: clean, reason: why };
  }
}

// Active rows, shaped for the cron. Never throws: with no table there is simply no guidance.
export async function loadGuidance(db) {
  try {
    const rows = (await db.prepare("SELECT id, kind, topic, reason, attempts, created_at FROM research_guidance WHERE status = 'active' ORDER BY id").all()).results ?? [];
    return shape(rows);
  } catch {
    return shape([]);
  }
}

function shape(rows) {
  const avoid = rows.filter(row => row.kind === 'avoid');
  const suggest = rows.filter(row => row.kind === 'suggest');
  const patterns = avoid.map(row => topicPattern(row.topic));
  const areas = avoid.map(row => areasFor(row.topic));
  return {
    avoid, suggest,
    // True when the text (a title, or a title plus the start of an article) is about something he was told to avoid.
    blocks: text => patterns.some(pattern => pattern.test(String(text ?? '').replace(/_/g, ' '))),
    // The subject areas and hobbies he was told to steer clear of.
    avoidedInterests: new Set(areas.flatMap(item => item.interests)),
    avoidedHobbies: new Set(areas.flatMap(item => item.hobbies))
  };
}

// After a visit: the suggestion he followed is done; one that turns up nothing is retried, then marked unfound.
export async function settleGuidance(db, topic, findings, live) {
  if (!topic?.guidanceId) return null;
  try {
    const first = findings?.[0];
    if (first && first.mode === 'suggest' && !first.fixture && first.url) {
      await db.prepare("UPDATE research_guidance SET status = 'done', resolved_at = CURRENT_TIMESTAMP, resolved_title = ?, resolved_url = ? WHERE id = ? AND status = 'active'")
        .bind(String(first.title ?? first.source).slice(0, 120), first.url, topic.guidanceId).run();
      return 'done';
    }
    if (!live) return null;
    await db.prepare("UPDATE research_guidance SET attempts = attempts + 1, status = CASE WHEN attempts + 1 >= 3 THEN 'unfound' ELSE status END, resolved_at = CASE WHEN attempts + 1 >= 3 THEN CURRENT_TIMESTAMP ELSE resolved_at END WHERE id = ? AND status = 'active'")
      .bind(topic.guidanceId).run();
    return 'retry';
  } catch (error) {
    console.warn('Could not settle guidance', error?.message);
    return null;
  }
}

const iso = value => value ? new Date(String(value).replace(' ', 'T') + 'Z').toISOString() : null;
// The public shape, for /api/rocky/interests and the Interests tab.
export async function publicGuidance(db) {
  try {
    const rows = (await db.prepare("SELECT id, kind, topic, reason, reply, status, created_at, resolved_at, resolved_title, resolved_url FROM research_guidance ORDER BY id DESC LIMIT 40").all()).results ?? [];
    const item = row => ({ id: row.id, topic: row.topic, reason: row.reason, rockyThought: row.reply, status: row.status, askedAt: iso(row.created_at),
      resolvedAt: iso(row.resolved_at), readTitle: row.resolved_title, readUrl: row.resolved_url });
    return {
      suggestions: rows.filter(row => row.kind === 'suggest' && row.status !== 'lifted' && row.status !== 'dropped').slice(0, 8).map(item),
      avoiding: rows.filter(row => row.kind === 'avoid' && row.status === 'active').slice(0, 10).map(item)
    };
  } catch {
    return { suggestions: [], avoiding: [] };
  }
}
