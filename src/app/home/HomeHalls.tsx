import Link from "next/link";
import type { Dict } from "@/lib/i18n";

/**
 * "My halls" division shell on /home (Details Wave 2, Slice 4;
 * audit T3 + hall-owner round: the division lands now so the
 * library has its home before it grows).
 *
 * Honest shell only: no saved-hall data exists yet, so this
 * shows the empty state and the one real next action (start an
 * event, pick its hall there) — never fake hall cards, never a
 * dead "Add my hall" button promising a flow that is not built.
 * The full my-halls home (photo, twin, setups, calendar,
 * save-from-event) is its own later round; when it lands, the
 * cards replace this empty state in this same division slot.
 */
export default function HomeHalls({ dict }: { dict: Dict }) {
  return (
    <section
      className="mt-10 rounded-2xl border p-5"
      style={{ borderColor: "#C9A22744" }}
      aria-label={dict.homeHallsTitle}
    >
      <h2 className="font-serif text-2xl font-semibold">
        {dict.homeHallsTitle}
      </h2>
      <p className="mt-1 text-sm leading-relaxed opacity-70">
        {dict.homeHallsEmpty}
      </p>
      <Link
        href="/events/new"
        className="mt-3 inline-block rounded-full border px-4 py-2 text-sm font-bold"
        style={{ borderColor: "#C9A22788" }}
      >
        {dict.homeHallsAction}
      </Link>
    </section>
  );
}
