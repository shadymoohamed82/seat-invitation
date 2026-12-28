/**
 * OpenAPI definition helpers (build-time only; scripts/generate-openapi.ts).
 *
 * Every operation in paths-*.ts is declared once here through `op()` so
 * the cross-cutting contract is modelled once, not per route:
 * - the unified { error, code } envelope (ErrorResponse, generated from
 *   the src/lib/error-codes.ts registry — never hand-typed twice);
 * - explicit security on EVERY operation (including `security: []` on
 *   public ones — Redocly `security-defined` is an error in CI);
 * - the 405 wrong-method stub (S-25) and the 429 rate-limit answer
 *   with its Retry-After header, where the route has them.
 *
 * Request-body schemas are the SAME schema objects the routes validate
 * with at runtime (src/lib/shared/api-schemas/*, feature schemas) —
 * dual-instance rule: spec schema = runtime validator, no mixed tree.
 * Response schemas here are documentation-only: no transforms, never
 * runtime-parsed, and deliberately loose (known top-level keys typed,
 * additional properties allowed) where the payload is a rich domain
 * object owned by a feature module.
 */
import { z } from "@/lib/zod";
import { ERROR_CODES } from "@/lib/error-codes";
import type { ZodOpenApiOperationObject } from "zod-openapi";

/** Registry codes + the AI-local codes (design §11: documented as
 * operation-local AI codes, not silently hidden; they are refusal /
 * quota signals on AI routes only and stay out of the UI dictionary
 * registry until the AI stage that owns them folds them in). */
export const AI_LOCAL_CODES = ["R-QUOTA", "R-INJ", "R-MODEL", "TIMEOUT"] as const;

const allCodes = [
  ...Object.keys(ERROR_CODES),
  ...AI_LOCAL_CODES,
] as unknown as [string, ...string[]];

export const errorResponseSchema = z
  .looseObject({
    error: z.string().meta({
      description:
        "English developer-facing text. Never user copy and never matched on by clients — switch on `code`.",
      example: "Validation failed",
    }),
    // Intentional contract widening (2026-12-18, named push):
    // the registry grows as features land and a shipped code is
    // never renamed, so `code` is a string with x-extensible-enum
    // listing known codes; clients must tolerate unknown codes.
    // CI369/CI375 root cause: a closed enum made every new code
    // (NO_DESIGN_HEAD, ALREADY_REPLIED) read as 421 oasdiff
    // breaking errors. This widening flags once vs the previous
    // spec; after it, new codes are non-breaking forever.
    code: z.string().meta({
      description:
        "Stable machine code from the central registry (src/lib/error-codes.ts), plus the AI-local codes R-QUOTA / R-INJ / R-MODEL / TIMEOUT on AI operations. A code is stable forever once shipped; it is never renamed. The registry grows as features land, so clients must tolerate unknown codes (x-extensible-enum) — CI369: adding NO_DESIGN_HEAD read as 416 breaking changes without this declaration.",
      example: "VALIDATION_FAILED",
      // zod-openapi passes x- extensions through to the spec.
      "x-extensible-enum": allCodes,
    } as never),
    deleted: z
      .boolean()
      .optional()
      .meta({ description: "410 tombstones only: the event/guest was deleted." }),
    eventName: z.string().optional(),
    guestName: z.string().optional(),
    // REC-4A (contract 2.1.0, additive): separated-hall check-in
    // refusals (code WRONG_HALL) name which refusal it is, and
    // carry the original entry time when the guest already entered.
    hallDecision: z
      .enum(["wrong-hall", "unassigned", "lane-required"])
      .optional()
      .meta({
        description:
          "WRONG_HALL check-in refusals only: wrong-hall = guide to the other hall; unassigned = host must assign a hall; lane-required = this door device must choose its hall first.",
      }),
    enteredAt: z
      .string()
      .optional()
      .meta({
        description:
          "WRONG_HALL refusals for a guest who already entered: their original entry time (ISO). No name/seat rides along.",
      }),
  })
  .meta({ id: "ErrorResponse" });

/** Loose documented response object: known keys, extras allowed. */
export function payload(
  shape: Record<string, z.ZodType> = {},
): z.ZodType {
  return z.looseObject(shape);
}

export const str = () => z.string();
export const num = () => z.number();
export const bool = () => z.boolean();
export const arr = () => z.array(z.looseObject({}));
export const obj = () => z.looseObject({});

