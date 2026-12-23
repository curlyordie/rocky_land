import { publicMemories, publicMind } from './cognition.js';
import { publicCharacterSheet } from './character-sheet.js';
import { listActiveDeployments, listCreativeProjects } from './creative-store.js';
import { dailyNeuronsUsed } from './ai.js';
import { creatorTraits } from './life.js';
import { publicProjects } from './lifework.js';
import { publicIntentions } from './intentions.js';
import { cachedProfile } from './interests.js';
import { listDrawings } from './drawings.js';
import { installationReport } from './installations.js';
import { releaseReport } from './releases.js';
import { operator } from './operator.js';
import { residentMemory } from './resident.js';
import { detectUnappliedResearch, listDemonstratedSkills } from './skill-loop.js';
import { publicProject, workshopRows } from './workshop.js';
import { placeOf, pet, rocky } from '../src/world-config.js';

export const publicStateSections = { now: 15, feed: 30, mind: 30, memories: 60, who: 60, interests: 60, projects: 30, creations: 60 };
const latestActivity = db => db.prepare('SELECT a.slot,a.kind,a.sentence,t.location,t.created_at FROM activity a JOIN ticks t USING(slot) ORDER BY a.slot DESC LIMIT 1').first();
const optional = async statement => {
  try { return (await statement.all()).results; }
  catch (error) { if (!/no such table:/.test(error?.message ?? '')) throw error; return []; }
};
const optionalFirst = async statement => {
  try { return await statement.first(); }
  catch (error) { if (!/no such table:/.test(error?.message ?? '')) throw error; return null; }
};
const parseJson = (raw, fallback) => {
  if (typeof raw !== 'string' || !raw) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
};

function current(state, activity) {
  if (!state && !activity) return null;
  return {
    slot: state?.slot ?? activity.slot,
    at: activity?.created_at ?? null,
    action: state?.experience?.action ?? activity?.kind ?? null,
    asleep: (state?.experience?.action ?? activity?.kind) === 'sleep',
    place: state?.experience?.place ?? placeOf(activity?.location)?.name ?? null,
    activity: state?.experience?.activity ?? activity?.sentence ?? null,
    energy: state?.energy ?? null,
    mood: state?.life?.mood?.kind ?? null,
    intention: state?.life?.direction?.steps[0]?.doing ?? state?.life?.fieldwork?.want ?? null,
  };
}

function character(state, mind, sheet = null) {
  return {
    name: rocky.name,
    creator: {
      identity: operator.identity,
      personality: operator.personality,
      traits: creatorTraits,
      relationships: [{ name: pet.name, role: 'companion' }],
    },
    developed: mind?.traits ?? [],
    history: mind?.history ?? [],
    currentTraits: state?.life?.traits ?? null,
    relationship: { name: pet.name, conversations: state?.life?.bond?.talks ?? 0 },
    ...(sheet ? { sheet } : {}),
  };
}

async function readCognitionSnapshot(db) {
  const [stateRow, threadRows, stagnationRows, sleepRows] = await Promise.all([
    optionalFirst(db.prepare('SELECT slot, mood, energy, attention_capacity, attention_used, working_memory_json, last_delta_json, last_wake_slot, last_wake_tier, next_wake_trigger, last_sleep_slot FROM cognitive_state WHERE id = 1')),
    optional(db.prepare("SELECT id, kind, status, title, detail, priority, attention_cost, resurface_trigger, updated_slot FROM cognitive_threads WHERE status IN ('active','waiting_room','paused') ORDER BY priority DESC, updated_slot DESC LIMIT 24")),
    optional(db.prepare('SELECT id, slot, dimension, signature, repeat_count, similarity, mood_penalty, created_at FROM cognitive_stagnation ORDER BY id DESC LIMIT 8')),
    optional(db.prepare('SELECT slot, tier, neurons_used, episodes_reviewed, memories_promoted, memories_merged, memories_decayed, beliefs_updated, threads_parked, traits_applied_json, traits_rejected_json, summary, created_at FROM sleep_consolidation_runs ORDER BY slot DESC LIMIT 8')),
  ]);

  const threads = threadRows.map(r => ({
    id: r.id,
    kind: r.kind,
    status: r.status,
    title: r.title,
    detail: r.detail,
    priority: Number(r.priority ?? 1),
    attentionCost: r.status === 'waiting_room' ? 0 : Number(r.attention_cost ?? 1),
    resurfaceTrigger: r.resurface_trigger || null,
    updatedSlot: Number(r.updated_slot ?? 0),
  }));

  return {
    state: stateRow ? {
      slot: Number(stateRow.slot ?? 0),
      moodAxis: Number(stateRow.mood ?? 0),
      energyAxis: Number(stateRow.energy ?? 0),
      attentionCapacity: Number(stateRow.attention_capacity ?? 4.8),
      attentionUsed: Number(stateRow.attention_used ?? 0),
      workingMemory: parseJson(stateRow.working_memory_json, []).slice(-6),
      lastDelta: parseJson(stateRow.last_delta_json, null),
      lastWakeSlot: Number(stateRow.last_wake_slot ?? 0),
      lastWakeTier: stateRow.last_wake_tier ?? 'skip',
      nextWakeTrigger: stateRow.next_wake_trigger ?? null,
      lastSleepSlot: Number(stateRow.last_sleep_slot ?? 0),
    } : null,
    activeThreads: threads.filter(t => t.status === 'active'),
    waitingRoom: threads.filter(t => t.status === 'waiting_room'),
    stagnation: stagnationRows.map(r => ({
      id: r.id,
      slot: r.slot,
      dimension: r.dimension,
      signature: r.signature,
      repeatCount: r.repeat_count,
      similarity: Number(r.similarity ?? 0),
      moodPenalty: Number(r.mood_penalty ?? 0),
      at: r.created_at,
    })),
    sleepLog: sleepRows.map(r => ({
      slot: r.slot,
      tier: r.tier,
      neuronsUsed: Number(r.neurons_used ?? 0),
      episodesReviewed: Number(r.episodes_reviewed ?? 0),
      memoriesPromoted: Number(r.memories_promoted ?? 0),
      memoriesMerged: Number(r.memories_merged ?? 0),
      memoriesDecayed: Number(r.memories_decayed ?? 0),
      beliefsUpdated: Number(r.beliefs_updated ?? 0),
      threadsParked: Number(r.threads_parked ?? 0),
      traitsApplied: parseJson(r.traits_applied_json, []),
      traitsRejected: parseJson(r.traits_rejected_json, []),
      summary: r.summary,
      at: r.created_at,
    })),
  };
}

