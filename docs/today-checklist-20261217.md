# Today checklist audit — 2026-12-17 (all of today's details, one list)

Audit basis: tree `wellarch-3aee688/tree` plus the versioning overlay
(base `9897a07`, product `3.0.0-beta.1`, `docs/versioning.md`).
This is a **tree audit only**: it does not claim final-head CI green,
live verification, or Shady's eyes/phone pass. "Done-visible" means
present in the tree's user-facing surfaces; whether it is pushed,
live, and judged good-looking is a separate gate. No `src` UI was
edited for this audit — the visible leap runs in parallel and is
therefore **not** credited here.

Classifications (exactly these five):

- **done-visible** — in the tree and a user can see/use it.
- **done-invisible** — built and pinned by tests/docs, but flag-off,
  internal, or operator-only, so a user cannot see it yet.
- **partial** — real work landed, named remainder still open.
- **blocked-external** — cannot finish without Shady, a provider,
  a domain, a payment method, or real-world evidence.
- **not done** — not in this tree; named so it cannot ride unnamed.

## The checklist

| # | Today's detail | Class | Evidence in tree / honest remainder |
|---|---|---|---|
| TC-01 | Agents: cheapest first, own brain before paid model | done-invisible | `docs/agent-model-costs.md`, `src/lib/agent-brain.ts`, `model-routing.ts`, `cost-ledger.ts`; deterministic allowlist proposals, model only fallback, never executes. Remainder: agent surfaces flag-off (`AGENT_TOOLS`), so users see none of it. |
| TC-02 | Open source: use proven, study never copy, licence check | partial | `docs/open-source-adopted.md` (knip adopted, ISC, dev-only; candidates evaluated/rejected with reasons), vendored SheetJS Apache-2.0. Remainder: adoption is per-slice, not a blanket sweep; each future slice re-evaluates. |
| TC-03 | Locks explained plainly (access lock, flags, seat/booking lock) | partial | `docs/worlds-editor-plain.md` explains lock/flag in plain Arabic; booking concurrency + advisory-lock idempotency in code/tests. Remainder: access-lock enforcement still staged/flag-gated; guest/door never see lock/price (kept). |
| TC-04 | Cloudflare decision: nothing now, R2 later | blocked-external | `docs/cloudflare-decision.md` + `docs/object-storage-r2.md`: adopt nothing now; R2 at first paying organizer / photo growth / pre-marketing. Blocker: Shady's Cloudflare account + payment method (required even free tier); no live R2 round-trip proven. |
| TC-05 | Passkeys later, after custom domain | blocked-external | `docs/auth-passkeys-providers.md`, `docs/operator-passkey-design.md`: prepared, off. Blocker: passkeys bind to site name — needs the custom domain first, plus operator setup by Shady. |
| TC-06 | Google/Microsoft sign-in prepared, off | blocked-external | Code prepared behind flag; `docs/provider-setup-checklist.md`. Blocker: provider console setup/credentials are Shady's step; email/password works now. |
| TC-07 | Pricing later, no invented price | blocked-external | `docs/business-model.md`, `docs/decisions-plain.md`, `docs/saas-research.md`: entitlement shape flexible for subscription vs per-event; no amount promised to customers. Blocker: Shady's pricing-model decision; domain purchase likewise his choice. |
| TC-08 | AlphaCode study | done-invisible | `docs/alphacode-study.md`: disambiguated DeepMind vs `dragonked2/alphacode` (MIT), patterns adopted as our own implementation, free-lane claim corrected. Nothing user-visible; no code copied. |
| TC-09 | Maturity slices (auth isolation, load/pool, R2 lifecycle, observability) | partial | `tests/maturity-a-auth-isolation.test.ts`, `maturity-b-load-pool-drill.test.ts`, `maturity-c-r2-lifecycle.test.ts`; `docs/backup-drill.md`, `connection-budget.md`, `observability-setup.md`. Remainder: drill numbers are local/synthetic where stated (no real Postgres in maturity B drill); Sentry DSN + uptime monitor deferred by Shady until development finishes. |
| TC-10 | Comprehension: stranger understands what/where/next | partial | `docs/platform-map.md` + `src/lib/platform-map.ts` + `tests/platform-map.test.ts` (every page on one map, three plain doors), landing story. Remainder: Shady's eyes/phone are the PASS; tree presence ≠ understood. |
| TC-11 | Platform map, no internal words (worlds/personas/doors) | done-visible | Three doors named by who you are (organising / guest / door) on `/help`; map test fails on unmapped or double-mapped pages. |
| TC-12 | Persona worlds separated, zero clutter | partial | Persona doors/templates/halls separated in tree; worlds-purity work landed. Remainder: visual verdict still FIX-closer, not PASS; parallel visible leap not in this tree. |
| TC-13 | Editor journey: occasion → design → preview → edit → RSVP → publish/share | partial | `docs/ux-editor-journey.md`: numbered sections, live preview, tap-to-edit, autosave/undo, anchors to preview/share. Remainder: two save models (editor autosave vs Settings Save) only mitigated, not unified; first-time-host phone pass outstanding. |
| TC-14 | Editor preview = real guest preview, editable templates (names/sections/photos) | done-visible | Template journey strip (see as guests → make it yours → share one link), section editor with photos; personalized named invitations beside one-link-for-all. |
| TC-15 | SEO / AEO / GEO / AI Search readiness | done-visible | `docs/seo-aeo-geo.md`, `src/lib/shared/seo.ts`, `robots.ts`, `sitemap.ts`, `llms.txt`, JSON-LD, hreflang EN/AR, canonical host, `/solutions` + Egyptian local pages. Remainder: rankings/AI-answer inclusion are external outcomes, not provable in tree. |
| TC-16 | Agent design studio (different design when ours not liked) | done-invisible | `docs/agent-design-studio.md`, `src/lib/agent-design.ts`, `tests/agent-design.test.ts`: token-bound proposals, no free-form CSS, model may only pick a validated id. Remainder: no route/UI panel; flag-round step named not done. |
| TC-17 | MCP for ChatGPT/others under organizer permissions | done-invisible | `docs/mcp-server.md`, `src/lib/mcp/*`: deny-by-default registry, manifest, protocol handler refusing every `tools/call`, OAuth resource-server contract, create-draft write contract. Remainder: **no endpoint, no transport, no exposure** — ChatGPT cannot use it today; exposure is a gated future step. |
| TC-18 | Agent tools execute real operations safely (approval, idempotency, audit) | done-invisible | Migrations `044`/`045`, agent runtime/approvals/proposer, events/seating analyze tools, hashes-only audit, tenant isolation. Remainder: `AGENT_TOOLS`/`AGENT_AUTOMATION` OFF; automation worker has no scheduler/route by design. |
| TC-19 | Landing: proof in seconds, trust before features, no invented proof | partial | Landing with live sample in arch frame, trust row of verifiable facts, one gold CTA, demo explained. Remainder: no real-client proof exists (never invented); visual masterpiece bar is Shady's judgement, still open. |
| TC-20 | Photos: compression, every format calmly | done-visible | `docs/photo-pipeline.md`: magic-byte sniffing, bomb guard, 25 MB pre-compression gate, JPEG/PNG/WebP/GIF/AVIF/BMP/TIFF/SVG/ICO/HEIC picker. Remainder: storage still DB data-URLs until R2 (TC-04). |
| TC-21 | Excel / guest import, all formats | done-visible | `docs/guest-import-formats.md`: xlsx/xlsb/ods/xls, csv/tsv/txt, delimiter+encoding sniffing (UTF-8/16/32, windows-1256/1252, mojibake repair), EN/AR headers, bounds + named refusals. Remainder: Shady's own Excel BOM test still open (standing reminder). |
| TC-22 | All formats generally (inputs never silent-break) | partial | Image + guest-file matrices above; input-handling doc/tests. Remainder: no vCard (`.vcf`) guest import and no general document import in tree — named, not claimed. |
| TC-23 | Halls: separate men's/women's halls | done-visible | `docs/separate-halls.md`, migration `043`, data-driven `hall_sections`, per-hall time/venue/gate/counter. |
| TC-24 | Hall twin 2D/3D, one geometric model | partial | `docs/twin-vision-proof.md`: synthetic matrix proves drawn = requested, reset round-trip. Remainder: real-photo side-by-side fidelity + real-phone FPS + Shady's eyes are the PASS; stylized-faithful, not photo-accurate. |
| TC-25 | Privacy: know/keep only what's needed | done-invisible | `docs/privacy-minimization.md`, `privacy-plain.md`, `/privacy`: log/analytics/AI/audit funnels, ids/counts only, PII stripped from prompts. Remainder: growth first-touch persistence needs Shady's consent decision. |
| TC-26 | Architecture: one cohesive backend, no UI-tied duplication | partial | Feature modules behind `index.ts` (`src/features/*`), shared business logic for events/guests/venues/seating, OpenAPI contract. Remainder: legacy shims remain (feature-boundary audit inventory); extraction continues slice by slice. |
| TC-27 | Cost engineering: own engines, cheapest suitable model, measure cost/event | partial | `docs/cost-engineering.md`, `agent-model-costs.md`, cost ledger + model routing + result cache. Remainder: cost-per-event/AI-function measurement exists as ledger, not yet a proven live number; unmeasured costs are stated as unmeasured. |
| TC-28 | SaaS references studied (Paperless Post/Partiful/Luma/Cvent/Planning Pod + open source) | done-invisible | `docs/saas-research.md` with licence/fit evaluation; lessons adopted as patterns, nothing copied. |
| TC-29 | SaaS ops gaps (jobs/retries/dead-letter/outbox/webhooks/import-export/entitlements/audit/backup/onboarding) | partial | `docs/ops-system.md`: outbox/entitlements/audit/backup present; webhooks + usage checker + job policy added as pure contracts. Remainder: webhooks cannot send (no automatic sending, by law); worker unscheduled; alerting not armed. |
| TC-30 | Business model / segments (individuals, companies, organizers, venues, guests) | partial | `docs/business-model.md` + account model (account / organizer identity / occasion / ownership+permissions kept separate). Remainder: pricing/domain blocked-external (TC-07); Platform Admin gaps named, not all built. |
| TC-31 | UX / IA as core, navigation by user need | partial | `docs/ux-ia.md`: three competing starts and dead door diagnosed/fixed in tree. Remainder: simple-occasion doors and full-journey phone walk still need Shady's pass. |
| TC-32 | Quality as whole product, never weaken tests to green | partial | `docs/comprehensive-testing.md` pre-marketing gate plan as code (`scripts/premarketing/*`), ~504 test files, Lighthouse a11y/best-practices gates. Remainder: entry criteria not met while any final-head CI is red; Lighthouse ≠ real-event load proof. |
| TC-33 | Account-first: no secret host link, team permissions | done-visible | Account authority + team workspaces are default-on (explicit-off rollback only), `tests/activate-account-team-default.test.ts` through real route handlers; legacy secret claims once then retires. |
| TC-34 | Activation of core (complete + activate, not flag-dark forever) | partial | Accounts/ownership/teams/permissions activated (TC-33); `docs/activation-journeys.md`, `activation-runbook.md`. Remainder: access-lock/payment enforcement and agent/automation/MCP stay gated until their own requirements verify — activation ≠ flipping everything. |
| TC-35 | Well-Architected / Azure principles at our scale | partial | `docs/well-architected-a.md` (pool backpressure, circuit breaker, read-only retry), `-b.md` (metrics/transfer/pagination/tenant limits), load/failure slice C measured. Remainder: synthesis doc is still a placeholder with TBD slices; metrics call-sites and some route wiring owned by other slices, named not claimed; local numbers are not production numbers. |
| TC-36 | Version v3: one product number, no confusion | done-invisible | Overlay: `3.0.0-beta.1` in `src/lib/version.ts`/`package.json`/CHANGELOG, `docs/versioning.md`, `tests/versioning.test.ts` pin; OpenAPI `1.5.0`, MCP `0.1.0-prep`, migrations `000`–`047` kept independent. Remainder: no git tag/GitHub Release until exact green+live commit; dropping `-beta` needs market gate. Note: wellarch tree alone still says `1.0.1` — the overlay is what fixes it. |
| TC-37 | Counters/details instantly understandable or removed | partial | Party counters echo plain words with units; unexplained-counter rule recorded. Remainder: every surface still needs the stranger test; parallel visible leap may change surfaces after this audit. |
| TC-38 | No automatic sending, ever; guest/door never see price/lock/registration | done-visible | Constants held across ops/webhooks/automation (approval-gated, human-sent) and guest/door surfaces. |
| TC-39 | Demo stable, clean, labelled sample, resets | done-visible | Demo event badged sample, daily reset cron (the only cron), guided demo. Remainder: demo door PIN decision deferred to the very end by Shady — not raised here. |
| TC-40 | Visible design leap (shape/colours/creativity to masterpiece bar) | not done | Explicitly parallel work, excluded from this audit by brief (no `src` UI edits). In this tree the verdict remains FIX-closer, not PASS. |
| TC-41 | Push + final-head CI-green + live-verified for today's packages | not done | This audit is tree/package level. Done in Shady's sense requires the push/CI/live chain, which this document does not evidence. |

