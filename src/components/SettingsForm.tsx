"use client";

/**
 * Event settings (v1.2 — P0-4): everything a buyer used to need code
 * for, editable after creation — event name and date, meal options
 * (English + Arabic name each), invitation text, extra RSVP questions,
 * and the theme. No code, no redeploy.
 *
 * Host-only: the page shows the HostGate without a valid host secret,
 * and saving sends the secret as ?host=.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { ErrorNotice } from "@/components/ui";
import HostGate from "@/components/dashboard/HostGate";
import { withHost } from "@/lib/host-client";
import type { Event, Venue, VenueTheme } from "@/lib/types";

/** ISO date-time → the "YYYY-MM-DDTHH:mm" a datetime-local input needs. */
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function SettingsForm({
  eventId,
  venues,
}: {
  eventId: string;
  venues: Venue[];
}) {
  const { dict } = useLang();
  const [event, setEvent] = useState<Event | null>(null);
  const [host, setHost] = useState<boolean | null>(null);
  const [hasHostSecret, setHasHostSecret] = useState(false);
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [meals, setMeals] = useState<{ en: string; ar: string }[]>([]);
  const [inviteText, setInviteText] = useState("");
  const [questions, setQuestions] = useState<string[]>([]);
  const [themeKey, setThemeKey] = useState<string>("venue");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [notice, setNotice] = useState<{
    title: string;
    reason?: string;
    action?: string;
  } | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(withHost(`/api/events/${eventId}`, eventId), {
      cache: "no-store",
    });
    if (!res.ok) return;
    const data = await res.json();
    const ev = data.event as Event;
    setEvent(ev);
    setHost(data.host === true);
    setHasHostSecret(data.hasHostSecret === true);
    setName(ev.name);
    setDate(toLocalInput(ev.date));
    setMeals(
      ev.mealOptions.map((en, i) => ({ en, ar: ev.mealOptionsAr[i] ?? "" })),
    );
    setInviteText(ev.inviteText ?? "");
    setQuestions(ev.customQuestions);
    // Which theme is active: the override's venue, or the venue default.
    const overrideId = venues.find(
      (v) => ev.themeOverride && JSON.stringify(v.theme) === JSON.stringify(ev.themeOverride),
    )?.id;
    setThemeKey(overrideId ?? "venue");
  }, [eventId, venues]);

  useEffect(() => {
    load();
  }, [load]);

  async function save() {
    const mealOptions = meals.map((m) => m.en.trim()).filter(Boolean);
    if (mealOptions.length < 1) {
      setNotice({
        title: dict.errorTitle,
        reason: "At least one meal option is required — the guest picks one when they confirm.",
        action: dict.errorNext,
      });
      return;
    }
    setSaving(true);
    setSaved(false);
    setNotice(null);
    try {
      const themeOverride =
        themeKey === "venue"
          ? null
          : (venues.find((v) => v.id === themeKey)?.theme ?? null);
      const res = await fetch(withHost(`/api/events/${eventId}`, eventId), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          date,
          mealOptions,
          mealOptionsAr: meals.map((m) => m.ar.trim()),
          inviteText: inviteText.trim() || null,
          customQuestions: questions.map((q) => q.trim()).filter(Boolean),
          themeOverride,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          title: dict.errorTitle,
          reason: data.error ?? dict.errorWhy,
          action: dict.errorNext,
        });
        return;
      }
      setSaved(true);
      await load();
    } catch {
      setNotice({
        title: dict.errorTitle,
        reason: dict.errorWhy,
        action: dict.errorNext,
      });
    } finally {
      setSaving(false);
    }
  }

  if (host === false) {
    return (
      <HostGate
        eventId={eventId}
        hasHostSecret={hasHostSecret}
        eventName={event?.name ?? ""}
        onUnlock={() => load()}
      />
    );
  }
  if (!event) {
    return (
      <main className="mx-auto max-w-3xl px-4 pt-16 text-center">
        <p>{dict.loading}</p>
      </main>
    );
  }

  const venue = venues.find((v) => v.id === event.venueId);
  const theme: VenueTheme = event.themeOverride ?? venue?.theme ?? venues[0].theme;

  return (
    <main
      className="min-h-screen px-4 pb-16 pt-6"
      style={{ background: theme.bg, color: theme.ink }}
    >
      <div className="mx-auto max-w-3xl">
        <header className="flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow" style={{ color: theme.gold }}>
              {event.name}
            </p>
            <h1 className="font-serif mt-1 text-4xl font-semibold">{dict.eventSettings}</h1>
          </div>
          <LanguageToggle />
        </header>

        <p className="mt-4">
          <Link href={`/events/${eventId}`} className="text-sm underline">
            ← {dict.backToDashboard}
          </Link>
        </p>

        {notice && (
          <div className="mt-4">
            <ErrorNotice
              title={notice.title}
              reason={notice.reason}
              action={notice.action}
              onDismiss={() => setNotice(null)}
            />
          </div>
        )}
        {saved && (
          <p className="mt-4 rounded-xl border bg-white/70 p-3 text-sm font-semibold" style={{ borderColor: `${theme.gold}66` }}>
            ✓ {dict.settingsSaved}
          </p>
        )}

        <div className="mt-6 space-y-6 rounded-2xl border bg-white/60 p-5" style={{ borderColor: `${theme.gold}44` }}>
          <label className="block">
            <span className="eyebrow opacity-70">{dict.eventName}</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-2 w-full rounded-xl border bg-white px-4 py-3 font-serif text-xl"
              style={{ borderColor: `${theme.gold}66` }}
            />
          </label>

          <label className="block">
            <span className="eyebrow opacity-70">{dict.eventDate}</span>
            <input
              type="datetime-local"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-2 w-full rounded-xl border bg-white px-4 py-3"
              style={{ borderColor: `${theme.gold}66` }}
            />
          </label>

          <div className="block">
            <span className="eyebrow opacity-70">{dict.mealOptions}</span>
            <div className="mt-2 space-y-2">
              {meals.map((meal, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    value={meal.en}
                    onChange={(e) =>
                      setMeals(meals.map((m, j) => (j === i ? { ...m, en: e.target.value } : m)))
                    }
                    placeholder="Meat"
                    aria-label={`${dict.mealOptions} (English)`}
                    className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
                    style={{ borderColor: `${theme.gold}66` }}
                  />
                  <input
                    value={meal.ar}
                    onChange={(e) =>
                      setMeals(meals.map((m, j) => (j === i ? { ...m, ar: e.target.value } : m)))
                    }
                    placeholder={dict.mealNameAr}
                    aria-label={dict.mealNameAr}
                    dir="rtl"
                    className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
                    style={{ borderColor: `${theme.gold}66` }}
                  />
                  <button
                    type="button"
                    onClick={() => setMeals(meals.filter((_, j) => j !== i))}
                    disabled={meals.length <= 1}
                    className="shrink-0 rounded-full border px-3 py-2 text-xs font-semibold disabled:opacity-40"
                    style={{ borderColor: `${theme.gold}88` }}
                    aria-label={dict.remove}
                  >
                    {dict.remove}
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setMeals([...meals, { en: "", ar: "" }])}
              disabled={meals.length >= 6}
              className="mt-2 rounded-full border px-4 py-2 text-xs font-semibold disabled:opacity-40"
              style={{ borderColor: `${theme.gold}88` }}
            >
              + {dict.addMeal}
            </button>
          </div>

          <label className="block">
            <span className="eyebrow opacity-70">{dict.inviteText}</span>
            <input
              value={inviteText}
              onChange={(e) => setInviteText(e.target.value)}
              placeholder={dict.inviteTextHint}
              maxLength={200}
              className="mt-2 w-full rounded-xl border bg-white px-4 py-3 text-sm"
              style={{ borderColor: `${theme.gold}66` }}
            />
            <span className="mt-1 block text-xs opacity-60">{dict.inviteTextHint}</span>
          </label>

          <div className="block">
            <span className="eyebrow opacity-70">{dict.customQuestions}</span>
            <span className="mt-1 block text-xs opacity-60">{dict.customQuestionsHint}</span>
            <div className="mt-2 space-y-2">
              {questions.map((q, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    value={q}
                    onChange={(e) =>
                      setQuestions(questions.map((x, j) => (j === i ? e.target.value : x)))
                    }
                    placeholder={dict.questionPlaceholder}
                    className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
                    style={{ borderColor: `${theme.gold}66` }}
                  />
                  <button
                    type="button"
                    onClick={() => setQuestions(questions.filter((_, j) => j !== i))}
                    className="shrink-0 rounded-full border px-3 py-2 text-xs font-semibold"
                    style={{ borderColor: `${theme.gold}88` }}
                    aria-label={dict.remove}
                  >
                    {dict.remove}
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setQuestions([...questions, ""])}
              disabled={questions.length >= 4}
              className="mt-2 rounded-full border px-4 py-2 text-xs font-semibold disabled:opacity-40"
              style={{ borderColor: `${theme.gold}88` }}
            >
              + {dict.addQuestion}
            </button>
          </div>

          <div className="block">
            <span className="eyebrow opacity-70">{dict.eventTheme}</span>
            <span className="mt-1 block text-xs opacity-60">{dict.themeHint}</span>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setThemeKey("venue")}
                className="rounded-full border px-4 py-2 text-sm font-semibold"
                style={{
                  borderColor: themeKey === "venue" ? theme.gold : `${theme.gold}44`,
                  background: themeKey === "venue" ? `${theme.gold}22` : undefined,
                }}
              >
                {dict.themeVenueDefault}
                {venue ? ` (${venue.name})` : ""}
              </button>
              {venues.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setThemeKey(v.id)}
                  className="flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold"
                  style={{
                    borderColor: themeKey === v.id ? theme.gold : `${theme.gold}44`,
                    background: themeKey === v.id ? `${theme.gold}22` : undefined,
                  }}
                >
                  <span
                    className="inline-block h-3 w-3 rounded-full border"
                    style={{ background: v.theme.bg, borderColor: v.theme.gold }}
                  />
                  {v.name}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={save}
            disabled={saving || !name.trim() || !date}
            className="btn-gold w-full rounded-full px-5 py-3.5 text-sm font-bold tracking-wide disabled:opacity-50"
          >
            {saving ? dict.loading : dict.saveSettings}
          </button>
        </div>
      </div>
    </main>
  );
}
