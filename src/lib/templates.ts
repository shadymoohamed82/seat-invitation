/**
 * Legacy shim (step 2, feature boundaries): the template library now
 * lives in src/features/templates/. This file is ONLY re-exports from
 * that feature's public index — nothing else — so old import paths
 * keep working while callers move (scripts/check-feature-boundaries.mjs
 * enforces the shape, rule R5).
 *
 * Check7: the template types + snapshot schema moved to
 * src/lib/shared/template-types.ts, so every shared type-only caller
 * drained. It stays only for VALUE callers that cannot import the
 * feature: the AI feature (R3) and shared ai-create-merge (R5).
 * Delete it once those re-point, with the LEGACY_SHIMS entry.
 */
export {
  BUILTIN_TEMPLATE_KEYS,
  TEMPLATE_DEMO_MESSAGE,
  attachSourceEventNames,
  builtinTemplateId,
  builtinTemplateKey,
  createTemplateFromEvent,
  deleteTemplate,
  getBuiltinTemplate,
  getTemplate,
  isBuiltinTemplateId,
  listBuiltinTemplates,
  listTemplates,
  renameTemplate,
  templateSnapshotSchema,
  templateSummary,
} from "@/features/templates";
export type {
  BuiltinTemplateKey,
  EventTemplate,
  TemplateRuleSummary,
  TemplateSnapshot,
  TemplateSummary,
} from "@/features/templates";
