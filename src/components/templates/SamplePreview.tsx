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
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { useLang } from "@/components/LanguageProvider";
import { useTheme } from "next-themes";
import { formatPartyEcho } from "@/lib/i18n-client";
import type { SampleDef, SampleStep } from "@/lib/shared/template-sample";
import { worldEntry } from "@/lib/shared/world-entry";
import type { Dict } from "@/lib/i18n-core";
import PersonaPhoto from "@/components/design/PersonaPhoto";
import WeddingDesignPicker from "@/components/design/WeddingDesignPicker";
import dynamic from "next/dynamic";
import { DelayedLoading, Skeleton } from "@/components/shared/loading";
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
const CeremonyLoading = () => (
  <DelayedLoading>
    <div aria-hidden className="mx-auto w-full max-w-[19rem]">
      <Skeleton className="aspect-[4/5] w-full rounded-t-[999px] rounded-b-[18px]" />
    </div>
  </DelayedLoading>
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
import WorldMotif from "./WorldMotif";
import {
  resolveWeddingDesign,
  type WeddingDesignId,
} from "@/lib/shared/wedding-design";
import { occasionDefaults } from "@/lib/shared/occasion-defaults";
import { occasionWorld, worldCountdownTarget, worldDateLabel, worldVars, type OccasionWorld } from "@/lib/shared/occasion-worlds";
import type { AtmospherePersona } from "@/components/design/Atmosphere";
import { demoLayoutTables } from "@/lib/shared/venue-layout";
import { HALL_IDENTITIES } from "@/lib/shared/hall-identity";
import type { SeatView } from "@/lib/types";

const PHOTO_FOR: Record<string, AtmospherePersona> = {
  wedding: "weddings", "annual-dinner": "companies",
  "standing-reception": "halls", conference: "conferences", halls: "halls",
  engagement: "engagement", "katb-kitab": "katb-kitab", henna: "henna",
  birthday: "birthday", graduation: "graduation", "baby-shower": "baby-shower",
};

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
const SampleSeatMap = dynamic(
  () => import("@/components/SeatMap").then((m) => m.SeatMap),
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
  const [at, setAt] = useState(0);
  const [attending, setAttending] = useState(true);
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
  // Real demo hall, a few seats already booked so the legend and
  // states read truthfully; picking is in-memory only, as before.
  const sampleTables = useMemo(() => {
    let n = 0;
    return demoLayoutTables().map((t) => ({
      ...t,
      seats: t.seats.map((sv) => {
        n += 1;
        return n % 7 === 3 ? { ...sv, status: "BOOKED" as const } : sv;
      }),
    }));
  }, []);
  const { resolvedTheme } = useTheme();
  const sampleTheme = resolvedTheme === "dark" ? HALL_IDENTITIES[0].themeDark : HALL_IDENTITIES[0].themeLight;
  // Same 3D hero entry as the guest hall step (HallInviteMoment):
  // the map reports availability, the hero button opens it.
  const [threeD, setThreeD] = useState({ available: false, failed: false, mode: "2d" as "2d" | "3d" });
  const handleThreeDStatus = useCallback(
    (st: { available: boolean; failed: boolean; mode: "2d" | "3d" }) => {
      setThreeD((prev) =>
        prev.available === st.available && prev.failed === st.failed && prev.mode === st.mode ? prev : st,
      );
    },
    [],
  );
  const [threeDRequest, setThreeDRequest] = useState(0);
  const step = steps[at];
  const last = at === steps.length - 1;
  const canNext =
    step === "seat" ? seat !== null
    : step === "meal" ? meal !== null
    : step === "invitation" && (def.key === "wedding" || isOccasionCeremony(def.key)) ? ceremonyOpened
    : true;
  const name = dict[def.nameKey];

  function restart() {
    setAt(0); setAttending(true); setParty(2); setSeat(null); setSeatLabel(null); setMeal(null);
    setCeremonyOpened(false);
  }

  // Leaving the invitation unmounts the ceremony; coming back it
  // stands sealed again, so the gate must shut with it.
  function goTo(next: number) {
    if (step === "invitation" && next !== at) setCeremonyOpened(false);
    setAt(next);
  }

  const worldStyle: CSSProperties | undefined = world
    ? def.key === "wedding"
      ? { ...worldVars(world), "--w-ground": design.theme.bg, "--w-ink": design.theme.ink, "--w-muted": design.theme.muted, "--w-accent": design.theme.goldDeep } as CSSProperties
      : worldVars(world) as CSSProperties
    : undefined;

  // Wedding: the real ceremony inside the wedding world's frame —
  // same ground/motif, no second invitation card competing with it.
  const weddingInvitation = world && def.key === "wedding" && (
    <div
      data-sample-world={world.key}
      data-sample-layout={world.layout}
      className="world-card -mx-6 -mt-6 overflow-hidden px-4 pb-10 pt-6 text-center"
      style={worldStyle}
    >
      <WorldMotif layout={world.layout} className="mx-auto mb-5 h-9 w-32" />
      <WeddingSampleCeremony
        designId={designId}
        onOpened={() => setCeremonyOpened(true)}
      />
      <p className="mx-auto mt-10 max-w-[19rem] text-sm leading-relaxed" style={{ color: world.palette.muted }}>
        {dict[world.noteKey]}
      </p>
    </div>
  );

  // The six occasions: the real sealed ceremony, exactly as a
  // guest meets it — same gate as the wedding sample.
  const occasionInvitation = world && isOccasionCeremony(def.key) && (
    <div
      data-sample-world={world.key}
      data-sample-layout={world.layout}
      className="world-card -mx-6 -mt-6 overflow-hidden px-4 pb-10 pt-6 text-center"
      style={worldStyle}
    >
      <WorldMotif layout={world.layout} className="mx-auto mb-5 h-9 w-32" />
      <OccasionSampleCeremony
        occasion={def.key}
        onOpened={() => setCeremonyOpened(true)}
      />
      <p className="mx-auto mt-10 max-w-[19rem] text-sm leading-relaxed" style={{ color: world.palette.muted }}>
        {dict[world.noteKey]}
      </p>
    </div>
  );

  const invitation = weddingInvitation || occasionInvitation || (world && (
    <div
      data-sample-world={world.key}
      data-sample-layout={world.layout}
      className="world-card -mx-6 -mt-6 overflow-hidden text-center"
      style={worldStyle}
    >
      {world.layout === "pattern" && (
        <div className="world-pattern-band" aria-hidden>
          <WorldMotif layout="pattern" className="h-8 w-56" />
        </div>
      )}
      <div className={`world-hero world-hero-${world.hero} ds-grain`} aria-hidden>
        <PersonaPhoto persona={PHOTO_FOR[def.key] ?? "hero"} sizes="390px" />
        {world.layout === "numeral" && <span className="world-numeral" dir="ltr">30</span>}
      </div>
      <div className="px-6 pb-8 pt-6">
        <WorldMotif layout={world.layout} className="mx-auto h-9 w-32" />
        <p className="world-eyebrow mt-3">{dict[world.eyebrowKey]}</p>
        <p className={`world-name-${world.typeVoice} mt-3 break-words`}>{name}</p>
        <p className="mx-auto mt-4 max-w-[19rem] text-[0.95rem] leading-relaxed" style={{ color: world.palette.muted }}>
          {dict[world.inviteKey]}
        </p>
        <p className="mt-5 font-serif text-lg font-semibold">{worldDateLabel(world, dict, lang)}</p>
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
    <div className="mx-auto w-full max-w-[390px]">
      <div
        data-sample-preview={def.key}
        className="chrome-surface overflow-hidden rounded-[2.5rem] border shadow-xl"
        style={{ borderColor: "var(--chrome-line-strong)" }}
      >
        <div aria-hidden className="mx-auto mt-3 h-1.5 w-24 rounded-full" style={{ background: "var(--chrome-line-strong)" }} />
        <p className="chrome-accent-strong mt-4 text-center text-[11px] font-bold uppercase tracking-[0.2em]">
          {dict.samplePreviewBadge}
        </p>
        <ol className="mt-4 flex justify-center gap-2" aria-label={dict.samplePreviewTitle}>
          {steps.map((s, i) => (
            <li key={s} aria-current={i === at ? "step" : undefined}
              className="h-2 w-2 rounded-full"
              style={{ background: i <= at ? "var(--chrome-accent-solid)" : "var(--chrome-line-strong)" }} />
          ))}
        </ol>
        <p className="chrome-ink-2 mt-2 text-center text-xs font-semibold">{dict[STEP_LABEL[step]]}</p>

        <div className="min-h-[380px] px-6 py-6 text-center">
          {step === "invitation" && invitation}
          {step === "rsvp" && (
            <div style={world ? (worldVars(world) as CSSProperties) : undefined}>
              {world && <WorldMotif layout={world.layout} className="mx-auto h-8 w-28" />}
              <p className={`mt-3 break-words ${world ? `world-name-${world.typeVoice}` : "font-script text-4xl leading-tight"}`}>{name}</p>
              <p className="chrome-ink-2 mx-auto mt-3 max-w-[19rem] text-sm leading-relaxed">{dict.worldRsvpLine}</p>
              <div className="mt-7 grid gap-3">
                {[true, false].map((yes) => (
                  <button key={String(yes)} type="button" onClick={() => setAttending(yes)}
                    aria-pressed={attending === yes}
                    className={`rounded-full px-5 py-3 text-sm font-bold ${attending === yes ? "world-cta" : "chrome-btn-secondary"}`}>
                    {yes ? (entry.joyfulReply ? dict.samplePreviewAttending : dict.confirmAttendance) : (entry.joyfulReply ? dict.samplePreviewDeclining : dict.filmCantCome)}
                  </button>
                ))}
              </div>
              {attending && entry.householdParty && (
                <div className="mt-6">
                  <p className="chrome-ink-2 text-sm">{dict.samplePreviewParty}</p>
                  <div className="mt-2 flex items-center justify-center gap-4">
                    <button type="button" aria-label={dict.stepperFewer} className="chrome-btn-secondary h-11 w-11 rounded-full font-bold"
                      onClick={() => setParty(Math.max(1, party - 1))}>−</button>
                    <span className="text-xl font-bold" dir="ltr">{party}</span>
                    <button type="button" aria-label={dict.stepperMore} className="chrome-btn-secondary h-11 w-11 rounded-full font-bold"
                      onClick={() => setParty(Math.min(10, party + 1))}>+</button>
                  </div>
                  <p className="mt-1.5 text-sm font-semibold" aria-live="polite">{formatPartyEcho(party, lang)}</p>
                </div>
              )}
            </div>
          )}
          {step === "seat" && (
            <div className="-mx-2">
              <p className="chrome-ink-2 text-sm leading-relaxed">{dict.samplePreviewSeatWhat}</p>
              <div className="mt-4" data-sample-seat-map>
                <SampleSeatMap
                  tables={sampleTables}
                  theme={sampleTheme}
                  open3DSignal={threeDRequest}
                  onThreeDStatus={handleThreeDStatus}
                  mySeatIds={seat ? new Set([seat]) : new Set<string>()}
                  onSeatClick={(sv: SeatView) => {
                    if (sv.status !== "FREE" && sv.id !== seat) return;
                    if (sv.id === seat) { setSeat(null); setSeatLabel(null); }
                    else {
                      setSeat(sv.id);
                      const table = sampleTables.find((t) => t.id === sv.tableId);
                      setSeatLabel(table ? `${table.label} · ${sv.label}` : sv.label);
                    }
                  }}
                />
              </div>
              {threeD.available && threeD.mode === "2d" && (
                <button
                  type="button"
                  onClick={() => setThreeDRequest((n) => n + 1)}
                  className="mx-auto mt-4 flex min-h-12 w-full items-center justify-center rounded-2xl border-2 px-4 py-2"
                  style={{ borderColor: `${sampleTheme.gold}aa`, color: sampleTheme.ink }}
                >
                  <span className="text-center leading-tight">
                    <span className="block text-[15px] font-bold">{dict.view3D}</span>
                    <span className="block text-[11px] opacity-70">{dict.view3DHeroSub}</span>
                  </span>
                </button>
              )}
              {seatLabel && (
                <p className="mt-3 text-sm font-bold" aria-live="polite">
                  {dict.hallYourSeat.replace("{table}", seatLabel.split(" · ")[0])}
                </p>
              )}
            </div>
          )}
          {step === "meal" && (
            <>
              <p className="chrome-ink-2 text-sm leading-relaxed">{dict.samplePreviewMealWhat}</p>
              <div className="mt-8 grid gap-3">
                {meals.map((m) => (
                  <button key={m} type="button" onClick={() => setMeal(m)} aria-pressed={meal === m}
                    className={`rounded-full px-5 py-3 text-sm font-bold ${meal === m ? "btn-gold" : "chrome-btn-secondary"}`}>
                    {m}
                  </button>
                ))}
              </div>
            </>
          )}
          {step === "confirmation" && (
            <div
              className={world ? "world-card -mx-2 rounded-3xl px-5 py-8" : undefined}
              style={world ? (worldVars(world) as CSSProperties) : undefined}
              data-sample-confirmation={world?.key}
            >
              {world && <WorldMotif layout={world.layout} className="mx-auto h-8 w-28" />}
              <p className={`mt-3 break-words ${world ? `world-name-${world.typeVoice}` : "font-script text-4xl leading-tight"}`}>{name}</p>
              <p className="mt-3 font-semibold">{dict[def.guestKey]}</p>
              {world && <p className="mt-2 text-sm font-semibold">{worldDateLabel(world, dict, lang)}</p>}
              <p className="chrome-accent-strong mt-6 text-xs font-bold uppercase tracking-[0.2em]">{dict.samplePreviewBadge}</p>
              <p className="mt-3 text-sm leading-relaxed" style={world ? { color: world.palette.muted } : undefined}>
                {attending ? dict.samplePreviewConfirmationWhat : dict.samplePreviewDeclinedWhat}
              </p>
              {attending && entry.householdParty && <p className="mt-3 text-sm font-semibold">{formatPartyEcho(party, lang)}</p>}
            </div>
          )}
          {step === "entry-card" && (
            <>
              <p className={`mt-3 break-words ${world ? `world-name-${world.typeVoice}` : "font-script text-4xl leading-tight"}`}>{name}</p>
              <p className="mt-3 font-semibold">{dict[def.guestKey]}</p>
              {attending ? (
                <>
                  <div aria-hidden className="chrome-card mx-auto mt-6 grid h-32 w-32 grid-cols-4 gap-1 p-3">
                    {Array.from({ length: 16 }, (_, i) => (
                      <span key={i} className="rounded-sm"
                        style={{ background: (i * 7) % 3 === 0 ? "var(--chrome-ink)" : "transparent" }} />
                    ))}
                  </div>
                  <p className="chrome-accent-strong mt-3 text-xs font-bold uppercase tracking-[0.2em]">{dict.samplePreviewBadge}</p>
                  <p className="chrome-ink-2 mt-3 text-sm leading-relaxed">{dict.samplePreviewCardWhat}</p>
                  {(seat || meal) && (
                    <p className="mt-3 text-sm font-semibold">
                      {[seatLabel ? `${dict.samplePreviewStepSeat}: ${seatLabel}` : null, meal].filter(Boolean).join(" · ")}
                    </p>
                  )}
                </>
              ) : (
                <p className="chrome-ink-2 mt-6 text-sm leading-relaxed">{dict.samplePreviewDeclinedWhat}</p>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 px-6 pb-7">
          <button type="button" disabled={at === 0} onClick={() => goTo(at - 1)}
            className="quiet-link text-sm font-semibold disabled:opacity-40">{dict.samplePreviewBack}</button>
          {last ? (
            <button type="button" onClick={restart} className="btn-gold rounded-full px-5 py-2.5 text-sm font-bold">
              {dict.samplePreviewRestart}
            </button>
          ) : (
            <button type="button" disabled={!canNext} onClick={() => goTo(at + 1)}
              className="btn-gold rounded-full px-5 py-2.5 text-sm font-bold disabled:opacity-40">
              {step === "invitation" ? dict[STEP_LABEL[steps[at + 1]]] : dict.samplePreviewNext}
            </button>
          )}
        </div>
      </div>
      {def.key === "wedding" && (
        <div className="mt-6">
          <p className="mb-3 text-center text-sm font-bold">{dict.designCatalogueTitle}</p>
          <WeddingDesignPicker value={designId} onChange={setDesignId}
            suggestedId={occasion?.designId ?? design.id} sampleName={name} />
        </div>
      )}
      <Link href={startHref} className="btn-gold mt-6 block rounded-full px-5 py-3 text-center text-sm font-bold">
        {dict[startLabelKey]}
      </Link>
    </div>
  );
}
