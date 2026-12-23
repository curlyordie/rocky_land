// PR 3: Cumulative Research-to-Skill Engine.
// Links curiosity -> questions -> research findings -> concrete experiments -> verified artifacts ->
// demonstrated skills, and emits an unapplied-research DELTA signal when Rocky hoards summaries
// without experimenting.

import { ensureCreativeTables, listCreativeProjects } from './creative-store.js';

export async function recordSkillEvidence(db, {
  id = null,
  domain,
  skillName,
  question = '',
  learningRef = null,
  projectId = null,
  artifactCommit = null,
  verified = false,
} = {}) {
  await ensureCreativeTables(db);
  const skillId = id || `skill-${String(domain || 'general').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${String(skillName || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28)}`;
  const existing = await db.prepare('SELECT * FROM skill_evidence WHERE id = ?').bind(skillId).first();
  if (existing) {
    const nextCount = Number(existing.evidence_count ?? 1) + 1;
    const isNowVerified = Boolean(existing.verified) || Boolean(verified && artifactCommit);
    const nextProficiency = Math.min(5, isNowVerified ? Math.max(Number(existing.proficiency ?? 1), Math.min(5, 1 + Math.floor(nextCount / 2))) : Number(existing.proficiency ?? 1));
    await db.prepare(`
      UPDATE skill_evidence
      SET question = COALESCE(NULLIF(?, ''), question),
          learning_ref = COALESCE(?, learning_ref),
          project_id = COALESCE(?, project_id),
          artifact_commit = COALESCE(?, artifact_commit),
          proficiency = ?,
          evidence_count = ?,
          verified = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).bind(question, learningRef, projectId, artifactCommit, nextProficiency, nextCount, isNowVerified ? 1 : 0, skillId).run();
    return { id: skillId, proficiency: nextProficiency, evidenceCount: nextCount, verified: isNowVerified };
  }

  const isVerified = Boolean(verified && artifactCommit);
  const proficiency = isVerified ? 2 : 1;
  await db.prepare(`
    INSERT INTO skill_evidence (
      id, domain, skill_name, question, learning_ref, project_id, artifact_commit, proficiency, evidence_count, verified
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `).bind(
    skillId,
    String(domain ?? 'general').slice(0, 48),
    String(skillName ?? '').slice(0, 80),
    String(question ?? '').slice(0, 200),
    learningRef,
    projectId,
    artifactCommit,
    proficiency,
    isVerified ? 1 : 0
  ).run();
  return { id: skillId, proficiency, evidenceCount: 1, verified: isVerified };
}

export async function listDemonstratedSkills(db, { verifiedOnly = false, limit = 24 } = {}) {
  await ensureCreativeTables(db);
  const sql = verifiedOnly
    ? 'SELECT * FROM skill_evidence WHERE verified = 1 ORDER BY proficiency DESC, evidence_count DESC LIMIT ?'
    : 'SELECT * FROM skill_evidence ORDER BY verified DESC, proficiency DESC, evidence_count DESC LIMIT ?';
  const rows = (await db.prepare(sql).bind(limit).all()).results ?? [];
  return rows.map(row => ({
    id: row.id,
    domain: row.domain,
    skillName: row.skill_name,
    question: row.question,
    learningRef: row.learning_ref,
    projectId: row.project_id,
    artifactCommit: row.artifact_commit,
    proficiency: Number(row.proficiency),
    evidenceCount: Number(row.evidence_count),
    verified: Boolean(row.verified),
    updatedAt: row.updated_at,
  }));
}

// Detects when Rocky has accumulated research findings with 0 linked experiments/projects,
// producing a concrete cognitive DELTA signal so he applies knowledge instead of hoarding summaries.
export async function detectUnappliedResearch(db, { learnings = null, applications = [], minUnapplied = 3 } = {}) {
  await ensureCreativeTables(db);
  const projects = await listCreativeProjects(db, { limit: 50 });
  const appliedRefs = new Set(applications.filter(item=>item?.source?.url && item.kind!=='review')
    .map(item=>String(item.source.url).toLowerCase()));
  for (const p of projects) {
    for (const ref of p.linkedLearnings) appliedRefs.add(String(ref).toLowerCase());
  }
  const skills = await listDemonstratedSkills(db, { limit: 50 });
  for (const s of skills) {
    if (s.learningRef && s.projectId) appliedRefs.add(String(s.learningRef).toLowerCase());
  }

  let items = Array.isArray(learnings) ? learnings : [];
  if (!items.length) {
    try {
      const rows = (await db.prepare(
        "SELECT id, topic, question, url FROM rocky_learnings ORDER BY slot DESC LIMIT 20"
      ).all()).results ?? [];
      items = rows.map(r => ({ ref: String(r.url || r.topic || r.id), topic: r.topic, question: r.question }));
    } catch {
      items = [];
    }
  }

  const unapplied = items.filter(item => {
    const key = String(item.ref ?? item.topic ?? '').toLowerCase();
    return key && !appliedRefs.has(key);
  });

  if (unapplied.length < minUnapplied) {
    return { triggered: false, unappliedCount: unapplied.length, topics: [] };
  }
  return {
    triggered: true,
    trigger: 'unapplied_research',
    unappliedCount: unapplied.length,
    topics: unapplied.slice(0, 5).map(item => item.topic ?? item.ref),
    message: `Researched ${unapplied.length} subjects with 0 linked experiments; consider applying one in a real project.`,
  };
}
