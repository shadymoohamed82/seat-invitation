/**
 * Check10-A — the ONE calm labelled exit.
 *
 * Before this slice an unknown event answered four different ways
 * depending on which door you knocked on: the dashboard/guests/
 * settings client shells (skeleton, then a load error or a gate
 * for an event that does not exist), a bare generic 404
 * (duplicate/open), a private notice (report), and a client error
 * card (invite links). Same fact, four voices — randomness.
 *
 * Now every server route that can tell "this event is not here"
 * renders this one shape: brand eyebrow, plain title, one honest
 * sentence, and exactly ONE vivid next step whose label names the
 * destination (Waheed: one distinct element, one next step, choice
 * diet). Copy is reused dictionary keys only — no new keys, EN/AR
 * purity untouched, and a guest exit never mentions price or lock.
 *
 * Deliberate exceptions, kept distinct on purpose:
 * - a DELETED event keeps its deleted words (tombstone), never
 *   folded into "unknown";
 * - a removed guest keeps the removed screen (invite token);
 * - the report keeps its private notice for unknown AND
 *   no-access alike, so it never confirms an event exists —
 *   only the shape is unified, through this component;
 * - the open funnel keeps notFound() while its flag is off or
 *   for the demo (flag off = the page does not exist).
 */
import type { ReactNode } from "react";
import Link from "next/link";
import type { Dict } from "@/lib/i18n";
import { DEMO_EVENT_ID, getDeletedEvent, getEvent } from "@/features/events";
import OrganizerShell from "@/components/organizer/OrganizerShell";

export function CalmExit({
  eyebrow,
  title,
  why,
  href,
  action,
  organizer = false,
}: {
  eyebrow: ReactNode;
  title: string;
  why: string;
  /** The one next step. Its label must name the destination. */
  href: string;
  action: string;
  /** Organizer exits join the one identity (bold sans, vivid
      pill via shell); the guest exit keeps its own world. */
  organizer?: boolean;
}) {
  return (
    <main className="rise mx-auto max-w-xl px-4 pb-16 pt-16 text-center">
      {typeof eyebrow === "string" ? (
        <p className="eyebrow eyebrow-gold">{eyebrow}</p>
      ) : (
        eyebrow
      )}
      <h1 className={organizer ? "chrome-title mt-4 text-4xl leading-tight sm:text-5xl" : "font-serif mt-4 text-4xl font-semibold leading-tight"}>
        {title}
      </h1>
      <p className="chrome-ink-2 mt-4 text-sm leading-relaxed">{why}</p>
      <p className="mt-8">
        <Link
          href={href}
          className="btn-gold inline-block min-h-11 rounded-full px-5 py-3 text-sm font-bold tracking-wide"
        >
          {action}
        </Link>
      </p>
    </main>
  );
}

/** Host unknown-event exit: one labelled way back to My events. */
export function UnknownEventExit({ dict }: { dict: Dict }) {
  return (
    <OrganizerShell footerBrand={dict.brand} footerTagline={dict.tagline}><CalmExit organizer
      eyebrow={dict.brand}
      title={dict.notFoundTitle}
      why={dict.notFoundWhy}
      href="/home"
      action={dict.navOrganizerHome}
    /></OrganizerShell>
  );
}

/** Deleted-event exit: the tombstone's own words, same shape. */
export function DeletedEventExit({
  dict,
  eventName,
}: {
  dict: Dict;
  eventName: string;
}) {
  return (
    <OrganizerShell footerBrand={dict.brand} footerTagline={dict.tagline}><CalmExit organizer
      eyebrow={dict.brand}
      title={dict.eventDeletedTitle}
      why={dict.eventDeletedWhy.replace("{name}", eventName)}
      href="/home"
      action={dict.navOrganizerHome}
    /></OrganizerShell>
  );
}

/**
 * Guest unknown-invitation exit: the one next step is finding the
 * invitation again — never a price, a lock, or a host door.
 */
export function UnknownInviteExit({ dict }: { dict: Dict }) {
  return (
    <CalmExit
      eyebrow={dict.yourInvitation}
      title={dict.notFoundTitle}
      why={dict.notFoundWhy}
      href="/invite/recover"
      action={dict.recoverTitle}
    />
  );
}

export type UnknownEventResolution =
  | { kind: "known"; event: NonNullable<Awaited<ReturnType<typeof getEvent>>> }
  | { kind: "deleted"; eventName: string }
  | { kind: "unknown" }
  /** The read itself failed: fall through to the client shell,
   *  whose load error carries a working retry — a database hiccup
   *  must never masquerade as "this event does not exist". */
  | { kind: "unresolved" };

/**
 * Resolve an event id for a host route page. The demo id is known
 * by definition (seeded at startup) and never gated here.
 */
export async function resolveUnknownEvent(
  id: string,
): Promise<UnknownEventResolution> {
  if (id === DEMO_EVENT_ID) return { kind: "unresolved" };
  try {
    const event = await getEvent(id);
    if (event) return { kind: "known", event };
    const tombstone = await getDeletedEvent(id);
    if (tombstone) return { kind: "deleted", eventName: tombstone.eventName };
    return { kind: "unknown" };
  } catch {
    return { kind: "unresolved" };
  }
}
