/**
 * /docs — public, read-only API reference (Scalar, MIT).
 *
 * Efficiency37 defect 7: this was a client-only shell — text
 * extraction (and no-JS, and AEO) met a title and a skip link.
 * The page is now a server component: one h1, what this is, and
 * the endpoint index rendered from the public contract
 * (docs/openapi.json, the same file /api/openapi.json serves),
 * with Scalar as the interactive island below. Identity33: the
 * ONE public header/footer; Scalar follows the reader's theme.
 */
import type { Metadata } from "next";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import PublicHeader from "@/components/design/PublicHeader";
import PublicFooter from "@/components/design/PublicFooter";
import { alternatesFor, publicShareMetadata } from "@/lib/shared/seo";
import { siteBase } from "@/lib/shared/site-url";
import DocsReference from "./DocsReference";

interface Endpoint {
  method: string;
  route: string;
  summary: string;
}

async function endpointIndex(): Promise<Endpoint[] | null> {
  try {
    const raw = await readFile(
      path.join(process.cwd(), "docs", "openapi.json"),
      "utf8",
    );
    const spec = JSON.parse(raw) as {
      paths?: Record<string, Record<string, { summary?: string }>>;
    };
    const out: Endpoint[] = [];
    for (const [route, ops] of Object.entries(spec.paths ?? {})) {
      for (const [method, op] of Object.entries(ops)) {
        if (!["get", "post", "put", "patch", "delete"].includes(method)) continue;
        out.push({ method: method.toUpperCase(), route, summary: op.summary ?? "" });
      }
    }
    return out.sort((a, b) => a.route.localeCompare(b.route) || a.method.localeCompare(b.method));
  } catch {
    // Honest failure: null renders "unavailable", never a
    // false "0 endpoints" claim (gate: no silent failure).
    return null;
  }
}

const COPY = {
  en: {
    title: "API reference",
    what: "The public, read-only reference for building on Seat Invitation — every endpoint, in the open. No account needed to read it; the interactive reference follows the index.",
    index: "Endpoint index",
    endpoints: (n: number) => `${n} endpoints, listed below.`,
    unavailable: "The endpoint list could not be loaded just now — the interactive reference below still works.",
  },
  ar: {
    title: "مرجع الواجهة البرمجية",
    what: "المرجع العام للقراءة فقط للبناء على المنصة — كل نقطة نهاية، في العلن. لا حاجة لحساب لقراءته؛ والمرجع التفاعلي بعد الفهرس.",
    index: "فهرس نقاط النهاية",
    endpoints: (n: number) => `${n} نقطة نهاية، في القائمة تحت.`,
    unavailable: "قائمة نقاط النهاية ما اتحمّلتش دلوقتي — والمرجع التفاعلي تحت شغال.",
  },
} as const;

export async function generateMetadata(): Promise<Metadata> {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const copy = COPY[lang];
  const dict = getDict(lang);
  const title = `${copy.title} — ${dict.brand}`;
  return {
    metadataBase: new URL(siteBase()),
    title,
    description: copy.what,
    alternates: alternatesFor("/docs", lang),
    ...publicShareMetadata(lang, dict.brand, title, copy.what),
  };
}

export default async function DocsPage() {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const copy = COPY[lang];
  const endpoints = await endpointIndex();
  return (
    <>
      <div className="mx-auto max-w-6xl px-5 pt-6 sm:px-8">
        <PublicHeader dict={dict} lang={lang} currentPath="/docs" />
        <header className="mx-auto max-w-3xl pt-4 text-center sm:pt-10">
          <p className="eyebrow eyebrow-gold">{dict.trustHelpApiTitle}</p>
          <h1 className="display-promise display-page mx-auto mt-2">{copy.title}</h1>
          <p className="lede mx-auto mt-5 max-w-xl">{copy.what}</p>
        </header>
        <section data-docs-index aria-label={copy.index} className="mx-auto mt-10 max-w-3xl">
          <h2 className="chrome-title text-2xl">{copy.index}</h2>
          {endpoints === null ? (
            <p data-docs-unavailable role="status" className="chrome-ink-2 mt-2 text-sm leading-relaxed">
              {copy.unavailable}
            </p>
          ) : (
            <p className="chrome-ink-2 mt-2 text-sm leading-relaxed">
              {copy.endpoints(endpoints.length)}
            </p>
          )}
          <ul className="mt-4 grid gap-1 text-sm sm:grid-cols-2">
            {(endpoints ?? []).map((e) => (
              <li key={`${e.method} ${e.route}`} className="min-w-0 py-1.5">
                <span className="flex min-w-0 items-baseline gap-2">
                  <span className="eyebrow shrink-0" dir="ltr">{e.method}</span>
                  <code dir="ltr" className="min-w-0 break-words font-semibold">{e.route}</code>
                </span>
                {e.summary && <span dir="auto" className="chrome-ink-2 mt-0.5 block">{e.summary}</span>}
              </li>
            ))}
          </ul>
        </section>
      </div>
      <DocsReference />
      <div className="mx-auto max-w-6xl px-5 pb-16 sm:px-8">
        <PublicFooter dict={dict} lang={lang} currentPath="/docs" />
      </div>
    </>
  );
}
