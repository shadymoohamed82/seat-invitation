import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { saveGuests } from "@/features/guests";
import { cleanText, nameSchema, sanitizeText } from "@/lib/sanitize";
import { getEvent } from "@/features/events";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { authorizeEvent } from "@/lib/auth-middleware";
import { GuestCapError } from "@/lib/shared/guest-cap";

// Rows arrive raw (the host may have pasted anything). Each row is
// validated on its own: valid rows save, invalid rows are reported back
// as `skipped` with a reason — never silently dropped, never half-saved.
const importSchema = z.object({
  rows: z
    .array(
      z.object({
        name: z.string().max(500),
        partySize: z.number().int().min(1).max(20),
        group: z.string().max(80).nullable().optional(),
        // v2.5 (A13): the phone rides with the row now.
        phone: z.string().max(20).nullable().optional(),
        // W2-08: meal hint from the review card; validated below
        // against the event's own options, never trusted as-is.
        meal: z.string().max(60).nullable().optional(),
      }),
    )
    .min(1)
    .max(2000),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `guests:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, importSchema);
  if (!body.ok) return body.response;
  // Importing guests is a host action: no valid host secret, no import.
  const auth = await authorizeEvent(req, id, "manage", { mutating: true, forbiddenMessage: "Importing guests needs the host link — open the dashboard from your host link and try again." });
  if (!auth.ok) return auth.response;
  try {
    const event = await getEvent(id);
    if (!event) return errorResponse("Event not found", 404);
    const valid: { name: string; partySize: number; group: string | null; phone: string | null; meal: string | null }[] = [];
    const skipped: { name: string; reason: string }[] = [];
    for (const row of body.data.rows) {
      const parsed = nameSchema.safeParse(row.name);
      if (!parsed.success) {
        // v2.5.1 (5c): the skipped reason used to say "empty or
        // unreadable" for EVERY failure — including a name that is
        // simply over the 120-character limit. Report the real
        // reason: too long, or empty/unreadable.
        const tooLong = cleanText(row.name).length > 120;
        skipped.push({
          name: row.name.slice(0, 80),
          reason: tooLong
            ? "Name is too long — at most 120 characters"
            : "The name is empty or unreadable after removing markup — fix it on the review screen.",
        });
        continue;
      }
      valid.push({
        name: parsed.data,
        partySize: row.partySize,
        group: row.group ? sanitizeText(row.group, 80) : null,
        phone: row.phone ? sanitizeText(row.phone, 20) : null,
        meal: row.meal && event.mealOptions.includes(row.meal) ? row.meal : null,
      });
    }
    const guests = valid.length > 0 ? await saveGuests(id, valid) : [];
    return json({ guests, saved: guests.length, skipped }, 201);
  } catch (err) {
    // Access slice 3: draft-cap / cancelled / consumed refusals
    // are named 403s; the import transaction already rolled back.
    if (err instanceof GuestCapError) return errorResponse(err.message, 403, err.code);
    return handleError(err);
  }
}

/**
 * S-25: a GET here is a wrong-method call, not a missing route.
 * Next.js answers a missing handler with a bare 405 and an empty
 * body, which a client parsing JSON reads as a SyntaxError. Answer
 * the unified { error, code } shape instead.
 */
export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