## Randomness — root causes (why it felt random, structurally)

1. **Many correct parts before one map.** Slices landed per feature;
   the canonical platform map (TC-10/11) came after the confusion,
   so each part worked alone and the whole read as random.
2. **Invisible-by-design work.** Flag-off cores (agents, MCP,
   automation, R2, providers) are real but unseen; reporting them
   beside visible work made progress feel imaginary. Hence the
   done-visible vs done-invisible split in this audit.
3. **Internal vocabulary leaking out.** "Worlds / personas / doors /
   maturity / agenticN" are team words; when they reached screens
   or reports, a stranger (and Shady) could not tell who goes where.
4. **Version drift.** `package.json` sat at `1.0.1` through rounds
   named by wave/date/CI number, so "which version are we?" had no
   answer until the v3 overlay (TC-36).
5. **Stale bases inside docs.** Docs carry different base heads/CI
   numbers from their slice day; without the dated-basis rule they
   contradict each other and revive old states.
6. **Placeholder synthesis.** `docs/well-architected.md` still has
   TBD slice rows (TC-35): a named placeholder read as a finished
   review is randomness in document form.
7. **Parallel visible work.** The design leap runs beside audits
   like this one; any checklist that credits it before it lands in
   the tree (or ignores that it will change surfaces) misleads.
