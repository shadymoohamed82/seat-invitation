"use client";

/**
 * Post-event guest notice (lifecycle slice L3+L2) — the calm
 * thank-you / keepsake / look-back words every guest surface
 * shows once the day has passed and replies have closed. One
 * component so the general link, the private invitation and the
 * occasion ceremonies can never drift apart; the words come
 * from guest-lifecycle (phase display only — this notice never
 * promises a link has closed or will close).
 */
import { useLang } from "@/components/LanguageProvider";
import {
  guestLifecycleCopyKeys,
  type GuestLifecycleNotice,
} from "@/lib/shared/guest-lifecycle";

export default function LifecycleNotice({
  notice,
}: {
  notice: GuestLifecycleNotice;
  /** Kept for caller compatibility; the closed voice is platform
   *  chrome now, never painted by the template accent/surface. */
  accent?: string;
  surface?: string;
}) {
  const { dict } = useLang();
  const keys = guestLifecycleCopyKeys(notice);
  return (
    <div
      data-lifecycle-notice={notice}
      className="chrome-card mx-auto mt-8 max-w-sm p-5 text-center"
    >
      <p className="text-2xl font-extrabold tracking-tight">{dict[keys.title]}</p>
      <p className="chrome-ink-2 mt-2 text-sm leading-relaxed">
        {dict[keys.body]}
      </p>
    </div>
  );
}
