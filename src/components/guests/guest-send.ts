/**
 * Rebuild38 lane C — the send/remind job lives on the guest row
 * itself (one list, one way per job), not in a second queue below
 * the list repeating the same names. Pure leaf: builds the wa.me
 * link the host taps and sends themselves — nothing is ever sent
 * automatically. Only an approved, real, still-awaiting guest is
 * chaseable, so a confirmed/declined guest can never be nagged.
 */
import { whatsappDigits } from "@/lib/shared/input-normalize";
import { chaseState, isChaseable, type ChaseState } from "@/lib/shared/host-needs";
import type { GuestView } from "@/lib/types";

export interface GuestSendLabels {
  inviteMessage: string;
  inviteMessageSeatless: string;
  reminderMessage: string;
  reminderMessageSeatless: string;
  hnNotSent: string;
  hnSent: string;
  hnOpened: string;
  hnRemindedTimes: string;
  hnSendInvite: string;
  remind: string;
  remindOpened: string;
}

export function guestChaseState(g: GuestView): ChaseState | null {
  return isChaseable(g) ? chaseState(g) : null;
}

export function guestSendActionLabel(
  g: GuestView,
  reminded: ReadonlySet<string>,
  labels: GuestSendLabels,
): string | null {
  const state = guestChaseState(g);
  if (!state) return null;
  if (state === "not-sent") return labels.hnSendInvite;
  return reminded.has(g.id) ? labels.remindOpened : labels.remind;
}

export function guestChaseLabel(g: GuestView, labels: GuestSendLabels): string | null {
  const state = guestChaseState(g);
  if (!state) return null;
  if (state === "not-sent") return labels.hnNotSent;
  if (state === "sent") return labels.hnSent;
  if (state === "opened") return labels.hnOpened;
  return labels.hnRemindedTimes.replace("{n}", String(Math.max(g.reminderCount, 1)));
}

export function guestWhatsAppUrl(input: {
  guest: GuestView;
  eventName: string;
  dateText: string;
  timeText: string;
  origin: string;
  hasSeating: boolean;
  labels: GuestSendLabels;
}): string | null {
  const { guest: g, labels } = input;
  const state = guestChaseState(g);
  if (!state || !g.token) return null;
  const invite = state === "not-sent";
  const msg = (invite
    ? (input.hasSeating ? labels.inviteMessage : labels.inviteMessageSeatless)
    : (input.hasSeating ? labels.reminderMessage : labels.reminderMessageSeatless))
    .replace("{name}", g.name)
    .replace("{event}", input.eventName)
    .replace("{date}", input.dateText)
    .replace("{time}", input.timeText)
    .replace("{link}", `${input.origin}/invite/${g.token}`);
  const digits = whatsappDigits(g.phone) ?? "";
  return digits
    ? `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`
    : `https://wa.me/?text=${encodeURIComponent(msg)}`;
}
