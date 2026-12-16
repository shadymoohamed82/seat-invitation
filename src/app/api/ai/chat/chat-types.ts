/**
 * Shared types for the /api/ai/chat route modules (check6 slice A
 * extraction — verbatim from the former 1,389-line route.ts).
 * Route-adjacent on purpose: this is HTTP/SSE orchestration, not
 * AI-feature domain logic, so it does not widen the
 * @/features/ai public API (precedent: api/templates/access.ts).
 */
import type { getDict } from "@/lib/i18n";
import type { AiRefusalCode } from "@/features/ai";

export type ChatDict = ReturnType<typeof getDict>;

export type CreationTelemetry = {
  /** B3 — every creation-branch row is stage "event-create",
   * never "chat" (PROPOSAL §6.5). The stream's telemetryBase
   * carries "chat" for the writing path; this stage overrides
   * it in the `finally` spread. */
  stage: "event-create";
  action: "draft" | "refusal" | "error" | "partial" | "answer" | "proposal" | "create";
  refusalCode?:
    | AiRefusalCode
    | "R-QUOTA"
    | "R-MODEL"
    | "R-LANG"
    | "PICK_EVENT"
    | "R-CF"
    | "R-DEMO"
    | "R-SIGNIN"
    | "R-GOTO-NEW"
    | null;
  inputChars: number;
  outputChars: number;
  sourcesCount: number;
  latencyMs: number;
};

/** The stream's single telemetry row (B3: stage overrides per branch). */
export type ChatTelemetry = {
  stage?: "event-create" | "org-query";
  action: "draft" | "refusal" | "error" | "partial" | "answer" | "proposal" | "create";
  refusalCode?:
    | AiRefusalCode
    | "R-QUOTA"
    | "R-MODEL"
    | "R-LANG"
    | "PICK_EVENT"
    | "R-CF"
    | "R-DEMO"
    | "R-SIGNIN"
    | "R-GOTO-NEW"
    | null;
  inputChars: number;
  outputChars: number;
  sourcesCount: number;
  latencyMs: number;
  promptVersion?: string;
};
