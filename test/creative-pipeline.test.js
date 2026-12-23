import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Miniflare } from 'miniflare';
import { ensureCreativeTables, listActiveDeployments, listCreativeProjects, upsertCreativeProject } from '../worker/creative-store.js';
import { detectUnappliedResearch, listDemonstratedSkills, recordSkillEvidence } from '../worker/skill-loop.js';
import { checkArtifactNovelty, codeSimilarity, mechanicSignature } from '../worker/artifact-novelty.js';
import { REQUIRED_SANDBOX_POLICY, validateSandboxBundle } from '../worker/artifact-sandbox.js';
import { assertWorkspaceBoundary, autoPublishDeployment, pollWorkflowRun, registerVerifiedTool, rollbackDeployment } from '../worker/github-ci.js';
import { RETIRED_GAME_TEMPLATES } from '../worker/workshop-games.js';
import { makeProject, projectHtml } from '../worker/workshop.js';
import { chooseSubject, makeDrawing } from '../worker/drawings.js';

const runtime = new Miniflare({
  cf: false, enableDevRegistry: false, telemetry: { enabled: false },
  workers: [{ config: { name: 'creative-pipeline-tests', compatibilityDate: '2025-11-01',
    manifest: { mainModule: 'index.js', modules: { 'index.js': { type: 'esm', contents: 'export default {fetch(){return new Response("ok")}}' } } },
    env: { CREA_A: { type: 'd1', id: 'CREA_A' }, CREA_B: { type: 'd1', id: 'CREA_B' } } } }]
});

let dbA, dbB;
before(async () => {
  dbA = await runtime.getD1Database('CREA_A');
  dbB = await runtime.getD1Database('CREA_B');
});
after(() => runtime.dispose());

test('idempotent 0014 creative pipeline bootstrap runs twice safely with no d1_migrations', async () => {
  assert.equal(await ensureCreativeTables(dbA), true);
  assert.equal(await ensureCreativeTables(dbA), true);
  await upsertCreativeProject(dbA, { id: 'proj-boids', title: 'Boids Pond', kind: 'sandbox_app', status: 'active', goal: 'Test steering forces', linkedLearnings: ['https://en.wikipedia.org/wiki/Boids'] });
  const projects = await listCreativeProjects(dbA);
  assert.equal(projects.length, 1);
  assert.equal(projects[0].id, 'proj-boids');
});

test('retired templates are blocked for new self-directed generations while archive remains readable/playable', async () => {
  assert.ok(RETIRED_GAME_TEMPLATES.has('circuit') && RETIRED_GAME_TEMPLATES.has('supply') && RETIRED_GAME_TEMPLATES.has('rhythm'));

  // Historical archive items still render cleanly via projectHtml
  for (const legacyType of ['circuit', 'supply', 'rhythm']) {
    const html = projectHtml({ slot: 99, type: legacyType, title: 'Archived', topic: 'Old', note: 'Archive' });
    assert.match(html, /<div id="board">/);
  }

  // Self-directed Chalk Wall refuses stock fallback when no fresh subject exists
  const noStock = chooseSubject({ slot: 500, reading: [], drawn: [{ topic: 'Ricky', motif: 'pet' }], interests: [], allowStock: false });
  assert.equal(noStock, null);
  assert.equal(makeDrawing(noStock, 500), null);

  // Self-directed Workshop refuses generating a new retired built-in template
  const res = await makeProject(
    { DB: dbB, AI_MODE: 'mock' },
    { slot: 100, life: { selfDirected: true, journal: [], traits: {} } },
    {},
    { intention: { subject: 'Circuit', format: 'circuit', area: 'tech' }, thought: 'Try circuit' },
    '2026-12-23T06:00:00Z',
    null
  );
  assert.equal(res, null);
});

