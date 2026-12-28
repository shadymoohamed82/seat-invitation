/**
 * Event settings + numbers deadline (feature boundaries row 5,
 * slice 5C; plan E6, Groups G + K remainder) — extracted from the
 * events hub (events.ts) inside the feature, behind the public
 * index. updateEventSettings splits into validateSettingsPatch /
 * buildSettingsUpdate(patch, current) / auditSettingsChange, in
 * the original validation and audit order; the meal-AR padding
 * reuses shared repairMealArabic (E4 seam) and the door-mode lock
 * reuses shared countDoorCheckins (E2 dedupe D7).
 *
 * Sibling wiring: getEvent / hashDoorPin live in event-read.ts
 * (Group B remainder) and are direct sibling imports (check6
 * internal-module concept). The bindings resolve at call time,
 * never at module load.
 *
 * Server-only: imports the database — client components must
 * never import the feature index that re-exports this (1d lesson).
 */
import { getDb, row, rows } from "@/lib/db";
import { recordAudit, type AuditEntry } from "@/lib/audit";
import { countDoorCheckins } from "@/lib/shared/door-checkins";
import { repairMealArabic } from "@/lib/shared/event-row";
import { getEvent, hashDoorPinSecure } from "./event-read";
import type { DoorMode, Event, HallSection, LinkMode, VenueTheme } from "@/lib/types";
import { validateHallSections } from "@/lib/shared/hall-sections";

/** The settings patch — only the fields the caller actually sent
 * are updated; everything else keeps its current value. */
interface EventSettingsPatch {
  name?: string;
  date?: string;
  linkMode?: LinkMode;
  generalOpen?: boolean;
  seatCap?: number | null;
  mealOptions?: string[];
  mealOptionsAr?: string[];
  customQuestions?: string[];
  inviteText?: string | null;
  themeOverride?: VenueTheme | null;
  /** v2.5 (B): door PIN — a string sets it, null clears it. */
  doorPin?: string | null;
  /** v2.6 (P1-4): venue-numbers deadline (ISO date-time, null clears it). */
  numbersDeadline?: string | null;
  /** v2.7 (control dial): "instant" or "approval". */
  pickMode?: "instant" | "approval";
  /**
   * Per-event door mode (full-team round, Phase 2, door mode —
   * design §1 + §7). 'qr' or 'name-list'. Changeable until the
   * first check-in of the event, then locked (see the lock in
   * validateSettingsPatch): a mid-night switch would leave the
   * door team working one rule while guests arrive under another.
   * Entry codes never change on a mode switch — the mode is a door
   * rule, not a credential rotation — so no guest loses their seat
   * or link.
   */
  doorMode?: DoorMode;
  /** v2.7 (door tool): host-set approval expectation, free text. */
  approvalExpectation?: string | null;
  /** v2.8 Wave 2 (control dial): auto-approve clean picks. */
  autoApproveClean?: boolean;
  /**
   * Full-team round, Phase 2, feature #3: what the numbers
   * deadline does to still-waiting seat requests — "decline"
   * (default) or "approve-clean". Any other value is refused
   * here, never stored.
   */
  deadlineDisposition?: "decline" | "approve-clean";
  /** Wave 4 Slice 4: walk-in policy (host choice, safe default). */
  walkinPolicy?: "host-decides" | "door-admits" | "closed";
  /** E11: separated halls on (the pair) / off (null). Assignments stay stored when off. */
  hallSections?: unknown; // validated by validateHallSections
}

export async function updateEventSettings(
  eventId: string,
  patch: EventSettingsPatch,
  actor: AuditEntry["actor"] = "host",
): Promise<Event> {
  const db = await getDb();
  const current = await getEvent(eventId);
  if (!current) throw new Error("Event not found");
  await validateSettingsPatch(eventId, patch, current);
  const { sets, values } = await buildSettingsUpdate(patch, current);
  if (sets.length > 0) {
    await db.prepare(`UPDATE events SET ${sets.join(", ")} WHERE id = ?`).run(
      ...values,
      eventId,
    );
    await auditSettingsChange(eventId, patch, current, actor);
  }
  const updated = await getEvent(eventId);
  if (!updated) throw new Error("Event update failed");
  return updated;
}

/**
 * Refuse a bad patch before any write, in the original order:
 * pickMode, then doorMode (value + mid-night lock), then
 * deadlineDisposition. A direct API call cannot bypass the UI
 * either — the checks run inside this same call.
 */
