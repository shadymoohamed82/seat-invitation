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
import { sharePlan, type StudioDraft } from "@/lib/shared/studio-draft";
import StudioShareCard from "./StudioShareCard";

export default function StudioShare({
  linkMode,
  eventId,
  filmSaved,
  name,
  date,
  onRetrySave,
  retryBusy,
}: {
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
  const alert = !filmSaved && (
    <div role="alert" className="mt-4 rounded-xl border p-3 text-sm font-bold">
      <p>{dict.errorTitle} {dict.errorNext}</p>
      <button
        type="button"
        disabled={retryBusy}
        onClick={onRetrySave}
        className="btn-gold mt-3 min-h-11 rounded-full px-5 py-2.5 font-semibold disabled:opacity-60"
      >
        {retryBusy ? dict.createEventSaving : dict.tryAgain}
      </button>
    </div>
  );
  if (!share) {
    return (
      <main className="mx-auto max-w-2xl px-4 pb-16 pt-10">
        <h1 className="font-serif text-3xl font-semibold">
          {dict.sharePrivateHandoverTitle}
        </h1>
        <p className="mt-2 opacity-80">{dict.sharePrivateHandoverWhat}</p>
        {alert}
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href={`/events/${eventId}/guests`}
            className="btn-gold inline-flex min-h-11 items-center rounded-full px-5 py-2.5 font-semibold"
          >
            {dict.sharePrivateHandoverAction}
          </Link>
          <Link
            href={`/events/${eventId}`}
            className="inline-flex min-h-11 items-center rounded-full border px-5 py-2.5 font-semibold"
          >
            {dict.continue}
          </Link>
        </div>
      </main>
    );
  }
  return (
    <main className="mx-auto max-w-2xl px-4 pb-16 pt-10">
      <h1 className="font-serif text-3xl font-semibold">{dict.shareGeneralLabel}</h1>
      <p className="mt-2 opacity-80">{dict.shareGeneralOpens}</p>
      {alert}
      {/* Design42: the exact WhatsApp card guests see when the
          host sends this link themselves — no auto-send. */}
      <div className="mt-6">
        <StudioShareCard name={name} sampleName={name} date={date} />
      </div>
      <div className="mt-6 flex items-center gap-2 rounded-xl border px-3 py-2">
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
          className="btn-gold inline-flex min-h-11 items-center rounded-full px-5 py-2.5 font-semibold"
        >
          {dict.sendWhatsApp}
        </a>
        <Link
          href={`/events/${eventId}`}
          className="inline-flex min-h-11 items-center rounded-full border px-5 py-2.5 font-semibold"
        >
          {dict.continue}
        </Link>
      </div>
    </main>
  );
}
