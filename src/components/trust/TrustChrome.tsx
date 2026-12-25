/**
 * Trust surfaces (Slice B, check2) — one calm shell for /privacy
 * and /help. Waheed: emotion before features, one distinct element
 * (the plain-spoken title), one next step per section, choice diet.
 * Contact renders ONLY from operator-configured env
 * (support-contact leaf): unset = no contact line at all, never an
 * invented address. Pricing lives on /pricing (EGP founding
 * bands, approved 2026-12-21); trust pages link, never restate.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import type { Dict, Lang } from "@/lib/i18n-core";
import { APP_VERSION } from "@/lib/version";
import { hasSupportContact, supportContact } from "@/lib/shared/support-contact";
import ArchMark from "@/components/design/ArchMark";
import { LanguageToggle } from "@/components/LanguageProvider";
import { localizedHref } from "@/lib/shared/public-lang";

const FOOTER_COPY = {
  en: { systemMap: "System map", checklist: "I want to…", version: "Version" },
  ar: { systemMap: "خريطة المنصة", checklist: "عايز…", version: "الإصدار" },
} as const;

export function TrustShell({
  dict,
  title,
  what,
  children,
  currentPath,
  lang = "en",
}: {
  dict: Dict;
  title: string;
  what: string;
  children: ReactNode;
  /** UX-A: the page showing this shell never links to itself. */
  currentPath?: string;
  lang?: Lang;
}) {
  const footer = FOOTER_COPY[lang];
  return (
    <main className="trust-screen rise core-motion mx-auto max-w-3xl px-5 pb-24 pt-6 sm:px-8">
      {/* Public header, not the signed-in spine: a stranger on
          help/privacy is not inside an account (templates
          precedent). Brand home + sign-in + language, then the
          one plain title. */}
      <header data-public-header className="flex items-center justify-between gap-3">
        <Link href={localizedHref("/", lang)} className="flex min-h-11 min-w-0 items-center gap-2 font-bold">
          <ArchMark className="h-7 w-7 shrink-0" />
          <span className="truncate">{dict.brand}</span>
        </Link>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <Link href={localizedHref("/home", lang)} className="inline-flex min-h-[44px] items-center rounded-full border px-4 text-sm font-bold" style={{ borderColor: "var(--chrome-line-strong)", color: "var(--chrome-ink)" }}>
            {dict.landingHostSignIn}
          </Link>
          <LanguageToggle />
        </div>
      </header>
      <h1 className="chrome-title mt-8 text-4xl leading-tight">{title}</h1>
      <p className="chrome-ink-2 mt-2 max-w-xl text-sm leading-relaxed">{what}</p>
      <div className="mt-10 space-y-8">{children}</div>
      <TrustContact dict={dict} />
      <footer className="hairline-rule mt-16 pt-8">
        <nav aria-label={dict.menuMore} className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {currentPath !== "/privacy" && (
            <Link href={localizedHref("/privacy", lang)} className="quiet-link inline-flex min-h-11 items-center font-semibold">{dict.trustFooterPrivacy}</Link>
          )}
          {currentPath !== "/help" && (
            <Link href={localizedHref("/help", lang)} className="quiet-link inline-flex min-h-11 items-center font-semibold">{dict.trustFooterHelp}</Link>
          )}
          <Link href={localizedHref("/home", lang)} className="quiet-link inline-flex min-h-11 items-center font-semibold">{dict.landingHostSignIn}</Link>
          <Link href={localizedHref("/", lang)} className="quiet-link inline-flex min-h-11 items-center font-semibold">{dict.notFoundBack}</Link>
          {currentPath !== "/help" && (
            <>
              <Link href={localizedHref("/help#system-map", lang)} className="quiet-link inline-flex min-h-11 items-center font-semibold">{footer.systemMap}</Link>
              <Link href={localizedHref("/help#journeys", lang)} className="quiet-link inline-flex min-h-11 items-center font-semibold">{footer.checklist}</Link>
            </>
          )}
        </nav>
        <p data-app-version={APP_VERSION} className="chrome-ink-2 mt-4 text-xs">
          {footer.version} <span dir="ltr">{APP_VERSION}</span>
        </p>
      </footer>
    </main>
  );
}

export function TrustSection({
  id,
  title,
  what,
  action,
}: {
  id?: string;
  title: string;
  what: string;
  action?: { href: string; label: string };
}) {
  return (
    <section id={id} className="trust-section chrome-card scroll-mt-8 p-5 sm:p-6">
      <h2 className="chrome-title text-2xl">{title}</h2>
      <p className="chrome-ink-2 mt-2 max-w-xl text-sm leading-relaxed">{what}</p>
      {action && (
        <Link href={action.href} className="trust-action mt-3 inline-flex min-h-11 items-center text-sm font-semibold underline">
          {action.label}
        </Link>
      )}
    </section>
  );
}

/** Env-gated contact: absent until the operator configures it. */
export function TrustContact({ dict }: { dict: Dict }) {
  const contact = supportContact();
  if (!hasSupportContact(contact)) return null;
  return (
    <section className="trust-section chrome-card mt-8 p-5 sm:p-6">
      <h2 className="chrome-title text-2xl">{dict.trustContactTitle}</h2>
      <p className="chrome-ink-2 mt-2 max-w-xl text-sm leading-relaxed">{dict.trustContactWhat}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        {contact.email && (
          <a href={`mailto:${contact.email}`} className="btn-gold inline-block rounded-full px-5 py-3 text-sm font-bold tracking-wide">
            {dict.trustContactEmail}
          </a>
        )}
        {contact.whatsappUrl && (
          <a href={contact.whatsappUrl} className="chrome-btn-secondary inline-block rounded-full px-5 py-3 text-sm font-semibold">
            {dict.trustContactWhatsapp}
          </a>
        )}
      </div>
    </section>
  );
}
