// PR 3: Secure GitHub CI & Auto-Publish Sandboxed Deployment Pipeline with Instant D1 Rollback.
// Uses existing ROCKY_GITHUB_TOKEN / ROCKY_GITHUB_OWNER / ROCKY_GITHUB_REPO / ROCKY_GITHUB_BRANCH.
// Strictly blocks any write targeting core runtime repo (curlyordie/rocky_land) and never
// fabricates commits, CI runs, or deployments.

import { REQUIRED_SANDBOX_POLICY, validateSandboxBundle } from './artifact-sandbox.js';
import { ensureCreativeTables } from './creative-store.js';
import { githubTarget } from './github-workspace.js';

const CORE_RUNTIME_REPOS = new Set(['curlyordie/rocky_land']);

export function assertWorkspaceBoundary(env) {
  const target = githubTarget(env);
  if (!target?.repository) return { ok: false, reason: 'github_workspace_unconfigured', target };
  if (CORE_RUNTIME_REPOS.has(target.repository.toLowerCase())) {
    return { ok: false, reason: 'core_runtime_repo_forbidden', target };
  }
  return { ok: true, target };
}

// Polls real GitHub Actions workflow run status for a verified commit SHA (never fabricated).
export async function pollWorkflowRun(env, commitSha, request = fetch) {
  const boundary = assertWorkspaceBoundary(env);
  if (!boundary.ok) return { ok: false, status: 'failed', reason: boundary.reason };
  const token = typeof env?.ROCKY_GITHUB_TOKEN === 'string' ? env.ROCKY_GITHUB_TOKEN.trim() : '';
  if (!token) return { ok: false, status: 'failed', reason: 'missing_github_token' };

  const url = `https://api.github.com/repos/${boundary.target.repository}/actions/runs?head_sha=${encodeURIComponent(commitSha)}&per_page=5`;
  const res = await request(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Rocky-Land',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  if (!res.ok) return { ok: false, status: 'failed', reason: `github_http_${res.status}` };
  const body = await res.json();
  const run = body?.workflow_runs?.[0];
  if (!run) return { ok: true, status: 'pending', runId: null, conclusion: null };
  if (run.status !== 'completed') {
    return { ok: true, status: 'pending', runId: String(run.id), conclusion: null, htmlUrl: run.html_url };
  }
  return {
    ok: true,
    status: run.conclusion === 'success' ? 'success' : 'failed',
    runId: String(run.id),
    conclusion: run.conclusion,
    htmlUrl: run.html_url,
  };
}

// Auto-publishes a sandboxed artifact ONLY when CI is verified 'success' and sandbox security passes.
export async function autoPublishDeployment(db, {
  projectId,
  kind = 'sandbox_app',
  repoCommit,
  ciRunId = null,
  ciStatus,
  manifest = {},
  bundleHtml = null,
  bundleUrl = null,
  sandboxPolicy = REQUIRED_SANDBOX_POLICY,
} = {}) {
  await ensureCreativeTables(db);

  if (!projectId || !repoCommit) {
    return { published: false, reason: 'missing_project_or_commit' };
  }
  if (ciStatus !== 'success') {
    return { published: false, reason: `ci_not_passing:${ciStatus ?? 'unknown'}` };
  }

  const security = validateSandboxBundle({ kind, bundleHtml, manifest, sandboxPolicy });
  if (!security.valid) {
    return { published: false, reason: security.reason };
  }

  const latest = await db.prepare(
    'SELECT MAX(version) AS maxVersion FROM artifact_deployments WHERE project_id = ?'
  ).bind(projectId).first();
  const nextVersion = Number(latest?.maxVersion ?? 0) + 1;
  const deploymentId = `dep-${projectId}-v${nextVersion}`;

  await db.batch([
    db.prepare('UPDATE artifact_deployments SET is_active = 0 WHERE project_id = ? AND is_active = 1').bind(projectId),
    db.prepare(`
      INSERT INTO artifact_deployments (
        id, project_id, version, kind, repo_commit, ci_run_id, ci_status,
        manifest_json, bundle_html, bundle_url, sandbox_policy, is_active, deployed_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'success', ?, ?, ?, ?, 1, CURRENT_TIMESTAMP)
    `).bind(
      deploymentId, projectId, nextVersion, kind, repoCommit, ciRunId,
      JSON.stringify(manifest ?? {}), bundleHtml, bundleUrl, REQUIRED_SANDBOX_POLICY
    ),
  ]);

  return { published: true, id: deploymentId, projectId, version: nextVersion, repoCommit, sandboxPolicy: REQUIRED_SANDBOX_POLICY };
}

// Instant 1-call D1 rollback: flips is_active back to the prior verified version (or targetVersion).
export async function rollbackDeployment(db, { projectId, targetVersion = null } = {}) {
  await ensureCreativeTables(db);
  const active = await db.prepare(
    'SELECT version FROM artifact_deployments WHERE project_id = ? AND is_active = 1 LIMIT 1'
  ).bind(projectId).first();
  const currentVersion = active ? Number(active.version) : null;

  const target = targetVersion != null
    ? await db.prepare(
        "SELECT * FROM artifact_deployments WHERE project_id = ? AND version = ? AND ci_status = 'success' LIMIT 1"
      ).bind(projectId, targetVersion).first()
    : await db.prepare(
        "SELECT * FROM artifact_deployments WHERE project_id = ? AND ci_status = 'success' AND version < COALESCE(?, 999999) ORDER BY version DESC LIMIT 1"
      ).bind(projectId, currentVersion).first();

  if (!target) {
    return { rolledBack: false, reason: 'no_prior_verified_version', currentVersion };
  }

  await db.batch([
    db.prepare('UPDATE artifact_deployments SET is_active = 0 WHERE project_id = ? AND is_active = 1').bind(projectId),
    db.prepare(
      'UPDATE artifact_deployments SET is_active = 1, rolled_back_from = ?, deployed_at = CURRENT_TIMESTAMP WHERE id = ?'
    ).bind(currentVersion, target.id),
  ]);

  return {
    rolledBack: true,
    projectId,
    fromVersion: currentVersion,
    restoredVersion: Number(target.version),
    deploymentId: target.id,
  };
}

// Registers a self-built reusable tool ONLY after CI verification and sandbox/name safety checks pass.
export async function registerVerifiedTool(db, {
  name,
  description = '',
  inputSchema = {},
  entrypoint,
  repoCommit,
  ciStatus,
} = {}) {
  await ensureCreativeTables(db);
  if (ciStatus !== 'success') return { registered: false, reason: `ci_not_passing:${ciStatus ?? 'unknown'}` };
  if (!repoCommit) return { registered: false, reason: 'missing_repo_commit' };

  const check = validateSandboxBundle({ kind: 'tool', manifest: { name, entrypoint } });
  if (!check.valid) return { registered: false, reason: check.reason };

  const normalized = String(name).trim().toLowerCase();
  const existing = await db.prepare('SELECT id, version FROM registered_tools WHERE name = ?').bind(normalized).first();
  const version = existing ? Number(existing.version) + 1 : 1;
  const id = existing?.id ?? `tool-${normalized}`;

  await db.prepare(`
    INSERT INTO registered_tools (
      id, name, description, input_schema_json, entrypoint, repo_commit, ci_status, version, active, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'success', ?, 1, CURRENT_TIMESTAMP)
    ON CONFLICT(name) DO UPDATE SET
      description = excluded.description,
      input_schema_json = excluded.input_schema_json,
      entrypoint = excluded.entrypoint,
      repo_commit = excluded.repo_commit,
      ci_status = 'success',
      version = excluded.version,
      active = 1,
      updated_at = CURRENT_TIMESTAMP
  `).bind(id, normalized, String(description).slice(0, 240), JSON.stringify(inputSchema), entrypoint, repoCommit, version).run();

  return { registered: true, id, name: normalized, version, repoCommit };
}
