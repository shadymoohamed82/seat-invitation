import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import Link from "next/link";
import ResendLink, { type RecoverPath } from "@/components/ResendLink";
import { LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle } from "@/components/ui";
import identity from "@/components/identity33/identity.module.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return { title: `${dict.recoverTitle} — ${dict.brand}` };
}

/**
 * /invite/recover (R2-4) — the calm home for a lost invitation
 * link, reached from the landing's quiet footer link and from
 * invite error states. Event context (?event=) is carried in only
 * from surfaces that already know the event (general link, door,
 * invite error); it is never listed or guessed here, so the phone
 * path cannot probe events. ?have= preselects a path when the
 * linking surface already knows what the guest still has.
 */
export default async function RecoverPage({
  searchParams,
}: {
  searchParams: Promise<{ event?: string; have?: string }>;
}) {
  const params = await searchParams;
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const eventId =
    typeof params.event === "string" && params.event.trim()
      ? params.event.trim()
      : undefined;
  const initialPath: RecoverPath | undefined =
    params.have === "code" || params.have === "phone" || params.have === "nothing"
      ? params.have
      : undefined;

  return (
    <main className={`rise mx-auto max-w-xl px-4 pb-16 pt-6 ${identity.scope}`}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow eyebrow-gold">{dict.brand}</p>
          <h1 className="mt-2 text-4xl font-extrabold leading-tight tracking-tight">
            {dict.recoverTitle}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </div>
      <div className="mt-8">
        <ResendLink eventId={eventId} initialPath={initialPath} />
      </div>
      {/* Clarity remainder: recovery was a dead end — one quiet,
          labelled way home under the paths, guest-clean. */}
      <p className="mt-10">
        <Link
          href="/"
          className="quiet-link inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
        >
          {dict.notFoundBack}
        </Link>
      </p>
    </main>
  );
}
