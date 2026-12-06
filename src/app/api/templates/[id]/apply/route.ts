import { NextRequest } from "next/server";
import { z } from "zod";
import {
  checkRateLimit,
  errorResponse,
  handleError,
  json,
  parseBody,
} from "@/lib/api";
import { requireAccount } from "@/lib/auth-middleware";
import { publicEvent } from "@/lib/events";
import { hostLink } from "@/lib/host-auth";
import { applyTemplate } from "@/lib/templates";
import { eventDateSchema, idSchema, nameSchema } from "@/lib/sanitize";
import { loadVisibleTemplate } from "../../access";

/**
 * Apply a template to a NEW event — POST /api/templates/[id]/apply.
 *
 * Body: { name, date, eventId?, saveToAccount? }. The name and date
 * are always new (never the source event's, never a past date); the
 * new event gets a FRESH host secret + recovery code, zero guests,
 * no door PIN, no numbers deadline, and zero seating rules (see
 * src/lib/templates.ts for the never-carry list). The host secret
 * is returned ONCE, with the event — like creation and duplicate.
 * `eventId` carries the source event for secret-link hosts;
 * `saveToAccount` saves the new event to the signed-in account
 * (the claim is optional — a failed claim never strands the event).
 */
const applySchema = z.object({
  name: nameSchema,
  date: eventDateSchema,
  eventId: idSchema.optional(),
  saveToAccount: z.boolean().optional(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await checkRateLimit(req, "import", `templates:${id}:apply`);
  if (limited) return limited;
  const body = await parseBody(req, applySchema);
  if (!body.ok) return body.response;
  try {
    const found = await loadVisibleTemplate(req, id, {
      mutating: true,
      eventId: body.data.eventId ?? null,
    });
    if (!found.ok) return found.response;
    let saveAccountId: string | null = null;
    if (body.data.saveToAccount) {
      const auth = await requireAccount(req, { mutating: true });
      if (!auth.ok) return auth.response;
      saveAccountId = auth.account.id;
    }
    const result = await applyTemplate(id, {
      name: body.data.name,
      date: body.data.date,
      saveAccountId,
      origin: req.nextUrl.origin,
    });
    return json(
      {
        event: publicEvent(result.event),
        hostSecret: result.hostSecret,
        recoveryCode: result.recoveryCode,
        hostLink: result.hostLink ?? hostLink(req.nextUrl.origin, result.event.id, result.hostSecret),
        claimed: result.claimed,
        ...(result.warning ? { warning: result.warning } : {}),
      },
      201,
    );
  } catch (err) {
    return handleError(err);
  }
}

export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
