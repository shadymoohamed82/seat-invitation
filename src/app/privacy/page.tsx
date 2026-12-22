import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { TrustSection, TrustShell } from "@/components/trust/TrustChrome";
import { alternatesFor, publicShareMetadata } from "@/lib/shared/seo";

// Transform5: no force-dynamic — this page stays dynamic via
// the language cookie + per-request CSP nonce (root layout),
// honestly, but the directive also disabled the Data Cache
// and blocked any future static split. See
// docs/adr-public-pages-static-csp.md.

export async function generateMetadata(): Promise<Metadata> {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return {
    title: `${dict.trustFooterPrivacy} — ${dict.brand}`,
    description: dict.metaDescription,
    alternates: alternatesFor("/privacy", lang),
    ...publicShareMetadata(lang, dict.brand, `${dict.trustFooterPrivacy} — ${dict.brand}`, dict.metaDescription),
  };
}

/**
 * Privacy, plainly — the promise surface (privacy slice C).
 *
 * Shady's rule: we must not know the guests or the clients, or keep
 * their data as if it were ours. This page says that in plain words
 * and every sentence is checked against the code (the audit table
 * lives in docs/privacy-plain.md). Where the honest answer is
 * "not instantly" or "a small marker stays", the page says so —
 * a promise we cannot keep is worse than a narrower one we can.
 *
 * Copy lives in-component, one language at a time (the platform-map
 * pattern): the i18n dictionaries are capped and this slice does
 * not edit them. EN renders English only, AR Arabic only.
 *
 * Waheed gate: emotion before features (the promise leads, not a
 * data inventory), one distinct element (the never list), one next
 * step (your profile, on the controls section), choice diet —
 * seven short sections, nothing else competing.
 */

