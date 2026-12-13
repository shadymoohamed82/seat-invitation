/**
 * Request-body schemas for the auth API routes — the ONE schema
 * object each route validates with at runtime AND the OpenAPI
 * generator documents (scripts/openapi/). Extracted verbatim from
 * the route files for the OpenAPI contract (dual-instance rule:
 * spec schema = runtime validator, same object, no mixed tree).
 * Response schemas are NOT here: they live in scripts/openapi/
 * and are documentation-only (no transforms, never runtime-parsed).
 */
import { z } from "@/lib/zod";
import { emailSchema, passwordSchema } from "@/lib/sanitize";

export const loginBodySchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  deviceLabel: z.string().max(120).optional(),
});

export const registerBodySchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  deviceLabel: z.string().max(120).optional(),
});

export const resetPasswordBodySchema = z.object({
  email: emailSchema,
  resetCode: z.string().min(1).max(40),
  newPassword: passwordSchema,
});
