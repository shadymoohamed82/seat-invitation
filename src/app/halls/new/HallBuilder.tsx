"use client";

/**
 * Standalone hall builder (Wave 3 Slice 3, atlas one-door four
 * choices): photo, words and the entrance choice are three inputs
 * into ONE builder ending at Check the map — reusing the existing
 * parser, generator, vision endpoint and map editor, never a
 * second hall engine. Saving needs no event first.
 */
import { useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { SeatMap } from "@/components/SeatMap";
import PhotoTwinCompare from "@/components/hall-twin/PhotoTwinCompare";
import { csrfHeaders } from "@/lib/host-client";
import { translateKnownMessage } from "@/lib/i18n-client";
import { PHOTO_ACCEPT, fileToDataUrl, resizePhotoFile, validatePhotoFile } from "@/lib/photo";
import {
  parseVenueDescription, type EntrancePosition, type HallSpec,
} from "@/lib/shared/venue-parsing";
import {
  featuresForLayout, generateLayout, layoutTablesToPreview,
} from "@/lib/shared/layout-generation";
import type { TableSpec, VenueTheme } from "@/lib/types";
import { BURGUNDY_LIGHT, GOLD_LIGHT, NEUTRAL_LIGHT } from "@/lib/design-tokens";

const CustomVenueEditor = dynamic(
  () => import("@/components/CustomVenueEditor"),
  { ssr: false },
);
/* S9: theme values come from the token scales (JS colour math
   needs hex, CSS var() would break contrastRatio) — same values. */
const THEME: VenueTheme = {
  bg: NEUTRAL_LIGHT[1], surface: NEUTRAL_LIGHT[3], ink: NEUTRAL_LIGHT[12],
  muted: NEUTRAL_LIGHT[11], gold: GOLD_LIGHT[9], goldDeep: GOLD_LIGHT[10],
  burgundy: BURGUNDY_LIGHT[9],
};

export default function HallBuilder() {
  const { dict } = useLang();
  const [name, setName] = useState("");
  const [nameAr, setNameAr] = useState("");
  const [city, setCity] = useState("");
  const [description, setDescription] = useState("");
  const [entrance, setEntrance] = useState<EntrancePosition>("centre");
  const [photo, setPhoto] = useState<string | null>(null);
  const [spec, setSpec] = useState<HallSpec | null>(null);
  const [layout, setLayout] = useState<TableSpec[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [twinConfirmed, setTwinConfirmed] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function draw(fromSpec: HallSpec) {
    const made = generateLayout(fromSpec);
    setSpec(fromSpec);
    setLayout(made.tables);
    setTwinConfirmed(false);
  }
  function onDraw() {
    setError(null);
    try {
      const parsed = parseVenueDescription(description);
      draw({ ...parsed.spec, entrancePosition: entrance });
    } catch (err) {
      setError(err instanceof Error
        ? translateKnownMessage(err.message, dict) : dict.customDrawFailed);
    }
  }
  async function onPhoto(file: File | undefined) {
    if (!file) return;
    const problem = validatePhotoFile(file);
    if (problem) { setError(translateKnownMessage(problem, dict)); return; }
    try {
      const resized = await resizePhotoFile(file);
      setPhoto(await fileToDataUrl(resized));
    } catch (err) {
      setError(err instanceof Error ? translateKnownMessage(err.message, dict) : dict.customDrawFailed);
    }
  }
  async function onReadPhoto() {
    if (!photo || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/venues/vision", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...csrfHeaders() },
        body: JSON.stringify({ photo, description: description.trim() || undefined }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        suggestion?: { spec: HallSpec; tables: TableSpec[] };
        error?: string;
      };
      if (!res.ok || !data.suggestion ||
          !data.suggestion.spec || typeof data.suggestion.spec !== "object" ||
          !Array.isArray(data.suggestion.tables)) {
        throw new Error(typeof data.error === "string" ? data.error : dict.visionNoKey);
      }
      setSpec(data.suggestion.spec);
      setLayout(data.suggestion.tables);
      setTwinConfirmed(false);
    } catch (err) {
      setError(err instanceof Error
        ? translateKnownMessage(err.message, dict) : dict.error);
    } finally {
      setBusy(false);
    }
  }
  async function onSave() {
    if (!layout || !spec || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/halls", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...csrfHeaders() },
        body: JSON.stringify({
          name, nameAr: nameAr.trim() || null, city, photo,
          layout, features: featuresForLayout(spec, layout), theme: THEME,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as
        { error?: string; hall?: unknown };
      const isRecord = (v: unknown): v is Record<string, unknown> =>
        !!v && typeof v === "object" && !Array.isArray(v);
      if (!res.ok || !isRecord(data.hall)) {
        throw new Error(typeof data.error === "string" ? data.error : dict.error);
      }
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error
        ? translateKnownMessage(err.message, dict) : dict.error);
    } finally {
      setBusy(false);
    }
  }

  if (saved) {
    return (
      <section className="mt-8 rounded-2xl border p-5" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}>
        <h2 className="chrome-title text-2xl">{dict.hallSavedTitle}</h2>
        <p className="mt-1 text-sm chrome-ink-2">{dict.hallSavedWhat}</p>
        <Link href="/home" className="btn-gold mt-4 inline-block rounded-full px-5 py-3 text-sm font-bold">
          {dict.hallGoHomeAction}
        </Link>
      </section>
    );
  }
  const seats = layout?.reduce((n, t) => n + t.seats, 0) ?? 0;
  const field = "mt-1 min-h-11 w-full rounded-xl border bg-transparent px-3 py-2";
  return (
    <div className="mt-8 space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="font-semibold">{dict.hallNameLabel}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className={field} />
        </label>
        <label className="block text-sm">
          <span className="font-semibold">{dict.hallNameArLabel}</span>
          <input value={nameAr} onChange={(e) => setNameAr(e.target.value)} maxLength={120} className={field} />
        </label>
        <label className="block text-sm">
          <span className="font-semibold">{dict.hallCityLabel}</span>
          <input value={city} onChange={(e) => setCity(e.target.value)} maxLength={80} className={field} />
        </label>
        <label className="block text-sm">
          <span className="font-semibold">{dict.hallEntranceLabel}</span>
          <select
            value={entrance}
            onChange={(e) => setEntrance(e.target.value as EntrancePosition)}
            className={field}
          >
            <option value="centre">{dict.hallEntranceFront}</option>
            <option value="back">{dict.hallEntranceBack}</option>
            <option value="left">{dict.hallEntranceLeft}</option>
            <option value="right">{dict.hallEntranceRight}</option>
          </select>
        </label>
      </div>
      <label className="block text-sm">
        <span className="font-semibold">{dict.hallDescribeLabel}</span>
        <textarea
          value={description} onChange={(e) => setDescription(e.target.value)}
          placeholder={dict.hallDescribePlaceholder} maxLength={500} rows={3}
          className={field}
        />
      </label>
      <div className="rounded-2xl border p-4" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}>
        <p className="text-sm chrome-ink-2">{dict.hallPhotoWhat}</p>
        <input
          ref={fileRef} type="file" accept={PHOTO_ACCEPT}
          className="hidden"
          onChange={(e) => void onPhoto(e.target.files?.[0])}
        />
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button" onClick={() => fileRef.current?.click()}
            className="min-h-11 rounded-full border px-4 py-2 text-sm font-semibold"
          >
            {dict.hallPhotoAction}
          </button>
          {photo ? (
            <button
              type="button" disabled={busy} onClick={() => void onReadPhoto()}
              className="min-h-11 rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-50"
            >
              {dict.hallReadPhotoAction}
            </button>
          ) : null}
        </div>
        {photo ? (
          // Local preview of the host's own upload before saving.
          <img src={photo} alt={name || dict.hallNewTitle} className="mt-3 h-36 w-full rounded-xl object-cover" />
        ) : null}
      </div>
      <button
        type="button" onClick={onDraw} disabled={!description.trim()}
        className="btn-gold rounded-full px-5 py-3 text-sm font-bold"
      >
        {dict.hallDrawAction}
      </button>
      {error ? <p role="alert" className="text-sm font-semibold">{error}</p> : null}
      {layout && spec ? (
        <section aria-label={dict.checkMapTitle} className="rounded-2xl border p-4" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}>
          <h2 className="chrome-title text-2xl">{dict.checkMapTitle}</h2>
          <p className="mt-1 text-sm chrome-ink-2">
            {dict.hallCheckMapWhat}{" "}
            {dict.homeHallSeats.replace("{count}", String(seats))}
          </p>
          {editing ? (
            <CustomVenueEditor
              initialTables={layout} spec={spec} theme={THEME}
              onDone={(tables) => { setLayout(tables); setEditing(false); setTwinConfirmed(false); }}
              onCancel={() => setEditing(false)}
            />
          ) : (
            <>
              {photo ? (
                <PhotoTwinCompare
                  photo={photo}
                  photoAlt={name || dict.hallNewTitle}
                  confirmed={twinConfirmed}
                  onConfirm={() => setTwinConfirmed(true)}
                  onAdjust={() => setEditing(true)}
                >
                  <SeatMap
                    tables={layoutTablesToPreview(layout)}
                    theme={THEME}
                    features={featuresForLayout(spec, layout)}
                    viewOnly3D
                    showLegend={false}
                  />
                </PhotoTwinCompare>
              ) : (
                <SeatMap
                  tables={layoutTablesToPreview(layout)}
                  theme={THEME}
                  features={featuresForLayout(spec, layout)}
                  viewOnly3D
                  showLegend={false}
                />
              )}
              {photo && !twinConfirmed ? (
                <p className="mt-2 text-center text-sm font-semibold">{dict.twinConfirmFirst}</p>
              ) : null}
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button" onClick={() => setEditing(true)}
                  className="min-h-11 rounded-full border px-4 py-2 text-sm font-semibold"
                >
                  {dict.hallEditMapAction}
                </button>
                <button
                  type="button" disabled={busy || !name.trim() || (!!photo && !twinConfirmed)}
                  onClick={() => void onSave()}
                  className="btn-gold rounded-full px-5 py-2 text-sm font-bold"
                >
                  {dict.hallSaveAction}
                </button>
              </div>
            </>
          )}
        </section>
      ) : null}
    </div>
  );
}
