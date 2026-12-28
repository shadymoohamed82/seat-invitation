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
 * Defaults after the activation round (2026-12-17, no clients
 * or client data yet): core whose operating requirements are
 * complete in code is ON by default (defaultOn) — account
 * authority, team workspaces, link lifetime, AI phrasing,
 * deterministic agent tools, rule-gated automation (S5);
 * photo storage engages when
 * complete R2 config appears. The rest stay OFF for named
 * external/incomplete reasons (pricing, providers/domain,
 * model spend, MCP transport) in
 * docs/flag-on-readiness.md. Explicit off is always the
 * rollback for a default-on flag; for account authority/team
 * any non-rollback value engages (typo fails toward the
 * activated core, see default-on-flag.ts), while other
 * default-on flags name a typo ignored.
 */
import { isDefaultOnRollback } from "./default-on-flag";
export type FlagGate =
  /** Readiness script can verdict the flip. */
  | "automated"
  /** Human review gates the flip; no automated green pretends. */
  | "manual"
  /** Needs Shady/external setup (provider, payment method, domain). */
  | "external";

export interface StagedFlag {
  env: string;
  /** Exact values that engage; anything else is off or ignored.
   *  For defaultOn flags unset engages too; account/team engage
   *  on every non-rollback value (default-on-flag.ts). */
  engaging: readonly string[];
  gate: FlagGate;
  /** Named rollback for every stage, no exceptions. */
  rollback: string;
  /** Activated core: unset env = engaged; only explicit
   *  off/0/false rolls back. Absent = default-off staged flag. */
  defaultOn?: boolean;
}

export const STAGED_FLAGS: readonly StagedFlag[] = [
  { env: "ACCESS_LOCK_MODE", engaging: ["shadow", "enforce-publish", "enforce"], gate: "automated", rollback: "set off (any stage, instant; grandfather/paid rows sit harmless)" },
  { env: "AUTH_BETTER_ENABLED", engaging: ["on"], gate: "external", rollback: "set off (existing password/secret/door flows unchanged)" },
  { env: "TEAM_WORKSPACES", engaging: ["on"], gate: "manual", defaultOn: true, rollback: "set off/0/false (team routes 404, team tables dormant, no data loss)" },
  { env: "ORGANIZER_ACCOUNT_AUTHORITY", engaging: ["on"], gate: "automated", defaultOn: true, rollback: "set off/0/false (retired secrets stay retired; born-owned events stay owned)" },
  { env: "LINK_LIFETIME_MODE", engaging: ["shadow", "enforce"], gate: "automated", defaultOn: true, rollback: "set off (links stop closing; nothing already closed reopens wrongly)" },
  { env: "PHOTO_OBJECT_STORAGE", engaging: ["1"], gate: "external", rollback: "set off (new photos return to data URLs; stored objects keep resolving); unset + complete R2 config engages" },
  { env: "AI_ORG_QUERY_PHRASING", engaging: ["on"], gate: "automated", defaultOn: true, rollback: "set off (deterministic phrasing returns)" },
  { env: "AGENT_TOOLS", engaging: ["on"], gate: "manual", defaultOn: true, rollback: "set off (agent routes 404; approvals/audit rows dormant)" },
  { env: "AGENT_AUTOMATION", engaging: ["on"], gate: "manual", defaultOn: true, rollback: "set off (emit/worker stop; rules/outbox/inbox rows dormant, page+API 404)" },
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

const OFF_VALUES: ReadonlySet<string> = new Set(["off", "0", "false"]);

/** Default-off flag: engaged = exact engaging value; off = unset
 *  or an explicit off value; ignored = set to something that
 *  engages nothing — almost always a typo the operator believes
 *  took effect. Default-on (activated) flag: engaged unless the
 *  value is an explicit rollback (off/0/false) — a typo fails
 *  toward the activated core, so there is no ignored state. */
export function flagState(
  envName: string,
  env: Record<string, string | undefined> = process.env,
): FlagState {
  const flag = STAGED_FLAGS.find((f) => f.env === envName);
  if (!flag) throw new Error(`unknown staged flag: ${envName}`);
  const value = env[envName];
  // Account authority/team: any non-rollback value engages.
  if (flag.defaultOn && (envName === "TEAM_WORKSPACES" || envName === "ORGANIZER_ACCOUNT_AUTHORITY"))
    return isDefaultOnRollback(value) ? "off" : "engaged";
  if (value === undefined) {
    if (flag.defaultOn) return "engaged";
    // Photo storage: complete R2 config present = engaged
    // (names only; validity is object-storage.ts's truth).
    if (envName === "PHOTO_OBJECT_STORAGE" &&
      ["R2_ENDPOINT", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"]
        .every((n) => Boolean(env[n]?.trim()))) return "engaged";
    return "off";
  }
  // A blank value is not a rollback spelling: on a default-on
  // exact-on flag the behaviour leaf reads it as a typo and
  // disables the core, so the audit must name it ignored — never
  // silently "off" while the shipped default vanished. (Account
  // authority/team returned above: blank engages there.)
  if (value === "") return flag.defaultOn ? "ignored" : "off";
  if (OFF_VALUES.has(value)) return "off";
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
