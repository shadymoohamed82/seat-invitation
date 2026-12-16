import { NextRequest } from "next/server";
import { deputyBodySchema as deputySchema } from "@/lib/shared/api-schemas/events";
import { getDeputy, provisionDeputy, revokeDeputy } from "@/lib/host-recovery";
import { getEvent } from "@/features/events";
import { authorizeEvent } from "@/lib/auth-middleware";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { accountAuthorityEnabled } from "@/lib/shared/account-authority-mode";
import { isDemoEvent } from "@/lib/host-auth";


/**
 * Deputy management — HOST only, never the deputy's own: a deputy
 * can run the dashboard, but cannot name or revoke a deputy (that
 * would let a deputy lock the host out of their own event). "Host"
 * here is the unified caller (v2.11): the owning account, the
 * secret link, or demo explore — see auth-middleware.ts.
 */

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "read", `deputy:${id}`);
  if (limited) return limited;
  try {
    if (!await getEvent(id)) return errorResponse("Event not found", 404);
    const auth = await authorizeEvent(req, id, "manageDeputy", { forbiddenMessage: "Deputy details need the management link." });
    if (!auth.ok) return auth.response;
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
  const limited = await enforceRateLimit(req, "auth", `deputy:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, deputySchema);
  if (!body.ok) return body.response;
  const auth = await authorizeEvent(req, id, "manageDeputy", { mutating: true, forbiddenMessage: "Naming a deputy needs the management link." });
  if (!auth.ok) return auth.response;
  // Slice 6: no new deputy secret under account authority —
  // helpers join with their own account and a team role.
  if (accountAuthorityEnabled() && !isDemoEvent(id)) {
    return errorResponse(
      "Deputy links are retired — invite them to your team with their own account.",
      403, "FORBIDDEN",
    );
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
  const limited = await enforceRateLimit(req, "auth", `deputy:${id}`);
  if (limited) return limited;
  const auth = await authorizeEvent(req, id, "manageDeputy", { mutating: true, forbiddenMessage: "Revoking a deputy needs the management link." });
  if (!auth.ok) return auth.response;
  try {
    if (!await getEvent(id)) return errorResponse("Event not found", 404);
    // Revoking kills ONLY the deputy's access — the management link is untouched.
    await revokeDeputy(id);
    return json({ revoked: true });
  } catch (err) {
    return handleError(err);
  }
}
