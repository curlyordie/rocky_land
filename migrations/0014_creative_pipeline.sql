-- PR 3: Multi-session creative projects, self-built tool registry, sandboxed artifact deployments with rollback, and skill evidence
-- Remote D1 has no d1_migrations table, so worker/creative-store.js also runs idempotent CREATE TABLE IF NOT EXISTS lazily

CREATE TABLE IF NOT EXISTS creative_projects (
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
);

CREATE INDEX IF NOT EXISTS idx_creative_projects_status ON creative_projects(status, updated_at DESC);

CREATE TABLE IF NOT EXISTS registered_tools (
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
);

CREATE TABLE IF NOT EXISTS artifact_deployments (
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
);

CREATE INDEX IF NOT EXISTS idx_artifact_deployments_active ON artifact_deployments(project_id, is_active DESC, version DESC);

CREATE TABLE IF NOT EXISTS skill_evidence (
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
);

CREATE INDEX IF NOT EXISTS idx_skill_evidence_domain ON skill_evidence(domain, verified DESC, proficiency DESC);
