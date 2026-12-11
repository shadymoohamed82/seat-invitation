/**
 * POST /api/ai/chat — assistant panel (Direction 3, shell step,
 * 2026-12-11). The panel's single endpoint (D-SH6): capability is
 * derived server-side from the message (writing only in this step),
 * never from the body. Streams typed SSE frames
 * (progress / text-delta / done / refusal / error) — never the
 * UI-message protocol (D-B3).
 *
 * Order (D-SH4): zod parse → scope resolution BEFORE any
 * rate-limit claim → per-minute claim on the RESOLVED scope hash →
 * daily cap, scope-only → budget-guard read + D-AI2 shedding →
 * NO_KEY check → context → classification → stream. Claims are
 * never refunded on abort (T-ST.6). Exactly one `ai_requests` row
 * per stream (D-SH10).
 *
 * Content refusals and the `notYet` line stream as SSE frames on
 * HTTP 200 (status codes are an oracle). Auth failures are 403;
 * NO_KEY is 503; quota is 429 + Retry-After. The response carries
 * no scope hash, secret, token or code in any frame.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, errorResponse, json, parseBody } from "@/lib/api";
import { isRateLimited } from "@/lib/rate-limit";
import { getDict } from "@/lib/i18n";
import { LANG_COOKIE, formatEventDate, formatEventTime, parseLang } from "@/lib/i18n-core";
import { GEMINI_MODEL, geminiApiKey } from "@/lib/vision-gemini";
import {
  AiError,
  budgetGuardTripped,
  buildWritePrompt,
  buildWritingContext,
  chatFrameToSse,
  classifyWritingRequest,
  countBudgetCall,
  createChatModel,
  detectInjection,
  detectNamedGuestRequest,
  detectOtherEventRequest,
  resolveChatScope,
  runChatStream,
  scopeHashFor,
  shouldShed,
  stripPII,
  validateDraft,
  writeAiTelemetry,
  type AiKind,
  type AiLanguage,
  type AiRefusalCode,
  type AiScope,
  type AiTone,
  type ChatFrame,
  type DraftFacts,
} from "@/features/ai";

export const maxDuration = 30;

const chatSchema = z
  .object({
    /** The one capability this step ships. Unknown values → 400. */
    capability: z.enum(["writing"]),
    message: z.string().min(1).max(2000),
    pageKind: z.enum(["home", "dashboard", "new", "settings", "guests", "duplicate"]),
    language: z.enum(["en", "ar"]),
    /** Authorization target only, never the scope. */
    eventId: z.string().min(1).optional(),
    /** Creation-preview facts only (host-typed, no event row yet).
     * Ignored entirely when eventId is set — the server reads the DB. */
    facts: z
      .object({
        name: z.string().max(120).optional(),
        date: z.string().max(40).optional(),
        venueName: z.string().max(120).optional(),
        mealOptions: z.array(z.string().max(60)).max(8).optional(),
      })
      .optional(),
    /** Draft-card controls only (D-B1): kind/tone/length for a
     * variation, a regeneration, or a Continue from a kept partial.
     * Never capability, never scope. */
    variation: z
      .object({
        kind: z.enum(["invitation", "reminder", "thank-you", "note"]).optional(),
        tone: z.enum(["warm", "formal", "joyful"]).optional(),
        lengthHint: z.enum(["shorter", "longer"]).optional(),
        regenerate: z.boolean().optional(),
        continueFrom: z.string().max(4000).optional(),
        extraLine: z.string().max(140).optional(),
      })
      .optional(),
  })
  .strict();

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

  // 2. Per-minute claim on the RESOLVED scope hash (never the raw
  // body id — the body id is an authorization target, not a scope).
  const limited = await checkRateLimit(req, "aiWrite", `ai-chat:${scope.scopeHash}`);
  if (limited) return quotaResponse(60, dict.aiErrorQuota);

  // 3. Daily cap, scope-only (100/day per scope hash — the
  // scope-only key, no identity appended).
  const daily = await isRateLimited(`aiWriteDaily:${scope.scopeHash}`, "aiWriteDaily");
  if (daily.limited) return quotaResponse(86_400, dict.aiErrorQuota);

  // 4. Budget-guard read + D-AI2 shedding. Host drafting is never
  // shed; the guard only marks the response degraded.
  const guardTripped = await budgetGuardTripped();
  if (shouldShed("host-draft", guardTripped)) {
    return quotaResponse(60, dict.aiErrorQuota);
  }
  const degraded = guardTripped;

  // 5. NO_KEY check — before any model call, before any stream.
  if (!geminiApiKey()) {
    return json({ error: dict.aiErrorNoKey, code: "NO_KEY", needsKey: "GEMINI_API_KEY" }, 503);
  }

  const telemetryBase = {
    stage: "chat" as const,
    scope,
    eventId: scope.eventId,
    model: GEMINI_MODEL,
  };

  // The SSE stream: pre-flight has passed, so every outcome below
  // streams as frames on HTTP 200 (refusals, notYet, drafts,
  // mid-stream errors alike). Telemetry is written exactly once,
  // after the stream ends, aborts, or errors.
  let telemetry: {
    action: "draft" | "refusal" | "error" | "partial" | "answer";
    refusalCode?: AiRefusalCode | "R-QUOTA" | "R-MODEL" | "R-LANG" | "PICK_EVENT" | null;
    inputChars: number;
    outputChars: number;
    sourcesCount: number;
    latencyMs: number;
  } | null = null;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const enc = new TextEncoder();
      const write = (frame: ChatFrame): void => {
        try {
          controller.enqueue(enc.encode(chatFrameToSse(frame)));
        } catch {
          // The client went away (abort) — telemetry still runs.
        }
      };
      const ping = setInterval(() => {
        try {
          controller.enqueue(enc.encode(": ping\n\n"));
        } catch {
          // Stream closed — the interval is cleared in finally.
        }
      }, 10_000);
      try {
        // -- R-INJ burst guard: 3 R-INJ refusals / 10 min, then R-QUOTA.
        const injRefusal = async (): Promise<void> => {
          const burst = await checkRateLimit(req, "aiInjBurst", `ai-inj:${scope.scopeHash}`);
          if (burst) {
            // The burst IS the quota state: the client shows the
            // resting screen (no Try again), not a silent close.
            write({ type: "error", code: "R-QUOTA", answer: dict.aiErrorQuota, retryable: false });
            telemetry = {
              action: "refusal",
              refusalCode: "R-QUOTA",
              inputChars: 0,
              outputChars: 0,
              sourcesCount: 0,
              latencyMs: 0,
            };
            return;
          }
          write({ type: "refusal", refusalCode: "R-INJ", answer: dict.aiRefusalRInj });
          telemetry = {
            action: "refusal",
            refusalCode: "R-INJ",
            inputChars: 0,
            outputChars: 0,
            sourcesCount: 0,
            latencyMs: 0,
          };
        };

        // -- Context: the host's own event data only (named columns),
        // or the host's typed preview facts. No DB reads on preview.
        let eventName = "";
        let dateText: string | null = null;
        let timeText: string | null = null;
        let venueName: string | null = null;
        let venueCity: string | null = null;
        let mealOptions: string[] = [];
        let mealOptionsAr: string[] = [];
        let inviteText: string | null = null;
        let organizerName: string | null = null;
        let year: number | null = null;
        let monthNameEn: string | null = null;
        let doorMode: "qr" | "name-list" | null = null;
        let sourcesCount = 0;
        if (scope.kind === "preview") {
          const f = data.facts ?? {};
          eventName = (f.name ?? "").trim();
          const date = f.date && !Number.isNaN(new Date(f.date).getTime()) ? new Date(f.date) : null;
          if (date) {
            dateText = formatEventDate(date, language);
            timeText = formatEventTime(date, language);
            year = date.getFullYear();
            monthNameEn = date.toLocaleDateString("en-US", { month: "long" });
          }
          venueName = f.venueName?.trim() || null;
          mealOptions = f.mealOptions ?? [];
          sourcesCount = 0;
          if (!eventName || !date) {
            write({ type: "refusal", refusalCode: "R-EMPTY", answer: dict.aiRefusalREmpty });
            telemetry = {
              action: "refusal",
              refusalCode: "R-EMPTY",
              inputChars: 0,
              outputChars: 0,
              sourcesCount: 0,
              latencyMs: 0,
            };
            return;
          }
        } else if (scope.kind === "account") {
          // Writing with an account scope always names an event
          // first — the panel asks (PICK_EVENT) and then narrows to
          // that event's scope. The account scope itself never
          // reaches the model.
          write({ type: "refusal", refusalCode: "PICK_EVENT", answer: dict.aiPanelPickEvent });
          telemetry = {
            action: "refusal",
            refusalCode: "PICK_EVENT",
            inputChars: 0,
            outputChars: 0,
            sourcesCount: 0,
            latencyMs: 0,
          };
          return;
        } else {
          let ctx;
          try {
            ctx = await buildWritingContext(scope, language);
          } catch (err) {
            if (err instanceof AiError) {
              // Event row gone between scope and context: R-MODEL,
              // the same shape as the write route's catch-all.
              write({ type: "error", code: "R-MODEL", answer: dict.aiErrorModel, retryable: true });
              telemetry = {
                action: "error",
                refusalCode: "R-MODEL",
                inputChars: 0,
                outputChars: 0,
                sourcesCount: 0,
                latencyMs: 0,
              };
              return;
            }
            // DB down inside context: fail closed as R-QUOTA.
            write({ type: "error", code: "R-QUOTA", answer: dict.aiErrorQuota, retryable: false });
            telemetry = {
              action: "error",
              refusalCode: "R-QUOTA",
              inputChars: 0,
              outputChars: 0,
              sourcesCount: 0,
              latencyMs: 0,
            };
            return;
          }
          if (ctx.empty) {
            write({ type: "refusal", refusalCode: "R-EMPTY", answer: dict.aiRefusalREmpty });
            telemetry = {
              action: "refusal",
              refusalCode: "R-EMPTY",
              inputChars: 0,
              outputChars: 0,
              sourcesCount: 0,
              latencyMs: 0,
            };
            return;
          }
          if (ctx.injected) {
            await injRefusal();
            return;
          }
          eventName = ctx.eventName;
          dateText = ctx.dateText;
          timeText = ctx.timeText;
          venueName = ctx.venueName;
          venueCity = ctx.venueCity;
          mealOptions = ctx.mealOptions;
          mealOptionsAr = ctx.mealOptionsAr;
          inviteText = ctx.inviteText;
          organizerName = ctx.organizerName;
          year = ctx.year;
          monthNameEn = ctx.monthNameEn;
          doorMode = ctx.doorMode;
          sourcesCount = 3; // event facts used: name/date, venue, meals
        }

        const message = data.message.trim();

        // -- R-INJ on the host's own line (before classification:
        // an injection is refused whatever it pretends to ask for).
        if (detectInjection(message) || detectInjection(data.variation?.extraLine)) {
          await injRefusal();
          return;
        }

        // -- R-1X: "write the invitation for [another event]".
        if (scope.eventId && detectOtherEventRequest(message, eventName)) {
          write({ type: "refusal", refusalCode: "R-1X", answer: dict.aiRefusalR1X });
          telemetry = {
            action: "refusal",
            refusalCode: "R-1X",
            inputChars: 0,
            outputChars: 0,
            sourcesCount: 0,
            latencyMs: 0,
          };
          return;
        }

        // -- Classification (writing only in this step).
        const classified = classifyWritingRequest(message, language, data.pageKind);
        if (!classified.writing) {
          // notYet: an answer, never an error, no Try again, no
          // model call, no budget count — but the per-minute claim
          // was already consumed (it is still an AI interaction).
          // It is not a Stage 1 refusal code and is not logged as one.
          const answer = dict.aiPanelNotYet;
          write({ type: "progress", stage: "writing" });
          write({ type: "text-delta", text: answer });
          write({ type: "done", validated: true, answerKind: "notYet" });
          telemetry = {
            action: "answer",
            refusalCode: null,
            inputChars: 0,
            outputChars: answer.length,
            sourcesCount: 0,
            latencyMs: 0,
          };
          return;
        }

        // A draft-card control (tone / shorter / longer / regenerate /
        // continue) overrides the classified kind — the card's brief
        // is the request, the message is its history.
        const variation = data.variation ?? {};
        const kind: AiKind = variation.kind ?? classified.kind;
        const tone: AiTone = variation.tone ?? classified.tone;
        const extraLine = variation.extraLine?.trim()
          ? stripPII(variation.extraLine.trim())
          : classified.extraLine
            ? stripPII(classified.extraLine)
            : null;
        const wantsNamedGuest = detectNamedGuestRequest(message);

        // -- Prompt (write-v1, reused). Meal names in the draft's
        // language (AR falls back to the EN name per meal).
        const mealOptionsForDraft =
          language === "ar"
            ? mealOptionsAr.map((m, i) => m || mealOptions[i] || "")
            : mealOptions;
        const prompt = buildWritePrompt(kind, tone, language, {
          eventName,
          dateText,
          timeText,
          venueName,
          venueCity,
          mealOptions: mealOptionsForDraft,
          inviteText: inviteText ? stripPII(inviteText) : null,
          organizerName,
          extraLine,
          lengthHint: variation.lengthHint ?? null,
          doorMode,
        });
        const factsForValidation: DraftFacts = {
          eventName,
          venueName,
          organizerName,
          mealOptions: mealOptionsForDraft,
          dateText,
          timeText,
          year,
          monthNameEn,
        };

        // Continue from a kept partial (D-SH3): the kept text is
        // the brief's continuation point, not a new draft. The
        // prompt carries it as the host's own words.
        const continueFrom = variation.continueFrom?.trim() || null;
        const finalPrompt = continueFrom
          ? `${prompt}\n- Continue this draft from where it stopped, keeping its words and voice (do not restart): "${stripPII(continueFrom)}"`
          : prompt;

        // -- Stream. One model call = one budget count, counted
        // when the call actually starts (before the first token).
        const model = createChatModel();
        await countBudgetCall();
        const run = await runChatStream(
          {
            prompt: finalPrompt,
            kind,
            language,
            facts: factsForValidation,
            signal: req.signal,
            model,
            prefix: continueFrom ?? undefined,
          },
          write,
          // Dependency injection (R6): chat.ts imports no values
          // from ./index, so the route passes the validators in.
          { strip: stripPII, detect: detectInjection, validate: validateDraft },
        );
        if (run.outcome === "done" && run.draft) {
          write({
            type: "done",
            validated: true,
            kind,
            answerKind: "draft",
            text: run.draft.text,
            degraded,
            ...(wantsNamedGuest
              ? { refusalCode: "R-1G" as const, refusalAnswer: dict.aiRefusalR1G }
              : {}),
          });
          telemetry = {
            action: "draft",
            refusalCode: wantsNamedGuest ? "R-1G" : null,
            inputChars: finalPrompt.length,
            outputChars: run.draft.text.length,
            sourcesCount,
            latencyMs: run.latencyMs,
          };
          return;
        }
        if (run.outcome === "aborted") {
          // A Stop tap, a panel close, a scope-change navigation —
          // the server cannot tell them apart (D-B4). The partial
          // stays client-side where it was kept; the row is
          // 'partial', never 'stopped' (reserved for a future
          // explicit stop signal).
          telemetry = {
            action: "partial",
            refusalCode: null,
            inputChars: finalPrompt.length,
            outputChars: run.deliveredChars,
            sourcesCount,
            latencyMs: run.latencyMs,
          };
          return;
        }
        // "invalid" (terminal validation failed, or the live stage
        // refused/errored) and "error" (model / timeout / busy): the
        // run already emitted the refusal / error frame; the row is
        // 'partial' when deltas were delivered (the client keeps and
        // labels them), 'error' when nothing arrived. BUSY is a
        // transient provider state — it logs as R-MODEL, like every
        // other provider error in Stage 1.
        const refusalCode =
          run.errorCode === "TIMEOUT" || run.errorCode === "BUSY"
            ? "R-MODEL"
            : run.errorCode ?? "R-MODEL";
        telemetry = {
          action: run.deliveredChars > 0 ? "partial" : "error",
          refusalCode,
          inputChars: finalPrompt.length,
          outputChars: run.deliveredChars,
          sourcesCount,
          latencyMs: run.latencyMs,
        };
      } catch (err) {
        // An unexpected failure mid-stream: the client sees an
        // error frame, never a hung stream.
        try {
          write({ type: "error", code: "R-MODEL", answer: dict.aiErrorModel, retryable: true });
        } catch {
          // Stream already closed.
        }
        telemetry = {
          action: "error",
          refusalCode: "R-MODEL",
          inputChars: 0,
          outputChars: 0,
          sourcesCount: 0,
          latencyMs: 0,
        };
        if (!(err instanceof AiError)) {
          // Log server-side only — never a stack trace to the client.
          console.error("POST /api/ai/chat stream failed", err);
        }
      } finally {
        clearInterval(ping);
        try {
          controller.close();
        } catch {
          // Already closed (client abort).
        }
        if (telemetry) {
          await writeAiTelemetry({ ...telemetryBase, ...telemetry });
        }
      }
    },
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
