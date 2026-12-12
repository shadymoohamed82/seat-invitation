import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import {
  addSeatingRule,
  evaluateSeatingRules,
  listSeatingRules,
  removeSeatingRule,
  type SeatingRuleKind,
} from "@/features/seating";
import { getEvent } from "@/features/events";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { authorizeEvent } from "@/lib/auth-middleware";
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
  const limited = await enforceRateLimit(req, "read", `seating-rules:${id}`);
  if (limited) return limited;
  try {
    if (!await getEvent(id)) return errorResponse("Event not found", 404);
    const auth = await authorizeEvent(req, id, "view", { forbiddenMessage: "Seating rules need the host link." });
    if (!auth.ok) return auth.response;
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
  const limited = await enforceRateLimit(req, "import", `seating-rules:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, ruleSchema);
  if (!body.ok) return body.response;
  const auth = await authorizeEvent(req, id, "manage", { mutating: true, forbiddenMessage: "Seating rules need the host link." });
  if (!auth.ok) return auth.response;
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
  const limited = await enforceRateLimit(req, "import", `seating-rules:${id}`);
  if (limited) return limited;
  const auth = await authorizeEvent(req, id, "manage", { mutating: true, forbiddenMessage: "Seating rules need the host link." });
  if (!auth.ok) return auth.response;
  try {
    if (!await getEvent(id)) return errorResponse("Event not found", 404);
    const removed = await removeSeatingRule(id, ruleId);
    if (!removed) return errorResponse("Rule not found", 404, "RULE_NOT_FOUND");
    return json({ removed: true, warnings: await evaluateSeatingRules(id) });
  } catch (err) {
    return handleError(err);
  }
}
