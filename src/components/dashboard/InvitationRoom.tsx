"use client";
/**
 * Invitation room (P3; Design40 S3 share-first) — the phone
 * preview is the REAL guest renderer (sealed, tap the seal
 * exactly as published). Coherence36: the preview is NOT
 * height-capped/faded any more — a clipped window whose seal
 * opened into hidden content was a different, broken depiction
 * of the same invitation. The full invitation scrolls in the
 * room exactly as guests open it; Share (children, composed by
 * Dashboard) is sticky, so it stays reachable without clipping
 * the preview. Edit and full screen are quiet rows under
 * Share, never equal buttons competing with it. Nothing here
 * records a guest open: guest-view is sample.
 */
import type { ReactNode } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { HUB_COPY } from "@/lib/shared/couple-hub";
import GuestViewSample from "@/components/invite/GuestViewSample";

const COPY = {
  edit: { en: "Edit the invitation", ar: "عدّلوا الدعوة" },
  full: { en: "Open it full screen", ar: "افتحوها بملء الشاشة" },
} as const;

export default function InvitationRoom({
  eventId,
  children,
}: {
  eventId: string;
  /** Share (LinksPanel) — directly under the preview. Its sticky
   * bar sticks within the room section, editor included. The
   * editor itself composes after this room block, in More. */
  children?: ReactNode;
}) {
  const { lang } = useLang();
  const guestView = `/events/${eventId}/guest-view`;
  return (
    <div className="mt-4" data-invitation-room>
      <div className="mx-auto w-full max-w-[390px]">
        <div data-invitation-preview className="overflow-hidden rounded-[2rem] border border-[color-mix(in_srgb,var(--scene-blue)_22%,var(--chrome-line))] shadow-lg">
          <GuestViewSample eventId={eventId} embedded />
        </div>
      </div>
      <p className="chrome-ink-2 mx-auto mt-2 max-w-md text-center text-sm leading-relaxed">
        {HUB_COPY.guestViewWhy[lang]}
      </p>
      {children}
      <div className="chrome-border mt-6 divide-y border-t" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}>
        {/* Edit lands on the editor's first field inside this
            room's More disclosure (hash opens it) — not the film
            section, not a settings page that no longer exists. */}
        <a href="#settings-invite"
          className="flex min-h-11 items-center justify-between py-2 text-sm font-semibold">
          {COPY.edit[lang]}
          <span aria-hidden className="chrome-ink-2 rtl:-scale-x-100">›</span>
        </a>
        <Link href={guestView}
          className="flex min-h-11 items-center justify-between py-2 text-sm font-semibold">
          {COPY.full[lang]}
          <span aria-hidden className="chrome-ink-2 rtl:-scale-x-100">›</span>
        </Link>
      </div>
    </div>
  );
}
