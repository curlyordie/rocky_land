// Post-THINK structural anti-repetition & diminishing-reward guard.
// Validates cognitive decisions in code *after* inference (not via prompt pleas),
// computes diminishing mood rewards, detects failure loops and structural clones,
// and emits concrete stagnation evidence for the next DELTA packet without forcing
// random activity switching.

const STOP_WORDS = new Set([
  'the','and','for','with','from','that','this','into','about','around','some','more','make','work','rocky','ward',
  'small','new','thing','things','then','will','want','try','just','like','over','under','near','back','into'
]);

export function tokenize(text) {
  return [...new Set(
    String(text ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]+/g, ' ')
      .split(/\s+/)
      .filter(token => token.length >= 3 && !STOP_WORDS.has(token))
  )];
}

export function jaccardSimilarity(tokensA, tokensB) {
  const a = new Set(tokensA);
  const b = new Set(tokensB);
  if (!a.size && !b.size) return 0;
  let inter = 0;
  for (const item of a) if (b.has(item)) inter++;
  const union = a.size + b.size - inter;
  return union ? Math.round((inter / union) * 1000) / 1000 : 0;
}

export function decisionSignature(decision) {
  const steps = Array.isArray(decision?.steps) ? decision.steps : [];
  const tools = steps.map(step => step?.tool || 'none').join('+') || decision?.action || 'idle';
  const subjectText = [
    decision?.want ?? '',
    decision?.topic ?? '',
    ...steps.map(step => `${step?.subject ?? ''} ${step?.doing ?? ''}`),
  ].join(' ');
  const tokens = tokenize(subjectText);
  return {
    tools,
    tokens,
    key: `${tools}:${tokens.slice(0, 6).sort().join('-') || 'generic'}`,
  };
}

export function validateDecision({
  decision,
  recentDecisions = [],
  recentFailures = [],
  cooldowns = {},
  slot = 0,
  similarityThreshold = 0.65,
} = {}) {
  if (!decision) {
    return { accepted: false, blocked: true, reason: 'missing_decision', repeatCount: 0, similarity: 0, moodDelta: 0, rewardMultiplier: 1, stagnationEvidence: null };
  }

  const sig = decisionSignature(decision);
  const primaryTool = decision?.steps?.[0]?.tool ?? decision?.action ?? null;

  // 1. Cooldown enforcement in code
  if (primaryTool && Number.isFinite(cooldowns[primaryTool]) && slot < cooldowns[primaryTool]) {
    const evidence = {
      slot,
      dimension: 'decision',
      signature: sig.key,
      repeatCount: 1,
      similarity: 1,
      moodPenalty: -0.05,
      evidence: { reason: 'cooldown', tool: primaryTool, readyAtSlot: cooldowns[primaryTool] },
    };
    return {
      accepted: false,
      blocked: true,
      reason: `cooldown:${primaryTool}`,
      repeatCount: 1,
      similarity: 1,
      moodDelta: -0.05,
      rewardMultiplier: 0.25,
      stagnationEvidence: evidence,
    };
  }

  // 2. Repeated failure-loop detection
  const matchingFailures = recentFailures.filter(fail => {
    const failSig = decisionSignature(fail);
    return failSig.tools === sig.tools && (failSig.key === sig.key || jaccardSimilarity(failSig.tokens, sig.tokens) >= 0.5);
  });
  if (matchingFailures.length >= 2) {
    const moodPenalty = -0.14;
    const evidence = {
      slot,
      dimension: 'failure_loop',
      signature: sig.key,
      repeatCount: matchingFailures.length + 1,
      similarity: 1,
      moodPenalty,
      evidence: {
        reason: 'repeated_failure_loop',
        tool: primaryTool,
        priorFailures: matchingFailures.slice(-3).map(f => f.error ?? f.want ?? f.key),
      },
    };
    return {
      accepted: false,
      blocked: true,
      reason: 'failure_loop',
      repeatCount: matchingFailures.length + 1,
      similarity: 1,
      moodDelta: moodPenalty,
      rewardMultiplier: 0,
      stagnationEvidence: evidence,
    };
  }

  // 3. Structural repetition / stagnation across recent decisions & research topics
  let repeatCount = 0;
  let maxSimilarity = 0;
  const matchedTitles = [];

  for (const prior of recentDecisions) {
    const priorSig = decisionSignature(prior);
    const sameTools = priorSig.tools === sig.tools;
    const sim = priorSig.key === sig.key ? 1 : jaccardSimilarity(priorSig.tokens, sig.tokens);
    const effectiveSim = sameTools ? Math.max(sim, priorSig.key === sig.key ? 1 : sim + 0.1) : sim;
    if (effectiveSim > maxSimilarity) maxSimilarity = Math.min(1, Math.round(effectiveSim * 1000) / 1000);
    if (priorSig.key === sig.key || (sameTools && effectiveSim >= similarityThreshold) || sim >= 0.75) {
      repeatCount++;
      matchedTitles.push(prior.want ?? prior.topic ?? priorSig.key);
    }
  }

  // Diminishing reward for repeated low-novelty actions
  const rewardMultiplier = Math.round((1 / (1 + repeatCount)) * 1000) / 1000;
  if (repeatCount >= 2) {
    const moodPenalty = -Math.min(0.25, 0.06 * repeatCount);
    const dimension = primaryTool === 'read' ? 'research' : ['sketch','prototype','program','music'].includes(primaryTool) ? 'creative' : 'decision';
    const evidence = {
      slot,
      dimension,
      signature: sig.key,
      repeatCount: repeatCount + 1,
      similarity: maxSimilarity,
      moodPenalty,
      evidence: {
        reason: 'structural_repetition',
        tool: primaryTool,
        matchedRecent: matchedTitles.slice(0, 3),
      },
    };
    return {
      accepted: false,
      blocked: true,
      reason: 'structural_repetition',
      repeatCount: repeatCount + 1,
      similarity: maxSimilarity,
      moodDelta: moodPenalty,
      rewardMultiplier,
      stagnationEvidence: evidence,
    };
  }

  const moodDelta = repeatCount === 1 ? -0.04 : 0.05;
  return {
    accepted: true,
    blocked: false,
    reason: repeatCount === 1 ? 'diminishing_reward' : 'novel',
    repeatCount,
    similarity: maxSimilarity,
    moodDelta,
    rewardMultiplier,
    stagnationEvidence: repeatCount === 1 ? {
      slot,
      dimension: 'decision',
      signature: sig.key,
      repeatCount: 2,
      similarity: maxSimilarity,
      moodPenalty: -0.04,
      evidence: { reason: 'early_repetition_warning', matchedRecent: matchedTitles.slice(0, 2) },
    } : null,
  };
}
