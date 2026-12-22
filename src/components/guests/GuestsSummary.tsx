"use client";

/**
 * The Guests room's one count home (spec §6): invitations are
 * parties (rows), people are who eats and sits — never mixed,
 * every number with its unit, nowhere else repeated.
 */
import { useLang } from "@/components/LanguageProvider";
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
  return (
    <p data-guests-summary className="mt-4 text-[20px] font-semibold leading-snug">
      {lang === "ar"
        ? `${confirmed} شخص أكّدوا الحضور · ${waiting} شخص لم يردّوا بعد · ${declined} شخص اعتذروا · ${guests.length} دعوة`
        : `${confirmed} people confirmed · ${waiting} people haven't replied · ${declined} people can't come · ${guests.length} invitations`}
    </p>
  );
}
