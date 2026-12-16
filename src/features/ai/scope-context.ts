/**
 * AI scope + writing-context leaf (feature-boundaries row 7; was
 * section 5 of the ai index god module). Check11 slice B: organizer
 * identity no longer arrives through the legacy shims — the app
 * composition layer (writing-branch) injects the organizer feature's
 * resolvers, so this feature imports no other feature at all (R3).
 */
import type { NextRequest } from "next/server";
import { authorizeEvent } from "@/lib/auth-middleware";
import { getDb, row } from "@/lib/db";
import { formatEventDate, formatEventTime } from "@/lib/i18n-core";
import type { EffectiveOrganizerIdentity } from "@/lib/shared/organizer-identity-resolution";
import type { PublicOrganizerProfile } from "@/lib/shared/organizer-profile";
import {
  AiError,
  scopeHashFor,
  type AiLanguage,
  type AiScope,
} from "@/lib/ai-types";
import { detectInjection } from "@/lib/ai-strip";

// ---------------------------------------------------------------------------
// (5) AiScope resolution, writing context, telemetry, budget guard
// ---------------------------------------------------------------------------

/**
 * AiScope resolution, writing context, telemetry, budget guard
 * (brief §9b/§9c, §6, §4c).
 *
 * Isolation rules, all enforced here:
 * - Scope is a required, non-nullable first argument — a missing
 *   scope fails closed (403 AI_SCOPE_MISSING, no model call).
 * - `body.eventId` is the AUTHORIZATION TARGET only, never the scope.
 * - Named columns only — no star-selects in AI code (T0.2). Never the
 *   unscoped event list (T0.3). Never a whole Event row passed to a
 *   prompt (publicEvent() strips ONLY doorPin).
 * - NEVER in context: any guest row, any other event, any other
 *   organizer's brand/templates, any secret/hash/PIN/token/code,
 *   deleted-event/guest tombstones.
 * - A `templateId` is resolved only through ownership; any second
 *   event id anywhere in the body is ignored (T0.4).
 */

export type ScopeResult =
  | { ok: true; scope: AiScope }
  | { ok: false; response: Response };

/** Resolve the scope for a write request. `eventId` may be null for
 * the creation preview (no event row yet — see types.ts). */
export async function resolveAiScope(
  req: NextRequest,
  eventId: string | null,
  accountIdHint: string | null,
): Promise<ScopeResult> {
  if (!eventId) {
    // Preview scope: no DB read at all, no tenant data. Rate-limited
    // per identity by the route, like every other scope.
    return {
      ok: true,
      scope: {
        kind: "preview",
        eventId: null,
        accountId: accountIdHint,
        via: "preview",
        scopeHash: scopeHashFor("preview", accountIdHint ?? "anonymous"),
      },
    };
  }
  const auth = await authorizeEvent(req, eventId, "ai", { mutating: true });
  if (!auth.ok) return { ok: false, response: auth.response };
  const caller = auth.caller;
  if (caller.via === "demo") {
    return {
      ok: true,
      scope: {
        kind: "demo",
        eventId,
        accountId: null,
        via: "demo",
        scopeHash: scopeHashFor("demo", eventId),
      },
    };
  }
  return {
    ok: true,
    scope: {
      kind: "event",
      eventId,
      accountId: caller.accountId,
      via: caller.via === "account" ? "account" : "secret",
      scopeHash: scopeHashFor("event", eventId),
    },
  };
}

/** The one scope-missing failure: 403, zero model calls, zero rows read. */
export function aiScopeMissingResponse(): Response {
  return Response.json(
    { error: "AI scope is missing — open the dashboard from your management link and try again.", code: "AI_SCOPE_MISSING" },
    { status: 403 },
  );
}

export interface EventContextRow {
  id: string;
  name: string;
  date: string;
  venueId: string | null;
  linkMode: string;
  mealOptions: string[];
  mealOptionsAr: string[];
  inviteText: string | null;
  customQuestions: string[];
  status: string | null;
  eventType: string | null;
}

export interface WritingContext {
  eventName: string;
  dateText: string | null;
  timeText: string | null;
  date: Date | null;
  year: number | null;
  monthNameEn: string | null;
  venueName: string | null;
  venueCity: string | null;
  mealOptions: string[];
  mealOptionsAr: string[];
  inviteText: string | null;
  customQuestions: string[];
  organizerName: string | null;
  accent: string | null;
  /** Facts line for the sheet (already-filled, read-only). */
  factsLine: string;
  /** True when the event has no usable name/date (R-EMPTY). */
  empty: boolean;
  /** True when an injection-shaped string was found in the event's
   * own stored fields (invite_text / custom_questions) — R-INJ. */
  injected: boolean;
  /** Door mode ("qr" | "name-list") — the `note` kind explains it. */
  doorMode: "qr" | "name-list" | null;
}

/**
 * Build the writing context for a resolved scope. Named columns only;
 * the query below is the exact allow-list (brief §9c). The preview
 * scope never reaches here — its facts come from the request body.
 */
/**
 * The organizer-identity reads buildWritingContext needs, injected
 * by app composition (the one layer allowed to import the organizer
 * and ai feature indexes together). Types are the shared contracts;
 * the values are the organizer feature's own resolvers.
 */
