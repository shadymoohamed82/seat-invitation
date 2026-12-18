/** Events + guests operations (host surface). */
import { z } from "@/lib/zod";
import type { ZodOpenApiPathsObject } from "zod-openapi";
import { op, payload, str, num, bool, arr, obj } from "./helpers";
import {
  approvalBulkBodySchema,
  approvalDecideBodySchema,
  assignSeatBodySchema,
  sectionAssignBodySchema,
  cancelEventBodySchema,
  claimEventBodySchema,
  clientLabelBodySchema,
  deputyBodySchema,
  duplicateEventBodySchema,
  eventSettingsBodySchema,
  hostCalmBodySchema,
  walkinDecisionBodySchema,
  weddingFilmBodySchema,
  designAppendBodySchema,
  designDirectionsBodySchema,
  keepApartBodySchema,
  recoverEventBodySchema,
  provisionHostSecretBodySchema,
  regenerateHostSecretBodySchema,
  seatSwapBodySchema,
  seatingRuleBodySchema,
  seatingToggleBodySchema,
  unassignSeatBodySchema,
  venueLayoutBodySchema,
  venueSelectBodySchema,
} from "@/lib/shared/api-schemas/events";
import {
  guestActionBodySchema,
  guestBulkBodySchema,
  guestBulkUndoBodySchema,
  guestImportBodySchema,
} from "@/lib/shared/api-schemas/guests";
import { createSchema } from "@/lib/shared/event-create-schema";
import { eventIdentityOverrideInputSchema } from "@/features/organizer";

const event = obj();
const guest = obj();
const E = "/api/events/{id}";

