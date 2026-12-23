// PR 3: Idempotent D1 store for creative_projects, registered_tools, artifact_deployments, and skill_evidence.

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS creative_projects (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    kind TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('research','design','active','testing','debugging','published','paused','abandoned')),
    goal TEXT NOT NULL DEFAULT '',
    hypothesis TEXT NOT NULL DEFAULT '',
    tech_stack_json TEXT NOT NULL DEFAULT '[]',
    branch TEXT,
    repo_path TEXT,
    checkpoint_json TEXT NOT NULL DEFAULT '{}',
    last_error TEXT,
    retry_count INTEGER NOT NULL DEFAULT 0,
    linked_thread_id TEXT,
    linked_skills_json TEXT NOT NULL DEFAULT '[]',
    linked_learnings_json TEXT NOT NULL DEFAULT '[]',
    novelty_score REAL NOT NULL DEFAULT 1.0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS idx_creative_projects_status ON creative_projects(status, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS registered_tools (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    input_schema_json TEXT NOT NULL DEFAULT '{}',
    entrypoint TEXT NOT NULL,
    repo_commit TEXT NOT NULL,
    ci_status TEXT NOT NULL CHECK (ci_status IN ('pending','success','failed')),
    version INTEGER NOT NULL DEFAULT 1,
    active INTEGER NOT NULL DEFAULT 0,
    usage_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS artifact_deployments (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('sandbox_app','game','scene_manifest','tool','artwork')),
    repo_commit TEXT NOT NULL,
    ci_run_id TEXT,
    ci_status TEXT NOT NULL CHECK (ci_status IN ('pending','success','failed')),
    manifest_json TEXT NOT NULL DEFAULT '{}',
    bundle_html TEXT,
    bundle_url TEXT,
    sandbox_policy TEXT NOT NULL DEFAULT 'allow-scripts',
    is_active INTEGER NOT NULL DEFAULT 0,
    rolled_back_from INTEGER,
    deployed_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(project_id, version)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_artifact_deployments_active ON artifact_deployments(project_id, is_active DESC, version DESC)`,
  `CREATE TABLE IF NOT EXISTS skill_evidence (
    id TEXT PRIMARY KEY,
    domain TEXT NOT NULL,
    skill_name TEXT NOT NULL,
    question TEXT NOT NULL DEFAULT '',
    learning_ref TEXT,
    project_id TEXT,
    artifact_commit TEXT,
    proficiency INTEGER NOT NULL DEFAULT 1 CHECK (proficiency BETWEEN 1 AND 5),
    evidence_count INTEGER NOT NULL DEFAULT 1,
    verified INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS idx_skill_evidence_domain ON skill_evidence(domain, verified DESC, proficiency DESC)`,
];

const bootstrapped = new WeakSet();
const parseJson = (raw, fallback) => {
  if (typeof raw !== 'string' || !raw) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
};

export async function ensureCreativeTables(db) {
  if (!db) return false;
  if (bootstrapped.has(db)) return true;
  await db.batch(SCHEMA_STATEMENTS.map(sql => db.prepare(sql)));
  bootstrapped.add(db);
  return true;
}

export async function upsertCreativeProject(db, project) {
  await ensureCreativeTables(db);
  await db.prepare(`
    INSERT INTO creative_projects (
      id, title, kind, status, goal, hypothesis, tech_stack_json, branch, repo_path,
      checkpoint_json, last_error, retry_count, linked_thread_id, linked_skills_json,
      linked_learnings_json, novelty_score, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      kind = excluded.kind,
      status = excluded.status,
      goal = excluded.goal,
      hypothesis = excluded.hypothesis,
      tech_stack_json = excluded.tech_stack_json,
      branch = excluded.branch,
      repo_path = excluded.repo_path,
      checkpoint_json = excluded.checkpoint_json,
      last_error = excluded.last_error,
      retry_count = excluded.retry_count,
      linked_thread_id = excluded.linked_thread_id,
      linked_skills_json = excluded.linked_skills_json,
      linked_learnings_json = excluded.linked_learnings_json,
      novelty_score = excluded.novelty_score,
      updated_at = CURRENT_TIMESTAMP
  `).bind(
    project.id,
    String(project.title ?? '').slice(0, 140),
    project.kind ?? 'sandbox_app',
    project.status ?? 'active',
    String(project.goal ?? '').slice(0, 300),
    String(project.hypothesis ?? '').slice(0, 300),
    JSON.stringify(project.techStack ?? []),
    project.branch ?? `rocky/${project.id}`,
    project.repoPath ?? null,
    JSON.stringify(project.checkpoint ?? {}),
    project.lastError ? String(project.lastError).slice(0, 400) : null,
    Number(project.retryCount ?? 0),
    project.linkedThreadId ?? null,
    JSON.stringify(project.linkedSkills ?? []),
    JSON.stringify(project.linkedLearnings ?? []),
    Number(project.noveltyScore ?? 1.0)
  ).run();
  return project.id;
}

export async function listCreativeProjects(db, { status = null, limit = 20 } = {}) {
  await ensureCreativeTables(db);
  const stmt = status
    ? db.prepare('SELECT * FROM creative_projects WHERE status = ? ORDER BY updated_at DESC LIMIT ?').bind(status, limit)
    : db.prepare('SELECT * FROM creative_projects ORDER BY updated_at DESC LIMIT ?').bind(limit);
  const rows = (await stmt.all()).results ?? [];
  return rows.map(row => ({
    id: row.id,
    title: row.title,
    kind: row.kind,
    status: row.status,
    goal: row.goal,
    hypothesis: row.hypothesis,
    techStack: parseJson(row.tech_stack_json, []),
    branch: row.branch,
    repoPath: row.repo_path,
    checkpoint: parseJson(row.checkpoint_json, {}),
    lastError: row.last_error,
    retryCount: Number(row.retry_count ?? 0),
    linkedThreadId: row.linked_thread_id,
    linkedSkills: parseJson(row.linked_skills_json, []),
    linkedLearnings: parseJson(row.linked_learnings_json, []),
    noveltyScore: Number(row.novelty_score ?? 1),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export async function listActiveDeployments(db, limit = 20) {
  await ensureCreativeTables(db);
  const rows = (await db.prepare(
    'SELECT * FROM artifact_deployments WHERE is_active = 1 ORDER BY deployed_at DESC, version DESC LIMIT ?'
  ).bind(limit).all()).results ?? [];
  return rows.map(row => ({
    id: row.id,
    projectId: row.project_id,
    version: Number(row.version),
    kind: row.kind,
    repoCommit: row.repo_commit,
    ciRunId: row.ci_run_id,
    ciStatus: row.ci_status,
    manifest: parseJson(row.manifest_json, {}),
    bundleHtml: row.bundle_html,
    bundleUrl: row.bundle_url,
    sandboxPolicy: row.sandbox_policy,
    isActive: Boolean(row.is_active),
    rolledBackFrom: row.rolled_back_from == null ? null : Number(row.rolled_back_from),
    deployedAt: row.deployed_at,
  }));
}
