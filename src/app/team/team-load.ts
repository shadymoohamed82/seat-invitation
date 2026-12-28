/**
 * TeamPanel load shapes (silent-load siblings sweep).
 *
 * A 200 with the wrong shape is a failed load, not an empty team
 * list / member list and not a crash mid-render: these parsers
 * return null for anything the panel cannot honestly render, and
 * the panel shows the load-failed retry instead. Pure, so the
 * shape rules are testable without a browser.
 */
export type Role = "owner" | "admin" | "member" | "viewer";
export interface Workspace { id: string; name: string; role: Role }
export interface MyEvent { id: string; name: string; date: string; workspaceId: string | null }
export interface Member { accountId: string; role: Role; joinedAt: string; isSelf?: boolean; email?: string | null; displayName?: string | null; emailVerified?: boolean | null }
export interface TeamEvent { id: string; name: string; date: string }

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isRole = (v: unknown): v is Role =>
  v === "owner" || v === "admin" || v === "member" || v === "viewer";
const isWorkspace = (v: unknown): v is Workspace =>
  isRecord(v) && typeof v.id === "string" && typeof v.name === "string" && isRole(v.role);
const isMyEvent = (v: unknown): v is MyEvent =>
  isRecord(v) && typeof v.id === "string" && typeof v.name === "string";
const isMember = (v: unknown): v is Member =>
  isRecord(v) && typeof v.accountId === "string" && isRole(v.role) &&
  typeof v.joinedAt === "string" &&
  (v.email === undefined || v.email === null || typeof v.email === "string") &&
  (v.emailVerified === undefined || v.emailVerified === null || typeof v.emailVerified === "boolean") &&
  (v.displayName === undefined || v.displayName === null || typeof v.displayName === "string");
const isTeamEvent = (v: unknown): v is TeamEvent =>
  isRecord(v) && typeof v.id === "string" && typeof v.name === "string";

export function parseWorkspacesPayload(
  data: unknown,
): { workspaces: Workspace[]; myEvents: MyEvent[] } | null {
  if (!isRecord(data)) return null;
  if (!Array.isArray(data.workspaces) || !data.workspaces.every(isWorkspace)) return null;
  if (!Array.isArray(data.myEvents) || !data.myEvents.every(isMyEvent)) return null;
  return { workspaces: data.workspaces, myEvents: data.myEvents };
}

export function parseDetailPayload(
  data: unknown,
): { members: Member[]; events: TeamEvent[] } | null {
  if (!isRecord(data)) return null;
  if (!Array.isArray(data.members) || !data.members.every(isMember)) return null;
  if (!Array.isArray(data.events) || !data.events.every(isTeamEvent)) return null;
  return { members: data.members, events: data.events };
}

/**
 * Selection after a (re)load: keep the current team while it still
 * exists; a team that vanished from the list (deleted elsewhere)
 * must not leave the panel pointing at nothing with an invisible
 * detail failure — fall back to the first team, or none.
 */
export function nextSelected(
  current: string | null,
  workspaces: readonly Workspace[],
): string | null {
  if (current && workspaces.some((w) => w.id === current)) return current;
  return workspaces[0]?.id ?? null;
}

/** An invite link only from a real path — never "originundefined". */
export function inviteLinkFrom(origin: string, data: unknown): string | null {
  if (!isRecord(data)) return null;
  const path = data.invitePath;
  if (typeof path !== "string" || !path.startsWith("/")) return null;
  return `${origin}${path}`;
}
