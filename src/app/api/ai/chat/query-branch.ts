/**
 * Stage 3 organizer-query branch of /api/ai/chat (check6 slice A
 * extraction — verbatim body from route.ts; telemetry assignment
 * became the return value). Deterministic tools, cited numbers;
 * the model may only reword under exact-number validation.
 */
import { isRateLimited } from "@/lib/rate-limit";
import {
  countBudgetCall,
  isCrossEventIntent,
  orgQueryPhrasingProvider,
  ORG_QUERY_PROMPT_VERSION,
  phraseOrganizerAnswer,
  runOrganizerQuery,
  shouldShed,
  type AiLanguage,
  type AiScope,
  type ChatFrame,
  type OrgQueryIntent,
} from "@/features/ai";
import type { ChatDict, ChatTelemetry } from "./chat-types";

export async function runQueryBranch(args: {
  write: (frame: ChatFrame) => void;
  scope: AiScope;
  dict: ChatDict;
  language: AiLanguage;
  message: string;
  queryIntent: OrgQueryIntent;
  degraded: boolean;
}): Promise<ChatTelemetry> {
  const { write, scope, dict, language, message, queryIntent, degraded } = args;
  const startedAt = Date.now();
  const answerLine = (text: string, sources: string[] = [], promptVersion?: string): ChatTelemetry => {
    if (sources.length > 0) write({ type: "sources", sources });
    write({ type: "text-delta", text });
    write({ type: "done", validated: true, answerKind: "query", text });
    return {
      stage: "org-query",
      action: "answer",
      refusalCode: null,
      inputChars: message.length,
      outputChars: text.length,
      sourcesCount: sources.length,
      latencyMs: Date.now() - startedAt,
      ...(promptVersion ? { promptVersion } : {}),
    };
  };
  const orgLimited = await isRateLimited(
    `ai-org-query:${scope.accountId ?? scope.scopeHash}`,
    "aiOrgQuery",
  );
  if (orgLimited.limited) {
    write({ type: "error", code: "R-QUOTA", answer: dict.aiErrorQuota, retryable: false });
    return {
      stage: "org-query",
      action: "refusal",
      refusalCode: "R-QUOTA",
      inputChars: 0,
      outputChars: 0,
      sourcesCount: 0,
      latencyMs: Date.now() - startedAt,
    };
  }
  if (scope.kind === "demo" || scope.kind === "preview") {
    // Demo query OFF (D-AI6): sample counts never answer.
    return answerLine(dict.aiPanelDemoQueryBody);
  }
  if (isCrossEventIntent(queryIntent) && !scope.accountId) {
    return answerLine(dict.aiQuerySignIn);
  }
  try {
    const result = await runOrganizerQuery(
      queryIntent,
      { accountId: scope.accountId, eventId: scope.eventId },
      language,
    );
    if (result.kind === "answer") {
      // Model phrasing over the deterministic cited body
      // (slice 4): numbers/names validated exact, sources
      // appended deterministically; budget-guard shed, no
      // key, provider failure or invalid rewrite all fall
      // back to the template answer. Demo/preview/deputy
      // never reach here (refused above / in scope).
      const provider = shouldShed("org-query", degraded)
        ? null
        : orgQueryPhrasingProvider();
      if (provider) await countBudgetCall();
      const phrased = await phraseOrganizerAnswer(
        result.answer,
        language,
        provider,
      );
      return answerLine(
        phrased.text,
        result.answer.sources,
        phrased.phrased ? ORG_QUERY_PROMPT_VERSION : undefined,
      );
    } else if (result.kind === "pick-event") {
      write({ type: "refusal", refusalCode: "PICK_EVENT", answer: dict.aiPanelPickEvent });
      return {
        stage: "org-query",
        action: "refusal",
        refusalCode: "PICK_EVENT",
        inputChars: 0,
        outputChars: 0,
        sourcesCount: 0,
        latencyMs: Date.now() - startedAt,
      };
    } else {
      // No own event matched (incl. cross-account ids):
      // empty, never another tenant's numbers.
      return answerLine(dict.aiPanelNotYet);
    }
  } catch {
    // DB failure: fail closed, never a partial number.
    write({ type: "error", code: "R-QUOTA", answer: dict.aiErrorQuota, retryable: false });
    return {
      stage: "org-query",
      action: "error",
      refusalCode: "R-QUOTA",
      inputChars: 0,
      outputChars: 0,
      sourcesCount: 0,
      latencyMs: Date.now() - startedAt,
    };
  }
}
