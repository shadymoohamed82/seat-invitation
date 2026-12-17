/**
 * Product release version — the single runtime source of truth.
 *
 * This is the Seat Invitation product version (SemVer), not the
 * OpenAPI contract version, the MCP preparation version, or a
 * database migration number. Those move independently; see
 * docs/versioning.md for the table that keeps them apart.
 *
 * A release bump updates this constant, package.json,
 * package-lock.json (root entries) and the top CHANGELOG.md entry
 * in the same commit. tests/versioning.test.ts fails if they drift.
 * The matching git tag (v<version>) and GitHub Release are created
 * only after final-head CI is green and live health reports the
 * same commit — never for an intermediate push.
 */
export const APP_VERSION = "3.0.0-beta.1";

/** Pre-market until the first-client/market gate passes (docs/versioning.md). */
export const APP_RELEASE_CHANNEL = "beta" as const;
