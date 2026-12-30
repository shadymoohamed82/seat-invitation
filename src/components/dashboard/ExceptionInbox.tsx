"use client";
/**
 * The ONE Needs-you list (Design40 S1) — everything actionable in
 * one queue, max 3 rows + "and N more", actions in place:
 * walk-ins to admit, approvals, VIP guests with no seat, parties
 * short of seats, seat/access/waitlist queues, and at most one
 * producer suggestion row (ProducerCards) for what the exception
 * rows cannot say. No card, no phase line (the verdict above says
 * where the occasion stands), no repeated counts: plain
 * non-responders are the fact line's job and Guests' chase job,
 * so they are not a row here. Empty = one calm line.
 * Nothing sends automatically; every action is the host's tap.
 */
import { useLang } from "@/components/LanguageProvider";
import {
  buildExceptionInbox, eventPhase, type CateringSnapshot, type ExceptionKind,
} from "@/lib/shared/host-calm";
import type { ProducerCardKind } from "@/lib/shared/night-producer";
import type { GuestView } from "@/lib/types";
import { ProducerRow, useProducerCard } from "./ProducerCards";
import { openHall } from "./hall-surface";

/** Row labels carry their count and unit — never a bare number. */
const LABEL: Record<Exclude<ExceptionKind, "non-responder">, string> = {
  walkin: "producerWalkin",
  unapproved: "needsApprovals",
  "seat-request": "producerSeatRequests",
  access: "needsAccess",
  waitlist: "producerWaitlist",
};
/** Singular at 1 — "1 guest", never "1 guests" (EN + AR). */
const LABEL_ONE: Record<Exclude<ExceptionKind, "non-responder">, string> = {
  walkin: "needsWalkinOne",
  unapproved: "needsApprovalsOne",
  "seat-request": "needsSeatRequestOne",
  access: "needsAccessOne",
  waitlist: "needsWaitlistOne",
};
const HREF: Record<Exclude<ExceptionKind, "non-responder">, string> = {
  walkin: "#exception-inbox",
  unapproved: "#non-responders",
  "seat-request": "#seat-requests",
  access: "#access-requests",
  waitlist: "#place-guests",
};
/** Producer kinds an exception row already says — suppressed there. */
const COVERED: Partial<Record<ExceptionKind, ProducerCardKind>> = {
  walkin: "walkin",
  unapproved: "unapproved",
  "seat-request": "seat-request",
  waitlist: "waitlist",
};
const MAX_ROWS = 3;
const MAX_NAMES = 8;

export interface Shortfall {
  guestId: string;
  guestName: string;
  partySize: number;
  bookedSeats: number;
  missing: number;
}

interface NeedsRow {
  key: string;
  label: string;
  href: string;
  /** Named people behind the row's disclosure, actions in place. */
  names?: { id: string; name: string; kind: ExceptionKind }[];
  /** Plain detail lines behind the disclosure (seat shortfalls). */
  details?: string[];
}

