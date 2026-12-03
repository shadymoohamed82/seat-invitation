import { NextRequest } from "next/server";
import { z } from "zod";
import { createEventWithHostSecret, listVisibleEvents, publicEvent } from "@/lib/events";
import { createCustomVenue } from "@/lib/venues";
import { hostLink } from "@/lib/host-auth";
import { claimEvent } from "@/lib/host-accounts";
import { requireAccount, resolveAccountSession } from "@/lib/auth-middleware";
import { eventDateSchema, futureEventDateSchema, idSchema, inviteTextSchema, mealOptionSchema, mealOptionsArSchema, nameSchema } from "@/lib/sanitize";
import { checkRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

const tableSpecSchema = z.object({
  label: z.string().min(1).max(16),
  kind: z.enum(["round", "long"]),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  vip: z.boolean(),
  seats: z.number().int().min(1).max(20),
  // v2.5 (A1): dense-hall geometry — compact scale, long-table
  // height, long-table orientation. Validated again server-side.
  scale: z.number().min(0.5).max(1).optional(),
  hPct: z.number().min(5).max(50).optional(),
  orient: z.enum(["v", "h"]).optional(),
});

const themeSchema = z.object({
  bg: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  surface: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  ink: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  muted: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  gold: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  goldDeep: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  burgundy: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
});

/**
 * A custom venue, created WITH the event (v2.3, §4): the host
 * describes the place, the site draws the map, and nothing is saved
 * until the host presses Create on the final form. The layout is
 * validated server-side with checkLayout in createCustomVenue —
 * never trust the client's coordinates — and a failing layout is
 * refused with 400 before any row exists.
 */
const customVenueSchema = z.object({
  name: nameSchema,
  // v2.5 (A1): at most 30 round + 4 long = 34 tables. The old cap
  // (18 = 16 round + 2 long) would refuse the big halls the
  // generator now draws — the route must not be stricter than the
  // geometry it validates.
  layout: z.array(tableSpecSchema).min(1).max(34),
  // A data URL (database photo, v2.3) or a legacy /venues/ path.
  photo: z
    .string()
    .max(400_000)
    .refine(
      (v) => v.startsWith("data:image/") || v.startsWith("/venues/"),
      { message: "That photo could not be read." },
    )
    .nullable()
    .optional(),
  theme: themeSchema,
});

const createSchema = z.object({
  // nameSchema sanitises (strips markup) and requires a real name.
  name: nameSchema,
  // v2.5 (A10): creation refuses a past date server-side too (the
  // form already did — the server must not trust it).
  date: futureEventDateSchema,
  // Exactly one of venueId / customVenue: a built-in (or saved) hall,
  // or a brand-new custom hall created with the event.
  venueId: idSchema.optional(),
  customVenue: customVenueSchema.optional(),
  linkMode: z.enum(["private", "general"]).optional(),
  // v2.8 Wave 2 — control dial at creation (§c.1).
  pickMode: z.enum(["instant", "approval"]).optional(),
  // v2.11 (Phase 3): save the new event to the signed-in host's
  // account at creation (the "save to my account" checkbox). The
  // account is never required — without it, creation works exactly
  // as before, secret-link-first.
  saveToAccount: z.boolean().optional(),
  mealOptions: z.array(mealOptionSchema).min(1).max(8).optional(),
  // Arabic meal names, same order as mealOptions ("" = not set).
  mealOptionsAr: mealOptionsArSchema.optional(),
  // Short welcome text shown on the guest's invitation.
  inviteText: inviteTextSchema.optional(),
  // v2.6 (P1-4): venue-numbers deadline (ISO date-time).
  numbersDeadline: z
    .string()
    .refine((v) => !Number.isNaN(new Date(v).getTime()), {
      message: "That deadline is not a valid date and time.",
    })
    .optional(),
}).refine((v) => !!v.venueId !== !!v.customVenue, {
  message: "Pick a venue — a saved hall, or describe your own.",
});

export async function GET(req: NextRequest) {
  const limited = await checkRateLimit(req, "read", "events");
  if (limited) return limited;
  try {
    // P0-1 (Wave 5): the list is SCOPED, never all events. The rule
    // lives in listVisibleEvents (events.ts): anonymous sees the
    // demo only; a signed-in account sees the demo + its own events.
    // resolveAccountSession — not requireAccount — is the right
    // resolver here: requireAccount answers 401 with no session,
    // but an anonymous caller must still get the demo (200), not an
    // error. A dead session token resolves to null, i.e. anonymous.
    // A host secret (?host=) is deliberately NOT read here: a
    // secret link opens its own event through its own route and
    // must never expand this list.
    const session = await resolveAccountSession(req);
    return json({ events: await listVisibleEvents(session?.account.id ?? null) });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: NextRequest) {
  const limited = await checkRateLimit(req, "import", "events");
  if (limited) return limited;
  const body = await parseBody(req, createSchema);
  if (!body.ok) return body.response;
  // Saving to an account needs the account first (and the CSRF
  // token, since it is a cookie-auth mutation) — checked BEFORE
  // creating anything, so a failed save never leaves an orphan event.
  let saveAccount: { id: string } | null = null;
  if (body.data.saveToAccount) {
    const auth = await requireAccount(req, { mutating: true });
    if (!auth.ok) return auth.response;
    saveAccount = auth.account;
  }
  try {
    let venueId = body.data.venueId;
    if (body.data.customVenue) {
      const venue = await createCustomVenue({
        name: body.data.customVenue.name,
        layout: body.data.customVenue.layout,
        theme: body.data.customVenue.theme,
        photo: body.data.customVenue.photo ?? null,
      });
      venueId = venue.id;
    }
    if (!venueId) return errorResponse("Pick a venue — a saved hall, or describe your own.", 400);
    const { event, hostSecret, recoveryCode } = await createEventWithHostSecret({
      name: body.data.name,
      date: body.data.date,
      venueId,
      linkMode: body.data.linkMode,
      pickMode: body.data.pickMode,
      mealOptions: body.data.mealOptions,
      mealOptionsAr: body.data.mealOptionsAr,
      inviteText: body.data.inviteText,
      numbersDeadline: body.data.numbersDeadline ?? null,
    });
    // v2.11: the event was just created, so its owner is NULL and
    // the claim always wins — but the outcome is still checked,
    // because a silent failure here would strand the event outside
    // the account the host asked for.
    let claimed = false;
    if (saveAccount) {
      const result = await claimEvent(event.id, saveAccount.id);
      claimed = result.outcome === "claimed" || result.outcome === "already_mine";
      if (!claimed) {
        return errorResponse("The event was created but could not be saved to your account — it is still yours through the host link below.", 500, "INTERNAL_ERROR");
      }
    }
    // The host secret is returned ONCE, with the event. The host must
    // save the link now — only its hash is stored (see host-auth.ts).
    // v2.6 (P0-1): the recovery code rides with it, also shown once —
    // it is the host's way back in when the link is lost.
    return json(
      { event: publicEvent(event), hostSecret, recoveryCode, hostLink: hostLink(req.nextUrl.origin, event.id, hostSecret), claimed },
      201,
    );
  } catch (err) {
    return handleError(err);
  }
}
