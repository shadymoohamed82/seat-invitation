import Link from "next/link";
import type { Dict } from "@/lib/i18n";
import type { HallSummary } from "@/lib/shared/hall-asset";
import { hallIdentity } from "@/lib/shared/hall-identity";
import HallIdentityCard from "@/components/HallIdentityCard";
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
      style={{ borderColor: "var(--gold-hairline)" }}
      aria-label={dict.homeHallsTitle}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-serif text-2xl font-semibold">{dict.homeHallsTitle}</h2>
        <Link
          href="/halls/new"
          className="rounded-full border px-4 py-2 text-sm font-bold"
          style={{ borderColor: "var(--gold-hairline-solid)" }}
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
            // R2-2: my-halls cards are the same identity card as
            // every picker — one name (language-matched), city,
            // capacity, own photo/colours; setups/nights/one-tap
            // ride in the footer.
            <HallIdentityCard
              key={hall.id}
              venue={{
                id: hall.id,
                name: hallIdentity(hall, lang).name,
                nameAr: hall.nameAr,
                city: hall.city,
                capacity: hall.capacity,
                isCustom: true,
              }}
              lang={lang}
              guestsLabel={dict.guests}
              photoUrl={hall.photoUrl}
              footer={
                <>
                  <span className="mt-1 block text-sm opacity-80">
                    {hall.setups.length === 1
                      ? dict.homeHallSetupOne
                      : dict.homeHallSetups.replace("{count}", String(hall.setups.length))}
                    {" · "}
                    {hall.pastNights === 1
                      ? dict.homeHallPastNightOne
                      : dict.homeHallPastNights.replace("{count}", String(hall.pastNights))}
                  </span>
                  <span className="mt-1 block text-sm opacity-70">
                    {hall.nextNight
                      ? dict.homeHallNextNight
                          .replace("{name}", hall.nextNight.name)
                          .replace("{date}", hall.nextNight.date.slice(0, 10))
                      : dict.homeHallNoNightsYet}
                  </span>
                  <span className="mt-3 block">
                    <HallOneTap hall={hall} dict={dict} lang={lang} />
                  </span>
                </>
              }
            />
          ))}
        </div>
      )}
    </section>
  );
}
