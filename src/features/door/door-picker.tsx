"use client";
/** Bare /door event picker — asks which event this door is for, so a
 * wrong bookmark can never scan guests into the wrong night. Moved
 * verbatim from DoorView.tsx (row 6). */
import { useCallback, useEffect, useRef, useState } from "react";
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle, SansDigits } from "@/components/ui";
import { DelayedLoading, SkeletonRows } from "@/components/shared/loading";
import { formatEventDate, formatGuestCount } from "@/lib/i18n-client";
import { parseDoorLinkInputTarget } from "@/lib/shared/door-route";
import identity from "@/components/identity33/identity.module.css";

interface DoorEventChoice {
  id: string;
  name: string;
  date: string;
  doorPinSet: boolean;
  guestCount: number;
  mine: boolean;
}

/** The real /api/checkin/events entry shape. A 200 off this shape is
 * a load failure, never an empty list: reading it as "no events"
 * sent a signed-in host to the sign-in prompt on their own door. */
function isDoorEventChoice(value: unknown): value is DoorEventChoice {
  if (!value || typeof value !== "object") return false;
  const ev = value as Record<string, unknown>;
  return (
    typeof ev.id === "string" && ev.id.length > 0 &&
    typeof ev.name === "string" && ev.name.length > 0 &&
    typeof ev.date === "string" && !Number.isNaN(Date.parse(ev.date)) &&
    typeof ev.doorPinSet === "boolean" &&
    typeof ev.guestCount === "number" &&
    Number.isFinite(ev.guestCount) && ev.guestCount >= 0 &&
    typeof ev.mine === "boolean"
  );
}

