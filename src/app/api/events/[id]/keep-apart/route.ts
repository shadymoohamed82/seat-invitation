import { NextRequest } from "next/server";
import { z } from "zod";
import { addKeepApart, listKeepApart, removeKeepApart } from "@/lib/keep-apart";
import { getEvent } from "@/lib/events";
import { isHostRequest } from "@/lib/host-auth";
import { checkRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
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
  const limited = await checkRateLimit(req, "read", `keep-apart:${id}`);
  if (limited) return limited;
  try {
    if (!await getEvent(id)) return errorResponse("Event not found", 404);
    if (!await isHostRequest(req, id)) {
      return errorResponse("Keep-apart rules need the host link.", 403);
    }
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
  const limited = await checkRateLimit(req, "import", `keep-apart:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, keepApartSchema);
  if (!body.ok) return body.response;
  if (!await isHostRequest(req, id)) {
    return errorResponse("Keep-apart rules need the host link.", 403);
  }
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
  const limited = await checkRateLimit(req, "import", `keep-apart:${id}`);
  if (limited) return limited;
  if (!await isHostRequest(req, id)) {
    return errorResponse("Keep-apart rules need the host link.", 403);
  }
  try {
    if (!await getEvent(id)) return errorResponse("Event not found", 404);
    const removed = await removeKeepApart(id, ruleId);
    if (!removed) return errorResponse("Rule not found", 404);
    return json({ removed: true });
  } catch (err) {
    return handleError(err);
  }
}
