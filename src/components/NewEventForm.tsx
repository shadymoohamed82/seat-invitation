"use client";

/**
 * New event — pick a venue, name the event, set the date.
 *
 * The venue card shows the venue's LAYOUT (a miniature twin map drawn
 * from the same layout data the booking engine uses) — the host sees
 * what he is choosing: tables, stage, dance floor, entrance. There is
 * deliberately no venue photo here: the organizer determines what his
 * venue looks like, and the build follows his request.
 *
 * A photo is OPTIONAL: the organizer can add one photo of his venue
 * (resized on his device before upload, served via next/image). When a
 * venue has no photo, everything still works — the layout is the venue.
 *
 * Custom venue (v2.3): Step 1 gains a third card, "My own hall".
 * The host describes the place in his own words (Step 2a) — the
 * parser fills a structured form — checks the generated map side by
 * side with the photo (Step 2b), corrects small things with tap
 * controls, then picks a look (Step 3) and creates the event. The
 * custom venue is created WITH the event (one POST) — a host who
 * abandons the flow at 2b has created nothing. Custom halls from
 * earlier events are NOT listed here (v2.4, item 4): they are hidden
 * from the picker and reachable only through Duplicate, until host
 * accounts exist.
 *
 * Wave 6 P2 split: this file owns ONLY composition. All state and
 * actions live in new-event/useNewEventForm.ts, the pure
 * derivations in lib/shared/new-event-presets.ts + new-event-derived.ts, and each step in its
 * own file under new-event/ (StepShape, StepDescribe, StepReview,
 * StepLook, VenuePhotoSection, EventDetails, CreatedPanel,
 * CreationStepper, formFields). No copy, class, endpoint, or behaviour change.
 */
import type { TableWithSeats, Venue } from "@/lib/types";
import CreatedPanel from "./new-event/CreatedPanel";
import CreationStepper from "./new-event/CreationStepper";
import DemoStartCard from "./new-event/DemoStartCard";
import ExitCreation from "./new-event/ExitCreation";
import EventDetails from "./new-event/EventDetails";
import StepDescribe from "./new-event/StepDescribe";
import StepLook from "./new-event/StepLook";
import StepReview from "./new-event/StepReview";
import StepShape from "./new-event/StepShape";
import TemplatePicker from "./TemplatePicker";
import { useNewEventForm } from "./new-event/useNewEventForm";
import type { OrganizerEventDefaults } from "@/lib/shared/new-event-presets";
import HostHeader from "@/components/HostHeader";
import VenuePhotoSection from "./new-event/VenuePhotoSection";

export default function NewEventForm({
  venues,
  layouts,
  signedIn,
  defaults,
  demoHref,
  demoDuplicateHref,
  persona, focusStarterKey, publishFunnelEnabled = false,
}: {
  /** Declutter: the persona door this arrival came through, if
   * any — focus survives the tap; null = deliberate all view. */
  persona?: string | null;
  focusStarterKey?: string | null;
  venues: Venue[];
  /** One layout preview per venue — the venue changes the SHAPE, so
   * each card shows its own map (v1.2). Custom venues draw their
   * stored generated map (v2.3). */
  layouts: Record<string, TableWithSeats[]>;
  signedIn: boolean;
  /** Step 2 (integration round): the signed-in organizer's saved
   * defaults, resolved server-side by /events/new — the form's
   * initial state (useNewEventForm). Absent = no defaults, today's
   * behaviour exactly. */
  defaults?: OrganizerEventDefaults;
  /**
   * Step 5 (integration round, D4): the public demo's dashboard
   * and duplicate URLs, resolved server-side by /events/new.
   * They feed the anonymous "see a finished dinner first" card
   * (DemoStartCard); absent = no card. Signed-in hosts never
   * see the card — they already know the product.
   */
  demoHref?: string;
  demoDuplicateHref?: string;
  /** Publish entry on the created panel, funnel flag on only. */
  publishFunnelEnabled?: boolean;
}) {
  const form = useNewEventForm(venues, defaults);
  const { dict, step, stepTitle, stepEyebrow, customActive, created, noHall } = form;

  // v2.4 (item 3): after creation the page IS the success panel —
  // the host link sits at the TOP, visible without scrolling on a
  // phone. It used to render at the bottom of the long form, below
  // the fold, where Shady lost it. (v2.5, A15: the link also lives
  // in the Host access panel on the dashboard — it is retrievable,
  // not "shown once".)
  if (created) {
    return <CreatedPanel form={form} publishFunnelEnabled={publishFunnelEnabled} />;
  }

  return (
    <main className="rise mx-auto max-w-3xl px-4 ai-icon-safe-area pt-8">
      <HostHeader eyebrow={stepEyebrow} title={stepTitle} subline={dict.venueNote} />

      <ExitCreation dict={dict} signedIn={signedIn} draftRestored={form.draftRestored} onDiscardDraft={form.discardDraft} />

      {/* Visual stepper — own file (composer line cap). */}
      <CreationStepper step={step} stepTitle={stepTitle} dict={dict} customActive={customActive} eventType={form.eventType} />

      {/* Template library (Variant 2): start from a saved setup —
          the hall, meals and settings fill in (one-time copy, see
          templateSnapshotFill); the host still edits everything. */}
      <TemplatePicker
        focusStarterKey={focusStarterKey ?? null}
        onSelect={form.applyTemplate}
        selectedId={form.templateId}
        onClear={form.clearTemplate}
        signedIn={signedIn}
        layouts={layouts}
        venues={venues}
      />

      {!persona && !signedIn && demoHref && demoDuplicateHref && (
        <DemoStartCard demoHref={demoHref} demoDuplicateHref={demoDuplicateHref} dict={dict} />
      )}

      {step === 1 ? (
        <StepShape form={form} layouts={layouts} focused={!!persona} />
      ) : step === "describe" ? (
        <StepDescribe form={form} />
      ) : step === "review" ? (
        <StepReview form={form} />
      ) : (
        <StepLook form={form} layouts={layouts} />
      )}

      {/* Optional venue photo — organizer-provided only. Built-in flow:
          uploads to the selected venue. Custom flow: the photo lives in
          Step 2a instead, so this section hides; no-hall events (M2) have no venue to attach a photo to. */}
      {!customActive && !noHall && <VenuePhotoSection form={form} />}

      <EventDetails form={form} />
    </main>
  );
}
