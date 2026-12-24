import Link from "next/link";
import type { Dict } from "@/lib/i18n";
import type { HallSummary } from "@/lib/shared/hall-asset";
import { hallIdentity } from "@/lib/shared/hall-identity";
import HallIdentityCard from "@/components/HallIdentityCard";
import HallOneTap from "./HallOneTap";
import HomeAssetRow from "./HomeAssetRow";

/**
 * "My halls" on the account home (Design42 S5): one asset row
 * (first hall named on the row) opening the real gallery — each
 * hall card shows photo, capacity, setups and past nights, with
 * its one-tap verb inside the opened row, never gold on the
 * closed home. Empty state teaches and links the standalone
 * builder; never fake cards, never price/lock copy.
 */
export default function HomeHalls({
  dict, lang = "en", halls = [],
}: {
  dict: Dict;
  lang?: "en" | "ar";
  halls?: HallSummary[];
}) {
  const first = halls[0];
  return (
    <HomeAssetRow
      id="my-halls"
      asset="halls"
      title={dict.homeHallsTitle}
      fact={first ? <bdi>{hallIdentity(first, lang).name}</bdi> : dict.homeHallsEmpty}
    >
      <p>
        <Link
          href="/halls/new"
          className="inline-flex min-h-11 items-center rounded-full border px-4 py-2 text-sm font-bold"
          style={{ borderColor: "var(--gold-hairline-solid)" }}
        >
          {dict.homeHallsAction}
        </Link>
      </p>
      {halls.length === 0 ? null : (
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
    </HomeAssetRow>
  );
}
