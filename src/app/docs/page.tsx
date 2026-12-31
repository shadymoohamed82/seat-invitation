"use client";

/**
 * /docs — public, read-only API reference (Scalar, MIT).
 * Self-hosted bundle, no CDN/fonts. Try-it OFF (credentials are
 * bearer-equivalent; Scalar's switch is global).
 *
 * Identity33: the ONE public header (brand, sign-in, theme,
 * language) and Scalar follows the reader's theme — cloud by
 * day, deep night by dark, vivid action accent in both. No
 * forced-dark third-party identity.
 */
import { ApiReferenceReact } from "@scalar/api-reference-react";
import { useTheme } from "next-themes";
import { useLang } from "@/components/LanguageProvider";
import PublicHeader from "@/components/design/PublicHeader";
import PublicFooter from "@/components/design/PublicFooter";
import "@scalar/api-reference-react/style.css";

export default function DocsPage() {
  const { dict, lang } = useLang();
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  return (
    <>
      <div className="mx-auto max-w-6xl px-5 pt-6 sm:px-8">
        <PublicHeader dict={dict} lang={lang} />
      </div>
      <ApiReferenceReact
        configuration={{
          url: "/api/openapi.json",
          theme: "default",
          layout: "modern",
          darkMode: dark,
          forceDarkModeState: dark ? "dark" : "light",
          hideDarkModeToggle: true,
          hideTestRequestButton: true,
          hideClientButton: true,
          mcp: { disabled: true },
          showDeveloperTools: "never",
          withDefaultFonts: false,
          // Scalar palette resolves through the one token source
          // (tokens.css chrome roles): cloud light / night dark
          // follow html.dark, so no per-page hex can drift.
          customCss: `
            .light-mode, .dark-mode {
              --scalar-color-accent: var(--chrome-accent);
              --scalar-background-1: var(--chrome-bg);
              --scalar-background-2: var(--chrome-surface);
              --scalar-background-3: var(--chrome-raised);
              --scalar-color-1: var(--chrome-ink);
              --scalar-color-2: var(--chrome-ink-2);
              --scalar-border-color: var(--chrome-line);
            }
          `,
        }}
      />
      <div className="mx-auto max-w-6xl px-5 pb-16 sm:px-8">
        <PublicFooter dict={dict} lang={lang} />
      </div>
    </>
  );
}
