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
  accent,
  surface,
}: {
  notice: GuestLifecycleNotice;
  /** Theme gold/accent for the hairline; falls back to gold. */
  accent?: string;
  surface?: string;
}) {
  const { dict } = useLang();
  const keys = guestLifecycleCopyKeys(notice);
  return (
    <div
      data-lifecycle-notice={notice}
      className="mx-auto mt-8 max-w-sm rounded-2xl border p-5 text-center shadow-sm"
      style={{
        borderColor: `${accent ?? "#C9A227"}55`,
        ...(surface ? { background: surface } : {}),
      }}
    >
      <p className="font-serif text-2xl font-semibold">{dict[keys.title]}</p>
      <p className="mt-2 text-sm leading-relaxed opacity-80">
        {dict[keys.body]}
      </p>
    </div>
  );
}
