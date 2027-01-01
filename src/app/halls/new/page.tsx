import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/host-accounts";
import HostHeader from "@/components/HostHeader";
import OrganizerShell from "@/components/organizer/OrganizerShell";
import HallBuilder from "./HallBuilder";
import { signInHref } from "@/lib/shared/self-serve-journey";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return { title: `${dict.hallNewTitle} — ${dict.brand}` };
}

/**
 * Standalone hall building (Wave 3 Slice 3): a signed-in host
 * builds and saves a hall without creating an event first. A
 * signed-out visitor gets the honest sign-in path, never a form
 * that would fail on save.
 */
export default async function NewHallPage() {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const session = await verifySessionToken(
    cookieStore.get(SESSION_COOKIE)?.value,
  );
  return (
    <OrganizerShell footerBrand={dict.brand} footerTagline={dict.tagline}><main className="rise mx-auto max-w-3xl px-4 ai-icon-safe-area pt-3">
      <HostHeader
        eyebrow={dict.homeHallsTitle}
        title={dict.hallNewTitle}
        subline={dict.hallNewWhat}
        spineVariant="business"
        slim
      />
      {session ? (
        <HallBuilder />
      ) : (
        <section
          className="mt-8 rounded-2xl border p-5"
          style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
        >
          <p className="chrome-ink-2 text-sm leading-relaxed">
            {dict.homeTemplatesSignInWhat}
          </p>
          <Link
            href={signInHref("/halls/new")}
            className="btn-primary mt-4 inline-block rounded-full px-5 py-3 text-sm font-bold"
          >
            {dict.homeTemplatesSignInAction}
          </Link>
        </section>
      )}
    </main></OrganizerShell>
  );
}
