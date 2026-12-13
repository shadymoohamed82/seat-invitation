import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import {
  enforceRateLimit, errorResponse, handleError, json, parseBody,
} from "@/lib/api";
import { requireAccount } from "@/lib/auth-middleware";
import { nameSchema } from "@/lib/sanitize";
import { addHallSetup } from "@/features/halls";
import { hallLayoutSchema, hallNotFound } from "../../schema";

/** Add a named setup variant (Dinner 120 / Standing 250) to my hall. */
const schema = hallLayoutSchema.extend({ name: nameSchema });

export async function POST(
  req: NextRequest, { params }: { params: Promise<{ id: string }> },
) {
  const limited = await enforceRateLimit(req, "import", "halls:setups");
  if (limited) return limited;
  const auth = await requireAccount(req, { mutating: true });
  if (!auth.ok) return auth.response;
  const body = await parseBody(req, schema);
  if (!body.ok) return body.response;
  try {
    const setup = await addHallSetup(auth.account.id, (await params).id, body.data);
    if (!setup) return errorResponse(hallNotFound, 404, "NOT_FOUND");
    return json({ setup }, 201);
  } catch (err) {
    if (err instanceof Error && /cannot|Give the hall|no tables/.test(err.message)) {
      return errorResponse(err.message, 400, "VALIDATION_FAILED");
    }
    return handleError(err);
  }
}
