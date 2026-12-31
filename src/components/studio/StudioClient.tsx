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
import { isWeddingDesignId, type WeddingDesignId } from "@/lib/shared/wedding-design";
import { fileToDataUrl, resizePhotoToBudget, validatePhotoFile } from "@/lib/photo";
import { MAX_WEDDING_PHOTO_BYTES, type EditorSectionId } from "@/lib/shared/wedding-film";
import type { PreviewPart } from "@/lib/shared/invitation-editor";
import {
  STUDIO_DRAFT_KEY, STUDIO_OCCASIONS, claimPlan, defaultStudioDraft,
  repickStudioOccasion, studioDirectionIds, isMeaningfulStudioDraft,
  parseStudioDraft, serializeStudioDraft,
  type StudioDraft, type StudioOccasion,
} from "@/lib/shared/studio-draft";
import StudioStep, { StudioNextButton } from "./StudioStep";
import {
  mergeExamplePreserving, studioFieldForPreviewPart,
  studioMissing, studioNextStep, type StudioMissing,
} from "./studio-flow";
import { STUDIO_COPY } from "./studio-copy";
import { StateNotice, roomFieldClass, scrollBehavior } from "@/components/shared/room-state";
import StudioPreviewColumn from "./StudioPreviewColumn";
import { studioStepForPreviewPart } from "./preview-tap";
import StudioShare from "./StudioShare";
import { StudioResumeNotices, useStudioPublish } from "./studio-publish-flow";
import StudioChips from "./StudioChips";
import StudioDetails from "./StudioDetails";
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