test('research-to-skill loop upgrades proficiency on verified commits and detects unapplied research', async () => {
  // 3 unapplied research topics trigger unapplied_research DELTA signal
  const signal = await detectUnappliedResearch(dbB, {
    learnings: [
      { ref: 'https://en.wikipedia.org/wiki/Boids', topic: 'Boids' },
      { ref: 'https://en.wikipedia.org/wiki/Perlin_noise', topic: 'Perlin noise' },
      { ref: 'https://en.wikipedia.org/wiki/Wave_equation', topic: 'Wave equation' },
    ],
    minUnapplied: 3,
  });
  assert.equal(signal.triggered, true);
  assert.equal(signal.trigger, 'unapplied_research');
  assert.equal(signal.unappliedCount, 3);

  // Record skill evidence -> verified commit upgrades proficiency
  const s1 = await recordSkillEvidence(dbB, {
    domain: 'graphics', skillName: 'Canvas Steering', question: 'How do boids flock?',
    learningRef: 'https://en.wikipedia.org/wiki/Boids', projectId: 'proj-boids', artifactCommit: 'abc1234', verified: true,
  });
  assert.equal(s1.verified, true);
  assert.equal(s1.proficiency, 2);

  // Once linked to a project, unapplied count drops below threshold
  await upsertCreativeProject(dbB, { id: 'proj-boids', title: 'Boids', kind: 'sandbox_app', linkedLearnings: ['https://en.wikipedia.org/wiki/Boids'] });
  const afterApply = await detectUnappliedResearch(dbB, {
    learnings: [
      { ref: 'https://en.wikipedia.org/wiki/Boids', topic: 'Boids' },
      { ref: 'https://en.wikipedia.org/wiki/Perlin_noise', topic: 'Perlin noise' },
      { ref: 'https://en.wikipedia.org/wiki/Wave_equation', topic: 'Wave equation' },
    ],
    minUnapplied: 3,
  });
  assert.equal(afterApply.triggered, false);
  const skills = await listDemonstratedSkills(dbB, { verifiedOnly: true });
  assert.equal(skills.length, 1);
});

test('anti-clone guard catches palette-swapped art, reskinned tic-tac-toe, and code clones while allowing same-project iteration', () => {
  // 1. Re-skinned tic-tac-toe mechanic clone caught
  const ttt1 = { grid: { rows: 3, cols: 3 }, winCondition: '3 in a row', turnLoop: 'alternating', mechanics: ['place', 'turn'] };
  const ttt2 = { grid: { rows: 3, cols: 3 }, winCondition: '3 in a row', turnLoop: 'alternating', mechanics: ['turn', 'place'] };
  assert.equal(mechanicSignature(ttt1), mechanicSignature(ttt2));
  const gameCheck = checkArtifactNovelty({ kind: 'game', projectId: 'new-ttt', gameSpec: ttt2, existingArtifacts: [{ id: 'old-ttt', projectId: 'old-ttt', gameSpec: ttt1 }] });
  assert.equal(gameCheck.novel, false);
  assert.equal(gameCheck.reason, 'mechanic_clone');

  // 2. Palette-swapped SVG caught (ignores hex colors)
  const svgA = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="30" fill="#ff0000"/><rect x="10" y="10" width="20" height="20" stroke="#00ff00"/></svg>';
  const svgB = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="30" fill="#123456"/><rect x="10" y="10" width="20" height="20" stroke="#abcdef"/></svg>';
  const artCheck = checkArtifactNovelty({ kind: 'artwork', projectId: 'art-2', visual: svgB, existingArtifacts: [{ id: 'art-1', projectId: 'art-1', visual: svgA }] });
  assert.equal(artCheck.novel, false);
  assert.equal(artCheck.reason, 'visual_palette_swap');

  // 3. Lightly renamed source code clone caught
  const codeA = 'function tick(dt){ const v = pos + vel * dt; renderCircle(v, 12, "red"); return v; }';
  const codeB = 'function tick(dt){ const v = pos + vel * dt; renderCircle(v, 15, "blue"); return v; }';
  assert.ok(codeSimilarity(codeA, codeB) >= 0.72);
  const codeCheck = checkArtifactNovelty({ kind: 'sandbox_app', projectId: 'app-2', code: codeB, existingArtifacts: [{ id: 'app-1', projectId: 'app-1', code: codeA }] });
  assert.equal(codeCheck.novel, false);
  assert.equal(codeCheck.reason, 'code_clone');

  // 4. Legitimate iteration on the SAME projectId is allowed
  const iterCheck = checkArtifactNovelty({ kind: 'sandbox_app', projectId: 'app-1', code: codeB, existingArtifacts: [{ id: 'app-1', projectId: 'app-1', code: codeA }] });
  assert.equal(iterCheck.novel, true);
  assert.equal(iterCheck.reason, 'same_project_iteration');
});

