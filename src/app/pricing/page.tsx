import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { localizedHref } from "@/lib/shared/public-lang";
import { alternatesFor, publicShareMetadata } from "@/lib/shared/seo";
import { COUPLE_TEST_BANDS } from "@/lib/shared/pricing";

/**
 * Pricing (approved 2026-12-21): hybrid shape with EGP test
 * bands — not final prices. Free to build and preview; couples
 * pay once per occasion, organizers per event, venues and
 * repeat planners by subscription only after a free pilot.
 * Payment is manual first (InstaPay / Vodafone Cash), exact
 * amount confirmed before money moves; no card payment is
 * offered or implied here. Waheed: one distinct element (the
 * Complete band), one next step (start free), choice diet
 * (three shapes, nothing else competing).
 */
const COPY = {
  en: {
    title: "Pricing",
    what: "Build and preview free, with your own names. Nothing locks your occasion today and no payment is taken here yet — these test ranges show what opening will cost, and the exact amount is confirmed with you before any payment.",
    freeTitle: "Start free",
    freeWhat:
      "Explore, build and preview the full invitation free. An account is only for saving your occasion; guests never pay, register or see a price.",
    entry: "Entry",
    entryWhat: "The invitation and replies for one occasion — one link for everyone, confirmation in seconds.",
    complete: "Complete",
    completeWhat:
      "The whole night in one place: guests, hall, seating, meals and the door — each only if you choose it. Nothing is forced.",
    perOccasion: "once, for one occasion",
    testBand: "Test range while we learn what fits — not a final price.",
    organizerTitle: "Organizing for others",
    organizerWhat:
      "Priced per event, with the exact amount confirmed before payment. Your team, halls and settings are reused across every occasion.",
    venueTitle: "Halls and repeat planners",
    venueWhat:
      "Subscription only after a free pilot proves it in your real nights — never before. Until then, per-event pricing applies.",
    howTitle: "How paying works today",
    howSteps: [
      "Build free and preview everything with your own names.",
      "We confirm the exact amount with you — inside the range above, before any payment.",
      "When paid opening begins, you pay manually by InstaPay or Vodafone Cash and a person confirms the money arrived. Until then, nothing locks your occasion today.",
    ],
    start: "Start free",
    sample: "Open the sample wedding",
  },
  ar: {
    title: "الأسعار",
    what: "ابنِ واتفرّج مجانًا، بأسمائكم انتم. مفيش حاجة مقفولة عليك النهاردة ومفيش دفع بيتم هنا لسه — نطاقات الاختبار دي بتوريك الفتح هيكلّف كام، والمبلغ الدقيق بيتأكد معاك قبل أي دفع.",
    freeTitle: "ابدأ مجانًا",
    freeWhat:
      "اتفرّج وابنِ وشوف الدعوة كاملة مجانًا. الحساب بس لحفظ المناسبة؛ والضيوف عمرهم ما يدفعوا ولا يسجّلوا ولا يشوفوا سعر.",
    entry: "الأساسية",
    entryWhat: "الدعوة والردود لمناسبة واحدة — رابط واحد للكل، والتأكيد في ثوانٍ.",
    complete: "الكاملة",
    completeWhat:
      "الليلة كلها في مكان واحد: الضيوف والقاعة والتسكين والوجبات والباب — كل حاجة بس لو اخترتها. مفيش حاجة مفروضة.",
    perOccasion: "مرة واحدة، لمناسبة واحدة",
    testBand: "نطاق اختبار وإحنا بنتعلّم إيه اللي يناسب — مش سعر نهائي.",
    organizerTitle: "بتنظّم لغيرك",
    organizerWhat:
      "السعر لكل مناسبة، والمبلغ الدقيق بيتأكد قبل الدفع. فريقك وقاعاتك وإعداداتك بتتكرر مع كل مناسبة.",
    venueTitle: "القاعات والمنظّمين المتكررين",
    venueWhat:
      "اشتراك بعد تجربة مجانية تثبت نفسها في لياليك الحقيقية بس — مش قبل كده. ولحد وقتها، سعر كل مناسبة هو اللي يمشي.",
    howTitle: "الدفع ماشي إزاي النهاردة",
    howSteps: [
      "ابنِ مجانًا واتفرّج على كل حاجة بأسمائكم.",
      "بنأكّد معاك المبلغ الدقيق — داخل النطاق اللي فوق، قبل أي دفع.",
      "لما الفتح المدفوع يبدأ، بتدفع يدويًا عبر إنستاباي أو فودافون كاش وشخص بيأكّد إن الفلوس وصلت. ولحد وقتها، مفيش حاجة مقفولة عليك النهاردة.",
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
  const bandCopy = { entry: [copy.entry, copy.entryWhat], complete: [copy.complete, copy.completeWhat] } as const;
  const money = (n: number) => n.toLocaleString("en-US");
  return (
    <main className="rise core-motion mx-auto max-w-3xl px-5 pb-24 pt-10 sm:px-8">
      <p className="eyebrow">{getDict(lang).brand}</p>
      <h1 className="chrome-title mt-2 text-4xl">{copy.title}</h1>
      <p className="chrome-ink-2 mt-3 max-w-xl leading-relaxed">{copy.what}</p>

      <section className="chrome-card mt-8 p-5 sm:p-6" aria-label={copy.freeTitle}>
        <h2 className="chrome-title text-2xl">{copy.freeTitle}</h2>
        <p className="chrome-ink-2 mt-2 max-w-xl text-sm leading-relaxed">{copy.freeWhat}</p>
      </section>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {COUPLE_TEST_BANDS.map((band) => (
          <section
            key={band.id}
            data-pricing-band={band.id}
            className="chrome-card p-5 sm:p-6"
            style={band.headline ? { borderColor: "var(--brand-gold)" } : undefined}
            aria-label={bandCopy[band.id][0]}
          >
            <h2 className="chrome-title text-2xl">{bandCopy[band.id][0]}</h2>
            <p className="mt-2 font-serif text-3xl font-semibold" dir="ltr">
              {lang === "ar" ? `${money(band.minEgp)}–${money(band.maxEgp)} جنيهًا` : `EGP ${money(band.minEgp)}–${money(band.maxEgp)}`}
            </p>
            <p className="chrome-ink-2 mt-1 text-sm">{copy.perOccasion}</p>
            <p className="chrome-ink-2 mt-3 text-sm leading-relaxed">{bandCopy[band.id][1]}</p>
            <p className="chrome-ink-2 mt-3 text-xs leading-relaxed">{copy.testBand}</p>
          </section>
        ))}
      </div>

      <section className="chrome-card mt-4 p-5 sm:p-6" aria-label={copy.organizerTitle}>
        <h2 className="chrome-title text-2xl">{copy.organizerTitle}</h2>
        <p className="chrome-ink-2 mt-2 max-w-xl text-sm leading-relaxed">{copy.organizerWhat}</p>
        <h3 className="chrome-title mt-5 text-xl">{copy.venueTitle}</h3>
        <p className="chrome-ink-2 mt-2 max-w-xl text-sm leading-relaxed">{copy.venueWhat}</p>
      </section>

      <section className="chrome-card mt-4 p-5 sm:p-6" aria-label={copy.howTitle}>
        <h2 className="chrome-title text-2xl">{copy.howTitle}</h2>
        <ol className="chrome-ink-2 mt-3 list-decimal space-y-2 ps-5 text-sm leading-relaxed">
          {copy.howSteps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </section>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Link
          href={localizedHref("/studio", lang)}
          className="btn-gold inline-flex min-h-[52px] items-center rounded-full px-8 py-3.5 text-base font-bold"
        >
          {copy.start}
        </Link>
        <Link href="/templates/sample/wedding" className="landing-secondary-cta">
          {copy.sample}
        </Link>
      </div>
    </main>
  );
}
