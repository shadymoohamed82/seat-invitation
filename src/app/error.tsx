"use client";

/**
 * Route error boundary (Figma-polish round) — before this, a runtime
 * error fell to Next.js's default English page: a dead end for a
 * guest or door phone, and a language-purity breach in Arabic. Now
 * every surface fails inside the one identity: an arch-topped
 * cloud/night card, what happened + the remedy in the active
 * language (NN/g: plain, blameless, constructive), one retry, one way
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
          background: "var(--chrome-surface)",
          color: "var(--chrome-ink)",
          border: "1px solid var(--chrome-line)",
          borderRadius: "var(--arch-radius)",
          boxShadow: "var(--identity-shadow)",
        }}
      >
        <p className="eyebrow eyebrow-gold">
          {dict.brand}
        </p>
        <h1 className="chrome-title mt-4 text-4xl leading-tight">
          {dict.errorTitle}
        </h1>
        <p className="chrome-ink-2 mx-auto mt-4 max-w-sm text-sm leading-relaxed">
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
              border: "1px solid var(--chrome-line-strong)",
              color: "var(--chrome-ink)",
            }}
          >
            {dict.notFoundBack}
          </Link>
        </div>
      </section>
    </main>
  );
}
