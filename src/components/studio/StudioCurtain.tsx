"use client";

/**
 * Simplify2 — strength behind curtain inside the one Create:
 * starting designs and the professional hall/seating/door
 * setup are quiet disclosures here, never competing doors.
 * AI describe is the teddy assistant already on this page.
 */
import Link from "next/link";
import type { Lang } from "@/lib/i18n-client";
import { localizedHref } from "@/lib/shared/public-lang";

const COPY = {
  en: {
    designs: "See starting designs",
    proTitle: "Need a hall, seating, meals or a door team?",
    proWhat:
      "That strength is here when you want it — open the professional setup. Nothing is forced, and describing your night to the assistant on this page works too.",
    proAction: "Open professional setup",
  },
  ar: {
    designs: "شوف تصاميم للبداية",
    proTitle: "محتاج قاعة أو مقاعد أو أكل أو فريق باب؟",
    proWhat:
      "القوة دي موجودة لما تحتاجها — افتح الإعداد الاحترافي. مفيش حاجة مفروضة، وتقدر كمان توصف ليلتك للمساعد في الصفحة دي.",
    proAction: "افتح الإعداد الاحترافي",
  },
} as const;

export function CreateDesignsLink({ lang }: { lang: Lang }) {
  return (
    <Link
      href={localizedHref("/templates", lang)}
      data-create-designs
      className="ms-3 inline-flex min-h-11 items-center text-sm font-semibold underline"
    >
      {COPY[lang].designs}
    </Link>
  );
}

export function CreateProfessional({ lang }: { lang: Lang }) {
  return (
    <details data-create-professional className="chrome-card p-4">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold">
        {COPY[lang].proTitle}
      </summary>
      <p className="chrome-ink-2 mt-2 text-sm leading-relaxed">
        {COPY[lang].proWhat}
      </p>
      <Link
        href={localizedHref("/events/new", lang)}
        className="mt-3 inline-flex min-h-11 items-center rounded-full border border-[var(--chrome-line)] px-4 py-2.5 text-sm font-semibold"
      >
        {COPY[lang].proAction}
      </Link>
    </details>
  );
}
