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
  // Same words as the header, everywhere (Rebuild38): one name
  // per destination — Templates, Who it's for, Pricing.
  en: { templates: "Templates", pricing: "Pricing", solutions: "Who it's for", footerNav: "Footer" },
  ar: { templates: "القوالب", pricing: "الأسعار", solutions: "لمين؟", footerNav: "روابط أساسية" },
} as const;

export default function PublicFooter({
  dict, lang, currentPath,
}: {
  dict: Dict; lang: Lang;
  /** e.g. "/templates": that link is marked current, not silent. */
  currentPath?: string;
}) {
  const copy = COPY[lang];
  const link = "quiet-link inline-flex min-h-11 items-center font-semibold";
  return (
    <footer data-public-footer className="hairline-rule mt-16 pt-8">
      <nav aria-label={copy.footerNav} className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <Link href={localizedHref("/templates", lang)} className={link} aria-current={currentPath === "/templates" ? "page" : undefined}>{copy.templates}</Link>
        <Link href={localizedHref("/pricing", lang)} className={link} aria-current={currentPath === "/pricing" ? "page" : undefined}>{copy.pricing}</Link>
        <Link href={localizedHref("/solutions", lang)} className={link} aria-current={currentPath === "/solutions" ? "page" : undefined}>{copy.solutions}</Link>
        <Link href={localizedHref("/help", lang)} className={link} aria-current={currentPath === "/help" ? "page" : undefined}>{dict.trustFooterHelp}</Link>
        <Link href={localizedHref("/privacy", lang)} className={link} aria-current={currentPath === "/privacy" ? "page" : undefined}>{dict.trustFooterPrivacy}</Link>
        <Link href={localizedHref("/home", lang)} className={link}>{dict.landingHostSignIn}</Link>
      </nav>
      <p className="chrome-ink-2 mt-4 text-xs font-semibold">{dict.tagline}</p>
    </footer>
  );
}
