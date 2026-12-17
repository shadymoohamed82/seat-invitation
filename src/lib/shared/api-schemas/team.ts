/**
 * Request-body schemas for the team workspace routes (premium
 * slice 3, flag TEAM_WORKSPACES off default). Strict objects:
 * no mass assignment — account/workspace ids in a body are never
 * trusted; the caller comes from the session, ids from the path
 * inside caller-scoped queries (guardrails §3/§4).
 */
import { z } from "@/lib/zod";
import { emailSchema } from "@/lib/sanitize";

export const createWorkspaceBodySchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
});
export const createInviteBodySchema = z.strictObject({
  role: z.enum(["admin", "member", "viewer"]),
  // Same normalization as accounts: trim + lower-case, so an
  // invite typed "Dana@Example.com" matches dana@example.com.
  email: emailSchema.nullable().optional(),
});
export const acceptInviteBodySchema = z.strictObject({
  token: z.string().min(16).max(200),
});
export const assignWorkspaceBodySchema = z.strictObject({
  workspaceId: z.string().min(1).max(100).nullable(),
});
export const changeMemberRoleBodySchema = z.strictObject({
  // "owner" is deliberately absent: ownership is never granted by a
  // role edit (transfer is its own ceremony).
  role: z.enum(["admin", "member", "viewer"]),
});
export const renameWorkspaceBodySchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
});
export const transferWorkspaceBodySchema = z.strictObject({
  transferToAccountId: z.string().min(1).max(100),
});
/** PATCH one workspace: rename XOR transfer — never both at once. */
export const patchWorkspaceBodySchema = z.union([
  renameWorkspaceBodySchema,
  transferWorkspaceBodySchema,
]);