export type SecurityKind =
  | "public"
  | "account"
  | "accountOptional"
  | "event"
  | "eventHostOnly"
  | "guestToken"
  | "door"
  | "doorScan"
  | "doorOrAccount"
  | "visionHost"
  | "photoWrite";

const SECURITY: Record<SecurityKind, Record<string, string[]>[]> = {
  public: [],
  account: [{ AccountSession: [], CsrfToken: [] }],
  accountOptional: [{ AccountSession: [] }, {}],
  // Host secret / deputy secret in ?host=, OR the owning account's
  // session cookie (CSRF header required only for cookie-auth
  // mutations — stated in each operation description).
  event: [{ HostSecretQuery: [] }, { AccountSession: [] }],
  eventHostOnly: [{ HostSecretQuery: [] }, { AccountSession: [] }],
  // The guest token IS the credential and travels in the path. OpenAPI
  // apiKey schemes cannot live in the path (that was the invalid
  // GuestToken scheme in the design draft), so the token is modelled
  // as a required path parameter described as a credential.
  guestToken: [],
  door: [{ DoorCredentialHeader: [] }],
  doorScan: [],
  doorOrAccount: [{ DoorCredentialHeader: [] }, { AccountSession: [] }, {}],
  visionHost: [{ AccountSession: [] }, { HostSecretQuery: [] }],
  photoWrite: [{ AccountSession: [] }, { HostSecretQuery: [] }],
};

const SECURITY_NOTE: Record<SecurityKind, string> = {
  public: "Public: no credential required.",
  account:
    "Signed-in host account only (si_session cookie). Mutations also require the si_csrf cookie value in the x-csrf-token header.",
  accountOptional:
    "Optional account session: anonymous callers get the public/demo view; a signed-in host additionally sees their own data.",
  event:
    "Event host or deputy: per-event secret in ?host= (host secret grants host role, deputy secret grants deputy role), or the owning account's si_session cookie (cookie-auth mutations also need x-csrf-token). The demo event is open in explore mode. A caller with no role for this event gets 403; owning other events grants nothing here.",
  eventHostOnly:
    "Event HOST only (a deputy is refused): per-event host secret in ?host=, or the owning account's si_session cookie (cookie-auth mutations also need x-csrf-token). The demo event is open in explore mode.",
  guestToken:
    "The {token} path parameter IS the guest credential (private invitation link). Treat it as a secret: never log or share it. An unknown token answers 404 INVALID_TOKEN-style errors without revealing whether the event exists.",
  door:
    "Door team: the event's door credential in the x-door-credential header is MANDATORY (PIN or no PIN; the event id is not a credential), or per-entry doorCredential in the body for offline sync. A set door PIN is an additional factor: x-door-pin header on door reads (never a query parameter — URLs land in logs), body pin on door writes. Demo door exempt (public sample data).",
  doorScan:
    "QR guest entry, separate from the door credential: the guest entry code in the body IS the credential. A set door PIN for the scoped event is still required.",
  doorOrAccount:
    "Door credential header, or the owning account session; anonymous callers see the demo only. A scoped ?event= for a real event without either returns an empty list.",
  visionHost:
    "Host-gated (D-OA2): a signed-in account, or the event host via ?eventId=&host=. Anonymous, demo and deputy callers get 403 VISION_HOST_REQUIRED and never spend the shared AI budget.",
  photoWrite:
    "Host-gated (D-OA2): the event host (account session or ?eventId=&host=). Anonymous/demo/other-host callers get 403 VENUE_PHOTO_HOST_REQUIRED. GET on the same path stays public for guest invitations.",
};

const PARAM_DESCRIPTIONS: Record<string, string> = {
  id: "Resource id (event, hall, template or session, per path).",
  guestId: "Guest id within the event.",
  eventId: "Event id.",
  token:
    "Guest invitation token — the credential itself (private link). Placeholder: GUEST_TOKEN.",
  setupId: "Hall setup id.",
};

export interface OpSpec {
  id: string;
  summary: string;
  tag: string;
  security: SecurityKind;
  /** Extra description sentences (auth note is appended automatically). */
  description?: string;
  body?: z.ZodType;
  bodyRequired?: boolean;
  /** Non-JSON request body (multipart upload). */
  bodyContent?: Record<string, { schema: z.ZodType }>;
  /** Additional success statuses (e.g. 202 HOLD_PENDING). */
  alsoSuccess?: { status: number; description: string; response?: z.ZodType }[];
  query?: Record<string, { description: string; required?: boolean; schema?: z.ZodType }>;
  /** Success status (default 200) and documented payload schema. */
  success?: number;
  response?: z.ZodType;
  responseDescription?: string;
  /** Non-JSON success content (SSE, CSV, ICS, photo bytes). */
  content?: Record<string, { schema: z.ZodType; description?: string }>;
  /** Extra documented error statuses beyond the defaults. */
  errors?: number[];
  /** Route has an S-25 wrong-method 405 stub for other verbs. */
  stub405?: boolean;
  /** Route is rate-limited (429 + Retry-After). Default true. */
  rateLimited?: boolean;
  example?: Record<string, unknown>;
}