export default function StudioClient({ signedIn, initialOccasion = null, initialDesignId = null }: {
  signedIn: boolean;
  /** Validated preset from a starting design / entrance. */
  initialOccasion?: StudioOccasion | null;
  /** Validated wedding world picked in the catalogue (?design=). */
  initialDesignId?: WeddingDesignId | null;
}) {
  const { dict, lang } = useLang();
  const freshDraft = () => {
    const base = defaultStudioDraft(initialOccasion ?? "wedding", Date.now());
    // A catalogue-picked world presets a FRESH draft only; a
    // meaningful saved draft below still wins untouched.
    return initialDesignId && base.occasion === "wedding"
      ? { ...base, designId: initialDesignId }
      : base;
  };
  const [draft, setDraft] = useState<StudioDraft>(freshDraft);
  const [restored, setRestored] = useState(false);
  const [restoredDraft, setRestoredDraft] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  // Field a preview tap / publish jump landed on — ringed
  // briefly so the eye finds the exact control to edit.
  const [highlight, setHighlight] = useState<string | null>(null);
  // Inline name/date errors appear only after an explicit
  // publish attempt (the bar's jump), never while exploring.
  const [showMissing, setShowMissing] = useState(false);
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
    else if (initialOccasion || initialDesignId) setDraft(freshDraft());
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

  const set = (patch: Partial<StudioDraft>) => {
    // Fixing a field retires the stale publish error at once.
    setError(null);
    setDraft((d) => ({ ...d, ...patch }));
  };
  const copy = STUDIO_COPY[lang];
  const missing = studioMissing(draft, Date.now());

  /** Open a step and bring it (or one exact field) to the host. */
  function goToStep(step: StudioGuideStepId, fieldId?: string, focus = false) {
    setOpenStep(step);
    requestAnimationFrame(() => {
      const el = document.getElementById(fieldId ?? `studio-${step === "look" ? "design" : step}`);
      el?.scrollIntoView({ behavior: scrollBehavior(), block: focus ? "center" : "start" });
      if (fieldId) {
        setHighlight(fieldId);
        window.setTimeout(() => setHighlight(null), 1800);
        if (focus) {
          document.querySelector<HTMLElement>(`#${fieldId} input, #${fieldId} textarea, input#${fieldId}`)?.focus({ preventScroll: true });
        }
      }
    });
  }

  function nextFrom(step: StudioGuideStepId) {
    const next = studioNextStep(step);
    if (next) goToStep(next);
  }

  /** Publish bar jump: open the step, focus the exact field,
   *  and only now show its inline error (GOV.UK line). */
  function jumpMissing(m: StudioMissing) {
    setShowMissing(true);
    goToStep(m === "names" ? "names" : "details",
      m === "names" ? "studio-field-names" : "studio-field-date", true);
  }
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
    if (part === "programme") {
      requestAnimationFrame(() => {
        const d = document.querySelector<HTMLDetailsElement>(
          "[data-studio-programme-details]",
        );
        if (d) d.open = true;
      });
    }
    // Land on the exact field, ringed — no autofocus, the
    // keyboard must not jump up uninvited (Slice D rule kept).
    goToStep(step, studioFieldForPreviewPart(part));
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
    setPhotoBusy(true);
    try {
      const resized = await resizePhotoToBudget(file, MAX_WEDDING_PHOTO_BYTES);
      set({ coverPhoto: await fileToDataUrl(resized) });
      setPhotoError(null);
    } catch {
      setPhotoError(dict.photoProcessFailed);
    } finally {
      setPhotoBusy(false);
    }
  }

  function loadExample() {
    const example = exampleStudioDraft(draft.occasion, dict, Date.now());
    // Example-load keeps this draft's identity only while no
    // publish was attempted; after an attempt the example is a
    // start-over and mints its own, so it can never replay
    // into the occasion the attempted draft may have created.
    // Fill gaps only: a typed date/place/photo/programme is
    // never silently replaced by the example (Rebuild38).
    const merged = mergeExamplePreserving(draft, example);
    setDraft(draft.publishAttempted
      ? { ...merged, draftId: example.draftId, publish: undefined, publishAttempted: false }
      : { ...merged, draftId: draft.draftId });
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
        {/* Rebuild38: one title, one true sub-line. Before, an
            eyebrow + "section by section" + a sub telling the
            host to start with names while step 1 asked the
            occasion — three lines, one contradiction. */}
        <h1 className="chrome-title text-3xl leading-tight sm:text-5xl">{copy.title}</h1>
        <p className="chrome-ink-2 mt-1 text-sm leading-relaxed sm:mt-2 sm:text-base">{copy.sub}</p>
        {restoredDraft ? (
          <p role="status" className="core-enter mt-2 text-sm font-semibold">{dict.studioRestoredDraft}</p>
        ) : savedAt !== null && (
          // Not a live region: it updates per keystroke and
          // would announce over the host's own typing.
          <p data-studio-saved-state className="chrome-ink-2 mt-1 text-sm">
            {dict.studioSavedOnDevice.replace("{time}", new Date(savedAt).toLocaleTimeString(lang === "ar" ? "ar-EG" : "en-GB", { hour: "2-digit", minute: "2-digit" }))}
          </p>
        )}
      </header>

      <div className="mt-4 grid items-start gap-8 lg:mt-8 lg:grid-cols-[1fr_380px]">
        <div className="space-y-3">
          {/* Transform1: one step open, the rest summary rows.
              Design43: no welcome card — step 1 IS the first
              question (the world picker), names/details follow. */}
          <StudioStep id="occasion" anchor="studio-occasion" number={1} done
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
            <StudioNextButton label={`${copy.next}: ${dict.studioGuideStepNames}`}
              onNext={() => nextFrom("occasion")} />
          </StudioStep>

          <StudioStep id="names" anchor="studio-names" number={2}
            done={!missing.includes("names")}
            title={dict.studioGuideStepNames}
            summary={draft.name.trim() || copy.notYet}
            open={openStep === "names"} onOpen={() => setOpenStep("names")}>
            <div id="studio-field-names" className={`scroll-mt-24 rounded-2xl ${highlight === "studio-field-names" ? "ring-2 ring-[var(--chrome-accent-solid)] ring-offset-2" : ""}`}>
            <label className="block">
              <span className="eyebrow">{dict.editorNames} <span className="chrome-ink-2 normal-case tracking-normal">· {copy.required}</span></span>
              <input
                value={draft.name}
                onChange={(e) => set({ name: e.target.value })}
                onKeyDown={(e) => { if (e.key === "Enter") nextFrom("names"); }}
                maxLength={120}
                autoComplete="off"
                aria-invalid={showMissing && missing.includes("names") || undefined}
                aria-describedby={showMissing && missing.includes("names") ? "studio-names-error" : undefined}
                placeholder={dict[occasionDef.sampleNameKey]}
                className={field}
              />
            </label>
            {showMissing && missing.includes("names") && (
              <p id="studio-names-error" role="alert" className="core-enter mt-2 text-sm font-semibold" style={{ color: "var(--chrome-danger)" }}>
                {copy.nameNeeded}
              </p>
            )}
            </div>
            {draft.name.trim() === "" && (
              <button type="button"
                onClick={loadExample}
                className="min-h-11 rounded-full border px-5 py-2.5 text-sm font-semibold">
                {dict.studioGuideExample}
              </button>
            )}
            <StudioNextButton label={`${copy.next}: ${dict.studioGuideStepDesign}`}
              onNext={() => nextFrom("names")} />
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
            <StudioNextButton label={`${copy.next}: ${dict.studioGuideStepDetails}`}
              onNext={() => nextFrom("look")} />
          </StudioStep>

          <StudioStep id="details" anchor="studio-details" number={4}
            done={!missing.includes("date")}
            title={dict.studioGuideStepDetails}
            summary={[draft.date && !missing.includes("date") ? new Date(draft.date).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "long", year: "numeric" }) : "", draft.place].filter(Boolean).join(" · ") || copy.addDatePlace}
            open={openStep === "details"} onOpen={() => setOpenStep("details")}>
            <StudioDetails draft={draft} set={set} copy={copy}
              highlight={highlight} missing={missing}
              showMissing={showMissing} photoBusy={photoBusy}
              photoError={photoError} fileRef={fileRef}
              onPickPhoto={(f) => void pickPhoto(f)}
              onToggleSection={toggleSection} />
            <StudioNextButton label={`${copy.next}: ${dict.studioGuideStepShare}`}
              onNext={() => nextFrom("details")} />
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
            {/* "Ready when you are" only when it is true. While
                names/date are missing this step names them with
                jumps to their fields instead of fake readiness. */}
            {missing.length === 0 ? (
              <StudioConfirmBlock draft={draft} signedIn={signedIn}
                occasionName={dict[occasionDef.nameKey]} />
            ) : (
              <div className="mt-6">
                <p className="text-sm font-semibold">{copy.stillNeeded}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {missing.map((m) => (
                    <button key={m} type="button"
                      onClick={() => jumpMissing(m)}
                      className="min-h-11 rounded-full border px-5 py-2.5 text-sm font-semibold">
                      {m === "names" ? copy.missingNames : copy.missingDate}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </StudioStep>

          {error && (
            <StateNotice tone="danger">{error}</StateNotice>
          )}
          {/* Sticky publish bar BEFORE the professional curtain:
              finishing never means scrolling past an upsell. */}
          <StudioPublishAction draft={draft} signedIn={signedIn} busy={busy}
            signInHref={plan.action === "signin" ? plan.href : null}
            missing={missing} onJumpMissing={jumpMissing}
            onPublish={() => void publish()} />
          <CreateProfessional lang={lang} />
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
          className="chrome-card fixed bottom-[16.5rem] start-4 z-40 inline-flex min-h-11 max-w-[60vw] items-center rounded-full px-4 py-2.5 text-sm font-semibold shadow-xl lg:hidden"
        >
          {dict.studioSeeGuestView}
        </a>
      )}
    </main>
  );
}
