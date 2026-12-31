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
  const { lang } = useLang();
  if (guests.length === 0) return null;
  const { confirmed, waiting, declined, invitations: invitationCount, waitingApproval } =
    guestsSummaryCounts(guests);
  const invitations =
    lang === "ar"
      ? invitationCount === 1
        ? "دعوة واحدة"
        : invitationCount === 2
          ? "دعوتان"
          : `${invitationCount} دعوة`
      : invitationCount === 1
        ? "1 invitation"
        : `${invitationCount} invitations`;
  return (
    <div data-guests-summary className="mt-4">
      <p className="text-[20px] font-semibold leading-snug">
        {lang === "ar"
          ? `${formatPartyPeople(confirmed, lang)} أكّدوا الحضور`
          : `${formatPartyPeople(confirmed, lang)} confirmed`}
      </p>
      <p className="chrome-ink-2 mt-1 text-sm leading-relaxed">
        {lang === "ar"
          ? `${formatPartyPeople(waiting, lang)} لسه ما ردّوش · ${formatPartyPeople(declined, lang)} اعتذروا · ${invitations}`
          : `${formatPartyPeople(waiting, lang)} haven't replied · ${formatPartyPeople(declined, lang)} can't come · ${invitations}`}
        {waitingApproval > 0 && (lang === "ar"
          ? ` · ${formatPartyPeople(waitingApproval, lang)} مستنيين موافقتكم`
          : ` · ${formatPartyPeople(waitingApproval, lang)} waiting for your approval`)}
      </p>
    </div>
  );
}
