/**
 * Invitation journey guide (UX-B): the plain numbered map a
 * first-time host sees at the top of Settings, before the long
 * form. Diagnosis it answers: the invitation editor (names,
 * photos, story) sits at the very bottom of the Event group,
 * after hall/meals/questions, and the share step lives inside
 * it — a new wedding host had no map, no obvious next step,
 * and two save models (editor autosave vs the form's Save
 * button) that were never stated side by side.
 *
 * Presentational only, no hooks: renders on the server from
 * the settings page. Each step is one tap to the real section
 * (anchors pinned by tests/ux-editor-journey.test.ts).
 * Component-local bilingual copy, one language rendered —
 * no dictionary growth. Sending stays the host's own tap.
 */
export interface JourneyStep {
  anchor: string;
  en: string;
  ar: string;
}

/** Editor hosts (wedding + occasions) get preview + share steps;
 *  other events point only at sections they really have. */
export function journeySteps(editorHost: boolean): JourneyStep[] {
  const names: JourneyStep = {
    anchor: "settings-name",
    en: "Names and date",
    ar: "الأسماء والتاريخ",
  };
  const replies: JourneyStep = {
    anchor: "settings-group-guests",
    en: "Guest replies",
    ar: "ردود الضيوف",
  };
  if (!editorHost) {
    return [
      names,
      { anchor: "settings-theme", en: "Invitation design", ar: "شكل الدعوة" },
      { anchor: "settings-invite", en: "Invitation words", ar: "كلمات الدعوة" },
      replies,
    ];
  }
  return [
    names,
    {
      anchor: "settings-wedding-film",
      en: "Design and photos",
      ar: "الشكل والصور",
    },
    replies,
    { anchor: "editor-preview", en: "See it as guests see it", ar: "شوفوها زي الضيوف" },
    { anchor: "editor-share", en: "Share the link yourself", ar: "ابعتوا الرابط بنفسكم" },
  ];
}

const COPY = {
  en: {
    title: "Your invitation, step by step",
    what: "Tap a step to jump to it. Do them in order, or only the ones you need — everything else is optional.",
    saves:
      "The invitation editor saves itself as you type. The other settings save with the Save button at the bottom. Either way, nothing is sent to guests automatically — you share the link when you are ready.",
  },
  ar: {
    title: "دعوتكم خطوة بخطوة",
    what: "دوسوا على أي خطوة عشان تروحولها على طول. اعملوها بالترتيب، أو بس اللي تحتاجوه — الباقي كله اختياري.",
    saves:
      "محرر الدعوة بيحفظ لوحده وانتوا بتكتبوا. باقي الإعدادات بتتحفظ بزرار الحفظ اللي تحت. وفي الحالتين مش بيتبعت حاجة للضيوف لوحدها — انتوا اللي بتبعتوا الرابط لما تبقوا جاهزين.",
  },
} as const;

export default function InvitationJourneyGuide({
  lang,
  editorHost,
}: {
  lang: string;
  editorHost: boolean;
}) {
  const copy = lang === "ar" ? COPY.ar : COPY.en;
  return (
    <div data-invitation-journey-guide>
      <h2 className="chrome-title text-lg">{copy.title}</h2>
      <p className="chrome-ink-2 mt-1 text-sm leading-relaxed">{copy.what}</p>
      <ol className="mt-3 flex flex-wrap gap-2">
        {journeySteps(editorHost).map((s, i) => (
          <li key={s.anchor}>
            <a
              href={`#${s.anchor}`}
              data-journey-step={s.anchor}
              className="chrome-btn-secondary inline-flex min-h-11 items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold"
            >
              <span
                aria-hidden="true"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold"
                style={{
                  borderColor: "var(--chrome-line-strong)",
                  color: "var(--chrome-accent-strong)",
                }}
              >
                {i + 1}
              </span>
              {lang === "ar" ? s.ar : s.en}
            </a>
          </li>
        ))}
      </ol>
      <p className="chrome-ink-3 mt-3 text-xs leading-relaxed">{copy.saves}</p>
    </div>
  );
}
