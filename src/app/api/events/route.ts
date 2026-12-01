import { NextRequest } from "next/server";
import { z } from "zod";
import { createEvent, listEvents } from "@/lib/events";
import { eventDateSchema, idSchema, mealOptionSchema, nameSchema } from "@/lib/sanitize";
import { checkRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

const createSchema = z.object({
  // nameSchema sanitises (strips markup) and requires a real name.
  name: nameSchema,
  date: eventDateSchema,
  venueId: idSchema,
  linkMode: z.enum(["private", "general"]).optional(),
  mealOptions: z.array(mealOptionSchema).min(1).max(8).optional(),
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
    const event = createEvent({
      name: body.data.name,
      date: body.data.date,
      venueId: body.data.venueId,
      linkMode: body.data.linkMode,
      mealOptions: body.data.mealOptions,
    });
    return json({ event }, 201);
  } catch (err) {
    return handleError(err);
  }
}
