import type { Metadata } from "next";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { alternatesFor, publicShareMetadata } from "@/lib/shared/seo";

/** /docs tab title: the reference names itself, not the landing. */
export async function generateMetadata(): Promise<Metadata> {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return {
    title: `API — ${dict.brand}`,
    description: dict.metaDescription,
    alternates: alternatesFor("/docs", lang),
    ...publicShareMetadata(lang, dict.brand, `API — ${dict.brand}`, dict.metaDescription),
  };
}

export default function DocsLayout({ children }: { children: ReactNode }) {
  return children;
}
