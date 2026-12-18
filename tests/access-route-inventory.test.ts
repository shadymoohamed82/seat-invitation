/**
 * Access-control route inventory (slice A §5.1: deny by default for
 * new routes). Every API route declares its access class here; a
 * route file that is not declared fails this test, and a route
 * declared guest-door/export/publish must actually import the gate
 * from the access feature. The inventory grows with every slice —
 * slice 4 (operator) landed its routes below.
 *
 * Classes:
 * - guest-door: guest token / general link / door surface. Draft
 *   events refuse (EVENT_NOT_PUBLISHED); published nights are
 *   never re-gated (guest protection).
 * - export: host output that is usable without us (CSV/print data
 *   path). Published + entitled only.
 * - publish: the boundary itself — owner account session + pass.
 * - create: mints a new event/draft (form, duplicate, AI confirm)
 *   — account-to-create + one-draft gate (slice 2).
 * - host-preparation: existing host/deputy/secret auth; allowed on
 *   a draft (preparing is the funnel, slice A §1.2).
 * - account: signed-in account required (existing requireAccount).
 * - operator: session + is_operator + CSRF + fresh step-up for
 *   mutations (slice 4); non-operator 403 on every route, counts
 *   only, no guest data reachable.
 * - open: public by design (auth entry, demo, tombstones, version
 *   fingerprints) — each named, none accidental.
 * - deferred: known gate owed by a later slice, named with owner.
 *
 * Slice 3 adds a second axis (CAP_ROUTES below): every route that
 * can increase billable guests — add/import/paste, approval, bulk,
 * restore, general link, rejoin, duplicate — must assert the cap
 * policy, and the lifecycle routes (cancel, re-date) must import
 * their gates. A future increase path that skips the assertion
 * fails here, not in production.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

type AccessClass =
  | "guest-door" | "export" | "publish" | "create" | "host-preparation"
  | "account" | "open" | "deferred" | "operator";

const INVENTORY: Record<string, AccessClass> = {
  // AI — writing/creation gating is slice 6/C territory (design
  // §1.2: published-only writing); chat/write keep today's auth.
  "ai/chat": "deferred",
  "ai/create": "create", // account + one-draft (slice 2)
  "ai/panel-context": "host-preparation",
  "ai/organize-guests": "host-preparation", // W2-08 paste tidy, host manage-gated (merge)
  // Auth entry points are open by design; sessions are account.
  "auth/better/[...all]": "open", // Better Auth staged, flag OFF (404 while off)
  "auth/better/status": "open", // Better Auth staged probe, flag OFF
  "auth/login": "open",
  "auth/logout": "account",
  "auth/me": "open",
  "auth/register": "open",
  "auth/reset": "open",
  "auth/reset-code": "account",
  "auth/sessions": "account",
  "auth/sessions/[id]": "account",
  // Door.
  "checkin": "guest-door",
  "checkin/events": "guest-door",
  "checkin/guests": "guest-door",
  "checkin/manual": "guest-door",
  "checkin/still-outside": "guest-door",
  "checkin/sync": "guest-door",
  "checkin/walkin": "guest-door", // Wave 4 Slice 4: walk-in lane, PIN-gated
  // Demo stays open (host-secret guarded reset, as today).
  "demo/reset": "open",
  // Host event surfaces: preparation allowed on drafts.
  "events": "create", // POST account-to-create + one-draft (slice 2); GET list scoped as before
  "events/[id]": "host-preparation",
  "events/[id]/approvals": "host-preparation",
  "events/[id]/assign": "host-preparation",
  "events/[id]/audit": "host-preparation",
  "events/[id]/cancel": "host-preparation", // slice 3: host-only cancel, calm guest state
  "events/[id]/claim": "account",
  "events/[id]/client-label": "account", // Wave 3 Slice 4: owner session only
  // Team workspaces (premium slice 3): account session + CSRF,
  // TEAM_WORKSPACES flag OFF = 404; membership scopes every query.
  "team/workspaces": "account",
  "team/workspaces/[id]": "account",
  "team/workspaces/[id]/invites": "account",
  "team/workspaces/[id]/invites/[inviteId]": "account",
  "team/workspaces/[id]/members/[accountId]": "account",
  "team/invites/accept": "account",
  "team/events/[eventId]/workspace": "account",
  "events/[id]/wedding-film": "host-preparation", // Wave 4 Slice 2: guest read, host PUT
  "events/[id]/design": "host-preparation", // S3 persistence: manage-gated read, account-based append
  "events/[id]/design/directions": "host-preparation", // S3 step 3: manage-gated propose, writes nothing
  "events/[id]/host-calm": "host-preparation", // Wave 4 Slice 3: freeze/print, manage-gated
  "events/[id]/walkins": "host-preparation", // Wave 4 Slice 4: host walk-in decisions, manage-gated
  "events/[id]/deputy": "host-preparation",
  "events/[id]/duplicate": "create", // a copy is a new draft (slice 2)
  "events/[id]/export": "export",
  "events/[id]/guests": "host-preparation",
  "events/[id]/guests/[guestId]": "host-preparation",
  "events/[id]/guests/bulk": "host-preparation", // W2-06 bulk edit, manage-gated (merge)
  "events/[id]/guests/bulk/undo": "host-preparation", // W2-06 undo; cap asserted inside restoreGuest (merge)
  "events/[id]/host-secret": "host-preparation",
  "events/[id]/door-credential": "host-preparation", // security A: host-only door link
  "events/[id]/host-exchange": "host-preparation", // secret->cookie exchange (close-secB)
  "events/[id]/identity": "host-preparation",
  "events/[id]/keep-apart": "host-preparation",
  "events/[id]/public": "guest-door",
  "events/[id]/publish": "publish",
  // Manual activation (slice 6): owner-account funnel routes.
  "events/[id]/activation/redeem": "publish",
  "events/[id]/activation/request": "account",
  "events/[id]/recover": "open",
  "events/[id]/seating": "host-preparation",
  "events/[id]/seating-rules": "host-preparation",
  "events/[id]/seating-toggle": "host-preparation",
  "events/[id]/sections": "host-preparation", // E11 hall assignment, host manage-gated
  "events/[id]/venue-layout": "host-preparation",
  "events/[id]/version": "open",
  // Guest surfaces.
  "invite/[token]": "guest-door",
  "invite/[token]/change": "guest-door",
  "invite/[token]/confirm": "guest-door",
  "invite/[token]/decline": "guest-door",
  "invite/[token]/hold": "guest-door",
  "invite/[token]/ics": "guest-door",
  "invite/[token]/opened": "guest-door", // HN1 link-opened beacon, token-gated
  "invite/[token]/rejoin": "guest-door",
  "invite/[token]/version": "guest-door",
  "invite/[token]/waitlist": "guest-door", // Wave 4 Slice 4: full-hall waitlist
  "invite/[token]/ask": "guest-door", // Wave 4 Slice 5: guest Q&A, own record only
  "invite/general/[eventId]": "guest-door",
  "invite/general/[eventId]/open": "guest-door",
  "invite/resend": "guest-door",
  // Operator surface (slice 4): Shady alone, step-up + audit.
  "operator/step-up": "operator",
  "operator/passes": "operator",
  "operator/passes/[id]": "operator",
  "operator/ledger": "operator",
  "operator/audit": "operator",
  "operator/search": "operator",
  "operator/overview": "operator", // market slice A: aggregate-only platform counts
  "operator/metrics": "operator", // maturity D: per-instance operational counters, counts only
  "operator/activation-codes": "operator", // slice 6 code issue
  "operator/events/[id]/host-secret-recovery": "operator", // design2: legacy no-proof break-glass
  "operator/erasure": "operator", // market-gaps2 B: erasure queue
  "operator/erasure/[id]": "operator", // market-gaps2 B: review/execute
  "operator/support-access": "operator", // market-gaps2 B: D8 grants
  "operator/support-access/[id]": "operator", // market-gaps2 B: D8 use/revoke
  // Host's own pass history (slice 4): own data only.
  "account/passes": "account",
  // Account data rights (9.10): owner session + password confirm.
  // NOT the "export" class — a privacy export is never gated on
  // publish/entitlement; classing it account keeps that honest.
  "account/data-export": "account",
  "account/erasure": "account",
  // Agent approvals (AGENT_TOOLS flag OFF = 404): owner session +
  // CSRF; tenant = session account, cross-tenant reads not found.
  "agent/approvals": "account",
  "agent/approvals/[taskId]": "account",
  // Agent proposer (AGENT_TOOLS flag OFF = 404): owner session +
  // CSRF; creates pending approvals only, never executes.
  "agent/propose": "account",
  // Agent analytics read (AGENT_TOOLS flag OFF = 404): owner
  // session, counts only; foreign/missing event reads not found.
  "agent/analytics/[eventId]": "account",
  // S5 automation: owner session + CSRF; tenant = session account,
  // drafts/tasks only, nothing is ever sent automatically.
  "automation": "account",
  // Agent checks read (guest quality + readiness, core on by
  // default, 404 while off): owner session, kinds+counts only;
  // foreign/missing event reads not found.
  "agent/checks/[eventId]": "account",
  // Organizer + templates: registered, free (slice A §1.2).
  "organizer/profile": "account",
  "templates": "host-preparation",
  "templates/[id]": "host-preparation",
  // D-OA2 holes, owned by the OpenAPI/access follow-up: vision +
  // venue photo get account+entitlement checks there, not silently.
  // My halls (Wave 3 Slice 3): owned asset = account; starting a
  // night from a hall mints an event, so it carries the create gate.
  "halls": "account",
  "halls/[id]": "account",
  "halls/[id]/conflicts": "account",
  "halls/[id]/events": "create",
  "halls/[id]/photo": "account",
  "halls/[id]/setups": "account",
  "halls/[id]/setups/[setupId]/versions": "account",
  "halls/from-event": "account",
  "venues/[id]/photo": "deferred",
  "venues/vision": "deferred",
  // OpenAPI contract: public by design (D-OA1), placeholders only.
  "openapi.json": "open",
  // Health: public liveness + DB boolean, no data (slice D).
  "health": "open",
};

/** Slice 3: increase/lifecycle routes and the gate each must
 *  import. guest_import asserts inside the guests transaction
 *  (shared leaf), so its route proves the named refusal instead. */
