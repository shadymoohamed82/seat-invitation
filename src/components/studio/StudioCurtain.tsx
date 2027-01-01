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
      className="sys-link ms-3"
    >
      {COPY[lang].designs}
    </Link>
  );
}

export function CreateProfessional({ lang }: { lang: Lang }) {
  return (
    <details data-create-professional className="sys-card sys-disclosure">
      <summary>
        {COPY[lang].proTitle}
      </summary>
      <p className="sys-small sys-muted mt-2">
        {COPY[lang].proWhat}
      </p>
      <Link
        href={localizedHref("/events/new", lang)}
        className="btn-secondary mt-3"
      >
        {COPY[lang].proAction}
      </Link>
    </details>
  );
}
