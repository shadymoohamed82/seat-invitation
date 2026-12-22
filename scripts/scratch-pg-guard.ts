/**
 * Scratch-Postgres guard (maturity slice B) — shared by the PG
 * load measurement and the PG backup/restore drill.
 *
 * Both scripts seed synthetic guests and (drill) restore over a
 * target database. The rule is code, not a comment: the URL must
 * be postgres:// on loopback AND the database name must say
 * scratch/drill/test/load. A remote URL (Neon included) or a
 * production-shaped name refuses before any connection is made.
 * There is no override env var: a staging database, when one
 * exists, changes this file in review.
 *
 * Query strings refuse too (gate22 audit): pg-connection-string
 * lets `?host=` override the URL hostname, so
 * `postgres://…@localhost/seat_drill?host=<remote>` passed the
 * hostname check while pg connected to the remote host. A scratch
 * URL needs no query params; refusing all of them keeps the
 * checked target and the connected target the same.
 */

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const SCRATCH_NAME = /(scratch|drill|test|load)/i;

export function assertScratchPgUrl(
  url: string,
  purpose = "scratch-pg",
): { host: string; database: string } {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`${purpose}: target is not a valid URL — refusing to guess.`);
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error(
      `${purpose}: protocol ${parsed.protocol} is not postgres: — ` +
        `this proof only runs on Postgres.`,
    );
  }
  if (parsed.search) {
    throw new Error(
      `${purpose}: query string refused — pg lets ` +
        `?host= override the URL hostname, so the checked target ` +
        `must be the connected target. Remove the query string.`,
    );
  }
  if (!LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(
      `${purpose}: host ${parsed.hostname} is not loopback — ` +
        `scratch fixtures never run against a remote database (live Neon included).`,
    );
  }
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (!SCRATCH_NAME.test(database)) {
    throw new Error(
      `${purpose}: database "${database}" does not say scratch/drill/test/load — ` +
        `refusing to seed or restore over a production-shaped name.`,
    );
  }
  return { host: parsed.hostname, database };
}
