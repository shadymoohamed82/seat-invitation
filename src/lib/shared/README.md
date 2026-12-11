# `src/lib/shared/` — shared code home

**Rule: shared code may be imported by any feature and must import no feature.**

A module lives here only when more than one feature needs it and it is
not owned by any single feature. It is the bottom of the layering:
shared → features is forbidden by `scripts/check-feature-boundaries.mjs`
(R5).

Existing shared homes keep their files (`src/lib/types.ts` for domain
types, `src/lib/error-codes.ts` for shared error vocabulary); only NEW
promoted shared modules live in this directory. `src/instrumentation.ts`
is classified shared (no move).

`index.ts` carries the rule only — it re-exports nothing, so there is
exactly one import path per shared module (e.g.
`@/lib/shared/vision-gemini`).