const COPY = {
  en: {
    summaryTitle: "In short",
    summary:
      "Your guests are yours — we do not know them, message them, or sell anything about them. What exists here is only what running your night needs, and you can download it or ask for it to be erased.",
    promiseTitle: "Your guests are yours. We don't know them.",
    promiseWhat:
      "The people on your guest list are your people, not ours. Their names and details are here only because you put them here, for your occasion — and they stay yours. We do not build profiles of your guests, we do not follow them around the internet, and we do not want to know who they are.",
    never: [
      "We never sell or rent guest or client data. There is no advertiser here to sell it to.",
      "We never message your guests. Invitations and reminders are always sent by you, from your own apps.",
      "We never browse your guest list. Our own screens show counts, not names or phone numbers.",
      "Guests never need an account, and they never see prices.",
    ],
    guestsTitle: "What exists, and why",
    guestsWhat:
      "Your account: your email, and your password stored only in a protected form we cannot read back. Your occasions: the guests, seats, meals, notes and photos you add, plus what a guest types when they reply to your invitation. That is the whole reason the data exists — to run your night. Nothing is collected just in case.",
    seeTitle: "Who can see what",
    seeWhat:
      "You, and the team members you give permission to — each with their own account, only as far as you allow. Another organizer never sees your occasions. On our side, running the platform means seeing totals (how many accounts, how many occasions) and, when you ask for help, finding your account by its email or your occasion by its name. If support ever needs a closer look at one occasion, it is counts only — never guest names or phone numbers — for at most one hour, written in a log you can see. There is no screen where we read your guest list.",
    aiTitle: "AI, only when you ask",
    aiWhat:
      "Nothing is sent to an AI on its own. When you tap an AI helper, it receives only what that task needs: for writing, your occasion's name, date, place and your own words — never a guest's name, phone, code or reply. A hall photo goes to Google's AI only when you ask us to read that photo. Your guest list is never part of it.",
    countingTitle: "Cookies and counting",
    countingWhat:
      "A sign-in cookie keeps you signed in, a safety cookie protects your forms, and a language cookie remembers English or Arabic. Visit counting is anonymous and cookieless, and invitation links are stripped down to a plain page name before any counting — the private part of a guest's link never leaves their browser for counting.",
    runnersTitle: "Who runs the machinery",
    runnersWhat:
      "The platform runs on hosting and database providers who store the data only so the service can work, and Google's AI only for the AI help you tap. They are machinery, not buyers: your data is not sold, shared for advertising, or handed to anyone else.",
    controlTitle: "Your controls, and honest deletion",
    controlWhat:
      "From your profile you can download a copy of your account data, and you can ask for your account to be erased. Erasure is reviewed by a person before it runs — so an upcoming night is never wiped by accident — then your occasions, guests, halls and templates are deleted and your account becomes an anonymous record. Deleting one occasion deletes its guests, seats and check-ins with it; a small marker with the occasion's name stays so old links can honestly say it was deleted, and removing one guest keeps an undo copy so you can bring them back. Backup copies are kept privately for recovery, so deletion reaches them as they rotate — not instantly, and we will not pretend otherwise.",
  },
  ar: {
    summaryTitle: "باختصار",
    summary:
      "ضيوفك لك — لا نعرفهم، ولا نراسلهم، ولا نبيع شيئاً عنهم. الموجود هنا هو فقط ما تحتاجه ليلتك لتعمل، ويمكنك تنزيله أو طلب محوه.",
    promiseTitle: "ضيوفك لك. نحن لا نعرفهم.",
    promiseWhat:
      "الناس في قائمة ضيوفك هم ناسك أنت، لا ناسنا. أسماؤهم وبياناتهم موجودة هنا فقط لأنك وضعتها هنا، من أجل مناسبتك — وتبقى لك. لا نبني ملفات عن ضيوفك، ولا نتتبّعهم على الإنترنت، ولا نريد أن نعرف من هم.",
    never: [
      "لا نبيع بيانات الضيوف أو العملاء ولا نؤجّرها أبداً. لا يوجد معلِن هنا لنبيع له.",
      "لا نراسل ضيوفك أبداً. الدعوات والتذكيرات ترسلها أنت دائماً، من تطبيقاتك.",
      "لا نتصفّح قائمة ضيوفك أبداً. شاشاتنا تعرض أعداداً، لا أسماء ولا أرقام هواتف.",
      "الضيف لا يحتاج حساباً أبداً، ولا يرى أسعاراً أبداً.",
    ],
    guestsTitle: "ما الذي يوجد، ولماذا",
    guestsWhat:
      "حسابك: بريدك الإلكتروني، وكلمة سرّك محفوظة فقط في صورة محمية لا نستطيع قراءتها. مناسباتك: الضيوف والمقاعد والوجبات والملاحظات والصور التي تضيفها، وما يكتبه الضيف حين يردّ على دعوتك. هذا هو سبب وجود البيانات كله — لتشغيل ليلتك. لا شيء يُجمَع احتياطاً.",
    seeTitle: "من يرى ماذا",
    seeWhat:
      "أنت، وأعضاء فريقك الذين تمنحهم الصلاحية — كلٌّ بحسابه، وبقدر ما تسمح فقط. منظّم آخر لا يرى مناسباتك أبداً. من جهتنا، تشغيل المنصة يعني رؤية مجاميع (كم حساباً، كم مناسبة)، وحين تطلب المساعدة، إيجاد حسابك ببريده أو مناسبتك باسمها. وإن احتاج الدعم نظرة أقرب إلى مناسبة واحدة، فهي أعداد فقط — لا أسماء ضيوف ولا أرقام هواتف أبداً — لساعة واحدة على الأكثر، ومكتوبة في سجلّ تستطيع رؤيته. لا توجد شاشة نقرأ فيها قائمة ضيوفك.",
    aiTitle: "الذكاء الاصطناعي، فقط حين تطلب",
    aiWhat:
      "لا شيء يُرسَل إلى ذكاء اصطناعي من تلقاء نفسه. حين تضغط مساعداً ذكياً، يصله فقط ما تحتاجه مهمته: للكتابة، اسم مناسبتك وتاريخها ومكانها وكلماتك أنت — لا اسم ضيف ولا هاتفه ولا رمزه ولا ردّه أبداً. وصورة القاعة تذهب إلى ذكاء جوجل الاصطناعي فقط حين تطلب منا قراءة تلك الصورة. قائمة ضيوفك ليست جزءاً من ذلك أبداً.",
    countingTitle: "ملفات الارتباط والعدّ",
    countingWhat:
      "ملف ارتباط يبقيك مسجّلاً للدخول، وآخر للأمان يحمي نماذجك، وثالث يتذكّر العربية أو الإنجليزية. عدّ الزيارات مجهول وبلا ملفات ارتباط، وروابط الدعوات تُجرَّد إلى اسم صفحة عادي قبل أي عدّ — الجزء الخاص من رابط الضيف لا يغادر متصفحه من أجل العدّ أبداً.",
    runnersTitle: "من يشغّل الآلة",
    runnersWhat:
      "المنصة تعمل على مزوّدي استضافة وقواعد بيانات يحفظون البيانات فقط لتعمل الخدمة، وذكاء جوجل الاصطناعي فقط للمساعدة الذكية التي تضغطها. هؤلاء آلة، لا مشترون: بياناتك لا تُباع، ولا تُشارَك للإعلان، ولا تُسلَّم لأي أحد آخر.",
    controlTitle: "تحكّمك، وحذف صادق",
    controlWhat:
      "من ملفك الشخصي يمكنك تنزيل نسخة من بيانات حسابك، ويمكنك طلب محو حسابك. المحو يراجعه إنسان قبل أن يعمل — حتى لا تُمسَح ليلة قادمة بالخطأ — ثم تُحذَف مناسباتك وضيوفك وقاعاتك وقوالبك ويصبح حسابك سجلاً مجهولاً. حذف مناسبة واحدة يحذف معها ضيوفها ومقاعدها وتسجيلات دخولهم؛ ويبقى أثر صغير باسم المناسبة حتى تقول الروابط القديمة بصدق إنها حُذفت، وإزالة ضيف واحد تحتفظ بنسخة للتراجع حتى تستطيع إعادته. نسخ الاحتياط محفوظة بخصوصية للاسترداد، فيصلها الحذف حين تدور — لا فوراً، ولن نتظاهر بغير ذلك.",
  },
} as const;

