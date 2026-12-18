import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/host-accounts";
import { AiAssistantRegistration } from "@/features/ai-assistant";
import { LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle } from "@/components/ui";
import StudioClient from "@/components/studio/StudioClient";

export const dynamic = "force-dynamic";

/**
 * The Studio (2026-12-17, Global Vision S2) — the named place an
 * invitation is made, no longer buried in Settings. Explore and
 * edit before signup (local draft only, no server row); the
 * session is resolved here so the save step knows whether the
 * claim is "sign in and return" or "create now" — the draft
 * itself never leaves the device until creation.
 */
export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return { title: `${dict.editorTitle} — ${dict.brand}` };
}

export default async function StudioPage() {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const session = await verifySessionToken(
    cookieStore.get(SESSION_COOKIE)?.value,
  );
  return (
    <>
      <AiAssistantRegistration pageKind="studio" pageName={dict.editorTitle} />
      <div className="mx-auto flex max-w-6xl items-center justify-end gap-2 px-4 pt-4">
        <ThemeToggle />
        <LanguageToggle />
      </div>
      <StudioClient signedIn={session !== null} />
    </>
  );
}