test('sandbox policy rejects allow-same-origin, unsafe globals, owner endpoints, and oversized bundles', () => {
  assert.equal(validateSandboxBundle({ bundleHtml: '<canvas id="c"></canvas>', sandboxPolicy: 'allow-scripts allow-same-origin' }).valid, false);
  assert.equal(validateSandboxBundle({ bundleHtml: '<script>window.parent.postMessage(1,"*")</script>' }).valid, false);
  assert.equal(validateSandboxBundle({ bundleHtml: '<script>console.log(document.cookie)</script>' }).valid, false);
  assert.equal(validateSandboxBundle({ bundleHtml: '<script>fetch("/api/rocky/owner")</script>' }).valid, false);
  assert.equal(validateSandboxBundle({ bundleHtml: 'x'.repeat(130_000) }).valid, false);
  assert.equal(validateSandboxBundle({ bundleHtml: '<!doctype html><canvas id="c"></canvas><script>const ctx = c.getContext("2d");</script>', sandboxPolicy: REQUIRED_SANDBOX_POLICY }).valid, true);
});

test('GitHub CI boundary, tool registration, auto-publish on CI pass, and instant 1-call D1 rollback', async () => {
  // Core runtime repo is strictly forbidden
  assert.equal(assertWorkspaceBoundary({ ROCKY_GITHUB_OWNER: 'curlyordie', ROCKY_GITHUB_REPO: 'rocky_land', ROCKY_GITHUB_BRANCH: 'main' }).ok, false);
  assert.equal(assertWorkspaceBoundary({ ROCKY_GITHUB_OWNER: 'rockyland-ai', ROCKY_GITHUB_REPO: 'rocky-workspace', ROCKY_GITHUB_BRANCH: 'main' }).ok, true);

  // Poll workflow run maps real GitHub Actions response cleanly
  const polled = await pollWorkflowRun(
    { ROCKY_GITHUB_OWNER: 'rockyland-ai', ROCKY_GITHUB_REPO: 'rocky-workspace', ROCKY_GITHUB_BRANCH: 'main', ROCKY_GITHUB_TOKEN: 'ghp_test1234567890' },
    'sha111',
    async () => new Response(JSON.stringify({ workflow_runs: [{ id: 77, status: 'completed', conclusion: 'success', html_url: 'https://github.com/run/77' }] }), { status: 200 })
  );
  assert.equal(polled.status, 'success');
  assert.equal(polled.runId, '77');

  // Auto-publish rejects failed or pending CI
  const failPub = await autoPublishDeployment(dbA, { projectId: 'proj-boids', repoCommit: 'sha0', ciStatus: 'failed', bundleHtml: '<canvas></canvas>' });
  assert.equal(failPub.published, false);

  // Auto-publish v1 & v2 on verified CI success
  const v1 = await autoPublishDeployment(dbA, { projectId: 'proj-boids', kind: 'sandbox_app', repoCommit: 'sha1', ciRunId: '77', ciStatus: 'success', bundleHtml: '<canvas id="v1"></canvas>' });
  assert.equal(v1.published, true);
  assert.equal(v1.version, 1);

  const v2 = await autoPublishDeployment(dbA, { projectId: 'proj-boids', kind: 'sandbox_app', repoCommit: 'sha2', ciRunId: '78', ciStatus: 'success', bundleHtml: '<canvas id="v2"></canvas>' });
  assert.equal(v2.published, true);
  assert.equal(v2.version, 2);

  // Instant 1-call rollback restores v1
  const rb = await rollbackDeployment(dbA, { projectId: 'proj-boids' });
  assert.equal(rb.rolledBack, true);
  assert.equal(rb.fromVersion, 2);
  assert.equal(rb.restoredVersion, 1);

  const active = await listActiveDeployments(dbA);
  assert.equal(active.length, 1);
  assert.equal(active[0].version, 1);
  assert.equal(active[0].rolledBackFrom, 2);

  // Self-built tool registration enforces CI pass and blocks reserved core names
  const badTool = await registerVerifiedTool(dbA, { name: 'owner', entrypoint: 'tools/owner.js', repoCommit: 'sha2', ciStatus: 'success' });
  assert.equal(badTool.registered, false);
  const goodTool = await registerVerifiedTool(dbA, { name: 'perlin_noise_grid', description: 'Generates 2D Perlin noise fields', entrypoint: 'tools/perlin.js', repoCommit: 'sha2', ciStatus: 'success' });
  assert.equal(goodTool.registered, true);
  assert.equal(goodTool.version, 1);
});
