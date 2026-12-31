"use client";

/**
 * Create — the ONE start (Simplify2): occasion → names → look
 * → details → share, live guest preview, local draft claimed
 * after sign-in. Designs/professional setup: StudioCurtain.
 */
import { useEffect, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import WeddingDesignPicker from "@/components/design/WeddingDesignPicker";
import { publishAiPanelPreviewFacts, registerAiDesignHandler } from "@/lib/ai-panel-bridge";
import { isWeddingDesignId } from "@/lib/shared/wedding-design";
import { PHOTO_ACCEPT, fileToDataUrl, resizePhotoToBudget, validatePhotoFile } from "@/lib/photo";
import { MAX_WEDDING_PHOTO_BYTES, type EditorSectionId } from "@/lib/shared/wedding-film";
import { occasionEditorSections, type PreviewPart } from "@/lib/shared/invitation-editor";
import {
  STUDIO_DRAFT_KEY, STUDIO_OCCASIONS, claimPlan, defaultStudioDraft,
  repickStudioOccasion, studioDirectionIds, isMeaningfulStudioDraft,
  parseStudioDraft, serializeStudioDraft,
  type StudioDraft, type StudioOccasion,
} from "@/lib/shared/studio-draft";
import StudioStep from "./StudioStep";
import { StateNotice, roomFieldClass, scrollBehavior } from "@/components/shared/room-state";
import StudioPreviewColumn from "./StudioPreviewColumn";
import { studioStepForPreviewPart } from "./preview-tap";
import StudioShare from "./StudioShare";
import { StudioResumeNotices, useStudioPublish } from "./studio-publish-flow";
import StudioChips from "./StudioChips";
import StudioWorldPicker from "./StudioWorldPicker";
import StudioLookPicker from "./StudioLookPicker";
import { studioHasMoreLooks, studioLookPatch } from "@/lib/shared/studio-looks";
import { studioLookName } from "./studio-look-truth";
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
  const [restoredDraft, setRestoredDraft] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [openStep, setOpenStep] = useState<StudioGuideStepId>(
    initialOccasion ? "names" : "occasion",
  );
  // Reply-as-guest test (Design42); testRun re-seals on retry.
  const [guestTest, setGuestTest] = useState(false);
  const [testRun, setTestRun] = useState(0);
  // REC-1 P1-B occlusion: the floating "see it as guests" pill
  // exists for when the host is down in the steps — while the
  // preview itself is on screen it only covers the names at
  // the fold, so it stays away until the preview scrolls off.
  const [previewInView, setPreviewInView] = useState(true);
  const [showAllLooks, setShowAllLooks] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  // Publish/resume state machine: one draft = one occasion,
  // however the publish is interrupted (studio-publish-flow).
  const {
    busy, error, setError, created,
    publish, retrySave, discardDraft, restoreCreated,
  } = useStudioPublish({
    draft,
    setDraft,
    onDiscard: () => setOpenStep("occasion"),
  });

  useEffect(() => {
    const el = document.getElementById("studio-preview");
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => setPreviewInView(entry.isIntersecting),
      { threshold: 0.15 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [created]);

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
      setRestoredDraft(true);
      setOpenStep(studioGuideState(saved).next);
    }
    // A draft that already created its occasion restores into
    // the resume/share screen for THAT event — never the
    // editable publish form, so return cannot duplicate it.
    if (saved) restoreCreated(saved);
    setRestored(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist locally only — never sent anywhere before creation.
  // The publish resume state rides the same record: it is the
  // only copy of the film/design choices until both halves are
  // confirmed on the event, so the record is deleted only then.
  useEffect(() => {
    if (!restored) return;
    if (draft.publish?.filmSaved && draft.publish?.designSaved) {
      window.localStorage.removeItem(STUDIO_DRAFT_KEY);
    } else if (isMeaningfulStudioDraft(draft)) {
      const now = Date.now();
      window.localStorage.setItem(
        STUDIO_DRAFT_KEY,
        serializeStudioDraft({ ...draft, savedAt: now }),
      );
      setSavedAt(now);
    } else {
      window.localStorage.removeItem(STUDIO_DRAFT_KEY);
    }
  }, [draft, restored]);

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
        ?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
    });
  }

  function toggleGuestTest() {
    setGuestTest((on) => !on);
    setTestRun((r) => r + 1);
    requestAnimationFrame(() => {
      document
        .getElementById("studio-preview")
        ?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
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
      setPhotoError(dict.photoNotPhoto);
      return;
    }
    try {
      const resized = await resizePhotoToBudget(file, MAX_WEDDING_PHOTO_BYTES);
      set({ coverPhoto: await fileToDataUrl(resized) });
      setPhotoError(null);
    } catch {
      setPhotoError(dict.photoProcessFailed);
    }
  }

  function loadExample() {
    const example = exampleStudioDraft(draft.occasion, dict, Date.now());
    // Example-load keeps this draft's identity only while no
    // publish was attempted; after an attempt the example is a
    // start-over and mints its own, so it can never replay
    // into the occasion the attempted draft may have created.
    setDraft(draft.publishAttempted
      ? example
      : { ...example, draftId: draft.draftId });
  }

  if (created) {
    return (
      <>
      <StudioResumeNotices created={created} onDiscard={discardDraft} />
      <StudioShare
        occasion={draft.occasion}
        linkMode={draft.publish?.createdLinkMode ?? draft.linkMode}
        eventId={created.eventId}
        filmSaved={created.filmSaved && created.designSaved}
        name={draft.publish?.createdName ?? draft.name}
        date={draft.publish?.createdDate ?? draft.date}
        onRetrySave={() => void retrySave()}
        retryBusy={busy}
      />
      </>
    );
  }

  // Coherence36: one look identity — picker card, this summary
  // and the preview name the same look. A non-wedding draft
  // never summarises as a wedding world (Night of the Kosha on
  // a birthday); see studio-look-truth.ts.
  const designName = studioLookName(draft, dict, lang);
  const field = `mt-2 ${roomFieldClass}`;
  return (
    <main data-studio-safe-area className="room-interior mx-auto max-w-6xl px-4 pb-40 pt-4 sm:pt-6 lg:pb-16">
      <header className="max-w-2xl">
        <p className="eyebrow eyebrow-gold">{dict.studioGuideEyebrow}</p>
        <h1 className="chrome-title mt-1 text-3xl leading-tight sm:mt-2 sm:text-5xl">{dict.editorTitle}</h1>
        <p className="chrome-ink-2 mt-1 text-sm leading-relaxed sm:mt-2 sm:text-base">{dict.studioGuideWhat}</p>
        {restoredDraft && (
          <p role="status" className="core-enter mt-2 text-sm font-semibold">{dict.studioRestoredDraft}</p>
        )}
        {savedAt !== null && (
          <p role="status" data-studio-saved-state className="chrome-ink-2 mt-1 text-sm">
            {dict.studioSavedOnDevice.replace("{time}", new Date(savedAt).toLocaleTimeString(lang === "ar" ? "ar-EG" : "en-GB", { hour: "2-digit", minute: "2-digit" }))}
          </p>
        )}
      </header>

      <div className="mt-4 grid items-start gap-8 lg:mt-8 lg:grid-cols-[1fr_380px]">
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
              <p className="chrome-ink-2 mt-3 text-sm leading-relaxed">{dict.studioWorldKeeps}</p>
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
              <span className="chrome-ink-2 mt-1 block text-xs">{dict.nameLimitHint}</span>
            </label>
            {draft.name.trim() === "" && (
              <button type="button"
                onClick={loadExample}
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
            summary={[draft.date ? new Date(draft.date).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "long", year: "numeric" }) : "", draft.place].filter(Boolean).join(" · ") || "—"}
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
              <span className="chrome-ink-2 mt-1 block text-xs">{dict.editorMapPlaceWhat}</span>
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
              <span className="chrome-ink-2 mt-1 block text-xs">{dict.inviteTextHint}</span>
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
              {photoError && (
                <p role="alert" className="core-enter mt-2 text-sm font-semibold" style={{ color: "var(--chrome-danger)" }}>{photoError}</p>
              )}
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
            <p className="chrome-ink-2 text-xs">{dict.filmProgrammeWhat}</p>
            {draft.program.map((row, i) => (
              <div key={i} className="flex flex-wrap gap-2">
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
                  className="min-h-11 rounded-xl border border-[var(--chrome-line)] bg-[var(--chrome-surface)] px-3 py-2 text-[var(--chrome-ink)]"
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
                  className="min-h-11 min-w-40 flex-1 rounded-xl border border-[var(--chrome-line)] bg-[var(--chrome-surface)] px-3 py-2 text-[var(--chrome-ink)]"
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
                    className="chrome-card flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <span className={hidden ? "chrome-ink-2" : "font-semibold"}>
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
            <StateNotice tone="danger">{error}</StateNotice>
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
      {/* Preview always one tap away on a phone (Shape S4) —
          but only once it has scrolled off (P1-B occlusion:
          at the fold this pill covered the preview names). */}
      {!previewInView && (
        <a
          href="#studio-preview"
          data-studio-preview-tap
          className="chrome-card fixed bottom-24 start-4 z-40 inline-flex min-h-11 max-w-[60vw] items-center rounded-full px-4 py-2.5 text-sm font-semibold shadow-xl lg:hidden"
        >
          {dict.studioSeeGuestView}
        </a>
      )}
    </main>
  );
}
