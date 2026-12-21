"use client";

/**
 * /docs — public, read-only API reference (Scalar, MIT).
 *
 * Self-hosted: @scalar/api-reference-react is bundled by Next into
 * this route's chunk — no CDN script, no Google Fonts
 * (withDefaultFonts: false). The @scalar/nextjs-api-reference route
 * handler was rejected after measurement: it emits a jsDelivr CDN
 * import, so the docs page would depend on an external host.
 *
 * Try-it is OFF in v1 (hideTestRequestButton): this API's credentials
 * are bearer-equivalent and several travel in URLs (?host= IS a
 * credential), and Scalar's Try-it switch is global — all or nothing.
 * Examples in the spec are static placeholders instead; readers copy
 * a curl example into their own terminal with their own credential.
 * The page never links to a dashboard URL carrying a real secret.
 *
 * Theme: product night + champagne gold (gold var(--brand-gold) on night
 * var(--night) is 7.63:1; gold is never text on light here because the
 * reference is dark-first with the toggle hidden).
 */
import Link from "next/link";
import { ApiReferenceReact } from "@scalar/api-reference-react";
import { useLang } from "@/components/LanguageProvider";
import { localizedHref } from "@/lib/shared/public-lang";
import "@scalar/api-reference-react/style.css";

export default function DocsPage() {
  const { dict, lang } = useLang();
  return (
    <>
      {/* Clarity: /docs was a dead end — one labelled exit home,
          in the reader's language, above the reference. */}
      <nav
        aria-label={dict.navOrganizerHome}
        className="flex items-center justify-between px-5 py-3"
        style={{ background: "var(--night)", color: "var(--brand-ivory)" }}
      >
        <Link href={localizedHref("/", lang)} className="text-sm font-bold">{dict.brand}</Link>
        <Link href={localizedHref("/home", lang)} className="text-sm font-semibold underline underline-offset-4">
          {dict.navOrganizerHome}
        </Link>
      </nav>
      <ApiReferenceReact
      configuration={{
        url: "/api/openapi.json",
        theme: "default",
        layout: "modern",
        darkMode: true,
        forceDarkModeState: "dark",
        hideDarkModeToggle: true,
        hideTestRequestButton: true,
        hideClientButton: true,
        mcp: { disabled: true },
        showDeveloperTools: "never",
        withDefaultFonts: false,
        customCss: `
          .dark-mode {
            --scalar-color-accent: var(--brand-gold);
            --scalar-background-1: var(--night);
            --scalar-background-2: var(--night-surface);
            --scalar-background-3: var(--scalar-bg-3);
            --scalar-color-1: var(--brand-ivory);
            --scalar-color-2: var(--scalar-ink-2);
            --scalar-border-color: rgba(201, 162, 39, 0.27);
          }
        `,
      }}
      />
    </>
  );
}
