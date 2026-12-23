import { operator } from './operator.js';

export const MODELS = Object.freeze({
  fast: '@cf/meta/llama-3.1-8b-instruct-fp8-fast',
  quality: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
});

// Verified Cloudflare Workers AI neuron pricing (per 1M tokens -> per token):
// https://developers.cloudflare.com/workers-ai/platform/pricing/
export const MODEL_PRICING = Object.freeze({
  [MODELS.fast]: { inputPerToken: 0.004119, outputPerToken: 0.034868 },
  [MODELS.quality]: { inputPerToken: 0.026668, outputPerToken: 0.204805 },
});

export const availability = env => env.AI_MODE !== 'cloudflare' ? 'disabled' :
  env.AI_ACCOUNT_POLICY !== 'dedicated-free-ledger-only' ? 'policy_required' :
    typeof env.AI?.run !== 'function' ? 'binding_missing' : 'ready';

export const totalUsed = `(COALESCE((SELECT SUM(reserved) FROM ai_usage WHERE utc_day = date('now')),0) +
  COALESCE((SELECT SUM(reserved) FROM chat_usage WHERE utc_day = date('now')),0))`;
export const paused = `((COALESCE((SELECT COUNT(*) FROM ai_usage WHERE utc_day = date('now') AND status <> 'complete'),0) +
  COALESCE((SELECT COUNT(*) FROM chat_usage WHERE utc_day = date('now') AND status <> 'complete'),0)) >= ${operator.maxPausedCalls})`;

export const neuronsFor = (usage, model = operator.model) => {
  const input = Number(usage?.prompt_tokens), output = Number(usage?.completion_tokens);
  if (!Number.isFinite(input) || !Number.isFinite(output) || input < 0 || output < 0) return null;
  const pricing = MODEL_PRICING[model] ?? MODEL_PRICING[MODELS.quality];
  return Math.max(1, Math.ceil(input * pricing.inputPerToken + output * pricing.outputPerToken));
};

export const worstCaseNeurons = (policy, model = policy.model) => {
  const pricing = MODEL_PRICING[model] ?? MODEL_PRICING[MODELS.quality];
  return Math.ceil(policy.maxPromptBytes * pricing.inputPerToken + policy.maxTokens * pricing.outputPerToken);
};

export function validPolicy(policy) {
  return Number.isSafeInteger(policy.reservation) && policy.reservation >= worstCaseNeurons(policy, policy.model) &&
    Number.isSafeInteger(policy.dailyNeurons) && policy.dailyNeurons <= 8500 &&
    Number.isInteger(policy.midnightPauseMinutes) && policy.midnightPauseMinutes >= 20 &&
    policy.midnightPauseMinutes < 1440 && policy.maxTokens <= 256 && policy.maxPromptBytes <= 4000 &&
    Object.hasOwn(MODEL_PRICING, policy.model);
}

// 2-tier model router with graceful degradation under the 8,500 neurons/day hard cap:
// Tier 0 ('skip'): unchanged state or exhausted budget (0 neurons)
// Tier 1 ('fast'): 8B model for routine triage / low-salience wakes / budget-constrained fallback
// Tier 2 ('quality'): 70B model for rich decisions, failures, stagnation, visitor events, reflection
export function routeTier({
  delta,
  usedNeurons = 0,
  dailyCap = operator.dailyNeurons,
  scheduledCap = operator.scheduledNeurons,
  qualityReserve = operator.qualityReserve,
  fastReserve = operator.fastReserve,
  forceTier = null,
} = {}) {
  const hardRemaining = Math.max(0, dailyCap - usedNeurons);
  const scheduledRemaining = Math.max(0, Math.min(hardRemaining, scheduledCap - usedNeurons));

  if (!delta?.hasChange && !forceTier) {
    return { tier: 'skip', model: null, reservation: 0, reason: 'no_salient_delta', remaining: scheduledRemaining };
  }
  if (hardRemaining < operator.fastReservation || scheduledRemaining < fastReserve) {
    return { tier: 'skip', model: null, reservation: 0, reason: 'budget_reserve_reached', remaining: scheduledRemaining };
  }

  const triggers = new Set(delta?.triggers ?? []);
  const wantsQuality = forceTier === 'quality' ||
    triggers.has('action_failed') ||
    triggers.has('stagnation_alert') ||
    triggers.has('visitor_event') ||
    triggers.has('sleep_wake') ||
    (delta?.salience ?? 0) >= 0.7;

  if (forceTier === 'skip' || (!wantsQuality && (delta?.salience ?? 0) < 0.35 && !forceTier)) {
    return { tier: 'skip', model: null, reservation: 0, reason: 'below_salience_threshold', remaining: scheduledRemaining };
  }

  if (wantsQuality && scheduledRemaining >= qualityReserve && hardRemaining >= operator.reservation) {
    return {
      tier: 'quality',
      model: MODELS.quality,
      reservation: operator.reservation,
      reason: triggers.has('stagnation_alert') ? 'stagnation_reconsideration' :
        triggers.has('action_failed') ? 'failure_recovery' : 'salient_decision',
      remaining: scheduledRemaining,
    };
  }

  return {
    tier: 'fast',
    model: MODELS.fast,
    reservation: operator.fastReservation,
    reason: wantsQuality ? 'downgraded_to_fast_reserve' : 'routine_triage',
    remaining: scheduledRemaining,
  };
}

