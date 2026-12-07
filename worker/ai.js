import { operator } from './operator.js';

export const availability = env => env.AI_MODE !== 'cloudflare' ? 'disabled' :
  env.AI_ACCOUNT_POLICY !== 'dedicated-free-ledger-only' ? 'policy_required' :
    typeof env.AI?.run !== 'function' ? 'binding_missing' : 'ready';

export const totalUsed = `(COALESCE((SELECT SUM(reserved) FROM ai_usage WHERE utc_day = date('now')),0) +
  COALESCE((SELECT SUM(reserved) FROM chat_usage WHERE utc_day = date('now')),0))`;
export const paused = `((COALESCE((SELECT COUNT(*) FROM ai_usage WHERE utc_day = date('now') AND status <> 'complete'),0) +
  COALESCE((SELECT COUNT(*) FROM chat_usage WHERE utc_day = date('now') AND status <> 'complete'),0)) >= ${operator.maxPausedCalls})`;

// Workers AI prices llama-3.3-70b-instruct-fp8-fast at 26,668 neurons per million input tokens and 204,805 per million
// output tokens: https://developers.cloudflare.com/workers-ai/platform/pricing/
export const neuronsFor = usage => {
  const input = Number(usage?.prompt_tokens), output = Number(usage?.completion_tokens);
  if (!Number.isFinite(input) || !Number.isFinite(output) || input < 0 || output < 0) return null;
  return Math.max(1, Math.ceil(input * 0.026668 + output * 0.204805));
};
export const worstCaseNeurons = policy => Math.ceil(policy.maxPromptBytes * 0.026668 + policy.maxTokens * 0.204805);

export function validPolicy(policy) {
  return Number.isSafeInteger(policy.reservation) && policy.reservation >= worstCaseNeurons(policy) &&
    Number.isSafeInteger(policy.dailyNeurons) && policy.dailyNeurons <= 8000 &&
    Number.isInteger(policy.midnightPauseMinutes) && policy.midnightPauseMinutes >= 20 &&
    policy.midnightPauseMinutes < 1440 && policy.maxTokens <= 256 && policy.maxPromptBytes <= 4000 &&
    policy.model === '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
}

// prompt is a string (one user message) or a list of { role, content } messages. Either way the whole request is size-checked.
export const promptBytes = prompt => typeof prompt === 'string' ? new TextEncoder().encode(prompt).length
  : prompt.reduce((sum, message) => sum + new TextEncoder().encode(message.content).length, 0);
export async function runModel(AI, prompt, schema, options = {}) {
  if (!validPolicy(operator) || promptBytes(prompt) > operator.maxPromptBytes) {
    throw new Error('AI request exceeds policy');
  }
  const result = await AI.run(operator.model, {
    messages: typeof prompt === 'string' ? [{ role: 'user', content: prompt }] : prompt,
    max_tokens: Math.min(options.maxTokens ?? operator.reflectionTokens, operator.maxTokens),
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
