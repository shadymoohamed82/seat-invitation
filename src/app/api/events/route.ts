import { NextRequest } from "next/server";
import { z } from "zod";
import { createEventWithHostSecret, listEvents } from "@/lib/events";
import { hostLink } from "@/lib/host-auth";
import { eventDateSchema, idSchema, inviteTextSchema, mealOptionSchema, mealOptionsArSchema, nameSchema } from "@/lib/sanitize";
import { checkRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

const createSchema = z.object({
  // nameSchema sanitises (strips markup) and requires a real name.
  name: nameSchema,
  date: eventDateSchema,
  venueId: idSchema,
  linkMode: z.enum(["private", "general"]).optional(),
  mealOptions: z.array(mealOptionSchema).min(1).max(8).optional(),
  // Arabic meal names, same order as mealOptions ("" = not set).
  mealOptionsAr: mealOptionsArSchema.optional(),
  // Short welcome text shown on the guest's invitation.
  inviteText: inviteTextSchema.optional(),
});

export async function GET() {
  try {
    return json({ events: listEvents() });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, "import", "events");
  if (limited) return limited;
  const body = await parseBody(req, createSchema);
  if (!body.ok) return body.response;
  try {
    const { event, hostSecret } = createEventWithHostSecret({
      name: body.data.name,
      date: body.data.date,
      venueId: body.data.venueId,
      linkMode: body.data.linkMode,
      mealOptions: body.data.mealOptions,
      mealOptionsAr: body.data.mealOptionsAr,
      inviteText: body.data.inviteText,
    });
    // The host secret is returned ONCE, with the event. The host must
    // save the link now — only its hash is stored (see host-auth.ts).
    return json(
      { event, hostSecret, hostLink: hostLink(req.nextUrl.origin, event.id, hostSecret) },
      201,
    );
  } catch (err) {
    return handleError(err);
  }
}
