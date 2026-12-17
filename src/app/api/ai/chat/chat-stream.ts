/**
 * SSE stream shell for /api/ai/chat (check6 slice A extraction —
 * verbatim from route.ts): frame writer, ping, R-INJ burst guard,
 * branch dispatch (creation → organizer query → writing), and
 * exactly one telemetry row written after the stream ends,
 * aborts, or errors (D-SH10). Claims are never refunded on abort.
 */
import type { NextRequest } from "next/server";
import type { z } from "zod";
import { enforceRateLimit } from "@/lib/api";
import { logError } from "@/lib/logger";
import {
  AiError,
  chatFrameToSse,
  classifyCreateIntent,
  detectInjection,
  writeAiTelemetry,
  type AiLanguage,
  type AiScope,
  type ChatFrame,
  type OrgQueryIntent,
  type aiChatBodySchema,
} from "@/features/ai";
import { runCreationBranch } from "./creation-branch";
import { runQueryBranch } from "./query-branch";
import { runWritingBranch } from "./writing-branch";
import type { ChatDict, ChatTelemetry } from "./chat-types";

export function createChatStream(args: {
  req: NextRequest;
  data: z.infer<typeof aiChatBodySchema>;
  scope: AiScope;
  dict: ChatDict;
  language: AiLanguage;
  degraded: boolean;
  isQueryTurn: boolean;
  queryIntent: OrgQueryIntent | null;
  model: string;
}): ReadableStream<Uint8Array> {
  const { req, data, scope, dict, language, degraded, isQueryTurn, queryIntent } = args;
  const telemetryBase = {
    stage: "chat" as const,
    scope,
    eventId: scope.eventId,
    model: args.model,
  };
  let telemetry: ChatTelemetry | null = null;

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
        const injRefusal = async (): Promise<ChatTelemetry> => {
          const burst = await enforceRateLimit(req, "aiInjBurst", `ai-inj:${scope.scopeHash}`);
          if (burst) {
            // The burst IS the quota state: the client shows the
            // resting screen (no Try again), not a silent close.
            write({ type: "error", code: "R-QUOTA", answer: dict.aiErrorQuota, retryable: false });
            return {
              action: "refusal",
              refusalCode: "R-QUOTA",
              inputChars: 0,
              outputChars: 0,
              sourcesCount: 0,
              latencyMs: 0,
            };
          }
          write({ type: "refusal", refusalCode: "R-INJ", answer: dict.aiRefusalRInj });
          return {
            action: "refusal",
            refusalCode: "R-INJ",
            inputChars: 0,
            outputChars: 0,
            sourcesCount: 0,
            latencyMs: 0,
          };
        };

        const message = data.message.trim();

        // -- R-INJ on the host's own line (before classification:
        // an injection is refused whatever it pretends to ask for).
        // Moved before the writing context: the creation branch
        // below runs before any context is built, and an injection
        // must never reach it either.
        if (detectInjection(message) || detectInjection(data.variation?.extraLine)) {
          telemetry = await injRefusal();
          return;
        }

        // -- Event creation branch (D-EC1–D-EC16). Before R-1X and
        // before the writing context: a creation message names the
        // host's NEW event (R-1X must never refuse it), and the
        // writing context (PICK_EVENT / R-EMPTY) does not apply to
        // a creation flow. The branch writes its own frames +
        // telemetry and returns; the writing path below never runs
        // for a creation turn.
        const priorSlots = data.createSlots ?? {};
        const hasSlots = Object.keys(priorSlots).length > 0;
        // A non-empty prior IS a creation turn: the client only
        // sends createSlots for creation continuations (a bare
        // "March 20, 2027" answer to the date question carries no
        // creation verb — without this, multi-turn creation would
        // fall through to the writing path and answer notYet).
        if (
          data.chipValue !== undefined ||
          hasSlots ||
          classifyCreateIntent(message, language, hasSlots)
        ) {
          telemetry = await runCreationBranch({
            write,
            scope,
            dict,
            language,
            message,
            priorSlots,
            chipValue: data.chipValue,
            lastQuestion: data.lastQuestion,
            degraded,
            signal: req.signal,
          });
          return;
        }

        // -- Stage 3 organizer query (slice 4). Deterministic tools,
        // cited numbers; the model may only reword the body under
        // exact-number validation (template fallback). Writing
        // intent already won above (isQueryTurn); R-INJ ran before
        // classification, so injection never reaches a tool.
        if (isQueryTurn && queryIntent) {
          telemetry = await runQueryBranch({
            write,
            scope,
            dict,
            language,
            message,
            queryIntent,
            degraded,
          });
          return;
        }

        telemetry = await runWritingBranch({
          write,
          scope,
          dict,
          language,
          message,
          data,
          degraded,
          signal: req.signal,
          injRefusal,
        });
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
          // Log server-side only — never a stack trace to the client,
          // and never the raw error object to the log either (privacy
          // slice A): a provider error can embed prompt/guest data.
          // The structured funnel redacts credential/personal shapes
          // from the message; only the error class rides in meta.
          logError("ai.chat.stream_failed", {
            route: "POST /api/ai/chat",
            code: "INTERNAL_ERROR",
            message: err instanceof Error ? err.message.slice(0, 1000) : "Unknown error",
            meta: { errorName: err instanceof Error ? err.name : "Unknown" },
          });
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
  return stream;
}
