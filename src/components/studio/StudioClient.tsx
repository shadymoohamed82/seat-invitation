"use client";

/**
 * Create — the ONE start (Simplify2): occasion → names → look
 * → details → share, live guest preview, local draft claimed
 * after sign-in. Designs/professional setup: StudioCurtain.
 */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import WeddingDesignPicker from "@/components/design/WeddingDesignPicker";
import { csrfHeaders } from "@/lib/host-client";
import { publishAiPanelPreviewFacts, registerAiDesignHandler } from "@/lib/ai-panel-bridge";
import { studioGenesisDoc } from "@/lib/shared/design-studio";
import { isWeddingDesignId } from "@/lib/shared/wedding-design";
import { noticeForCode } from "@/lib/error-ui";
import { PHOTO_ACCEPT, fileToDataUrl, resizePhotoToBudget, validatePhotoFile } from "@/lib/photo";
import { MAX_WEDDING_PHOTO_BYTES, type EditorSectionId } from "@/lib/shared/wedding-film";
import { occasionEditorSections } from "@/lib/shared/invitation-editor";
import { validateInputs } from "@/lib/shared/new-event-derived";
import {
  STUDIO_DRAFT_KEY,
  STUDIO_OCCASIONS,
  claimPlan,
  defaultStudioDraft,
  repickStudioOccasion,
  studioDirectionIds,
  isMeaningfulStudioDraft,
  parseStudioDraft,
  serializeStudioDraft,
  studioCreateBody,
  studioFilm,
  type StudioDraft,
  type StudioOccasion,
} from "@/lib/shared/studio-draft";
import StudioGuide from "./StudioGuide";
import StudioPreview from "./StudioPreview";
import StudioShare from "./StudioShare";
import StudioWelcome from "./StudioWelcome";
import StudioChips from "./StudioChips";
import { CreateDesignsLink, CreateProfessional } from "./StudioCurtain";
import { exampleStudioDraft, studioGuideState } from "@/lib/shared/studio-guide";

const GUIDE_HIDDEN_KEY = "seat:studio-guide-hidden:v1";
const WELCOME_DONE_KEY = "seat:studio-welcome-done:v1";

const SECTION_LABEL = {
  countdown: "editorSectionCountdown",
  programme: "editorSectionProgramme",
  location: "editorSectionLocation",
  // Gallery/music are not offered here: Studio cannot add that
  // content, so a toggle would be a ghost. They live in the
  // Settings editor, where the photos/music are added.
} as const;

interface Created {
  eventId: string;
  filmSaved: boolean;
  designSaved: boolean;
}

