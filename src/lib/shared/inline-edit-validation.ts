/**
 * Tap-to-type inline editing (slice D) — pure validation mirroring
 * the server schemas (nameSchema / inviteTextSchema /
 * futureEventDateSchema in src/lib/sanitize.ts). The server stays
 * the authority; this only stops a doomed request and gives the
 * reason in the organizer's language before anything is sent.
 */
export type InlineFieldId = "name" | "date" | "inviteText";
export type InlineError =
  | "name-required" | "name-too-long" | "text-too-long"
  | "date-invalid" | "date-past";

export type InlineValidation =
  | { ok: true; localValue: string; patch: Record<string, string | null> }
  | { ok: false; error: InlineError };

/** Validate one tapped field; `now` is injectable for tests. */
export function validateInlineField(
  field: InlineFieldId, raw: string, now: Date = new Date(),
): InlineValidation {
  if (field === "name") {
    const value = raw.trim();
    if (!value) return { ok: false, error: "name-required" };
    if (value.length > 120) return { ok: false, error: "name-too-long" };
    return { ok: true, localValue: value, patch: { name: value } };
  }
  if (field === "inviteText") {
    const value = raw.trim();
    if (value.length > 200) return { ok: false, error: "text-too-long" };
    return { ok: true, localValue: value, patch: { inviteText: value || null } };
  }
  const when = new Date(raw);
  if (!raw || Number.isNaN(when.getTime())) return { ok: false, error: "date-invalid" };
  if (when.getTime() < now.getTime()) return { ok: false, error: "date-past" };
  return { ok: true, localValue: raw, patch: { date: when.toISOString() } };
}

/** The patch that restores a previous local value (undo). */
export function undoPatch(
  field: InlineFieldId, previousLocal: string,
): Record<string, string | null> {
  if (field === "date") return { date: new Date(previousLocal).toISOString() };
  if (field === "inviteText") return { inviteText: previousLocal || null };
  return { name: previousLocal };
}
