/**
 * Team-viewer guest redaction — shared leaf, one definition for
 * every "view"-level payload that carries guest rows (main event
 * GET, approvals queue). A viewer observes the night; guest tokens
 * (impersonation), entry codes (door credential), phones, notes
 * and answers are working credentials/private data of the people
 * running it, never an observer's (export is denied to viewers
 * for the same reason). Member/admin/owner/deputy/host keep the
 * full working payload — callers redact only for a team viewer.
 */
export interface ViewerRedactableGuest {
  token: string | null;
  entryCode: string | null;
  phone: string | null;
  note: string | null;
  answers: Record<string, string> | null;
}

export function isTeamViewer(role: unknown, teamRole: unknown): boolean {
  return role === "team" && teamRole === "viewer";
}

export function redactGuestForViewer<T extends ViewerRedactableGuest>(guest: T): T {
  return { ...guest, token: null, entryCode: null, phone: null, note: null, answers: null };
}