export default function StudioClient({ signedIn, initialOccasion = null }: {
  signedIn: boolean;
  /** Validated preset from a starting design / entrance. */
  initialOccasion?: StudioOccasion | null;
}) {
  const { dict, lang } = useLang();
  const [draft, setDraft] = useState<StudioDraft>(() =>
    defaultStudioDraft(initialOccasion ?? "wedding", Date.now()),
  );
  const [restored, setRestored] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [guideHidden, setGuideHidden] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [showAllLooks, setShowAllLooks] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Restore the local draft once (claim-on-signup: it waited here).
  useEffect(() => {
    const saved = parseStudioDraft(
      window.localStorage.getItem(STUDIO_DRAFT_KEY),
      Date.now(),
    );
    // Meaningful saved draft wins; preset never clobbers it.
    if (saved && (isMeaningfulStudioDraft(saved) || !initialOccasion)) setDraft(saved);
    else if (initialOccasion) setDraft(defaultStudioDraft(initialOccasion, Date.now()));
    // Welcome only for a newcomer with no preset occasion.
    setWelcomeOpen(!saved && !initialOccasion &&
      window.localStorage.getItem(WELCOME_DONE_KEY) !== "1");
    setGuideHidden(
      window.localStorage.getItem(GUIDE_HIDDEN_KEY) === "1",
    );
    setRestored(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist locally only — never sent anywhere before creation.
  useEffect(() => {
    if (!restored || created) return;
    if (isMeaningfulStudioDraft(draft)) {
      window.localStorage.setItem(
        STUDIO_DRAFT_KEY,
        serializeStudioDraft({ ...draft, savedAt: Date.now() }),
      );
    } else {
      window.localStorage.removeItem(STUDIO_DRAFT_KEY);
    }
  }, [draft, restored, created]);

  const set = (patch: Partial<StudioDraft>) =>
    setDraft((d) => ({ ...d, ...patch }));
  const occasionDef = STUDIO_OCCASIONS.find((o) => o.id === draft.occasion)!;
  const plan = claimPlan(signedIn);

  function pickOccasion(id: StudioOccasion) {
    // Shape S4: hand-touched settings survive re-pick; only an
    // untouched suggested look follows the new occasion world.
    setDraft((d) => repickStudioOccasion(d, id));
  }

  function finishWelcome() {
    window.localStorage.setItem(WELCOME_DONE_KEY, "1");
    setWelcomeOpen(false);
  }

  // S4 teddy taste in the Studio: publish the draft facts the
  // panel ranks against (names or the labelled sample, occasion,
  // current look) and register the handler a confirmed direction
  // lands through. Local only — taste text never crosses, and
  // nothing leaves the device before creation.
  const sampleName = dict[occasionDef.sampleNameKey];
  useEffect(() => {
    publishAiPanelPreviewFacts({
      name: draft.name.trim() || sampleName,
      date: draft.date,
      venueName: draft.place || null,
      occasion: draft.occasion,
      designId: draft.designId,
      patternId: draft.patternId ?? null,
      place: draft.place,
    });
  }, [draft.name, draft.date, draft.place, draft.occasion,
    draft.designId, draft.patternId, sampleName]);
  useEffect(() => registerAiDesignHandler((choice) => {
    setDraft((d) => ({
      ...d,
      patternId: choice.patternId,
      designId: isWeddingDesignId(choice.catalogueId)
        ? choice.catalogueId
        : d.designId,
    }));
    return true;
  }), []);

  function toggleSection(id: EditorSectionId) {
    set({
      hiddenSections: draft.hiddenSections.includes(id)
        ? draft.hiddenSections.filter((s) => s !== id)
        : [...draft.hiddenSections, id],
    });
  }

  async function pickPhoto(file: File | undefined) {
    if (!file) return;
    if (validatePhotoFile(file)) {
      setError(dict.photoNotPhoto);
      return;
    }
    try {
      const resized = await resizePhotoToBudget(file, MAX_WEDDING_PHOTO_BYTES);
      set({ coverPhoto: await fileToDataUrl(resized) });
      setError(null);
    } catch {
      setError(dict.photoProcessFailed);
    }
  }

  async function publish() {
    const problem = validateInputs(
      {
        name: draft.name,
        date: draft.date,
        meals: [],
        customActive: false,
        customLayout: null,
        specError: false,
      },
      dict,
    );
    if (problem) {
      setError(`${problem.title} ${problem.action}`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { ...csrfHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify(studioCreateBody(draft, dict, lang)),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.event?.id) {
        const code = typeof data.code === "string" ? data.code : undefined;
        const notice = noticeForCode(dict, code, res.status);
        setError(`${notice.title} ${notice.action}`);
        return;
      }
      const eventId = data.event.id as string;
      const filmRes = await fetch(`/api/events/${eventId}/wedding-film`, {
        method: "PUT",
        headers: { ...csrfHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify(studioFilm(draft)),
      }).catch(() => null);
      // S3 step 3: the Studio draft becomes design version 1 on
      // the new event, so the editor's directions panel starts
      // from a real head. Deterministic key: a retry replays.
      const designRes = await fetch(`/api/events/${eventId}/design`, {
        method: "POST",
        headers: { ...csrfHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "human",
          idempotencyKey: `studio-genesis-${eventId}`,
          // S4: a teddy direction confirmed into the draft becomes
          // version 1's pattern identity; otherwise honest nulls.
          doc: studioGenesisDoc(draft),
        }),
      }).catch(() => null);
      window.localStorage.removeItem(STUDIO_DRAFT_KEY);
      setCreated({
        eventId,
        filmSaved: Boolean(filmRes?.ok),
        designSaved: Boolean(designRes?.ok),
      });
      window.scrollTo(0, 0);
    } catch {
      setError(`${dict.errorTitle} ${dict.errorNext}`);
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    return (
      <StudioShare
        linkMode={draft.linkMode}
        eventId={created.eventId}
        filmSaved={created.filmSaved && created.designSaved}
        name={draft.name}
        date={draft.date}
      />
    );
  }

  const field =
    "mt-2 w-full rounded-xl border bg-white px-4 py-3 text-[var(--ink,#3B2A1E)]";
  return (
    <main className="mx-auto max-w-6xl px-4 pb-16 pt-8">
      <header className="max-w-2xl">
        <p className="eyebrow eyebrow-gold">{dict.studioGuideEyebrow}</p>
        <h1 className="font-serif mt-2 text-4xl font-semibold">{dict.editorTitle}</h1>
        <p className="mt-2 opacity-80">{dict.studioGuideWhat}</p>
      </header>

      <div className="mt-8 grid items-start gap-8 lg:grid-cols-[1fr_380px]">
        <div className="space-y-8">
          {welcomeOpen && (
            <StudioWelcome draft={draft} onOccasion={pickOccasion}
              onPatch={set} onDone={finishWelcome} />
          )}
          {!welcomeOpen && !guideHidden && (
            <StudioGuide
              state={studioGuideState(draft)}
              showExample={draft.name.trim() === ""}
              onExample={() =>
                setDraft(exampleStudioDraft(draft.occasion, dict, Date.now()))
              }
              onHide={() => {
                window.localStorage.setItem(GUIDE_HIDDEN_KEY, "1");
                setGuideHidden(true);
              }}
            />
          )}

          {/* Declutter r2: welcome = one question; steps wait one tap. */}
          {!welcomeOpen && (<>
          <section id="studio-occasion" aria-label={dict.studioGuideStepOccasion} className="scroll-mt-6">
            <h2 className="eyebrow eyebrow-gold mb-3">1 · {dict.studioGuideStepOccasion}</h2>
            <div className="grid grid-cols-2 gap-3" role="radiogroup">
              {STUDIO_OCCASIONS.map((o) => {
                const active = draft.occasion === o.id;
                return (
                  <button
                    key={o.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-studio-occasion={o.id}
                    onClick={() => pickOccasion(o.id)}
                    className={`rounded-2xl border p-4 text-start shadow-sm transition-transform hover:-translate-y-0.5 ${
                      active ? "border-[var(--gold,#C9A227)] ring-2 ring-[var(--gold,#C9A227)]" : ""
                    }`}
                  >
                    <span className="font-serif text-xl font-semibold">{dict[o.nameKey]}</span>
                    <span className="mt-1 block text-sm leading-relaxed opacity-75">
                      {dict[o.descKey]}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section id="studio-names" aria-label={dict.studioGuideStepNames} className="scroll-mt-6 space-y-4">
            <h2 className="eyebrow eyebrow-gold">2 · {dict.studioGuideStepNames}</h2>
            <label className="block">
              <span className="eyebrow">{dict.editorNames}</span>
              <input
                value={draft.name}
                onChange={(e) => set({ name: e.target.value })}
                maxLength={120}
                placeholder={dict[occasionDef.sampleNameKey]}
                className={field}
              />
              <span className="mt-1 block text-xs opacity-60">{dict.nameLimitHint}</span>
            </label>
          </section>

          <section id="studio-design" aria-label={dict.designCatalogueTitle} className="scroll-mt-6">
            <h2 className="eyebrow eyebrow-gold">3 · {dict.studioGuideStepDesign}</h2>
            <div className="mt-3">
              <WeddingDesignPicker
                value={draft.designId}
                onChange={(designId) => set({ designId, patternId: null })}
                suggestedId={occasionDef.suggestedDesign}
                sampleName={draft.name.trim() || dict[occasionDef.sampleNameKey]}
                onlyIds={showAllLooks ? null : studioDirectionIds(draft.occasion)}
              />
              <button
                type="button"
                aria-expanded={showAllLooks}
                onClick={() => setShowAllLooks((v) => !v)}
                className="mt-3 min-h-11 rounded-full border px-4 py-2.5 text-sm font-semibold"
              >
                {showAllLooks ? dict.studioFewerLooks : dict.studioMoreLooks}
              </button>
              <CreateDesignsLink lang={lang} />
            </div>
          </section>

          <section id="studio-details" aria-label={dict.studioGuideStepDetails} className="scroll-mt-6 space-y-4">
            <h2 className="eyebrow eyebrow-gold">4 · {dict.studioGuideStepDetails}</h2>
            <label className="block">
              <span className="eyebrow">{dict.eventDate}</span>
              <input
                type="datetime-local"
                value={draft.date}
                onChange={(e) => set({ date: e.target.value })}
                className={field}
              />
            </label>
            <label className="block">
              <span className="eyebrow">{dict.editorMapPlace}</span>
              <input
                value={draft.place}
                onChange={(e) => set({ place: e.target.value })}
                maxLength={200}
                className={field}
              />
              <span className="mt-1 block text-xs opacity-60">{dict.editorMapPlaceWhat}</span>
            </label>
            <label className="block">
              <span className="eyebrow">{dict.inviteText}</span>
              <textarea
                value={draft.inviteText}
                onChange={(e) => set({ inviteText: e.target.value })}
                placeholder={dict.inviteTextPlaceholder}
                rows={3}
                maxLength={4000}
                className={field}
              />
              <span className="mt-1 block text-xs opacity-60">{dict.inviteTextHint}</span>
            </label>
            <div>
              <span className="eyebrow">{dict.editorCoverPhoto}</span>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="min-h-11 rounded-full border px-4 py-2.5 text-sm font-semibold"
                >
                  {dict.editorCoverPhotoAdd}
                </button>
                {draft.coverPhoto && (
                  <button
                    type="button"
                    onClick={() => set({ coverPhoto: null })}
                    className="min-h-11 rounded-full border px-4 py-2.5 text-sm font-semibold"
                  >
                    {dict.editorCoverPhotoRemove}
                  </button>
                )}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept={PHOTO_ACCEPT}
                className="hidden"
                aria-label={dict.editorCoverPhotoAdd}
                onChange={(e) => void pickPhoto(e.target.files?.[0])}
              />
            </div>
            {/* Declutter r2: programme/sections summary-then-detail. */}
            <details data-studio-programme-details className="pt-2">
              <summary className="eyebrow flex min-h-11 cursor-pointer items-center">{dict.filmProgramme}</summary>
              <div className="space-y-4 pt-2">
            <p className="text-xs opacity-70">{dict.filmProgrammeWhat}</p>
            {draft.program.map((row, i) => (
              <div key={i} className="flex gap-2">
                <input
                  type="time"
                  value={row.time}
                  aria-label={dict.filmProgrammeTime}
                  onChange={(e) =>
                    set({
                      program: draft.program.map((r, j) =>
                        j === i ? { ...r, time: e.target.value } : r,
                      ),
                    })
                  }
                  className="rounded-xl border bg-white px-3 py-2"
                />
                <input
                  value={row.label}
                  maxLength={120}
                  aria-label={dict.filmProgramme}
                  onChange={(e) =>
                    set({
                      program: draft.program.map((r, j) =>
                        j === i ? { ...r, label: e.target.value } : r,
                      ),
                    })
                  }
                  className="min-w-0 flex-1 rounded-xl border bg-white px-3 py-2"
                />
                <button
                  type="button"
                  aria-label={dict.remove}
                  onClick={() =>
                    set({ program: draft.program.filter((_, j) => j !== i) })
                  }
                  className="min-h-11 rounded-full border px-3 text-sm font-semibold"
                >
                  {dict.remove}
                </button>
              </div>
            ))}
            {draft.program.length < 6 && (
              <button
                type="button"
                onClick={() =>
                  set({ program: [...draft.program, { time: "", label: "" }] })
                }
                className="min-h-11 rounded-full border px-4 py-2.5 text-sm font-semibold"
              >
                {dict.filmProgrammeAdd}
              </button>
            )}
            <ul className="space-y-2 pt-2">
              {occasionEditorSections(draft.occasion).map((id) => {
                const hidden = draft.hiddenSections.includes(id);
                const labelKey = SECTION_LABEL[id as keyof typeof SECTION_LABEL];
                if (!labelKey) return null;
                return (
                  <li
                    key={id}
                    className="flex items-center justify-between gap-3 rounded-xl border px-4 py-3"
                  >
                    <span className={hidden ? "opacity-50" : "font-semibold"}>
                      {dict[labelKey]}
                    </span>
                    <button
                      type="button"
                      aria-pressed={!hidden}
                      onClick={() => toggleSection(id)}
                      className="min-h-11 rounded-full border px-4 py-2 text-sm font-semibold"
                    >
                      {hidden ? dict.editorAddSection : dict.editorRemoveSection}
                    </button>
                  </li>
                );
              })}
            </ul></div></details>
          </section>

          <section id="studio-share" aria-label={dict.studioGuideStepShare} className="scroll-mt-6 space-y-4">
            <h2 className="eyebrow eyebrow-gold">5 · {dict.studioGuideStepShare}</h2>
            <StudioChips draft={draft} onPatch={set} />
            <div>
              <h2 className="eyebrow">{dict.linkModeTitle}</h2>
              <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label={dict.linkModeTitle}>
                {(
                  [
                    ["general", dict.generalLink],
                    ["private", dict.privatePerGuest],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={draft.linkMode === value}
                    onClick={() => set({ linkMode: value })}
                    className={`min-h-11 rounded-full border px-4 py-2.5 text-sm font-semibold ${
                      draft.linkMode === value ? "btn-gold" : ""
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-sm opacity-75">
                {draft.linkMode === "general" ? dict.linkGeneralGuide : dict.linkPrivateGuide}
              </p>
            </div>
            <div>
              <h2 className="eyebrow">{dict.dialTitle}</h2>
              <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label={dict.dialTitle}>
                {(
                  [
                    ["instant", dict.dialInstant],
                    ["approval", dict.dialApproval],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={draft.pickMode === value}
                    onClick={() => set({ pickMode: value })}
                    className={`min-h-11 rounded-full border px-4 py-2.5 text-sm font-semibold ${
                      draft.pickMode === value ? "btn-gold" : ""
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-sm opacity-75">
                {draft.pickMode === "instant" ? dict.dialInstantHelp : dict.dialApprovalHelp}
              </p>
            </div>
          </section>

          <CreateProfessional lang={lang} />

          {error && (
            <p role="alert" className="rounded-xl border p-3 text-sm font-bold">
              {error}
            </p>
          )}
          {plan.action === "signin" ? (
            <div className="space-y-2">
              <Link
                href={plan.href}
                className="btn-gold inline-flex min-h-11 items-center rounded-full px-6 py-3 font-semibold"
              >
                {dict.accountSaveToAccount}
              </Link>
              <p className="text-sm opacity-75">{dict.accountSaveToAccountWhat}</p>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void publish()}
              className="btn-gold min-h-11 rounded-full px-6 py-3 font-semibold disabled:opacity-60"
            >
              {busy ? dict.createEventSaving : dict.journeyStepOpen}
            </button>
          )}</>)}
        </div>

        <div id="studio-preview" className="order-first scroll-mt-6 lg:order-none"><div className="lg:sticky lg:top-6">
          <StudioPreview draft={draft} sampleName={dict[occasionDef.sampleNameKey]} />
        </div></div>
      </div>
      {/* Preview always one tap away on a phone (Shape S4). */}
      {!welcomeOpen && (<a
        href="#studio-preview"
        data-studio-preview-tap
        className="chrome-card fixed bottom-24 start-4 z-40 inline-flex min-h-11 max-w-[60vw] items-center rounded-full px-4 py-2.5 text-sm font-semibold shadow-xl lg:hidden"
      >
        {dict.studioSeeGuestView}
      </a>)}
    </main>
  );
}
