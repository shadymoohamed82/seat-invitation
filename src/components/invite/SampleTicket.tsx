"use client";

/**
 * Sample ticket — the REAL EntryCard walked with sample data, so
 * the sample's last step is the card a guest actually keeps, not
 * a hand-built depiction with a fake QR grid. Nothing fetched,
 * posted or saved; the entry code is the sample badge words, so
 * no usable credential is ever shown. Confirmation-only samples
 * render the simple confirmation (no QR, no code, no perforation);
 * door samples render the ticket hierarchy with the code line as
 * the fallback (qrFailed), seat and meal in their real places.
 */
import { useLang } from "@/components/LanguageProvider";
import { DEFAULT_EVENT_THEME, type Event, type Guest, type Venue, type VenueTheme } from "@/lib/types";
import EntryCard from "./EntryCard";

export default function SampleTicket({
  eventName,
  guestName,
  date,
  venueName,
  party,
  seatLabel,
  meal,
  door,
  theme,
}: {
  eventName: string;
  guestName: string;
  date: string;
  venueName?: string;
  party: number;
  seatLabel?: string | null;
  meal?: string | null;
  /** True = door entry card; false = simple confirmation. */
  door: boolean;
  /** The world the guest just opened — confirmation stays in it. */
  theme?: VenueTheme;
}) {
  const { dict } = useLang();
  const event = {
    id: "sample-ticket",
    name: eventName,
    date,
    inviteText: null,
    eventType: door ? "annual-dinner" : "wedding",
    doorMode: door ? "qr" : "name-list",
    mealOptions: meal ? [meal] : [],
    mealOptionsAr: [],
  } as unknown as Event;
  const guest = {
    id: "sample-guest",
    name: guestName,
    partySize: party,
    status: "CONFIRMED",
    meal: meal ?? null,
    entryCode: dict.samplePreviewBadge,
    isVip: false,
    mode: "choose",
  } as unknown as Guest;
  const venue = venueName
    ? ({ id: "sample-venue", name: venueName, city: "", photo: null } as unknown as Venue)
    : null;
  return (
    <div data-sample-ticket={door ? "entry-card" : "confirmation"} className="text-start">
      <EntryCard
        guest={guest}
        event={event}
        venue={venue}
        theme={theme ?? DEFAULT_EVENT_THEME}
        seatsSummary={seatLabel ?? ""}
        qrUrl={null}
        qrFailed={door}
        token=""
        hasSeating={Boolean(seatLabel)}
      />
      <p className="chrome-ink-2 mt-3 text-center text-sm leading-relaxed">
        {door ? dict.samplePreviewCardWhat : dict.samplePreviewConfirmationWhat}
      </p>
    </div>
  );
}