async function readCreativeSnapshot(db) {
  const [creativeProjects, deployments, toolRows, skills, unappliedResearch] = await Promise.all([
    listCreativeProjects(db, { limit: 16 }).catch(() => []),
    listActiveDeployments(db, 16).catch(() => []),
    optional(db.prepare("SELECT id, name, description, entrypoint, repo_commit, ci_status, version, usage_count, updated_at FROM registered_tools WHERE active = 1 AND ci_status = 'success' ORDER BY usage_count DESC, updated_at DESC LIMIT 16")),
    listDemonstratedSkills(db, { limit: 20 }).catch(() => []),
    detectUnappliedResearch(db).catch(() => ({ triggered: false, unappliedCount: 0, topics: [] })),
  ]);
  return {
    creativeProjects,
    deployments: deployments.filter(d => d.ciStatus === 'success').map(({ bundleHtml, ...safe }) => safe),
    tools: toolRows.map(r => ({
      id: r.id,
      name: r.name,
      description: r.description,
      entrypoint: r.entrypoint,
      repoCommit: r.repo_commit,
      ciStatus: r.ci_status,
      version: Number(r.version ?? 1),
      usageCount: Number(r.usage_count ?? 0),
      updatedAt: r.updated_at,
    })),
    skills,
    unappliedResearch,
  };
}

async function publicBudget(db) {
  const used = await dailyNeuronsUsed(db);
  return {
    freeNeuronsPerDay: 10000,
    dailyCap: operator.dailyNeurons,
    neuronsUsed: used,
    neuronsLeft: Math.max(0, operator.dailyNeurons - used),
  };
}

