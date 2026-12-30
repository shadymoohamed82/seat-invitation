"use client";

/**
 * New event — pick a venue, name the event, set the date.
 * The venue card shows the venue's LAYOUT (a miniature twin map
 * from the same data the booking engine uses), never a photo:
 * the organizer determines what his venue looks like. One photo
 * is OPTIONAL (resized on-device, next/image); no photo still
 * works — the layout is the venue.
 * Custom venue (v2.3): "My own hall" — describe it (Step 2a,
 * parser fills the form), check the generated map beside the
 * photo (2b), correct by tap, pick a look (Step 3), create.
 * The custom venue is created WITH the event (one POST), so
 * abandoning at 2b creates nothing. Custom halls from earlier
 * events are hidden from the picker (v2.4), reachable only
 * through Duplicate.
 * Wave 6 P2 split: this file owns ONLY composition. State and
 * actions live in new-event/useNewEventForm.ts, derivations in
 * lib/shared/new-event-presets.ts + new-event-derived.ts, each
 * step in its own new-event/ file. No behaviour change here.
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
import OrganizerShell from "@/components/organizer/OrganizerShell";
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
  /** Persona door this arrival came through; null = all view. */
  persona?: string | null;
  focusStarterKey?: string | null;
  venues: Venue[];
  /** Layout preview per venue; custom venues draw their stored map. */
  layouts: Record<string, TableWithSeats[]>;
  signedIn: boolean;
  /** Organizer's saved defaults, resolved server-side by
   * /events/new as the form's initial state. Absent = none. */
  defaults?: OrganizerEventDefaults;
  /** Public demo dashboard/duplicate URLs (server-resolved) for
   * the anonymous DemoStartCard; absent = no card, and signed-in
   * hosts never see it. */
  demoHref?: string;
  demoDuplicateHref?: string;
  /** Publish entry on the created panel, funnel flag on only. */
  publishFunnelEnabled?: boolean;
}) {
  const form = useNewEventForm(venues, defaults);
  const { dict, step, stepTitle, stepEyebrow, customActive, created, noHall } = form;

  // After creation the page IS the success panel — host link at
  // the TOP, no phone scroll (it also lives in Host access).
  if (created) {
    return (<OrganizerShell footerBrand={dict.brand} footerTagline={dict.tagline}><CreatedPanel form={form} publishFunnelEnabled={publishFunnelEnabled} /></OrganizerShell>);
  }

  return (
    <OrganizerShell footerBrand={dict.brand} footerTagline={dict.tagline}><main className="rise mx-auto max-w-3xl px-4 ai-icon-safe-area pt-8">
      <HostHeader eyebrow={stepEyebrow} title={stepTitle} subline={dict.venueNote} />

      <ExitCreation dict={dict} signedIn={signedIn} draftRestored={form.draftRestored} onDiscardDraft={form.discardDraft} />

      {/* Visual stepper — own file (composer line cap). */}
      <CreationStepper step={step} stepTitle={stepTitle} dict={dict} customActive={customActive} eventType={form.eventType} />

      {/* Template library: start from a saved setup (one-time
          copy); the host still edits everything. */}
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

      {/* Optional venue photo (built-in flow only; custom flow
          carries it in Step 2a, no-hall has nothing to attach). */}
      {!customActive && !noHall && <VenuePhotoSection form={form} />}

      <EventDetails form={form} />
    </main></OrganizerShell>
  );
}
