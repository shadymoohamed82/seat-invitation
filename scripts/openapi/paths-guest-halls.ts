/** Guest invitation, organizer/templates, halls and venues operations. */
import { z } from "@/lib/zod";
import type { ZodOpenApiPathsObject } from "zod-openapi";
import { op, payload, str, num, bool, arr, obj } from "./helpers";
import {
  generalRegisterBodySchema,
  guestAskBodySchema,
  inviteChangeBodySchema,
  inviteConfirmBodySchema,
  inviteHoldBodySchema,
  inviteResendBodySchema,
} from "@/lib/shared/api-schemas/invite";
import {
  templateCreateBodySchema,
  templateRenameBodySchema,
} from "@/lib/shared/api-schemas/templates";
import {
  createHallSchema,
  hallEventBodySchema,
  hallFromEventBodySchema,
  hallLayoutSchema,
  hallSetupBodySchema,
  patchHallSchema,
} from "@/lib/shared/api-schemas/halls";
import { visionBodySchema } from "@/lib/shared/api-schemas/venues";
import { organizerProfileInputSchema } from "@/lib/shared/organizer-profile-schema";

const guest = obj();
const hall = obj();
const T = "/api/invite/{token}";

export const guestHallPaths: ZodOpenApiPathsObject = {
  [T]: {
    get: op(T, {
      id: "getInvite", tag: "Guest invitation", security: "guestToken", errors: [410],
      summary: "The guest's invitation payload",
      description: "Invitation, hall twin, own seat/meal state and entry card data for this guest only. A removed guest or deleted event answers the 410 tombstone.",
      response: payload({ guest, event: obj(), venue: obj().nullable(), tables: arr(), seats: arr() }),
    }),
  },
  [`${T}/version`]: {
    get: op(`${T}/version`, {
      id: "getInviteVersion", tag: "Guest invitation", security: "guestToken",
      summary: "Invite change fingerprint for polling",
      response: payload({ version: str(), guestStatus: str() }),
    }),
  },
  [`${T}/hold`]: {
    post: op(`${T}/hold`, {
      id: "holdSeat", tag: "Guest invitation", security: "guestToken", stub405: true, errors: [409],
      summary: "Hold a seat for 5 minutes while confirming",
      description: "Atomic hold: exactly one guest wins a contested seat. In approval pick-mode the answer can be 202 HOLD_PENDING (success-with-waiting, not an error). The fresh invite payload rides along so the client need not re-fetch.",
      body: inviteHoldBodySchema,
      alsoSuccess: [{ status: 202, description: "HOLD_PENDING — success-with-waiting in approval pick-mode; the host must approve before the seat is held.", response: payload({ code: str(), invite: obj() }) }],
      response: payload({ held: bool(), invite: obj() }),
    }),
    delete: op(`${T}/hold`, {
      id: "releaseHold", tag: "Guest invitation", security: "guestToken", stub405: true,
      summary: "Release the guest's seat hold",
      body: inviteHoldBodySchema, bodyRequired: false,
      response: payload({ released: bool() }),
    }),
  },
  [`${T}/confirm`]: {
    post: op(`${T}/confirm`, {
      id: "confirmInvite", tag: "Guest invitation", security: "guestToken", stub405: true, errors: [409, 410],
      summary: "Confirm attendance (seat + meal) atomically",
      description: "Confirm+book is one atomic step; assigned seats stay locked. Meal choice is made at confirmation when the event offers meals.",
      body: inviteConfirmBodySchema,
      response: payload({ guest, invite: obj() }),
    }),
  },
  [`${T}/change`]: {
    post: op(`${T}/change`, {
      id: "changeInvite", tag: "Guest invitation", security: "guestToken", stub405: true, errors: [409],
      summary: "Change seat and/or meal before the deadline",
      description: "After the numbers deadline the service refuses with FROZEN and a reason pointing at the host.",
      body: inviteChangeBodySchema,
      response: payload({ guest, invite: obj() }),
    }),
  },
  [`${T}/decline`]: {
    post: op(`${T}/decline`, {
      id: "declineInvite", tag: "Guest invitation", security: "guestToken", stub405: true,
      summary: "'Can't make it' — decline the invitation",
      response: payload({ declined: bool() }),
    }),
  },
  [`${T}/rejoin`]: {
    post: op(`${T}/rejoin`, {
      id: "rejoinInvite", tag: "Guest invitation", security: "guestToken", stub405: true,
      summary: "Undo a decline and rejoin as invited",
      response: payload({ guest }),
    }),
  },
  [`${T}/ics`]: {
    get: op(`${T}/ics`, {
      id: "inviteCalendarFile", tag: "Guest invitation", security: "guestToken",
      summary: "Add-to-calendar .ics file for this guest",
      content: {
        "text/calendar": {
          schema: z.string().meta({ description: "iCalendar (RFC 5545) event file." }),
        },
      },
    }),
  },
  [`${T}/ask`]: {
    post: op(`${T}/ask`, {
      id: "guestAsk", tag: "Guest invitation", security: "guestToken", stub405: true,
      summary: "Ask about your invitation (guest Q&A, own record only)",
      description: "Answers from the guest's OWN record only: chips and classified questions answer deterministically at zero model calls; refusals (other guests, host-private, write requests, injection) are HTTP 200 answers, never an oracle. Only an unmatched free-text question may spend one model call, after the daily cap and budget guard. An unapproved general-link guest gets approval-status only. Q&A never writes and never messages the host.",
      body: guestAskBodySchema,
      response: payload({ answer: str(), known: bool(), source: str() }),
    }),
  },
  [`${T}/waitlist`]: {
    post: op(`${T}/waitlist`, {
      id: "guestWaitlist", tag: "Guest invitation", security: "guestToken", stub405: true,
      summary: "Join the waitlist when the hall is full",
      description: "The guest asks to wait instead of hitting a dead end. The host sees them in the exception inbox and messages them personally if a seat frees — nothing is ever sent automatically. Idempotent.",
      response: payload({ waitlistAt: str() }),
    }),
  },
  [`${T}/opened`]: {
    post: op(`${T}/opened`, {
      id: "inviteOpenedBeacon", tag: "Guest invitation", security: "guestToken", stub405: true,
      summary: "Link-opened beacon (host send-queue signal)",
      description: "The invite page pings once per mount so the host sees 'link opened' (never 'read') in the send queue; server-throttled. Sample guests and unknown tokens record nothing. This endpoint sends nothing, ever.",
      response: payload({ opened: bool() }),
    }),
  },
  "/api/invite/general/{eventId}": {
    post: op("/api/invite/general/{eventId}", {
      id: "generalLinkRegister", tag: "Guest invitation", security: "public", stub405: true, errors: [409, 410],
      summary: "Register through the event's one general link",
      description: "The general link asks the guest's name; depending on the event's setting the guest is approved instantly or waits for host approval. Subject to the seat cap and the host's close switch. The response carries the guest's own private token.",
      body: generalRegisterBodySchema, success: 201,
      response: payload({ guest, token: str() }),
    }),
  },
  "/api/invite/general/{eventId}/open": {
    post: op("/api/invite/general/{eventId}/open", {
      id: "generalLinkOpen", tag: "Guest invitation", security: "public", stub405: true,
      summary: "General-link open beacon (host open-count signal)",
      description: "Called once when the general-link page loads. Host-only honest 'link opened' signal; nothing is sent to anyone.",
      response: payload({ opens: num() }),
    }),
  },
  "/api/invite/resend": {
    post: op("/api/invite/resend", {
      id: "resendInviteLink", tag: "Guest invitation", security: "public", stub405: true,
      summary: "'Resend my link' — guest-initiated link recovery",
      description: "Two proofs, two answers — exactly one shape per call. Name + entry code (a secret): 200 { invitePath, guestName }, the link returned on screen to the guest who proved the code; a non-match is the same 404 either way. Name + phone within one event (identifiers, not secrets): always the neutral 200 { requestReceived: true } — match, no-match and cross-event are identical, the link and guest name are never returned, and a match only records the request for the host, who resends the link themselves. Nothing is sent automatically, ever.",
      body: inviteResendBodySchema,
      response: payload({ invitePath: str().optional(), guestName: str().optional(), requestReceived: bool().optional() }),
    }),
  },
  "/api/organizer/profile": {
    get: op("/api/organizer/profile", {
      id: "getOrganizerProfile", tag: "Organizer", security: "account", stub405: true,
      summary: "The signed-in host's organizer profile",
      description: "{ profile: null } when no row exists yet — the reader falls back to built-in defaults.",
      response: payload({ profile: obj().nullable() }),
    }),
    put: op("/api/organizer/profile", {
      id: "putOrganizerProfile", tag: "Organizer", security: "account", stub405: true,
      summary: "Create or update the organizer profile",
      description: "Stable organizer identity + branding defaults; profile changes apply live to events without overrides.",
      body: organizerProfileInputSchema,
      response: payload({ profile: obj() }),
    }),
  },
  "/api/templates": {
    get: op("/api/templates", {
      id: "listTemplates", tag: "Templates", security: "accountOptional",
      summary: "The caller's template library",
      description: "The signed-in account's own templates, plus (with ?eventId= and host access to that event) templates saved from that event. ?builtins=1 adds the read-only starter templates.",
      query: {
        eventId: { description: "Event whose saved templates to include (needs host access)." },
        builtins: { description: "Set to 1 to include read-only starter templates." },
      },
      response: payload({ templates: arr(), builtins: arr() }),
    }),
    post: op("/api/templates", {
      id: "createTemplate", tag: "Templates", security: "event",
      summary: "Save an event as a reusable template",
      body: templateCreateBodySchema, success: 201,
      response: payload({ template: obj() }),
    }),
  },
  "/api/templates/{id}": {
    get: op("/api/templates/{id}", {
      id: "getTemplate", tag: "Templates", security: "accountOptional", stub405: true,
      summary: "One template with its full snapshot",
      description: "404 when the template is not visible to the caller — existence is private. ?eventId= proves host access for event-saved templates.",
      query: { eventId: { description: "Event proving host access (optional)." } },
      response: payload({ template: obj() }),
    }),
    patch: op("/api/templates/{id}", {
      id: "renameTemplate", tag: "Templates", security: "accountOptional", stub405: true,
      summary: "Rename a template",
      body: templateRenameBodySchema,
      response: payload({ template: obj() }),
    }),
    delete: op("/api/templates/{id}", {
      id: "deleteTemplate", tag: "Templates", security: "accountOptional", stub405: true,
      summary: "Delete a template",
      query: { eventId: { description: "Event proving host access (optional)." } },
      response: payload({ deleted: bool() }),
    }),
  },
  "/api/halls": {
    get: op("/api/halls", {
      id: "listHalls", tag: "Halls", security: "account",
      summary: "My halls (photo, capacity, setups, past nights)",
      description: "Account-only: a hall is an owned asset; the list is always the caller's own, never another host's halls.",
      response: payload({ halls: arr() }),
    }),
    post: op("/api/halls", {
      id: "createHall", tag: "Halls", security: "account",
      summary: "Create a hall with its first setup",
      body: createHallSchema, success: 201,
      response: payload({ hall }),
    }),
  },
  "/api/halls/{id}": {
    get: op("/api/halls/{id}", {
      id: "getHall", tag: "Halls", security: "account",
      summary: "One hall (owner-scoped)",
      description: "Another account's hall answers the same 404 as a missing id — existence is private.",
      response: payload({ hall }),
    }),
    patch: op("/api/halls/{id}", {
      id: "patchHall", tag: "Halls", security: "account",
      summary: "Edit hall name/city/photo/defaults/archive",
      description: "Layout edits append a setup version instead (see setups), so past nights keep the layout they pinned.",
      body: patchHallSchema,
      response: payload({ hall }),
    }),
  },
  "/api/halls/{id}/photo": {
    get: op("/api/halls/{id}/photo", {
      id: "getHallPhoto", tag: "Halls", security: "account",
      summary: "The hall's hero photo bytes (owner-only)",
      description: "Served by hash reference (?v= version hash, immutable caching). Owner-only: a hall card is private host data, unlike a guest invitation banner.",
      query: { v: { description: "Photo version hash for immutable caching." } },
      content: {
        "image/jpeg": { schema: z.string().meta({ format: "binary", description: "Photo bytes (jpeg/png/webp per stored type)." }) },
        "image/png": { schema: z.string().meta({ format: "binary" }) },
        "image/webp": { schema: z.string().meta({ format: "binary" }) },
      },
    }),
  },
  "/api/halls/{id}/conflicts": {
    get: op("/api/halls/{id}/conflicts", {
      id: "hallConflicts", tag: "Halls", security: "account",
      summary: "Same-day nights in this hall (warn, never block)",
      query: { date: { description: "Date to check (YYYY-MM-DD).", required: true } },
      response: payload({ conflicts: arr() }),
    }),
  },
  "/api/halls/{id}/events": {
    post: op("/api/halls/{id}/events", {
      id: "createEventFromHall", tag: "Halls", security: "account", success: 201,
      summary: "One-tap client night: start an event from a saved hall + setup",
      description: "The event pins the setup version it resolved; same-day conflicts return as warnings and creation still succeeds. Idempotent replay returns the same event.",
      body: hallEventBodySchema,
      response: payload({ event: obj(), warnings: arr(), replayed: bool() }),
    }),
  },
  "/api/halls/{id}/setups": {
    post: op("/api/halls/{id}/setups", {
      id: "createHallSetup", tag: "Halls", security: "account", success: 201,
      summary: "Add a named setup to a hall",
      body: hallSetupBodySchema,
      response: payload({ setup: obj() }),
    }),
  },
  "/api/halls/{id}/setups/{setupId}/versions": {
    post: op("/api/halls/{id}/setups/{setupId}/versions", {
      id: "appendSetupVersion", tag: "Halls", security: "account", success: 201,
      summary: "Edit a setup by appending a new version",
      description: "Events already created keep the version they pinned — this route can never move a booked guest, by construction.",
      body: hallLayoutSchema,
      response: payload({ version: obj() }),
    }),
  },
  "/api/halls/from-event": {
    post: op("/api/halls/from-event", {
      id: "saveHallFromEvent", tag: "Halls", security: "account", success: 201,
      summary: "Save an event's hall as my hall",
      description: "Needs BOTH the account (the asset's owner) and host access to the source event (?host=); the demo can never be saved.",
      body: hallFromEventBodySchema,
      response: payload({ hall }),
    }),
  },
  "/api/venues/vision": {
    post: op("/api/venues/vision", {
      id: "visionSuggestLayout", tag: "Venues", security: "visionHost", stub405: true, errors: [503],
      summary: "Suggest a hall layout from a photo (Vision)",
      description: "Returns a SUGGESTED layout (tables + features + per-table confidence + what the photo could not show); nothing is saved — the host confirms on the review screen. Without a provider key this answers 503 NO_KEY naming the exact credential needed. Vision output is never faked.",
      body: visionBodySchema,
      response: payload({ suggestion: obj() }),
    }),
  },
  "/api/venues/{id}/photo": {
    get: op("/api/venues/{id}/photo", {
      id: "getVenuePhoto", tag: "Venues", security: "public", rateLimited: false,
      summary: "Venue photo bytes for guest invitations",
      description: "Public asset: the photo is shown on guest invitations. ?v= is the version hash; immutable caching with ETag/304.",
      query: { v: { description: "Photo version hash for immutable caching." } },
      content: {
        "image/jpeg": { schema: z.string().meta({ format: "binary", description: "Photo bytes (jpeg/png/webp per stored type)." }) },
        "image/png": { schema: z.string().meta({ format: "binary" }) },
        "image/webp": { schema: z.string().meta({ format: "binary" }) },
      },
    }),
    post: op("/api/venues/{id}/photo", {
      id: "uploadVenuePhoto", tag: "Venues", security: "photoWrite", success: 201,
      summary: "Upload the venue photo (multipart)",
      description: "Type allow-list (JPEG/PNG/WebP), 2 MB cap enforced server-side, bytes sniffed against the declared type and EXIF-stripped before storage. A shared/built-in hall is copy-on-write cloned for the caller's event; the response carries the write target's venueId.",
      bodyContent: {
        "multipart/form-data": {
          schema: z.object({
            photo: z.string().meta({ format: "binary", description: "JPEG/PNG/WebP image, at most 2 MB." }),
          }),
        },
      },
      response: payload({ photo: str().nullable(), venueId: str() }),
    }),
    delete: op("/api/venues/{id}/photo", {
      id: "deleteVenuePhoto", tag: "Venues", security: "photoWrite",
      summary: "Remove the venue photo",
      response: payload({ photo: z.null(), venueId: str() }),
    }),
  },
  "/api/health": {
    get: op("/api/health", {
      id: "getHealth", tag: "API contract", security: "public",
      summary: "Liveness and database reachability",
      description: "200 { status: \"ok\", db: true } when the database answers a bounded SELECT 1; 503 { status: \"degraded\", db: false } when it does not (no error text is ever returned). `commit` is the short deployed head, present only when the platform reports a well-formed SHA. No counts or env values. Responses are Cache-Control: no-store; rate-limited on the read preset (120/min per identity, in-memory so it still limits during a database outage).",
      response: payload({ status: str(), db: bool(), commit: str().optional() }),
      alsoSuccess: [{
        status: 503,
        description: "Database unreachable or probe timed out: { status: \"degraded\", db: false }, commit when known. Not the unified error envelope — this is a health state, not a request error.",
        response: payload({ status: str(), db: bool(), commit: str().optional() }),
      }],
      example: { status: "ok", db: true },
    }),
  },
  "/api/openapi.json": {
    get: op("/api/openapi.json", {
      id: "getOpenApiDocument", tag: "API contract", security: "public", rateLimited: false,
      summary: "This OpenAPI 3.1 document",
      description: "The committed docs/openapi.json, served as application/json with Cache-Control and ETag. The human-readable reference is at /docs (read-only, Try-it off).",
      response: payload({ openapi: str(), info: obj(), paths: obj() }),
    }),
  },
};
