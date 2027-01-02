"use client";

/**
 * Live sample preview — each occasion in its OWN world (ceremony
 * slice B, Shady 2026-12-15). The invitation step is a rich guest
 * sample, not an empty card: photo hero from the occasion's own
 * imagery, names as the one distinct element, date, countdown
 * (baby: date clarity only; katb-kitab: quiet days), programme,
 * location with a map action, a human note (dress/scope), then
 * the reply as the one next step. No internal badges ever reach
 * this surface ("No hall · General link · Confirmation only ·
 * no QR" are gone — human occasion language or nothing).
 *
 * Pure in-memory preview: nothing fetched/posted/saved, the demo
 * is untouched, the sample badge rides every step, entry card
 * carries no real code. The wedding design catalogue stays on
 * the wedding sample only (choice diet — henna/graduation were
 * buried under wedding designs before).
 *
 * Wedding is the exception that proves the sample honest: its
 * invitation step IS the real guest ceremony (WeddingSample-
 * Ceremony — seal tap, countdown, programme, location), framed
 * in the wedding world's ground/motif, and the reply step stays
 * shut until the seal is tapped, exactly as on a guest's link.
 * The design picked below rethemes that ceremony. Other
 * occasions keep their world invitation card above; the reply
 * and confirmation steps are shared, world-styled.
 */
import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import { useLang } from "@/components/LanguageProvider";
import { formatPartyEcho } from "@/lib/i18n-client";
import type { SampleDef, SampleStep } from "@/lib/shared/template-sample";
import { worldEntry } from "@/lib/shared/world-entry";
import type { Dict } from "@/lib/i18n-core";
import dynamic from "next/dynamic";
import { DelayedLoading, Skeleton } from "@/components/shared/loading";
import identity from "@/components/identity33/identity.module.css";
// Lazy: the occasion ceremony (motifs/sections/motion) must not
// ride the sample route's first load for every persona.
// ssr:false is load-bearing for the CSP (ci318-b): with SSR on,
// next/dynamic server-renders <link rel="preload" as="script">
// for these chunks WITHOUT the per-request nonce (Next's
// PreloadChunks calls ReactDOM.preload with no nonce option), so
// script-src 'nonce-…' 'strict-dynamic' refuses our own chunks
// in the console on every sample screen. Client-only loading
// emits no such preload; webpack inserts the chunk script from
// an already-trusted script, which strict-dynamic allows. The
// arch skeleton holds the sealed card's shape while it loads —
// the same pattern as InviteScreen's HallInviteMoment. The real
// guest ceremony stays statically imported and server-rendered;
// only this interactive sample preview is client-loaded.
// Product41 Lane B: the sealed object paints its shape on the
// FIRST frame — no delayed blank (the old DelayedLoading tier
// rendered nothing for 200ms+, then a small arch floating in a
// void; on a slow phone that read as a broken blank page). The
// skeleton is the sealed invitation's silhouette at full first
// screen: cover, seal, names, date, tap pill, space reserved so
// the real ceremony lands without a jump.
const CeremonyLoading = () => (
  <div aria-hidden aria-busy="true" data-ceremony-skeleton
    className="mx-auto flex w-full max-w-[30rem] flex-col items-center overflow-hidden rounded-t-[999px] rounded-b-[24px] border px-6 pb-8 pt-10"
    style={{ minHeight: "calc(100dvh - var(--guest-top, 3.5rem))",
      borderColor: "var(--chrome-line, rgba(120,100,60,.35))",
      background: "var(--chrome-surface, #f7f1e3)" }}>
    <Skeleton className="h-36 w-36 rounded-full" />
    <Skeleton className="-mt-8 h-[4.5rem] w-[4.5rem] rounded-full" />
    <Skeleton className="mt-8 h-3 w-44 rounded-full" />
    <Skeleton className="mt-5 h-14 w-72 max-w-full rounded-2xl" />
    <Skeleton className="mt-4 h-14 w-56 max-w-full rounded-2xl" />
    <Skeleton className="mt-6 h-4 w-52 rounded-full" />
    <Skeleton className="mt-auto h-14 w-full rounded-full" />
  </div>
);
const OccasionSampleCeremony = dynamic(
  () => import("@/components/invite/OccasionSampleCeremony"),
  { ssr: false, loading: CeremonyLoading },
);
const WeddingSampleCeremony = dynamic(
  () => import("@/components/invite/WeddingSampleCeremony"),
  { ssr: false, loading: CeremonyLoading },
);
import { isOccasionCeremony } from "@/components/invite/occasion-ceremony-logic";
import {
  designThemeFor,
  resolveWeddingDesign,
  type WeddingDesignId,
} from "@/lib/shared/wedding-design";
import { DEFAULT_EVENT_THEME, toDarkTheme } from "@/lib/types";
import { occasionDefaults } from "@/lib/shared/occasion-defaults";
import { occasionWorld, rollingWorldSampleAt, worldCountdownTarget, worldVars, type OccasionWorld } from "@/lib/shared/occasion-worlds";
import type { Event } from "@/lib/types";
// Professional samples depict through the REAL published
// masthead (Coherence36 root: sample = published dinner /
// conference form), lazy like the ceremonies above.
const InvitationMasthead = dynamic(
  () => import("@/components/invite/InvitationMasthead"),
  { ssr: false, loading: CeremonyLoading },
);

