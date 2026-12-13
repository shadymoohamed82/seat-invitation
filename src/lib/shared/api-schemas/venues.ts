/**
 * Request-body schemas for the venues API routes — the ONE schema
 * object each route validates with at runtime AND the OpenAPI
 * generator documents (scripts/openapi/). Extracted verbatim from
 * the route files for the OpenAPI contract (dual-instance rule:
 * spec schema = runtime validator, same object, no mixed tree).
 * Response schemas are NOT here: they live in scripts/openapi/
 * and are documentation-only (no transforms, never runtime-parsed).
 */
import { z } from "@/lib/zod";

export const visionBodySchema = z.object({
  // A data URL (the same upload pipeline as the venue photo: client
  // resize, 2 MB cap enforced again server-side in vision.ts).
  photo: z.string().max(2_000_000),
  description: z.string().max(500).optional(),
});
