/**
 * Canonical staged-flag registry (market flags round).
 *
 * One list of EVERY staged flag, so no readiness report, runbook
 * or audit can silently cover half the surface — the failure this
 * replaces: the flag-on report claimed "every staged flag" while
 * AGENT_TOOLS / AGENT_AUTOMATION / AGENT_MODEL / MCP were absent,
 * and a set-but-typo'd value (PHOTO_OBJECT_STORAGE=on, where only
 * "1" engages) read silently as off.
 *
 * Pure leaf: names, engaging values, gate class and rollback only.
 * It flips nothing and reads no secret — flag values are stage
 * names, and even those never leave through here (state only).
 * Each flag's own mode leaf stays the behaviour truth; this
 * registry must agree with it, pinned by
 * tests/market-flags-registry.test.ts.
 *
 * Market default for every entry is OFF = today's product:
 * a paying organizer, guest and door team are never blocked by
 * an unflipped flag. No flag flips before its operating
 * requirements are verified (docs/flag-on-readiness.md).
 */
export type FlagGate =
  /** Readiness script can verdict the flip. */
  | "automated"
  /** Human review gates the flip; no automated green pretends. */
  | "manual"
  /** Needs Shady/external setup (provider, payment method, domain). */
  | "external";

export interface StagedFlag {
  env: string;
  /** Exact values that engage; anything else is off or ignored. */
  engaging: readonly string[];
  gate: FlagGate;
  /** Named rollback for every stage, no exceptions. */
  rollback: string;
}

export const STAGED_FLAGS: readonly StagedFlag[] = [
  { env: "ACCESS_LOCK_MODE", engaging: ["shadow", "enforce-publish", "enforce"], gate: "automated", rollback: "set off (any stage, instant; grandfather/paid rows sit harmless)" },
  { env: "AUTH_BETTER_ENABLED", engaging: ["on"], gate: "external", rollback: "set off (existing password/secret/door flows unchanged)" },
  { env: "TEAM_WORKSPACES", engaging: ["on"], gate: "manual", rollback: "set off (team tables dormant, no data loss)" },
  { env: "ORGANIZER_ACCOUNT_AUTHORITY", engaging: ["on"], gate: "automated", rollback: "set off (retired secrets stay retired; born-owned events stay owned)" },
  { env: "LINK_LIFETIME_MODE", engaging: ["shadow", "enforce"], gate: "automated", rollback: "set off (links stop closing; nothing already closed reopens wrongly)" },
  { env: "PHOTO_OBJECT_STORAGE", engaging: ["1"], gate: "external", rollback: "unset (new photos return to data URLs; stored objects keep resolving)" },
  { env: "AI_ORG_QUERY_PHRASING", engaging: ["on"], gate: "automated", rollback: "set off (deterministic phrasing returns)" },
  { env: "AGENT_TOOLS", engaging: ["on"], gate: "manual", rollback: "set off (agent routes 404; approvals/audit rows dormant)" },
  { env: "AGENT_AUTOMATION", engaging: ["on"], gate: "manual", rollback: "set off (emit/worker stop; outbox rows dormant)" },
  { env: "AGENT_MODEL", engaging: ["on"], gate: "manual", rollback: "set off (deterministic planner only, zero model cost)" },
];

/** MCP has no env flag at all: exposure is a code constant
 *  (src/lib/mcp/oauth.ts MCP_OAUTH_EXPOSURE_ENABLED = false) and
 *  tools/call is refused in protocol.ts. Named here so the audit
 *  surface is complete; there is nothing to flip. */
export const MCP_EXPOSURE = {
  env: null,
  rollback: "nothing to roll back — never exposed; enabling needs its own reviewed slices",
} as const;

export type FlagState = "engaged" | "off" | "ignored";

const OFF_VALUES: ReadonlySet<string> = new Set(["", "off", "0", "false"]);

/** engaged = exact engaging value; off = unset or an explicit
 *  off value; ignored = set to something that engages nothing —
 *  almost always a typo the operator believes took effect. */
export function flagState(
  envName: string,
  env: Record<string, string | undefined> = process.env,
): FlagState {
  const flag = STAGED_FLAGS.find((f) => f.env === envName);
  if (!flag) throw new Error(`unknown staged flag: ${envName}`);
  const value = env[envName];
  if (value === undefined || OFF_VALUES.has(value)) return "off";
  return flag.engaging.includes(value) ? "engaged" : "ignored";
}

/** Env names only — safe to print. */
export function auditFlagEnv(
  env: Record<string, string | undefined> = process.env,
): { engaged: string[]; ignored: string[] } {
  const engaged: string[] = [];
  const ignored: string[] = [];
  for (const flag of STAGED_FLAGS) {
    const state = flagState(flag.env, env);
    if (state === "engaged") engaged.push(flag.env);
    if (state === "ignored") ignored.push(flag.env);
  }
  return { engaged, ignored };
}
