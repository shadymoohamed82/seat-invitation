import { NextRequest } from "next/server";
import { declineInvitation } from "@/lib/booking";
import { getGuestByToken } from "@/lib/guests";
import { checkRateLimit, errorResponse, handleError, json, validateTokenParam } from "@/lib/api";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const valid = validateTokenParam(token);
  if (!valid.ok) return valid.response;
  const limited = await checkRateLimit(req, "booking", `decline:${token}`);
  if (limited) return limited;
  try {
    const guest = await getGuestByToken(token);
    if (!guest) return errorResponse("Invitation not found", 404);
    await declineInvitation(guest.id);
    return json({ declined: true });
  } catch (err) {
    return handleError(err);
  }
}
