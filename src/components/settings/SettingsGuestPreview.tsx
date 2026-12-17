"use client";
/**
 * Tap-to-type edit-in-place (slice D): the organizer/couple taps
 * the title, date or invitation words ON the invitation preview,
 * types, and saves — the same guest link then shows the update,
 * nothing is re-sent. Organizer surface only: this component is
 * mounted from Settings (shared settings surface, validation in
 * lib/shared per the boundary rules), never from a guest screen, and every
 * save is a single-field PATCH through the existing settings
 * gate (host / deputy / team matrix; a guest or anonymous caller
 * is refused server-side). No success is shown before the server
 * confirms; Undo re-saves the previous value the same way.
 * The venue line is a chosen hall, not free text — tapping it
 * goes to the hall picker instead of renaming a shared venue.
 */
import { useEffect, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { hostFetch } from "@/lib/host-client";
import { eyebrowGold, type VenueTheme } from "@/lib/types";
import {
  undoPatch, validateInlineField,
  type InlineError, type InlineFieldId,
} from "@/lib/shared/inline-edit-validation";

type Props = {
  eventId: string;
  name: string;
  /** datetime-local value, as SettingsForm holds it. */
  date: string;
  inviteText: string;
  hallName: string;
  theme: VenueTheme;
  onFieldSaved: (field: InlineFieldId, localValue: string) => void;
};

export default function SettingsGuestPreview(props: Props) {
  const { dict, lang } = useLang();
  const [open, setOpen] = useState(true);
  const [editing, setEditing] = useState<InlineFieldId | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ field: InlineFieldId; previous: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const when = props.date ? new Date(props.date) : null;
  const dateLine = when && !Number.isNaN(when.getTime())
    ? when.toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB",
        { day: "numeric", month: "long", year: "numeric" })
    : "";

  useEffect(() => { if (editing) inputRef.current?.focus(); }, [editing]);

  const errorText = (e: InlineError) => ({
    "name-required": dict.inlineNameRequired,
    "name-too-long": dict.inlineNameTooLong,
    "text-too-long": dict.inlineTextTooLong,
    "date-invalid": dict.inlineDateInvalid,
    "date-past": dict.inlineDatePast,
  }[e]);

  const localOf = (f: InlineFieldId) =>
    f === "name" ? props.name : f === "date" ? props.date : props.inviteText;

  function start(field: InlineFieldId) {
    setEditing(field); setDraft(localOf(field)); setError(null); setUndo(null);
  }

  async function patch(body: Record<string, string | null>): Promise<boolean> {
    const res = await hostFetch(`/api/events/${props.eventId}`, props.eventId, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    return res?.ok === true;
  }

  async function save() {
    if (!editing || busy) return;
    const field = editing;
    const checked = validateInlineField(field, draft);
    if (!checked.ok) { setError(errorText(checked.error)); return; }
    if (checked.localValue === localOf(field)) { setEditing(null); return; }
    setBusy(true); setError(null);
    const previous = localOf(field);
    if (await patch(checked.patch)) {
      props.onFieldSaved(field, checked.localValue);
      setUndo({ field, previous }); setEditing(null);
    } else setError(dict.inlineSaveFailed);
    setBusy(false);
  }

  async function runUndo() {
    if (!undo || busy) return;
    setBusy(true); setError(null);
    if (await patch(undoPatch(undo.field, undo.previous))) {
      props.onFieldSaved(undo.field, undo.previous); setUndo(null);
    } else setError(dict.inlineSaveFailed);
    setBusy(false);
  }

  const fieldLabel = (f: InlineFieldId) =>
    f === "name" ? dict.eventName : f === "date" ? dict.eventDate : dict.inviteText;

  function editor(field: InlineFieldId) {
    return (
      <span className="mt-2 block text-start">
        <input
          ref={inputRef}
          data-inline-input={field}
          type={field === "date" ? "datetime-local" : "text"}
          dir="auto"
          value={draft}
          maxLength={field === "name" ? 120 : field === "inviteText" ? 200 : undefined}
          aria-label={fieldLabel(field)}
          aria-invalid={error ? true : undefined}
          onChange={(e) => { setDraft(e.target.value); setError(null); }}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); void save(); }
            if (e.key === "Escape") { setEditing(null); setError(null); }
          }}
          className="min-h-11 w-full rounded-xl border px-3 py-2 text-base"
          style={{ background: props.theme.surface, borderColor: props.theme.gold, color: props.theme.ink }}
        />
        {field === "date" && draft !== props.date && (
          <span className="mt-1 block text-xs" style={{ color: props.theme.muted }}>
            {dict.timeChangeNotice}
          </span>
        )}
        {error && (
          <span role="alert" className="mt-1 block text-xs font-semibold" style={{ color: props.theme.burgundy }}>
            {error}
          </span>
        )}
        <span className="mt-2 flex gap-2">
          <button type="button" data-inline-save={field} disabled={busy} onClick={() => void save()}
            className="min-h-11 flex-1 rounded-full border px-4 py-2 text-sm font-bold disabled:opacity-50"
            style={{ borderColor: props.theme.gold, color: props.theme.ink }}>
            {dict.inlineSave}
          </button>
          <button type="button" disabled={busy}
            onClick={() => { setEditing(null); setError(null); }}
            className="min-h-11 flex-1 rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-50"
            style={{ borderColor: `${props.theme.gold}66`, color: props.theme.muted }}>
            {dict.cancel}
          </button>
        </span>
      </span>
    );
  }

  const tappable = "flex min-h-11 w-full cursor-pointer items-center justify-center rounded-lg px-2 py-1 text-center outline-offset-4 [overflow-wrap:anywhere] hover:underline focus-visible:outline-2";

  return (
    <aside className="chrome-card host-keep-card order-first p-5 lg:order-last lg:sticky lg:top-24" aria-label={dict.profilePreviewTitle}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="chrome-title text-base">{dict.profilePreviewTitle}</h2>
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}
          className="chrome-btn-secondary rounded-full px-3 py-1.5 text-xs font-semibold lg:hidden">
          {open ? dict.templatesPreviewClose : dict.profilePreviewTitle}
        </button>
      </div>
      <p className="chrome-ink-3 mt-1 text-xs">{dict.inlineEditHint}</p>
      <div className={open ? "mt-3" : "mt-3 hidden lg:block"}>
        <div className="invitation-paper border px-5 py-8 text-center"
          style={{ background: props.theme.bg, borderColor: `${props.theme.gold}44`, color: props.theme.ink }}>
          <span aria-hidden className="mx-auto block h-px w-12" style={{ background: props.theme.gold }} />
          {editing === "name" ? editor("name") : (
            <button type="button" data-inline-edit="name" onClick={() => start("name")}
              aria-label={dict.inlineEditLabel.replace("{field}", dict.eventName)}
              className={`${tappable} font-script mt-3 break-words leading-tight ${props.name.length > 40 ? "text-2xl" : "text-4xl"}`}>
              <bdi>{props.name || dict.profilePreviewEvent}</bdi>
            </button>
          )}
          {editing === "date" ? editor("date") : dateLine && (
            <button type="button" data-inline-edit="date" onClick={() => start("date")}
              aria-label={dict.inlineEditLabel.replace("{field}", dict.eventDate)}
              className={`${tappable} mt-2 text-sm`} style={{ color: props.theme.muted }}>
              <bdi>{dateLine}</bdi>
            </button>
          )}
          {editing === "inviteText" ? editor("inviteText") : (
            <button type="button" data-inline-edit="inviteText" onClick={() => start("inviteText")}
              aria-label={dict.inlineEditLabel.replace("{field}", dict.inviteText)}
              className={`${tappable} mt-2 text-sm`}>
              <bdi>{props.inviteText.trim() || dict.inlineAddText}</bdi>
            </button>
          )}
          {props.hallName && (
            <button type="button" data-inline-edit="venue"
              aria-label={dict.inlineVenueHint}
              onClick={() => document.querySelector("#settings-venue")
                ?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" })}
              className={`${tappable} mt-3 text-xs font-semibold tracking-wide`}
              style={{ color: eyebrowGold(props.theme) }}>
              <bdi>{props.hallName}</bdi>
            </button>
          )}
        </div>
        {undo && (
          <div className="mt-3 flex items-center justify-between gap-3" role="status">
            <p className="chrome-ink-2 text-xs">{dict.inlineSavedSameLink}</p>
            <button type="button" data-inline-undo disabled={busy} onClick={() => void runUndo()}
              className="chrome-btn-secondary min-h-11 shrink-0 rounded-full px-4 py-2 text-xs font-bold disabled:opacity-50">
              {dict.inlineUndo}
            </button>
          </div>
        )}
        {error && !editing && (
          <p role="alert" className="mt-2 text-xs font-semibold" style={{ color: props.theme.burgundy }}>{error}</p>
        )}
      </div>
    </aside>
  );
}
