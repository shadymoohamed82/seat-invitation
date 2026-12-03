import { NextRequest } from "next/server";
import { z } from "zod";
import { getDeputy, provisionDeputy, revokeDeputy } from "@/lib/host-recovery";
import { getEvent } from "@/lib/events";
import { hostSecretFromRequest, verifyHostSecret } from "@/lib/host-auth";
import { checkRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

const deputySchema = z.object({ name: z.string().min(1).max(120) });

/**
 * Deputy management — HOST secret only, never the deputy's own:
 * a deputy can run the dashboard, but cannot name or revoke a deputy
 * (that would let a deputy lock the host out of their own event).
 */
async function isHostOnly(req: NextRequest, id: string): Promise<boolean> {
  return await verifyHostSecret(id, hostSecretFromRequest(req));
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await checkRateLimit(req, "read", `deputy:${id}`);
  if (limited) return limited;
  try {
    if (!await getEvent(id)) return errorResponse("Event not found", 404);
    if (!(await isHostOnly(req, id))) {
      return errorResponse("Deputy details need the host link.", 403);
    }
    return json({ deputy: await getDeputy(id) });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await checkRateLimit(req, "auth", `deputy:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, deputySchema);
  if (!body.ok) return body.response;
  if (!(await isHostOnly(req, id))) {
    return errorResponse("Naming a deputy needs the host link.", 403);
  }
  try {
    if (!await getEvent(id)) return errorResponse("Event not found", 404);
    // The deputy secret is returned ONCE — the host hands it to the
    // deputy; only its hash is stored.
    const { deputyName, deputySecret } = await provisionDeputy(id, body.data.name);
    return json({ deputyName, deputySecret }, 201);
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await checkRateLimit(req, "auth", `deputy:${id}`);
  if (limited) return limited;
  if (!(await isHostOnly(req, id))) {
    return errorResponse("Revoking a deputy needs the host link.", 403);
  }
  try {
    if (!await getEvent(id)) return errorResponse("Event not found", 404);
    // Revoking kills ONLY the deputy's access — the host link is untouched.
    await revokeDeputy(id);
    return json({ revoked: true });
  } catch (err) {
    return handleError(err);
  }
}