async function validateSettingsPatch(
  eventId: string,
  patch: EventSettingsPatch,
  current: Event,
): Promise<void> {
  if (patch.pickMode !== undefined) {
    if (patch.pickMode !== "instant" && patch.pickMode !== "approval") {
      throw new Error("pickMode must be instant or approval.");
    }
  }
  if (patch.doorMode !== undefined) {
    if (patch.doorMode !== "qr" && patch.doorMode !== "name-list") {
      throw new Error("doorMode must be qr or name-list.");
    }
    // Mid-night lock (design §7): once the first guest has entered,
    // the rule is frozen — the door team must not work one rule
    // while guests arrive under another. A host who truly must
    // switch mid-night calls the operator; it is a human decision,
    // not a button. A no-op write (same mode again) is never locked.
    if (patch.doorMode !== current.doorMode && (await hasDoorCheckins(eventId))) {
      throw new Error(DOOR_MODE_LOCKED_MESSAGE);
    }
  }
  if (patch.deadlineDisposition !== undefined) {
    if (patch.deadlineDisposition !== "decline" && patch.deadlineDisposition !== "approve-clean") {
      throw new Error("deadlineDisposition must be decline or approve-clean.");
    }
  }
  if (patch.hallSections !== undefined) validateHallSections(patch.hallSections);
  if (patch.walkinPolicy !== undefined) {
    if (!["host-decides", "door-admits", "closed"].includes(patch.walkinPolicy)) {
      throw new Error("walkinPolicy must be host-decides, door-admits or closed.");
    }
  }
}

/**
 * The UPDATE's SET list + bound values for the fields the caller
 * actually sent, in the original column order. Every value is a
 * bound parameter; the door PIN is hashed at rest (v2.5.1, P0 —
 * never stored plaintext).
 */
async function buildSettingsUpdate(
  patch: EventSettingsPatch,
  current: Event,
): Promise<{ sets: string[]; values: (string | number | null)[] }> {
  const sets: string[] = [];
  const values: (string | number | null)[] = [];
  if (patch.name !== undefined) {
    sets.push("name = ?");
    values.push(patch.name);
  }
  if (patch.date !== undefined) {
    sets.push("date = ?");
    values.push(patch.date);
  }
  if (patch.linkMode !== undefined) {
    sets.push("link_mode = ?");
    values.push(patch.linkMode);
  }
  if (patch.generalOpen !== undefined) {
    sets.push("general_open = ?");
    values.push(patch.generalOpen ? 1 : 0);
  }
  if (patch.seatCap !== undefined) {
    sets.push("seat_cap = ?");
    values.push(patch.seatCap);
  }
  // Meal options and their Arabic names are one list: the Arabic names
  // ride in the same order, padded with "" so the two never drift
  // apart — repairMealArabic (shared/event-row.ts, the E4 seam)
  // pads and fills a blank built-in default exactly as the
  // read-time repair in mapEvent already presents it, so saving
  // Settings persists the repaired values naturally.
  const mealOptions = patch.mealOptions ?? current.mealOptions;
  if (patch.mealOptions !== undefined || patch.mealOptionsAr !== undefined) {
    const ar = repairMealArabic(
      mealOptions,
      (patch.mealOptionsAr ?? current.mealOptionsAr).slice(0, mealOptions.length),
    );
    sets.push("meal_options = ?", "meal_options_ar = ?");
    values.push(JSON.stringify(mealOptions), JSON.stringify(ar));
  }
  if (patch.customQuestions !== undefined) {
    sets.push("custom_questions = ?");
    values.push(JSON.stringify(patch.customQuestions));
  }
  if (patch.inviteText !== undefined) {
    sets.push("invite_text = ?");
    values.push(patch.inviteText);
  }
  if (patch.themeOverride !== undefined) {
    sets.push("theme_override = ?");
    values.push(patch.themeOverride ? JSON.stringify(patch.themeOverride) : null);
  }
  if (patch.numbersDeadline !== undefined) {
    sets.push("numbers_deadline = ?");
    values.push(patch.numbersDeadline);
  }
  if (patch.doorPin !== undefined) {
    sets.push("door_pin = ?");
    values.push(patch.doorPin === null ? null : await hashDoorPinSecure(patch.doorPin));
  }
  if (patch.pickMode !== undefined) {
    sets.push("pick_mode = ?");
    values.push(patch.pickMode);
  }
  if (patch.doorMode !== undefined) {
    sets.push("door_mode = ?");
    values.push(patch.doorMode);
  }
  if (patch.approvalExpectation !== undefined) {
    sets.push("approval_expectation = ?");
    values.push(patch.approvalExpectation);
  }
  if (patch.autoApproveClean !== undefined) {
    sets.push("auto_approve_clean = ?");
    values.push(patch.autoApproveClean ? 1 : 0);
  }
  if (patch.deadlineDisposition !== undefined) {
    sets.push("deadline_disposition = ?");
    values.push(patch.deadlineDisposition);
  }
  if (patch.walkinPolicy !== undefined) {
    sets.push("walkin_policy = ?");
    values.push(patch.walkinPolicy);
  }
  if (patch.hallSections !== undefined) {
    sets.push("hall_sections = ?");
    const sections = validateHallSections(patch.hallSections);
    values.push(sections ? JSON.stringify(sections) : null);
  }
  return { sets, values };
}

