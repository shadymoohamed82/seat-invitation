import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { getEvent, publicEvent } from "@/features/events";
import { getVenue } from "@/features/seating";
import { listGuests } from "@/features/guests";
import { DEMO_EVENT_ID } from "@/features/events";
import DuplicateForm from "@/components/DuplicateForm";
import { AiAssistantRegistration } from "@/features/ai-assistant";
import { getWeddingFilm } from "@/features/wedding-film";
import { filmHasContent } from "@/lib/shared/wedding-film";
import {
  DeletedEventExit,
  UnknownEventExit,
  resolveUnknownEvent,
} from "@/app/_frame/CalmExit";

export const dynamic = "force-dynamic";

// v2.5 (B): every page has its own title, in the active language.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const event = await getEvent(id);
  return {
    title: event
      ? `${event.name} — ${dict.duplicateEvent}`
      : `${dict.duplicateEvent} — ${dict.brand}`,
  };
}

/** Duplicate a finished event — the date-review step (v1.4). */
export default async function DuplicatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  // Check10-A: an unknown event gets the one calm labelled exit
  // here, server-side — never a client skeleton/gate for an event
  // that does not exist. Deleted keeps its own words; a failed
  // read falls through to the client shell's retry.
  const unknown = await resolveUnknownEvent(id);
  if (unknown.kind === "unknown") return <UnknownEventExit dict={dict} />;
  if (unknown.kind === "deleted")
    return <DeletedEventExit dict={dict} eventName={unknown.eventName} />;
  // Duplicate cannot render without the event: an unresolved read
  // retries here and lets a real failure reach the error boundary
  // instead of masquerading as "unknown event".
  const event =
    unknown.kind === "known" ? unknown.event : await getEvent(id);
  if (!event) return <UnknownEventExit dict={dict} />;
  const venue = await getVenue(event.venueId);
  const guests = await listGuests(id);
  // Slice D1: disclose the ceremony copy in the review summary —
  // counts only; photo bytes never ride this page's props.
  const film = await getWeddingFilm(id);
  const ceremony = filmHasContent(film)
    ? {
        photos: film!.photos.length,
        programme: film!.program.length,
        music: film!.musicTrackId !== null,
        design: film!.designId !== null,
      }
    : null;
  return (
    <>
      {/* The assistant registers against the SOURCE event: the
          invitation drafted here lands on the NEW event (the
          duplicate POST carries it as the invite_text override). */}
      <AiAssistantRegistration pageKind="duplicate" pageName={dict.duplicateEvent} eventId={id} />
      <DuplicateForm
        event={publicEvent(event)}
        venue={venue}
        guestCount={guests.length}
        isDemo={id === DEMO_EVENT_ID}
        ceremony={ceremony}
      />
    </>
  );
}
