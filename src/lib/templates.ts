/**
 * Legacy shim (step 2, feature boundaries): the template library now
 * lives in src/features/templates/. This file is ONLY re-exports from
 * that feature's public index — nothing else — so old import paths
 * keep working while callers move (scripts/check-feature-boundaries.mjs
 * enforces the shape, rule R5).
 *
 * It stays because its callers cannot import the feature yet:
 * shared lib/components import only TYPES through it (R5), and the
 * AI feature imports values through it (R3 — a feature never imports
 * another feature). Delete it once the last caller re-points, and
 * remove the LEGACY_SHIMS entry with it.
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
