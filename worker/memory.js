// Rocky's long-term knowledge: every fact he has read, kept once (by source URL) and searchable by chat.
// Research visits and Wikipedia lookups made for visitors feed it. Brave results are never stored (their terms forbid it).
const schema = `CREATE TABLE IF NOT EXISTS knowledge (
  url TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  interest TEXT,
  source TEXT NOT NULL,
  observation TEXT NOT NULL,
  origin TEXT NOT NULL CHECK (origin IN ('research','chat')),
  slot INTEGER,
  learned_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  recalled INTEGER NOT NULL DEFAULT 0,
  last_recalled_at TEXT
)`;
const index = 'CREATE INDEX IF NOT EXISTS knowledge_learned ON knowledge(learned_at)';

export async function ensureKnowledge(db) {
  try {
    await db.prepare(schema).run();
    await db.prepare(index).run();
    return true;
  } catch (error) {
    console.warn('Knowledge table unavailable', error?.message);
    return false;
  }
}

const save = (db, item, origin, interest, slot) => db.prepare(
  'INSERT OR IGNORE INTO knowledge (url,title,interest,source,observation,origin,slot) VALUES (?,?,?,?,?,?,?)'
).bind(item.url, String(item.title ?? item.source).slice(0, 120), interest ?? null, String(item.source).slice(0, 160),
  String(item.observation).slice(0, 420), origin, slot ?? null);

// Statements for the tick batch. Only real, retrieved findings are kept; built-in fallback notes are not knowledge.
export const researchStatements = (db, findings, interest, slot) =>
  findings.filter(item => item && !item.fixture && item.url && item.observation).map(item => save(db, item, 'research', interest, slot));

export async function learnFromChat(db, results, noteLearning) {
  const wanted = results.filter(item => item.provider === 'Wikipedia' && item.url && item.snippet)
    .map(item => ({ url: item.url, title: item.title, source: item.title + ' · Wikipedia', observation: item.snippet }));
  if (!wanted.length || !await ensureKnowledge(db)) return 0;
  try {
    const out = await db.batch(wanted.map(item => save(db, item, 'chat', null, null)));
    // A visitor's question that led him somewhere counts double towards his interests.
    if (noteLearning) await noteLearning(db, wanted, 'chat');
    return out.reduce((n, result) => n + (result.meta?.changes ?? 0), 0);
  } catch (error) {
    console.warn('Could not save chat lookup', error?.message);
    return 0;
  }
}

// Notes whose title or text mention any of the words, newest first.
export async function recallKnowledge(db, words, limit = 12) {
  const terms = words.slice(0, 5);
  if (!terms.length) return [];
  try {
    const clause = terms.map(() => '(instr(lower(title),?)>0 OR instr(lower(observation),?)>0)').join(' OR ');
    const rows = await db.prepare(
      `SELECT url, title, source, observation, interest FROM knowledge WHERE ${clause} ORDER BY learned_at DESC LIMIT ?`
    ).bind(...terms.flatMap(term => [term, term]), limit).all();
    return (rows.results ?? []).map(row => ({ ...row, fixture: 0 }));
  } catch {
    return [];
  }
}

export async function markRecalled(db, url) {
  try {
    await db.prepare("UPDATE knowledge SET recalled = recalled + 1, last_recalled_at = CURRENT_TIMESTAMP WHERE url = ?").bind(url).run();
  } catch { /* best effort */ }
}
