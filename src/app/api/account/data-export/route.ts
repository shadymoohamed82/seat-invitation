import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { buildAccountExport, confirmAccountPassword } from "@/features/account-data";
import { requireAccount } from "@/lib/auth-middleware";
import { recordAudit } from "@/lib/audit";
import { enforceRateLimit, errorResponse, handleError, parseBody } from "@/lib/api";

/**
 * POST /api/account/data-export — the signed-in owner's OWN data
 * as one JSON file (market gap 9.10).
 *
 * Owner session + CSRF + fresh password confirmation (the file
 * carries guest names and phones, so a stolen cookie alone must
 * not be enough). There is deliberately NO account-id parameter:
 * the export is scoped to the session account by construction, so
 * there is no IDOR surface. Extra body fields are ignored.
 * Credentials never export (allowlist + scrub in the feature).
 * Audit-logged with counts only. This is a privacy right, not an
 * entitlement: no pass, publish state or lock mode gates it, and
 * guests/door never see this surface.
 */
const bodySchema = z.object({
  password: z.string().min(1).max(200),
});

export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "auth", "account-data-export");
  if (limited) return limited;
  const auth = await requireAccount(req, { mutating: true });
  if (!auth.ok) return auth.response;
  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;
  try {
    const confirm = await confirmAccountPassword(auth.account.id, body.data.password);
    if (confirm === "unavailable") {
      return errorResponse(
        "This account signs in without a password, so this step cannot be confirmed here — ask us and we will do it with you.",
        403, "PASSWORD_CONFIRM_UNAVAILABLE",
      );
    }
    if (confirm !== "ok") {
      return errorResponse(
        "That password is wrong — check it and try again.",
        403, "PASSWORD_CONFIRM_FAILED",
      );
    }
    const data = await buildAccountExport(auth.account.id);
    await recordAudit(
      null, "account_data_exported", "host",
      `events=${data.counts.events} guests=${data.counts.guests} halls=${data.counts.halls} templates=${data.counts.templates}`,
      auth.account.id,
    );
    return new Response(JSON.stringify(data, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="seat-invitation-my-data.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleError(err);
  }
}

/** Wrong-method calls answer the unified shape (S-25). */
export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
