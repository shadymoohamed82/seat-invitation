"use client";
/** R2-7 demo honesty: one calm banner on every demo host surface
 * (dashboard/settings/guests) so explore-mode is never mistaken
 * for a real event and the daily reset is stated up front. */
import { useLang } from "@/components/LanguageProvider";

export default function DemoBanner() {
  const { dict } = useLang();
  return (
    <div role="note" data-demo-banner className="mt-8 border-s-2 py-1 ps-4" style={{ borderColor: "var(--chrome-accent-solid)" }}>
      <p className="text-sm font-semibold">{dict.demoBanner}</p>
      <p className="chrome-ink-2 mt-0.5 text-sm">{dict.demoBannerBody}</p>
    </div>
  );
}
