import Link from "next/link";
import type { Dict } from "@/lib/i18n-client";

/**
 * Step 5 (integration round, D4): "See a finished dinner first →
 * start from it" — the anonymous create-flow card. The demo is the
 * one finished example in the product; the card opens it, and the
 * gold action copies its setup into a new event (the duplicate
 * route already authorizes demo visitors — no new backend).
 *
 * Pure presentation — no state, no fetch, no router. It lives in
 * its own file so the composer (NewEventForm) stays thin (see
 * tests/new-event-split.test.ts): each section's copy lives in its
 * own file under new-event/.
 */
export default function DemoStartCard({
  demoHref,
  demoDuplicateHref,
  dict,
}: {
  demoHref: string;
  demoDuplicateHref: string;
  dict: Dict;
}) {
  return (
    <section
      className="mt-6 rounded-2xl border p-4"
      aria-label={dict.demoSeeFirstTitle}
    >
      <h2 className="font-serif text-2xl font-semibold">{dict.demoSeeFirstTitle}</h2>
      <p className="mt-1 text-sm opacity-70">{dict.demoSeeFirstWhat}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link
          href={demoHref}
          className="rounded-full border px-4 py-2 text-sm font-semibold"
        >
          {dict.demoSeeFirstOpen}
        </Link>
        <Link
          href={demoDuplicateHref}
          className="btn-gold inline-block rounded-full px-4 py-2 text-sm font-bold"
        >
          {dict.demoUseSetup}
        </Link>
      </div>
    </section>
  );
}
