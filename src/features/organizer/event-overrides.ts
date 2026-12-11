/**
 * Per-event organizer-identity overrides (Phase 4, Direction 1+2,
 * step O5 — migration 019).
 *
 * Step 1 (feature boundaries): moved verbatim from
 * src/lib/event-identity-overrides.ts, renamed by responsibility
 * (event-identity-overrides.ts -> event-overrides.ts). Same model,
 * same upsert, same read path.
 *
 * THE MODEL — one row per event that overrides anything, in
 * `event_identity_overrides` (event_id PK + FK to events(id) ON
 * DELETE CASCADE). No row = "use the organizer default" (decision
 * D7: profile changes apply live at read time to events without
 * overrides). A PUT that clears every field deletes the row, so
 * "no row" always means "no overrides" — there is never a row of
 * all-NULLs to confuse the reader.
 *
 * THE FIELDS — NULL in every field is "use organizer default":
 * - showOnInvitations (boolean|null): the per-event hide. False
 *   hides the host line on this event's invitation and entry card.
 * - displayName / displayNameAr (string|null): a custom host name
 *   for this event, EN + AR separately entered, validated with the
 *   profile's own script rule (the exported profileNameField) — a
 *   custom name can never be wrong-script where the profile name
 *   cannot.
 * - markMode ('default'|'monogram'|'none'|null): the mark
 *   SELECTION for this event. There is no per-event image upload
 *   and no per-event mark storage — 'default' is the organizer
 *   default (logo or monogram), 'monogram' is monogram only,
 *   'none' is hidden.
 *
 * UPSERT (no ON CONFLICT — the organizer-profiles precedent):
 * UPDATE-then-INSERT, with a UNIQUE retry for a lost race. A PUT
 * of all-NULLs deletes the row instead of storing it.
 *
 * READ PATH (D7): `resolveEffectiveIdentityForEvent` is the one
 * read path the guest payload and the Settings API share — the
 * demo never shows an organizer identity (explicit guard, like
 * resolveOrganizerProfileForEvent), unclaimed events have no owner
 * and no profile, and a claimed event whose owner never filled a
 * profile resolves to null (fall back to today's per-event
 * values). Profile edits propagate to live links: the resolution
 * happens at read time, so a link always shows the latest version
 * and never needs re-sending.
 *
 * AUDIT: override changes are event-scoped settings changes, so
 * they write to audit_log WITH the event id (unlike the
 * account-level profile change, which carries event_id NULL).
 * The detail carries no values (no names) — just created/updated/
 * cleared.
 */
import { z } from "@/lib/zod";
import { getDb, nowIso, row } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { isDemoEvent } from "@/lib/host-auth";
// profileNameField lives in the shared profile schema (1c): this
// leaf and profiles.ts both need it, and feature leaves cannot
// import each other's values (see the index header).
import { profileNameField } from "@/lib/shared/organizer-profile-schema";
import type {
  EffectiveOrganizerIdentity,
  EventIdentityOverride,
} from "./index";
// resolveOrganizerProfileForEvent is NOT imported here — it arrives
// as a factory parameter (see createEffectiveIdentityResolver),
// wired by the index.
import type { PublicOrganizerProfile } from "./index";

/** The PUT body: every field optional + nullable (a PUT replaces the override). */
export const eventIdentityOverrideInputSchema = z.object({
  showOnInvitations: z.boolean().nullable().optional(),
  displayName: profileNameField("en"),
  displayNameAr: profileNameField("ar"),
  markMode: z.enum(["default", "monogram", "none"]).nullable().optional(),
});

export type EventIdentityOverrideInput = z.infer<typeof eventIdentityOverrideInputSchema>;

function mapOverride(r: Record<string, unknown>): EventIdentityOverride {
  const show = r.show_on_invitations as number | null;
  const mark = r.mark_mode as string | null;
  return {
    showOnInvitations: show === null ? null : show !== 0,
    displayName: (r.display_name as string | null) ?? null,
    displayNameAr: (r.display_name_ar as string | null) ?? null,
    markMode:
      mark === "monogram" || mark === "none" || mark === "default" ? mark : null,
  };
}

/** This event's override row, or null when the event uses the organizer default. */
export async function getEventIdentityOverrides(
  eventId: string,
): Promise<EventIdentityOverride | null> {
  const found = row<Record<string, unknown>>(
    await (await getDb())
      .prepare(`SELECT * FROM event_identity_overrides WHERE event_id = ?`)
      .get(eventId),
  );
  return found ? mapOverride(found) : null;
}

