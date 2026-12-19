"use client";

/**
 * Couple hub (shape S7, plan §4.5) — the connected subject at the
 * top of a confirmation occasion's dashboard: invitation, guests
 * & replies, hall (only when opted in), share, prepared — one
 * card, one source. Waheed visible: names/date/place are the one
 * distinct element (emotion before features), ONE gold next step
 * (guest view, one tap), choice diet (parts row, nothing else
 * shouts), gold ≈10% (CTA only), calm chrome ground/support.
 * Editing name/date here writes through the same patchSettings
 * the dashboard already owns; place edits in Settings (the venue
 * is a shared entity, never renamed across events from here).
 * The share card is sharePreview — the same builder behind the
 * general link's chat preview — so one edit updates invitation,
 * preview and guest view together. Counts are the polled stats:
 * RSVP replies ARE the catering/hall numbers, no re-entry.
 */
import { useState } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { SansDigits } from "@/components/ui";
import { formatEventDate, formatEventDateTime, venueName } from "@/lib/i18n-client";
import { coupleHubModel, sharePreview, HUB_COPY } from "@/lib/shared/couple-hub";
import type { Event, Venue } from "@/lib/types";
import type { DashboardStats } from "./StatsSection";

interface Props {
  event: Event;
  venue: Venue | null | undefined;
  tableCount: number;
  stats: DashboardStats | null;
  seatedPeople: number;
  settingsHref: string;
  busy: boolean;
  onPatchSettings: (patch: Partial<Event>) => Promise<void>;
}

function localInputValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function CoupleHub(props: Props) {
  const { event, venue, stats } = props;
  const { lang } = useLang();
  const t = (k: keyof typeof HUB_COPY) => HUB_COPY[k][lang];
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(event.name);
  const [date, setDate] = useState(localInputValue(event.date));

  const model = coupleHubModel({
    eventId: event.id,
    eventName: event.name,
    eventDate: event.date,
    eventType: event.eventType,
    venueId: event.venueId,
    venueName: venue ? venueName(venue, lang) : null,
    tableCount: props.tableCount,
    doorMode: event.doorMode,
    mealOptions: event.mealOptions,
    linkMode: event.linkMode,
    stats,
    seatedPeople: props.seatedPeople,
    settingsHref: props.settingsHref,
  });
  if (!model.show) return null;

  const preview = sharePreview({
    eventName: event.name,
    dateLabel: formatEventDate(new Date(event.date), lang),
    venueName: venue ? venueName(venue, lang) : null,
  });

  async function save() {
    const patch: Partial<Event> = {};
    if (name.trim() && name.trim() !== event.name) patch.name = name.trim();
    const when = date ? new Date(date) : null;
    if (when && !Number.isNaN(when.getTime()) && when.toISOString() !== event.date) {
      patch.date = when.toISOString();
    }
    if (Object.keys(patch).length > 0) await props.onPatchSettings(patch);
    setEditing(false);
  }

  const partLabel: Record<string, string> = {
    invitation: t("invitation"), guests: t("guests"),
    // Look-only hall carries no seat-picking words (ghost absence).
    hall: model.parts.find((p) => p.id === "hall")?.seating ? t("hall") : t("hallLook"),
    share: t("share"), prepared: t("prepared"),
  };
  const partWhy: Record<string, string> = {
    invitation: t("invitationWhy"),
    guests: `${model.counts.confirmed} ${t("confirmed")} · ${model.counts.pending} ${t("pending")} · ${model.counts.declined} ${t("declined")}`,
    hall: model.parts.find((p) => p.id === "hall")?.seating
      ? `${model.seatedPeople} ${t("seated")}`
      : t("hallLook"),
    share: t("shareWhy"),
    prepared: t("preparedWhy"),
  };

  return (
    <section data-couple-hub={model.combination} className="chrome-card mt-6 p-5"
      aria-label={t("hubTitle")}>
      <p className="eyebrow eyebrow-gold">{t("hubTitle")}</p>
      <h2 className="font-serif mt-2 break-words text-3xl font-medium leading-tight [overflow-wrap:anywhere]">
        <SansDigits text={event.name} />
      </h2>
      <p className="chrome-ink-2 mt-1 text-sm">
        <bdi>{formatEventDateTime(new Date(event.date), lang)}</bdi>
        {venue ? <> · <bdi>{venueName(venue, lang)}</bdi></> : null}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Link href={model.guestViewHref}
          className="btn-gold inline-flex min-h-11 items-center rounded-full px-5 py-2.5 text-sm font-bold"
          data-hub-guest-view>
          {t("guestView")}
        </Link>
        <button type="button" onClick={() => { setName(event.name); setDate(localInputValue(event.date)); setEditing(!editing); }}
          aria-expanded={editing}
          className="chrome-card inline-flex min-h-11 items-center rounded-full px-4 py-2 text-sm font-semibold">
          {t("editNames")}
        </button>
        <Link href={props.settingsHref}
          className="inline-flex min-h-11 items-center px-2 text-sm font-semibold underline">
          {t("placeEdit")}
        </Link>
      </div>
      <p className="chrome-ink-2 mt-2 text-sm">{t("guestViewWhy")}</p>

      {editing && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-semibold">
            {t("nameLabel")}
            <input value={name} onChange={(e) => setName(e.target.value)} dir="auto"
              className="chrome-card mt-1 w-full rounded-xl px-3 py-2.5 font-normal" />
          </label>
          <label className="block text-sm font-semibold">
            {t("dateLabel")}
            <input type="datetime-local" value={date}
              onChange={(e) => setDate(e.target.value)}
              className="chrome-card mt-1 w-full rounded-xl px-3 py-2.5 font-normal" />
          </label>
          <div className="flex gap-2 sm:col-span-2">
            <button type="button" disabled={props.busy} onClick={() => void save()}
              className="btn-gold min-h-11 rounded-full px-5 py-2 text-sm font-bold disabled:opacity-50">
              {t("save")}
            </button>
            <button type="button" onClick={() => setEditing(false)}
              className="chrome-card min-h-11 rounded-full px-4 py-2 text-sm font-semibold">
              {t("cancel")}
            </button>
          </div>
          <p className="chrome-ink-2 text-sm sm:col-span-2">{t("updatesEverywhere")}</p>
        </div>
      )}

      <nav className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3" aria-label={t("hubTitle")}>
        {model.parts.map((part) => (
          <Link key={part.id} href={part.href} data-hub-part={part.id}
            className="chrome-card block rounded-2xl p-4">
            <span className="font-serif text-lg font-semibold">{partLabel[part.id]}</span>
            <span className="chrome-ink-2 mt-0.5 block text-sm">
              <SansDigits text={partWhy[part.id]} />
            </span>
            {part.id === "share" && (
              <span className="mt-2 block rounded-xl border border-current/10 p-3 text-start" data-hub-share-preview>
                <span className="block break-words font-bold [overflow-wrap:anywhere]">
                  <SansDigits text={preview.title} />
                </span>
                <span className="chrome-ink-2 block text-sm">
                  <bdi>{preview.description}</bdi>
                </span>
              </span>
            )}
            {part.id === "guests" && model.doorWords && (
              <span className="chrome-ink-2 mt-1 block text-sm" data-hub-door>
                {t("doorQr")}
              </span>
            )}
            {part.id === "guests" && model.mealCounts.length > 0 && (
              <span className="chrome-ink-2 mt-1 block text-sm" data-hub-catering>
                {model.mealCounts.map((m) => `${m.meal}: ${m.count}`).join(" · ")}
              </span>
            )}
          </Link>
        ))}
      </nav>
    </section>
  );
}
