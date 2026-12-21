import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { getEvent } from "@/features/events";
import SettingsLegacyRedirect from "@/components/settings/SettingsLegacyRedirect";
import { isSimpleConfirmation } from "@/lib/shared/persona-defaults";
import {
  DeletedEventExit,
  UnknownEventExit,
  resolveUnknownEvent,
} from "@/app/_frame/CalmExit";

export const dynamic = "force-dynamic";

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
      ? `${event.name} — ${dict.eventSettings}`
      : `${dict.eventSettings} — ${dict.brand}`,
  };
}

/**
 * Transform4: settings dissolved into the organizer rooms.
 * This route only redirects — hash-aware, into the room that
 * owns the field (SettingsLegacyRedirect + settingsGroups).
 * Unknown/deleted keep their calm exits, server-side.
 */
export default async function SettingsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const unknown = await resolveUnknownEvent(id);
  if (unknown.kind === "unknown") return <UnknownEventExit dict={dict} />;
  if (unknown.kind === "deleted")
    return <DeletedEventExit dict={dict} eventName={unknown.eventName} />;
  const event = await getEvent(id);
  return (
    <SettingsLegacyRedirect
      eventId={id}
      hasNight={
        event != null &&
        (event.venueId != null ||
          event.mealOptions.length > 0 ||
          !isSimpleConfirmation({
            eventType: event.eventType,
            doorMode: event.doorMode,
            hasSeating: false,
            mealCount: event.mealOptions.length,
          }))
      }
    />
  );
}