const CAP_ROUTES: Record<string, RegExp> = {
  "events/[id]/guests": /GuestCapError/, // add/import/paste/bulk rows
  "events/[id]/guests/[guestId]": /gateGuestCap/, // approval + restore
  "events/[id]/approvals": /gateGuestCap/, // bulk + single approval
  "events/[id]/duplicate": /GuestCapError/, // copy into a new draft
  "invite/[token]/rejoin": /gateGuestCap/, // declined guest returns
  "events/[id]": /gateRedate/, // re-date rules on PATCH
  "events/[id]/cancel": /cancelEvent/, // cancelled state
};

const API_ROOT = path.join(process.cwd(), "src/app/api");

function routeFiles(dir: string, prefix = ""): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...routeFiles(path.join(dir, entry.name), rel));
    else if (entry.name === "route.ts") out.push(prefix);
  }
  return out;
}

describe("access route inventory", () => {
  it("every API route is declared, and every declaration exists", () => {
    const onDisk = routeFiles(API_ROOT).sort();
    const declared = Object.keys(INVENTORY).sort();
    expect(onDisk).toEqual(declared);
  });

  it("guest-door/export routes import the access gate; publish imports publishEvent", () => {
    for (const [route, cls] of Object.entries(INVENTORY)) {
      const source = fs.readFileSync(path.join(API_ROOT, route, "route.ts"), "utf8");
      if (cls === "guest-door" || cls === "export") {
        expect(source, `${route} must gate via @/features/access`)
          .toMatch(/gateAccess|isAccessBlocked/);
        expect(source).toContain("@/features/access");
      }
      if (cls === "create") {
        expect(source, `${route} must gate via @/features/access`)
          .toMatch(/gateCreateEvent/);
        expect(source).toContain("@/features/access");
      }
      if (cls === "publish") {
        expect(source).toMatch(/publishEvent|redeemActivationCode/);
        expect(source).toContain("@/features/access");
      }
      if (cls === "operator") {
        expect(source, `${route} must gate via requireOperator`)
          .toMatch(/requireOperator/);
        expect(source).toContain("@/features/access");
        // No guest data reachable: operator routes never select
        // from guests or name guest credential fields.
        expect(source, `${route} must not touch guest data`)
          .not.toMatch(/FROM guests|entry_code|door_pin|host_secret/);
      }
    }
  });

  it("every guest-increase / lifecycle route asserts the slice-3 cap policy", () => {
    for (const [route, pattern] of Object.entries(CAP_ROUTES)) {
      const source = fs.readFileSync(path.join(API_ROOT, route, "route.ts"), "utf8");
      expect(source, `${route} must assert the cap policy`).toMatch(pattern);
    }
    // The general-link increase asserts inside the guests feature
    // transaction (shared leaf) — prove that wiring exists.
    const guests = fs.readFileSync(
      path.join(process.cwd(), "src/features/guests/guests.ts"), "utf8",
    );
    expect(guests).toContain("assertGuestCapInTransaction");
    expect(guests).toContain('"general_link"');
    expect(guests).toContain('"guest_import"');
    // Check10 slice B extracted removal/restore into guest-removal.ts
    // (re-exported from guests.ts) — the restore cap assert lives
    // there now; pin it in its real home, not the old file.
    expect(guests).toContain('from "./guest-removal"');
    const removal = fs.readFileSync(
      path.join(process.cwd(), "src/features/guests/guest-removal.ts"), "utf8",
    );
    expect(removal).toContain("assertGuestCapInTransaction");
    expect(removal).toContain('"restore"');
  });
});
