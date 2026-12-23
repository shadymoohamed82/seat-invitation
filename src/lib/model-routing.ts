/**
 * Model routing — deterministic first, cheapest suitable model last.
 *
 * One table decides which model (if any) a task class may use, its
 * token budget, its env override and its fallback order. Swapping
 * provider/model is a table change here, never a hunt through
 * routes. This module only RESOLVES a route; it calls nothing,
 * sends nothing and flips no flag (AGENT_TOOLS / AGENT_MODEL stay
 * governed by agentActivation in agent-registry). Output-token
 * caps are wired into the Gemini text provider (2026-12-23 cost
 * lane: per-caller maxOutputTokens, default 1024, ceiling 4096);
 * wiring callers to consume route MODEL selection (vision-gemini,
 * ai text/chat routes) is still the sequential next step.
 *
 * Prices are copied ONLY from the verified table in agent-brain
 * MODEL_COSTS / docs/agent-model-costs.md (checked 2026-12-17,
 * USD per 1M tokens); a test pins them equal so they cannot drift
 * silently. No other price is invented: an env override naming a
 * model outside the table resolves with `priced: false` and a null
 * cost estimate, so an operator swap is visible, never guessed.
 *
 * Cheapest-suitable reasoning, honestly:
 * - gemini-2.5-flash-lite is cheapest on paper but EXCLUDED:
 *   vision-gemini records the 2.5 line retired (API 404), so
 *   routing to it would route to a failure.
 * - classify / design-pick emit short allowlisted JSON that code
 *   sanitizes (sanitizeModelProposal / design guardrails), so the
 *   cheaper 3.1 Flash-Lite is suitable, 3.5 as fallback.
 * - writing keeps 3.5 primary: docs record its Arabic quality as
 *   the proven one in product; 3.1 is the cheaper fallback.
 * - vision keeps 3.5 with NO fallback: it is the only model proven
 *   here for photo reading; claiming 3.1 vision would be invented
 *   capability. Vision failure falls back to describing in words.
 * No guest PII in any prompt remains the callers' construction
 * (ids/counts only); budgets below cap spend per call regardless.
 */

export type ModelTaskClass =
  | "deterministic" | "classify" | "writing" | "vision"
  | "design-pick";

export interface ModelChoice {
  provider: string;
  modelId: string;
  /** USD per 1M tokens from the verified table; null = unpriced. */
  inputUsdPer1M: number | null;
  outputUsdPer1M: number | null;
  freeTier: boolean;
}

export interface TaskRoute {
  task: ModelTaskClass;
  /** Null = deterministic: never reaches a model, zero cost. */
  primary: ModelChoice | null;
  fallbacks: readonly ModelChoice[];
  /** Per-task env var that may override the primary model id. */
  envOverride: string | null;
  maxInputTokens: number;
  maxOutputTokens: number;
  /** Why this class routes this way (operator-facing, no PII). */
  reason: string;
}

const gemini = (
  modelId: string, input: number, output: number,
): ModelChoice => ({
  provider: "gemini", modelId,
  inputUsdPer1M: input, outputUsdPer1M: output, freeTier: true,
});

/** Verified prices only (see header). 2.5 Flash-Lite excluded. */
export const ROUTED_MODELS = {
  flashLite31: gemini("gemini-3.1-flash-lite", 0.25, 1.50),
  flashLite35: gemini("gemini-3.5-flash-lite", 0.30, 2.50),
} as const;

/**
 * Budgets grounded in existing usage: classify proposal ~2k in /
 * 200 out (docs/agent-model-costs.md), writing output capped at
 * the chat route's existing 800, vision photo ~258 tokens plus
 * prompt (vision-gemini) with a bounded JSON layout out.
 */
export const MODEL_ROUTING: Readonly<Record<ModelTaskClass, TaskRoute>> = {
  deterministic: {
    task: "deterministic", primary: null, fallbacks: [],
    envOverride: null, maxInputTokens: 0, maxOutputTokens: 0,
    reason: "Structured intent: keyword planner / rules only.",
  },
  classify: {
    task: "classify", primary: ROUTED_MODELS.flashLite31,
    fallbacks: [ROUTED_MODELS.flashLite35],
    envOverride: "AGENT_MODEL_CLASSIFY",
    maxInputTokens: 2000, maxOutputTokens: 200,
    reason: "Short allowlisted JSON, sanitized in code.",
  },
  writing: {
    task: "writing", primary: ROUTED_MODELS.flashLite35,
    fallbacks: [ROUTED_MODELS.flashLite31],
    envOverride: "AGENT_MODEL_WRITING",
    maxInputTokens: 2000, maxOutputTokens: 800,
    reason: "Arabic quality proven on 3.5 in product.",
  },
  vision: {
    task: "vision", primary: ROUTED_MODELS.flashLite35,
    fallbacks: [], envOverride: "AGENT_MODEL_VISION",
    maxInputTokens: 1024, maxOutputTokens: 512,
    reason: "Only model proven here for photo reading.",
  },
  "design-pick": {
    task: "design-pick", primary: ROUTED_MODELS.flashLite31,
    fallbacks: [ROUTED_MODELS.flashLite35],
    envOverride: "AGENT_MODEL_DESIGN_PICK",
    maxInputTokens: 1200, maxOutputTokens: 300,
    reason: "Pick among allowlisted patterns; checks dispose.",
  },
};

export interface ResolvedRoute extends TaskRoute {
  /** Primary after env override; null stays deterministic. */
  model: ModelChoice | null;
  overridden: boolean;
  priced: boolean;
  /** Worst-case USD for one call at full budget; null unpriced. */
  maxCostUsd: number | null;
}

function overrideChoice(modelId: string): ModelChoice {
  const known = Object.values(ROUTED_MODELS)
    .find((m) => m.modelId === modelId);
  if (known) return known;
  // Operator-named model (e.g. after a retirement): honour the id,
  // invent no price and no provider capability.
  return {
    provider: "env-override", modelId,
    inputUsdPer1M: null, outputUsdPer1M: null, freeTier: false,
  };
}

export function maxCostUsd(
  model: ModelChoice | null, route: TaskRoute,
): number | null {
  if (!model) return 0;
  if (model.inputUsdPer1M === null || model.outputUsdPer1M === null) {
    return null;
  }
  return (route.maxInputTokens * model.inputUsdPer1M
    + route.maxOutputTokens * model.outputUsdPer1M) / 1_000_000;
}

/**
 * Resolve a task class to its route. Pure: env is injectable for
 * tests, defaults to process.env. An env override can never turn
 * a deterministic task into a model task, and never widens the
 * token budget — it only renames the primary model.
 */
export function resolveRoute(
  task: ModelTaskClass,
  env: Record<string, string | undefined> = process.env,
): ResolvedRoute {
  const route = MODEL_ROUTING[task];
  const raw = route.envOverride ? env[route.envOverride]?.trim() : "";
  const overridden = Boolean(route.primary && raw);
  const model = overridden ? overrideChoice(raw as string)
    : route.primary;
  return {
    ...route, model, overridden,
    priced: !model || model.inputUsdPer1M !== null,
    maxCostUsd: maxCostUsd(model, route),
  };
}

/** Ordered candidates a caller may try: primary, then fallbacks.
 *  Empty for deterministic — the caller must not call a model. */
export function routeCandidates(
  task: ModelTaskClass,
  env: Record<string, string | undefined> = process.env,
): ModelChoice[] {
  const r = resolveRoute(task, env);
  if (!r.model) return [];
  const seen = new Set([r.model.modelId]);
  return [r.model, ...r.fallbacks.filter((f) => !seen.has(f.modelId))];
}
