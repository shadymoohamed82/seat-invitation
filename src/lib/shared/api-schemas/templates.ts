/**
 * Request-body schemas for the templates API routes — the ONE schema
 * object each route validates with at runtime AND the OpenAPI
 * generator documents (scripts/openapi/). Extracted verbatim from
 * the route files for the OpenAPI contract (dual-instance rule:
 * spec schema = runtime validator, same object, no mixed tree).
 * Response schemas are NOT here: they live in scripts/openapi/
 * and are documentation-only (no transforms, never runtime-parsed).
 */
import { z } from "@/lib/zod";
import { idSchema, nameSchema } from "@/lib/sanitize";

export const templateRenameBodySchema = z.object({
  name: nameSchema,
  eventId: idSchema.optional(),
});

export const templateCreateBodySchema = z.object({
  eventId: idSchema,
  name: nameSchema,
});
