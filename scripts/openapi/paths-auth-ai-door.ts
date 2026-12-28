/** Auth, AI assistant and door/check-in operations. */
import { z } from "@/lib/zod";
import type { ZodOpenApiPathsObject } from "zod-openapi";
import { op, payload, str, num, bool, arr, obj } from "./helpers";
import {
  loginBodySchema,
  registerBodySchema,
  resetPasswordBodySchema,
} from "@/lib/shared/api-schemas/auth";
import {
  checkinBodySchema,
  checkinSyncBodySchema,
  checkinWalkinBodySchema,
  manualCheckinBodySchema,
} from "@/lib/shared/api-schemas/checkin";
import { organizeGuestsBodySchema } from "@/lib/shared/api-schemas/ai";
import { aiChatBodySchema, aiCreateBodySchema } from "@/features/ai";

const account = obj();

export const authAiDoorPaths: ZodOpenApiPathsObject = {
  "/api/auth/register": {
    post: op("/api/auth/register", {
      id: "registerAccount", tag: "Auth", security: "public", stub405: true,
      summary: "Create a host account",
      description: "The account is the organizer front door: every event lives in it. The response carries the reset code ONCE (no-email password bridge); only its hash is stored. A session is created at once and the session + CSRF cookies are set; if that session write fails the response still carries account + resetCode with sessionFailed:true and no cookies, so the code is never lost — sign in with the chosen password.",
      body: registerBodySchema, success: 201, errors: [409],
      response: payload({ account, resetCode: str(), sessionFailed: bool().optional() }),
      example: { account: { id: "acc_123", email: "HOST_EMAIL" }, resetCode: "RESET_CODE_SHOWN_ONCE" },
    }),
  },
  "/api/auth/login": {
    post: op("/api/auth/login", {
      id: "loginAccount", tag: "Auth", security: "public", stub405: true,
      summary: "Sign in with email and password",
      description: "Sets the si_session (httpOnly) and si_csrf cookies. Rate-limited per IP and per email hash.",
      body: loginBodySchema, errors: [401],
      response: payload({ account }),
    }),
  },
  "/api/auth/logout": {
    post: op("/api/auth/logout", {
      id: "logoutAccount", tag: "Auth", security: "account", stub405: true,
      summary: "Revoke this session and clear its cookies",
      description: "Other devices stay signed in; sign-out-everywhere is the sessions list.",
      response: payload({ ok: bool() }),
    }),
  },
  "/api/auth/me": {
    get: op("/api/auth/me", {
      id: "getCurrentAccount", tag: "Auth", security: "accountOptional",
      summary: "Who is signed in, if anyone",
      description: "Never 401s: anonymous callers get { signedIn: false }.",
      response: payload({ signedIn: bool(), account: account.optional(), events: arr().optional() }),
      example: { signedIn: false },
    }),
  },
  "/api/auth/reset": {
    post: op("/api/auth/reset", {
      id: "resetPassword", tag: "Auth", security: "public", stub405: true,
      summary: "Reset a password with the one-time reset code",
      description: "The code was shown once at registration (or minted fresh); using it clears it (single-use) and revokes every session.",
      body: resetPasswordBodySchema, errors: [401],
      response: payload({ reset: bool() }),
    }),
  },
  "/api/auth/reset-code": {
    post: op("/api/auth/reset-code", {
      id: "mintResetCode", tag: "Auth", security: "account", stub405: true,
      summary: "Mint a fresh reset code",
      description: "The new code is returned ONCE and the old one stops working.",
      response: payload({ resetCode: str() }),
    }),
  },
  "/api/auth/sessions": {
    get: op("/api/auth/sessions", {
      id: "listSessions", tag: "Auth", security: "account",
      summary: "List the signed-in host's sessions",
      response: payload({ sessions: arr() }),
    }),
  },
  "/api/auth/sessions/{id}": {
    delete: op("/api/auth/sessions/{id}", {
      id: "revokeSession", tag: "Auth", security: "account", stub405: true,
      summary: "Revoke one session",
      description: "A session belonging to another account — or already gone — answers 404 without saying which.",
      response: payload({ ok: bool() }),
    }),
  },
  "/api/ai/chat": {
    post: op("/api/ai/chat", {
      id: "aiChat", tag: "AI assistant", security: "event", stub405: true,
      summary: "Assistant panel stream (writing + event-creation proposal)",
      description: "Streams typed SSE frames (progress / text-delta / done / refusal / error). Content refusals stream as frames on HTTP 200; auth failures are 403, missing provider key is 503 NO_KEY, quota is 429 R-QUOTA with Retry-After. The chat route never writes: event creation happens only via POST /api/ai/create. No scope hash, secret, token or code appears in any frame. Scope is derived server-side, never from the body.",
      body: aiChatBodySchema, errors: [503],
      content: {
        "text/event-stream": {
          schema: z.string().meta({
            description: "SSE frames: progress, text-delta, done, refusal, error (JSON per frame).",
          }),
        },
      },
    }),
  },
  "/api/ai/create": {
    post: op("/api/ai/create", {
      id: "aiCreateEvent", tag: "AI assistant", security: "account",
      summary: "Confirm an AI event-creation proposal (the one gold tap)",
      description: "Signed-in host only. The proposal is fully re-validated server-side; the idempotency key must be server-minted for this account and a replay returns the same event with HTTP 200 instead of creating a second one. The response never carries the host secret, host link or recovery code.",
      body: aiCreateBodySchema, success: 201,
      response: payload({ eventId: str(), eventName: str(), claimed: bool() }),
    }),
  },
  "/api/ai/organize-guests": {
    post: op("/api/ai/organize-guests", {
      id: "aiOrganizeGuests", tag: "AI assistant", security: "event", stub405: true,
      summary: "Tidy uncertain pasted guest rows with the model",
      description: "Called only when the host taps 'tidy the uncertain rows'; the deterministic parser already built the review card in the browser. Phone numbers never go to the model. Refusals/quota answer with AI-local codes (R-INJ / R-QUOTA / R-MODEL).",
      body: organizeGuestsBodySchema, errors: [503],
      response: payload({ suggestions: arr() }),
    }),
  },
  "/api/ai/panel-context": {
    get: op("/api/ai/panel-context", {
      id: "aiPanelContext", tag: "AI assistant", security: "accountOptional",
      summary: "Assistant panel visibility and scope facts",
      description: "Always HTTP 200 so it leaks nothing: a caller who may not see the assistant gets { visible: false } with no reason. Pass ?eventId= for event scope.",
      query: { eventId: { description: "Event to scope the panel to (optional)." } },
      rateLimited: false,
      response: payload({ visible: bool(), scopeKind: str().optional(), eventId: str().nullable().optional(), capabilities: obj() }),
      example: { visible: false, capabilities: {} },
    }),
  },
  "/api/checkin": {
    post: op("/api/checkin", {
      id: "doorCheckin", tag: "Door", security: "doorScan", stub405: true,
      summary: "Check a guest in by entry code (QR scan)",
      description: "Idempotent: a second scan shows the original entry time and never double-counts. Unapproved general-link guests are refused as waiting-for-approval; seatless events admit an invited guest on a valid code without prior confirmation.",
      body: checkinBodySchema, errors: [409, 410],
      response: payload({ guest: obj(), alreadyCheckedIn: bool() }),
    }),
  },
  "/api/checkin/manual": {
    post: op("/api/checkin/manual", {
      id: "doorManualCheckin", tag: "Door", security: "door", stub405: true,
      summary: "Manual check-in by guest id (phone died at the door)",
      description: "Same idempotent semantics as a scan, including host-confirmed manual entries recorded with their own method.",
      body: manualCheckinBodySchema, errors: [409, 410],
      response: payload({ guest: obj(), alreadyCheckedIn: bool() }),
    }),
  },
  "/api/checkin/sync": {
    post: op("/api/checkin/sync", {
      id: "doorSyncCheckins", tag: "Door", security: "door", stub405: true,
      summary: "Sync the door team's offline outbox",
      description: "Batch-applies offline scans; each entry is accepted or rejected with its reason, never silently dropped.",
      body: checkinSyncBodySchema,
      response: payload({ accepted: arr(), rejected: arr() }),
    }),
  },
  "/api/checkin/walkin": {
    post: op("/api/checkin/walkin", {
      id: "doorWalkin", tag: "Door", security: "door", stub405: true,
      summary: "Record a walk-in at the door (not on the list)",
      description: "Name + party size. The host's walkinPolicy decides: host-decides records them pending for the exception inbox (counted nowhere), door-admits admits and counts immediately (never overfilling a full seated hall), closed refuses plainly and records nothing. The operation id makes an offline replay idempotent; the PIN rides in the body like the sync outbox.",
      body: checkinWalkinBodySchema, errors: [409],
      response: payload({ outcome: str(), guestId: str(), guestName: str(), partySize: num() }),
    }),
  },
  "/api/checkin/events": {
    get: op("/api/checkin/events", {
      id: "doorListEvents", tag: "Door", security: "doorOrAccount",
      summary: "Events a bare door page offers to pick from",
      description: "Anonymous callers see the demo only; a signed-in host sees the demo plus their own events. ?event= returns that event only with its door credential or the owner session — the event id alone returns an empty list.",
      query: { event: { description: "Event id to narrow the picker to (optional)." } },
      response: payload({ events: arr() }),
    }),
  },
  "/api/checkin/guests": {
    get: op("/api/checkin/guests", {
      id: "doorGuestLookup", tag: "Door", security: "door",
      summary: "Door guest lookup for one event",
      description: "Read-only, event-scoped, door-credential mandatory (PIN additional when set). ?q= searches by name; ?guestId= fetches one guest's door detail.",
      query: {
        event: { description: "Event id.", required: true },
        pin: { description: "Door PIN when the event has one. Placeholder: DOOR_PIN." },
        q: { description: "Name search text (optional)." },
        guestId: { description: "Single guest detail (optional)." },
      },
      response: payload({ eventId: str(), guests: arr() }),
    }),
  },
  "/api/checkin/still-outside": {
    get: op("/api/checkin/still-outside", {
      id: "doorStillOutside", tag: "Door", security: "door",
      summary: "Who is still outside (name, table, status)",
      query: {
        event: { description: "Event id.", required: true },
        pin: { description: "Door PIN when the event has one. Placeholder: DOOR_PIN." },
      },
      response: payload({ eventName: str(), guests: arr() }),
    }),
  },
};
