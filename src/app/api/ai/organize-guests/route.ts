/**
 * POST /api/ai/organize-guests — paste-and-organize tidy.
 *
 * NO-SEND (Recovery5 Lane C, hard gate): the uncertain rows are
 * organizer-pasted guest lines — guest names, groups and meals.
 * "No guest data in AI model prompts, ever" is the constant, and
 * whether the organizer's own pasted lines are an exception is an
 * open owner decision. Until that decision is made explicitly,
 * this route must not send the lines to any model: redacting
 * phones/codes still left guest names in the prompt. It therefore
 * refuses honestly (503, R-MODEL shape the client already renders
 * as "assistant unavailable — review list unchanged") and the
 * deterministic review card stands exactly as parsed locally.
 * Nothing is written, nothing is sent, no AI budget is spent.
 *
 * Auth/CSRF/rate-limit stay: the refusal must not become an
 * unauthenticated oracle, and re-enabling a model path later must
 * not silently widen who may spend the budget (D-AI7 host-only).
 */
import { NextRequest } from "next/server";
import { organizeGuestsBodySchema as schema } from "@/lib/shared/api-schemas/ai";
import { enforceRateLimit, errorResponse, json, parseBody } from "@/lib/api";
import { authorizeEvent } from "@/lib/auth-middleware";

export async function POST(req: NextRequest) {
  const body = await parseBody(req, schema);
  if (!body.ok) return body.response;
  const { eventId } = body.data;

  const limited = await enforceRateLimit(req, "aiWrite", `ai-organize:${eventId}`);
  if (limited) return json({ error: "quota", code: "R-QUOTA" }, 429);

  const auth = await authorizeEvent(req, eventId, "ai", {
    mutating: true,
    forbiddenMessage: "Organizing guests needs the management link.",
  });
  if (!auth.ok) return auth.response;

  // No model call, no budget count, no guest line leaves the
  // server. The deterministic card is the fallback, unchanged.
  return json({ error: "unavailable", code: "R-MODEL" }, 503);
}

export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