8. **Recording ≠ result.** Direction recorded in memory/docs was
   reported as progress; Shady judges by entering the live site.
   Every row above therefore separates tree evidence from the
   eyes/phone/live gates still outstanding.

## What this audit does NOT claim

- Not pushed, not CI-green, not live-verified (TC-41).
- No design PASS; Shady's eyes/phone remain the judge (TC-40).
- No price, domain, provider, Cloudflare, or passkey activation;
  those are blocked-external on Shady's decisions/steps (TC-04–07).
- MCP/ChatGPT use is prepared, not exposed (TC-17).

## System-coherence audit (evening, Shady's model)

Model audited against: services = electronic invitations + the
organiser runs his world/halls; QR is a feature inside, handed by
the organiser to his ushers; company / party organiser / hall
owner each served; halls, 3D, templates each serve the system.

| Service | Function | Where the user finds it | State |
|---|---|---|---|
| Invitations/templates | pick design, edit names/photos/sections, preview as guest, share one or private links | `/templates` (map primary), sample, editor in Settings, dashboard share group | coherent |
| Organiser home | occasions, needs-you, templates, halls (business view), team (business), assistant card, profile | `/home` after sign-in | coherent; halls/team only in business view (toggle exists) |
| Halls + 2D/3D twin | build once, reuse, hall view / seat picking per occasion | home business view, `/halls/new`, Settings hall choice, guest hall step on tap | coherent; deep href now on map |
| Guests/replies | import, private/general links, approvals, chase manually | dashboard guests group, `/events/[id]/guests` | coherent |
| QR / door for ushers | organiser creates door link (+ optional PIN) in Settings, sends it to ushers; ushers scan card or find name, offline | dashboard door checklist + header pill, Settings door/access, `/door` | fixed below (ghost door) |
| Confirmation-only | guests confirm, nothing to show, no ushers | wedding-type default; dashboard "No door to run" | fixed below (header/settings contradicted it) |
| Team/helpers | own accounts, per-member permissions | `/team`, home business entry | coherent; deep href now on map |
| Assistant | proposes, organiser approves | home card → `/agent`, approvals embedded + `/agent/approvals` | fixed below (map choice diet) |
| Report/duplicate | after-night numbers, repeat occasion | dashboard header pills, event card | coherent |
| Guest | invitation link, reply, entry card / simple confirmation, recover link | `/invite/...`, `/invite/recover` (map primary) | coherent |
| Help/map | who are you, one start each | `/help` | fixed below |

