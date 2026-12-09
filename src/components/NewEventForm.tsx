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
 * derivations in new-event/newEventDerived.ts, and each step in its
 * own file under new-event/ (StepShape, StepDescribe, StepReview,
 * StepLook, VenuePhotoSection, EventDetails, CreatedPanel,
 * formFields). No copy, class, endpoint, or behaviour change.
 */
import { LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle } from "@/components/ui";
import type { TableWithSeats, Venue } from "@/lib/types";
import CreatedPanel from "./new-event/CreatedPanel";
import DemoStartCard from "./new-event/DemoStartCard";
import EventDetails from "./new-event/EventDetails";
import StepDescribe from "./new-event/StepDescribe";
import StepLook from "./new-event/StepLook";
import StepReview from "./new-event/StepReview";
import StepShape from "./new-event/StepShape";
import TemplatePicker from "./TemplatePicker";
import { useNewEventForm } from "./new-event/useNewEventForm";
import type { OrganizerEventDefaults } from "./new-event/newEventDerived";
import VenuePhotoSection from "./new-event/VenuePhotoSection";

export default function NewEventForm({
  venues,
  layouts,
  signedIn,
  defaults,
  demoHref,
  demoDuplicateHref,
}: {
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
    return <CreatedPanel form={form} />;
  }

  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow" style={{ color: "#C9A227" }}>
            {stepEyebrow}
          </p>
          <h1 className="font-serif mt-2 text-4xl font-semibold">
            {stepTitle}
          </h1>
          <p className="mt-2 text-sm opacity-70">{dict.venueNote}</p>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>

      {/* Template library (Variant 2): start from a saved setup —
          the hall, meals and settings fill in (one-time copy, see
          templateSnapshotFill); the host still edits everything. */}
      <TemplatePicker
        onSelect={form.applyTemplate}
        selectedId={form.templateId}
        onClear={form.clearTemplate}
        signedIn={signedIn}
      />

      {!signedIn && demoHref && demoDuplicateHref && (
        <DemoStartCard demoHref={demoHref} demoDuplicateHref={demoDuplicateHref} dict={dict} />
      )}

      {step === 1 ? (
        <StepShape form={form} layouts={layouts} />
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