export async function dailyNeuronsUsed(db) {
  try {
    await prepareChatLedger(db);
    const row = await db.prepare(`SELECT ${totalUsed} AS used`).first();
    return Number(row?.used ?? 0);
  } catch {
    return 0;
  }
}

// prompt is a string (one user message) or a list of { role, content } messages. Either way the whole request is size-checked.
export const promptBytes = prompt => typeof prompt === 'string' ? new TextEncoder().encode(prompt).length
  : prompt.reduce((sum, message) => sum + new TextEncoder().encode(message.content).length, 0);

export async function runModel(AI, prompt, schema, options = {}) {
  const model = options.model ?? operator.model;
  if (!validPolicy(operator) || !Object.hasOwn(MODEL_PRICING, model) || promptBytes(prompt) > operator.maxPromptBytes) {
    throw new Error('AI request exceeds policy');
  }
  const result = await AI.run(model, {
    messages: typeof prompt === 'string' ? [{ role: 'user', content: prompt }] : prompt,
    max_tokens: Math.min(options.maxTokens ?? operator.reflectionTokens,
      options.painting === true ? Math.min(operator.paintingTokens ?? operator.maxTokens, 256) : operator.maxTokens),
    ...(Number.isFinite(options.temperature) ? { temperature: options.temperature } : {}),
    ...(schema ? { response_format: { type: 'json_schema', json_schema: schema } } : {})
  });
  if (!result || result.success === false || !Object.hasOwn(result, 'response')) {
    throw new Error('Workers AI outcome unavailable');
  }
  return result;
}

export function structuredValue(result) {
  if (typeof result.response !== 'string') return result.response;
  try { return JSON.parse(result.response); } catch { return null; }
}

// Pull a reply out of a Workers AI result that may be an object, valid JSON, broken JSON, or plain text with leftover braces.
export function extractReply(result) {
  const value = result && typeof result === 'object' && 'response' in result ? result.response : result;
  if (value && typeof value === 'object' && typeof value.reply === 'string') return value.reply;
  if (typeof value !== 'string') return '';
  const text = value.trim();
  if (!text) return '';
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed?.reply === 'string') return parsed.reply;
    if (typeof parsed === 'string') return parsed;
  } catch { /* broken or plain text */ }
  const quoted = text.match(/"reply"\s*:\s*"((?:\\.|[^"\\])*)"/);
  if (quoted) {
    try { return JSON.parse('"' + quoted[1] + '"'); } catch { return quoted[1].replace(/\\"/g, '"'); }
  }
  return text
    .replace(/^[\s{\[]+"?reply"?\s*:\s*"?/i, '')
    .replace(/"\s*[,}][\s\S]*$/, '')
    .replace(/^[\s}\],:{["\u201c\u201d]+/, '')
    .replace(/["\u201c\u201d}\]]+$/, '')
    .trim();
}

const chatSchema = [
  `CREATE TABLE IF NOT EXISTS chat_usage (
    request_id TEXT PRIMARY KEY, utc_day TEXT NOT NULL, visitor TEXT NOT NULL,
    requested_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reserved INTEGER NOT NULL CHECK (reserved > 0),
    status TEXT NOT NULL CHECK (status IN ('pending','complete','uncertain'))
  )`,
  'CREATE INDEX IF NOT EXISTS chat_usage_day ON chat_usage(utc_day,status)',
  'CREATE INDEX IF NOT EXISTS chat_usage_visitor ON chat_usage(utc_day,visitor,requested_at)'
];

export async function prepareChatLedger(db) {
  try {
    await db.prepare('SELECT 1 FROM chat_usage LIMIT 1').first();
  } catch (error) {
    if (!/no such table: (?:main\.)?chat_usage/i.test(error?.message ?? '')) throw error;
    await db.batch(chatSchema.map(sql=>db.prepare(sql)));
  }
}
