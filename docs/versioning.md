# Versioning — one product number, no confusion

ببساطة: إحنا دلوقتي **3.0.0-beta.1**. الرقم ده هو إصدار المنتج.
أرقام تانية موجودة في المشروع (واجهة البرمجة، MCP، ترحيلات قاعدة
البيانات) وكل واحد فيهم بيتحرك لوحده، ومش بديل عن إصدار المنتج.

## Current release

| Thing | Current | Where it lives |
| --- | --- | --- |
| Product release | `3.0.0-beta.1` | `src/lib/version.ts`, `package.json`, `package-lock.json`, top of `CHANGELOG.md`, operator metrics (`appVersion`) |
| OpenAPI contract | `2.0.0` | `scripts/openapi/document.ts` (`info.version`), generated `docs/openapi.json` |
| MCP preparation | `0.1.0-prep` | `src/lib/mcp/manifest.ts` — preparation only, not exposed |
| Database migrations | `000`–`053` (next free `054`) | `migrations/` — sequential, never reused |

These numbers are independent by design. A product release does not
renumber the API contract, and an API minor bump does not by itself
make a product release.

## What happened before (the confusion, named)

- Early rounds were numbered in `CHANGELOG.md` from `v1.1` up to
  `v2.28` (2026-12-05). Those labels are historical round numbers.
- `package.json` was never kept in sync: it sat at `1.0.1` while the
  changelog was already at `v2.28`, so it described nothing real.
- After `v2.28`, rounds shipped under names (waves, market,
  agentic, maturity, activation, Well-Architected…) with dates,
  base heads and CI numbers, but no product version.
- There are **no git tags and no GitHub Releases** in the repository
  (verified 2026-12-17). Nothing is retroactively tagged or
  renumbered: inventing tags for old rounds would fake a release
  history that never happened.
- `3.0.0-beta.1` consolidates everything since `v2.28`. The major
  bump is earned, not cosmetic: account-based ownership/teams/
  permissions replaced the secret-link authority model, and the
  product became a multi-segment SaaS platform with an agent core.
  `beta` is honest: no clients yet, pricing/domain/provider setup
  and Shady's eyes/real-phone pass are still outstanding, so this is
  not yet the market `3.0.0`.

## Rules from now on

Product version is SemVer: `MAJOR.MINOR.PATCH[-prerelease]`.

- **MAJOR** — a new product generation or an incompatible change to
  authority, data model, or a client-facing contract.
- **MINOR** — a user-visible capability or journey added without
  breaking existing behaviour.
- **PATCH** — fixes and polish only.
- **Prerelease** (`-beta.N`) — pre-market or pre-gate builds of the
  next release. Dropping the suffix (`3.0.0-beta.1` → `3.0.0`)
  requires the market gate: final CI green, live verified, Shady's
  eyes/phone pass, and the launch decisions that block selling.

Every shipped change lands under `## [Unreleased]` in
`CHANGELOG.md`, or bumps the version directly when it is itself the
release. A release commit updates, atomically:

1. `src/lib/version.ts` (`APP_VERSION`),
2. `package.json` and the root entries of `package-lock.json`,
3. the top `CHANGELOG.md` entry (`## [x.y.z] - YYYY-MM-DD`),
4. this file's current-release table and the README release line.

`tests/versioning.test.ts` pins all of them together and fails CI
on drift, so the `1.0.1` situation cannot silently return.

## Tags and GitHub Releases

- Tag format: `v<version>` (for example `v3.0.0-beta.1`).
- A tag is created **only** on the exact commit whose final-head CI
  is green and whose live `/api/health` reports that same commit.
  Intermediate pushes, red CI heads, and local packages never get
  tags.
- The GitHub Release for the tag copies the matching `CHANGELOG.md`
  entry; prereleases are marked as prereleases on GitHub.
- Tags are never moved or reused. A bad release is superseded by a
  new patch/prerelease number, with the reason in the changelog.

## Independent numbers (do not merge them)

- **OpenAPI `info.version`** follows its own SemVer for the HTTP
  contract: patch = docs only, minor = additive, major = breaking.
  It is currently `2.0.0` and says nothing about the product
  release.
- **MCP preparation version** stays `0.1.0-prep` until MCP is
  actually exposed; exposure gets its own versioning decision then.
- **Migrations** are append-only sequence numbers (`053` latest,
  `054` next free). They are never renumbered to match a release.
- **CI run numbers and commit SHAs** identify builds, not releases.
  Health reports the deployed commit; operator metrics report both
  `appVersion` and the commit when the platform provides it.
