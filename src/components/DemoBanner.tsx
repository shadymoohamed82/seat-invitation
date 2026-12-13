"use client";
/** R2-7 demo honesty: one calm banner on every demo host surface
 * (dashboard/settings/guests) so explore-mode is never mistaken
 * for a real event and the daily reset is stated up front. */
import { useLang } from "@/components/LanguageProvider";

export default function DemoBanner() {
  const { dict } = useLang();
  return (
    <div role="note" data-demo-banner className="mt-4 rounded-2xl border border-[#C9A22766] bg-[#C9A22714] px-4 py-3">
      <p className="text-sm font-semibold">{dict.demoBanner}</p>
      <p className="mt-0.5 text-sm opacity-70">{dict.demoBannerBody}</p>
    </div>
  );
}
