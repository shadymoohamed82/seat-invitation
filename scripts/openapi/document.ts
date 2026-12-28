/**
 * The OpenAPI 3.1.2 document definition (build-time only).
 * Generated to docs/openapi.json by scripts/generate-openapi.ts,
 * served at GET /api/openapi.json, rendered read-only at /docs.
 *
 * Scope (D-OA3, updated for the route surface at base b638e7ed —
 * 80 route files, not the 56 of the design round): every client-facing
 * route the app, guests and door team use. Excluded, each with its
 * reason in EXCLUDED_ROUTES below: the internal demo-reset cron, the
 * dead AI write route (zero UI callers), and the entitlement/operator
 * internals (operator surface, account passes, activation, publish) —
 * access-control internals are not a public client contract while the
 * lock is OFF, and guests/door must never see price/lock surfaces.
 * The route-coverage test (tests/openapi.test.ts) fails on any route
 * that is neither documented nor excluded with a reason.
 *
 * Typechecking: scripts/openapi/* is excluded from the main tsconfig
 * (zod-openapi's types over 92 operations blow tsc's heap when combined
 * with the whole app — measured OOM at 2-3 GB, base tree passes in
 * ~30 s) and checked instead under tsconfig.openapi.json, which the
 * CI openapi job runs. The test file imports only exclusions.json and
 * shells out to the generator, so the main tsc never pulls this in.
 */
import { createDocument, type ZodOpenApiObject } from "zod-openapi";
import { authAiDoorPaths } from "./paths-auth-ai-door";
import { eventPaths } from "./paths-events";
import { guestHallPaths } from "./paths-guest-halls";
import { errorResponseSchema } from "./helpers";
import exclusions from "./exclusions.json";

export const EXCLUDED_ROUTES = exclusions;

export function buildDocument() {
  // Typed as ZodOpenApiObject up front: letting createDocument infer
  // the 92-operation literal makes tsc blow its heap (measured OOM).
  const doc: ZodOpenApiObject = {
    // zod-openapi 5.1.1 types lag the spec (only 3.1.0/3.1.1); the
    // document is stamped 3.1.2 after generation below.
    openapi: "3.1.1",
    info: {
      title: "Seat Invitation API",
      version: "2.1.0",
      description: [
        "The invitation that seats itself: every guest picks their seat in seconds,",
        "the host watches the hall fill live, and the door team checks guests in by QR —",
        "in English and Arabic, with no spreadsheets.",
        "",
        "This is the first-party API behind the web app, the guest invitation links and",
        "the door view. There is no URL versioning in v1; the contract version is",
        "info.version (SemVer: patch = docs only, minor = additive, major = breaking).",
        "",
        "Errors always use the unified envelope { error, code }: `code` is stable forever",
        "and is what clients switch on; `error` is English developer text, never user copy.",
        "410 tombstones add deleted: true. 429 carries Retry-After. HOLD_PENDING is a 202",
        "success-with-waiting, not an error. AI refusals stream as frames on HTTP 200.",
        "",
        "Credentials are bearer-equivalent and several travel in URLs (?host=, guest",
        "tokens): treat every example value here as a placeholder (HOST_SECRET,",
        "GUEST_TOKEN, DOOR_PIN) and never log or share a real one. Nothing in this API",
        "sends messages automatically — hosts send their own links.",
      ].join("\n"),
      license: { name: "Proprietary — all rights reserved" },
      // info.contact deliberately omitted: no address is invented here.
    },
    servers: [
      { url: "https://seat-invitation.vercel.app", description: "Production" },
      { url: "http://localhost:3000", description: "Local development" },
    ],
    tags: [
      { name: "Auth", description: "Host accounts and sessions." },
      { name: "Events", description: "Event lifecycle and host settings." },
      { name: "Guests", description: "Guest list, approvals and export." },
      { name: "Seating", description: "Seat assignment, rules and hall layout." },
      { name: "Guest invitation", description: "The guest's own invitation link journey." },
      { name: "Door", description: "Door-team check-in (QR, manual, offline sync)." },
      { name: "Halls", description: "The hall owner's saved halls and setups." },
      { name: "Venues", description: "Venue photo and Vision layout suggestion." },
      { name: "Templates", description: "Reusable event templates." },
      { name: "Organizer", description: "Stable organizer identity and branding." },
      { name: "AI assistant", description: "Host assistant: writing drafts and event creation. Drafts only — the host approves and sends; nothing is sent automatically." },
      { name: "API contract", description: "This document." },
    ],
    paths: {
      ...authAiDoorPaths,
      ...eventPaths,
      ...guestHallPaths,
    },
    components: {
      schemas: { ErrorResponse: errorResponseSchema },
      securitySchemes: {
        HostSecretQuery: {
          type: "apiKey",
          in: "query",
          name: "host",
          description:
            "Per-event capability secret in ?host=. The host secret grants the host role; the deputy secret (same parameter) grants the deputy role. Bearer-equivalent: the dashboard URL itself is a credential. Placeholder: HOST_SECRET.",
        },
        AccountSession: {
          type: "apiKey",
          in: "cookie",
          name: "si_session",
          description:
            "Signed-in host account session cookie (httpOnly). Owning other events grants nothing on an event this account does not own (tenant isolation).",
        },
        CsrfToken: {
          type: "apiKey",
          in: "header",
          name: "x-csrf-token",
          description:
            "Double-submit CSRF token: the si_csrf cookie value, required on mutations whose only credential is the session cookie. Secret/deputy/demo callers never need it.",
        },
        DoorPinHeader: {
          type: "apiKey",
          in: "header",
          name: "x-door-pin",
          description:
            "The event's shared door-team PIN (4-8 digits, per event), an additional factor when set. Header only on door reads — never a query parameter (URLs land in logs); door writes carry it in the body. Placeholder: DOOR_PIN.",
        },
        DoorCredentialHeader: {
          type: "apiKey",
          in: "header",
          name: "x-door-credential",
          description:
            "The event's 256-bit door credential (host-issued door link, hash at rest, rotatable/revocable). Mandatory on door APIs for real events; never a query parameter. Placeholder: DOOR_CREDENTIAL.",
        },
      },
    },
  };
  const generated = createDocument(doc);
  generated.openapi = "3.1.2";
  return generated;
}
