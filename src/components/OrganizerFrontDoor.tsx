import Link from "next/link";
import { Home } from "lucide-react";
import type { Dict } from "@/lib/i18n-core";

/**
 * Returning-organizer band (comprehension round, Shady
 * 2026-12-17). Before: a gold "My events" nav before a stranger
 * knew what the platform is, plus five tiles into /home anchors
 * duplicating the doors and the journey. Now the landing tells
 * one story — what, who (doors), proof — and this single compact
 * strip answers "I already run events here": one line of what
 * the account holds, one gold primary (the landing's only gold)
 * into the organizer home. Quiet returning wayfinding also sits
 * under the masthead in page.tsx; tiles/anchors live on /home
 * itself, where they belong. No price/lock copy.
 */
export function OrganizerBand({ dict }: { dict: Dict }) {
  return (
    <section aria-label={dict.organizerBandTitle} data-organizer-band className="chrome-card mx-auto mt-12 max-w-3xl p-5 text-center sm:mt-16 sm:p-7">
      <p className="eyebrow eyebrow-gold">{dict.organizerBandEyebrow}</p>
      <h2 className="section-title mt-3">{dict.organizerBandTitle}</h2>
      <p className="lede mx-auto mt-3 max-w-xl">{dict.organizerBandWhat}</p>
      <p className="mt-6">
        <Link
          href="/home"
          data-landing-primary
          className="btn-gold inline-flex min-h-[44px] items-center gap-2 rounded-full px-7 py-3.5 text-sm font-bold tracking-wide"
        >
          <Home className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
          <span>{dict.organizerBandCta}</span>
        </Link>
      </p>
    </section>
  );
}
