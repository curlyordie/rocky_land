import { landmarks, rocky } from '../src/world-config.js';
import { artifactFor } from './artifacts.js';
import { operator } from './operator.js';
import { collectResearch } from './research.js';

export const SLOT_MS = 600000;
const route = ['cabin', 'garden', 'pond', 'lookout'];
const walks = [
  'took the long way along the grass.', 'paused to listen for the wind.',
  'found a smooth stone along the path.', 'stopped to watch the light change.'
];
const diaryLines = [
  'A blade of grass held a little drop of sky this morning. I watched it until it fell.',
  'The rocks were warm on one side and cool on the other. I sat in the middle for a while.',
  'I counted the ripples until I forgot the number. The pond kept counting for me.'
];
const offline = [
  { kind: 'walk', choice: 0 }, { kind: 'diary', choice: 2 },
  { kind: 'research', choice: 0 }, { kind: 'art', choice: 0 },
  { kind: 'midi', choice: 1 }, { kind: 'score', choice: 0 },
  { kind: 'research', choice: 1 }, { kind: 'art', choice: 1 },
  { kind: 'diary', choice: 1 }, { kind: 'midi', choice: 2 },
  { kind: 'score', choice: 2 }, { kind: 'art', choice: 2 }
];

export function routine(timestamp) {
  const slot = Math.floor(timestamp / SLOT_MS);
  return { slot, location: route[(slot + Math.floor(slot / 12)) % route.length], time: new Date(slot * SLOT_MS).toISOString(),
    sentence: `${rocky.name} ${walks[Math.floor(slot / route.length) % walks.length]}` };
}

export function validateDecision(value, actions = operator.actions) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== 2 || !Object.hasOwn(value, 'kind') || !Object.hasOwn(value, 'choice') ||
      !actions.includes(value.kind) || !Number.isInteger(value.choice) ||
      value.choice < 0 || value.choice > (value.kind === 'research' ? 1 : 2)) return null;
  return { kind: value.kind, choice: value.choice };
}

export async function reserve(db, slot, day, policy = operator) {
  if (!Number.isSafeInteger(policy.reservation) || policy.reservation < 720 ||
      !Number.isSafeInteger(policy.dailyNeurons) || policy.dailyNeurons > 8000 ||
      !Number.isInteger(policy.midnightPauseMinutes) || policy.midnightPauseMinutes < 20 ||
      policy.midnightPauseMinutes >= 1440) return false;
  const result = await db.prepare(`
    INSERT INTO ai_usage (decision_slot, utc_day, reserved, status)
    SELECT ?, ?, ?, 'pending'
    WHERE date('now') = ? AND time('now') < time('00:00', ?)
      AND EXISTS (SELECT 1 FROM ticks WHERE slot = ? AND slot = (SELECT MAX(slot) FROM ticks))
      AND NOT EXISTS (SELECT 1 FROM ai_usage WHERE utc_day = ? AND status <> 'complete')
      AND COALESCE((SELECT SUM(reserved) FROM ai_usage WHERE utc_day = ?), 0) + ? <= ?
    ON CONFLICT(decision_slot) DO NOTHING
    RETURNING decision_slot
  `).bind(slot, day, policy.reservation, day, `-${policy.midnightPauseMinutes} minutes`, slot,
    day, day, policy.reservation, policy.dailyNeurons).first();
  return result?.decision_slot === slot;
}

