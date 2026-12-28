/**
 * New-event creation submit (row 5, slice 5G): validate + the
 * creation POST. Extracted verbatim from useNewEventForm as a
 * per-render factory; the hook owns all state and hook order.
 * The stepper behaviour is identical — create() is the same body.
 */
import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import { csrfHeaders } from "@/lib/host-client";
import { noticeForCode } from "@/lib/error-ui";
import type { Dict, Lang } from "@/lib/i18n-client";
import type { HallSpec } from "@/lib/shared/venue-parsing";
import type { TableSpec, VenueTheme } from "@/lib/types";
import type { EventTypeKey, MealDraft, NewEventError } from "@/lib/shared/new-event-presets";
import type { WeddingDesignId } from "@/lib/shared/wedding-design";
import {
  buildCreateBody,
  validateInputs,
  type TemplateFormFill,
} from "@/lib/shared/new-event-derived";
import type { CreatedEvent } from "./new-event-form-helpers";

export interface NewEventCreateActionsDeps {
  dict: Dict;
  lang: Lang;
  name: string;
  date: string;
  meals: MealDraft[];
  customActive: boolean;
  customLayout: TableSpec[] | null;
  specError: boolean;
  setError: Dispatch<SetStateAction<NewEventError | null>>;
  setSaving: Dispatch<SetStateAction<boolean>>;
  linkMode: "private" | "general";
  pickMode: "instant" | "approval";
  doorMode: "qr" | "name-list";
  separateHalls: boolean;
  inviteText: string;
  aiApproved: boolean;
  customVenueName: string;
  customSeats: number;
  customPhoto: string | null;
  customTheme: VenueTheme;
  spec: HallSpec;
  venueId: string;
  signedIn: boolean;
  saveToAccount: boolean;
  noHall: boolean;
  eventType: EventTypeKey;
  templateCarried: TemplateFormFill["carried"] | null;
  setCreated: Dispatch<SetStateAction<CreatedEvent | null>>;
  /** Persona-true seating dial (setup chip / template fill). */
  seatingOff: boolean;
  /** Design at creation: effective catalogue design, null off-occasion. */
  designId: WeddingDesignId | null;
  /** One idempotency operation id per create intent (hook-owned
   *  ref): minted on the first attempt, kept across retries of
   *  the same intent, cleared once creation succeeds. */
  createOperationId: MutableRefObject<string | null>;
}

