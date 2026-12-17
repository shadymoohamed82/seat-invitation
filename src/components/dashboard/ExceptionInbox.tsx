"use client";
/**
 * One exception inbox (Wave 4 Slice 3) — everything needing the
 * host in ONE place, actions in place: approve the unapproved,
 * remind non-responders (host tap, never automatic), jump to the
 * seat-request queue / access list. Empty = calm, said honestly.
 * The phase line above it is the phase-aware tonight: before =
 * decisions, during = who is inside, after = honest wrap-up.
 */
import { useLang } from "@/components/LanguageProvider";
import {
  buildExceptionInbox, eventPhase, type ExceptionKind,
} from "@/lib/shared/host-calm";
import type { GuestView, VenueTheme } from "@/lib/types";
import ProducerCards from "./ProducerCards";
import type { CateringSnapshot } from "@/lib/shared/host-calm";

const LABEL = {
  walkin: "rushInboxWalkins",
  waitlist: "rushInboxWaitlist",
  unapproved: "calmUnapproved",
  "seat-request": "calmSeatRequests",
  access: "calmAccess",
  "non-responder": "calmNonResponders",
} as const;
const HREF: Record<ExceptionKind, string> = {
  walkin: "#exception-inbox",
  waitlist: "#exception-inbox",
  unapproved: "#non-responders",
  "seat-request": "#seat-requests",
  access: "#access-requests",
  "non-responder": "#non-responders",
};

export default function ExceptionInbox({
  guests, seatRequests, eventDate, theme, onApprove, onRemind, onWalkin,
  eventId, eventName, freezeSnapshot, hasSeating,
}: {
  guests: GuestView[];
  seatRequests: number;
  eventDate: string;
  theme: VenueTheme;
  /** Night producer (Slice 5): cards lead inside this one inbox. */
  eventId?: string;
  eventName?: string;
  freezeSnapshot?: CateringSnapshot | null;
  hasSeating?: boolean;
  onApprove: (id: string) => void;
  onRemind: (id: string) => void;
  onWalkin?: (id: string, action: "admit" | "decline") => void;
}) {
  const { dict } = useLang();
  const phase = eventPhase(eventDate, new Date());
  const items = buildExceptionInbox(guests, { seatRequests, phase });
  const phaseLine =
    phase === "during" ? dict.calmPhaseDuring
    : phase === "after" ? dict.calmPhaseAfter
    : dict.calmPhaseBefore;
  return (
    <section className="card-live mt-4 p-4" aria-label={dict.calmInboxTitle} id="exception-inbox">
      <p className="text-sm font-semibold" style={{ color: theme.gold }}>{phaseLine}</p>
      <h2 className="mt-1 font-serif text-xl font-semibold">{dict.calmInboxTitle}</h2>
      {eventId && eventName && (
        <ProducerCards eventId={eventId} eventName={eventName}
          eventDate={eventDate} guests={guests} seatRequests={seatRequests}
          theme={theme} freezeSnapshot={freezeSnapshot ?? null}
          hasSeating={hasSeating ?? false} />
      )}
      {items.length === 0 ? (
        <p className="mt-1 text-sm chrome-ink-2">{dict.calmInboxEmpty}</p>
      ) : (
        <ul className="mt-2 space-y-3 text-sm">
          {items.map((item) => (
            <li key={item.kind}>
              <a href={HREF[item.kind]} className="font-semibold underline">
                {dict[LABEL[item.kind]]} · <span dir="ltr">{item.count}</span>
              </a>
              {item.guestNames.length > 0 && (
                <ul className="mt-1 space-y-1">
                  {item.guestIds.slice(0, 8).map((id, i) => (
                    <li key={id} className="flex items-center justify-between gap-2">
                      <span className="truncate">{item.guestNames[i]}</span>
                      {item.kind === "walkin" && onWalkin && (
                        <span className="flex shrink-0 gap-2">
                          <button type="button" className="pill-action rounded-full border px-3 py-1 font-semibold"
                            onClick={() => onWalkin(id, "admit")}>{dict.rushAdmit}</button>
                          <button type="button" className="pill-action rounded-full border px-3 py-1 font-semibold"
                            onClick={() => onWalkin(id, "decline")}>{dict.rushDecline}</button>
                        </span>
                      )}
                      {item.kind === "unapproved" && (
                        <button type="button" className="pill-action shrink-0 rounded-full border px-3 py-1 font-semibold"
                          onClick={() => onApprove(id)}>{dict.calmApprove}</button>
                      )}
                      {item.kind === "non-responder" && (
                        <button type="button" className="pill-action shrink-0 rounded-full border px-3 py-1 font-semibold"
                          onClick={() => onRemind(id)}>{dict.calmRemind}</button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