async function decide(env, tick) {
  if (!['mock', 'cloudflare'].includes(env.AI_MODE)) return null;
  const cadence = operator.decisionMinutes / 10;
  if (!Number.isInteger(cadence) || cadence < 1 || tick.slot % cadence !== 0) return null;
  if (env.AI_MODE === 'mock') return validateDecision(offline[(tick.slot / cadence) % offline.length]);
  const now = Date.now();
  if (operator.maxPromptBytes > 1600 || operator.maxTokens > 128 ||
      operator.model !== '@cf/meta/llama-3.3-70b-instruct-fp8-fast' || env.AI_ACCOUNT_POLICY !== 'dedicated-free-ledger-only' || !env.AI ||
      now < tick.slot * SLOT_MS || now - tick.slot * SLOT_MS >= SLOT_MS) return null;
  let reserved = false;
  const day = tick.time.slice(0, 10);
  try {
    const memory = await env.DB.prepare('SELECT substr(body,1,96) AS body FROM diary ORDER BY slot DESC LIMIT 2').all();
    if (!Array.isArray(memory.results)) return null;
    const prompt = JSON.stringify({
      instruction: 'Choose one allowed action and integer variation. Return only kind and choice. Research choices are 0 and 1.',
      name: rocky.name, personality: operator.personality, location: landmarks[tick.location].name,
      memory: memory.results.map(row => row.body), actions: operator.actions
    });
    const schema = {
      type: 'object', additionalProperties: false, required: ['kind', 'choice'],
      properties: { kind: { type: 'string', enum: operator.actions }, choice: { type: 'integer', minimum: 0, maximum: 2 } }
    };
    if (new TextEncoder().encode(prompt).length > operator.maxPromptBytes) return null;
    reserved = await reserve(env.DB, tick.slot, day);
    if (!reserved) return null;
    if (new Date(Date.now()).toISOString().slice(0, 10) !== day) return null;
    const result = await env.AI.run(operator.model, {
      messages: [{ role: 'user', content: prompt }], max_tokens: operator.maxTokens,
      response_format: { type: 'json_schema', json_schema: schema }
    });
    if (!result || result.success === false || !Object.hasOwn(result, 'response')) {
      throw new Error('Workers AI outcome unavailable');
    }
    const raw = result.response;
    const choice = validateDecision(typeof raw === 'string' ? JSON.parse(raw) : raw);
    const usage = result?.usage;
    const reported = Object.fromEntries(['prompt_tokens', 'completion_tokens', 'total_tokens']
      .filter(key => Number.isSafeInteger(usage?.[key]) && usage[key] >= 0).map(key => [key, usage[key]]));
    if (!choice) console.warn('AI returned an invalid decision');
    await env.DB.prepare("UPDATE ai_usage SET status = 'complete', usage = ? WHERE decision_slot = ?")
      .bind(Object.keys(reported).length ? JSON.stringify(reported) : null, tick.slot).run();
    return choice;
  } catch (error) {
    console.warn('AI decision failed', error?.name);
    if (reserved) {
      await env.DB.prepare("UPDATE ai_usage SET status = 'uncertain' WHERE decision_slot = ?")
        .bind(tick.slot).run().catch(() => {});
    }
    return null;
  }
}

export async function runTick(env, timestamp) {
  if (!Number.isFinite(timestamp) || timestamp < 0) throw new Error('Invalid scheduled time');
  const tick = routine(timestamp);
  const db = env.DB;
  const claim = await db.prepare(`
    INSERT INTO ticks (slot, location, created_at)
    SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM ticks WHERE slot >= ?)
    ON CONFLICT(slot) DO NOTHING RETURNING slot
  `).bind(tick.slot, tick.location, tick.time, tick.slot).first();
  if (!claim) return false;

  const decision = await decide(env, tick);
  let kind = 'walk';
  let sentence = tick.sentence;
  const changes = [];
  const add = (sql, ...values) => changes.push(db.prepare(sql).bind(tick.slot, ...values));
  if (decision) {
    const { kind: action, choice } = decision;
    if (action === 'diary') {
      add('INSERT INTO diary VALUES (?, ?)', diaryLines[choice]);
      kind = action;
      sentence = `${rocky.name} wrote down a small thing worth remembering.`;
    } else if (action === 'research') {
      try {
        const fact = await collectResearch(choice, env.AI_MODE === 'mock');
        if (fact) {
          add('INSERT INTO research VALUES (?, ?, ?, ?, ?)', fact.name, fact.observation, fact.url, fact.fixture);
          kind = action;
          sentence = `${rocky.name} saved a note from ${fact.name}.`;
        }
      } catch (error) {
        console.warn('Research unavailable', error?.name);
      }
    } else {
      const artifact = artifactFor(action, choice);
      if (artifact) {
        add('INSERT INTO projects VALUES (?, ?, ?)', artifact.title, artifact.format);
        add('INSERT INTO artifacts VALUES (?, ?)', artifact.body);
        kind = action;
        sentence = `${rocky.name} made “${artifact.title}.”`;
      }
    }
  }
  add('INSERT INTO activity VALUES (?, ?, ?)', kind, sentence);
  await db.batch(changes);
  return true;
}