export function createNewEventCreateActions(deps: NewEventCreateActionsDeps) {
  const {
    dict, lang, name, date, meals, customActive, customLayout,
    specError, setError, setSaving, linkMode, pickMode, doorMode, separateHalls,
    inviteText, aiApproved, customVenueName, customSeats, customPhoto,
    customTheme, spec, venueId, signedIn, saveToAccount, noHall,
    eventType, templateCarried, setCreated, seatingOff, designId,
    createOperationId,
  } = deps;

  function validate(): boolean {
    const problem = validateInputs(
      { name, date, meals, customActive, customLayout, specError },
      dict,
    );
    if (!problem) return true;
    setError(problem);
    return false;
  }

  async function create() {
    if (!validate()) return;
    // One operation id per intent: a retry of THIS creation (lost
    // or malformed response) replays the same occasion through
    // the Studio idempotency path instead of minting a duplicate.
    if (!createOperationId.current) {
      createOperationId.current = crypto.randomUUID();
    }
    setSaving(true);
    setError(null);
    try {
      const body = buildCreateBody(
        {
          name,
          date,
          linkMode,
          pickMode,
          doorMode,
          separateHalls,
          meals,
          inviteText,
          aiApproved,
          customActive,
          customVenueName,
          customSeats,
          customLayout,
          customPhoto,
          customTheme,
          // v2.24: the spec rides along so the body carries the
          // venue's features (see buildCreateBody) — the live map
          // draws what the host approved, not the fallback.
          spec,
          venueId,
          signedIn,
          saveToAccount,
          operationId: createOperationId.current,
          lang,
          // Phase 3 (M2): the no-hall choice + the preset label ride
          // into the body — buildCreateBody sends neither venueId
          // nor customVenue when noHall, and always sends eventType.
          noHall,
          eventType,
          // Persona-true seating dial: hall view only (zero tables,
          // guests look, pick nothing) when the host chose it in
          // setup — template fill or seating chip alike.
          seatingOff,
          // Design at creation: occasion types carry their design
          // (suggestion accepted or hand-picked); null sends nothing.
          designId,
          // Template library (Variant 2): a template applied
          // through the picker carries its settings — absent (no
          // template) means creation defaults, as before.
          ...(templateCarried
            ? {
                seatCap: templateCarried.seatCap,
                generalOpen: templateCarried.generalOpen,
                autoApproveClean: templateCarried.autoApproveClean,
                approvalExpectation: templateCarried.approvalExpectation,
                customQuestions: templateCarried.customQuestions,
                themeOverride: templateCarried.themeOverride,
                customFeatures: templateCarried.customFeatures,
                // Step 6 (D5): seating-off — the server keeps the
                // venue and fans out zero tables. The form state's
                // dial (above) already carries the host's choice;
                // this keeps the template value from overriding it.
                seatingOff,
              }
            : {}),
        },
        dict,
      );
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { ...csrfHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Market journey: honour the server's named refusal.
        // ACCOUNT_REQUIRED / DRAFT_LIMIT used to collapse into a
        // generic error with no way forward — exactly the two
        // walls a self-serve host hits first under the lock.
        const code = typeof data.code === "string" ? data.code : undefined;
        setError({ ...noticeForCode(dict, code, res.status), code });
        return;
      }
      if (!data.event || typeof data.event !== "object" ||
          typeof data.event.id !== "string") {
        // A 200 without the created event proves nothing — and the
        // operation id stays, so pressing Create again replays the
        // same occasion if the server did create it, never a twin.
        setError({
          title: dict.errorTitle,
          reason: dict.errorWhy,
          action: dict.errorNext,
        });
        return;
      }
      createOperationId.current = null;
      // Do NOT navigate away yet: the host link is shown here, at the
      // top (v2.4, item 3), and it also lives in the Host access
      // panel on the dashboard (v2.5, A15 — no longer "shown once").
      // The host saves it, then presses Continue to open the dashboard.
      setCreated({
        eventId: data.event.id,
        eventName: name.trim(),
        hostLink: data.hostLink,
        hostSecret: data.hostSecret,
        recoveryCode: data.recoveryCode ?? "",
        // P1-8 (Wave 5): the route returns `warning` only when a
        // signed-in account's claim failed. The server string is
        // English-only, so the panel renders the localized dict
        // string instead — only its PRESENCE is read here.
        claimFailed: Boolean(data.warning),
      });
      // Scroll TWICE (v2.6 UI, hardened v2.23): once here, in this
      // tick, before React commits — scrolling before the commit
      // keeps scroll anchoring from restoring the form's scroll
      // position during the commit; and once in the layout effect
      // below, after the commit, so the host-link card lands at the
      // top of the viewport whatever the browser did in between.
      // WHY THE OVERRIDE: the page sets scroll-behavior: smooth, so
      // a plain scrollTo(0) ANIMATES — and behavior: "instant" is
      // not honoured by every Chromium (the harness measured the
      // card at y=-152.5 even with the double scroll: the commit
      // landed mid-animation, the browser clamped the in-flight
      // scroll to the new page's max, and the measurement raced
      // the animation). Setting the root's inline scroll-behavior
      // to "auto" beats the stylesheet in EVERY browser, so the
      // scroll below is instant by construction, not by option.
      // The layout effect restores the inline style after paint,
      // so later user scrolling stays smooth.
      document.documentElement.style.scrollBehavior = "auto";
      window.scrollTo(0, 0);
    } catch {
      setError({
        title: dict.errorTitle,
        reason: dict.errorWhy,
        action: dict.errorNext,
      });
    } finally {
      setSaving(false);
    }
  }

  return { create };
}
