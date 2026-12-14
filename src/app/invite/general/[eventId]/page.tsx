import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { parseGeneralSegment } from "@/lib/shared/named-link";
import GeneralLinkForm from "@/components/GeneralLinkForm";

export const dynamic = "force-dynamic";

// v2.5 (B): every page has its own title, in the active language.
export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return { title: `${dict.yourInvitation} — ${dict.brand}` };
}

export default async function GeneralInvitePage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId: segment } = await params;
  // Named couple link: the slug is decoration; only the
  // unguessable event id resolves. A slug-only guess gets the
  // same 404 as an unknown id — nothing to enumerate.
  const eventId = parseGeneralSegment(segment);
  if (!eventId) notFound();
  return <GeneralLinkForm eventId={eventId} />;
}