const STEP_LABEL = {
  invitation: "samplePreviewStepInvitation",
  rsvp: "samplePreviewStepRsvp",
  seat: "samplePreviewStepSeat",
  meal: "samplePreviewStepMeal",
  "entry-card": "samplePreviewStepCard",
  confirmation: "samplePreviewStepConfirmation",
} as const;

// The seat step is the REAL hall twin (commercial coherence: the
// sample must not be a second, lesser product). Same SeatMap, same
// demo layout, same 3D tap a guest gets — lazy like the ceremony
// above so the sample's first load never carries the map chunk.
// CI513 bundle: the wedding design catalogue renders only on the
// wedding sample — every other occasion's first load must not carry
// it. Lazy like the ceremony/seat steps above (ssr:false, same CSP
// reason); the skeleton holds its place under the catalogue title.
const WeddingDesignPicker = dynamic(
  () => import("@/components/design/WeddingDesignPicker"),
  {
    ssr: false,
    loading: () => (
      <DelayedLoading>
        <div aria-hidden>
          <Skeleton className="h-40 w-full rounded-2xl" />
        </div>
      </DelayedLoading>
    ),
  },
);

const SampleTicket = dynamic(
  () => import("@/components/invite/SampleTicket"),
  { ssr: false, loading: CeremonyLoading },
);

const SampleSeatStep = dynamic(
  () => import("@/components/templates/SampleSeatStep"),
  { ssr: false, loading: CeremonyLoading },
);


function Countdown({ world }: { world: OccasionWorld }) {
  const { dict } = useLang();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const target = worldCountdownTarget(world, now);
  if (target === null) return null;
  const left = Math.max(0, target - now);
  const d = Math.floor(left / 86_400_000);
  const h = Math.floor((left % 86_400_000) / 3_600_000);
  const m = Math.floor((left % 3_600_000) / 60_000);
  const cells: [number, string][] = world.countdownQuiet
    ? [[d, dict.filmCountdownDays]]
    : [[d, dict.filmCountdownDays], [h, dict.filmCountdownHours], [m, dict.filmCountdownMinutes]];
  return (
    <div className="mt-7">
      <p className="world-eyebrow">{dict.worldCountdownTitle}</p>
      <div className="world-count mt-3" dir="ltr">
        {cells.map(([n, label]) => (
          <span key={label}><b>{n}</b><span>{label}</span></span>
        ))}
      </div>
    </div>
  );
}

