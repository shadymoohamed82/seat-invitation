"use client";

/**
 * Editor guest entry (slice A): the preview is the real
 * invitation, and right after it sits the one plain send step.
 * One primary action (open the real invitation), then copy /
 * WhatsApp — all manual, the host's own tap, nothing automatic.
 * Private-link and closed-link events never get a dead general
 * link: they get plain words and the right door (guest list /
 * invitation links). Copy + state truth live in
 * lib/shared/editor-guest-entry.ts (tested there).
 */
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { CopyButton } from "@/components/ui";
import { buildShareLink } from "@/lib/shared/share-link";
import { formatEventDate, formatEventTime } from "@/lib/i18n-client";
import {
  editorGuestEntry,
  type EditorSaveState,
  type EditorVariant,
} from "@/lib/shared/editor-guest-entry";

interface EntryProps {
  eventId: string;
  eventName: string;
  eventDate: string;
  linkMode?: string | null;
  generalOpen?: boolean | null;
  saveState: EditorSaveState;
  variant: EditorVariant;
  filmOff?: boolean;
}

/** Under the preview heading: how true this preview is right now. */
export function EditorPreviewTruth(props: {
  saveState: EditorSaveState;
  variant: EditorVariant;
}) {
  const { lang } = useLang();
  const entry = editorGuestEntry(
    { linkMode: "general", generalOpen: true, ...props },
    lang,
  );
  return (
    <p
      className="mt-1 text-center text-xs font-semibold"
      role="status"
      data-editor-preview-truth={props.saveState}
    >
      {entry.truth}
    </p>
  );
}

export default function EditorGuestEntry(props: EntryProps) {
  const { dict, lang } = useLang();
  const entry = editorGuestEntry(props, lang);
  if (entry.state === "unknown") return null;

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const generalLink = buildShareLink("general", origin, {
    eventId: props.eventId,
    eventName: props.eventName,
  });
  const when = props.eventDate ? new Date(props.eventDate) : null;
  const whatsAppHref =
    entry.shareable && when && !Number.isNaN(when.getTime())
      ? `https://wa.me/?text=${encodeURIComponent(
          dict.shareGeneralMessage
            .replace("{event}", props.eventName)
            .replace("{date}", formatEventDate(when, lang))
            .replace("{time}", formatEventTime(when, lang))
            .replace("{link}", generalLink),
        )}`
      : null;

  return (
    <div
      className="mt-6 border-t pt-5"
      style={{ borderColor: "var(--chrome-line)" }}
      data-editor-guest-entry={entry.state}
    >
      <p className="text-center text-base font-bold">{entry.heading}</p>
      <p className="chrome-ink-2 mx-auto mt-1 max-w-md text-center text-sm">
        {entry.line}
      </p>
      {entry.filmOffLine && (
        <p className="chrome-ink-3 mx-auto mt-1 max-w-md text-center text-xs" role="status">
          {entry.filmOffLine}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        {entry.shareable ? (
          <>
            <a
              href={generalLink}
              target="_blank"
              rel="noreferrer"
              className="btn-primary inline-flex min-h-11 items-center rounded-full px-5 py-2.5 text-sm font-bold"
              data-editor-open-real
            >
              {entry.openRealLabel}
            </a>
            <CopyButton text={generalLink} label={dict.copyLink} />
            {whatsAppHref && (
              <a
                href={whatsAppHref}
                target="_blank"
                rel="noreferrer"
                className="bg-whatsapp-solid inline-flex min-h-11 items-center rounded-full px-4 py-2.5 text-sm font-bold"
                data-editor-whatsapp
              >
                {dict.sendWhatsApp}
              </a>
            )}
          </>
        ) : entry.state === "private" ? (
          <Link
            href={`/events/${props.eventId}/guests`}
            className="btn-primary inline-flex min-h-11 items-center rounded-full px-5 py-2.5 text-sm font-bold"
          >
            {entry.guestListLabel}
          </Link>
        ) : (
          <Link
            href={`/events/${props.eventId}#links`}
            className="btn-primary inline-flex min-h-11 items-center rounded-full px-5 py-2.5 text-sm font-bold"
          >
            {entry.linksLabel}
          </Link>
        )}
      </div>
    </div>
  );
}
