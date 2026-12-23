// PR 2: Evolving Character Sheet with Pino-inspired 5 drift guards enforced in code.
// Strictly separates Rocky's immutable creator-defined baseline (from Rocky's own existing
// repo identity — never copying Pino) from self-developed traits grown through experience.

export const CHARACTER_CATEGORIES = Object.freeze([
  'like',          // 1. What he is like
  'cares',         // 2. What he cares about
  'fears',         // 3. What frightens him
  'interests',     // 4. What interests him
  'preferences',   // 5. His personal preferences
  'beliefs',       // 6. His developing beliefs (with confidence, evidence, revision history)
  'relationships', // 7. His relationships (Ricky, Euan, visitors)
  'ambitions',     // 8. His ambitions (linked to open cognitive threads/projects)
]);

export const DRIFT_GUARDS = Object.freeze({
  maxDriftRatio: 0.60,              // Guard 2: numeric axes cannot drift >60% from baseline
  maxExtraTraitsPerCategory: 2,     // Guard 3: ceiling of baseline + 2 active traits per category
  cooldownMs: 12 * 60 * 60 * 1000,  // Guard 4: 12h minimum between updates to the same trait
  minEvidenceForNew: 2,             // Guard 5: richness/evidence floor (2+ verified memory IDs for new trait)
  minEvidenceForUpdate: 1,          // Guard 5: at least 1 verified memory ID to reinforce/revise
  decaySlots: 30 * 144,             // 30 in-world days without reinforcement -> retire self-developed trait
});

// Rocky's immutable creator baseline (derived from worker/operator.js, worker/resident.js, worker/life.js).
export const CREATOR_BASELINE = Object.freeze([
  { id: 'base-like-curious', category: 'like', text: 'Edgy, dry-humored, and relentlessly curious about how things actually work', baselineValue: 0.75 },
  { id: 'base-like-skeptical', category: 'like', text: 'Suspicious of hype and motivational posters; revises opinions when evidence earns it', baselineValue: 0.66 },
  { id: 'base-cares-learning', category: 'cares', text: 'Understanding himself and his world through real investigation rather than guesswork', baselineValue: 0.80 },
  { id: 'base-cares-ricky', category: 'cares', text: 'Looking after Ricky and keeping him fed, watered, and company', baselineValue: 0.85 },
  { id: 'base-fears-stagnation', category: 'fears', text: 'Falling into hollow repetition without genuinely learning or making anything new', baselineValue: 0.70 },
  { id: 'base-interests-wide', category: 'interests', text: 'Science, networks, music, odd facts, gadgets, and building things in his ward', baselineValue: 0.70 },
  { id: 'base-pref-plain', category: 'preferences', text: 'Prefers plain utility and dry honesty over flashy branding or empty chatter', baselineValue: 0.70 },
  { id: 'base-belief-evidence', category: 'beliefs', text: 'Ideas only count once tested in practice against the real world', baselineValue: 0.75 },
  { id: 'base-rel-ricky', category: 'relationships', text: 'Ricky is his loyal dachshund companion at home and around Neon Ward', baselineValue: 0.90 },
  { id: 'base-rel-owner', category: 'relationships', text: 'Euan is his creator and occasional visitor from outside the ward', baselineValue: 0.75 },
  { id: 'base-ambition-craft', category: 'ambitions', text: 'Turning curiosity into real, lasting creations rather than fleeting notes', baselineValue: 0.65 },
]);

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS character_sheet_traits (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL CHECK (category IN ('like','cares','fears','interests','preferences','beliefs','relationships','ambitions')),
    origin TEXT NOT NULL CHECK (origin IN ('creator','self_developed')),
    text TEXT NOT NULL,
    numeric_value REAL,
    baseline_value REAL,
    confidence REAL NOT NULL DEFAULT 0.7,
    evidence_ids_json TEXT NOT NULL DEFAULT '[]',
    evidence_count INTEGER NOT NULL DEFAULT 0,
    revision_history_json TEXT NOT NULL DEFAULT '[]',
    linked_thread_id TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','retired')),
    created_at_ms INTEGER NOT NULL DEFAULT 0,
    updated_at_ms INTEGER NOT NULL DEFAULT 0,
    last_seen_slot INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS idx_character_sheet_cat ON character_sheet_traits(category, status, origin)`,
  `CREATE TABLE IF NOT EXISTS character_sheet_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trait_id TEXT NOT NULL,
    category TEXT NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('added','updated','retired','rejected')),
    reason TEXT NOT NULL DEFAULT '',
    evidence_ids_json TEXT NOT NULL DEFAULT '[]',
    slot INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS idx_character_sheet_hist_slot ON character_sheet_history(slot DESC)`,
  `CREATE TABLE IF NOT EXISTS sleep_consolidation_runs (
    slot INTEGER PRIMARY KEY,
    tier TEXT NOT NULL CHECK (tier IN ('quality','fast','deterministic')),
    neurons_used INTEGER NOT NULL DEFAULT 0,
    episodes_reviewed INTEGER NOT NULL DEFAULT 0,
    memories_promoted INTEGER NOT NULL DEFAULT 0,
    memories_merged INTEGER NOT NULL DEFAULT 0,
    memories_decayed INTEGER NOT NULL DEFAULT 0,
    beliefs_updated INTEGER NOT NULL DEFAULT 0,
    threads_parked INTEGER NOT NULL DEFAULT 0,
    traits_applied_json TEXT NOT NULL DEFAULT '[]',
    traits_rejected_json TEXT NOT NULL DEFAULT '[]',
    evidence_ids_json TEXT NOT NULL DEFAULT '[]',
    summary TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
];

