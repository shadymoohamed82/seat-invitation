import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { TrustSection, TrustShell } from "@/components/trust/TrustChrome";
import { alternatesFor, ogLocale } from "@/lib/shared/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return {
    title: `${dict.trustFooterPrivacy} — ${dict.brand}`,
    description: dict.metaDescription,
    alternates: alternatesFor("/privacy", lang),
    openGraph: { type: "website", siteName: dict.brand, ...ogLocale(lang) },
  };
}

/**
 * Privacy, plainly (Slice B, check2). Every sentence maps to real
 * behaviour: account-scoped data, guest links without accounts,
 * no automatic sending, redacted analytics, profile export/erasure.
 * No invented address — contact is env-gated in TrustChrome.
 */
export default async function PrivacyPage() {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return (
    <TrustShell dict={dict} title={dict.trustPrivacyTitle} what={dict.trustPrivacyWhat}>
      <TrustSection title={dict.trustPrivacyAccountTitle} what={dict.trustPrivacyAccountWhat} />
      <TrustSection title={dict.trustPrivacyGuestsTitle} what={dict.trustPrivacyGuestsWhat} />
      <TrustSection title={dict.trustPrivacySendingTitle} what={dict.trustPrivacySendingWhat} />
      <TrustSection title={dict.trustPrivacyCookiesTitle} what={dict.trustPrivacyCookiesWhat} />
      <TrustSection
        title={dict.trustPrivacyControlTitle}
        what={dict.trustPrivacyControlWhat}
        action={{ href: "/home/profile", label: dict.landingHostSignIn }}
      />
    </TrustShell>
  );
}
