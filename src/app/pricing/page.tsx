import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { localizedHref } from "@/lib/shared/public-lang";
import { alternatesFor, publicShareMetadata } from "@/lib/shared/seo";
import { FOUNDING_AMOUNTS } from "@/lib/shared/pricing";
import { RefundTerms } from "@/components/trust/RefundTerms";
import PublicHeader from "@/components/design/PublicHeader";
import { ThemeToggle } from "@/components/shared/ThemeToggle";

/**
 * Pricing (shape approved 2026-12-21, founding amounts
 * approved 2026-12-22): exact EGP founding test amounts — not
 * final-forever prices. Free to build and preview; couples
 * once per occasion, organizers per event, venues monthly
 * only after a free pilot. Lock off, no payment taken yet.
 * Payment is manual first (InstaPay / Vodafone Cash), exact
 * amount confirmed before money moves; no card payment is
 * offered or implied here. Refund terms approved 2026-12-22
 * render below from the shared RefundTerms/dictionary — the
 * same words /help shows, lock-off truth included. Waheed: one distinct element (the
 * Complete amount), one next step (start free), choice diet
 * (the shapes below, nothing else competing).
 */
const COPY = {
  en: {
    title: "Pricing",
    subline: "One occasion, or every event you organize — free to build first.",
    what: "Build and preview free, with your own names — nothing locks your occasion today and no payment is taken here yet. These founding amounts show what opening will cost, confirmed with you before any payment.",
    freeTitle: "Start free",
    freeWhat:
      "Explore, build and preview the full invitation free. An account is only for saving your occasion; guests never pay, register or see a price.",
    entry: "Entry",
    entryWhat: "The invitation and replies for one occasion — one link for everyone, confirmation in seconds.",
    complete: "Complete",
    completeWhat:
      "The whole night in one place: guests, hall, seating, meals and the door — each only if you choose it. Nothing is forced.",
    perOccasion: "once, for one occasion",
    organizerTitle: "Organizing for others?",
    organizerWhat:
      "Your team, halls and settings are reused across every occasion.",
    doneForYouTitle: "We set it up with you",
    doneForYouWhat:
      "Design, guests, hall and a door rehearsal, set up with you by arrangement — one total.",
    venueTitle: "Halls and repeat planners",
    venueWhat:
      "Monthly only after a free pilot proves it in your real nights — never before.",
    howTitle: "How paying will work",
    howSteps: [
      "Build free and preview everything with your own names.",
      "When paid opening begins, you pay manually by InstaPay or Vodafone Cash.",
      "A person confirms the money arrived — nothing is charged or sent automatically.",
    ],
    start: "Start free",
    sample: "Open the sample wedding",
  },
  ar: {
    title: "الأسعار",
    subline: "مناسبة واحدة، أو كل مناسبة بتنظّمها — والبناء مجانًا الأول.",
    what: "ابنِ واتفرّج مجانًا، بأسمائكم انتم. مفيش حاجة مقفولة عليك النهاردة ومفيش دفع بيتم هنا لسه — مبالغ التأسيس دي بتوريك الفتح هيكلّف كام، وبتتأكد معاك قبل أي دفع.",
    freeTitle: "ابدأ مجانًا",
    freeWhat:
      "اتفرّج وابنِ وشوف الدعوة كاملة مجانًا. الحساب بس لحفظ المناسبة؛ والضيوف عمرهم ما يدفعوا ولا يسجّلوا ولا يشوفوا سعر.",
    entry: "الأساسية",
    entryWhat: "الدعوة والردود لمناسبة واحدة — رابط واحد للكل، والتأكيد في ثواني.",
    complete: "الكاملة",
    completeWhat:
      "الليلة كلها في مكان واحد: الضيوف والقاعة والتسكين والوجبات والباب — كل حاجة بس لو اخترتها. مفيش حاجة مفروضة.",
    perOccasion: "مرة واحدة، لمناسبة واحدة",
    organizerTitle: "بتنظّم لغيرك؟",
    organizerWhat:
      "فريقك وقاعاتك وإعداداتك بتتكرر مع كل مناسبة.",
    doneForYouTitle: "بنجهّزها معاك",
    doneForYouWhat:
      "التصميم والضيوف والقاعة وبروفة الباب، بنجهّزهم معاك بالاتفاق — مبلغ واحد إجمالي.",
    venueTitle: "القاعات والمنظّمين المتكررين",
    venueWhat:
      "كل شهر بعد تجربة مجانية تثبت نفسها في لياليك الحقيقية بس — مش قبل كده.",
    howTitle: "الدفع هيتم إزاي لما يبدأ",
    howSteps: [
      "ابنِ مجانًا واتفرّج على كل حاجة بأسمائكم.",
      "لما الفتح المدفوع يبدأ، بتدفع يدويًا عبر إنستاباي أو فودافون كاش.",
      "وشخص بيأكّد إن الفلوس وصلت — مفيش خصم أو إرسال بيحصل تلقائيًا.",
    ],
    start: "ابدأ مجانًا",
    sample: "افتح نموذج الفرح",
  },
} as const;

