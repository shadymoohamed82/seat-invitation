/**
 * POST /api/ai/chat — assistant panel (Direction 3, shell step,
 * 2026-12-11). The panel's single endpoint (D-SH6): capability is
 * derived server-side from the message (writing only in this step),
 * never from the body. Streams typed SSE frames
 * (progress / text-delta / done / refusal / error) — never the
 * UI-message protocol (D-B3).
 *
 * Order (D-SH4): zod parse → scope resolution BEFORE any
 * rate-limit claim → pure classification → writing turns claim
 * per-minute + daily on the RESOLVED scope hash (deterministic
 * query turns claim only their aiOrgQuery limit, in-branch) →
 * budget-guard read + D-AI2 shedding → NO_KEY check → context →
 * stream. Claims are
 * never refunded on abort (T-ST.6). Exactly one `ai_requests` row
 * per stream (D-SH10).
 *
 * Content refusals and the `notYet` line stream as SSE frames on
 * HTTP 200 (status codes are an oracle). Auth failures are 403;
 * NO_KEY is 503; quota is 429 + Retry-After. The response carries
 * no scope hash, secret, token or code in any frame.
 *
 * Thin composer (check6 slice A): pre-flight here (parse → scope
 * → classification → rate-limit claims → budget guard → NO_KEY),
 * stream + branches in route-adjacent modules (chat-stream.ts,
 * creation-branch.ts, query-branch.ts, writing-branch.ts,
 * creation-questions.ts, chat-types.ts) — HTTP orchestration, so
 * the @/features/ai public API does not widen.
 */
import { NextRequest, NextResponse } from "next/server";
import { aiChatBodySchema as chatSchema } from "@/features/ai";
import { enforceRateLimit, errorResponse, json, parseBody } from "@/lib/api";
import { isRateLimited } from "@/lib/rate-limit";
import { getDict } from "@/lib/i18n";
import { LANG_COOKIE, parseLang } from "@/lib/i18n-core";
import { GEMINI_MODEL, geminiApiKey } from "@/lib/shared/vision-gemini";
import {
  budgetGuardTripped,
  classifyOrganizerQuery,
  classifyWritingRequest,
  queryBeatsWriting,
  resolveChatScope,
  scopeHashFor,
  shouldShed,
  type AiLanguage,
  type AiScope,
} from "@/features/ai";
import { createChatStream } from "./chat-stream";

export const maxDuration = 30;

function quotaResponse(retryAfterSeconds: number, message: string): NextResponse {
  const res = NextResponse.json({ error: message, code: "R-QUOTA" }, { status: 429 });
  res.headers.set("Retry-After", String(retryAfterSeconds));
  return res;
}

export async function POST(req: NextRequest) {
  const lang: AiLanguage = parseLang(req.cookies.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const body = await parseBody(req, chatSchema);
  if (!body.ok) return body.response;
  const data = body.data;
  const language: AiLanguage = data.language;

  // 1. Scope resolution BEFORE any rate-limit claim (D-SH4). A DB
  // failure inside scope resolution fails closed as 429 R-QUOTA,
  // never 500 — the scope is the trust boundary.
  let scope: AiScope;
  try {
    const resolved = await resolveChatScope(req, data.eventId ?? null, data.pageKind, scopeHashFor);
    if (!resolved.ok) return resolved.response;
    scope = resolved.scope;
  } catch {
    return quotaResponse(60, dict.aiErrorQuota);
  }

  // 2. Classify first (pure, no DB): a Stage 3 query turn is
  // deterministic — it must not burn the writing bucket
  // (10/min + 100/day) and then tell the host the free writing
  // limit is gone. Query turns carry their own aiOrgQuery limit
  // in the query branch below, applied to every query answer
  // including demo/sign-in refusals.
  const queryIntent = classifyOrganizerQuery(data.message);
  const isQueryTurn =
    queryIntent !== null &&
    queryBeatsWriting(
      data.message,
      classifyWritingRequest(data.message, language, data.pageKind).writing,
    ) &&
    data.chipValue === undefined &&
    !data.variation &&
    !(data.createSlots && Object.keys(data.createSlots).length > 0);

  if (!isQueryTurn) {
    // 3. Per-minute claim on the RESOLVED scope hash (never the raw
    // body id — the body id is an authorization target, not a scope).
    const limited = await enforceRateLimit(req, "aiWrite", `ai-chat:${scope.scopeHash}`);
    if (limited) return quotaResponse(60, dict.aiErrorQuota);

    // 4. Daily cap, scope-only (100/day per scope hash — the
    // scope-only key, no identity appended).
    const daily = await isRateLimited(`aiWriteDaily:${scope.scopeHash}`, "aiWriteDaily");
    if (daily.limited) return quotaResponse(86_400, dict.aiErrorQuota);
  }

  // 5. Budget-guard read + D-AI2 shedding. Host drafting is never
  // shed; the guard only marks the response degraded.
  const guardTripped = await budgetGuardTripped();
  if (shouldShed("host-draft", guardTripped)) {
    return quotaResponse(60, dict.aiErrorQuota);
  }
  const degraded = guardTripped;

  // 6. NO_KEY check — before any model call, before any stream.
  // Stage 3 query turns are deterministic (no provider call), so a
  // data question is answered even with no key configured.
  if (!geminiApiKey() && !isQueryTurn) {
    return json({ error: dict.aiErrorNoKey, code: "NO_KEY", needsKey: "GEMINI_API_KEY" }, 503);
  }

  // The SSE stream: pre-flight has passed, so every outcome below
  // streams as frames on HTTP 200 (refusals, notYet, drafts,
  // mid-stream errors alike). Telemetry is written exactly once,
  // after the stream ends, aborts, or errors.
  const stream = createChatStream({
    req,
    data,
    scope,
    dict,
    language,
    degraded,
    isQueryTurn,
    queryIntent,
    model: GEMINI_MODEL,
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}

/**
 * S-25: a GET here is a wrong-method call, not a missing route.
 */
export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
