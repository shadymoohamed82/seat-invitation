"use client";

/**
 * Door setup checklist (v2.8 Wave 2, product-design §d.3) — the host's
 * night-of discipline, on the dashboard near HostAccessPanel.
 *
 * 1. Set a door PIN (link to the Settings door PIN section).
 * 2. Open /door on the door phone and test one scan.
 * 3. Tell the door team the PIN.
 *
 * Shows the current state — PIN set or not — from event data
 * (doorPinSet only, never the value). The mounting engineer owns
 * Dashboard.tsx; this component is mounted, not mounted by itself.
 */
import { useLang } from "@/components/LanguageProvider";
import ShareLinkSheet from "./ShareLinkSheet";
import { buildShareLink } from "@/lib/shared/share-link";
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
  const settingsHref = `/events/${event.id}/settings`;
  const doorHref = `/door?event=${encodeURIComponent(event.id)}`;
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const doorLink = buildShareLink("door", origin, { eventId: event.id });
  const doorWhatsApp = `https://wa.me/?text=${encodeURIComponent(
    dict.shareDoorMessage.replace("{event}", event.name).replace("{link}", doorLink),
  )}`;

  const steps: { done: boolean; text: string; href?: string; linkText?: string }[] = [
    {
      done: pinSet,
      text: dict.doorSetupStep1,
      href: settingsHref,
      linkText: dict.doorSetupSettingsLink,
    },
    {
      done: false,
      text: dict.doorSetupStep2,
      href: doorHref,
      linkText: dict.doorSetupOpenDoor,
    },
    { done: false, text: dict.doorSetupStep3 },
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
                color: step.done ? "#2a1d13" : "var(--chrome-accent-strong)",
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
      {/* R2-6: the door link in the one share vocabulary — copy,
          QR for the door phone, WhatsApp to the door team. The
          PIN itself is never in the link or the message. */}
      <div className="mt-4">
        <ShareLinkSheet role="door" url={doorLink} theme={theme} whatsappHref={doorWhatsApp} />
      </div>
    </section>
  );
}
