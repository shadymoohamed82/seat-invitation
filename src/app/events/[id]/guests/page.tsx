import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import GuestManager from "@/components/GuestManager";
import { DEMO_EVENT_ID, getEvent } from "@/features/events";
import { AiAssistantRegistration } from "@/features/ai-assistant";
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
      ? `${event.name} — ${dict.guests}`
      : `${dict.guests} — ${dict.brand}`,
  };
}

export default async function GuestsPage({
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
  return (
    <>
      <AiAssistantRegistration pageKind="guests" pageName={dict.guests} eventId={id} />
      <GuestManager eventId={id} isDemo={id === DEMO_EVENT_ID} />
    </>
  );
}
