/**
 * AI feature — public API (feature-boundary rule). This index.ts is
 * the ONLY import surface of the AI feature; it is a pure re-export
 * surface with no implementations (feature-boundaries row 7 — the
 * old 983-line god module is split into leaves).
 *
 * Leaves (only this index imports them, R2; none imports this index
 * back — shared vocabulary lives in `@/lib/ai-types`, frames in
 * `@/lib/ai-chat-frames`, the minimisation strip in
 * `@/lib/ai-strip`, test seams in `@/lib/ai-test-seam`):
 * - validator.ts — output validator (validateDraft)
 * - prompt.ts — write-v1 prompt builder
 * - text-provider.ts — Gemini text provider + guest-Q&A provider
 * - scope-context.ts — AiScope resolution + writing context
 * - telemetry.ts — ai_requests telemetry + daily budget guard
 * - chat.ts — assistant-panel streaming backend
 * - query.ts — Stage 3 organizer data-query (allowlisted tools,
 *   deterministic cited answers, no model in the number path)
 * - query-phrasing.ts — model rewording of the deterministic body,
 *   validated (numbers/names exact) with template fallback
 * - create.ts — event-creation conversation (never writes; the
 *   write half is POST /api/ai/create after one host tap)
 *
 * Two directories by design (D-FB2): `ai` is the server core,
 * `ai-assistant` the client shell; they never import each other
 * (R3) — shared contracts live in `src/lib/ai-*.ts`.
 */
export {
  AiError,
  AI_TEXT_TIMEOUT_MS,
  DRAFT_WORD_CAPS,
  INVITATION_MAX_CHARS,
  WRITE_PROMPT_VERSION,
  aiBudgetGuardThreshold,
  aiDailyBudgetRpd,
  guestPlaceholder,
  scopeHashFor,
  type AiKind,
  type AiLanguage,
  type AiRefusalCode,
  type AiScope,
  type AiTone,
  type DraftFacts,
  type TextProvider,
  type WritingFacts,
} from "@/lib/ai-types";
export { stripPII, containsInventedContact, detectInjection } from "@/lib/ai-strip";
export {
  classifyWritingRequest,
  detectNamedGuestRequest,
  detectOtherEventRequest,
  type WritingRequest,
} from "@/lib/ai-classify";
export type {
  ChatCreateSummary,
  ChatDoneFrame,
  ChatErrorFrame,
  ChatFrame,
  ChatProgressFrame,
  ChatProposalRowFrame,
  ChatRefusalFrame,
  ChatSourcesFrame,
  ChatTextDeltaFrame,
} from "@/lib/ai-chat-frames";
export {
  countWords,
  truncateAtSentence,
  validateDraft,
  type ValidatedDraft,
} from "./validator";
export { buildWritePrompt } from "./prompt";
export {
  AI_NO_KEY_MESSAGE,
  GeminiTextProvider,
  defaultTextProvider,
  guestQaProvider,
  orgQueryPhrasingProvider,
} from "./text-provider";
export {
  aiScopeMissingResponse,
  buildWritingContext,
  ownedTemplateInviteText,
  resolveAiScope,
  type EventContextRow,
  type ScopeResult,
  type WritingContext,
  type WritingIdentityResolvers,
} from "./scope-context";
export {
  budgetCounterKey,
  budgetGuardTripped,
  countBudgetCall,
  scopeKindForTelemetry,
  writeAiTelemetry,
  type AiTelemetry,
} from "./telemetry";
export {
  createChatModel,
  pruneAiRequests,
  resolveChatScope,
  runChatStream,
  shouldShed,
  chatFrameToSse,
  type AiCapabilityClass,
  type ChatRunResult,
  type ChatStreamInput,
} from "./chat";
export {
  ORG_QUERY_PROMPT_VERSION,
  phraseOrganizerAnswer,
  validatePhrasing,
  type PhrasableAnswer,
  type PhrasedAnswer,
} from "./query-phrasing";
export {
  classifyOrganizerQuery,
  isCrossEventIntent,
  queryBeatsWriting,
  runOrganizerQuery,
  type OrgQueryAnswer,
  type OrgQueryIntent,
  type OrgQueryResult,
  type OrgQueryScope,
} from "./query";
export {
  aiChatBodySchema,
  aiCreateBodySchema,
  createProposalSchema,
  createSlotsSchema,
  CREATE_DEFAULT_MEALS,
  CREATE_DEFAULT_MEAL_AR,
  CREATE_DEFAULT_TIME,
  CREATE_EVENT_TYPES,
  CREATE_MEAL_CHOICES,
  type AiCreateChip,
  type AiCreateEventType,
  type AiCreateMeals,
  type AiCreateProposal,
  type AiCreateRowKey,
  type AiCreateSlots,
  type AiCreateSummaryParts,
} from "@/lib/ai-create-schema";
export {
  classifyCreateIntent,
  detectBareAffirmation,
  detectCreateAsOtherRequest,
  detectForbiddenFieldRequest,
  detectPastLookupRequest,
  detectWantsProposal,
  matchVenueByName,
  resolveCreateDate,
  resolveCreateTime,
  saturdaysOfMonth,
  seatingForVenue,
} from "@/lib/ai-create-resolve";
// Check8 slice B: applyCreateChipValue / isBuiltInVenueId /
// loadCreateContext / loadOwnedTemplate / resolveOwnTemplateByName
// moved to app composition (src/app/api/ai/create-composition.ts)
// — they read seating + organizer + templates together, which no
// feature or shared module may import. Not re-exported here.
export {
  applyTemplateBase,
  buildCreatePrompt,
  createExtractionSchema,
  mergeCreateSlots,
  templateCreateFields,
  type AiCreateExtraction,
  type CreateMergeResult,
  type CreatePromptContext,
} from "@/lib/ai-create-merge";
export {
  assembleCreateProposal,
  buildSafeCreatePrompt,
  createPresetFor,
  createPresetSkipsSlot,
  assemblePartialProposal,
  missingCreateSlots,
  proposalToCreateInput,
  recordMintedCreateKey,
  runCreateProposalStream,
  summarizeCreateSlots,
  validateCreateProposal,
  type CreateStreamInput,
  type CreateStreamOutcome,
} from "./create";


