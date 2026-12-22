"use client";
/**
 * Invitation room hero (P3 / P2 step 1) — the phone preview is
 * the REAL guest renderer (the guest-view renderer, sealed, tap the
 * seal exactly as published), framed as a phone. Share lives
 * below in LinksPanel (data-true); Edit mounts the existing
 * editor unchanged via Settings — mount move only, no redesign.
 * Nothing here records a guest open: guest-view is the sample.
 */
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { HUB_COPY } from "@/lib/shared/couple-hub";
import GuestViewSample from "@/components/invite/GuestViewSample";

const COPY = {
  edit: { en: "Edit the invitation", ar: "عدّلوا الدعوة" },
  full: { en: "Open it full screen", ar: "افتحوها بملء الشاشة" },
} as const;

export default function InvitationRoom({ eventId }: { eventId: string }) {
  const { lang } = useLang();
  const guestView = `/events/${eventId}/guest-view`;
  return (
    <div className="mt-4 flex flex-col items-center gap-4" data-invitation-room>
      <div className="max-h-[640px] w-full max-w-[390px] overflow-y-auto overflow-x-hidden rounded-[2rem] border border-[var(--gold-hairline-strong)] shadow-lg">
        <GuestViewSample eventId={eventId} embedded />
      </div>
      <p className="chrome-ink-2 max-w-md text-center text-sm leading-relaxed">
        {HUB_COPY.guestViewWhy[lang]}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        {/* Transform4: the editor lives below in this room —
            no Edit link to a settings page that no longer exists. */}
        <a href="#settings-wedding-film"
          className="chrome-btn-secondary inline-flex min-h-11 items-center rounded-full px-6 py-2.5 text-sm font-semibold">
          {COPY.edit[lang]}
        </a>
        <Link href={guestView}
          className="chrome-btn-secondary inline-flex min-h-11 items-center rounded-full px-6 py-2.5 text-sm font-semibold">
          {COPY.full[lang]}
        </Link>
      </div>
    </div>
  );
}
