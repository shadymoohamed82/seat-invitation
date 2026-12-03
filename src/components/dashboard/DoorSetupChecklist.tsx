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
import type { Event, VenueTheme } from "@/lib/types";

export default function DoorSetupChecklist({
  event,
  theme,
}: {
  event: Event;
  theme: VenueTheme;
}) {
  const { dict } = useLang();
  // PIN set or not — a boolean only. The PIN value itself is never
  // read, rendered, or passed anywhere from here. (Dashboard events
  // arrive as a full Event with doorPin, or as a public event with
  // doorPinSet — accept either shape.)
  const pinSet =
    (event as unknown as { doorPinSet?: boolean }).doorPinSet ??
    event.doorPin !== null;
  const settingsHref = `/events/${event.id}/settings`;
  const doorHref = `/door?event=${encodeURIComponent(event.id)}`;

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
      className="rounded-2xl border p-4"
      style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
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
                color: step.done ? "#fff" : theme.gold,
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
                  style={{ color: theme.goldDeep }}
                >
                  {step.linkText}
                </a>
              )}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
