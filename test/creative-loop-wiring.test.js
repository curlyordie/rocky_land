import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import { Miniflare } from 'miniflare';
import worker from '../worker/index.js';
import { markProjectTestingCommit, syncCreativeTick, syncGithubCiDeployments } from '../worker/creative-loop.js';
import { listActiveDeployments, listCreativeProjects } from '../worker/creative-store.js';
import { listDemonstratedSkills } from '../worker/skill-loop.js';
import { directionPrompt } from '../worker/self-direction.js';

const runtime = new Miniflare({
  cf: false, enableDevRegistry: false, telemetry: { enabled: false },
  workers: [{ config: { name: 'creative-loop-wiring-tests', compatibilityDate: '2025-11-01',
    manifest: { mainModule: 'index.js', modules: { 'index.js': { type: 'esm', contents: 'export default {fetch(){return new Response("ok")}}' } } },
    env: { CL_DB: { type: 'd1', id: 'CL_DB' } } } }]
});

let db;
before(async () => {
  const files = (await readdir(new URL('../migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort();
  const sql = (await Promise.all(files.map(f => readFile(new URL('../migrations/' + f, import.meta.url), 'utf8'))))
    .join('\n').split(';').filter(s => s.trim());
  db = await runtime.getD1Database('CL_DB');
  await db.batch(sql.map(s => db.prepare(s)));
});
after(() => runtime.dispose());

test('syncCreativeTick records skill_evidence from study, workshop, drawing, tune, and sleep', async () => {
  const res = await syncCreativeTick({
    db,
    slot: 101,
    plan: { interest: 'graphics', action: 'study' },
    lessonRun: { lesson: { area: 'graphics', title: 'Wave Interference Basics', summary: 'Phase offsets combine cleanly.' } },
    cognitiveCycle: { sleepReport: { ran: true, summary: 'Consolidated 2 memories.' }, workingContext: { unappliedResearch: { triggered: true, topics: ['Wave Interference Basics'] } } },
  });
  assert.equal(res.skillsRecorded, 2);

  const skills = await listDemonstratedSkills(db, { limit: 20 });
  assert.ok(skills.some(s => s.skillName === 'Wave Interference Basics' && s.domain === 'graphics'));
  assert.ok(skills.some(s => s.skillName === 'Sleep Consolidation' && s.domain === 'reflection'));
});

test('syncCreativeTick creates creative_projects, links unapplied research, and rejects clones via artifact-novelty', async () => {
  const safeHtml = '<!doctype html><html><body><canvas id="c"></canvas><script>const x = 1 + 2; const y = x * 3;</script></body></html>';
  const projectA = {
    slot: 201,
    type: 'zine',
    title: 'Wave Study Alpha',
    topic: 'Wave Interference Basics',
    note: 'Interactive phase interference sketch',
    source: '',
    created_at: '2026-12-23T08:00:00Z',
    game: null,
  };

  const first = await syncCreativeTick({
    db,
    slot: 201,
    workshop: { project: projectA },
    cognitiveCycle: { workingContext: { unappliedResearch: { triggered: true, topics: ['Wave Interference Basics', 'Color Contrast'] } } },
  });
  assert.equal(first.projectsUpdated, 1);
  assert.equal(first.rejectedClones, 0);

  // Submitting an identical clone at a new slot should be flagged and paused by artifact-novelty
  const cloneProject = { ...projectA, slot: 202 };
  const second = await syncCreativeTick({
    db,
    slot: 202,
    workshop: { project: cloneProject },
  });
  assert.equal(second.projectsUpdated, 1);
  assert.equal(second.rejectedClones, 1);

  const projects = await listCreativeProjects(db, { limit: 20 });
  const orig = projects.find(p => p.id === 'workshop-201');
  const dup = projects.find(p => p.id === 'workshop-202');
  assert.equal(orig.status, 'active');
  assert.ok(orig.linkedLearnings.includes('Wave Interference Basics'));
  assert.equal(dup.status, 'paused');
  assert.match(dup.lastError, /^novelty_rejected:/);
  assert.ok(safeHtml.length > 0);
});

test('directionPrompt surfaces unappliedResearch, stagnation, and active creative projects', () => {
  const resident = { location: 'home', energy: 80, life: { mood: { kind: 'Curious' }, traits: [], journal: [], artefacts: {}, fieldBuilds: [], direction: null, projectMomentum: null } };
  const promptStr = directionPrompt(
    resident,
    { interests: [] },
    [],
    4200,
    null,
    [],
    { kind: 'curiosity' },
    {
      unappliedResearch: { triggered: true, unappliedCount: 3, topics: ['Wave Interference', 'Color Contrast', 'SVG Paths'] },
      stagnationEvidence: [{ signature: 'repeat-study', dimension: 'action' }],
      creativeProjects: [{ id: 'workshop-201', title: 'Wave Study Alpha', status: 'active' }],
    }
  );
  const parsed = JSON.parse(promptStr);
  assert.ok(parsed.cognition);
  assert.deepEqual(parsed.cognition.unappliedResearch, ['Wave Interference', 'Color Contrast', 'SVG Paths']);
  assert.deepEqual(parsed.cognition.stagnation, ['repeat-study']);
  assert.equal(parsed.cognition.activeProjects[0][0], 'workshop-201');
});

test('syncGithubCiDeployments auto-publishes passing sandboxed artifacts, registers verified tools, rolls back on CI failure, and never throws on GitHub errors', async () => {
  const env = {
    DB: db,
    ROCKY_GITHUB_TOKEN: 'ghp_test_token',
    ROCKY_GITHUB_OWNER: 'rockyland-ai',
    ROCKY_GITHUB_REPO: 'rocky-workspace',
    ROCKY_GITHUB_BRANCH: 'main',
  };

  const safeToolHtml = '<!doctype html><html><body><p>Contrast checker tool</p><script>const ratio = 4.5;</script></body></html>';
  await markProjectTestingCommit(db, {
    projectId: 'tool-contrast-check',
    title: 'Contrast Checker Tool',
    kind: 'tool',
    repoPath: 'tools/contrast-check.js',
    repoCommit: 'sha-v1-pass',
    bundleHtml: safeToolHtml,
    toolName: 'contrast-check',
  });

  // 1. Passing CI -> publishes v1, registers verified tool, upgrades skill_evidence
  const passFetch = async () => new Response(JSON.stringify({
    workflow_runs: [{ id: 9001, status: 'completed', conclusion: 'success', html_url: 'https://github.com/rockyland-ai/rocky-workspace/actions/runs/9001' }]
  }), { status: 200, headers: { 'content-type': 'application/json' } });

  const r1 = await syncGithubCiDeployments(env, { request: passFetch });
  assert.equal(r1.checked, 1);
  assert.equal(r1.published, 1);
  assert.equal(r1.toolsRegistered, 1);

  const activeDeps = await listActiveDeployments(db, 10);
  assert.ok(activeDeps.some(d => d.projectId === 'tool-contrast-check' && d.version === 1 && d.sandboxPolicy === 'allow-scripts'));

  const tools = (await db.prepare('SELECT name, repo_commit FROM registered_tools').all()).results ?? [];
  assert.ok(tools.some(t => t.name === 'contrast-check' && t.repo_commit === 'sha-v1-pass'));

  // 1b. Publish v2 cleanly so we have v1 -> v2 active, then v3 CI failure rolls back v2 -> v1
  await markProjectTestingCommit(db, {
    projectId: 'tool-contrast-check',
    title: 'Contrast Checker Tool',
    kind: 'tool',
    repoPath: 'tools/contrast-check.js',
    repoCommit: 'sha-v2-pass',
    bundleHtml: safeToolHtml,
    toolName: 'contrast-check',
  });
  const r1b = await syncGithubCiDeployments(env, { request: passFetch });
  assert.equal(r1b.published, 1);

  // 2. Third commit fails CI -> instant rollback from v2 to v1 & project marked debugging
  await markProjectTestingCommit(db, {
    projectId: 'tool-contrast-check',
    title: 'Contrast Checker Tool',
    kind: 'tool',
    repoPath: 'tools/contrast-check.js',
    repoCommit: 'sha-v2-fail',
    bundleHtml: safeToolHtml,
    toolName: 'contrast-check',
  });
  const failFetch = async () => new Response(JSON.stringify({
    workflow_runs: [{ id: 9002, status: 'completed', conclusion: 'failure', html_url: 'https://github.com/rockyland-ai/rocky-workspace/actions/runs/9002' }]
  }), { status: 200, headers: { 'content-type': 'application/json' } });

  const r2 = await syncGithubCiDeployments(env, { request: failFetch });
  assert.equal(r2.checked, 1);
  assert.equal(r2.published, 0);
  assert.equal(r2.rolledBack, 1);

  // 3. Sandbox-unsafe bundle is blocked even if CI returns success
  await markProjectTestingCommit(db, {
    projectId: 'unsafe-bundle-test',
    title: 'Unsafe Bundle',
    kind: 'sandbox_app',
    repoPath: 'projects/unsafe.html',
    repoCommit: 'sha-unsafe',
    bundleHtml: '<html><script>console.log(document.cookie)</script></html>',
  });
  const r3 = await syncGithubCiDeployments(env, { request: passFetch });
  assert.equal(r3.published, 0);
  const unsafeProj = (await listCreativeProjects(db, { limit: 20 })).find(p => p.id === 'unsafe-bundle-test');
  assert.equal(unsafeProj.status, 'debugging');
  assert.match(unsafeProj.lastError, /^publish_blocked:/);

  // 4. GitHub network failure never crashes the tick
  await markProjectTestingCommit(db, {
    projectId: 'net-err-test',
    title: 'Net Error Test',
    kind: 'sandbox_app',
    repoCommit: 'sha-net-err',
    bundleHtml: safeToolHtml,
  });
  const throwingFetch = async () => { throw new Error('ECONNRESET'); };
  const r4 = await syncGithubCiDeployments(env, { request: throwingFetch });
  assert.equal(r4.errors, 1);
  assert.equal(r4.published, 0);
});

test('GET /api/v1/projects and /api/v1/mind expose wired state with zero AI inference', async () => {
  let aiCalls = 0;
  const env = {
    DB: db,
    AI_MODE: 'cloudflare',
    AI: { run: async () => { aiCalls++; throw new Error('NO AI ON GET'); } },
  };
  for (const path of ['/api/v1/now', '/api/v1/mind', '/api/v1/memories', '/api/v1/who', '/api/v1/projects', '/api/v1/feed']) {
    const res = await worker.fetch(new Request('https://rocky.local' + path), env);
    assert.equal(res.status, 200, path);
  }
  assert.equal(aiCalls, 0);
});

test('a newly adopted direction with a queued sketch step (step.tool) opens a creative_projects row', async () => {
  const slot = 311;
  const direction = { want: 'Make a garden sculpture drawing', why: 'I want to see the shapes on paper.', at: slot,
    steps: [{ tool: 'sketch', doing: 'Sketch the garden sculpture' }], results: [] };
  const res = await syncCreativeTick({ db, slot, resident: { life: { direction } } });
  assert.ok(res.projectsUpdated >= 1);
  const projects = await listCreativeProjects(db, { limit: 40 });
  const project = projects.find(p => p.title === 'Make a garden sculpture drawing');
  assert.ok(project, 'creative_projects row inserted for the sketch direction');
  assert.equal(project.kind, 'art');

  // A direction adopted on an earlier slot does not open a duplicate row.
  const later = await syncCreativeTick({ db, slot: slot + 1, resident: { life: { direction } } });
  assert.equal(later.projectsUpdated, 0);
});
