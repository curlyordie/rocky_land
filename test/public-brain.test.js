import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import { Miniflare } from 'miniflare';
import worker from '../worker/index.js';
import { applyCharacterUpdate, ensureCharacterTables } from '../worker/character-sheet.js';
import { ensureCognitionTables, recordMemory, upsertThread } from '../worker/cognition-store.js';
import { ensureCreativeTables, upsertCreativeProject } from '../worker/creative-store.js';
import { autoPublishDeployment, registerVerifiedTool } from '../worker/github-ci.js';
import { recordSkillEvidence } from '../worker/skill-loop.js';
import { runSleepConsolidation } from '../worker/sleep-consolidation.js';

const runtime = new Miniflare({
  cf: false, enableDevRegistry: false, telemetry: { enabled: false },
  workers: [{ config: { name: 'public-brain-tests', compatibilityDate: '2025-11-01',
    manifest: { mainModule: 'index.js', modules: { 'index.js': { type: 'esm', contents: 'export default {fetch(){return new Response("ok")}}' } } },
    env: { PUB_EMPTY: { type: 'd1', id: 'PUB_EMPTY' }, PUB_FULL: { type: 'd1', id: 'PUB_FULL' } } } }]
});

let dbEmpty, dbFull;
before(async () => {
  const files = (await readdir(new URL('../migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort();
  const sql = (await Promise.all(files.map(f => readFile(new URL('../migrations/' + f, import.meta.url), 'utf8'))))
    .join('\n').split(';').filter(s => s.trim());
  dbEmpty = await runtime.getD1Database('PUB_EMPTY');
  dbFull = await runtime.getD1Database('PUB_FULL');
  for (const db of [dbEmpty, dbFull]) {
    await db.batch(sql.map(s => db.prepare(s)));
  }
});
after(() => runtime.dispose());

function makeEnv(db) {
  let aiCalls = 0;
  return {
    get aiCalls() { return aiCalls; },
    DB: db,
    AI_MODE: 'cloudflare',
    AI_ACCOUNT_POLICY: 'dedicated-free-ledger-only',
    ROCKY_GITHUB_TOKEN: 'ghp_SUPER_SECRET_TOKEN_NEVER_LEAK',
    ROCKY_GITHUB_OWNER: 'rockyland-ai',
    ROCKY_GITHUB_REPO: 'rocky-workspace',
    ROCKY_GITHUB_BRANCH: 'main',
    OWNER_SECRET: 'TOP_SECRET_OWNER_KEY',
    AI: {
      async run() {
        aiCalls++;
        throw new Error('Public GET endpoints must NEVER trigger AI inference!');
      },
    },
  };
}

test('all /api/v1/* endpoints return 200, trigger ZERO AI inference, leak ZERO secrets, and return honest empty states', async () => {
  const env = makeEnv(dbEmpty);
  const endpoints = ['now', 'mind', 'memories', 'who', 'projects', 'feed', 'interests', 'creations'];
  for (const ep of endpoints) {
    const res = await worker.fetch(new Request(`https://rocky.test/api/v1/${ep}`), env);
    assert.equal(res.status, 200, `/api/v1/${ep} returned 200`);
    assert.match(res.headers.get('cache-control') ?? '', /public, max-age=/);
    const text = await res.text();
    assert.doesNotMatch(text, /SUPER_SECRET_TOKEN|TOP_SECRET_OWNER_KEY|ghp_/);
    const json = JSON.parse(text);
    assert.equal(json.version, 1);
  }
  assert.equal(env.aiCalls, 0, 'zero AI inference calls triggered by public GETs');

  // Honest empty state check on /api/v1/projects
  const projRes = await worker.fetch(new Request('https://rocky.test/api/v1/projects'), env);
  const projJson = await projRes.json();
  assert.deepEqual(projJson.creativeProjects, []);
  assert.deepEqual(projJson.deployments, []);
  assert.deepEqual(projJson.tools, []);
  assert.deepEqual(projJson.skills, []);
});

test('/api/v1/who separates creator baseline vs self-developed traits and /api/v1/projects exposes only verified items', async () => {
  await ensureCognitionTables(dbFull);
  await ensureCharacterTables(dbFull);
  await ensureCreativeTables(dbFull);

  await recordMemory(dbFull, { id: 'm-a', memoryType: 'semantic', tier: 'working', text: 'Studied wave interference patterns', tags: ['study'], salience: 1.6, createdSlot: 10 });
  await recordMemory(dbFull, { id: 'm-b', memoryType: 'semantic', tier: 'working', text: 'Studied standing waves on strings', tags: ['study'], salience: 1.6, createdSlot: 11 });
  await upsertThread(dbFull, { id: 'th-wave', kind: 'project', status: 'active', title: 'Build wave ripple toy', attentionCost: 1.5, updatedSlot: 12 });
  await applyCharacterUpdate(dbFull, {
    id: 'self-int-waves', category: 'interests', text: 'Fascinated by wave interference and acoustic resonance',
    confidence: 0.8, evidenceIds: ['m-a', 'm-b'],
  }, { slot: 12, nowMs: 1_700_000_000_000, validEvidenceIds: new Set(['m-a', 'm-b']) });
  await runSleepConsolidation({ db: dbFull, slot: 15, nowMs: 1_700_000_050_000, usedNeurons: 0 });

  await upsertCreativeProject(dbFull, { id: 'proj-wave', title: 'Wave Ripple Lab', kind: 'sandbox_app', status: 'published', goal: 'Interactive 2D wave tank' });
  await autoPublishDeployment(dbFull, { projectId: 'proj-wave', kind: 'sandbox_app', repoCommit: 'deadbeef1234', ciRunId: '501', ciStatus: 'success', bundleHtml: '<canvas id="wave"></canvas>' });
  await registerVerifiedTool(dbFull, { name: 'wave_solver', description: '2D wave step helper', entrypoint: 'tools/wave.js', repoCommit: 'deadbeef1234', ciStatus: 'success' });
  await recordSkillEvidence(dbFull, { domain: 'physics', skillName: '2D Wave Solver', learningRef: 'waves', projectId: 'proj-wave', artifactCommit: 'deadbeef1234', verified: true });

  const env = makeEnv(dbFull);
  const whoJson = await (await worker.fetch(new Request('https://rocky.test/api/v1/who'), env)).json();
  assert.ok(whoJson.character.sheet.counts.creator >= 8);
  assert.ok(whoJson.character.sheet.counts.selfDeveloped >= 1);
  assert.ok(whoJson.character.sheet.categories.interests.selfDeveloped.some(t => t.id === 'self-int-waves'));
  assert.ok(whoJson.character.sheet.categories.interests.creator.length >= 1);

  const projJson = await (await worker.fetch(new Request('https://rocky.test/api/v1/projects'), env)).json();
  assert.equal(projJson.deployments.length, 1);
  assert.equal(projJson.deployments[0].repoCommit, 'deadbeef1234');
  assert.equal(projJson.deployments[0].bundleHtml, undefined, 'raw bundleHtml omitted from summary list');
  assert.equal(projJson.tools.length, 1);
  assert.equal(projJson.tools[0].name, 'wave_solver');
  assert.equal(projJson.skills.length, 1);
  assert.equal(env.aiCalls, 0);
});
