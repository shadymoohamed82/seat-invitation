import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import Dashboard from "@/components/Dashboard";
import { DEMO_EVENT_ID } from "@/features/events";
import { getEvent } from "@/features/events";
import { AiAssistantRegistration } from "@/features/ai-assistant";
import { accessFunnelEnabled } from "@/lib/shared/access-mode";
import { publishHrefFor } from "@/lib/shared/self-serve-journey";
import { getDraftHooks } from "@/features/access";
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
      ? `${event.name} — ${dict.dashboard}`
      : `${dict.dashboard} — ${dict.brand}`,
  };
}

export default async function EventPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // Server-side check: the client bundle never imports the demo module
  // (it pulls in the database layer), so the flag crosses as a prop.
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  // Market journey: publish must be reachable from the dashboard.
  // Flag off = no DB read, no entry, today's page exactly; the
  // demo never funnels. Draft state is read server-side only —
  // the client receives an href or nothing, never billing state.
  // Check10-A: an unknown event gets the one calm labelled exit
  // here, server-side — never a client skeleton/gate for an event
  // that does not exist. Deleted keeps its own words; a failed
  // read falls through to the client shell's retry.
  const unknown = await resolveUnknownEvent(id);
  if (unknown.kind === "unknown") return <UnknownEventExit dict={dict} />;
  const funnelEnabled = accessFunnelEnabled() && id !== DEMO_EVENT_ID;
  const publishHref = funnelEnabled
    ? publishHrefFor({
        funnelEnabled,
        eventId: id,
        isDraft: (await getDraftHooks(id)).isDraft,
      })
    : null;
  // Review defect 1: NO venue payload crosses here. This page
  // renders before any host check, so picker venues (layoutJson,
  // features, photo) must never ride the RSC payload — not for a
  // stranger, not for a confirmation-only wedding. The Night
  // settings fetch stripped picker options through the existing
  // host-authenticated event GET when that room first opens.
  return (
    <>
      <AiAssistantRegistration pageKind="dashboard" pageName={dict.dashboard} eventId={id} hasBottomBar />
      <Dashboard eventId={id} isDemo={id === DEMO_EVENT_ID} publishHref={publishHref} />
    </>
  );
}
