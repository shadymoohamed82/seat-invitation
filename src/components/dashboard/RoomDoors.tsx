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
      className="mt-6 divide-y" style={{ borderColor: "var(--gold-hairline)" }}>
      {doors.map((door) => {
        const Icon = ICONS[door.id];
        return (
          <Link key={door.id} href={`#${door.anchor}`} data-room-door={door.id}
            className="flex min-h-14 items-center gap-3 py-3 focus-visible:outline focus-visible:outline-2">
            <Icon aria-hidden size={20} strokeWidth={1.8} />
            <span className="text-base font-bold">{dict[door.labelKey]}</span>
            <span className="chrome-ink-2 min-w-0 flex-1 truncate text-sm">
              {/* Name the operational strength inside, capability-true:
                  meals only when meals exist; Night is door + team. */}
              {door.id === "guests" && caps.hasMeals
                ? lang === "ar" ? "الردود والوجبات — مين جاي وهياكل إيه." : "Replies and meals — who is coming, what they eat."
                : door.id === "night"
                  ? lang === "ar" ? "استقبال الضيوف عند الباب وفريقكم، جاهزين قبل ما تفتحوا." : "Door check-in and your door team, ready before doors."
                  : lang === "ar" ? door.purposeAr : door.purposeEn}
            </span>
            <span aria-hidden className="chrome-ink-2 rtl:-scale-x-100">›</span>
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