export default function SamplePreview({
  def,
  steps,
  meals,
  startHref,
  startLabelKey = "samplePreviewStartReal",
  initialDesignId = null,
}: {
  def: SampleDef;
  steps: SampleStep[];
  meals: string[];
  startHref: string;
  /** The world's own next-step label (halls: open my halls). */
  startLabelKey?: keyof Dict;
  /** Link-preselected look (?design=); null = occasion suggestion. */
  initialDesignId?: WeddingDesignId | null;
}) {
  const { dict, lang } = useLang();
  // Dark truth is the html.dark class the theme provider sets
  // before paint; read it mounted + observed (this page chunk
  // must not depend on a second next-themes context copy).
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const read = () =>
      setDark(document.documentElement.classList.contains("dark"));
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, {
      attributes: true, attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);
  const [at, setAt] = useState(0);
  // No preselected answer — same rule as the real guest RSVP:
  // the sample must not teach a reply the guest never chose.
  const [attending, setAttending] = useState<boolean | null>(null);
  const [party, setParty] = useState(2);
  const [seat, setSeat] = useState<string | null>(null);
  const [seatLabel, setSeatLabel] = useState<string | null>(null);
  const [meal, setMeal] = useState<string | null>(null);
  // Wedding only: the reply opens after the seal tap, as for a guest.
  const [ceremonyOpened, setCeremonyOpened] = useState(false);
  const entry = worldEntry(def.key);
  const occasion = occasionDefaults(def.key);
  const world = occasionWorld(def.key);
  const [designId, setDesignId] = useState<WeddingDesignId>(
    initialDesignId ?? occasion?.designId ?? "arch-ivory",
  );
  const design = resolveWeddingDesign(designId);
  const step = steps[at];
  const last = at === steps.length - 1;
  const canNext =
    step === "rsvp" ? attending !== null
    : step === "seat" ? seat !== null
    : step === "meal" ? meal !== null
    : step === "invitation" && (def.key === "wedding" || isOccasionCeremony(def.key)) ? ceremonyOpened
    : true;
  const name = dict[def.nameKey];

  function restart() {
    setAt(0); setAttending(null); setParty(2); setSeat(null); setSeatLabel(null); setMeal(null);
    setCeremonyOpened(false);
  }

  // Leaving the invitation unmounts the ceremony; coming back it
  // stands sealed again, so the gate must shut with it.
  function goTo(next: number) {
    if (step === "invitation" && next !== at) setCeremonyOpened(false);
    setAt(next);
  }

  // Invite35 union: the wedding frame ground follows the same
  // dark derivation the ceremony inside it renders with —
  // a light frame under a dark-derived ceremony left the
  // closing words pale on cream.
  const weddingTheme = designThemeFor(
    designId,
    dark
      ? toDarkTheme(DEFAULT_EVENT_THEME)
      : DEFAULT_EVENT_THEME,
  );
  const worldStyle: CSSProperties | undefined = world
    ? def.key === "wedding"
      ? { ...worldVars(world), "--w-ground": weddingTheme.bg, "--w-ink": weddingTheme.ink, "--w-muted": weddingTheme.muted, "--w-accent": weddingTheme.goldDeep } as CSSProperties
      : worldVars(world) as CSSProperties
    : undefined;

  // Reply/meal/confirmation steps stay INSIDE the world material
  // (Product41): the guest never falls out of the invitation into
  // platform chrome mid-reply. Same palette vars as the art.
  const worldStepStyle: CSSProperties | undefined = world
    ? { ...worldStyle, background: "var(--w-ground)", color: "var(--w-ink)",
        border: "1px solid color-mix(in srgb, var(--w-accent) 38%, transparent)",
        borderRadius: def.key === "graduation" ? 8 : def.key === "birthday" ? 18 : 24,
        boxShadow: "0 24px 48px -28px rgba(40,24,32,.5)" }
    : undefined;

  // Wedding: the real ceremony inside the wedding world's frame —
  // same ground/motif, no second invitation card competing with it.
  const weddingInvitation = world && def.key === "wedding" && (
    <div
      data-sample-world={world.key}
      data-sample-layout={world.layout}
      className="world-card overflow-hidden rounded-3xl text-center"
      style={worldStyle}
    >
      <WeddingSampleCeremony
        designId={designId}
        onOpened={() => setCeremonyOpened(true)}
        onReply={() => goTo(Math.max(1, steps.indexOf("rsvp")))}
      />
    </div>
  );

  // The six occasions: the real sealed ceremony, exactly as a
  // guest meets it — same gate as the wedding sample.
  const occasionInvitation = world && isOccasionCeremony(def.key) && (
    <div
      data-sample-world={world.key}
      data-sample-layout={world.layout}
      className="world-card overflow-hidden rounded-3xl text-center"
      style={worldStyle}
    >
      <OccasionSampleCeremony
        occasion={def.key}
        onOpened={() => setCeremonyOpened(true)}
        onReply={() => goTo(Math.max(1, steps.indexOf("rsvp")))}
      />
    </div>
  );

  // Non-ceremony worlds (company dinner, conference, reception,
  // halls): the REAL published masthead a general-link guest
  // opens (sample = published form, Coherence36), wearing this
  // world's palette, then the sample's programme/location detail.
  const sampleDate = world
    ? rollingWorldSampleAt(world)
      ?? new Date(worldCountdownTarget(world, Date.now())
        ?? Date.now() + 40 * 86_400_000).toISOString()
    : new Date().toISOString();
  const sampleEvent: Event | null = world ? {
    id: "sample", name, date: sampleDate, venueId: null,
    eventType: def.key === "halls" ? "annual-dinner" : def.key,
    linkMode: "general", generalOpen: true, seatCap: null,
    mealOptions: [], mealOptionsAr: [],
    inviteText: dict[world.inviteKey], themeOverride: null,
    customQuestions: [], doorPin: null, status: "active",
    createdAt: sampleDate, numbersDeadline: null,
    pickMode: "instant", approvalExpectation: null,
    generalLinkOpens: 0, autoApproveClean: false,
    deadlineDisposition: "decline", doorMode: "name-list",
    walkinPolicy: "host-decides", hallSections: null,
    ownerAccountId: null,
  } : null;
  const invitation = weddingInvitation || occasionInvitation || (world && sampleEvent && (
    <div
      data-sample-world={world.key}
      data-sample-layout={world.layout}
      data-sample-masthead
      className="overflow-hidden rounded-3xl text-center"
    >
      <InvitationMasthead namesHeadingLevel={2}
        event={sampleEvent}
        venue={null}
        theme={{
          bg: world.palette.ground, surface: world.palette.soft,
          ink: world.palette.ink, muted: world.palette.muted,
          gold: world.palette.accent, goldDeep: world.palette.accent,
          burgundy: world.palette.accent,
        }}
        replyHref={null}
      />
      <div className="px-6 pb-8 pt-6" style={worldStyle}>
        <Countdown world={world} />
        {world.programmeKeys.length > 0 && (
          <div className="mt-8 text-start">
            <p className="world-eyebrow text-center">{dict.worldProgrammeTitle}</p>
            <ul className="world-prog mt-3">
              {world.programmeKeys.map((k) => (
                <li key={k}><span aria-hidden style={{ color: world.palette.accent }}>◆</span>{dict[k]}</li>
              ))}
            </ul>
          </div>
        )}
        <div className="mt-8">
          <p className="world-eyebrow">{dict.worldLocationTitle}</p>
          <p className="mt-2 font-semibold">{dict[world.venueKey]}</p>
          {/* Sample venue is fictional: no maps link (wrong-place bug). Real invitations link the host's place. */}
        </div>
        <p className="mx-auto mt-7 max-w-[19rem] text-sm leading-relaxed" style={{ color: world.palette.muted }}>
          {dict[world.noteKey]}
        </p>
        <p className="mt-5 text-xs font-semibold" style={{ color: world.palette.muted }}>
          {dict[def.guestKey]}
        </p>
      </div>
    </div>
  ));

  return (
    <div className={`mx-auto w-full max-w-[390px] sm:max-w-[30rem] ${identity.scope}`}>
      {/* Art first (art gate): the sealed invitation itself is
          the first thing — no phone frame, badge, dots or step
          label above it. Sample honesty + step chrome sit
          below the art, outside it. */}
      <div data-sample-preview={def.key}>
        <div className="text-center">
          {step === "invitation" && invitation}
          {step === "rsvp" && (
            <div className="mx-auto max-w-md p-6 text-start" data-sample-reply style={worldStepStyle}>
              <p className="eyebrow" style={{ color: "var(--w-accent)" }}>{dict.invitationReplyVerb}</p>
              <p className="mt-2 break-words text-xl font-extrabold tracking-tight" dir="auto">{name}</p>
              <p className="mt-1 text-sm leading-relaxed" style={{ color: "var(--w-muted)" }}>{dict.worldRsvpLine}</p>
              <div className="mt-5 grid grid-cols-2 gap-3">
                {[true, false].map((yes) => (
                  <button key={String(yes)} type="button" onClick={() => setAttending(yes)}
                    aria-pressed={attending === yes}
                    className="min-h-14 rounded-full border-2 px-4 py-3 text-sm font-bold transition"
                    style={attending === yes
                      ? { borderColor: "var(--w-ink)", background: "var(--w-ink)", color: "var(--w-ground)" }
                      : { borderColor: "color-mix(in srgb, var(--w-accent) 55%, transparent)", color: "var(--w-ink)" }}>
                    {yes ? (entry.joyfulReply ? dict.samplePreviewAttending : dict.confirmAttendance) : (entry.joyfulReply ? dict.samplePreviewDeclining : dict.filmCantCome)}
                  </button>
                ))}
              </div>
              {attending === null && (
                <p className="mt-3 text-center text-sm" style={{ color: "var(--w-muted)" }}>{dict.chooseReplyFirst}</p>
              )}
              {attending === true && entry.householdParty && (
                <div className="mt-6 text-center">
                  <p className="text-sm" style={{ color: "var(--w-muted)" }}>{dict.samplePreviewParty}</p>
                  <div className="mt-2 flex items-center justify-center gap-4">
                    <button type="button" aria-label={dict.stepperFewer} className="btn-secondary h-11 w-11 rounded-full font-bold"
                      onClick={() => setParty(Math.max(1, party - 1))}>−</button>
                    <span className="text-xl font-bold" dir="ltr">{party}</span>
                    <button type="button" aria-label={dict.stepperMore} className="btn-secondary h-11 w-11 rounded-full font-bold"
                      onClick={() => setParty(Math.min(10, party + 1))}>+</button>
                  </div>
                  <p className="mt-1.5 text-sm font-semibold" aria-live="polite">{formatPartyEcho(party, lang)}</p>
                </div>
              )}
            </div>
          )}
          {step === "seat" && (
            <SampleSeatStep
              seat={seat}
              seatLabel={seatLabel}
              onPick={(id, label) => { setSeat(id); setSeatLabel(label); }}
            />
          )}
          {step === "meal" && (
            <div className="mx-auto max-w-md p-6 text-start" data-sample-meal style={worldStepStyle}>
              <h3 className="text-xl font-extrabold tracking-tight">{dict.chooseYourMeal}</h3>
              <p className="mt-1 text-sm leading-relaxed" style={{ color: "var(--w-muted)" }}>{dict.samplePreviewMealWhat}</p>
              <div className="mt-4 grid grid-cols-2 gap-4">
                {meals.map((m) => (
                  <button key={m} type="button" onClick={() => setMeal(m)} aria-pressed={meal === m}
                    className="min-h-11 break-words rounded-2xl border-2 p-4 text-center font-semibold transition [overflow-wrap:anywhere]"
                    style={meal === m
                      ? { borderColor: "var(--chrome-ink)", background: "color-mix(in srgb, var(--w-accent, var(--chrome-ink)) 18%, var(--chrome-surface))", color: "var(--chrome-ink)" }
                      : { borderColor: "var(--chrome-line-strong)", color: "var(--chrome-ink)" }}>
                    {meal === m && <span aria-hidden className="me-1 font-bold">✓</span>}
                    {m}
                  </button>
                ))}
              </div>
            </div>
          )}
          {(step === "confirmation" || step === "entry-card") && (
            attending === false ? (
              <div className="mx-auto max-w-md p-6" data-sample-declined style={worldStepStyle}>
                <p className="break-words text-xl font-extrabold tracking-tight" dir="auto">{name}</p>
                <p className="mt-3 text-sm leading-relaxed" style={{ color: "var(--w-muted)" }}>{dict.samplePreviewDeclinedWhat}</p>
              </div>
            ) : (
              <SampleTicket
                eventName={name}
                guestName={dict[def.guestKey]}
                date={world ? new Date(worldCountdownTarget(world, Date.now()) ?? Date.now()).toISOString() : new Date().toISOString()}
                venueName={world ? dict[world.venueKey] : undefined}
                party={entry.householdParty ? party : 1}
                seatLabel={seatLabel}
                meal={meal}
                door={step === "entry-card"}
                theme={def.key === "wedding" ? design.theme : world ? {
                  bg: world.palette.ground, surface: world.palette.soft,
                  ink: world.palette.ink, muted: world.palette.muted,
                  gold: world.palette.accent, goldDeep: world.palette.accent,
                  burgundy: world.palette.accent,
                } : undefined}
              />
            )
          )}
        </div>

        <p className="chrome-ink-2 mt-5 text-center text-xs font-semibold">
          {dict.samplePreviewBadge} · {dict[STEP_LABEL[step]]}
        </p>
        <ol className="mt-2 flex justify-center gap-2" aria-label={dict.samplePreviewTitle}>
          {steps.map((s, i) => (
            <li key={s} aria-current={i === at ? "step" : undefined}
              className="h-2 w-2 rounded-full"
              style={{ background: i <= at ? "var(--chrome-ink)" : "var(--chrome-line-strong)" }} />
          ))}
        </ol>
        {/* No tap line under the art: the sealed pill inside the
            invitation says it once (Product41 — the duplicated,
            clipped line under the card is deleted). */}
        {(step !== "invitation" || canNext) && (<div data-sample-next-bar className="sticky z-30 mt-4 flex items-center justify-between gap-3 rounded-full p-1.5" style={{ background: "var(--chrome-surface)", boxShadow: "0 12px 32px -12px rgba(20,16,40,.35), 0 0 0 1px var(--chrome-line)", bottom: step === "invitation" ? "calc(4.75rem + env(safe-area-inset-bottom))" : "calc(0.75rem + env(safe-area-inset-bottom))" }}>
          <button type="button" disabled={at === 0} onClick={() => goTo(at - 1)}
            className="quiet-link inline-flex min-h-11 items-center px-3 text-sm font-semibold disabled:opacity-40">{dict.samplePreviewBack}</button>
          {last ? (
            <button type="button" onClick={restart} className="min-h-14 flex-1 rounded-full px-5 py-2.5 text-base font-extrabold" style={{ background: "var(--chrome-ink)", color: "var(--chrome-surface)" }}>
              {dict.samplePreviewRestart}
            </button>
          ) : (
            <button type="button" disabled={!canNext} onClick={() => goTo(at + 1)}
              className="min-h-14 flex-1 rounded-full px-5 py-2.5 text-base font-extrabold disabled:opacity-40" style={{ background: "var(--chrome-ink)", color: "var(--chrome-surface)" }}>
              {step === "invitation" ? dict[STEP_LABEL[steps[at + 1]]] : dict.samplePreviewNext}
            </button>
          )}
        </div>)}
      </div>
      {def.key === "wedding" && (
        <details className="mt-6">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center text-sm font-extrabold underline underline-offset-4 [&::-webkit-details-marker]:hidden">{dict.designCatalogueTitle}</summary>
          <div className="mt-3">
          <WeddingDesignPicker value={designId} onChange={setDesignId}
            suggestedId={occasion?.designId ?? design.id} sampleName={name} />
          </div>
        </details>
      )}
      <Link href={startHref} className="mt-6 flex min-h-11 items-center justify-center px-5 py-3 text-center text-sm font-extrabold underline underline-offset-4">
        {dict[startLabelKey]}
      </Link>
    </div>
  );
}
