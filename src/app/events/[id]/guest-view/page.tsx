import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { HUB_COPY } from "@/lib/shared/couple-hub";
import GuestViewSample from "@/components/invite/GuestViewSample";
import {
  DeletedEventExit,
  UnknownEventExit,
  resolveUnknownEvent,
} from "@/app/_frame/CalmExit";

export const dynamic = "force-dynamic";

/**
 * Guest view (shape S7, plan §4.5): the couple sees the real
 * invitation as guests see it — one tap from the hub, working
 * sample with their names, seal ritual intact, nothing recorded.
 * Noindex: this is the host's checking surface, never a public
 * door; the data shown is exactly the guest link's public
 * payload, no guest data, no new authority.
 */
export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return {
    title: `${HUB_COPY.guestView[lang]} — ${dict.brand}`,
    robots: { index: false, follow: false },
  };
}

export default async function GuestViewPage({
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
  return <GuestViewSample eventId={id} />;
}