/** v2.7: settings changes are audited (who + what changed). The
 * detail names the fields, never a secret value — a PIN change
 * records only that it was set or cleared. */
async function auditSettingsChange(
  eventId: string,
  patch: EventSettingsPatch,
  current: Event,
  actor: AuditEntry["actor"],
): Promise<void> {
  const changed = Object.keys(patch).filter((k) => patch[k as keyof typeof patch] !== undefined);
  await recordAudit(eventId, "settings_changed", actor, `Changed: ${changed.join(", ")}`);
  if (patch.doorPin !== undefined) {
    await recordAudit(eventId, "door_pin_changed", actor, patch.doorPin === null ? "PIN cleared" : "PIN set");
  }
  if (patch.doorMode !== undefined && patch.doorMode !== current.doorMode) {
    await recordAudit(eventId, "door_mode_changed", actor, `${current.doorMode} → ${patch.doorMode}`);
  }
}

/**
 * Has any guest entered this event yet? (Full-team round, Phase 2,
 * door mode — design §7: the mode-change lock.) A checkin_events
 * row joined to the event's guests is the record — a guest whose
 * status flipped to ARRIVED always has one, and a second scan of
 * the same guest writes another row, so the count is never 0 after
 * the first entry. Read-only, no write. The COUNT itself is the
 * shared countDoorCheckins read (dedupe D7).
 */
export async function hasDoorCheckins(eventId: string): Promise<boolean> {
  return (await countDoorCheckins(eventId)) > 0;
}

/** The door rule is frozen once the first guest has entered. */
export const DOOR_MODE_LOCKED_MESSAGE =
  "The door has started — changing the rule mid-night would confuse the door team.";

/** The general link was opened (one page load from a browser that
 * has not opened it before — the beacon route dedups repeats with a
 * marker cookie, so this counts distinct browsers, not raw loads
 * and not unique people; see the route and the LinksPanel copy). */
export async function recordGeneralLinkOpen(eventId: string): Promise<number> {
  await (await getDb()).prepare(`UPDATE events SET general_link_opens = general_link_opens + 1 WHERE id = ?`)
    .run(eventId);
  const found = row<{ n: number }>(
    await (await getDb()).prepare(`SELECT general_link_opens AS n FROM events WHERE id = ?`).get(eventId),
  );
  return found?.n ?? 0;
}

/* ==================================================================
 * v2.6 (P1-4) — numbers deadline + freeze.
 *
 * After the deadline the product itself freezes meal options and
 * guest seat/meal changes: the kitchen's number is the number the
 * product froze, not a sentence in a handover. The host can move the
 * deadline in Settings — setNumbersDeadline names the confirmed
 * guests the move affects, so the warning in Settings is specific.
 * ================================================================== */

/** Confirmed guests whose seat/meal a deadline move would affect. */
export async function confirmedGuests(eventId: string): Promise<{ guestId: string; guestName: string }[]> {
  const db = await getDb();
  return rows<{ id: string; name: string }>(
    await db
      .prepare(
        `SELECT id, name FROM guests WHERE event_id = ? AND status IN ('CONFIRMED', 'ARRIVED') ORDER BY created_at`,
      )
      .all(eventId),
  ).map((g) => ({ guestId: g.id, guestName: g.name }));
}

/**
 * Move (or clear) the numbers deadline. Returns the event and the
 * confirmed guests affected — the Settings screen names them in its
 * warning. Moving the deadline EARLIER freezes changes sooner; the
 * caller shows the affected names before the host confirms.
 */
export async function setNumbersDeadline(
  eventId: string,
  deadline: string | null,
  actor: AuditEntry["actor"] = "host",
): Promise<{ event: Event; affected: { guestId: string; guestName: string }[] }> {
  const event = await getEvent(eventId);
  if (!event) throw new Error("Event not found");
  if (deadline !== null) {
    const t = new Date(deadline).getTime();
    if (Number.isNaN(t)) throw new Error("That deadline is not a valid date and time.");
  }
  const affected = await confirmedGuests(eventId);
  const updated = await updateEventSettings(eventId, { numbersDeadline: deadline }, actor);
  await recordAudit(eventId, "numbers_deadline_changed", actor, deadline ?? "deadline cleared");
  return { event: updated, affected };
}
