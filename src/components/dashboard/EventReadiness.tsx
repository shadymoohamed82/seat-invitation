"use client";

/**
 * Event readiness strip (UX-C, sections connected) — the one
 * journey across the dashboard sections, above the groups:
 * add guests → share the invitation → replies → (seat) → (door).
 * Facts come from the pure leaf eventReadiness.ts (persona-true:
 * opted-out capabilities never appear; done only on real
 * signals). Each step links to the section/page that does it;
 * exactly one gold next step. Copy is component-local bilingual
 * (dict caps) with EN/AR purity; counts are plain words.
 * Nothing is sent from here — sharing stays the host's tap in
 * Share & print.
 */
import Link from "next/link";
import { Check } from "lucide-react";
import { useLang } from "@/components/LanguageProvider";
import type { EventReadiness as Readiness, ReadinessStepId } from "./eventReadiness";

const COPY = {
  en: {
    title: "Getting ready",
    ready: "Everything is ready — replies are in and nothing is waiting on you.",
    next: "Next step",
    steps: {
      guests: "Add your guests",
      share: "Share the invitation",
      replies: "Replies come in",
      seating: "Seat your guests",
      door: "Prepare the door team",
    } as Record<ReadinessStepId, string>,
    detail: {
      guests: (n: number) => (n === 0 ? "No guests added yet" : `${n} guests added`),
      share: () => "Send the link yourself — nothing is sent for you",
      replies: (n: number) =>
        n === 0 ? "No one is still to reply" : n === 1 ? "1 guest still to reply" : `${n} guests still to reply`,
      seating: (n: number) =>
        n === 0 ? "No seating decisions waiting" : n === 1 ? "1 seating decision waiting" : `${n} seating decisions waiting`,
      door: () => "Create the door-team link and test one scan",
    } as Record<ReadinessStepId, (n: number) => string>,
    done: "Done",
  },
  ar: {
    title: "التجهيز للمناسبة",
    ready: "كل شيء جاهز — الردود وصلت ولا شيء بانتظارك.",
    next: "الخطوة التالية",
    steps: {
      guests: "أضف ضيوفك",
      share: "شارك الدعوة",
      replies: "وصول الردود",
      seating: "توزيع المقاعد",
      door: "تجهيز فريق الباب",
    } as Record<ReadinessStepId, string>,
    detail: {
      guests: (n: number) => (n === 0 ? "لم تُضف ضيوفًا بعد" : `تمت إضافة ${n} من الضيوف`),
      share: () => "أرسل الرابط بنفسك — لا يُرسل شيء نيابة عنك",
      replies: (n: number) =>
        n === 0 ? "لا أحد ما زال لم يرد" : n === 1 ? "ضيف واحد ما زال لم يرد" : `${n} من الضيوف ما زالوا لم يردوا`,
      seating: (n: number) =>
        n === 0 ? "لا قرارات مقاعد بانتظارك" : n === 1 ? "قرار مقعد واحد بانتظارك" : `${n} من قرارات المقاعد بانتظارك`,
      door: () => "أنشئ رابط فريق الباب وجرّب مسحًا واحدًا",
    } as Record<ReadinessStepId, (n: number) => string>,
    done: "تم",
  },
};

export default function EventReadiness({
  eventId,
  readiness,
}: {
  eventId: string;
  readiness: Readiness | null;
}) {
  const { lang } = useLang();
  if (!readiness) return null;
  const copy = COPY[lang === "ar" ? "ar" : "en"];
  const href: Record<ReadinessStepId, string> = {
    guests: `/events/${eventId}/guests`,
    share: "#dashboard-share",
    replies: "#dashboard-guests",
    seating: "#dashboard-seating",
    door: "#dashboard-access",
  };
  return (
    <section data-event-readiness className="card-admin mt-6 p-4 sm:p-5" aria-label={copy.title}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="font-serif text-xl font-semibold">{copy.title}</h2>
        {readiness.allDone && <p className="chrome-ink-2 text-sm">{copy.ready}</p>}
      </div>
      <ol className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {readiness.steps.map((step, i) => {
          const isNext = step.state === "next";
          return (
            <li key={step.id} className="sm:min-w-40 sm:flex-1">
              <Link
                href={href[step.id]}
                aria-current={isNext ? "step" : undefined}
                className={`flex min-h-11 items-start gap-2.5 rounded-xl border p-3 text-start ${
                  isNext ? "btn-gold font-bold" : "chrome-border"
                } ${step.state === "later" ? "chrome-ink-2" : ""}`}
              >
                <span
                  aria-hidden
                  className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold"
                >
                  {step.state === "done" ? <Check size={14} /> : i + 1}
                </span>
                <span>
                  <span className="block text-sm font-semibold">
                    {copy.steps[step.id]}
                    {step.state === "done" && <span className="sr-only"> — {copy.done}</span>}
                    {isNext && <span className="sr-only"> — {copy.next}</span>}
                  </span>
                  <span className={`mt-0.5 block text-xs leading-relaxed ${isNext ? "" : "chrome-ink-2"}`}>
                    {copy.detail[step.id](step.count ?? 0)}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
