"use client";

/**
 * Studio handover: the invitation exists on the account; sharing
 * is manual — the host taps WhatsApp or copies the one guest
 * link. Nothing is ever sent automatically.
 */
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { CopyButton } from "@/components/ui";
import { sharePlan } from "@/lib/shared/studio-draft";

export default function StudioShare({
  eventId,
  filmSaved,
  name,
  date,
}: {
  eventId: string;
  filmSaved: boolean;
  name: string;
  date: string;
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
  const share = sharePlan(eventId, window.location.origin, message);
  return (
    <main className="mx-auto max-w-2xl px-4 pb-16 pt-10">
      <h1 className="font-serif text-3xl font-semibold">{dict.shareGeneralLabel}</h1>
      <p className="mt-2 opacity-80">{dict.shareGeneralOpens}</p>
      {!filmSaved && (
        <p role="alert" className="mt-4 rounded-xl border p-3 text-sm font-bold">
          {dict.errorTitle} {dict.errorNext}
        </p>
      )}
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
