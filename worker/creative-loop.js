// Live wiring for PR 3 creative pipeline (PR #33):
// Connects skill_evidence, creative_projects, artifact-novelty, artifact-sandbox,
// registered_tools, and GitHub CI auto-publish/rollback into Rocky's real ticks
// without fabricating data, forcing quotas, or crashing ticks on external failures.

import { checkArtifactNovelty } from './artifact-novelty.js';
import { REQUIRED_SANDBOX_POLICY, validateSandboxBundle } from './artifact-sandbox.js';
import {
  ensureCreativeTables,
  listCreativeProjects,
  upsertCreativeProject,
} from './creative-store.js';
import {
  assertWorkspaceBoundary,
  autoPublishDeployment,
  pollWorkflowRun,
  registerVerifiedTool,
  rollbackDeployment,
} from './github-ci.js';
import { recordSkillEvidence } from './skill-loop.js';
import { projectHtml } from './workshop.js';

function slugify(value, max = 36) {
  const s = String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, max);
  return s || 'untitled';
}

function matchUnappliedTopics(text, unappliedTopics = []) {
  const hay = String(text ?? '').toLowerCase();
  if (!hay || !Array.isArray(unappliedTopics) || !unappliedTopics.length) return [];
  return unappliedTopics
    .filter(topic => {
      const needle = String(topic ?? '').toLowerCase().trim();
      if (!needle) return false;
      if (hay.includes(needle)) return true;
      const words = needle.split(/[^a-z0-9]+/).filter(w => w.length >= 4);
      return words.some(w => hay.includes(w));
    })
    .slice(0, 4);
}

