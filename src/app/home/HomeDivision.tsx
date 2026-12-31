"use client";

/**
 * /home division (Details Wave 2, Slice 4 — audit Screen D):
 * search above the cards, an Upcoming | Finished segmented
 * control with honest counts, then — in division order — the
 * Upcoming panel, My templates, My halls, and the Finished
 * panel. Templates sit above Finished (the reuse primitive
 * before the archive, D14); Finished is one tap away, never
 * mixed into Upcoming.
 *
 * The cards themselves are rendered by the server page and
 * handed in as nodes with their search text: counts stay
 * server-fresh, this component only chooses what is visible.
 * Search filters BOTH lists (tab counts become match counts),
 * so a finished night is findable without guessing its tab.
 * Nothing here sends anything; the query never leaves the page.
 */
import { useMemo, useState, type ReactNode } from "react";
import { matchesSearchText } from "./home-division";

export interface HomeDivisionItem {
  id: string;
  searchText: string;
  node: ReactNode;
  /** Private client label (Wave 3 Slice 4) — filter chip value. */
  clientLabel?: string | null;
}

export interface HomeDivisionLabels {
  upcoming: string;
  finished: string;
  searchLabel: string;
  searchPlaceholder: string;
  clear: string;
  noUpcoming: string;
  noFinished: string;
  noResults: string;
  allClients?: string;
}

type HomeTab = "upcoming" | "finished";

function EventPanel({
  tab,
  items,
  emptyLabel,
  searching,
  noResultsLabel,
  clearLabel,
  onClear,
  active,
}: {
  tab: HomeTab;
  items: HomeDivisionItem[];
  emptyLabel: string;
  searching: boolean;
  noResultsLabel: string;
  clearLabel: string;
  onClear: () => void;
  active: boolean;
}) {
  return (
    <section
      id={`home-panel-${tab}`}
      role="tabpanel"
      aria-labelledby={`home-tab-${tab}`}
      hidden={!active}
      className="mt-6"
    >
      {items.length === 0 ? (
        /* Carbon/NN/g: first-use empty teaches; no-results is a
           different state and carries its way out (clear). */
        <div data-home-empty={searching ? "no-results" : "first-use"} className="chrome-card p-5">
          <p className="text-sm font-semibold leading-relaxed">
            {searching ? noResultsLabel : emptyLabel}
          </p>
          {searching && (
            <button type="button" onClick={onClear} className="chrome-btn-secondary mt-3 px-4 py-2 text-sm">
              {clearLabel}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <div key={item.id}>{item.node}</div>
          ))}
        </div>
      )}
    </section>
  );
}

export default function HomeDivision({
  labels,
  upcoming,
  finished,
  templates,
  halls,
}: {
  labels: HomeDivisionLabels;
  upcoming: HomeDivisionItem[];
  finished: HomeDivisionItem[];
  /** My templates section (server-rendered slot). */
  templates: ReactNode;
  /** My halls division shell (server-rendered slot). */
  halls: ReactNode;
}) {
  const [tab, setTab] = useState<HomeTab>("upcoming");
  const [query, setQuery] = useState("");
  const [labelFilter, setLabelFilter] = useState<string | null>(null);
  const clientLabels = useMemo(
    () =>
      [
        ...new Set(
          [...upcoming, ...finished]
            .map((i) => i.clientLabel)
            .filter((l): l is string => Boolean(l)),
        ),
      ].sort(),
    [upcoming, finished],
  );
  const byLabel = (items: HomeDivisionItem[]) =>
    labelFilter === null
      ? items
      : items.filter((i) => i.clientLabel === labelFilter);
  const searching = query.trim().length > 0 || labelFilter !== null;
  const shownUpcoming = useMemo(
    () =>
      byLabel(upcoming).filter((i) => matchesSearchText(i.searchText, query)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [upcoming, query, labelFilter],
  );
  const shownFinished = useMemo(
    () =>
      byLabel(finished).filter((i) => matchesSearchText(i.searchText, query)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [finished, query, labelFilter],
  );

  const tabButton = (value: HomeTab, label: string, count: number) => (
    <button
      type="button"
      role="tab"
      id={`home-tab-${value}`}
      aria-selected={tab === value}
      aria-controls={`home-panel-${value}`}
      onClick={() => setTab(value)}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          setTab(value === "upcoming" ? "finished" : "upcoming");
        }
      }}
      className={`min-h-11 flex-1 rounded-full px-4 py-2 text-sm font-bold tracking-wide ${
        tab === value
          ? "chrome-btn-secondary underline underline-offset-4"
          : "chrome-ink-2"
      }`}
    >
      {label} · {count}
    </button>
  );

  return (
    <>
      <label htmlFor="home-events-search" className="mt-6 block text-sm font-bold">
        {labels.searchLabel}
      </label>
      <div className="relative mt-2">
        <input
          id="home-events-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={labels.searchPlaceholder}
          aria-label={labels.searchLabel}
          className="min-h-11 w-full rounded-full border px-4 py-2 pe-12 text-sm"
          style={{ borderColor: "var(--chrome-line-strong)" }}
        />
        {searching && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label={labels.clear}
            className="chrome-ink-2 absolute end-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-base"
          >
            ×
          </button>
        )}
      </div>

      {clientLabels.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {[null, ...clientLabels].map((label) => (
            <button
              key={label ?? "__all"}
              type="button"
              aria-pressed={labelFilter === label}
              onClick={() => setLabelFilter(label)}
              className={`min-h-11 rounded-full border px-4 py-2 text-sm font-bold ${
                labelFilter === label ? "chrome-btn-secondary underline underline-offset-4" : "chrome-ink-2"
              }`}
              style={{ borderColor: "var(--chrome-line-strong)" }}
            >
              {label === null ? (labels.allClients ?? "") : <bdi>{label}</bdi>}
            </button>
          ))}
        </div>
      )}

      <div
        role="tablist"
        aria-label={`${labels.upcoming} / ${labels.finished}`}
        className="mt-4 flex gap-1 rounded-full border p-1"
        style={{ borderColor: "var(--chrome-line-strong)" }}
      >
        {tabButton("upcoming", labels.upcoming, shownUpcoming.length)}
        {tabButton("finished", labels.finished, shownFinished.length)}
      </div>

      <EventPanel
        tab="upcoming"
        items={shownUpcoming}
        emptyLabel={labels.noUpcoming}
        searching={searching}
        noResultsLabel={labels.noResults}
        clearLabel={labels.clear}
        onClear={() => { setQuery(""); setLabelFilter(null); }}
        active={tab === "upcoming"}
      />

      {templates}
      {halls}

      <EventPanel
        tab="finished"
        items={shownFinished}
        emptyLabel={labels.noFinished}
        searching={searching}
        noResultsLabel={labels.noResults}
        clearLabel={labels.clear}
        onClear={() => { setQuery(""); setLabelFilter(null); }}
        active={tab === "finished"}
      />
    </>
  );
}
