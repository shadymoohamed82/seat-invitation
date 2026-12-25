import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { guestImportBodySchema as importSchema } from "@/lib/shared/api-schemas/guests";
import { saveGuests, saveGuestsIdempotent } from "@/features/guests";
import { cleanText, nameSchema, sanitizeText } from "@/lib/sanitize";
import { getEvent } from "@/features/events";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { authorizeEvent } from "@/lib/auth-middleware";
import { GuestCapError } from "@/lib/shared/guest-cap";

// Rows arrive raw (the host may have pasted anything). Each row is
// validated on its own: valid rows save, invalid rows are reported back
// as `skipped` with a reason and their submitted `index` — never
// silently dropped, never half-saved. The index is what lets
// GuestManager return the exact skipped row (party size, phone,
// group, meal intact) to the review list instead of a name-only line.
//
// Idempotency (Design46): the client sends one operationId per
// submitted payload and reuses it when retrying that same payload —
// e.g. after a malformed-success transport where the first request
// committed but the response never read as saved. Per-row keys are
// sha256(event + account scope + operationId + submitted index);
// only the hash is stored, on the guest row (migration 053). A
// retry replays the original outcome; the same operationId with
// different rows is a 409, never a silent second import. Scope is
// the authorized account when there is one, else the credential
// class (secret/deputy/demo) — authorization above already gates
// the event, so another tenant can neither replay nor probe a key.

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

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
  const auth = await authorizeEvent(req, id, "manage", { mutating: true, forbiddenMessage: "Importing guests needs the management link — open the dashboard from your management link and try again." });
  if (!auth.ok) return auth.response;
  try {
    const event = await getEvent(id);
    if (!event) return errorResponse("Event not found", 404);
    const valid: { index: number; name: string; partySize: number; group: string | null; phone: string | null; meal: string | null }[] = [];
    const skipped: { name: string; reason: string; index: number }[] = [];
    for (let index = 0; index < body.data.rows.length; index++) {
      const row = body.data.rows[index];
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
          index,
        });
        continue;
      }
      valid.push({
        index,
        name: parsed.data,
        partySize: row.partySize,
        group: row.group ? sanitizeText(row.group, 80) : null,
        // Whole formatted paste; saveGuests canonicalizes storage.
        phone: row.phone ? sanitizeText(row.phone, 32) : null,
        meal: row.meal && event.mealOptions.includes(row.meal) ? row.meal : null,
      });
    }
    const rows = valid.map((row) => ({ name: row.name, partySize: row.partySize, group: row.group, phone: row.phone, meal: row.meal }));
    const { operationId } = body.data;
    if (operationId && rows.length > 0) {
      const scope = auth.caller.accountId ?? `via:${auth.caller.via ?? "unknown"}`;
      const operationHash = sha256(`guest-import\0${id}\0${scope}\0${operationId}`);
      const outcome = await saveGuestsIdempotent(id, rows, {
        lockKey: `guest-import:${operationHash}`,
        rowKeys: valid.map((row) => sha256(`${operationHash}\0${row.index}`)),
      });
      if (outcome.conflict) {
        return errorResponse(
          "This save was already used for different guests — review the list and save again.",
          409,
          "CONFLICT",
        );
      }
      return json(
        { guests: outcome.guests, saved: outcome.guests.length, skipped, replayed: outcome.replayed },
        201,
      );
    }
    const guests = rows.length > 0 ? await saveGuests(id, rows) : [];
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