// Called after a real tick commits. Best-effort: records real skill evidence from
// study/workshop/drawing/music/sleep and syncs creative projects with novelty & sandbox checks.
export async function syncCreativeTick({
  db,
  env = null,
  slot,
  resident = null,
  plan = null,
  workshop = null,
  drawing = null,
  tune = null,
  lessonRun = null,
  session = null,
  cognitiveCycle = null,
} = {}) {
  if (!db) return { skillsRecorded: 0, projectsUpdated: 0, rejectedClones: 0 };
  await ensureCreativeTables(db);

  let skillsRecorded = 0;
  let projectsUpdated = 0;
  let rejectedClones = 0;
  const unappliedTopics = cognitiveCycle?.workingContext?.unappliedResearch?.topics ?? [];

  // 1. Skill evidence from real study / reading sessions
  const lesson = lessonRun?.lesson ?? null;
  const lessonTitle = lessonRun?.source?.url ? lessonRun.pick?.title ?? lessonRun.source.title : lesson?.title;
  if (lessonTitle) {
    await recordSkillEvidence(db, {
      domain: lessonRun?.pick?.area || lesson?.area || plan?.interest || 'research',
      skillName: lessonTitle,
      question: lesson?.summary ?? lessonRun.pick?.question ?? '',
      learningRef: lessonRun?.source?.url ?? lessonTitle,
      verified: false,
    });
    skillsRecorded++;
  } else if (Array.isArray(session?.findings) && session.findings.length) {
    const firstReal = session.findings.find(f => !f?.fixture && (f?.title || f?.source));
    if (firstReal) {
      const title = firstReal.title ?? firstReal.source;
      await recordSkillEvidence(db, {
        domain: plan?.interest || 'research',
        skillName: title,
        question: firstReal.observation ?? '',
        learningRef: title,
        verified: false,
      });
      skillsRecorded++;
    }
  }

  // 2. Skill evidence from sleep consolidation
  if (cognitiveCycle?.sleepReport?.ran) {
    await recordSkillEvidence(db, {
      domain: 'reflection',
      skillName: 'Sleep Consolidation',
      question: cognitiveCycle.sleepReport.summary ?? '',
      verified: true,
    });
    skillsRecorded++;
  }

  // Load existing projects once for novelty checks when creative work occurs
  const hasCreativeOutput = Boolean(workshop?.project || drawing || tune);
  const existingProjects = hasCreativeOutput ? await listCreativeProjects(db, { limit: 30 }) : [];
  const existingNoveltyItems = existingProjects.map(p => ({
    projectId: p.id,
    code: p.checkpoint?.code ?? null,
    gameSpec: p.checkpoint?.gameSpec ?? null,
    visual: p.checkpoint?.visual ?? null,
  }));

  // 3. Workshop project -> novelty check + sandbox validation + creative_projects + skill_evidence
  if (workshop?.project) {
    const p = workshop.project;
    const projectId = `workshop-${p.slot ?? slot}`;
    const isTool = p.type === 'tool' || (p.type === 'program' && /\b(?:tool|util|helper|calculator|converter|checker)\b/i.test(`${p.title} ${p.note ?? ''}`));
    const kind = isTool ? 'tool' : p.game ? 'game' : 'sandbox_app';
    let html = null;
    try { html = projectHtml(p); } catch { html = null; }

    const novelty = checkArtifactNovelty({
      kind,
      projectId,
      code: html,
      gameSpec: p.game ?? null,
      existingArtifacts: existingNoveltyItems,
    });

    const sandboxCheck = isTool
      ? validateSandboxBundle({
          kind: 'tool',
          bundleHtml: html,
          manifest: { name: slugify(p.title, 32), entrypoint: `projects/${p.slot ?? slot}.html` },
        })
      : (html ? validateSandboxBundle({ kind, bundleHtml: html }) : { valid: true });

    const study=workshop.practice?.source?.url;
    const linkedLearnings = [...new Set([
      ...(study ? [study] : []),
      ...(p.topic ? [p.topic] : []),
      ...matchUnappliedTopics(`${p.title} ${p.topic} ${p.note ?? ''}`, unappliedTopics),
    ])];

    let status = 'active';
    let lastError = null;
    if (!novelty.novel) {
      status = 'paused';
      lastError = `novelty_rejected:${novelty.reason}`;
      rejectedClones++;
    } else if (!sandboxCheck.valid) {
      status = 'debugging';
      lastError = `sandbox_rejected:${sandboxCheck.reason}`;
    }

    await upsertCreativeProject(db, {
      id: projectId,
      title: p.title,
      kind,
      status,
      goal: p.note ?? '',
      hypothesis: p.topic ? `Apply ${p.topic} into an original ${kind}` : '',
      techStack: [p.type || 'workshop'],
      branch: `rocky/${projectId}`,
      repoPath: `projects/${p.slot ?? slot}.html`,
      checkpoint: {
        slot: p.slot ?? slot,
        type: p.type,
        toolName: isTool ? slugify(p.title, 32) : null,
        entrypoint: `projects/${p.slot ?? slot}.html`,
        sandboxValid: sandboxCheck.valid,
        code: html ? html.slice(0, 6000) : null,
        gameSpec: p.game ?? null,
      },
      lastError,
      linkedThreadId: resident?.life?.direction?.want ? `dir-${slugify(resident.life.direction.want, 32)}` : null,
      linkedSkills: [p.topic || p.title].filter(Boolean),
      linkedLearnings,
      noveltyScore: Math.max(0, Math.round((1 - (novelty.similarity ?? 0)) * 1000) / 1000),
    });
    projectsUpdated++;

    await recordSkillEvidence(db, {
      domain: p.type || 'workshop',
      skillName: p.topic || p.title,
      question: p.note ?? '',
      learningRef: linkedLearnings[0] ?? p.topic ?? null,
      projectId,
      verified: false,
    });
    skillsRecorded++;
  }

  // 4. Drawing -> novelty check + creative_projects + skill_evidence
  if (drawing?.topic) {
    const projectId = `drawing-${slot}`;
    const strokes = Array.isArray(drawing.strokes) ? drawing.strokes : null;
    const novelty = checkArtifactNovelty({
      kind: 'art',
      projectId,
      visual: strokes,
      existingArtifacts: existingNoveltyItems,
    });
    const study=resident?.life?.practice?.find(item=>item.at===slot && item.source?.url)?.source.url;
    const linkedLearnings = [...new Set([
      ...(study ? [study] : []), drawing.topic,
      ...matchUnappliedTopics(`${drawing.topic} ${drawing.caption ?? ''}`, unappliedTopics),
    ])];

    if (!novelty.novel) rejectedClones++;
    await upsertCreativeProject(db, {
      id: projectId,
      title: drawing.topic,
      kind: 'art',
      status: novelty.novel ? 'active' : 'paused',
      goal: drawing.caption ?? '',
      techStack: ['drawing'],
      checkpoint: { slot, visual: strokes ? strokes.slice(0, 40) : null },
      lastError: novelty.novel ? null : `novelty_rejected:${novelty.reason}`,
      linkedSkills: [drawing.topic],
      linkedLearnings,
      noveltyScore: Math.max(0, Math.round((1 - (novelty.similarity ?? 0)) * 1000) / 1000),
    });
    projectsUpdated++;

    await recordSkillEvidence(db, {
      domain: 'art',
      skillName: drawing.topic,
      question: drawing.caption ?? '',
      learningRef: linkedLearnings[0] ?? drawing.topic,
      projectId,
      verified: false,
    });
    skillsRecorded++;
  }

  // 5. Tune -> creative_projects + skill_evidence
  if (tune?.title) {
    const projectId = `tune-${slot}`;
    const linkedLearnings = matchUnappliedTopics(tune.title, unappliedTopics);
    await upsertCreativeProject(db, {
      id: projectId,
      title: tune.title,
      kind: 'music',
      status: 'active',
      goal: tune.mood ?? '',
      techStack: ['music'],
      checkpoint: { slot },
      linkedSkills: [tune.title],
      linkedLearnings,
      noveltyScore: 1.0,
    });
    projectsUpdated++;

    await recordSkillEvidence(db, {
      domain: 'music',
      skillName: tune.title,
      learningRef: linkedLearnings[0] ?? null,
      projectId,
      verified: false,
    });
    skillsRecorded++;
  }

  // 6. When Rocky adopts a new creative/research-application direction, track it in creative_projects
  const activeDir = resident?.life?.direction;
  if (activeDir?.want && activeDir.at === slot && !hasCreativeOutput) {
    const creativeSteps = (activeDir.steps ?? []).filter(s => ['prototype', 'program', 'sketch', 'music', 'release'].includes(s?.tool));
    if (creativeSteps.length) {
      const projectId = `dir-${slugify(activeDir.want, 32)}`;
      const linkedLearnings = matchUnappliedTopics(`${activeDir.want} ${creativeSteps.map(s => s.subject ?? '').join(' ')}`, unappliedTopics);
      await upsertCreativeProject(db, {
        id: projectId,
        title: activeDir.want.slice(0, 140),
        kind: creativeSteps[0].tool === 'sketch' ? 'art' : creativeSteps[0].tool === 'music' ? 'music' : 'sandbox_app',
        status: 'design',
        goal: activeDir.why ?? activeDir.want,
        techStack: [...new Set(creativeSteps.map(s => s.tool))],
        checkpoint: { slot, steps: creativeSteps.length },
        linkedThreadId: projectId,
        linkedLearnings,
        noveltyScore: 1.0,
      });
      projectsUpdated++;
    }
  }

  return { skillsRecorded, projectsUpdated, rejectedClones };
}

