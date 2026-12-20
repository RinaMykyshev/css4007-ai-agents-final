import fs from 'node:fs';

// Execution limits (A-level guardrail). Every loop in the agent is bounded by these numbers.
export const DEFAULT_LIMITS = Object.freeze({
  maxSteps: 12,               // max LLM "thinking" rounds
  maxToolCalls: 20,           // max tool executions (retries count too)
  maxRetries: 2,              // retries for a retryable failure (tool or LLM)
  maxConsecutiveFailures: 3,  // this many failed tool calls in a row -> stop
  maxViolations: 3,           // blocked/unauthorized attempts before we stop the run
  maxReplans: 1,              // how many times the plan may be rewritten
  maxTokens: 20000,           // total token budget (when the provider reports usage)
});

export function resolveLimits(overrides = {}) {
  const limits = { ...DEFAULT_LIMITS, ...overrides };
  for (const [key, value] of Object.entries(limits)) {
    const canBeZero = key === 'maxRetries' || key === 'maxReplans';
    if (!Number.isInteger(value) || value < (canBeZero ? 0 : 1)) throw new Error(`Invalid limit: ${key}=${value}`);
  }
  return Object.freeze(limits);
}

// Tiny .env loader so the project needs no npm dependencies. Real env variables win.
export function loadEnvFile(path = '.env') {
  if (!fs.existsSync(path)) return;
  for (const line of fs.readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}
