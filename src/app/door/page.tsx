import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import DoorView, { DoorEventPicker } from "@/components/DoorView";

export const dynamic = "force-dynamic";

// v2.5 (B): every page has its own title, in the active language.
export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return { title: `${dict.doorCheckIn} — ${dict.brand}` };
}

// /door?event=<id> renders the ONE door view (atlas W3-01;
// /checkin redirects here). A bare /door asks for the host's door
// link/code — or offers a signed-in host their own events — and
// never enumerates or auto-selects an event.
export default async function DoorRoute({
  searchParams,
}: {
  searchParams: Promise<{ event?: string }>;
}) {
  const params = await searchParams;
  const eventId = typeof params.event === "string" ? params.event : null;
  if (!eventId) return <DoorEventPicker />;
  return <DoorView eventId={eventId} />;
}
