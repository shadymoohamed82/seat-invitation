"use client";

/**
 * Studio handover — data-true to the link dial the host chose.
 * General: the one guest link, shared manually (WhatsApp tap or
 * copy). Private: there is NO general link to hand out; each
 * guest's own link is issued from the guests list, so this
 * screen says exactly that and takes the host there. Nothing
 * is ever sent automatically.
 */
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { CopyButton } from "@/components/ui";
import { sharePlan, type StudioDraft, type StudioOccasion } from "@/lib/shared/studio-draft";
import { studioConfirmFrame } from "./confirm-frame";
import StudioShareCard from "./StudioShareCard";
import { StateNotice } from "@/components/shared/room-state";

export default function StudioShare({
  occasion,
  linkMode,
  eventId,
  filmSaved,
  name,
  date,
  onRetrySave,
  retryBusy,
}: {
  occasion: StudioOccasion;
  linkMode: StudioDraft["linkMode"];
  eventId: string;
  filmSaved: boolean;
  name: string;
  date: string;
  /** Re-save the failed film/design half to this same event. */
  onRetrySave: () => void;
  retryBusy: boolean;
}) {
  const { dict, lang } = useLang();
  const when = new Date(date);
  const locale = lang === "ar" ? "ar-EG" : "en-GB";
  const message = dict.shareGeneralMessage
    .replace("{event}", name.trim())
    .replace("{date}", when.toLocaleDateString(locale))
    .replace(
      "{time}",
      when.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" }),
    );
  const share = sharePlan(linkMode, eventId, window.location.origin, message);
  // One action in the occasion world's own colour (gold is the
  // wedding world's accent only — Design43 lane B).
  const frame = studioConfirmFrame({
    occasion, linkMode, pickMode: "instant", signedIn: true,
  });
  const primary = {
    backgroundColor: frame.accent, color: frame.onAccent,
  } as const;
  const alert = !filmSaved && (
    <StateNotice tone="danger" className="mt-4">
      <p>{dict.errorTitle} {dict.errorNext}</p>
      <button
        type="button"
        disabled={retryBusy}
        onClick={onRetrySave}
        className="mt-3 min-h-11 rounded-full border px-5 py-2.5 font-semibold disabled:opacity-60"
      >
        {retryBusy ? dict.createEventSaving : dict.tryAgain}
      </button>
    </StateNotice>
  );
  if (!share) {
    return (
      <main className="room-interior mx-auto max-w-2xl px-4 pb-16 pt-10">
        <h1 className="font-serif text-3xl font-semibold">
          {dict.sharePrivateHandoverTitle}
        </h1>
        <p className="chrome-ink-2 mt-2 leading-relaxed">{dict.sharePrivateHandoverWhat}</p>
        {alert}
        {/* Design43: the exact card each guest's own link shows
            when the organizer sends it themselves — the guest's
            name is not on it, and nothing is sent for them. */}
        <div className="mt-6">
          <StudioShareCard name={name} sampleName={name} date={date}
            linkMode="private" occasion={occasion} />
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href={`/events/${eventId}/guests`}
            style={primary}
            className="inline-flex min-h-11 items-center rounded-full px-5 py-2.5 font-semibold"
          >
            {dict.sharePrivateHandoverAction}
          </Link>
          <Link
            href={`/events/${eventId}`}
            className="inline-flex min-h-11 items-center rounded-full border px-5 py-2.5 font-semibold"
          >
            {dict.homeOpen}
          </Link>
        </div>
      </main>
    );
  }
  return (
    <main className="room-interior mx-auto max-w-2xl px-4 pb-16 pt-10">
      <h1 className="font-serif text-3xl font-semibold">{dict.shareGeneralLabel}</h1>
      <p className="chrome-ink-2 mt-2 leading-relaxed">{dict.shareGeneralOpens}</p>
      {alert}
      {/* Design42: the exact WhatsApp card guests see when the
          host sends this link themselves — no auto-send. */}
      <div className="mt-6">
        <StudioShareCard name={name} sampleName={name} date={date} occasion={occasion} />
      </div>
      <div className="chrome-card mt-6 flex items-center gap-2 px-3 py-2">
        <code className="min-w-0 flex-1 break-all text-xs" dir="ltr">
          {share.guestLink}
        </code>
        <CopyButton text={share.guestLink} label={dict.copyLink} />
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        <a
          href={share.whatsappHref}
          target="_blank"
          rel="noreferrer"
          style={primary}
          className="inline-flex min-h-11 items-center rounded-full px-5 py-2.5 font-semibold"
        >
          {dict.sendWhatsApp}<span className="sr-only"> {dict.opensWhatsApp}</span>
        </a>
        <Link
          href={`/events/${eventId}`}
          className="inline-flex min-h-11 items-center rounded-full border px-5 py-2.5 font-semibold"
        >
          {dict.homeOpen}
        </Link>
      </div>
    </main>
  );
}
