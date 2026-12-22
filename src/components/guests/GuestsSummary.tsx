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

export default function GuestsSummary({ guests }: { guests: GuestView[] }) {
  const { lang } = useLang();
  if (guests.length === 0) return null;
  const peopleBy = (statuses: string[]) =>
    guests
      .filter((g) => statuses.includes(g.status))
      .reduce((n, g) => n + g.partySize, 0);
  const confirmed = peopleBy(["CONFIRMED", "ARRIVED"]);
  const waiting = peopleBy(["INVITED"]);
  const declined = peopleBy(["DECLINED"]);
  const invitations =
    lang === "ar"
      ? guests.length === 1
        ? "دعوة واحدة"
        : guests.length === 2
          ? "دعوتان"
          : `${guests.length} دعوة`
      : guests.length === 1
        ? "1 invitation"
        : `${guests.length} invitations`;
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
      </p>
    </div>
  );
}
