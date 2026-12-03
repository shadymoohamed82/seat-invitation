import { NextRequest } from "next/server";
import { z } from "zod";
import {
  addSeatingRule,
  evaluateSeatingRules,
  listSeatingRules,
  removeSeatingRule,
  type SeatingRuleKind,
} from "@/lib/seating-rules";
import { getEvent } from "@/lib/events";
import { isHostRequest } from "@/lib/host-auth";
import { checkRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { idSchema } from "@/lib/sanitize";

const ruleSchema = z.object({
  kind: z.enum(["must_together", "prefer_near", "must_apart", "vip_near_stage"]),
  guestAId: idSchema,
  guestBId: idSchema.nullable().optional(),
  note: z.string().max(200).optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await checkRateLimit(req, "read", `seating-rules:${id}`);
  if (limited) return limited;
  try {
    if (!await getEvent(id)) return errorResponse("Event not found", 404);
    if (!await isHostRequest(req, id)) {
      return errorResponse("Seating rules need the host link.", 403);
    }
    return json({ rules: await listSeatingRules(id), warnings: await evaluateSeatingRules(id) });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await checkRateLimit(req, "import", `seating-rules:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, ruleSchema);
  if (!body.ok) return body.response;
  if (!await isHostRequest(req, id)) {
    return errorResponse("Seating rules need the host link.", 403);
  }
  try {
    if (!await getEvent(id)) return errorResponse("Event not found", 404);
    const rule = await addSeatingRule(
      id,
      body.data.kind as SeatingRuleKind,
      body.data.guestAId,
      body.data.guestBId ?? null,
      body.data.note,
    );
    return json({ rule, warnings: await evaluateSeatingRules(id) }, 201);
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const ruleId = req.nextUrl.searchParams.get("ruleId");
  if (!ruleId) return errorResponse("A rule id is required.", 400);
  const limited = await checkRateLimit(req, "import", `seating-rules:${id}`);
  if (limited) return limited;
  if (!await isHostRequest(req, id)) {
    return errorResponse("Seating rules need the host link.", 403);
  }
  try {
    if (!await getEvent(id)) return errorResponse("Event not found", 404);
    const removed = await removeSeatingRule(id, ruleId);
    if (!removed) return errorResponse("Rule not found", 404, "RULE_NOT_FOUND");
    return json({ removed: true, warnings: await evaluateSeatingRules(id) });
  } catch (err) {
    return handleError(err);
  }
}
