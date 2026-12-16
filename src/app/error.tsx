"use client";

/**
 * Route error boundary (Figma-polish round) — before this, a runtime
 * error fell to Next.js's default English page: a dead end for a
 * guest or door phone, and a language-purity breach in Arabic. Now
 * every surface fails inside the identity: an arch-topped evergreen
 * card, what happened in the active language, one retry, one way
 * home. No price, no lock, no jargon — the guest rules hold here too.
 */
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { dict } = useLang();
  return (
    <main className="mx-auto flex min-h-[70dvh] max-w-xl items-center px-4 py-16">
      <section
        role="alert"
        className="w-full px-6 py-12 text-center"
        style={{
          background:
            "linear-gradient(160deg, var(--evergreen-10), var(--evergreen-12))",
          color: "var(--xmas-ink)",
          border: "1px solid var(--foil-hairline)",
          borderRadius: "var(--arch-radius)",
          boxShadow: "var(--identity-shadow)",
        }}
      >
        <p className="eyebrow" style={{ color: "var(--foil-3)" }}>
          {dict.brand}
        </p>
        <h1 className="font-serif mt-4 text-4xl font-semibold leading-tight">
          {dict.errorTitle}
        </h1>
        <p className="mx-auto mt-4 max-w-sm text-sm leading-relaxed opacity-85">
          {dict.errorWhy} {dict.errorNext}
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="btn-gold min-h-11 rounded-full px-6 py-3 text-sm font-bold tracking-wide"
          >
            {dict.tryAgain}
          </button>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center rounded-full px-6 py-3 text-sm font-bold tracking-wide"
            style={{
              border: "1px solid var(--foil-hairline)",
              color: "var(--xmas-ink)",
            }}
          >
            {dict.notFoundBack}
          </Link>
        </div>
      </section>
    </main>
  );
}
