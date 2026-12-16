"use client";

/**
 * Door setup checklist (v2.8 Wave 2, product-design §d.3) — the host's
 * night-of discipline, on the dashboard near HostAccessPanel.
 *
 * 1. Create the door link in Settings and send it to the team.
 * 2. Open that link on the door phone and test one scan.
 * 3. Optional: set a door PIN and tell the team.
 *
 * Ready-A stranger rehearsal: this checklist used to share the
 * bare door link (copy/QR/WhatsApp) and send the host
 * to test it — but since Security A that link alone opens
 * nothing, so following the checklist exactly stranded the door
 * team on the locked gate. The credential link is created in
 * Settings (shown once, rotation kills the old one); the
 * checklist now teaches that one path and shares nothing bare.
 *
 * Shows the current state — PIN set or not — from event data
 * (doorPinSet only, never the value). The mounting engineer owns
 * Dashboard.tsx; this component is mounted, not mounted by itself.
 */
import { useLang } from "@/components/LanguageProvider";
import type { Event, VenueTheme } from "@/lib/types";

export default function DoorSetupChecklist({
  event,
  theme,
  simpleConfirmation = false,
}: {
  event: Event;
  theme: VenueTheme;
  /** Confirmation-only shape (wedding/birthday…): guests have
   * nothing to show, so no PIN/door-team checklist is forced —
   * a calm note + the Settings opt-in instead. */
  simpleConfirmation?: boolean;
}) {
  const { dict } = useLang();
  if (simpleConfirmation) {
    return (
      <section className="card-admin p-4" aria-label={dict.doorSimpleTitle}>
        <h2 className="font-serif text-xl font-semibold">{dict.doorSimpleTitle}</h2>
        <p className="mt-1 text-sm leading-relaxed">{dict.doorSimpleWhat}</p>
        <a
          href={`/events/${event.id}/settings`}
          className="mt-3 inline-block text-sm font-semibold underline"
          style={{ color: "var(--chrome-accent-strong)" }}
        >
          {dict.doorSimpleSettingsLink}
        </a>
      </section>
    );
  }
  // PIN set or not — a boolean only. The PIN value itself is never
  // read, rendered, or passed anywhere from here. (Dashboard events
  // arrive as a full Event with doorPin, or as a public event with
  // doorPinSet — accept either shape.)
  const pinSet =
    (event as unknown as { doorPinSet?: boolean }).doorPinSet ??
    event.doorPin !== null;
  const settingsHref = `/events/${event.id}/settings#settings-door-link`;

  const steps: { done: boolean; text: string; href?: string; linkText?: string }[] = [
    {
      done: false,
      text: dict.doorSetupStep1,
      href: settingsHref,
      linkText: dict.doorSetupSettingsLink,
    },
    { done: false, text: dict.doorSetupStep2 },
    { done: pinSet, text: dict.doorSetupStep3 },
  ];

  return (
    <section
      className="card-admin p-4"
      aria-label={dict.doorSetupTitle}
    >
      <h2 className="font-serif text-xl font-semibold">{dict.doorSetupTitle}</h2>
      <p className="mt-1 text-sm font-semibold">
        {pinSet ? dict.doorSetupPinSet : dict.doorSetupPinNotSet}
      </p>
      <ol className="mt-3 space-y-2 text-sm">
        {steps.map((step, i) => (
          <li key={i} className="flex gap-2">
            <span
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold"
              style={{
                borderColor: `${theme.gold}88`,
                color: step.done ? "var(--ink-on-gold)" : "var(--chrome-accent-strong)",
                background: step.done ? theme.gold : "transparent",
              }}
              aria-hidden="true"
            >
              {step.done ? "✓" : String(i + 1)}
            </span>
            <span>
              {step.text}
              {step.href && step.linkText && (
                <a
                  href={step.href}
                  className="ms-2 font-semibold underline"
                  style={{ color: "var(--chrome-accent-strong)" }}
                >
                  {step.linkText}
                </a>
              )}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs leading-relaxed" style={{ color: "var(--chrome-ink-2)" }}>{dict.doorLinkHint}</p>
    </section>
  );
}
