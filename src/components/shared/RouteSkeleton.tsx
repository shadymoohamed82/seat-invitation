/**
 * Route loading skeletons (clarity slice C, audit F7) — one
 * content-shaped placeholder per organizer/trust route, so a cold
 * navigation answers "where am I" before data lands instead of
 * falling back to the generic arch card.
 *
 * Server-safe leaf: no hooks, no dictionary, no copy at all — the
 * shell language may not be known yet, so there is nothing to
 * translate and EN/AR purity cannot break. Every block is
 * decorative (aria-hidden); the <main> owns aria-busy. Wrapper
 * widths/padding copy the real page shells (home max-w-3xl,
 * dashboard rail offset lg:ps-72, settings max-w-6xl, templates
 * max-w-5xl, trust max-w-3xl) so the swap shifts nothing.
 * The .skeleton sweep (globals.css) is static under
 * prefers-reduced-motion. Guest/door routes never mount this.
 */
export type RouteSkeletonVariant =
  | "home" | "dashboard" | "guests" | "settings" | "duplicate"
  | "report" | "templates" | "hall-new" | "trust"
  | "event-new" | "profile" | "team" | "operator" | "sample" | "docs"
  | "pricing" | "studio" | "prepared" | "integrations"
  | "events" | "invite" | "door" | "recover" | "open" | "guest-view";

const B = ({ className = "" }: { className?: string }) => (
  <div aria-hidden="true" className={`skeleton ${className}`} />
);
const rows = (n: number) => Array.from({ length: n }, (_, i) => i);

/**
 * HostHeader shape (check11-c): the wayfinding pill bar first —
 * arch + brand, four labelled destinations, toggles — then crumbs
 * on deep routes, then eyebrow + title. The old skeleton skipped
 * the bar, so the real header landed with a jump and the loading
 * screen answered nothing about where you are. Copy-free blocks
 * only; widths mirror .wayfinding-bar (identity.css).
 */
function Header({ deep = false, bar = true }: { deep?: boolean; bar?: boolean }) {
  return (
    <>
      {bar && (
      <div data-skeleton-wayfinding className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-full border border-[var(--chrome-line)] bg-[var(--chrome-surface)] px-3 py-2">
        <div className="flex items-center gap-2 ps-2">
          <B className="h-6 w-6 rounded-lg" />
          <B className="hidden h-4 w-24 rounded-full sm:block" />
        </div>
        <div className="ms-auto flex gap-1 overflow-hidden">
          {rows(4).map((i) => (
            <B key={i} className="h-11 w-20 shrink-0 rounded-full sm:w-28" />
          ))}
        </div>
        <div className="flex shrink-0 gap-2">
          <B className="h-11 w-11 rounded-full" />
          <B className="h-11 w-20 rounded-full" />
        </div>
      </div>
      )}
      {deep && (
        <div data-skeleton-crumbs className="mt-4 flex items-center gap-2">
          <B className="h-3 w-20 rounded-full" />
          <B className="h-3 w-3 rounded-full" />
          <B className="h-3 w-32 rounded-full" />
          <B className="h-3 w-3 rounded-full" />
          <B className="h-3 w-16 rounded-full" />
        </div>
      )}
      <div className="mt-8">
        <B className="h-3 w-28 rounded-full" />
        <B className="mt-3 h-10 w-3/5 max-w-sm rounded-2xl" />
      </div>
    </>
  );
}

/** Pill nav row (home business nav / settings group nav). */
function Pills({ n }: { n: number }) {
  return (
    <div className="mt-6 flex gap-2 overflow-hidden">
      {rows(n).map((i) => (
        <B key={i} className="h-11 w-28 shrink-0 rounded-full" />
      ))}
    </div>
  );
}

