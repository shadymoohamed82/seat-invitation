"use client";
/**
 * Room doors (P3) — the three calm doors on occasion home:
 * Guests · Invitation · Night (Night only with hall/door/meals
 * data; two doors is complete, never a ghost). One plain line
 * each; the bottom bar carries the same rooms for thumbs.
 */
import Link from "next/link";
import { MailOpen, MoonStar, Users, type LucideIcon } from "lucide-react";
import { useLang } from "@/components/LanguageProvider";
import { visiblePlaces, type PlaceCaps } from "./dashboardPlaces";

const ICONS: Record<string, LucideIcon> = {
  guests: Users, invitation: MailOpen, night: MoonStar,
};

export default function RoomDoors({ caps }: { caps: PlaceCaps }) {
  const { dict, lang } = useLang();
  const doors = visiblePlaces(caps).filter((p) => p.id !== "home");
  return (
    <nav aria-label={dict.menuLabel} data-room-doors={doors.length}
      className="mt-6 grid gap-3 sm:grid-cols-3">
      {doors.map((door) => {
        const Icon = ICONS[door.id];
        return (
          <Link key={door.id} href={`#${door.anchor}`} data-room-door={door.id}
            className="chrome-card flex min-h-24 flex-col justify-center gap-1 p-5 transition hover:border-[var(--gold-hairline-strong)] focus-visible:outline focus-visible:outline-2">
            <span className="flex items-center gap-2 text-base font-bold">
              <Icon aria-hidden size={20} strokeWidth={1.8} />
              {dict[door.labelKey]}
            </span>
            <span className="chrome-ink-2 text-sm leading-relaxed">
              {lang === "ar" ? door.purposeAr : door.purposeEn}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

const PHASE = {
  before: { en: "Preparing", ar: "التجهيز" },
  during: { en: "Tonight", ar: "الليلة" },
  after: { en: "Done — thank you", ar: "انتهت — شكرًا لكم" },
} as const;

/** Phase line: one plain word for where the occasion stands. */
export function PhaseLine({ phase }: { phase: "before" | "during" | "after" }) {
  const { lang } = useLang();
  return (
    <p data-phase-line={phase} className="eyebrow eyebrow-gold mt-4">
      {PHASE[phase][lang]}
    </p>
  );
}
