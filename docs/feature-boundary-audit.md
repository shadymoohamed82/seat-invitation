# Feature-boundary audit — whole `src/` tree

> **Historical record — superseded.** This document describes the tree at its stated basis commit, not the current live product: `src/features/` modules behind `index.ts` boundaries now exist (access, ai, ai-assistant, demo-samples, events, guests, halls, organizer, seating, templates) and the audit's cross-feature inventory has been worked through row by row (Wave 3, head `b638e7ed`). Read it as decision history; `README.md` and `ARCHITECTURE.md` describe current reality.

**Head:** `c02df608` (CI #134 GREEN, suite 1970/4/0) + premium-round
boundary work (this audit's own tree). **Method:** static import
analysis, dependency-free Node (multi-line-aware regex parser that
masks comments with spaces so line numbers stay true; verified
against known anchors `src/lib/db.ts:106`, `src/lib/db.ts:111`,
`src/lib/templates.ts:81`). No plugin installed, no LLM re-analysis —
the same deterministic approach as the integration code-map, extended
from its 47-file surface to the whole tree.

**Headline numbers (212 files under `src/`, 918 internal import edges,
0 unresolved):**

| Bucket | Edges | Meaning |
|---|---|---|
| Within one candidate feature | 153 | fine — the feature's own code |
| To shared code (`src/lib` shared, `src/components` shared, i18n, types, …) | 209 | fine — the allowed direction |
| From the app / composition layer (`src/app/**`, `src/components/dashboard/**`, `Dashboard.tsx`) | 457 | fine — composition imports anything |
| **Cross-feature** (a feature file importing another feature's file) | **99** | **the inventory below** |
| of which value imports | 81 | runtime coupling |
| of which `import type` only | 18 | type coupling (erased at runtime, still a boundary crossing — the type belongs in shared or in the other feature's public API) |

**There is no `src/features/` and no public API today, so 100% of the
99 cross-feature edges are deep-path imports by definition** — every
one of them bypasses a public API, because none exists. That is the
baseline this round changes: the rule (enforced by
`scripts/check-feature-boundaries.mjs`, wired into the suite by
`tests/feature-boundaries.test.ts`) turns the 99 into named migration
work instead of invisible coupling.

## Candidate-feature map

Features are the guide's (§4.1 bulletproof-react) list: `events`,
`guests`, `seating`, `door`, `templates`, `organizer`, `ai`, `team`,
`billing`. `ai`, `team` and `billing` have **no code yet** — they are
future features (Directions 3, 4, paywall) and appear here only so a
new file lands in the right folder from day one. Every `src/` file was
assigned to exactly one candidate feature (or `shared`, or `app` /
`app-composition`); the assignment is judgment, not ground truth, and
the two genuinely ambiguous cases are called out in §5. The full
per-file map is in the audit script's working data, not duplicated
here — the table below is the evidence that matters.

## 1. Cross-feature inventory — all 99 edges

Read `A -> B` as "a file in feature A imports a file in feature B".
`[type]` marks an `import type` edge. Sorted by source file.

| Source | Line | Pair | Target |
|---|---|---|---|
| `src/components/DoorView.tsx` | 36 | door → guests | `src/components/invite/icons.tsx` |
| `src/components/GuestManager.tsx` | 14 | guests → organizer | `src/components/HostHeader.tsx` |
| `src/components/GuestManager.tsx` | 15 | guests → app-composition | `src/components/dashboard/HostGate.tsx` |
| `src/components/invite/ConfirmStep.tsx` | 14 | guests → seating | `src/components/hall3d/Hall3DView.tsx` |
| `src/components/invite/ConfirmStep.tsx` | 16 | guests → seating | `src/lib/webgl.ts` |
| `src/components/invite/EntryCard.tsx` | 44 | guests → organizer | `src/lib/organizer-identity.ts` |
| `src/components/invite/EntryCard.tsx` | 45 | guests → organizer [type] | `src/lib/event-identity.ts` |
| `src/components/invite/HallStep.tsx` | 15 | guests → seating | `src/components/SeatMap.tsx` |
| `src/components/invite/invite-flow-logic.ts` | 13 | guests → organizer [type] | `src/lib/event-identity.ts` |
| `src/components/invite/InviteScreen.tsx` | 16 | guests → organizer | `src/lib/organizer-identity.ts` |
| `src/components/invite/InviteScreen.tsx` | 17 | guests → organizer [type] | `src/lib/event-identity.ts` |
| `src/components/invite/OrganizerMark.tsx` | 37 | guests → organizer | `src/lib/organizer-identity.ts` |
| `src/components/invite/OrganizerMark.tsx` | 41 | guests → organizer [type] | `src/lib/event-identity.ts` |
| `src/components/new-event/newEventDerived.ts` | 12 | events → seating [type] | `src/lib/layout.ts` |
| `src/components/new-event/newEventDerived.ts` | 13 | events → seating | `src/lib/layout.ts` |
| `src/components/new-event/newEventDerived.ts` | 15 | events → templates [type] | `src/lib/templates.ts` |
| `src/components/new-event/newEventDerived.ts` | 16 | events → seating | `src/lib/custom-venue.ts` |
| `src/components/new-event/newEventDerived.ts` | 17 | events → seating [type] | `src/lib/parse-venue.ts` |
| `src/components/new-event/StepLook.tsx` | 10 | events → seating | `src/components/SeatMap.tsx` |
| `src/components/new-event/StepReview.tsx` | 11 | events → seating | `src/components/SeatMap.tsx` |
| `src/components/new-event/StepReview.tsx` | 18 | events → seating | `src/components/CustomVenueEditor.tsx` |
| `src/components/new-event/StepReview.tsx` | 23 | events → seating | `src/components/CustomVenueEditor.tsx` |
| `src/components/new-event/StepReview.tsx` | 25 | events → seating | `src/lib/custom-venue.ts` |
| `src/components/new-event/StepReview.tsx` | 27 | events → seating | `src/lib/layout.ts` |
| `src/components/new-event/StepShape.tsx` | 9 | events → seating | `src/components/SeatMap.tsx` |
| `src/components/new-event/useNewEventForm.ts` | 20 | events → seating | `src/lib/parse-venue.ts` |
| `src/components/new-event/useNewEventForm.ts` | 21 | events → seating | `src/lib/vision.ts` |
| `src/components/new-event/useNewEventForm.ts` | 22 | events → seating | `src/lib/custom-venue.ts` |
| `src/components/new-event/useNewEventForm.ts` | 24 | events → seating [type] | `src/lib/layout.ts` |
| `src/components/new-event/useNewEventForm.ts` | 25 | events → templates [type] | `src/lib/templates.ts` |
| `src/components/NewEventForm.tsx` | 43 | events → templates | `src/components/TemplatePicker.tsx` |
| `src/components/NewEventForm.tsx` | 46 | events → organizer | `src/components/HostHeader.tsx` |
| `src/components/settings/IdentityOverridesSection.tsx` | 51 | events → organizer | `src/lib/organizer-identity.ts` |
| `src/components/settings/IdentityOverridesSection.tsx` | 57 | events → organizer | `src/lib/event-identity.ts` |
| `src/components/settings/IdentityOverridesSection.tsx` | 62 | events → organizer [type] | `src/lib/organizer-profiles.ts` |
| `src/components/settings/IdentityPreview.tsx` | 37 | events → organizer | `src/lib/organizer-identity.ts` |
| `src/components/settings/IdentityPreview.tsx` | 40 | events → organizer [type] | `src/lib/event-identity.ts` |
| `src/components/settings/IdentityPreview.tsx` | 41 | events → guests | `src/components/invite/OrganizerMark.tsx` |
| `src/components/SettingsForm.tsx` | 29 | events → seating | `src/components/CustomVenueEditor.tsx` |
| `src/components/SettingsForm.tsx` | 34 | events → seating | `src/components/CustomVenueEditor.tsx` |
| `src/components/SettingsForm.tsx` | 36 | events → app-composition | `src/components/dashboard/HostGate.tsx` |
| `src/components/SettingsForm.tsx` | 40 | events → seating | `src/components/SeatMap.tsx` |
| `src/components/SettingsForm.tsx` | 42 | events → seating | `src/lib/custom-venue.ts` |
| `src/components/SettingsForm.tsx` | 43 | events → seating | `src/lib/retired-venues.ts` |
| `src/components/SettingsForm.tsx` | 50 | events → seating [type] | `src/lib/layout.ts` |
| `src/components/TemplatePicker.tsx` | 55 | templates → seating | `src/components/SeatMap.tsx` |
| `src/components/TemplatePicker.tsx` | 56 | templates → events | `src/components/new-event/tablePreview.ts` |
| `src/components/TemplatePicker.tsx` | 57 | templates → seating [type] | `src/lib/layout.ts` |
| `src/components/TemplatePreview.tsx` | 28 | templates → seating | `src/components/SeatMap.tsx` |
| `src/components/TemplatePreview.tsx` | 29 | templates → seating | `src/lib/custom-venue.ts` |
| `src/lib/api.ts` | 21 | shared → organizer | `src/lib/host-accounts.ts` |
| `src/lib/api.ts` | 22 | shared → seating | `src/lib/booking.ts` |
| `src/lib/booking.ts` | 48 | seating → guests | `src/lib/guests.ts` |
| `src/lib/booking.ts` | 49 | seating → events | `src/lib/events.ts` |
| `src/lib/checkin.ts` | 22 | door → guests | `src/lib/guests.ts` |
| `src/lib/db.ts` | 106 | shared → seating | `src/lib/layout.ts` |
| `src/lib/demo.ts` | 32 | events → organizer | `src/lib/host-auth.ts` |
| `src/lib/demo.ts` | 33 | events → seating | `src/lib/venues.ts` |
| `src/lib/duplicate.ts` | 49 | events → guests | `src/lib/guests.ts` |
| `src/lib/error-codes.ts` | 19 | shared → seating | `src/lib/booking.ts` |
| `src/lib/events.ts` | 14 | events → seating | `src/lib/venues.ts` |
| `src/lib/events.ts` | 15 | events → organizer | `src/lib/host-auth.ts` |
| `src/lib/events.ts` | 16 | events → organizer | `src/lib/host-recovery.ts` |
| `src/lib/events.ts` | 17 | events → seating | `src/lib/layout.ts` |
| `src/lib/events.ts` | 18 | events → seating | `src/lib/custom-venue.ts` |
| `src/lib/events.ts` | 548 | events → seating | `src/lib/layout.ts` |
| `src/lib/guests.ts` | 13 | guests → events | `src/lib/events.ts` |
| `src/lib/hold-requests.ts` | 29 | guests → events | `src/lib/events.ts` |
| `src/lib/hold-requests.ts` | 30 | guests → seating | `src/lib/booking.ts` |
| `src/lib/hold-requests.ts` | 31 | guests → seating | `src/lib/keep-apart.ts` |
| `src/lib/hold-requests.ts` | 32 | guests → seating | `src/lib/seating-rules.ts` |
| `src/lib/invite-payload.ts` | 2 | guests → events | `src/lib/events.ts` |
| `src/lib/invite-payload.ts` | 12 | guests → seating | `src/lib/venues.ts` |
| `src/lib/invite-payload.ts` | 13 | guests → seating | `src/lib/booking.ts` |
| `src/lib/invite-payload.ts` | 14 | guests → organizer | `src/lib/event-identity-overrides.ts` |
| `src/lib/invite-payload.ts` | 17 | guests → organizer [type] | `src/lib/event-identity.ts` |
| `src/lib/keep-apart.ts` | 18 | seating → guests | `src/lib/guests.ts` |
| `src/lib/organizer-home.ts` | 37 | organizer → events | `src/lib/demo.ts` |
| `src/lib/organizer-home.ts` | 38 | organizer → events | `src/lib/events.ts` |
| `src/lib/organizer-home.ts` | 40 | organizer → templates | `src/lib/templates.ts` |
| `src/lib/organizer-home.ts` | 41 | organizer → seating | `src/lib/venues.ts` |
| `src/lib/organizer-home.ts` | 42 | organizer → seating [type] | `src/lib/layout.ts` |
| `src/lib/organizer-home.ts` | 46 | organizer → templates [type] | `src/lib/template-display.ts` |
| `src/lib/organizer-profiles.ts` | 114 | organizer → seating | `src/lib/venues.ts` |
| `src/lib/parse-venue.ts` | 21 | seating → guests | `src/lib/parse-guest-list.ts` |
| `src/lib/seating-rules.ts` | 31 | seating → guests | `src/lib/guests.ts` |
| `src/lib/seating-rules.ts` | 33 | seating → events | `src/lib/events.ts` |
| `src/lib/templates.ts` | 72 | templates → events | `src/lib/events.ts` |
| `src/lib/templates.ts` | 73 | templates → seating | `src/lib/venues.ts` |
| `src/lib/templates.ts` | 74 | templates → seating | `src/lib/seating-rules.ts` |
| `src/lib/templates.ts` | 75 | templates → seating | `src/lib/keep-apart.ts` |
| `src/lib/templates.ts` | 76 | templates → seating | `src/lib/custom-venue.ts` |
| `src/lib/templates.ts` | 77 | templates → events | `src/lib/demo.ts` |
| `src/lib/templates.ts` | 78 | templates → organizer | `src/lib/host-accounts.ts` |
| `src/lib/templates.ts` | 81 | templates → seating [type] | `src/lib/layout.ts` |
| `src/lib/templates.ts` | 82 | templates → seating | `src/lib/layout.ts` |
| `src/lib/types.ts` | 6 | shared → seating [type] | `src/lib/layout.ts` |
| `src/lib/types.ts` | 239 | shared → seating | `src/lib/layout.ts` |
| `src/lib/types.ts` | 259 | shared → seating | `src/lib/layout.ts` |

*99 edges (81 value, 18 type-only). Every one is a deep-path import: no `src/features/` public API exists yet.*


## 2. Cross-feature pairs — where the coupling concentrates

| Pair | Edges | Reading |
|---|---|---|
| events → seating | 26 | creation + settings + dashboard screens reach straight into the hall/seat engine (`layout.ts`, `SeatMap`, `custom-venue`). The creation flow is the worst: `useNewEventForm`, `newEventDerived`, `StepReview`, `StepShape`, `StepLook` all import seating internals. |
| guests → organizer | 10 | the invite journey reads organizer identity (`event-identity`, `organizer-identity`) in 6 places — 5 of them type-only (`EffectiveOrganizerIdentity`). Identity is the shared-kernel candidate (§5). |
| templates → seating | 10 | templates snapshot and preview the hall (`venues`, `layout`, `custom-venue`, `seating-rules`, `keep-apart`, `SeatMap`). A template IS a saved hall — this pair is inherent, it needs a public seating API, not a ban. |
| events → organizer | 9 | settings + creation read profiles/identity. Same shared-kernel shape as guests → organizer. |
| guests → seating | 8 | the guest hall step + invite payload reach into `SeatMap`, `Hall3DView`, `venues`, `booking`. |
| shared → seating | 6 | **the layering violation to fix first**: `src/lib/db.ts` imports `layout.ts` (value, `DEMO_LAYOUT`), `src/lib/types.ts` imports `layout.ts` (3×, type-only), `src/lib/error-codes.ts` imports `booking.ts` (value, `BookingError`), `src/lib/api.ts` imports `booking.ts` (value). Shared code must not depend on a domain — see §5. |
| seating → guests | 4 | `booking`/`seating-rules`/`keep-apart`/`parse-venue` import `guests.ts` / `parse-guest-list.ts` — half of a two-way tangle with guests → seating. |
| events → templates | 3 | creation applies templates (the designed direction — but via deep import today). |
| templates → events | 3 | `templates.ts` imports `events.ts` + `demo.ts` — the other half of a two-way tangle with events → templates. |
| guests → events | 3 | `guests.ts`, `hold-requests.ts`, `invite-payload.ts` import `events.ts`. |
| organizer → seating | 3 | `organizer-home.ts` + `organizer-profiles.ts` import `venues`/`layout` for the home cards. |
| door → guests | 2 | `checkin.ts` imports `guests.ts` (value). |
| events → guests | 2 | `events.ts`/`duplicate.ts` import `guests.ts`. |
| seating → events | 2 | `seating-rules.ts` imports `events.ts` (value) — half of the booking cycle (§3). |
| organizer → events | 2 | `organizer-home.ts` imports `events.ts` + `demo.ts`. |
| organizer → templates | 2 | `organizer-home.ts` imports `templates.ts` + `template-display.ts`. |
| guests → app-composition | 1 | `GuestManager` imports `dashboard/HostGate` — a feature importing composition; composition must be imported, never import it. |
| events → app-composition | 1 | `SettingsForm` imports `dashboard/HostGate` — same shape. |
| shared → organizer | 1 | `src/lib/api.ts` imports `host-accounts.ts` (value). Same shared-layering issue as shared → seating. |
| templates → organizer | 1 | `templates.ts` imports `host-accounts.ts` (value). |

## 3. Circular imports — 2 real cycles (4 directed listings)

| Cycle | Edges (file:line) | Verdict |
|---|---|---|
| `booking.ts` ↔ `seating-rules.ts` | `src/lib/booking.ts:51` imports `mustSitWith` from `./seating-rules`; `src/lib/seating-rules.ts:30` imports `BookingError` from `./booking` | **Real, value both ways.** The seating-rules error type lives in the booking module and the booking module reads the rules — the split is circular by construction. Fix (future work, §6): move `BookingError` to shared (`src/lib/error-codes.ts` already imports it — the error type wants to live there) or to a seating `types` module both can import. |
| `db.ts` ↔ `migrations.ts` | `src/lib/db.ts:111` imports `applyMigrations` from `./migrations`; `src/lib/migrations.ts:58` imports `openDb, withTransaction` from `./db` | **Real, value both ways — but documented as safe by design** (`db.ts` header: "Circular by design … both modules use each other only inside functions, never at top-level evaluation"). Keep the comment; do not "fix" by moving code blindly. The cycle is contained because neither side runs the other at import time. Any future change that adds top-level use across this edge re-opens the risk — the boundary checker (R6) fails on NEW cycles inside `src/features/` but does not police legacy `src/lib` cycles; record them here instead. |

## 4. Worst offenders

**Worst cross-feature importers** (by edge count):

| File | Edges | Feature |
|---|---|---|
| `src/lib/templates.ts` | 9 | templates → events (2), seating (6), organizer (1) |
| `src/components/SettingsForm.tsx` | 7 | events → seating (5), app-composition (1), +1 seating via `retired-venues` counted above |
| `src/lib/events.ts` | 6 | events → seating (4), organizer (2) |
| `src/lib/organizer-home.ts` | 6 | organizer → events (2), templates (2), seating (2) |
| `src/components/new-event/StepReview.tsx` | 5 | events → seating (5) |
| `src/components/new-event/newEventDerived.ts` | 5 | events → seating (4), templates (1) |
| `src/components/new-event/useNewEventForm.ts` | 5 | events → seating (4), templates (1) |
| `src/lib/invite-payload.ts` | 5 | guests → events (1), seating (2), organizer (2) |
| `src/lib/hold-requests.ts` | 4 | guests → events (1), seating (3) |

**Most-imported-across-boundary targets** (the modules other features
lean on — the first candidates for a public API or promotion to shared):

| Target | Incoming cross edges | Feature |
|---|---|---|
| `src/lib/layout.ts` | 15 | seating |
| `src/components/SeatMap.tsx` | 7 | seating |
| `src/lib/custom-venue.ts` | 7 | seating |
| `src/lib/event-identity.ts` | 7 | organizer |
| `src/lib/events.ts` | 7 | events |
| `src/lib/venues.ts` | 6 | seating |
| `src/lib/organizer-identity.ts` | 5 | organizer |
| `src/lib/guests.ts` | 5 | guests |
| `src/components/CustomVenueEditor.tsx` | 4 | seating |
| `src/lib/booking.ts` | 4 | seating |

**God-module note.** `src/lib/events.ts` (1,957 lines, fan-in 49, fan-out
12) is the centre of the graph: it is imported across boundaries by 7
edges and imports across boundaries in 6. `templates.ts` (791 lines,
fan-in ~10) is the same shape at smaller scale. Neither can be moved
into a feature folder as-is — moving the file moves the tangle with
it. Both need interface extraction first (§6).

## 5. Judgment calls and shared-kernel candidates

Three groups of edges are **not** best read as violations to delete —
they are the shared kernel wearing a feature's name. The migration
plan (§6) promotes them instead of forbidding them:

1. **`src/lib/layout.ts` (15 incoming cross edges).** Hall/table
   geometry types (`TableSpec`, `HallFeature`, `StoredLayoutKind`) are
   used by events, templates, guests and shared alike — 6 of its 15
   incoming edges are type-only. The geometry *types* belong in
   shared (`src/lib/types.ts` already imports them); the geometry
   *functions* (`DEMO_LAYOUT`, `isLegacyLayout`, used by `db.ts`)
   belong in the seating feature's public API. Splitting types from
   functions is the first extraction.
2. **`src/lib/event-identity.ts` / `organizer-identity.ts` (12 incoming
   cross edges combined, 5 type-only).** Every invite surface needs
   the resolved organizer name/monogram. Identity resolution is
   cross-cutting — it is the organizer feature's public API (the pilot
   already moved `organizer-identity.ts` + `organizer-logo.ts` into
   `src/features/organizer/`), and `event-identity.ts` follows the
   same path. Until then, guests → organizer edges are expected, not
   surprising.
3. **`src/components/invite/icons.tsx`.** `DoorView` (door) imports it
   from the invite (guests) folder — icons are shared UI that happens
   to live in a feature folder. Promote to `src/components/` shared.
   (One edge; trivial; do it with the first invite migration.)

**Ambiguous assignments (recorded, not hidden).**
`src/components/settings/*` is counted as `events` (settings screens
compose events + organizer; their organizer edges are flagged above
as events → organizer). `src/components/dashboard/*` + `Dashboard.tsx`
are counted as `app-composition`, not a feature — the dashboard is
the composition surface, and its 457 outgoing edges are the proof it
already plays that role. `src/instrumentation.ts` is shared.
`src/lib/demo.ts` is counted as `events` (the demo is an event); its
organizer/seating edges are the demo's own coupling, not a feature's.

## 6. Migration plan — the remaining features (in order)

The rule is on FIRST (`scripts/check-feature-boundaries.mjs` + the
suite gate). Migration is feature by feature, smallest and least
coupled first, with a re-export shim at the old path each time so
every existing import keeps working. **No big-bang restructure** —
each step below is its own change with its own green suite.

| # | Feature | Size / coupling | Step | Precondition |
|---|---|---|---|---|
| 0 | **organizer — identity + logo** | 2 files, 0 imports, 301 lines | **DONE (pilot, this round)** — `src/features/organizer/{identity,logo,index}.ts`; shims at `src/lib/organizer-identity.ts`, `src/lib/organizer-logo.ts`; gate test proves shim ≡ feature. | — |
| 1 | **organizer — rest** | `organizer-logo-server.ts` (0 imports except the logo shim), `profile-draft.ts`, `profile-meals.ts`, `event-identity.ts`, `event-identity-overrides.ts`, then `organizer-profiles.ts` (530 lines, imports `host-accounts` + `venues`), `organizer-home.ts` (imports events + templates + seating — the home is composition, keep it thin or move it to the app layer) | Move in that order; `organizer-logo-server.ts` moves with the logo (it imports only the logo shim). `organizer-profiles.ts` needs `host-accounts` to move first or be promoted to shared-auth. `organizer-home.ts` is the hardest: it fans into three features — it should become a thin app-level assembler, not a feature module. | Decide where auth lives (shared vs organizer feature). |
| 2 | **templates** | `template-display.ts` (34 lines, 1 import) then `templates.ts` (791 lines, 9 cross edges) | `template-display.ts` first (trivial). `templates.ts` needs the seating public API to exist first — its 6 seating edges must become `seating/index` imports or the hall snapshot must be a shared type. | Seating public API (§6.3) or at least the layout-types promotion (§5.1). |
| 3 | **seating** | `layout.ts` (types → shared, functions → feature), `venues.ts`, `custom-venue.ts`, `parse-venue.ts`, `seating-rules.ts`, `keep-apart.ts`, `booking.ts`, `SeatMap.tsx`, `CustomVenueEditor.tsx`, `hall3d/*`, `vision*.ts` | Split `layout.ts` first (types to shared, the rest to the feature). Then `venues` + `custom-venue` + `parse-venue`. `booking.ts` + `seating-rules.ts` LAST in this feature: break the §3 cycle first (move `BookingError` to `error-codes.ts`), then move both. `SeatMap.tsx` moves with its `theme`/`VenueTheme` dependency — the theme type must be shared first. | §3 cycle break; layout-types promotion; `VenueTheme` in shared. |
| 4 | **guests** | `parse-guest-list.ts`, `invite-payload.ts`, `hold-requests.ts`, `guests.ts`, `invite/*`, `GuestManager.tsx` | `parse-guest-list.ts` first (leaf-ish). `guests.ts` needs `events.ts` decoupled — guests → events edges go through a shared event-id/type or the events public API. `hold-requests.ts` needs the seating cycle broken (§3). | Events public API or shared event types; §3 cycle break. |
| 5 | **events** | `events.ts` (1,957 lines), `duplicate.ts`, `demo.ts`, `new-event/*`, `NewEventForm.tsx`, `SettingsForm.tsx`, `DuplicateForm.tsx` | LAST of the existing features — it is the god module everything points at. Extract first: venue/seating operations → seating API, guest operations → guests API, identity → organizer API. Only then move the remainder. `new-event/*` moves with the creation flow once seating + templates APIs exist. | Seating, templates, guests, organizer APIs. |
| 6 | **door** | `entry-code.ts`, `checkin-queue.ts`, `checkin.ts`, `CheckInPage.tsx`, `DoorView.tsx` | `entry-code.ts` + `checkin-queue.ts` first (small). `checkin.ts` needs the guests API (`guests.ts` import). The two big components move last, with the door's own public API. | Guests API. |
| 7 | **ai / team / billing** | No code yet | **New code goes straight into `src/features/<name>/`** with a public `index.ts` from the first file — no legacy to migrate, no shim. The checker fails the build if a new feature is created without an index or with a deep import. | — |

**What was NOT done (named future work):** everything in rows 1–6
above — deliberately. Migrating more than the pilot in this round
would have been a big-bang restructure of the god-module cluster
(events ↔ seating ↔ guests ↔ templates), which the standing rule
forbids ("no unnecessary rewrites"). The rule + inventory + pilot +
plan IS the deliverable; the migrations are sequenced work for
later rounds, each with its own green suite.

**Also not done:** an ESLint boundary rule. The guide's mechanism is
ESLint (`no-restricted-imports` / import boundaries); the repo has no
ESLint config and adding eslint + a plugin is a new dependency, which
needs the coordinator's decision. The script-based check ships as the
CI gate now; if ESLint lands later it must enforce at least rules
R1–R6 (see the script header). **Also not done:** policing legacy
`src/lib` cycles (the two §3 cycles are recorded here, not gated —
R6 gates only cycles inside `src/features/`).

## 7. The rule — standard for future builds

> A new feature MUST live under `src/features/<name>/` with a public
> `index.ts` as its only import surface. It may import shared code
> (`src/lib`, `src/components`, `src/hooks`) and its own files — never
> another feature, never `src/app`. Nobody — app, tests, scripts,
> shared code, or another feature — imports a feature's internals;
> only its `index.ts`. Shared code never imports from `src/features/`
> at all. Composition happens at the app level. A feature directory
> without an `index.ts` fails CI, a deep import fails CI, a
> feature-to-feature import fails CI, and a value cycle inside
> `src/features/` fails CI. The check is
> `node scripts/check-feature-boundaries.mjs` (AST-based, TypeScript
> compiler API) and
> the suite gate is `tests/feature-boundaries.test.ts`. If a new
> feature needs something from another feature, either promote the
> shared piece to `src/lib` or compose the two at the app level —
> never reach across. Old paths move behind a re-export shim
> registered in the checker's `LEGACY_SHIMS`, and the shim is deleted
> once its callers move. New features (`ai`, `team`, `billing`) start
> inside `src/features/` from their first file — there is no legacy
> to migrate if the rule is followed from the start.


## Current checker + legacy-shim inventory (2026-12-13, refreshed 2026-12-16; supersedes the parser notes above)

The checker is no longer regex-based. `scripts/check-feature-boundaries.mjs`
parses every `.ts`/`.tsx` file with the TypeScript compiler API
(`typescript` devDependency, Apache-2.0 — no new dependency) and reads
import declarations, export-from declarations, literal dynamic
`import()`/`require()`, and import-type nodes from the AST, so comments
and string literals can neither hide nor fake an import. Rules R1–R6 are
unchanged in meaning; R0 (unparseable file) and R7 (computed dynamic
import inside `src/`, unverifiable) were added, inline `import { type X }`
counts as type-only for the R6 cycle graph, an unresolved specifier
pointing into a feature's internals fails R2, and a dead `LEGACY_SHIMS`
registry entry fails R5. Named limits: specifier resolution is path
arithmetic (`@/` → `src/`), not the TS module resolver; computed dynamic
imports in `tests/`/`scripts/` are exempt from R7; what a feature index
chooses to expose is a review decision. Behaviour fixtures live in
`tests/feature-boundaries.test.ts` ("AST checker" block).

Eight legacy shims remain registered at base `1d1f307` (CI #301),
refreshed check11 slice B (2026-12-16): 36 production importers, every
one a value importer in another feature (R3) that cannot import the
owning feature's index. Check11 slice B drained ai scope-context from
both organizer shims to app-composition injection (writing-branch
passes the organizer resolvers into `buildWritingContext`), taking
importers 38 → 36; no shim was deleted, because each remaining
importer is core cross-feature wiring (guest payload assembly,
seat-pick approval, template snapshot, event creation, booking) whose
composition move would churn dozens of public callers for no
behaviour gain. Each shim is a pure re-export of one feature's public
index, enforced by the checker. Owner for every row is the
feature-boundaries program (coordinator); the deletion trigger is the
next step that removes its last blocked caller class:

| Shim (`src/lib/…`) | Feature | Importers | Why it is retained | Deletes when |
|---|---|---|---|---|
| `event-identity-overrides.ts` | organizer | 1 (guests invite-payload) | Guest payload resolves effective identity live (R3) | Invite payload assembly moves to app composition |
| `organizer-profiles.ts` | organizer | 1 (events creation-orchestration) | Creation reads organizer defaults (R3) | Creation orchestration moves to app composition |
| `keep-apart.ts` | seating | 2 (guests seat-pick, templates) | Seat-pick hard rule + template rule counts (R3) | Those callers move to app composition |
| `seating-rules.ts` | seating | 2 (guests seat-pick, templates) | Seat-pick flags + template rule counts (R3) | Those callers move to app composition |
| `venues.ts` | seating | 9 (events x3, guests x2, halls, organizer, templates x2) | Hall reads/writes across features (R3) | Caller rows land in app composition |
| `booking.ts` | seating | 2 (guests invite-payload, seat-pick) | Hold sweep + approval hold (R3) | Guest assembly moves to app composition |
| `guests.ts` | guests | 7 (checkin, events duplicate, seating x5) | Guest reads inside booking/check-in (R3) | Caller rows land in app composition |
| `events.ts` | events | 12 (ai, guests x5, halls, seating x4, templates) | `getEvent`/`eventStats` hub reads (R3) | Caller rows land in app composition |

Deleted since the 2026-12-13 inventory above: `event-identity.ts`,
`templates.ts`, `seat-pick-requests.ts`, `account-data-erasure.ts`
(check6/check7/check8 drains; the checker registry comments carry
each deletion's provenance).

No shim may gain code: the checker fails R5 on any statement beyond
re-exports of its one feature index, and on a registry entry whose file
is gone.
