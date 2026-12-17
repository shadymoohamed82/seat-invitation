/**
 * Health probe behind GET /api/health (market-readiness round 2,
 * slice D). Liveness + database reachability, nothing else.
 *
 * The payload is deliberately minimal and safe to expose publicly:
 * a status word, a boolean, and — only when the platform provides a
 * well-formed commit SHA — the short deployed head, so an operator
 * can confirm WHICH build answered without any credential. No
 * counts, no hostnames, no env values, no error text: a failed probe
 * reports `db: false` and the underlying error never leaves the
 * process (it can carry connection details).
 *
 * The probe is one `SELECT 1` through openDb() (not getDb(): health
 * must answer during a migration gap too, and reachability is the
 * question, not schema state), bounded by a timeout so a hung
 * database answers 503 quickly instead of holding the request open
 * for the pool's 10 s connection timeout.
 */
import { openDb } from "./db";
import { recordHealthProbe } from "./metrics";

export interface HealthBody {
  status: "ok" | "degraded";
  db: boolean;
  /** Short deployed commit, only when the platform reports a valid SHA. */
  commit?: string;
}

export interface HealthResult {
  statusCode: 200 | 503;
  body: HealthBody;
}

/** A probe that resolves when the database answers, rejects otherwise. */
export type DbProbe = () => Promise<void>;

export const HEALTH_DB_TIMEOUT_MS = 2_000;

async function defaultProbe(): Promise<void> {
  const db = await openDb();
  await db.prepare("SELECT 1").get();
}

function withTimeout(probe: DbProbe, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("health probe timed out")),
      timeoutMs,
    );
    probe().then(
      () => {
        clearTimeout(timer);
        resolve();
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error("health probe failed"));
      },
    );
  });
}

/**
 * The deployed head, sanitised: Vercel sets VERCEL_GIT_COMMIT_SHA on
 * git deployments. Only a plain hex SHA is echoed (shortened); any
 * other value — unset, malformed, or smuggled text — is omitted, so
 * this field can never become an env-value leak.
 */
export function deployedCommit(
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  const sha = env.VERCEL_GIT_COMMIT_SHA?.trim().toLowerCase();
  if (!sha || !/^[0-9a-f]{7,40}$/.test(sha)) return undefined;
  return sha.slice(0, 12);
}

export async function checkHealth(
  probe: DbProbe = defaultProbe,
  env: Record<string, string | undefined> = process.env,
  timeoutMs: number = HEALTH_DB_TIMEOUT_MS,
): Promise<HealthResult> {
  const commit = deployedCommit(env);
  let db = true;
  const startedAt = Date.now();
  try {
    await withTimeout(probe, timeoutMs);
  } catch {
    // Reason deliberately discarded: it may carry connection details.
    db = false;
  }
  // Operator metrics only (counts + latency bucket); the public
  // payload below stays exactly status/db/commit.
  recordHealthProbe(db, Date.now() - startedAt);
  return {
    statusCode: db ? 200 : 503,
    body: {
      status: db ? "ok" : "degraded",
      db,
      ...(commit ? { commit } : {}),
    },
  };
}
