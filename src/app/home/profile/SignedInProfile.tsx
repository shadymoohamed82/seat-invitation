"use client";

/**
 * Signed-in profile page shell (Step 4, integration round).
 *
 * The server page (page.tsx) fetches the profile + venues; this
 * client shell owns the dirty state so the "Back to my events"
 * link can guard it. The guard is the in-app half of the
 * unsaved-changes protection (the other half is the editor's
 * beforeunload listener, which covers refresh / tab close / hard
 * navigation): leaving through this link with unsaved edits asks
 * first, in the current language, and stays put on "Cancel".
 * Nothing here navigates on the host's behalf — a confirmed leave
 * is just the link doing what links do.
 */
import { useState } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import type { OrganizerProfile } from "@/features/organizer";
import ProfileEditor, { type ProfileVenueOption } from "./ProfileEditor";
import AccountDataPanel from "./AccountDataPanel";

export default function SignedInProfile({
  initial,
  venues,
}: {
  initial: OrganizerProfile | null;
  venues: ProfileVenueOption[];
}) {
  const { dict } = useLang();
  const [dirty, setDirty] = useState(false);

  return (
    <div className="mt-8">
      <div className="mb-8">
        <Link
          href="/home"
          onClick={(e) => {
            if (dirty && !window.confirm(dict.profileUnsavedLeave)) {
              e.preventDefault();
            }
          }}
          className="inline-block rounded-full border px-5 py-3 text-sm font-semibold"
          style={{ borderColor: "var(--gold-hairline-solid)" }}
        >
          {dict.profileBackHome}
        </Link>
      </div>
      <ProfileEditor initial={initial} venues={venues} onDirtyChange={setDirty} />
      <AccountDataPanel />
    </div>
  );
}