Defects found and fixed in this slice (proof:
`tests/system-coherence-door-map.test.ts`, 5 of 6 failing before):

1. Ghost door: the dashboard header always showed the "Door
   check-in" pill + door explainer, even for confirmation-only
   occasions whose checklist below said "No door to run" — the
   couple tapped it and landed on a locked door gate. Header now
   follows the same `simpleConfirmation` truth as readiness,
   checklist and guest card (computed once in `Dashboard.tsx`).
2. Settings contradiction: the name-list card promised "the door
   team finds each guest by name" for the same confirmation-only
   shape. Settings now shows the existing plain truth
   (`doorSimpleWhat`) when name-list is selected on that shape;
   choosing QR (a real door) removes it. No new copy keys.
3. Map choice diet broken at base: `/agent` had become a fourth
   listed organiser start, failing the pinned ux-entry test.
   Assistant stays reachable from its home card; the help map
   keeps start / returning / unsure. Deep services (add hall,
   team, account, approvals) now carry real hrefs on the map.
4. Map lied about `/events/[id]/open`: described as a legacy
   management link; it is the open-my-occasion funnel and
   account-based access has no secret host link. Copy corrected
   EN + AR in `src/lib/platform-map.ts`.

NOT done, named honestly:

- Root conflation remains: `door_mode` has only `qr | name-list`,
  so "confirmation only" is derived from occasion type + no
  seating/meals. A wedding organiser cannot choose a real
  name-list usher door without adding seating/meals or QR. The
  clean fix is a third door state (`none`) with migration +
  guest/door/settings journey tests — a coordinator decision,
  not a small patch.
- Settings Access still offers door PIN + door-link creation for
  confirmation-only occasions (setup surface; the note in Door
  settings now explains, but the ghost controls remain).
- Legacy "management link" wording still exists in i18n dicts
  (host gate / handover) — dicts are sibling-owned this round;
  coordinator: retire or reword with the legacy-claim flow.
- Halls/team entries appear only in the home business view; a
  personal-view hall owner must toggle views. Persona-true
  defaulting of that view is a home-slice decision.
- Archify checked: `docs/system-map.archify.json` is a thinking
  artifact in docs only; no Archify output is shipped in any
  product surface.