export async function generateMetadata(): Promise<Metadata> {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const copy = COPY[lang];
  const dict = getDict(lang);
  return {
    title: `${copy.title} — ${dict.brand}`,
    description: copy.what,
    alternates: alternatesFor("/pricing", lang),
    ...publicShareMetadata(lang, dict.brand, `${copy.title} — ${dict.brand}`, copy.what),
  };
}

export default async function PricingPage() {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const copy = COPY[lang];
  const coupleCopy = { entry: [copy.entry, copy.entryWhat], complete: [copy.complete, copy.completeWhat] } as const;
  const amountOf = (id: string) => FOUNDING_AMOUNTS.find((a) => a.id === id)?.amountEgp ?? 0;
  const money = (n: number) => n.toLocaleString("en-US");
  const egp = (n: number) => (lang === "ar" ? `${money(n)} جنيه` : `EGP ${money(n)}`);
  return (
    <main className="core-motion mx-auto max-w-3xl px-5 pb-24 pt-6 sm:px-8">
      {/* Same public header as landing/templates: brand home,
          sign-in, language — never a dead-end top. */}
      <PublicHeader dict={getDict(lang)} lang={lang} />
      <h1 className="chrome-title mt-8 text-4xl">{copy.title}</h1>
      <p className="chrome-ink-2 mt-2 max-w-xl leading-relaxed">{copy.subline}</p>
      {/* Honesty banner, said once: free to build, founding
          amounts, lock off, no payment yet — never repeated
          per card below. */}
      <section data-pricing-honesty className="chrome-card mt-6 rounded-t-[2.5rem] p-5 pt-7 text-center sm:p-6 sm:pt-8" aria-label={copy.freeTitle}>
        <h2 className="chrome-title text-2xl">{copy.freeTitle}</h2>
        <p className="chrome-ink-2 mx-auto mt-2 max-w-xl leading-relaxed">{copy.what}</p>
        <p className="chrome-ink-2 mx-auto mt-2 max-w-xl text-sm leading-relaxed">{copy.freeWhat}</p>
        {/* One honest next action, reachable before the amounts:
            build free now; no payment is taken here (lock off). */}
        <Link
          href={localizedHref("/studio", lang)}
          className="btn-gold mt-5 inline-flex min-h-[52px] items-center rounded-full px-8 py-3.5 text-base font-bold"
        >
          {copy.start}
        </Link>
      </section>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {FOUNDING_AMOUNTS.filter((a) => a.unit === "occasion").map((amount) => (
          <section
            key={amount.id}
            data-pricing-amount={amount.id}
            className={`chrome-card p-5 sm:p-6 ${amount.headline ? "pricing-headline" : ""}`}
            style={amount.headline ? { borderColor: "var(--brand-gold)" } : undefined}
            aria-label={coupleCopy[amount.id as "entry" | "complete"][0]}
          >
            <h2 className="chrome-title text-2xl">{coupleCopy[amount.id as "entry" | "complete"][0]}</h2>
            <p className="mt-2 text-3xl font-bold tabular-nums">
              {egp(amount.amountEgp)}
            </p>
            <p className="chrome-ink-2 mt-1 text-sm">{copy.perOccasion}</p>
            <p className="chrome-ink-2 mt-3 text-sm leading-relaxed">{coupleCopy[amount.id as "entry" | "complete"][1]}</p>
          </section>
        ))}
      </div>

      <section className="chrome-card mt-4 p-5 sm:p-6" aria-label={copy.organizerTitle}>
        <h2 className="chrome-title text-2xl">{copy.organizerTitle}</h2>
        <p className="mt-2 flex flex-wrap items-baseline gap-x-2 text-2xl font-bold tabular-nums">
          {egp(amountOf("organizer"))}
          <span className="chrome-ink-2 font-sans text-sm font-normal">
            {lang === "ar" ? "لكل مناسبة" : "per event"}
          </span>
        </p>
        <p className="chrome-ink-2 mt-2 max-w-xl text-sm leading-relaxed">{copy.organizerWhat}</p>
        <h3 className="chrome-title mt-5 text-xl">{copy.venueTitle}</h3>
        <p className="mt-2 flex flex-wrap items-baseline gap-x-2 text-xl font-bold tabular-nums">
          {egp(amountOf("venue"))}
          <span className="chrome-ink-2 font-sans text-sm font-normal">
            {lang === "ar" ? "كل شهر، بعد التجربة المجانية" : "a month, after the free pilot"}
          </span>
        </p>
        <p className="chrome-ink-2 mt-2 max-w-xl text-sm leading-relaxed">{copy.venueWhat}</p>
        <h3 className="chrome-title mt-5 text-xl">{copy.doneForYouTitle}</h3>
        <p className="mt-2 flex flex-wrap items-baseline gap-x-2 text-xl font-bold tabular-nums">
          {egp(amountOf("done-for-you"))}
          <span className="chrome-ink-2 font-sans text-sm font-normal">
            {lang === "ar" ? "إجمالي، بالاتفاق" : "in total, by arrangement"}
          </span>
        </p>
        <p className="chrome-ink-2 mt-2 max-w-xl text-sm leading-relaxed">{copy.doneForYouWhat}</p>
      </section>

      <section className="chrome-card mt-4 p-5 sm:p-6" aria-label={copy.howTitle}>
        <h2 className="chrome-title text-2xl">{copy.howTitle}</h2>
        <ol className="chrome-ink-2 mt-3 list-decimal space-y-2 ps-5 text-sm leading-relaxed">
          {copy.howSteps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </section>

      <RefundTerms dict={getDict(lang)} />

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Link
          href={localizedHref("/studio", lang)}
          className="chrome-btn-secondary inline-flex min-h-[52px] items-center rounded-full px-8 py-3.5 text-base font-bold"
        >
          {copy.start}
        </Link>
        <Link href={localizedHref("/templates/sample/wedding", lang)} className="landing-secondary-cta">
          {copy.sample}
        </Link>
      </div>
      <footer className="hairline-rule mt-10 pt-6">
        <nav aria-label={copy.title} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <Link href={localizedHref("/templates", lang)} className="landing-footer-link">
            <span>{getDict(lang).galleryTitle}</span>
          </Link>
          <Link href={localizedHref("/solutions", lang)} className="landing-footer-link">
            <span>{lang === "ar" ? "المناسبات والمنظّمون" : "Occasions and organizers"}</span>
          </Link>
          <Link href={localizedHref("/help", lang)} className="landing-footer-link">
            <span>{getDict(lang).trustFooterHelp}</span>
          </Link>
          <Link href={localizedHref("/privacy", lang)} className="landing-footer-link">
            <span>{getDict(lang).trustFooterPrivacy}</span>
          </Link>
          <span className="ms-auto"><ThemeToggle /></span>
        </nav>
      </footer>
    </main>
  );
}
