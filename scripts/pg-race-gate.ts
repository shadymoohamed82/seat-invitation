/**
 * Shared safety gate for the real-Postgres race proofs
 * (scripts/pg-race-booking.ts, scripts/pg-race-door.ts).
 *
 * The races only mean anything on real Postgres: SQLite serialises
 * writers with BEGIN IMMEDIATE and pg-mem does not enforce row
 * locking, so on either store racy code looks safe. The gate keeps
 * three outcomes apart, honestly:
 *
 * - run: DATABASE_URL is a postgres:// URL on localhost — an
 *   isolated scratch/CI database, the only place race fixtures may
 *   be written.
 * - skip: DATABASE_URL is unset AND the caller did not require the
 *   proof. A developer without local Postgres gets a loud SKIP,
 *   never a fake PASS (the data layer would silently fall back to
 *   SQLite and "prove" nothing).
 * - refuse: DATABASE_URL is set but wrong (not Postgres, or a
 *   remote host that could be a real database), or unset while the
 *   proof is required (CI sets PG_RACE_REQUIRED=1, so a missing
 *   service can never masquerade as a green skip).
 */
export type PgRaceGate =
  | { action: "run" }
  | { action: "skip"; reason: string }
  | { action: "refuse"; reason: string };

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

export function pgRaceGate(
  databaseUrl: string | undefined,
  required: boolean,
): PgRaceGate {
  if (!databaseUrl) {
    return required
      ? {
          action: "refuse",
          reason:
            "DATABASE_URL is unset but this proof is required (PG_RACE_REQUIRED=1). " +
            "Unset would fall back to SQLite and prove nothing.",
        }
      : {
          action: "skip",
          reason:
            "DATABASE_URL is unset — no real Postgres to race against. " +
            "Skipping honestly; this is NOT a pass. CI runs this proof " +
            "against its Postgres service (see .github/workflows/ci.yml).",
        };
  }
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    return {
      action: "refuse",
      reason: "DATABASE_URL is not a parseable URL — refusing to guess.",
    };
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    return {
      action: "refuse",
      reason: `DATABASE_URL protocol '${parsed.protocol}' is not postgres: — the race proof only runs on real Postgres.`,
    };
  }
  if (parsed.search) {
    // pg-connection-string lets ?host= override the URL hostname:
    // a loopback-looking DATABASE_URL could race against a remote
    // database. Scratch/CI URLs need no query params.
    return {
      action: "refuse",
      reason:
        `DATABASE_URL carries a query string — pg lets ` +
        `?host= override the URL hostname, so race fixtures could write ` +
        `to a remote database. Remove the query string.`,
    };
  }
  if (!LOCAL_HOSTS.has(parsed.hostname)) {
    return {
      action: "refuse",
      reason: `DATABASE_URL host '${parsed.hostname}' is not localhost — race fixtures never run against a remote database.`,
    };
  }
  return { action: "run" };
}

/**
 * Apply the gate for a script main(): returns true when the proof
 * may run, false on a clean skip (caller exits 0 after printing),
 * and exits 2 on refusal.
 */
export function enforcePgRaceGate(label: string, required: boolean): boolean {
  const gate = pgRaceGate(process.env.DATABASE_URL, required);
  if (gate.action === "run") return true;
  if (gate.action === "skip") {
    console.log(`${label}: SKIP — ${gate.reason}`);
    return false;
  }
  console.error(`${label}: REFUSING — ${gate.reason}`);
  process.exit(2);
}
