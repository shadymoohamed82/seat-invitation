import Link from "next/link";
import type { Dict, Lang } from "@/lib/i18n-core";
import { localizedHref } from "@/lib/shared/public-lang";

/**
 * The ONE public footer (Identity33 Lane A). Content hierarchy by
 * journey, not by page invention (GOV.UK plain/front-loaded;
 * NN/g scan-first): start (templates/pricing/sign-in), then help
 * (help/privacy). Theme lives in the public header everywhere —
 * one placement, always reachable, light/dark/EN/AR. Guest/door
 * utilities stay on the landing footer only (never entrances).
 */
const COPY = {
  en: { pricing: "Pricing", solutions: "Solutions" },
  ar: { pricing: "الأسعار", solutions: "الحلول" },
} as const;

export default function PublicFooter({ dict, lang }: { dict: Dict; lang: Lang }) {
  const copy = COPY[lang];
  const link = "quiet-link inline-flex min-h-11 items-center font-semibold";
  return (
    <footer data-public-footer className="hairline-rule mt-16 pt-8">
      <nav aria-label={dict.menuMore} className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <Link href={localizedHref("/templates", lang)} className={link}>{dict.galleryTitle}</Link>
        <Link href={localizedHref("/pricing", lang)} className={link}>{copy.pricing}</Link>
        <Link href={localizedHref("/solutions", lang)} className={link}>{copy.solutions}</Link>
        <Link href={localizedHref("/help", lang)} className={link}>{dict.trustFooterHelp}</Link>
        <Link href={localizedHref("/privacy", lang)} className={link}>{dict.trustFooterPrivacy}</Link>
        <Link href={localizedHref("/home", lang)} className={link}>{dict.landingHostSignIn}</Link>
      </nav>
      <p className="chrome-ink-2 mt-4 text-xs font-semibold">{dict.tagline}</p>
    </footer>
  );
}