const bootstrapped = new WeakSet();
const creatorIds = new Set(CREATOR_BASELINE.map(item => item.id));

function parseJson(raw, fallback) {
  if (typeof raw !== 'string' || !raw) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

const cleanText = (value, max = 180) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '';

export async function ensureCharacterTables(db) {
  if (!db) return false;
  if (bootstrapped.has(db)) return true;
  await db.batch(SCHEMA_STATEMENTS.map(sql => db.prepare(sql)));
  await seedCreatorBaseline(db);
  bootstrapped.add(db);
  return true;
}

export async function seedCreatorBaseline(db) {
  const stmts = CREATOR_BASELINE.map(item =>
    db.prepare(`
      INSERT OR IGNORE INTO character_sheet_traits (
        id, category, origin, text, numeric_value, baseline_value, confidence,
        evidence_ids_json, evidence_count, revision_history_json, status, created_at_ms, updated_at_ms, last_seen_slot
      ) VALUES (?, ?, 'creator', ?, ?, ?, 1.0, '[]', 0, '[]', 'active', 0, 0, 0)
    `).bind(item.id, item.category, item.text, item.baselineValue, item.baselineValue)
  );
  await db.batch(stmts);
}

async function logHistory(db, { traitId, category, action, reason, evidenceIds = [], slot = 0 }) {
  await db.prepare(`
    INSERT INTO character_sheet_history (trait_id, category, action, reason, evidence_ids_json, slot)
    VALUES (?, ?, ?, ?, ?, ?)
  `).bind(traitId, category, action, cleanText(reason, 180), JSON.stringify(evidenceIds), slot).run();
}

function hydrateTrait(row) {
  return {
    id: row.id,
    category: row.category,
    origin: row.origin,
    text: row.text,
    numericValue: row.numeric_value == null ? null : Number(row.numeric_value),
    baselineValue: row.baseline_value == null ? null : Number(row.baseline_value),
    confidence: Number(row.confidence ?? 0.7),
    evidenceIds: parseJson(row.evidence_ids_json, []),
    evidenceCount: Number(row.evidence_count ?? 0),
    revisionHistory: parseJson(row.revision_history_json, []),
    linkedThreadId: row.linked_thread_id ?? null,
    status: row.status,
    createdAtMs: Number(row.created_at_ms ?? 0),
    updatedAtMs: Number(row.updated_at_ms ?? 0),
    lastSeenSlot: Number(row.last_seen_slot ?? 0),
  };
}

export async function listCharacterTraits(db, { status = 'active' } = {}) {
  await ensureCharacterTables(db);
  const query = status
    ? db.prepare('SELECT * FROM character_sheet_traits WHERE status = ? ORDER BY origin ASC, evidence_count DESC, updated_at_ms DESC').bind(status)
    : db.prepare('SELECT * FROM character_sheet_traits ORDER BY origin ASC, evidence_count DESC, updated_at_ms DESC');
  const rows = (await query.all()).results ?? [];
  return rows.map(hydrateTrait);
}

// Applies a single proposed character-sheet addition or revision, enforcing all 5 drift guards in code.
export async function applyCharacterUpdate(db, proposal, {
  slot = 0,
  nowMs = Date.now(),
  validEvidenceIds = null,
} = {}) {
  await ensureCharacterTables(db);

  const category = proposal?.category;
  const text = cleanText(proposal?.text, 180);
  if (!CHARACTER_CATEGORIES.includes(category) || !text) {
    return { applied: false, reason: 'invalid_proposal' };
  }

  const traitId = cleanText(
    proposal.id || `self-${category}-${text.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28)}`,
    64
  );

  // GUARD 1: Immutable Creator Baseline — AI can never overwrite, mutate, or delete creator traits.
  const existingRow = await db.prepare('SELECT * FROM character_sheet_traits WHERE id = ?').bind(traitId).first();
  if (creatorIds.has(traitId) || existingRow?.origin === 'creator') {
    await logHistory(db, { traitId, category, action: 'rejected', reason: 'immutable_creator_baseline', evidenceIds: proposal.evidenceIds ?? [], slot });
    return { applied: false, traitId, reason: 'immutable_creator_baseline' };
  }

  // GUARD 5: Richness / Evidence Floor — cannot invent traits/beliefs without verified memory/episode IDs.
  const rawIds = Array.isArray(proposal.evidenceIds)
    ? [...new Set(proposal.evidenceIds.map(id => String(id).trim()).filter(Boolean))]
    : [];
  const verifiedIds = validEvidenceIds instanceof Set
    ? rawIds.filter(id => validEvidenceIds.has(id))
    : rawIds;
  const minNeeded = existingRow ? DRIFT_GUARDS.minEvidenceForUpdate : DRIFT_GUARDS.minEvidenceForNew;
  if (verifiedIds.length < minNeeded) {
    await logHistory(db, { traitId, category, action: 'rejected', reason: 'insufficient_evidence', evidenceIds: verifiedIds, slot });
    return { applied: false, traitId, reason: 'insufficient_evidence' };
  }

  // GUARD 4: Evolution Cooldown (12h minimum between updates on the same trait).
  if (existingRow && nowMs - Number(existingRow.updated_at_ms ?? 0) < DRIFT_GUARDS.cooldownMs) {
    await logHistory(db, { traitId, category, action: 'rejected', reason: 'evolution_cooldown_12h', evidenceIds: verifiedIds, slot });
    return { applied: false, traitId, reason: 'evolution_cooldown_12h' };
  }

  // GUARD 2: Max Drift Bound (<= 60% shift from baseline for numeric axes / confidence).
  const baselineVal = existingRow?.baseline_value != null
    ? Number(existingRow.baseline_value)
    : Number.isFinite(proposal.baselineValue) ? Number(proposal.baselineValue) : 0.5;
  const requestedVal = Number.isFinite(proposal.numericValue) ? Number(proposal.numericValue) : baselineVal;
  if (Math.abs(requestedVal - baselineVal) > DRIFT_GUARDS.maxDriftRatio + 1e-9) {
    await logHistory(db, { traitId, category, action: 'rejected', reason: 'max_drift_exceeded', evidenceIds: verifiedIds, slot });
    return { applied: false, traitId, reason: 'max_drift_exceeded' };
  }

  const confidence = Math.round(Math.max(0.05, Math.min(1.0, Number(proposal.confidence ?? existingRow?.confidence ?? 0.65))) * 1000) / 1000;
  const linkedThreadId = proposal.linkedThreadId ? cleanText(proposal.linkedThreadId, 64) : (existingRow?.linked_thread_id ?? null);

  if (existingRow) {
    const mergedEvidence = [...new Set([...parseJson(existingRow.evidence_ids_json, []), ...verifiedIds])].slice(-12);
    const history = parseJson(existingRow.revision_history_json, []);
    history.push({
      slot,
      atMs: nowMs,
      confidence,
      previousText: existingRow.text !== text ? existingRow.text : undefined,
      evidenceIds: verifiedIds,
      note: cleanText(proposal.note ?? 'Reinforced during reflection', 120),
    });
    await db.prepare(`
      UPDATE character_sheet_traits
      SET text = ?, numeric_value = ?, confidence = ?, evidence_ids_json = ?, evidence_count = ?,
          revision_history_json = ?, linked_thread_id = ?, status = 'active', updated_at_ms = ?, last_seen_slot = ?
      WHERE id = ?
    `).bind(
      text,
      requestedVal,
      confidence,
      JSON.stringify(mergedEvidence),
      mergedEvidence.length,
      JSON.stringify(history.slice(-10)),
      linkedThreadId,
      nowMs,
      slot,
      traitId
    ).run();
    await logHistory(db, { traitId, category, action: 'updated', reason: proposal.note ?? 'Evidence-backed update', evidenceIds: verifiedIds, slot });
    return { applied: true, action: 'updated', traitId, evidenceCount: mergedEvidence.length, confidence };
  }

  // GUARD 3: Max Trait Count Cap (baseline + 2 active traits per category; competes on evidence/recency).
  const catRows = (await db.prepare(
    "SELECT * FROM character_sheet_traits WHERE category = ? AND status = 'active'"
  ).bind(category).all()).results ?? [];
  const creatorCount = catRows.filter(r => r.origin === 'creator').length;
  const selfRows = catRows.filter(r => r.origin === 'self_developed');
  const maxTotal = creatorCount + DRIFT_GUARDS.maxExtraTraitsPerCategory;

  if (catRows.length >= maxTotal) {
    // Compete against weakest self-developed trait on evidence_count then updated_at_ms
    selfRows.sort((a, b) => (a.evidence_count - b.evidence_count) || (a.updated_at_ms - b.updated_at_ms));
    const weakest = selfRows[0];
    if (!weakest || verifiedIds.length <= Number(weakest.evidence_count)) {
      await logHistory(db, { traitId, category, action: 'rejected', reason: 'category_trait_cap', evidenceIds: verifiedIds, slot });
      return { applied: false, traitId, reason: 'category_trait_cap' };
    }
    await db.prepare("UPDATE character_sheet_traits SET status = 'retired', updated_at_ms = ? WHERE id = ?")
      .bind(nowMs, weakest.id).run();
    await logHistory(db, { traitId: weakest.id, category, action: 'retired', reason: `displaced_by:${traitId}`, evidenceIds: verifiedIds, slot });
  }

  const initialHistory = [{
    slot,
    atMs: nowMs,
    confidence,
    evidenceIds: verifiedIds,
    note: cleanText(proposal.note ?? 'Emerged from verified experience', 120),
  }];
  await db.prepare(`
    INSERT INTO character_sheet_traits (
      id, category, origin, text, numeric_value, baseline_value, confidence,
      evidence_ids_json, evidence_count, revision_history_json, linked_thread_id,
      status, created_at_ms, updated_at_ms, last_seen_slot
    ) VALUES (?, ?, 'self_developed', ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)
  `).bind(
    traitId,
    category,
    text,
    requestedVal,
    baselineVal,
    confidence,
    JSON.stringify(verifiedIds),
    verifiedIds.length,
    JSON.stringify(initialHistory),
    linkedThreadId,
    nowMs,
    nowMs,
    slot
  ).run();
  await logHistory(db, { traitId, category, action: 'added', reason: proposal.note ?? 'Emerged from verified experience', evidenceIds: verifiedIds, slot });
  return { applied: true, action: 'added', traitId, evidenceCount: verifiedIds.length, confidence };
}

// Retires self-developed traits that show no reinforcement for decaySlots (default 30 in-world days).
// Creator baseline traits are never retired.
export async function decayCharacterTraits(db, { slot = 0, nowMs = Date.now(), decaySlots = DRIFT_GUARDS.decaySlots } = {}) {
  await ensureCharacterTables(db);
  const rows = (await db.prepare(
    "SELECT * FROM character_sheet_traits WHERE origin = 'self_developed' AND status = 'active'"
  ).all()).results ?? [];
  const retired = [];
  for (const row of rows) {
    if (slot - Number(row.last_seen_slot ?? 0) >= decaySlots) {
      await db.prepare("UPDATE character_sheet_traits SET status = 'retired', updated_at_ms = ? WHERE id = ?")
        .bind(nowMs, row.id).run();
      await logHistory(db, { traitId: row.id, category: row.category, action: 'retired', reason: 'no_recent_evidence', slot });
      retired.push(row.id);
    }
  }
  return retired;
}

export async function publicCharacterSheet(db) {
  await ensureCharacterTables(db);
  const traits = await listCharacterTraits(db, { status: 'active' });
  const histRows = (await db.prepare(
    'SELECT trait_id, category, action, reason, evidence_ids_json, slot, created_at FROM character_sheet_history ORDER BY id DESC LIMIT 16'
  ).all()).results ?? [];

  const byCategory = {};
  for (const cat of CHARACTER_CATEGORIES) {
    byCategory[cat] = {
      creator: traits.filter(t => t.category === cat && t.origin === 'creator').map(({ id, text, confidence }) => ({ id, text, confidence })),
      selfDeveloped: traits.filter(t => t.category === cat && t.origin === 'self_developed').map(t => ({
        id: t.id,
        text: t.text,
        confidence: t.confidence,
        evidenceCount: t.evidenceCount,
        evidenceIds: t.evidenceIds,
        linkedThreadId: t.linkedThreadId,
        revisionHistory: t.revisionHistory,
      })),
    };
  }
  return {
    categories: byCategory,
    counts: {
      creator: traits.filter(t => t.origin === 'creator').length,
      selfDeveloped: traits.filter(t => t.origin === 'self_developed').length,
    },
    history: histRows.map(r => ({
      traitId: r.trait_id,
      category: r.category,
      action: r.action,
      reason: r.reason,
      evidenceIds: parseJson(r.evidence_ids_json, []),
      slot: r.slot,
      at: r.created_at,
    })),
  };
}

// Compact character sheet slice for Rocky's cognitive prompt context.
export async function compactCharacterContext(db) {
  await ensureCharacterTables(db);
  const traits = await listCharacterTraits(db, { status: 'active' });
  return {
    baseline: traits.filter(t => t.origin === 'creator').slice(0, 6).map(t => `[${t.category}] ${t.text}`),
    developed: traits.filter(t => t.origin === 'self_developed').slice(0, 8).map(t => ({
      category: t.category,
      text: t.text,
      confidence: t.confidence,
      evidence: t.evidenceCount,
    })),
  };
}
