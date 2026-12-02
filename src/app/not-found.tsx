/**
 * Bilingual 404 (v2.5, B) — the old page was Next.js's default
 * English one. The title and body follow the active language, and
 * the page says what to do next instead of stopping at "not found".
 */
import Link from "next/link";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";

export default async function NotFound() {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return (
    <main className="mx-auto max-w-xl px-4 pb-16 pt-16 text-center">
      <p className="eyebrow" style={{ color: "#C9A227" }}>
        {dict.brand}
      </p>
      <h1 className="font-serif mt-4 text-4xl font-semibold">
        {dict.notFoundTitle}
      </h1>
      <p className="mt-4 text-sm opacity-80">{dict.notFoundWhy}</p>
      <p className="mt-6">
        <Link
          href="/"
          className="btn-gold inline-block rounded-full px-5 py-3 text-sm font-bold tracking-wide"
        >
          {dict.notFoundBack}
        </Link>
      </p>
    </main>
  );
}