export function DoorEventPicker() {
const { dict, lang } = useLang();
const [events, setEvents] = useState<DoorEventChoice[]>([]);
const [eventsLoading, setEventsLoading] = useState(true);
const [eventsError, setEventsError] = useState(false);
const [linkInput, setLinkInput] = useState("");
const [linkInvalid, setLinkInvalid] = useState(false);

const loadSeq = useRef(0);
const loadEvents = useCallback(async () => {
  const seq = ++loadSeq.current;
  setEventsLoading(true);
  setEventsError(false);
  try {
    const res = await fetch("/api/checkin/events", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: unknown = await res.json();
    const list = (data as { events?: unknown } | null)?.events;
    // Malformed 200 = named failure + retry below, never the
    // empty/sign-in state. Only the real shape reads as a list.
    if (!Array.isArray(list) || !list.every(isDoorEventChoice)) {
      throw new Error("Malformed checkin events");
    }
    if (seq !== loadSeq.current) return;
    // Only the signed-in host's own events are offered. The demo
    // rides the scoped list for other surfaces; the bare door
    // never lists it and never auto-selects anything.
    setEvents(list.filter((ev) => ev.mine === true));
  } catch {
    if (seq === loadSeq.current) setEventsError(true);
  } finally {
    if (seq === loadSeq.current) setEventsLoading(false);
  }
}, []);

useEffect(() => {
  void loadEvents();
  return () => {
    loadSeq.current += 1;
  };
}, [loadEvents]);

function openPastedLink() {
  // Ready-A: keep the #door= credential fragment — navigating
  // bare threw away the very thing that opens this door.
  const target = parseDoorLinkInputTarget(linkInput);
  if (!target) {
    setLinkInvalid(true);
    return;
  }
  window.location.assign(target.href);
}

return (
  <main className={`mx-auto max-w-xl px-4 pb-16 pt-8 ${identity.scope}`}>
    <header className="flex items-start justify-between gap-4">
      <div>
        <p className="eyebrow eyebrow-gold">
          {dict.doorTitle}
        </p>
        <h1 className="mt-2 break-words text-4xl font-extrabold tracking-tight [overflow-wrap:anywhere]">
          {dict.doorCheckIn}
        </h1>
      </div>
      <div className="flex items-center gap-2">
        <ThemeToggle />
        <LanguageToggle />
      </div>
    </header>
    <section
      className="mt-4 rounded-2xl border bg-[color-mix(in_srgb,var(--chrome-surface)_60%,transparent)] p-4"
      style={{ borderColor: "var(--chrome-line)" }}
      aria-label={dict.checkinPickEvent}
    >
      <h2 className="text-xl font-extrabold tracking-tight">
        {dict.checkinPickEvent}
      </h2>
      <p className="mt-1 text-sm chrome-ink-2">{dict.doorBareWhy}</p>
      <label className="mt-4 block">
        <span className="text-sm font-semibold">
          {dict.doorBareLinkLabel}
        </span>
        <input
          value={linkInput}
          onChange={(e) => {
            setLinkInput(e.target.value);
            setLinkInvalid(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") openPastedLink();
          }}
          dir="ltr"
          autoComplete="off"
          aria-invalid={linkInvalid || undefined}
          aria-describedby={linkInvalid ? "door-bare-invalid" : undefined}
          className="mt-2 w-full rounded-xl border bg-[var(--chrome-surface)] px-4 py-3 text-base"
          style={{ borderColor: "var(--chrome-line-strong)" }}
        />
      </label>
      {linkInvalid && (
        <p id="door-bare-invalid" className="mt-2 text-sm font-semibold" role="alert" style={{ color: "var(--chrome-danger)" }}>
          {dict.doorBareInvalid}
        </p>
      )}
      <button
        type="button"
        onClick={openPastedLink}
        disabled={!linkInput.trim()}
        className="btn-gold mt-3 min-h-12 w-full rounded-full px-6 py-3.5 text-sm font-bold disabled:opacity-50"
      >
        {dict.doorBareOpen}
      </button>
      {eventsLoading && (
        <DelayedLoading>
          <SkeletonRows rows={3} label={dict.doorLoadingGuests} className="mt-4" />
        </DelayedLoading>
      )}
      {eventsError && (
        <div className="mt-4">
          <p className="text-sm font-semibold" style={{ color: "var(--chrome-danger)" }} role="alert">
            {dict.checkinEventsFailed}
          </p>
          <button
            type="button"
            onClick={() => void loadEvents()}
            className="pill-action mt-2 min-h-11 rounded-full border px-4 py-2 text-sm font-bold"
            style={{ borderColor: "var(--chrome-line-strong)" }}
          >
            {dict.tryAgain}
          </button>
        </div>
      )}
      {!eventsLoading && !eventsError && events.length > 0 && (
        <>
          <h3 className="mt-5 text-lg font-extrabold tracking-tight">
            {dict.doorBareOwnEvents}
          </h3>
          <p className="mt-1 text-sm chrome-ink-2">{dict.doorBareOwnEventsWhat}</p>
          <ul className="mt-2 space-y-2">
            {events.map((ev) => (
              <li key={ev.id}>
                <a
                  href={`/events/${encodeURIComponent(ev.id)}/settings#settings-door-link`}
                  className="block w-full rounded-2xl border bg-[var(--chrome-surface)] p-4 shadow-sm"
                  style={{ borderColor: "var(--chrome-line-strong)" }}
                >
                  <span className="block break-words text-lg font-extrabold tracking-tight [overflow-wrap:anywhere]">
                    <SansDigits text={ev.name} />
                  </span>
                  <span className="mt-1 block text-sm chrome-ink-2">
                    <bdi>{formatEventDate(new Date(ev.date), lang)}</bdi>
                    {" · "}
                    {formatGuestCount(ev.guestCount, lang)}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      {!eventsLoading && !eventsError && events.length === 0 && (
        <p className="mt-4 text-sm">
          <a href="/home" className="inline-flex min-h-11 items-center font-semibold underline">
            {dict.doorBareSignIn}
          </a>
        </p>
      )}
    </section>
    {/* P1-F: no edition mark — the door is a scoped operational
        tool, marketing chrome does not ride it. */}
    <p className="mt-8 text-center text-sm chrome-ink-2">
      {dict.doorNoManage}
    </p>
    {/* R2-6: a guest at the door who lost their link recovers it
        with this event's phone context — quiet, below the work. */}
    <p className="mt-2 text-center text-sm">
      <a href="/invite/recover" className="inline-flex min-h-11 items-center font-semibold underline">
        {dict.landingLostLink}
      </a>
    </p>
  </main>
);
}
