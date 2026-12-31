"use client";

/**
 * The Scalar island inside /docs (Efficiency37 defect 7): the
 * interactive reference stays client-side, but the page around
 * it — title, what this is, endpoint index — is server-rendered
 * in page.tsx so no-JS readers, crawlers and AEO never meet a
 * shell. Self-hosted bundle, no CDN/fonts. Try-it OFF
 * (credentials are bearer-equivalent; Scalar's switch is global).
 */
import { ApiReferenceReact } from "@scalar/api-reference-react";
import { useTheme } from "next-themes";
import "@scalar/api-reference-react/style.css";

export default function DocsReference() {
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  return (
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
            --scalar-color-3: var(--chrome-ink-2);
            --scalar-border-color: var(--chrome-line);
          }
        `,
      }}
    />
  );
}
