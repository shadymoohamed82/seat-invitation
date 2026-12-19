"use client";
/** Demo honesty + guided try-it path: one calm banner on every demo
 * host surface (dashboard/settings/guests) so explore-mode is never
 * mistaken for a real event, the daily reset is stated up front, and
 * a first-time visitor is never lost — three labelled steps in the
 * order a big platform would walk them: guest invitation, door,
 * then start their own. Steps render only with an eventId. */
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";

export default function DemoBanner({ eventId }: { eventId?: string }) {
  const { dict } = useLang();
  const steps = eventId
    ? [
        { href: `/invite/general/${eventId}`, label: dict.demoTryGuest },
        { href: `/door?event=${eventId}`, label: dict.demoTryDoor },
        { href: "/events/new", label: dict.demoTryOwn },
      ]
    : [];
  return (
    <div role="note" data-demo-banner className="mt-5 border-s-2 py-1 ps-4" style={{ borderColor: "var(--chrome-accent-solid)" }}>
      <p className="text-sm font-semibold">{dict.demoBanner}</p>
      <p className="chrome-ink-2 mt-0.5 text-sm">{dict.demoBannerBody}</p>
      {steps.length > 0 && (
        <ol className="mt-3 flex flex-nowrap items-center gap-2 overflow-x-auto pb-1" data-demo-try-steps>
          {steps.map((step, i) => (
            <li key={step.href} className="flex shrink-0 items-center gap-2">
              <Link href={step.href} className="host-action-pill inline-flex min-h-11 items-center gap-2 whitespace-nowrap">
                <span aria-hidden="true" className="font-bold" style={{ color: "var(--chrome-accent-strong)" }}>{i + 1}</span>
                {step.label}
              </Link>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
