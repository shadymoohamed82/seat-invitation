"use client";

/**
 * Create — the ONE start (Simplify2): occasion → names → look
 * → details → share, live guest preview, local draft claimed
 * after sign-in. Designs/professional setup: StudioCurtain.
 */
import { useEffect, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import WeddingDesignPicker from "@/components/design/WeddingDesignPicker";
import { csrfHeaders } from "@/lib/host-client";
import { publishAiPanelPreviewFacts, registerAiDesignHandler } from "@/lib/ai-panel-bridge";
import { WEDDING_DESIGNS, isWeddingDesignId } from "@/lib/shared/wedding-design";
import { noticeForCode } from "@/lib/error-ui";
import { PHOTO_ACCEPT, fileToDataUrl, resizePhotoToBudget, validatePhotoFile } from "@/lib/photo";
import { MAX_WEDDING_PHOTO_BYTES, type EditorSectionId } from "@/lib/shared/wedding-film";
import { occasionEditorSections, type PreviewPart } from "@/lib/shared/invitation-editor";
import { validateInputs } from "@/lib/shared/new-event-derived";
import {
  STUDIO_DRAFT_KEY, STUDIO_OCCASIONS, claimPlan, defaultStudioDraft,
  repickStudioOccasion, studioDirectionIds, isMeaningfulStudioDraft,
  parseStudioDraft, serializeStudioDraft, studioCreateBody,
  type StudioDraft, type StudioOccasion,
} from "@/lib/shared/studio-draft";
import StudioStep from "./StudioStep";
import StudioPreviewColumn from "./StudioPreviewColumn";
import { studioStepForPreviewPart } from "./preview-tap";
import StudioShare from "./StudioShare";
import { saveStudioFilmAndDesign } from "./studio-publish-save";
import StudioChips from "./StudioChips";
import StudioWorldPicker from "./StudioWorldPicker";
import StudioLookPicker from "./StudioLookPicker";
import {
  studioHasMoreLooks, studioLookPatch, studioPatternName,
} from "@/lib/shared/studio-looks";
import StudioShareCard from "./StudioShareCard";
import { StudioConfirmBlock, StudioPublishAction } from "./StudioConfirm";
import { CreateDesignsLink, CreateProfessional } from "./StudioCurtain";
import {
  exampleStudioDraft, studioGuideState, type StudioGuideStepId,
} from "@/lib/shared/studio-guide";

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
  const [openStep, setOpenStep] = useState<StudioGuideStepId>(
    initialOccasion ? "names" : "occasion",
  );
  // Reply-as-guest test (Design42); testRun re-seals on retry.
  const [guestTest, setGuestTest] = useState(false);
  const [testRun, setTestRun] = useState(0);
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
    // Design43: no welcome card re-asking the steps — a
    // newcomer lands on step 1 (the world picker), a returning
    // draft on its next unfinished step (below).
    if (saved && isMeaningfulStudioDraft(saved)) {
      setOpenStep(studioGuideState(saved).next);
    }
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
    setShowAllLooks(false);
    setDraft((d) => repickStudioOccasion(d, id));
  }

  // Slice D: tapping a part of the opened preview opens the
  // step that edits it and brings that step to the host (on a
  // phone the preview sits above the steps). No autofocus —
  // the keyboard must not jump up uninvited.
  function handlePreviewTap(part: PreviewPart) {
    const step = studioStepForPreviewPart(part);
    setOpenStep(step);
    requestAnimationFrame(() => {
      if (part === "programme") {
        const d = document.querySelector<HTMLDetailsElement>(
          "[data-studio-programme-details]",
        );
        if (d) d.open = true;
      }
      document
        .getElementById(step === "names" ? "studio-names" : "studio-details")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function toggleGuestTest() {
    setGuestTest((on) => !on);
    setTestRun((r) => r + 1);
    requestAnimationFrame(() => {
      document
        .getElementById("studio-preview")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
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
      const saved = await saveStudioFilmAndDesign(eventId, draft, csrfHeaders());
      // The draft is the only copy of the film/design choices until
      // both halves are confirmed on the event — delete it only
      // then. On a partial save the share screen offers Try again,
      // which re-saves the failed half to this same event.
      if (saved.filmSaved && saved.designSaved) {
        window.localStorage.removeItem(STUDIO_DRAFT_KEY);
      }
      setCreated({ eventId, ...saved });
      window.scrollTo(0, 0);
    } catch {
      setError(`${dict.errorTitle} ${dict.errorNext}`);
    } finally {
      setBusy(false);
    }
  }

  // Partial-save retry from the share screen: re-save only the
  // failed half to the already-created event (never a duplicate),
  // and clear the local draft once both halves are confirmed.
  async function retrySave() {
    if (!created || busy) return;
    setBusy(true);
    try {
      const saved = await saveStudioFilmAndDesign(
        created.eventId, draft, csrfHeaders(), created,
      );
      if (saved.filmSaved && saved.designSaved) {
        window.localStorage.removeItem(STUDIO_DRAFT_KEY);
      }
      setCreated({ eventId: created.eventId, ...saved });
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    return (
      <StudioShare
        occasion={draft.occasion}
        linkMode={draft.linkMode}
        eventId={created.eventId}
        filmSaved={created.filmSaved && created.designSaved}
        name={draft.name}
        date={draft.date}
        onRetrySave={() => void retrySave()}
        retryBusy={busy}
      />
    );
  }

  const designName = studioPatternName(draft.patternId, lang) ?? dict[
    WEDDING_DESIGNS.find((d) => d.id === draft.designId)?.nameKey ??
      "designArchIvory"
  ];
  const field =
    "mt-2 w-full rounded-xl border bg-white px-4 py-3 text-[var(--ink,#3B2A1E)]";
  return (
    <main className="mx-auto max-w-6xl px-4 pb-40 pt-6 lg:pb-16">
      <header className="max-w-2xl">
        <p className="eyebrow eyebrow-gold">{dict.studioGuideEyebrow}</p>
        <h1 className="font-serif mt-2 text-3xl font-semibold sm:text-4xl">{dict.editorTitle}</h1>
        <p className="mt-2 text-sm leading-relaxed opacity-80 sm:text-base">{dict.studioGuideWhat}</p>
      </header>

      <div className="mt-6 grid items-start gap-8 lg:mt-8 lg:grid-cols-[1fr_380px]">
        <div className="space-y-3">
          {/* Transform1: one step open, the rest summary rows.
              Design43: no welcome card — step 1 IS the first
              question (the world picker), names/details follow. */}
          <StudioStep id="occasion" anchor="studio-occasion" number={1}
            title={dict.studioGuideStepOccasion} summary={dict[occasionDef.nameKey]}
            open={openStep === "occasion"} onOpen={() => setOpenStep("occasion")}>
            {/* Design42: worlds as their closed objects — the
                host's name/date inside each; switching keeps
                their data, only the world changes. */}
            <div data-studio-occasion={draft.occasion}>
              <StudioWorldPicker value={draft.occasion} hostName={draft.name}
                date={draft.date} label={dict.studioGuideStepOccasion}
                onPick={pickOccasion} />
              <p className="mt-3 text-sm leading-relaxed opacity-75">{dict.studioWorldKeeps}</p>
            </div>
          </StudioStep>

          <StudioStep id="names" anchor="studio-names" number={2}
            title={dict.studioGuideStepNames}
            summary={draft.name.trim() || dict[occasionDef.sampleNameKey]}
            open={openStep === "names"} onOpen={() => setOpenStep("names")}>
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
            {draft.name.trim() === "" && (
              <button type="button"
                onClick={() => setDraft(exampleStudioDraft(draft.occasion, dict, Date.now()))}
                className="min-h-11 rounded-full border px-5 py-2.5 text-sm font-semibold">
                {dict.studioGuideExample}
              </button>
            )}
          </StudioStep>

          <StudioStep id="look" anchor="studio-design" number={3}
            title={dict.studioGuideStepDesign} summary={designName}
            open={openStep === "look"} onOpen={() => setOpenStep("look")}>
            <div>
              {/* Design43: wedding keeps its arch/seal catalogue;
                  every other world gets its own looks (ribbon /
                  candles / folio patterns), never wedding cards
                  renamed. Picking writes the pattern identity
                  publish carries — preview = published. */}
              {draft.occasion === "wedding" ? (
              <WeddingDesignPicker
                value={draft.designId}
                onChange={(designId) => set({ designId, patternId: null })}
                suggestedId={occasionDef.suggestedDesign}
                sampleName={draft.name.trim() || dict[occasionDef.sampleNameKey]}
                onlyIds={showAllLooks ? null : studioDirectionIds(draft.occasion)}
              />
              ) : (
              <StudioLookPicker
                world={draft.occasion}
                draft={draft}
                sampleName={draft.name.trim() || dict[occasionDef.sampleNameKey]}
                showAll={showAllLooks}
                onPick={(look) => set(studioLookPatch(look, draft.designId))}
              />
              )}
              {(draft.occasion === "wedding" || studioHasMoreLooks(draft.occasion)) && (
              <button
                type="button"
                aria-expanded={showAllLooks}
                onClick={() => setShowAllLooks((v) => !v)}
                className="mt-3 min-h-11 rounded-full border px-4 py-2.5 text-sm font-semibold"
              >
                {showAllLooks ? dict.studioFewerLooks : dict.studioMoreLooks}
              </button>
              )}
              <CreateDesignsLink lang={lang} />
            </div>
          </StudioStep>

          <StudioStep id="details" anchor="studio-details" number={4}
            title={dict.studioGuideStepDetails}
            summary={[draft.date.slice(0, 10), draft.place].filter(Boolean).join(" · ") || "—"}
            open={openStep === "details"} onOpen={() => setOpenStep("details")}>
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
          </StudioStep>

          <StudioStep id="share" anchor="studio-share" number={5}
            title={dict.studioGuideStepShare}
            summary={`${draft.linkMode === "general" ? dict.generalLink : dict.privatePerGuest} · ${draft.pickMode === "instant" ? dict.studioChipReplyInstant : dict.studioChipReplyApproval}`}
            open={openStep === "share"} onOpen={() => setOpenStep("share")}>
            {/* Link/reply decided once, here, via chips. The old
                radio groups — and the ghost "how guests pick
                their seats" title in a seatless Studio — die. */}
            <StudioChips draft={draft} onPatch={set} />
            {/* Design42: exactly the WhatsApp card guests will
                see, from the draft's real publish data — the
                host sends it themselves, nothing auto-sends. */}
            <div className="mt-6">
              <StudioShareCard name={draft.name} date={draft.date}
                occasion={draft.occasion}
                linkMode={draft.linkMode}
                sampleName={dict[occasionDef.sampleNameKey]} />
            </div>
            <StudioConfirmBlock draft={draft} signedIn={signedIn}
              occasionName={dict[occasionDef.nameKey]} />
          </StudioStep>

          <CreateProfessional lang={lang} />

          {error && (
            <p role="alert" className="rounded-xl border p-3 text-sm font-bold">
              {error}
            </p>
          )}
          <StudioPublishAction draft={draft} signedIn={signedIn} busy={busy}
            signInHref={plan.action === "signin" ? plan.href : null}
            onPublish={() => void publish()} />
        </div>

        <StudioPreviewColumn draft={draft}
          sampleName={dict[occasionDef.sampleNameKey]}
          guestTest={guestTest} testRun={testRun}
          onToggleGuestTest={toggleGuestTest}
          onRestartTest={() => setTestRun((r) => r + 1)}
          onPreviewTap={handlePreviewTap} />
      </div>
      {/* Preview always one tap away on a phone (Shape S4). */}
      <a
        href="#studio-preview"
        data-studio-preview-tap
        className="chrome-card fixed bottom-24 start-4 z-40 inline-flex min-h-11 max-w-[60vw] items-center rounded-full px-4 py-2.5 text-sm font-semibold shadow-xl lg:hidden"
      >
        {dict.studioSeeGuestView}
      </a>
    </main>
  );
}