const ERROR_DESCRIPTIONS: Record<number, string> = {
  400: "Validation failed (VALIDATION_FAILED / INVALID_JSON) or a refused domain rule — see `code`.",
  401: "No valid account session (UNAUTHORIZED).",
  403: "Authenticated but not allowed for this resource/role (FORBIDDEN or a specific code).",
  404: "Not found — or not visible to this caller (existence is private).",
  405: "Wrong method for this path (METHOD_NOT_ALLOWED, unified envelope).",
  409: "Conflict with current state — see `code` (e.g. SEAT_UNAVAILABLE, ACCOUNT_EXISTS).",
  410: "Deleted tombstone (EVENT_DELETED / GUEST_REMOVED) with `deleted: true`.",
  429: "Rate limited (RATE_LIMITED); honour the Retry-After header.",
  500: "Internal error (INTERNAL_ERROR).",
  503: "A required provider key is not configured (NO_KEY).",
};

function errorResponse(status: number) {
  return {
    description: ERROR_DESCRIPTIONS[status] ?? "Error (unified envelope).",
    content: {
      "application/json": {
        schema: errorResponseSchema,
        example: { error: "Validation failed", code: "VALIDATION_FAILED" },
      },
    },
    ...(status === 429
      ? {
          headers: {
            "Retry-After": {
              description: "Seconds to wait before retrying.",
              schema: { type: "string" },
            },
          },
        }
      : {}),
  };
}

export function op(path: string, spec: OpSpec): ZodOpenApiOperationObject {
  const pathParams = [...path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  const responses: Record<string, unknown> = {};
  const success = spec.success ?? 200;
  responses[String(success)] = {
    description: spec.responseDescription ?? "Success.",
    content: spec.content ?? {
      "application/json": {
        schema: spec.response ?? payload(),
        ...(spec.example ? { example: spec.example } : {}),
      },
    },
  };
  for (const extra of spec.alsoSuccess ?? []) {
    responses[String(extra.status)] = {
      description: extra.description,
      content: {
        "application/json": { schema: extra.response ?? payload() },
      },
    };
  }
  const errors = new Set<number>(spec.errors ?? []);
  if (spec.body || spec.bodyContent) errors.add(400);
  if (spec.security === "account" || spec.security === "visionHost") errors.add(401);
  if (spec.security !== "public" && spec.security !== "accountOptional") errors.add(403);
  if (pathParams.length > 0) errors.add(404);
  if (spec.stub405) errors.add(405);
  if (spec.rateLimited !== false) errors.add(429);
  for (const status of [...errors].sort((a, b) => a - b)) {
    if (status !== success) responses[String(status)] = errorResponse(status);
  }
  return {
    operationId: spec.id,
    summary: spec.summary,
    description: [spec.description, SECURITY_NOTE[spec.security]]
      .filter(Boolean)
      .join(" "),
    tags: [spec.tag],
    security: SECURITY[spec.security],
    ...(pathParams.length || spec.query
      ? {
          requestParams: {
            ...(pathParams.length
              ? {
                  path: z.object(
                    Object.fromEntries(
                      pathParams.map((name) => [
                        name,
                        z.string().meta({
                          description: PARAM_DESCRIPTIONS[name] ?? `${name} path parameter.`,
                        }),
                      ]),
                    ),
                  ),
                }
              : {}),
            ...(spec.query
              ? {
                  query: z.object(
                    Object.fromEntries(
                      Object.entries(spec.query).map(([name, q]) => {
                        const schema = (q.schema ?? z.string()).meta({
                          description: q.description,
                        });
                        return [name, q.required ? schema : schema.optional()];
                      }),
                    ),
                  ),
                }
              : {}),
          },
        }
      : {}),
    ...(spec.body || spec.bodyContent
      ? {
          requestBody: {
            required: spec.bodyRequired !== false,
            content: spec.bodyContent ?? {
              "application/json": { schema: spec.body as z.ZodType },
            },
          },
        }
      : {}),
    responses,
  } as ZodOpenApiOperationObject;
}