// Records a newly pushed GitHub commit SHA onto the corresponding creative_projects row
// so syncGithubCiDeployments can poll real GitHub Actions CI status on upcoming upkeep ticks.
export async function markProjectTestingCommit(db, {
  projectId,
  title,
  kind = 'sandbox_app',
  repoPath = null,
  repoCommit,
  bundleHtml = null,
  toolName = null,
} = {}) {
  if (!db || !projectId || !repoCommit) return false;
  await ensureCreativeTables(db);
  const existing = (await listCreativeProjects(db, { limit: 40 })).find(p => p.id === projectId);
  await upsertCreativeProject(db, {
    ...(existing ?? {}),
    id: projectId,
    title: existing?.title ?? title ?? projectId,
    kind: existing?.kind ?? kind,
    status: 'testing',
    repoPath: repoPath ?? existing?.repoPath ?? null,
    checkpoint: {
      ...(existing?.checkpoint ?? {}),
      repoCommit,
      ...(toolName ? { toolName } : {}),
      ...(bundleHtml ? { bundleHtml: bundleHtml.slice(0, 120_000) } : {}),
    },
    lastError: null,
  });
  return true;
}

// Polls real GitHub Actions CI for projects in 'testing' status, auto-publishes passing
// sandboxed artifacts, registers verified tools, upgrades skill evidence, and rolls back
// on real CI failure if a prior verified deployment exists. Never crashes the tick.
export async function syncGithubCiDeployments(env, { request = fetch } = {}) {
  const db = env?.DB;
  if (!db) return { checked: 0, published: 0, rolledBack: 0, toolsRegistered: 0, errors: 0 };
  const boundary = assertWorkspaceBoundary(env);
  if (!boundary.ok) return { checked: 0, published: 0, rolledBack: 0, toolsRegistered: 0, errors: 0, skipped: boundary.reason };

  await ensureCreativeTables(db);
  const testing = await listCreativeProjects(db, { status: 'testing', limit: 6 });
  let checked = 0, published = 0, rolledBack = 0, toolsRegistered = 0, errors = 0;

  for (const project of testing) {
    const repoCommit = project.checkpoint?.repoCommit;
    if (!repoCommit) continue;
    checked++;
    try {
      const ci = await pollWorkflowRun(env, repoCommit, request);
      if (!ci.ok) {
        errors++;
        continue;
      }
      if (ci.status === 'pending') continue;

      if (ci.status === 'success') {
        const bundleHtml = project.checkpoint?.bundleHtml ?? project.checkpoint?.code ?? null;
        const manifest = project.kind === 'tool'
          ? { name: project.checkpoint?.toolName ?? slugify(project.title, 32), entrypoint: project.checkpoint?.entrypoint ?? project.repoPath ?? `tools/${project.id}.js` }
          : { title: project.title, repoPath: project.repoPath };

        const pub = await autoPublishDeployment(db, {
          projectId: project.id,
          kind: project.kind,
          repoCommit,
          ciRunId: ci.runId,
          ciStatus: 'success',
          manifest,
          bundleHtml,
          sandboxPolicy: REQUIRED_SANDBOX_POLICY,
        });

        if (pub.published) {
          published++;
          if (project.kind === 'tool') {
            const toolRes = await registerVerifiedTool(db, {
              name: manifest.name,
              description: project.goal || project.title,
              entrypoint: manifest.entrypoint,
              repoCommit,
              ciStatus: 'success',
            });
            if (toolRes.registered) toolsRegistered++;
          }
          await upsertCreativeProject(db, {
            ...project,
            status: 'published',
            lastError: null,
            checkpoint: { ...project.checkpoint, ciRunId: ci.runId, ciHtmlUrl: ci.htmlUrl ?? null, deployedVersion: pub.version },
          });
          // Upgrade skill evidence tied to this project to verified with real commit SHA
          const skillName = project.linkedSkills?.[0] ?? project.title;
          await recordSkillEvidence(db, {
            domain: project.kind,
            skillName,
            learningRef: project.linkedLearnings?.[0] ?? null,
            projectId: project.id,
            artifactCommit: repoCommit,
            verified: true,
          });
        } else {
          await upsertCreativeProject(db, {
            ...project,
            status: 'debugging',
            lastError: `publish_blocked:${pub.reason}`,
            retryCount: (project.retryCount ?? 0) + 1,
          });
        }
      } else {
        // Real CI failure: attempt instant rollback to prior verified deployment if one exists
        const rb = await rollbackDeployment(db, { projectId: project.id }).catch(() => ({ rolledBack: false }));
        if (rb.rolledBack) rolledBack++;
        await upsertCreativeProject(db, {
          ...project,
          status: 'debugging',
          lastError: `ci_failed:${ci.conclusion ?? ci.reason ?? 'failed'}`,
          retryCount: (project.retryCount ?? 0) + 1,
          checkpoint: { ...project.checkpoint, ciRunId: ci.runId ?? null, ciHtmlUrl: ci.htmlUrl ?? null, rolledBackTo: rb.restoredVersion ?? null },
        });
      }
    } catch (error) {
      errors++;
      console.warn('GitHub CI sync failed for project', project.id, error?.name);
    }
  }

  return { checked, published, rolledBack, toolsRegistered, errors };
}
