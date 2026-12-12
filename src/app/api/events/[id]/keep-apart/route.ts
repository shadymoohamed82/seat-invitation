import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { addKeepApart, listKeepApart, removeKeepApart } from "@/features/seating";
import { getEvent } from "@/features/events";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { authorizeEvent } from "@/lib/auth-middleware";
import { idSchema } from "@/lib/sanitize";

const keepApartSchema = z.object({
  guestAId: idSchema,
  guestBId: idSchema,
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "read", `keep-apart:${id}`);
  if (limited) return limited;
  try {
    if (!await getEvent(id)) return errorResponse("Event not found", 404);
    const auth = await authorizeEvent(req, id, "view", { forbiddenMessage: "Keep-apart rules need the host link." });
    if (!auth.ok) return auth.response;
    return json({ rules: await listKeepApart(id) });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `keep-apart:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, keepApartSchema);
  if (!body.ok) return body.response;
  const auth = await authorizeEvent(req, id, "manage", { mutating: true, forbiddenMessage: "Keep-apart rules need the host link." });
  if (!auth.ok) return auth.response;
  try {
    if (!await getEvent(id)) return errorResponse("Event not found", 404);
    const rule = await addKeepApart(id, body.data.guestAId, body.data.guestBId);
    return json({ rule }, 201);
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
  const limited = await enforceRateLimit(req, "import", `keep-apart:${id}`);
  if (limited) return limited;
  const auth = await authorizeEvent(req, id, "manage", { mutating: true, forbiddenMessage: "Keep-apart rules need the host link." });
  if (!auth.ok) return auth.response;
  try {
    if (!await getEvent(id)) return errorResponse("Event not found", 404);
    const removed = await removeKeepApart(id, ruleId);
    if (!removed) return errorResponse("Rule not found", 404);
    return json({ removed: true });
  } catch (err) {
    return handleError(err);
  }
}