export default function ExceptionInbox({
  guests, seatRequests, eventDate, eventId, eventName,
  freezeSnapshot, hasSeating, vipUnseated = 0, shortfalls = [],
  onApprove, onWalkin,
}: {
  guests: GuestView[];
  seatRequests: number;
  eventDate: string;
  eventId: string;
  eventName: string;
  freezeSnapshot?: CateringSnapshot | null;
  hasSeating?: boolean;
  /** VIP guests with no seat yet (seating occasions only). */
  vipUnseated?: number;
  /** Parties holding fewer seats than they need. */
  shortfalls?: Shortfall[];
  onApprove: (id: string) => void;
  onWalkin?: (id: string, action: "admit" | "decline") => void;
}) {
  const { dict } = useLang();
  const d = dict as unknown as Record<string, string>;
  const phase = eventPhase(eventDate, new Date());
  const items = buildExceptionInbox(guests, { seatRequests, phase })
    .filter((i) => i.kind !== "non-responder");

  const producer = useProducerCard({
    eventId, eventName, eventDate, guests, seatRequests,
    freezeSnapshot: freezeSnapshot ?? null,
    hasSeating: hasSeating ?? false,
    coveredKinds: items
      .map((i) => COVERED[i.kind])
      .filter((k): k is ProducerCardKind => Boolean(k)),
  });

  const byKind = new Map(items.map((i) => [i.kind, i]));
  const exceptionRow = (kind: Exclude<ExceptionKind, "non-responder">): NeedsRow | null => {
    const item = byKind.get(kind);
    if (!item) return null;
    return {
      key: kind,
      label: item.count === 1 ? d[LABEL_ONE[kind]] : d[LABEL[kind]].replace("{count}", String(item.count)),
      href: HREF[kind],
      names: item.guestIds.map((id, i) => ({ id, name: item.guestNames[i], kind })),
    };
  };
  // Order is urgency: a person at the door, then decisions only
  // the host can make, then queues. VIP/shortfall sit with the
  // decisions — they block the seating the host is building.
  const rows = [
    exceptionRow("walkin"),
    exceptionRow("unapproved"),
    vipUnseated > 0
      ? {
          key: "vip",
          label: vipUnseated === 1
            ? dict.needsVipUnseatedOne
            : dict.needsVipUnseated.replace("{count}", String(vipUnseated)),
          href: "#vip",
        }
      : null,
    shortfalls.length > 0
      ? {
          key: "shortfall",
          label: shortfalls.length === 1
            ? dict.needsShortfallOne
            : dict.needsShortfall.replace("{count}", String(shortfalls.length)),
          href: "#place-home",
          details: shortfalls.map((s) => dict.shortfallLine
            .replace("{name}", s.guestName)
            .replace("{booked}", String(s.bookedSeats))
            .replace("{party}", String(s.partySize))
            .replace("{missing}", String(s.missing))),
        }
      : null,
    exceptionRow("seat-request"),
    exceptionRow("access"),
    exceptionRow("waitlist"),
  ].filter((r): r is NeedsRow => r !== null);

  const producerRows = producer.card ? 1 : 0;
  const visible = rows.slice(0, MAX_ROWS - producerRows);
  const hidden = rows.length - visible.length;

  if (rows.length === 0 && !producer.card) {
    return (
      <section className="mt-4" aria-label={dict.calmInboxTitle} id="exception-inbox">
        {/* Empty state with its one next step: the guests room,
            where replies land — calm, never a dead end. */}
        <p className="text-sm chrome-ink-2">
          {dict.calmInboxEmpty}{" "}
          <a href="#place-guests"
            className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
            {dict.menuGuests}
          </a>
        </p>
      </section>
    );
  }

  const nameAction = (n: { id: string; kind: ExceptionKind }) => {
    if (n.kind === "walkin" && onWalkin) {
      return (
        <span className="flex shrink-0 gap-2">
          <button type="button" className="pill-action rounded-full border px-3 py-1 font-semibold"
            onClick={() => onWalkin(n.id, "admit")}>{dict.rushAdmit}</button>
          <button type="button" className="pill-action rounded-full border px-3 py-1 font-semibold"
            onClick={() => onWalkin(n.id, "decline")}>{dict.rushDecline}</button>
        </span>
      );
    }
    if (n.kind === "unapproved") {
      return (
        <button type="button" className="pill-action shrink-0 rounded-full border px-3 py-1 font-semibold"
          onClick={() => onApprove(n.id)}>{dict.calmApprove}</button>
      );
    }
    return null;
  };

  const renderRow = (row: NeedsRow, first: boolean) => {
    const expandable = (row.names?.length ?? 0) > 0 || (row.details?.length ?? 0) > 0;
    if (!expandable) {
      return (
        <li key={row.key} data-needs-row={row.key}>
          {/* #vip: hash alone won't reopen a manually closed hall
              surface (no hashchange) — open it explicitly too. */}
          <a href={row.href}
            onClick={row.key === "vip" ? () => openHall(eventId, "vip") : undefined}
            className="flex min-h-11 items-center gap-2 py-1 text-sm font-semibold">
            <span className="min-w-0 flex-1">{row.label}</span>
            <span aria-hidden className="chrome-ink-2 rtl:-scale-x-100">›</span>
          </a>
        </li>
      );
    }
    return (
      <li key={row.key} data-needs-row={row.key}>
        <details open={first}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 py-1 text-sm font-semibold [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 flex-1">{row.label}</span>
            <span aria-hidden className="chrome-ink-2">⌄</span>
          </summary>
          <ul className="space-y-1 pb-2 ps-1 text-sm">
            {row.names?.slice(0, MAX_NAMES).map((n) => (
              <li key={n.id} className="flex min-h-11 items-center justify-between gap-2">
                <span className="truncate">{n.name}</span>
                {nameAction(n)}
              </li>
            ))}
            {row.details?.slice(0, MAX_NAMES).map((line) => (
              <li key={line} className="chrome-ink-2 flex min-h-11 items-center">{line}</li>
            ))}
            {((row.names?.length ?? 0) > MAX_NAMES || (row.details?.length ?? 0) > MAX_NAMES) && (
              <li>
                <a href="#place-guests" className="chrome-ink-2 inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
                  {dict.needsYouMore.replace(
                    "{count}",
                    String(Math.max(row.names?.length ?? 0, row.details?.length ?? 0) - MAX_NAMES),
                  )}
                </a>
              </li>
            )}
          </ul>
        </details>
      </li>
    );
  };

  return (
    <section className="mt-5" aria-label={dict.calmInboxTitle} id="exception-inbox">
      <h3 className="chrome-ink-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide">
        <span aria-hidden className="bg-gold-solid h-2 w-2 rounded-full" />
        {dict.calmInboxTitle}
      </h3>
      <ul className="mt-1 divide-y" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}>
        {producer.card && <ProducerRow producer={producer} />}
        {visible.map((row, i) => renderRow(row, i === 0 && !producer.card))}
        {hidden > 0 && (
          <li data-needs-more>
            <a href="#place-guests"
              className="chrome-ink-2 flex min-h-11 items-center py-1 text-sm font-semibold">
              {dict.needsYouMore.replace("{count}", String(hidden))}
              <span aria-hidden className="ms-1 rtl:-scale-x-100">›</span>
            </a>
          </li>
        )}
      </ul>
    </section>
  );
}
