import Link from "next/link";
import type { Dict } from "@/lib/i18n";
import { hallDisplayName, type HallSummary } from "@/lib/shared/hall-asset";
import HallOneTap from "./HallOneTap";

/**
 * "My halls" home (Wave 3 Slice 3; audit T3 + Screen S3 division:
 * Ready templates / My templates / My halls). The Wave 2 shell is
 * replaced in its same division slot by the real gallery: each
 * hall card shows photo, capacity, setups and past nights, with
 * the one gold verb — New event in this hall. Empty state teaches
 * and links the standalone builder; never fake cards, never a
 * dead button, never price/lock copy.
 */
export default function HomeHalls({
  dict, lang = "en", halls = [],
}: {
  dict: Dict;
  lang?: "en" | "ar";
  halls?: HallSummary[];
}) {
  return (
    <section
      id="my-halls"
      className="mt-10 scroll-mt-8 rounded-2xl border p-5"
      style={{ borderColor: "#C9A22744" }}
      aria-label={dict.homeHallsTitle}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-serif text-2xl font-semibold">{dict.homeHallsTitle}</h2>
        <Link
          href="/halls/new"
          className="rounded-full border px-4 py-2 text-sm font-bold"
          style={{ borderColor: "#C9A22788" }}
        >
          {dict.homeHallsAction}
        </Link>
      </div>
      {halls.length === 0 ? (
        <p className="mt-2 text-sm leading-relaxed opacity-70">
          {dict.homeHallsEmpty}
        </p>
      ) : (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {halls.map((hall) => (
            <article
              key={hall.id}
              className="overflow-hidden rounded-2xl border"
              style={{ borderColor: "#C9A22744" }}
            >
              {hall.photoUrl ? (
                // Owner-scoped photo route (cookie auth); plain img so
                // the private bytes never enter the image optimizer.
                <img
                  src={hall.photoUrl}
                  alt={hallDisplayName(hall, lang)}
                  className="h-36 w-full object-cover"
                  loading="lazy"
                />
              ) : null}
              <div className="p-4">
                <h3 className="font-serif text-xl font-semibold">
                  <bdi>{hallDisplayName(hall, lang)}</bdi>
                </h3>
                <p className="mt-1 text-sm opacity-80">
                  {dict.homeHallSeats.replace("{count}", String(hall.capacity))}
                  {" · "}
                  {hall.setups.length === 1
                    ? dict.homeHallSetupOne
                    : dict.homeHallSetups.replace("{count}", String(hall.setups.length))}
                  {" · "}
                  {hall.pastNights === 1
                    ? dict.homeHallPastNightOne
                    : dict.homeHallPastNights.replace("{count}", String(hall.pastNights))}
                </p>
                <p className="mt-1 text-sm opacity-70">
                  {hall.nextNight
                    ? dict.homeHallNextNight
                        .replace("{name}", hall.nextNight.name)
                        .replace("{date}", hall.nextNight.date.slice(0, 10))
                    : dict.homeHallNoNightsYet}
                </p>
                <div className="mt-3">
                  <HallOneTap hall={hall} dict={dict} lang={lang} />
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