export default async function PrivacyPage() {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const c = lang === "ar" ? COPY.ar : COPY.en;
  return (
    <TrustShell dict={dict} title={dict.trustPrivacyTitle} what={dict.trustPrivacyWhat} currentPath="/privacy" lang={lang}>
      {/* Editorial template: plain summary first, detail after. */}
      <section data-editorial-summary className="trust-section chrome-card scroll-mt-8 rounded-t-[999px] p-5 pt-10 text-center sm:p-6 sm:pt-12">
        <h2 className="chrome-title text-2xl">{c.summaryTitle}</h2>
        <p className="chrome-ink-2 mx-auto mt-2 max-w-xl text-sm leading-relaxed">{c.summary}</p>
      </section>
      <section className="trust-section chrome-card scroll-mt-8 p-5 sm:p-6">
        <h2 className="chrome-title text-2xl">{c.promiseTitle}</h2>
        <p className="chrome-ink-2 mt-2 max-w-xl text-sm leading-relaxed">{c.promiseWhat}</p>
        <ul className="mt-4 max-w-xl space-y-2 text-sm leading-relaxed">
          {c.never.map((line) => (
            <li key={line} className="chrome-ink-2 flex gap-2">
              <span aria-hidden="true" className="font-bold">—</span>
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </section>
      <TrustSection title={c.guestsTitle} what={c.guestsWhat} />
      <TrustSection title={c.seeTitle} what={c.seeWhat} />
      <TrustSection title={c.aiTitle} what={c.aiWhat} />
      <TrustSection title={c.countingTitle} what={c.countingWhat} />
      <TrustSection title={c.runnersTitle} what={c.runnersWhat} />
      <TrustSection
        title={c.controlTitle}
        what={c.controlWhat}
        action={{ href: "/home/profile", label: dict.landingHostSignIn }}
      />
    </TrustShell>
  );
}
