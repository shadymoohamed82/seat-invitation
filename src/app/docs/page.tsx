/**
 * /docs — public, read-only API reference (Scalar, MIT).
 *
 * Efficiency37 defect 7: this was a client-only shell — text
 * extraction (and no-JS, and AEO) met a title and a skip link.
 * The page is now a server component: one h1, what this is, and
 * the endpoint index rendered from the committed contract
 * (docs/openapi.json, the same file /api/openapi.json serves),
 * with Scalar as the interactive island below. Identity33: the
 * ONE public header/footer; Scalar follows the reader's theme.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import PublicHeader from "@/components/design/PublicHeader";
import PublicFooter from "@/components/design/PublicFooter";
import DocsReference from "./DocsReference";

interface Endpoint {
  method: string;
  route: string;
  summary: string;
}

async function endpointIndex(): Promise<Endpoint[]> {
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
    return [];
  }
}

const COPY = {
  en: {
    title: "API reference",
    what: "The public, read-only reference for building on Seat Invitation — every endpoint, in the open. No account needed to read it; the interactive reference follows the index.",
    index: "Endpoint index",
    endpoints: (n: number) => `${n} endpoints in the committed contract.`,
  },
  ar: {
    title: "مرجع الواجهة البرمجية",
    what: "المرجع العام للقراءة فقط للبناء على المنصة — كل نقطة نهاية، في العلن. لا حاجة لحساب لقراءته؛ والمرجع التفاعلي بعد الفهرس.",
    index: "فهرس نقاط النهاية",
    endpoints: (n: number) => `${n} نقطة نهاية في العقد المعتمد.`,
  },
} as const;

export default async function DocsPage() {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const copy = COPY[lang];
  const endpoints = await endpointIndex();
  return (
    <>
      <div className="mx-auto max-w-6xl px-5 pt-6 sm:px-8">
        <PublicHeader dict={dict} lang={lang} currentPath="/docs" />
        <header className="mx-auto max-w-3xl pt-10 text-center">
          <p className="eyebrow eyebrow-gold">{dict.trustHelpApiTitle}</p>
          <h1 className="display-promise mx-auto mt-4">{copy.title}</h1>
          <p className="lede mx-auto mt-5 max-w-xl">{copy.what}</p>
        </header>
        <section data-docs-index aria-label={copy.index} className="mx-auto mt-10 max-w-3xl">
          <h2 className="chrome-title text-2xl">{copy.index}</h2>
          <p className="chrome-ink-2 mt-2 text-sm leading-relaxed">
            {copy.endpoints(endpoints.length)}
          </p>
          <ul className="mt-4 grid gap-1 text-sm sm:grid-cols-2">
            {endpoints.map((e) => (
              <li key={`${e.method} ${e.route}`} className="min-w-0 py-1.5">
                <span className="flex min-w-0 items-baseline gap-2">
                  <span className="eyebrow shrink-0" dir="ltr">{e.method}</span>
                  <code dir="ltr" className="min-w-0 break-words font-semibold">{e.route}</code>
                </span>
                {e.summary && <span className="chrome-ink-2 mt-0.5 block">{e.summary}</span>}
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