export const eventPaths: ZodOpenApiPathsObject = {
  "/api/events": {
    get: op("/api/events", {
      id: "listEvents", tag: "Events", security: "accountOptional",
      summary: "List events visible to the caller",
      description: "Scoped, never all events: anonymous callers see the demo only; a signed-in account sees the demo plus its own events. A host secret never expands this list.",
      response: payload({ events: arr() }),
    }),
    post: op("/api/events", {
      id: "createEvent", tag: "Events", security: "accountOptional",
      summary: "Create an event",
      description: "Hall, meals and seating are optional by data (no venue = no hall; empty meal options = no meals); event type is a preset label the host may change. Saving to an account needs the account session + CSRF; anonymous creation returns the host secret link once.",
      body: createSchema, success: 201,
      response: payload({ event, hostSecret: str(), hostLink: str() }),
    }),
  },
  [E]: {
    get: op(E, {
      id: "getEvent", tag: "Events", security: "accountOptional", errors: [410],
      summary: "Event payload (tiered: public view or full dashboard)",
      description: "Without a host/deputy role the answer is the small public payload; with ?host= (host/deputy secret) or the owning account session it is the full dashboard payload (guests, tables, seats, stats). Deleted events answer the 410 tombstone.",
      response: payload({ event, venue: obj().nullable(), tables: arr(), guests: arr(), stats: obj() }),
    }),
    patch: op(E, {
      id: "updateEventSettings", tag: "Events", security: "event",
      summary: "Update event settings",
      body: eventSettingsBodySchema,
      response: payload({ event, dateChanged: bool(), doorModeChanged: bool(), affectedGuests: num() }),
    }),
    delete: op(E, {
      id: "deleteEvent", tag: "Events", security: "eventHostOnly",
      summary: "Delete the event",
      description: "Host only — a deputy cannot delete the event. Guests holding links get the 410 tombstone afterwards.",
      response: payload({ ok: bool() }),
    }),
  },
  [`${E}/public`]: {
    get: op(`${E}/public`, {
      id: "getPublicEvent", tag: "Events", security: "public",
      summary: "Public event + venue payload",
      response: payload({ event, venue: obj().nullable() }),
    }),
  },
  [`${E}/version`]: {
    get: op(`${E}/version`, {
      id: "getEventVersion", tag: "Events", security: "public",
      summary: "Tiny change fingerprint for polling",
      description: "Clients poll this every 3s and only re-fetch the full payload when the version changes.",
      response: payload({ version: str() }),
      example: { version: "v123" },
    }),
  },
  [`${E}/guests`]: {
    post: op(`${E}/guests`, {
      id: "importGuests", tag: "Guests", security: "event", stub405: true,
      summary: "Import / save the guest list",
      description: "Free-text or spreadsheet rows parsed client-side, reviewed by the host, saved here. Duplicates are skipped and reported, never silently merged.",
      body: guestImportBodySchema, success: 201,
      response: payload({ guests: arr(), saved: num(), skipped: arr() }),
    }),
  },
  [`${E}/guests/{guestId}`]: {
    patch: op(`${E}/guests/{guestId}`, {
      id: "guestAction", tag: "Guests", security: "event", stub405: true,
      summary: "One guest action (approve, remove, restore, revoke link, set phone, …)",
      body: guestActionBodySchema,
      response: payload({ guest }),
    }),
  },
  [`${E}/guests/bulk`]: {
    post: op(`${E}/guests/bulk`, {
      id: "guestBulkEdit", tag: "Guests", security: "event", stub405: true,
      summary: "Bulk guest edit (set group, set meal, or remove)",
      description: "One request for the host's explicit selection; the edit is audit-recorded so it can be undone.",
      body: guestBulkBodySchema,
      response: payload({ updated: num(), affected: arr() }),
    }),
  },
  [`${E}/guests/bulk/undo`]: {
    post: op(`${E}/guests/bulk/undo`, {
      id: "guestBulkUndo", tag: "Guests", security: "event", stub405: true,
      summary: "Undo one bulk guest edit from its audit record",
      description: "The client sends only the audit id; previous values come from the server-side record, never from the client.",
      body: guestBulkUndoBodySchema, errors: [409],
      response: payload({ updated: num(), affected: arr() }),
    }),
  },
  [`${E}/approvals`]: {
    get: op(`${E}/approvals`, {
      id: "listApprovals", tag: "Guests", security: "event",
      summary: "The approval queue (general-link guests + seat-pick requests)",
      response: payload({ pickMode: str(), approvalExpectation: str(), pending: arr() }),
    }),
    post: op(`${E}/approvals`, {
      id: "decideApproval", tag: "Guests", security: "event",
      summary: "Decide one approval, or a bulk of them",
      description: "Accepts the single {requestId, approve} shape or the additive bulk shape; the bulk result names the counts.",
      body: z.union([approvalDecideBodySchema, approvalBulkBodySchema]),
      response: payload({ ok: bool(), decided: num() }),
    }),
  },
  [`${E}/assign`]: {
    post: op(`${E}/assign`, {
      id: "assignSeat", tag: "Seating", security: "event", stub405: true,
      summary: "Assign a guest to a seat (host-assigned, locked)",
      body: assignSeatBodySchema, errors: [409],
      response: payload({ assigned: bool() }),
    }),
    delete: op(`${E}/assign`, {
      id: "unassignSeat", tag: "Seating", security: "event", stub405: true,
      summary: "Unassign a guest's seat",
      body: unassignSeatBodySchema,
      response: payload({ unassigned: bool() }),
    }),
  },
  [`${E}/seating`]: {
    get: op(`${E}/seating`, {
      id: "seatingSuggestions", tag: "Seating", security: "event",
      summary: "One-click seating suggestions",
      response: payload({ suggestions: arr() }),
    }),
    post: op(`${E}/seating`, {
      id: "swapSeats", tag: "Seating", security: "event",
      summary: "Swap two guests' seats",
      body: seatSwapBodySchema, errors: [409],
      response: payload({ swapped: bool() }),
    }),
  },
  [`${E}/seating-rules`]: {
    get: op(`${E}/seating-rules`, {
      id: "listSeatingRules", tag: "Seating", security: "event",
      summary: "List seating rules with live warnings",
      response: payload({ rules: arr(), warnings: arr() }),
    }),
    post: op(`${E}/seating-rules`, {
      id: "createSeatingRule", tag: "Seating", security: "event",
      summary: "Add a seating rule",
      body: seatingRuleBodySchema, success: 201,
      response: payload({ rule: obj(), warnings: arr() }),
    }),
    delete: op(`${E}/seating-rules`, {
      id: "deleteSeatingRule", tag: "Seating", security: "event",
      summary: "Remove a seating rule",
      query: { ruleId: { description: "Rule id to remove.", required: true } },
      response: payload({ removed: bool(), warnings: arr() }),
    }),
  },
  [`${E}/keep-apart`]: {
    get: op(`${E}/keep-apart`, {
      id: "listKeepApart", tag: "Seating", security: "event",
      summary: "List keep-apart pairs",
      response: payload({ rules: arr() }),
    }),
    post: op(`${E}/keep-apart`, {
      id: "createKeepApart", tag: "Seating", security: "event",
      summary: "Add a keep-apart pair",
      body: keepApartBodySchema, success: 201,
      response: payload({ rule: obj() }),
    }),
    delete: op(`${E}/keep-apart`, {
      id: "deleteKeepApart", tag: "Seating", security: "event",
      summary: "Remove a keep-apart pair",
      query: { ruleId: { description: "Rule id to remove.", required: true } },
      response: payload({ removed: bool() }),
    }),
  },
  [`${E}/seating-toggle`]: {
    post: op(`${E}/seating-toggle`, {
      id: "toggleSeating", tag: "Seating", security: "event",
      summary: "Turn seating on or off for the event",
      description: "Seating requires a hall; turning it off unseats guests and names them in the response.",
      body: seatingToggleBodySchema,
      response: payload({ event, seating: bool(), changed: bool(), unseated: arr() }),
    }),
  },
  [`${E}/sections`]: {
    post: op(`${E}/sections`, {
      id: "assignHallSection", tag: "Seating", security: "event", stub405: true,
      summary: "Place a guest or table in a separated hall (E11)",
      description: "Men/women separated halls: exactly one of guestId/tableId, sectionId men, women or null (unassign). Moving a guest releases their seats in the other hall.",
      body: sectionAssignBodySchema,
      response: payload({ assigned: bool(), sectionId: str() }),
    }),
  },
  [`${E}/venue-layout`]: {
    patch: op(`${E}/venue-layout`, {
      id: "editVenueLayout", tag: "Seating", security: "event", stub405: true,
      summary: "Save custom-venue map edits",
      description: "Editing a map that already has bookings needs confirmLocked: true (the host saw the warning); booked guests keep seats where the new hall still has them.",
      body: venueLayoutBodySchema,
      response: payload({ event, moved: arr(), locked: bool() }),
    }),
    post: op(`${E}/venue-layout`, {
      id: "changeEventVenue", tag: "Seating", security: "event", stub405: true,
      summary: "Change the event's venue",
      body: venueSelectBodySchema,
      response: payload({ event, moved: arr() }),
    }),
  },
  [`${E}/duplicate`]: {
    post: op(`${E}/duplicate`, {
      id: "duplicateEvent", tag: "Events", security: "event", stub405: true,
      summary: "Duplicate an event",
      description: "The body carries the NEW name and date (both required — a copy never goes live with the old ones) and whether the guest list comes along (names only; never bookings, tokens, codes or secrets — the copy gets fresh secrets).",
      body: duplicateEventBodySchema, success: 201,
      response: payload({ event, hostSecret: str(), hostLink: str() }),
    }),
  },
  [`${E}/cancel`]: {
    post: op(`${E}/cancel`, {
      id: "cancelEvent", tag: "Events", security: "eventHostOnly", stub405: true,
      summary: "Cancel the event",
      description: "Host-only, like delete: a deputy cannot cancel the night. Idempotent; an optional host reason is audit-only and never shown to guests.",
      body: cancelEventBodySchema,
      response: payload({ cancelled: bool(), alreadyCancelled: bool() }),
    }),
  },
  [`${E}/claim`]: {
    post: op(`${E}/claim`, {
      id: "claimEvent", tag: "Events", security: "account", stub405: true,
      summary: "Claim an event into the signed-in host's account",
      description: "Proof first: the host proves the secret link OR the recovery code for this event. Claiming never retires the per-event secret link.",
      body: claimEventBodySchema, errors: [409],
      response: payload({ claimed: bool(), alreadyOwned: bool() }),
    }),
  },
  [`${E}/recover`]: {
    post: op(`${E}/recover`, {
      id: "recoverEvent", tag: "Events", security: "public", stub405: true,
      summary: "Recover a lost host link with the recovery code",
      description: "A valid recovery code provisions a FRESH host secret (the old link dies, exactly like a regenerate). A wrong code is 403 with no hint about which half was wrong.",
      body: recoverEventBodySchema,
      response: payload({ hostSecret: str(), hostLink: str() }),
    }),
  },
  [`${E}/host-secret`]: {
    post: op(`${E}/host-secret`, {
      id: "provisionHostSecret", tag: "Events", security: "eventHostOnly", stub405: true,
      summary: "Provision a host secret for an event that has none",
      description: "Proof of ownership required: the owning account session, or the legacy recovery code in the body (demo explore excepted). Knowing the event id proves nothing. A legacy event with no proof left is recovered only through the operator break-glass surface (not part of this public contract). The raw secret is returned ONCE — only its hash is stored. Concurrent provisions: exactly one wins (CAS), losers get 409.",
      body: provisionHostSecretBodySchema,
      response: payload({ hostSecret: str(), hostLink: str() }),
    }),
    put: op(`${E}/host-secret`, {
      id: "regenerateHostSecret", tag: "Events", security: "eventHostOnly", stub405: true,
      summary: "Regenerate the host secret (old link dies)",
      description: "Concurrent regenerations: exactly one wins (CAS on the current hash), losers rejected 403/409 — never handed a dead secret.",
      body: regenerateHostSecretBodySchema,
      response: payload({ hostSecret: str(), hostLink: str() }),
    }),
  },
  [`${E}/door-credential`]: {
    post: op(`${E}/door-credential`, {
      id: "rotateDoorCredential", tag: "Events", security: "eventHostOnly", stub405: true,
      summary: "Create or rotate the door credential (old door link dies)",
      description: "Host only (a deputy is refused). Returns the raw credential and door link ONCE — only the hash is stored; the credential travels in the link fragment, never the query.",
      response: payload({ doorCredential: str(), doorLink: str() }),
    }),
    delete: op(`${E}/door-credential`, {
      id: "revokeDoorCredential", tag: "Events", security: "eventHostOnly",
      summary: "Revoke the door credential (door fail-closed)",
      description: "Host only. After revoke, every door API refuses the old credential until a new door link is created.",
      response: payload({ revoked: bool() }),
    }),
  },
  [`${E}/deputy`]: {
    get: op(`${E}/deputy`, {
      id: "getDeputy", tag: "Events", security: "eventHostOnly",
      summary: "Current deputy (name only, never the secret)",
      response: payload({ deputy: obj().nullable() }),
    }),
    post: op(`${E}/deputy`, {
      id: "nameDeputy", tag: "Events", security: "eventHostOnly",
      summary: "Name the event's one deputy",
      description: "Host only, never the deputy's own: a deputy cannot name or revoke a deputy. The deputy secret is returned ONCE. A deputy cannot delete the event, name a deputy, regenerate the secret, use recovery, read the audit, or change the door PIN.",
      body: deputyBodySchema, success: 201,
      response: payload({ deputyName: str(), deputySecret: str() }),
    }),
    delete: op(`${E}/deputy`, {
      id: "revokeDeputy", tag: "Events", security: "eventHostOnly",
      summary: "Revoke the deputy",
      response: payload({ revoked: bool() }),
    }),
  },
  [`${E}/audit`]: {
    get: op(`${E}/audit`, {
      id: "listEventAudit", tag: "Events", security: "eventHostOnly",
      summary: "Host-visible audit history, newest first",
      response: payload({ audit: arr() }),
    }),
  },
  [`${E}/export`]: {
    get: op(`${E}/export`, {
      id: "exportGuestsCsv", tag: "Guests", security: "event",
      summary: "Guest list / attendance export (CSV)",
      description: "Name, party size, status, phone, group, meal, seats, note, entry code, check-in time. Host-gated: the file carries entry codes.",
      content: {
        "text/csv": {
          schema: z.string().meta({ description: "CSV with header row; UTF-8 with BOM for Excel." }),
        },
      },
    }),
  },
  [`${E}/identity`]: {
    get: op(`${E}/identity`, {
      id: "getEventIdentity", tag: "Events", security: "event", stub405: true,
      summary: "Per-event organizer-identity override state",
      response: payload({ isDemo: bool(), claimed: bool(), profile: obj().nullable(), overrides: obj().nullable() }),
    }),
    put: op(`${E}/identity`, {
      id: "putEventIdentity", tag: "Events", security: "event", stub405: true,
      summary: "Set per-event identity overrides",
      description: "Precedence: event override > organizer default > venue theme > built-in.",
      body: eventIdentityOverrideInputSchema,
      response: payload({ overrides: obj(), effective: obj() }),
    }),
  },
  [`${E}/client-label`]: {
    put: op(`${E}/client-label`, {
      id: "putClientLabel", tag: "Events", security: "account", stub405: true,
      summary: "Set or clear the owner's private client label",
      description: "Account session only; empty/null clears. The label is private host data, never shown to guests.",
      body: clientLabelBodySchema,
      response: payload({ label: str().nullable() }),
    }),
  },
  [`${E}/host-calm`]: {
    get: op(`${E}/host-calm`, {
      id: "getHostCalm", tag: "Events", security: "event",
      summary: "Catering freeze + last print-run state",
      description: "Host-only (manage gate). Snapshots are computed server-side from the database; nothing here sends anything to anyone, ever.",
      response: payload({ freeze: obj().nullable(), lastPrint: obj().nullable() }),
    }),
    post: op(`${E}/host-calm`, {
      id: "hostCalmAction", tag: "Events", security: "event",
      summary: "Freeze/unfreeze catering numbers, or record a print-pack run",
      description: "The client sends only the action; the frozen snapshot and print-pack version are computed server-side. A frozen catering sheet is never auto-sent — the host shares it themselves.",
      body: hostCalmBodySchema,
      response: payload({ freeze: obj().nullable(), lastPrint: obj().nullable() }),
    }),
  },
  [`${E}/walkins`]: {
    post: op(`${E}/walkins`, {
      id: "walkinDecision", tag: "Events", security: "event",
      summary: "Admit or decline a pending walk-in (exception inbox)",
      description: "Manage-gated and idempotent. Admit counts the walk-in arrived and expected; decline keeps the honest record, counted nowhere.",
      body: walkinDecisionBodySchema,
      response: payload({ outcome: str(), guestId: str(), guestName: str(), partySize: num() }),
    }),
  },
  [`${E}/design`]: {
    get: op(`${E}/design`, {
      id: "getEventDesign", tag: "Events", security: "event",
      summary: "Invitation design revision history (manage-gated)",
      description: "Metadata for every append-only design revision plus the head revision's document. An event with no revisions answers an empty history and keeps reading its film as today.",
      response: payload({ revisions: arr(), head: obj().nullable() }),
    }),
    post: op(`${E}/design`, {
      id: "appendEventDesign", tag: "Events", security: "event", stub405: true,
      summary: "Append an invitation design revision",
      description: "Account-based: the owning account or a team role that may manage. A human document, or a design direction by pattern id behind its hash-bound confirm (proposal rebuilt server-side). Idempotency keys replay; reuse with different content conflicts.",
      body: designAppendBodySchema,
      response: payload({ revision: obj(), replayed: bool() }),
    }),
  },
  [`${E}/design/directions`]: {
    post: op(`${E}/design/directions`, {
      id: "proposeDesignDirections", tag: "Events", security: "event", stub405: true,
      summary: "Three design directions from the host's taste words",
      description: "Manage-gated, writes nothing. The taste sentence is read once by a deterministic parser (no model) and never stored. Answers exactly three distinct directions, each with a confirm hash bound to the current head revision; applying one is the design append behind that hash. 409 until a first design version exists.",
      body: designDirectionsBodySchema,
      response: payload({ headRevision: num(), directions: arr() }),
    }),
  },
  [`${E}/wedding-film`]: {
    get: op(`${E}/wedding-film`, {
      id: "getWeddingFilm", tag: "Events", security: "public",
      summary: "The couple's wedding film + current phase (guest read)",
      description: "On the one link (and private links): the film only when the host enabled it, plus the phase the link is in right now, plus ceremony (the guest-safe feed of what the couple added) and design (the confirmed theme/shape identity, no pattern id). Film + design resolve through the head design revision with the live film as content/switches and total fallback to the film alone. A disabled film answers { film: null } to guests; the host reads their draft back with manage access. showInCeremony=false hides feed and design from guests. No guest data, no seats, no price or lock — ever.",
      response: payload({ film: obj().nullable(), phase: str().nullable(), ceremony: obj().nullable(), design: obj().nullable() }),
    }),
    put: op(`${E}/wedding-film`, {
      id: "putWeddingFilm", tag: "Events", security: "event", stub405: true,
      summary: "Save the wedding film (host-managed)",
      description: "Manage gate. Photos capped at 7 and EXIF-stripped server-side; music is a bundled royalty-free track id only. Everything is optional — nothing is forced on the couple.",
      body: weddingFilmBodySchema,
      response: payload({ film: obj() }),
    }),
  },
};
