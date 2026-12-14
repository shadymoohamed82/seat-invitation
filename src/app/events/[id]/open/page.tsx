import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/host-accounts";
import { accessFunnelEnabled } from "@/lib/shared/access-mode";
import { DEMO_EVENT_ID, getEvent } from "@/features/events";
import { getActivationState } from "@/features/access";
import HostHeader from "@/components/HostHeader";
import OpenEventClient from "./OpenEventClient";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return { title: `${dict.draftOpenButton} — ${dict.brand}` };
}

/**
 * Open-my-event funnel (access slice 6): register wall with
 * intent preserved, draft miniature, price preview, manual
 * activation and awaiting state — host-only, behind the flag
 * (off = the page does not exist, zero change). The demo never
 * funnels: it stays the open shop window. Price and lock copy
 * are resolved server-side for the owner only; a signed-in
 * non-owner and a visitor never receive another host's billing
 * state (the client gets state, counts and caps only when the
 * session owns the event).
 */
export default async function OpenEventPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!accessFunnelEnabled()) notFound();
  const { id } = await params;
  if (id === DEMO_EVENT_ID) notFound();
  const event = await getEvent(id);
  if (!event) notFound();
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const session = await verifySessionToken(cookieStore.get(SESSION_COOKIE)?.value);
  const activation = session
    ? await getActivationState({ accountId: session.account.id, eventId: id })
    : null;

  return (
    <main className="rise mx-auto max-w-3xl px-4 ai-icon-safe-area pt-8 pb-16">
      <HostHeader
        eyebrow={dict.brand}
        title={dict.draftOpenButton}
        subline={dict.openEventSaved}
      />
      <OpenEventClient
        eventId={id}
        eventName={event.name}
        eventDate={event.date}
        signedIn={session !== null}
        isOwner={activation !== null}
        state={activation?.state ?? "register"}
        billableGuests={activation?.billableGuests ?? 0}
        fittingCap={activation?.fittingCap ?? null}
        demoHref={`/events/${DEMO_EVENT_ID}`}
        eventType={event.eventType}
      />
    </main>
  );
}