/** Card with a title, a what-line and list rows (circle + 2 lines). */
function ListCard({ n = 3, className = "" }: { n?: number; className?: string }) {
  return (
    <section className={`chrome-card p-5 ${className}`}>
      <B className="h-7 w-44 rounded-xl" />
      <B className="mt-2 h-4 w-4/5 rounded-full" />
      <ul className="mt-4 space-y-4">
        {rows(n).map((i) => (
          <li key={i} className="flex items-center gap-4">
            <B className="h-11 w-11 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1">
              <B className="h-4 w-2/5 rounded-full" />
              <B className="mt-2 h-3 w-3/5 rounded-full" />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Form card: label + field pairs, one primary pill at the foot. */
function FormCard({ fields = 3, className = "" }: { fields?: number; className?: string }) {
  return (
    <section className={`chrome-card p-5 ${className}`}>
      {rows(fields).map((i) => (
        <div key={i} className={i ? "mt-5" : ""}>
          <B className="h-3 w-32 rounded-full" />
          <B className="mt-2 h-12 w-full rounded-2xl" />
        </div>
      ))}
      <B className="mt-6 h-12 w-44 rounded-full" />
    </section>
  );
}

/** Stat tiles row (dashboard tonight / report totals). */
function Stats({ n = 4 }: { n?: number }) {
  return (
    <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
      {rows(n).map((i) => (
        <section key={i} className="chrome-card p-5">
          <B className="h-9 w-16 rounded-xl" />
          <B className="mt-2 h-3 w-24 rounded-full" />
        </section>
      ))}
    </div>
  );
}

/**
 * Templates skeleton hero shapes, in launch-card order
 * (wedding, engagement, birthday, graduation). Fixed heights
 * copy globals.css .world-preview .world-hero (8.5rem,
 * arch-top 9.5rem with its .9rem top margin, frame-top 8rem
 * with its 1rem top margin) — never aspect-ratio: an
 * aspect-[5/2] hero scaled with card width (~178px desktop
 * vs the real fixed 136px) and shifted the shelf up on swap.
 */
const TEMPLATE_HERO_SHAPES = [
  "mt-[0.9rem] h-[9.5rem]",
  "h-[8.5rem]",
  "h-[8.5rem]",
  "mt-4 h-[8rem]",
] as const;

/** Detail30: public header shape (brand + sign-in + language),
 *  not the signed-in wayfinding pill — templates/pricing are
 *  stranger surfaces and the swap must shift nothing. */
function PublicHeaderSkeleton() {
  return (
    <div data-skeleton-public-header className="flex items-center justify-between gap-3">
      <div className="flex min-h-11 items-center gap-2">
        <B className="h-7 w-7 rounded-lg" />
        <B className="h-4 w-28 rounded-full" />
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <B className="h-11 w-24 rounded-full" />
        <B className="h-11 w-24 rounded-full" />
      </div>
    </div>
  );
}

export default function RouteSkeleton({
  variant,
  sections = 4,
}: {
  variant: RouteSkeletonVariant;
  /** Trust pages only: help has 4 sections, privacy 5. */
  sections?: number;
}) {
  switch (variant) {
    case "home":
      return (
        <main className="mx-auto max-w-3xl px-4 pt-8" aria-busy="true">
          <Header />
          <Pills n={6} />
          <ListCard className="mt-8" />
          <ListCard className="mt-6" n={2} />
          <div className="mt-6 grid gap-6 sm:grid-cols-2">
            <ListCard n={1} />
            <ListCard n={1} />
          </div>
        </main>
      );
    case "dashboard":
      return (
        <>
          {/* Rail placeholder (lg): same night column HostMenu fills. */}
          <div
            aria-hidden="true"
            className="fixed inset-y-0 start-0 z-50 hidden w-64 border-e border-[color-mix(in_srgb,var(--vivid)_35%,transparent)] bg-[var(--scene-deep)] px-3 py-5 lg:block"
          >
            {/* ArchMark + event name, mirroring the rail brand row. */}
            <div className="flex min-h-11 items-center gap-2 px-3">
              <B className="h-6 w-6 shrink-0 rounded-lg" />
              <B className="h-5 w-32 rounded-lg" />
            </div>
            {rows(6).map((i) => (
              <B key={i} className="mt-4 h-11 w-full rounded-xl" />
            ))}
          </div>
          <main
            className="host-interior chrome-bg min-h-screen px-4 pt-5 sm:px-6 lg:ps-72 lg:pt-8"
            aria-busy="true"
          >
            <Header bar={false} />
            {/* Home room shape: verdict + fact, one vivid action,
                Needs-you rows, bento room cards — not the deleted
                KPI tiles (DashboardSkeleton carries the same). */}
            <B className="mt-3 h-4 w-3/5 max-w-md rounded-full" />
            <B className="mt-6 h-12 w-full rounded-full" />
            <div className="mt-8 space-y-3">
              <B className="h-4 w-28 rounded-full" />
              <B className="h-11 w-full rounded-xl" />
              <B className="h-11 w-full rounded-xl" />
            </div>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <B className="h-24 rounded-2xl sm:col-span-2" />
              <B className="h-24 rounded-2xl" />
              <B className="h-24 rounded-2xl" />
            </div>
          </main>
        </>
      );
    case "guests":
      return (
        <main className="mx-auto max-w-3xl px-4 pt-8" aria-busy="true">
          <Header deep />
          <B className="mt-6 h-12 w-full rounded-full" />
          <div className="mt-4 flex gap-2 overflow-hidden">
            {rows(4).map((i) => (
              <B key={i} className="h-11 w-24 shrink-0 rounded-full" />
            ))}
          </div>
          <ListCard className="mt-6" n={5} />
        </main>
      );
    case "settings":
      return (
        <main
          className="host-interior chrome-bg min-h-screen px-5 pb-10 pt-10 sm:px-8 lg:pt-14"
          aria-busy="true"
        >
          <div className="mx-auto max-w-6xl">
            <Header deep />
            <Pills n={4} />
            <div className="mt-6 grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-14">
              <FormCard fields={4} />
              <section className="chrome-card hidden p-5 lg:block">
                <B className="h-64 w-full rounded-2xl" />
                <B className="mx-auto mt-4 h-4 w-3/5 rounded-full" />
                <B className="mx-auto mt-2 h-3 w-2/5 rounded-full" />
              </section>
            </div>
          </div>
        </main>
      );
    case "duplicate":
    case "hall-new":
      return (
        <main className="mx-auto max-w-3xl px-4 pt-8" aria-busy="true">
          <Header deep />
          {variant === "hall-new" && <B className="mt-8 h-44 w-full rounded-3xl" />}
          <FormCard className="mt-8" fields={variant === "hall-new" ? 2 : 3} />
        </main>
      );
    case "report":
      return (
        <main className="mx-auto max-w-3xl px-4 pb-16 pt-8" aria-busy="true">
          <Header deep />
          <Stats />
          <ListCard className="mt-6" n={4} />
        </main>
      );
    case "templates":
      // Detail30: mirrors the real gallery — public header,
      // centred title + lede, then cards in real order (name +
      // world line, preview, start pill). The old skeleton led
      // with the signed-in wayfinding pill and hero-first cards,
      // so arrival jumped (CLS) and answered "where am I" wrong.
      return (
        <main className="mx-auto max-w-5xl px-5 pb-20 pt-6" aria-busy="true">
          <PublicHeaderSkeleton />
          <B className="mx-auto mt-12 h-12 w-3/5 max-w-md rounded-2xl" />
          <B className="mx-auto mt-5 h-4 w-3/5 max-w-xl rounded-full" />
          <B className="mx-auto mt-2 h-4 w-2/5 max-w-md rounded-full" />
          <div data-skeleton-gallery className="mt-8 grid gap-6 min-[720px]:grid-cols-2">
            {rows(4).map((i) => (
              <section key={i} data-skeleton-card className="chrome-card overflow-hidden p-[1.1rem]">
                <B className="h-7 w-32 rounded-full" />
                <B className="mt-2 h-4 w-3/5 rounded-full" />
                <B className={`${TEMPLATE_HERO_SHAPES[i]} mt-4 w-full rounded-[18px]`} />
                <div className="px-5 pb-6 pt-4">
                  <B className="mx-auto h-4 w-24 rounded-full" />
                  <B className="mx-auto mt-3 h-9 w-3/5 rounded-full" />
                  <B className="mx-auto mt-3 h-4 w-2/5 rounded-full" />
                </div>
                <B className="h-11 w-44 rounded-full" />
              </section>
            ))}
          </div>
        </main>
      );
    case "pricing":
      // Detail30 (Lane E S2-5): pricing had no loading route and
      // fell back to the frame-only arch card. Shape = public
      // header, title, honesty arch card, two amount cards.
      return (
        <main className="mx-auto max-w-3xl px-5 pb-24 pt-6 sm:px-8" aria-busy="true">
          <PublicHeaderSkeleton />
          <B className="mt-8 h-11 w-44 rounded-2xl" />
          <B className="mt-3 h-4 w-4/5 max-w-xl rounded-full" />
          <section className="chrome-card mt-6 rounded-t-[2.5rem] p-5 pt-7 sm:p-6 sm:pt-8">
            <B className="mx-auto h-8 w-40 rounded-full" />
            <B className="mx-auto mt-3 h-4 w-4/5 rounded-full" />
            <B className="mx-auto mt-2 h-4 w-3/5 rounded-full" />
            <B className="mx-auto mt-5 h-[52px] w-44 rounded-full" />
          </section>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {rows(2).map((i) => (
              <section key={i} className="chrome-card p-5 sm:p-6">
                <B className="h-8 w-32 rounded-full" />
                <B className="mt-3 h-10 w-40 rounded-xl" />
                <B className="mt-3 h-4 w-full rounded-full" />
                <B className="mt-2 h-4 w-3/5 rounded-full" />
              </section>
            ))}
          </div>
        </main>
      );
    case "event-new":
      return (
        <main className="mx-auto max-w-3xl px-4 pb-16 pt-8" aria-busy="true">
          <Header deep />
          <Pills n={4} />
          <FormCard className="mt-8" fields={4} />
        </main>
      );
    case "profile":
    case "team":
      return (
        <main className="mx-auto max-w-3xl px-4 pb-16 pt-8" aria-busy="true">
          <Header deep />
          <FormCard className="mt-8" fields={2} />
          <ListCard className="mt-6" />
        </main>
      );
    case "operator":
      return (
        <main className="mx-auto max-w-5xl px-4 pb-16 pt-8" aria-busy="true">
          <Header />
          <Stats />
          <ListCard className="mt-6" n={4} />
        </main>
      );
    case "sample":
      return (
        <main className="mx-auto max-w-3xl px-5 pb-20 pt-6" aria-busy="true">
          <PublicHeaderSkeleton />
          <B className="mx-auto mt-8 h-3 w-40 rounded-full" />
          <B className="mx-auto mt-3 h-11 w-3/5 max-w-sm rounded-2xl" />
          <div className="mx-auto mt-10 max-w-md">
            <B className="h-[32rem] w-full rounded-[2rem]" />
            <B className="mx-auto mt-6 h-12 w-56 rounded-full" />
          </div>
        </main>
      );
    case "docs":
      return (
        <main className="mx-auto max-w-6xl px-4 pb-16 pt-8" aria-busy="true">
          <Header />
          <div className="mt-8 grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
            <ListCard n={5} className="hidden lg:block" />
            <ListCard n={4} />
          </div>
        </main>
      );
    case "studio":
      // Studio shape: nav pill, eyebrow+title+what, then steps
      // beside the guest preview (preview under steps on phone,
      // exactly where StudioClient puts it) — no jump on swap.
      return (
        <main className="room-interior mx-auto max-w-6xl px-4 pb-40 pt-4 sm:pt-6 lg:pb-16" aria-busy="true">
          <B className="h-11 w-full rounded-full" />
          <div className="mt-6 max-w-2xl">
            <B className="h-3 w-28 rounded-full" />
            <B className="mt-3 h-10 w-3/5 max-w-sm rounded-2xl" />
            <B className="mt-3 h-4 w-4/5 rounded-full" />
          </div>
          <div className="mt-8 grid items-start gap-8 lg:grid-cols-[1fr_380px]">
            <div className="space-y-3">
              {rows(5).map((i) => (
                <B key={i} className={i === 0 ? "h-56 w-full rounded-2xl" : "h-14 w-full rounded-2xl"} />
              ))}
            </div>
            <div data-skeleton-studio-preview className="mx-auto w-full max-w-[390px]">
              <B className="h-[28rem] w-full rounded-[2rem]" />
              <B className="mx-auto mt-4 h-11 w-48 rounded-full" />
            </div>
          </div>
        </main>
      );
    case "prepared":
    case "integrations":
      return (
        <main className="room-interior mx-auto max-w-3xl px-4 pb-16 pt-8" aria-busy="true">
          <Header deep />
          <ListCard className="mt-8" />
          <ListCard className="mt-6" n={2} />
        </main>
      );
    // Lane E S2-5 (Detail30-D): events = occasion list;
    // invite = sealed invitation + one action; door = search +
    // guest rows (operational, never cinematic). Guest/door
    // routes mount their own shapes (Lane C); these variants
    // serve any future mount of this component there.
    case "events":
      return (
        <main className="mx-auto max-w-3xl px-4 pb-16 pt-8" aria-busy="true">
          <Header /><Stats n={3} /><ListCard className="mt-6" n={4} />
        </main>
      );
    case "invite":
      return (
        <main className="mx-auto max-w-md px-5 pb-20 pt-10" aria-busy="true">
          <B className="h-[30rem] w-full rounded-[2rem]" />
          <B className="mx-auto mt-6 h-12 w-56 rounded-full" />
        </main>
      );
    case "door":
      return (
        <main className="mx-auto max-w-2xl px-4 pb-16 pt-6" aria-busy="true">
          <B className="h-14 w-full rounded-2xl" />
          <ListCard className="mt-4" n={5} />
        </main>
      );
    // Identity34: the three rendered routes that had no own
    // loading (generic arch flash). Shapes copy the real shells:
    // recover = toggles + centred form card; open = organizer
    // header + funnel card; guest-view = sealed invitation.
    case "recover":
      return (
        <main className="mx-auto max-w-xl px-4 pb-16 pt-6" aria-busy="true">
          <div className="flex items-start justify-between gap-4">
            <div>
              <B className="h-3 w-28 rounded-full" />
              <B className="mt-2 h-10 w-56 max-w-[60vw] rounded-2xl" />
            </div>
            <div className="flex shrink-0 gap-2">
              <B className="h-11 w-11 rounded-full" />
              <B className="h-11 w-20 rounded-full" />
            </div>
          </div>
          <FormCard className="mt-8" fields={2} />
        </main>
      );
    case "open":
      return (
        <main className="mx-auto max-w-3xl px-4 pb-16 pt-8" aria-busy="true">
          <Header deep />
          <FormCard className="mt-8" fields={3} />
          <ListCard className="mt-6" n={2} />
        </main>
      );
    case "guest-view":
      return (
        <main className="mx-auto max-w-md px-5 pb-20 pt-10" aria-busy="true">
          <B className="h-[30rem] w-full rounded-[2rem]" />
          <B className="mx-auto mt-6 h-12 w-56 rounded-full" />
        </main>
      );
    case "trust":
      return (
        <main className="mx-auto max-w-3xl px-5 pb-24 pt-6 sm:px-8" aria-busy="true">
          {/* Identity34: TrustShell renders the public header —
              the skeleton must too, or arrival jumps. */}
          <PublicHeaderSkeleton />
          <B className="mt-10 h-3 w-28 rounded-full" />
          <B className="mt-3 h-11 w-2/3 max-w-md rounded-2xl" />
          <B className="mt-3 h-4 w-4/5 rounded-full" />
          <div className="mt-10 space-y-8">
            {rows(sections).map((i) => (
              <section key={i} className="chrome-card p-5 sm:p-6">
                <B className="h-7 w-48 rounded-xl" />
                <B className="mt-3 h-4 w-full max-w-xl rounded-full" />
                <B className="mt-2 h-4 w-3/5 max-w-xl rounded-full" />
              </section>
            ))}
          </div>
        </main>
      );
  }
}
