// PR 3: Strict Sandbox & Manifest Security Policy for Rocky's self-authored artifacts & tools.
// Ensures generated code runs inside <iframe sandbox="allow-scripts"> (NEVER allow-same-origin)
// and cannot access parent windows, cookies, storage, owner endpoints, or Worker secrets.

export const REQUIRED_SANDBOX_POLICY = 'allow-scripts';
export const MAX_BUNDLE_BYTES = 120_000;

const DISALLOWED_SANDBOX_FLAGS = [
  'allow-same-origin',
  'allow-top-navigation',
  'allow-top-navigation-by-user-activation',
  'allow-popups',
  'allow-forms',
  'allow-modals',
];

const FORBIDDEN_PATTERNS = [
  { name: 'parent_window_access', re: /\b(?:window\.)?(?:parent|top|opener)\b/ },
  { name: 'cookie_access', re: /\bdocument\.cookie\b/ },
  { name: 'storage_access', re: /\b(?:localStorage|sessionStorage|indexedDB)\b/ },
  { name: 'owner_api_access', re: /\/api\/rocky\/owner\b/ },
  { name: 'worker_secret_reference', re: /\bROCKY_GITHUB_TOKEN\b/ },
  { name: 'internal_api_fetch', re: /\bfetch\s*\(\s*['"`]\/api\// },
  { name: 'xhr_access', re: /\bXMLHttpRequest\b/ },
];

export const RESERVED_TOOL_NAMES = new Set(['owner', 'admin', 'runtime', 'secrets', 'db', 'worker', 'system', 'auth']);

export function validateSandboxPolicy(policy) {
  const tokens = String(policy ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.includes(REQUIRED_SANDBOX_POLICY)) {
    return { valid: false, reason: 'missing_allow_scripts' };
  }
  for (const flag of DISALLOWED_SANDBOX_FLAGS) {
    if (tokens.includes(flag)) return { valid: false, reason: `disallowed_sandbox_flag:${flag}` };
  }
  if (tokens.some(t => t !== REQUIRED_SANDBOX_POLICY)) {
    return { valid: false, reason: 'unexpected_sandbox_flag' };
  }
  return { valid: true };
}

export function validateSandboxBundle({
  kind = 'sandbox_app',
  bundleHtml = null,
  manifest = null,
  sandboxPolicy = REQUIRED_SANDBOX_POLICY,
  maxBytes = MAX_BUNDLE_BYTES,
} = {}) {
  const policyCheck = validateSandboxPolicy(sandboxPolicy);
  if (!policyCheck.valid) return policyCheck;

  if (bundleHtml != null) {
    const bytes = new TextEncoder().encode(String(bundleHtml)).length;
    if (bytes === 0) return { valid: false, reason: 'empty_bundle' };
    if (bytes > maxBytes) return { valid: false, reason: 'bundle_exceeds_size_limit' };
    for (const rule of FORBIDDEN_PATTERNS) {
      if (rule.re.test(bundleHtml)) return { valid: false, reason: `unsafe_code:${rule.name}` };
    }
  }

  if (kind === 'scene_manifest') {
    if (!manifest || typeof manifest !== 'object' || !Array.isArray(manifest.parts) || manifest.parts.length === 0 || manifest.parts.length > 24) {
      return { valid: false, reason: 'invalid_scene_manifest_parts' };
    }
  }

  if (kind === 'tool') {
    const name = String(manifest?.name ?? '').trim().toLowerCase();
    if (!/^[a-z][a-z0-9_-]{2,40}$/.test(name) || RESERVED_TOOL_NAMES.has(name)) {
      return { valid: false, reason: 'invalid_or_reserved_tool_name' };
    }
    if (!manifest?.entrypoint || typeof manifest.entrypoint !== 'string') {
      return { valid: false, reason: 'missing_tool_entrypoint' };
    }
  }

  return { valid: true, sandboxPolicy: REQUIRED_SANDBOX_POLICY };
}
