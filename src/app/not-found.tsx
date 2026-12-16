/**
 * Bilingual 404 — the title and body follow the active language,
 * and the page says what to do next instead of stopping at
 * "not found". Check10-A: rendered through the one calm labelled
 * exit (src/app/_frame/CalmExit.tsx) so an unknown page and an
 * unknown event speak with the same voice and shape.
 */
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { CalmExit } from "./_frame/CalmExit";

export default async function NotFound() {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return (
    <CalmExit
      eyebrow={<p className="eyebrow eyebrow-gold">{dict.brand}</p>}
      title={dict.notFoundTitle}
      why={dict.notFoundWhy}
      href="/"
      action={dict.notFoundBack}
    />
  );
}
