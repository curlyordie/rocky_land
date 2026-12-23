// PR 3: Structural Anti-Clone & Stagnation Guard for Code, Games, and Artwork.
// Detects disguised duplicates (re-skinned tic-tac-toe, palette-swapped identical drawings,
// lightly renamed source code) while allowing legitimate iteration on the same projectId.

function normalizeCodeTokens(source) {
  const cleaned = String(source ?? '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/(['"`])(?:\\.|(?!\1).)*\1/g, ' STR ')
    .replace(/\b\d+(?:\.\d+)?\b/g, ' NUM ')
    .replace(/[^a-zA-Z0-9_]+/g, ' ')
    .trim()
    .toLowerCase();
  return cleaned ? cleaned.split(/\s+/) : [];
}

function ngrams(tokens, n = 3) {
  if (tokens.length < n) return new Set(tokens);
  const out = new Set();
  for (let i = 0; i <= tokens.length - n; i++) out.add(tokens.slice(i, i + n).join(' '));
  return out;
}

function jaccardSet(a, b) {
  if (!a.size && !b.size) return 0;
  let inter = 0;
  for (const item of a) if (b.has(item)) inter++;
  const union = a.size + b.size - inter;
  return union ? Math.round((inter / union) * 1000) / 1000 : 0;
}

export function codeSimilarity(codeA, codeB) {
  const tokA = normalizeCodeTokens(codeA);
  const tokB = normalizeCodeTokens(codeB);
  const ngramSim = jaccardSet(ngrams(tokA, 3), ngrams(tokB, 3));
  const tokenSim = jaccardSet(new Set(tokA), new Set(tokB));
  return Math.round((ngramSim * 0.65 + tokenSim * 0.35) * 1000) / 1000;
}

// Extracts structural mechanic signature for games (grid size, win condition, turn/scene graph)
// so re-skinning tic-tac-toe with new colors/labels produces the exact same signature.
export function mechanicSignature(spec) {
  if (!spec || typeof spec !== 'object') return 'unknown';
  if (Array.isArray(spec.scenes)) {
    return 'cyoa:' + JSON.stringify([spec.start, spec.scenes.map(s => (s.moves ?? []).map(([, to, delta]) => [to, delta]))]);
  }
  const grid = spec.grid ? `${spec.grid.rows ?? spec.grid[0]}x${spec.grid.cols ?? spec.grid[1]}` : 'nogrid';
  const win = String(spec.winCondition ?? spec.win ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const loop = String(spec.turnLoop ?? spec.loop ?? 'turn').toLowerCase();
  const mechanics = Array.isArray(spec.mechanics) ? [...spec.mechanics].map(m => String(m).toLowerCase()).sort().join('+') : '';
  return `game:${grid}:${win}:${loop}:${mechanics}`;
}

// Extracts geometry/layout signature for drawings/SVG ignoring hex colors & palettes
// so palette-swapped identical compositions hash to the same geometry buckets.
export function visualSignature(strokesOrSvg) {
  if (Array.isArray(strokesOrSvg)) {
    const buckets = new Set();
    for (const s of strokesOrSvg) {
      const pts = Array.isArray(s?.p) ? s.p : [];
      if (!pts.length) continue;
      const first = pts[0], last = pts[pts.length - 1];
      const bucket = `${s.f ? 'F' : 'L'}:${Math.round(first[0] / 5)},${Math.round(first[1] / 5)}->${Math.round(last[0] / 5)},${Math.round(last[1] / 5)}:${pts.length}`;
      buckets.add(bucket);
    }
    return buckets;
  }
  // Strip fill/stroke hex colors from SVG before tokenizing geometry
  const stripped = String(strokesOrSvg ?? '')
    .replace(/#[0-9a-fA-F]{3,8}/g, 'COLOR')
    .replace(/rgb\([^)]+\)/gi, 'COLOR')
    .replace(/hsl\([^)]+\)/gi, 'COLOR');
  return ngrams(normalizeCodeTokens(stripped), 3);
}

export function checkArtifactNovelty({
  kind = 'sandbox_app',
  projectId = null,
  code = null,
  gameSpec = null,
  visual = null,
  existingArtifacts = [],
  codeThreshold = 0.72,
  visualThreshold = 0.78,
} = {}) {
  let maxSimilarity = 0;
  let matched = null;
  let reason = 'novel';

  for (const existing of existingArtifacts) {
    // Allow legitimate iteration on the exact same projectId
    if (projectId && existing.projectId && existing.projectId === projectId) {
      return { novel: true, reason: 'same_project_iteration', similarity: 0, matchedId: existing.id ?? existing.projectId, evidence: null };
    }

    if (gameSpec && existing.gameSpec) {
      const sigA = mechanicSignature(gameSpec);
      const sigB = mechanicSignature(existing.gameSpec);
      if (sigA === sigB && sigA !== 'unknown') {
        return {
          novel: false,
          reason: 'mechanic_clone',
          similarity: 1,
          matchedId: existing.id ?? existing.projectId,
          evidence: { kind, signature: sigA, matchedTitle: existing.title ?? existing.id },
        };
      }
    }

    if (code && existing.code) {
      const sim = codeSimilarity(code, existing.code);
      if (sim > maxSimilarity) {
        maxSimilarity = sim;
        matched = existing;
      }
      if (sim >= codeThreshold) {
        return {
          novel: false,
          reason: 'code_clone',
          similarity: sim,
          matchedId: existing.id ?? existing.projectId,
          evidence: { kind, similarity: sim, matchedTitle: existing.title ?? existing.id },
        };
      }
    }

    if (visual && existing.visual) {
      const sim = jaccardSet(visualSignature(visual), visualSignature(existing.visual));
      if (sim > maxSimilarity) {
        maxSimilarity = sim;
        matched = existing;
      }
      if (sim >= visualThreshold) {
        return {
          novel: false,
          reason: 'visual_palette_swap',
          similarity: sim,
          matchedId: existing.id ?? existing.projectId,
          evidence: { kind, similarity: sim, matchedTitle: existing.title ?? existing.id },
        };
      }
    }
  }

  return {
    novel: true,
    reason,
    similarity: maxSimilarity,
    matchedId: matched?.id ?? null,
    evidence: null,
  };
}
