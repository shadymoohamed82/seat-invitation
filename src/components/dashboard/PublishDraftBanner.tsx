"use client";

/**
 * Publish entry (market journey 2026-12-14): the open funnel
 * existed with no link to it — a draft host could only publish by
 * typing the URL. This banner is the dashboard's one publish
 * verb, rendered only when the server resolved a publish href
 * (funnel flag on + this event still a draft; see publishHrefFor).
 * Flag off or already open: nothing renders, today's dashboard
 * byte-for-byte. No price here — pricing lives inside the funnel,
 * owner-only; guests and the door never see this surface.
 */
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";

export default function PublishDraftBanner({ href }: { href: string }) {
  const { dict } = useLang();
  return (
    <section
      data-publish-draft
      className="card-admin mt-6 p-5"
      aria-label={dict.draftOpenButton}
    >
      <p className="eyebrow">{dict.openEventDraftBadge}</p>
      <h2 className="mt-2 font-serif text-2xl font-semibold">
        {dict.openEventTitle}
      </h2>
      <p className="chrome-ink-2 mt-1 text-sm leading-relaxed">
        {dict.openEventSaved}
      </p>
      <Link
        href={href}
        className="btn-gold mt-4 inline-block rounded-full px-5 py-3 text-sm font-bold tracking-wide"
      >
        {dict.draftOpenButton}
      </Link>
    </section>
  );
}