export interface WritingIdentityResolvers {
  resolveEffectiveIdentityForEvent: (
    eventId: string,
  ) => Promise<EffectiveOrganizerIdentity | null>;
  resolveOrganizerProfileForEvent: (
    eventId: string,
  ) => Promise<PublicOrganizerProfile | null>;
}

export async function buildWritingContext(
  scope: AiScope,
  language: AiLanguage,
  identity: WritingIdentityResolvers,
): Promise<WritingContext> {
  if (scope.kind === "preview" || !scope.eventId) {
    throw new AiError("BAD_RESPONSE", "Preview drafting has no event context — write it yourself.");
  }
  const db = await getDb();
  const r = row<Record<string, unknown>>(
    await db
      .prepare(
        `SELECT id, name, date, venue_id, link_mode, meal_options, meal_options_ar,
                invite_text, theme_override, custom_questions, status, event_type, door_mode
         FROM events WHERE id = ?`,
      )
      .get(scope.eventId),
  );
  if (!r) {
    throw new AiError("BAD_RESPONSE", "That event could not be found — write it yourself.");
  }
  const parseJsonStrings = (v: unknown): string[] => {
    if (typeof v !== "string") return [];
    try {
      const parsed: unknown = JSON.parse(v);
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  };
  const eventName = String(r.name ?? "");
  const dateRaw = String(r.date ?? "");
  const date = dateRaw && !Number.isNaN(new Date(dateRaw).getTime()) ? new Date(dateRaw) : null;
  const venueId = (r.venue_id as string | null) ?? null;
  let venueName: string | null = null;
  let venueCity: string | null = null;
  if (venueId) {
    const v = row<Record<string, unknown>>(
      await db
        .prepare(`SELECT id, name, city, tagline, theme FROM venues WHERE id = ?`)
        .get(venueId),
    );
    if (v) {
      venueName = (v.name as string | null) ?? null;
      venueCity = (v.city as string | null) ?? null;
    }
  }
  const mealOptions = parseJsonStrings(r.meal_options);
  const mealOptionsAr = parseJsonStrings(r.meal_options_ar);
  const customQuestions = parseJsonStrings(r.custom_questions);
  const inviteText = (r.invite_text as string | null) ?? null;

  // Brand context (precedence: event override > organizer default >
  // venue theme > built-in). Display names + accent colour ONLY —
  // never logo bytes, contact details, or account id.
  let organizerName: string | null = null;
  let accent: string | null = null;
  try {
    const identityForEvent = await identity.resolveEffectiveIdentityForEvent(scope.eventId);
    if (identityForEvent) {
      organizerName =
        (language === "ar"
          ? (identityForEvent.displayNameAr ?? identityForEvent.organizationNameAr)
          : (identityForEvent.displayName ?? identityForEvent.organizationName)) ?? null;
      accent = identityForEvent.accent ?? null;
    } else {
      const profile = await identity.resolveOrganizerProfileForEvent(scope.eventId);
      if (profile) {
        organizerName =
          (language === "ar"
            ? (profile.displayNameAr ?? profile.organizationNameAr)
            : (profile.displayName ?? profile.organizationName)) ?? null;
      }
    }
  } catch {
    // Brand context is decoration — a resolver failure must never
    // block drafting.
    organizerName = null;
    accent = null;
  }

  const dateText = date ? formatEventDate(date, language) : null;
  const timeText = date ? formatEventTime(date, language) : null;
  const factsLine = [eventName || "—", dateText ?? "—", timeText ?? "—", venueName ?? "—"]
    .filter(Boolean)
    .join(" · ");
  return {
    eventName,
    dateText,
    timeText,
    date,
    year: date ? date.getFullYear() : null,
    monthNameEn: date
      ? date.toLocaleDateString("en-US", { month: "long" })
      : null,
    venueName,
    venueCity,
    mealOptions,
    mealOptionsAr,
    inviteText,
    customQuestions,
    organizerName,
    accent,
    factsLine,
    empty: !eventName.trim() || !date,
    // Injection in stored fields is treated as data; the output
    // validator strips it, and the route refuses with R-INJ.
    injected: detectInjection(inviteText) || customQuestions.some((q) => detectInjection(q)),
    doorMode: r.door_mode === "name-list" ? "name-list" : "qr",
  };
}

/** Template ownership (brief §9b step 5): a template snapshot is
 * used only when the caller owns it. Returns the snapshot's invite
 * text as tone reference, or null. Secret/demo callers own no
 * template — a templateId from them is refused upstream (R-1X). */
export async function ownedTemplateInviteText(
  templateId: string,
  accountId: string,
): Promise<string | null> {
  const db = await getDb();
  const r = row<Record<string, unknown>>(
    await db
      .prepare(`SELECT snapshot_json FROM event_templates WHERE id = ? AND owner_account_id = ?`)
      .get(templateId, accountId),
  );
  if (!r || typeof r.snapshot_json !== "string") return null;
  try {
    const snap = JSON.parse(r.snapshot_json) as Record<string, unknown>;
    return typeof snap.inviteText === "string" ? snap.inviteText : null;
  } catch {
    return null;
  }
}
