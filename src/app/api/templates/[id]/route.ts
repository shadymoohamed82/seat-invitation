import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import {
  enforceRateLimit,
  errorResponse,
  handleError,
  json,
  parseBody,
} from "@/lib/api";
import {
  attachSourceEventNames,
  deleteTemplate,
  renameTemplate,
  templateSummary,
} from "@/features/templates";
import { idSchema, nameSchema } from "@/lib/sanitize";
import { loadVisibleTemplate } from "../access";

/**
 * One template — GET (full snapshot, for the create-flow picker),
 * PATCH (rename) and DELETE. All three answer 404 when the template
 * is not visible to the caller (see ./access.ts) — existence is
 * private. ?eventId= (GET/DELETE) or body.eventId (PATCH) carries
 * the source event for secret-link hosts.
 */
const renameSchema = z.object({
  name: nameSchema,
  eventId: idSchema.optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "read", `templates:${id}`);
  if (limited) return limited;
  try {
    const eventId = req.nextUrl.searchParams.get("eventId");
    const found = await loadVisibleTemplate(req, id, { eventId });
    if (!found.ok) return found.response;
    const [enriched] = await attachSourceEventNames([templateSummary(found.template)]);
    return json({
      template: {
        ...enriched,
        snapshot: found.template.snapshot,
        rules: found.template.rules,
      },
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `templates:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, renameSchema);
  if (!body.ok) return body.response;
  try {
    const found = await loadVisibleTemplate(req, id, {
      mutating: true,
      eventId: body.data.eventId ?? null,
    });
    if (!found.ok) return found.response;
    const renamed = await renameTemplate(id, body.data.name);
    const [enriched] = await attachSourceEventNames([templateSummary(renamed)]);
    return json({ template: enriched });
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `templates:${id}`);
  if (limited) return limited;
  try {
    const eventId = req.nextUrl.searchParams.get("eventId");
    const found = await loadVisibleTemplate(req, id, { mutating: true, eventId });
    if (!found.ok) return found.response;
    // Events already made from this template are unaffected: apply
    // copies the hall into the new event, so nothing points back.
    const deleted = await deleteTemplate(id);
    return json({ deleted });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
