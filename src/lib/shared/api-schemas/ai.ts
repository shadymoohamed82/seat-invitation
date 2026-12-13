/**
 * Request-body schemas for the ai API routes — the ONE schema
 * object each route validates with at runtime AND the OpenAPI
 * generator documents (scripts/openapi/). Extracted verbatim from
 * the route files for the OpenAPI contract (dual-instance rule:
 * spec schema = runtime validator, same object, no mixed tree).
 * Response schemas are NOT here: they live in scripts/openapi/
 * and are documentation-only (no transforms, never runtime-parsed).
 */
import { z } from "@/lib/zod";

export const organizeGuestsBodySchema = z.object({
  eventId: z.string().min(1),
  lines: z
    .array(z.object({ index: z.number().int().min(0), text: z.string().max(300) }))
    .min(1)
    .max(60),
});

export const organizeSuggestionSchema = z.object({
  suggestions: z.array(
    z.object({
      index: z.number().int().min(0),
      name: z.string().max(120).optional(),
      partySize: z.number().int().min(1).max(20).optional(),
      group: z.string().max(80).nullable().optional(),
      meal: z.string().max(60).nullable().optional(),
    }),
  ).max(60),
});
