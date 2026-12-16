/**
 * Adapter guards (hardening slice C) — the parity/containment
 * rules both stores share, kept out of db.ts so the adapter file
 * does not grow: parameter parity and store selection.
 */
import { countPlaceholders } from "./db-sql-translate";

/**
 * Parameter parity guard (hardening slice C). The two drivers
 * disagree silently, which is the dangerous kind of divergence:
 * node:sqlite binds a MISSING parameter as NULL, a Date/plain
 * object as NULL and NaN as NULL, while pg errors on a count
 * mismatch, converts undefined to NULL and serialises Dates/objects.
 * Code that "works" locally could therefore write NULLs in
 * production or 500 only there. Both adapters now refuse the same
 * shapes by name before either driver sees them: placeholder count
 * must match exactly, and params are string / finite number / null /
 * boolean / Uint8Array only (the shapes the codebase passes).
 * Booleans are the one deliberate bridge: SQLite stores them as
 * INTEGER 0/1, Postgres BOOLEAN columns (email_verified) need a
 * real boolean — each adapter hands its store the native shape, so
 * the observable value is the same. Callers pass 0/1 for INTEGER
 * boolean columns on both stores, as before.
 */
export function validateParams(
  sql: string,
  params: unknown[],
  kind: "sqlite" | "pg",
): unknown[] {
  const expected = countPlaceholders(sql);
  if (params.length !== expected) {
    throw new Error(
      `SQL placeholder count mismatch: statement has ${expected} placeholder(s) ` +
        `but ${params.length} parameter(s) were passed. Refusing on both stores ` +
        `(SQLite would silently bind NULL for a missing parameter).`,
    );
  }
  return params.map((value, index) => {
    if (value === null || typeof value === "string") return value;
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "boolean") return kind === "sqlite" ? (value ? 1 : 0) : value;
    if (value instanceof Uint8Array) return value;
    throw new Error(
      `Unsupported SQL parameter at position ${index + 1}: ` +
        `${value === undefined ? "undefined" : typeof value}. ` +
        `Pass string, finite number, boolean, Uint8Array or null — ` +
        `convert Dates/objects/undefined at the call site so both stores agree.`,
    );
  });
}


/**
 * Store selection containment (hardening slice C — decision: KEEP
 * SQLite, contained). SQLite stays because it is the local-dev and
 * test store (node:sqlite is built in, zero dependency; the whole
 * suite, the concurrency script and the backup drill run on it),
 * but it must never become the production store by accident: on
 * Vercel the filesystem is ephemeral, so a missing DATABASE_URL
 * used to mean "silently write guests/bookings to a file that
 * vanishes" instead of failing. Rules:
 * - DATABASE_URL set -> Postgres (production).
 * - On Vercel (VERCEL env present) without DATABASE_URL -> refuse,
 *   even with DATABASE_PATH: there is no durable local disk there.
 * - NODE_ENV=production without DATABASE_URL and without an
 *   explicit DATABASE_PATH -> refuse (the default-path fallback is
 *   the accident). An explicit DATABASE_PATH is a deliberate
 *   scratch/self-host choice — CI screens, verify runs and local
 *   `next start` all set one — and stays allowed.
 * - Otherwise (dev/test/scripts) -> SQLite, exactly as before.
 */
export function assertStoreSelection(
  env: NodeJS.ProcessEnv = process.env,
): "pg" | "sqlite" {
  if (env.DATABASE_URL) return "pg";
  if (env.VERCEL) {
    throw new Error(
      "DATABASE_URL is not set on Vercel: refusing to fall back to an " +
        "ephemeral local SQLite file in production. Set DATABASE_URL " +
        "(Neon Postgres) on the deployment.",
    );
  }
  if (env.NODE_ENV === "production" && !env.DATABASE_PATH) {
    throw new Error(
      "DATABASE_URL is not set in production and no explicit DATABASE_PATH " +
        "was given: refusing to silently open the default local SQLite file. " +
        "Set DATABASE_URL (Postgres) for production, or DATABASE_PATH for a " +
        "deliberate local/scratch run.",
    );
  }
  return "sqlite";
}

/**
 * Connection-string parameters that configure TLS in node-postgres
 * and must never reach the Pool: pg-connection-string parses
 * `sslmode` (and the sslcert/sslkey/sslrootcert family) out of the
 * URL into its own ssl config, and that parsed value silently takes
 * precedence over the `ssl` object passed to the Pool — so a
 * carefully-set `ssl: { rejectUnauthorized: true }` would be
 * ignored whenever the URL carried `sslmode`. TLS is therefore
 * configured in exactly ONE place: the `ssl` object below.
 * `channel_binding` goes too: Neon docs say verify-full keeps the
 * same protection without it. Only the listed params are removed;
 * the rest of the string is returned byte-for-byte (no URL
 * re-serialisation, so a password with special characters survives).
 */
const PG_TLS_URL_PARAMS = new Set([
  "sslmode",
  "sslcert",
  "sslkey",
  "sslrootcert",
  "channel_binding",
]);

export function stripPgTlsUrlParams(connectionString: string): string {
  const q = connectionString.indexOf("?");
  if (q === -1) return connectionString;
  const base = connectionString.slice(0, q);
  const query = connectionString.slice(q + 1);
  const pairs = query.split("&");
  const kept = pairs.filter((pair) => {
    let key = pair.split("=")[0] ?? "";
    try {
      key = decodeURIComponent(key);
    } catch {
      /* keep the raw key — an undecodable pair is not a TLS param */
    }
    return !PG_TLS_URL_PARAMS.has(key.toLowerCase());
  });
  if (kept.length === pairs.length) return connectionString;
  return kept.length === 0 ? base : `${base}?${kept.join("&")}`;
}