export async function publicState(db, section) {
  if (section === 'feed') {
    const [events, sleepRows, depRows, histRows] = await Promise.all([
      optional(db.prepare('SELECT a.slot,a.kind,a.sentence,t.location,t.created_at FROM activity a JOIN ticks t USING(slot) ORDER BY slot DESC LIMIT 20')),
      optional(db.prepare('SELECT slot, tier, summary, created_at FROM sleep_consolidation_runs ORDER BY slot DESC LIMIT 6')),
      optional(db.prepare("SELECT project_id, version, kind, repo_commit, deployed_at FROM artifact_deployments WHERE ci_status = 'success' AND is_active = 1 ORDER BY deployed_at DESC LIMIT 6")),
      optional(db.prepare("SELECT trait_id, category, action, reason, slot, created_at FROM character_sheet_history WHERE action IN ('added','updated','retired') ORDER BY id DESC LIMIT 6")),
    ]);
    const timeline = [
      ...events.map(e => ({ kind: 'activity', slot: e.slot, at: e.created_at, text: e.sentence, location: e.location })),
      ...sleepRows.map(s => ({ kind: 'sleep_consolidation', slot: s.slot, at: s.created_at, text: `[${s.tier}] ${s.summary}` })),
      ...depRows.map(d => ({ kind: 'deployment', at: d.deployed_at, text: `Deployed ${d.project_id} v${d.version} (${d.kind})`, commit: d.repo_commit })),
      ...histRows.map(h => ({ kind: 'character_evolution', slot: h.slot, at: h.created_at, text: `${h.action} [${h.category}] ${h.trait_id}: ${h.reason}` })),
    ].sort((a, b) => String(b.at ?? '').localeCompare(String(a.at ?? ''))).slice(0, 30);
    return { events, timeline };
  }

  if (section === 'creations') {
    const [workshop, releases, installations, drawings, tunes] = await Promise.all([
      workshopRows(db), releaseReport(db), installationReport(db), listDrawings(db, 12),
      optional(db.prepare("SELECT t.id,t.slot,t.title,t.created_at FROM tunes t JOIN media_files m ON m.kind='tune' AND m.ref=t.id ORDER BY t.id DESC LIMIT 12"))
    ]);
    const contributions = [...releases.releases, ...installations].filter(item => item.commit).map(({ slot, title, commit }) => ({ slot, title, commit }))
      .sort((a, b) => b.slot - a.slot).slice(0, 12);
    return {
      workshop: workshop.slice(0, 12).map(publicProject),
      releases: releases.releases.map(({ slot, title, play, commit }) => ({ slot, title, play, commit })),
      installations: installations.filter(item => item.active).map(({ slot, title, preview, commit }) => ({ slot, title, play: preview, commit })),
      drawings: drawings.map(({ id, slot, topic, caption, url }) => ({ id, slot, title: topic, caption, source: url, image: '/media/drawings/' + id + '.png' })),
      tunes: tunes.map(({ id, slot, title, created_at }) => ({ id, slot, title, created_at, play: '/media/music/' + id + '.mp3' })),
      contributions,
    };
  }

  const state = await residentMemory(db);
  const mind = publicMind(state);

  if (section === 'now') {
    const [activity, cog, budget] = await Promise.all([latestActivity(db), readCognitionSnapshot(db), publicBudget(db)]);
    return { now: current(state, activity), cognition: cog.state, budget };
  }

  if (section === 'who') {
    return { character: character(state, mind, await publicCharacterSheet(db).catch(() => null)) };
  }

  if (section === 'memories') {
    const [notebook, consolidatedRows] = await Promise.all([
      optional(db.prepare(`SELECT l.slot,t.name AS topic,l.question,l.summary,l.url AS source
        FROM rocky_learnings l JOIN rocky_topics t ON t.slug=l.topic WHERE l.url IS NOT NULL
        AND l.kind NOT IN ('visitor','skim') ORDER BY l.slot DESC LIMIT 12`)),
      optional(db.prepare('SELECT id, memory_type, tier, text, tags_json, salience, half_life_days, recalled_count, revises_id, consolidated, created_slot, created_at FROM cognitive_memories ORDER BY salience DESC, created_slot DESC LIMIT 36')),
    ]);
    const consolidated = consolidatedRows.map(r => ({
      id: r.id,
      memoryType: r.memory_type,
      tier: r.tier,
      text: r.text,
      tags: parseJson(r.tags_json, []),
      salience: Number(r.salience ?? 1),
      halfLifeDays: Number(r.half_life_days ?? 21),
      recalledCount: Number(r.recalled_count ?? 0),
      revisesId: r.revises_id ?? null,
      consolidated: Boolean(r.consolidated),
      createdSlot: Number(r.created_slot ?? 0),
      at: r.created_at,
    }));
    return { memories: publicMemories(state), notebook, consolidated };
  }

  if (section === 'projects') {
    const creative = await readCreativeSnapshot(db);
    return {
      projects: state?.life ? publicProjects(state.life) : [],
      intentions: publicIntentions((state?.life?.intentions ?? []).filter(item => item.source !== 'chat')),
      ...creative,
    };
  }

  if (section === 'interests') {
    const [profile, skills] = await Promise.all([cachedProfile(db), listDemonstratedSkills(db, { limit: 16 }).catch(() => [])]);
    return {
      interests: (profile?.interests ?? []).slice(0, 12).map(({ id, label, score, trend, sources }) => ({ id, label, score, trend, sources })),
      hobbies: (profile?.hobbies ?? []).map(({ id, label, status, strength }) => ({ id, label, status, strength })),
      skills: mind?.skills ?? [],
      demonstratedSkills: skills,
    };
  }

  // Default: section === 'mind' (powers /brain dashboard in 1 primary request + memories/projects)
  const [activity, profile, sheet, cognition, creative, budget] = await Promise.all([
    latestActivity(db),
    cachedProfile(db),
    publicCharacterSheet(db).catch(() => null),
    readCognitionSnapshot(db),
    readCreativeSnapshot(db),
    publicBudget(db),
  ]);
  return {
    now: current(state, activity),
    mind,
    cognition,
    budget,
    character: character(state, mind, sheet),
    creative,
    interests: (profile?.interests ?? []).slice(0, 6).map(({ label, trend }) => ({ label, trend })),
    projects: state?.life ? publicProjects(state.life).slice(0, 6) : [],
    recent: publicMemories(state).slice(0, 6),
  };
}
