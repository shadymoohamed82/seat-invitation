"use client";

/**
 * The Guests room's one count home (spec §6): invitations are
 * parties (rows), people are who eats and sits — never mixed,
 * every number with its unit, nowhere else repeated. Confirmed
 * people lead (the emotion); waiting/declined/invitations are
 * one quiet line under it, not a pipe wall at one volume.
 */
import { useLang } from "@/components/LanguageProvider";
import { formatPartyPeople } from "@/lib/i18n-client";
import type { GuestView } from "@/lib/types";
import { isWaitingApproval } from "@/lib/shared/host-needs";

/** Approved parties are the occasion; unapproved general-link
 * parties wait for the host and are named as such — never counted
 * confirmed before approval (matches server stats). */
export function guestsSummaryCounts(
  guests: Pick<GuestView, "status" | "partySize" | "approved" | "isSample">[],
) {
  const approved = guests.filter((g) => g.approved);
  const peopleBy = (statuses: string[]) =>
    approved.filter((g) => statuses.includes(g.status))
      .reduce((n, g) => n + g.partySize, 0);
  return {
    confirmed: peopleBy(["CONFIRMED", "ARRIVED"]),
    waiting: peopleBy(["INVITED"]),
    declined: peopleBy(["DECLINED"]),
    invitations: approved.length,
    waitingApproval: guests.filter(isWaitingApproval)
      .reduce((n, g) => n + g.partySize, 0),
  };
}

export default function GuestsSummary({ guests }: { guests: GuestView[] }) {
  const { dict, lang } = useLang();
  if (guests.length === 0) return null;
  const { confirmed, waiting, declined, invitations: invitationCount, waitingApproval } =
    guestsSummaryCounts(guests);
  const invitations =
    invitationCount === 1 ? dict.guestsInvitationsOne
    : invitationCount === 2 ? dict.guestsInvitationsTwo
    : dict.guestsInvitationsMany.replace("{count}", String(invitationCount));
  // Design40 verdict rule: the sentence that needs the organizer
  // leads; counters carry units and zero segments are absent —
  // never a wall of zeros, never people/invitations mixed.
  const verdict =
    waitingApproval > 0
      ? dict.guestsSummaryApproval.replace("{people}", formatPartyPeople(waitingApproval, lang)).replace(/^\s*·\s*/, "")
      : waiting > 0
        ? dict.guestsSummaryLine.split("·")[0].trim()
            .replace("{waiting}", formatPartyPeople(waiting, lang))
        : confirmed > 0
          ? dict.guestsSummaryConfirmed.replace("{people}", formatPartyPeople(confirmed, lang))
          : (dict.guestsSummaryLine.split("·")[1]?.trim()
              .replace("{declined}", formatPartyPeople(declined, lang)) ?? invitations);
  const facts: string[] = [];
  if (confirmed > 0 && verdict !== dict.guestsSummaryConfirmed.replace("{people}", formatPartyPeople(confirmed, lang)))
    facts.push(dict.guestsSummaryConfirmed.replace("{people}", formatPartyPeople(confirmed, lang)));
  if (declined > 0 && (waitingApproval > 0 || waiting > 0 || confirmed > 0))
    facts.push(dict.guestsSummaryLine.split("·")[1]?.trim()
      .replace("{declined}", formatPartyPeople(declined, lang)) ?? "");
  facts.push(invitations);
  return (
    <div data-guests-summary className="mt-2">
      <p data-work-verdict className="font-semibold leading-snug">{verdict}</p>
      <p className="chrome-ink-2 mt-1 text-sm leading-relaxed">
        {facts.filter(Boolean).join(" · ")}
      </p>
    </div>
  );
}