/**
 * Create, replace or clear an event's overrides (a PUT replaces the
 * whole override — every field the client omits reads as NULL, i.e.
 * "use organizer default"). A PUT of all-NULLs deletes the row:
 * there is never a stored row that changes nothing. Returns the
 * stored override, or null when the row was cleared / never existed.
 */
export async function upsertEventIdentityOverrides(
  eventId: string,
  input: EventIdentityOverrideInput,
): Promise<{ overrides: EventIdentityOverride | null; cleared: boolean }> {
  const db = await getDb();
  const now = nowIso();
  const showOnInvitations = input.showOnInvitations ?? null;
  const displayName = input.displayName ?? null;
  const displayNameAr = input.displayNameAr ?? null;
  const markMode = input.markMode ?? null;

  const allNull =
    showOnInvitations === null &&
    displayName === null &&
    displayNameAr === null &&
    markMode === null;
  if (allNull) {
    const deleted = (
      await db
        .prepare(`DELETE FROM event_identity_overrides WHERE event_id = ?`)
        .run(eventId)
    ).changes;
    if (deleted > 0) {
      await recordAudit(eventId, "event_identity_overrides_changed", "host", "Event identity overrides cleared");
    }
    return { overrides: null, cleared: true };
  }

  const update = async (): Promise<number> =>
    (
      await db
        .prepare(
          `UPDATE event_identity_overrides SET show_on_invitations = ?, display_name = ?, display_name_ar = ?, mark_mode = ?, updated_at = ? WHERE event_id = ?`,
        )
        .run(
          showOnInvitations === null ? null : showOnInvitations ? 1 : 0,
          displayName,
          displayNameAr,
          markMode,
          now,
          eventId,
        )
    ).changes;

  if ((await update()) > 0) {
    await recordAudit(eventId, "event_identity_overrides_changed", "host", "Event identity overrides updated");
    const overrides = await getEventIdentityOverrides(eventId);
    if (!overrides) throw new Error("Event identity overrides could not be read after update");
    return { overrides, cleared: false };
  }
  try {
    await db
      .prepare(
        `INSERT INTO event_identity_overrides (event_id, show_on_invitations, display_name, display_name_ar, mark_mode, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        eventId,
        showOnInvitations === null ? null : showOnInvitations ? 1 : 0,
        displayName,
        displayNameAr,
        markMode,
        now,
        now,
      );
  } catch (err) {
    // Lost race: another writer created the row between our UPDATE
    // and INSERT — the UNIQUE (PK) backstop fired, so update the
    // row they created instead of failing the host's save (the
    // organizer-profiles upsert precedent).
    if (/UNIQUE|duplicate key/i.test(err instanceof Error ? err.message : "")) {
      await update();
      await recordAudit(eventId, "event_identity_overrides_changed", "host", "Event identity overrides updated");
      const overrides = await getEventIdentityOverrides(eventId);
      if (!overrides) throw new Error("Event identity overrides could not be read after update");
      return { overrides, cleared: false };
    }
    throw err;
  }
  await recordAudit(eventId, "event_identity_overrides_changed", "host", "Event identity overrides created");
  const overrides = await getEventIdentityOverrides(eventId);
  if (!overrides) throw new Error("Event identity overrides could not be read after creation");
  return { overrides, cleared: false };
}

/**
 * The effective identity for one event, guest-safe — or null.
 * The one read path the guest payload and the Settings API share:
 * demo → null by explicit guard, unclaimed → null (no owner, no
 * profile), claimed without a profile → null. An event WITH an
 * override still resolves through its owner's profile for every
 * field it does not override — and a profile change never
 * retro-changes an overridden field (the resolver's pair rule).
 *
 * A FACTORY, not a plain function: the resolver needs the profile
 * reader (profiles.ts) and the effective-identity resolver
 * (identity-resolution.ts) as values, and the boundary checker
 * forbids feature leaves from importing each other's values — so
 * this leaf takes both as parameters and the feature index wires
 * them together (the ai-assistant composition-root precedent).
 * Callers use the composed `resolveEffectiveIdentityForEvent`
 * from the feature index; its signature is unchanged.
 */
export function createEffectiveIdentityResolver(
  resolveProfile: (
    eventId: string,
  ) => Promise<PublicOrganizerProfile | null>,
  resolveEffective: (
    profile: PublicOrganizerProfile | null,
    override: EventIdentityOverride | null,
  ) => EffectiveOrganizerIdentity | null,
): (eventId: string) => Promise<EffectiveOrganizerIdentity | null> {
  return async (eventId: string) => {
    if (isDemoEvent(eventId)) return null;
    const profile = await resolveProfile(eventId);
    if (!profile) return null;
    const overrides = await getEventIdentityOverrides(eventId);
    return resolveEffective(profile, overrides);
  };
}
