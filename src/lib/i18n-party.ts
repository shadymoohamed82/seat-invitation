/**
 * Party/day counters in plain words (agentic6 slice A; extracted
 * from i18n-core for the file-size ratchet — imports the dict
 * registry one-way, no cycle back).
 */
import { dicts } from "./i18n-core";
import type { Lang } from "./i18n-core";

/**
 * Party counters in plain words (agentic6 slice A, Shady: a bare
 * stepper number left a solo guest asking whether "1" meant just
 * them or them plus one). The echo under every party stepper says
 * who is counted: 1 = "Just you" / "انت بس", 2 = "You and 1 more
 * person" / "انت وواحد كمان", never a naked "+1".
 */
export function formatPartyEcho(count: number, lang: Lang): string {
  const d = dicts[lang];
  if (count <= 0) return d.partyEchoNone;
  if (count === 1) return d.partyEchoOne;
  if (count === 2) return d.partyEchoTwo;
  return d.partyEchoMany.replace("{n}", String(count - 1));
}

/**
 * A party total as ONE count with the right Arabic form (dual for
 * 2, plural 3-10, accusative singular 11+): "2 people" / "شخصان",
 * "5 people" / "5 أشخاص". Replaces the old double count on the
 * entry card and door ("Party of 2 - Sara + 1" said the same fact
 * twice, in two different numbers).
 */
export function formatPartyPeople(count: number, lang: Lang): string {
  const d = dicts[lang];
  if (count === 1) return d.partyPeopleOne;
  if (count === 2) return d.partyPeopleTwo;
  if (lang === "ar" && count >= 3 && count <= 10)
    return d.partyPeopleFew.replace("{n}", String(count));
  return d.partyPeopleMany.replace("{n}", String(count));
}

/**
 * Countdown days with a real singular/dual: "1 day to go" (never
 * "1 days"), "باقي يوم واحد" / "باقي يومين" / "باقي 5 أيام" /
 * "باقي 20 يوم", and the day itself named instead of "0 days".
 */
export function formatDaysToGo(days: number, lang: Lang): string {
  const d = dicts[lang];
  if (days <= 0) return d.daysToGoToday;
  if (days === 1) return d.daysToGoOne;
  if (days === 2) return d.daysToGoTwo;
  if (lang === "ar" && days >= 3 && days <= 10)
    return d.daysToGoFew.replace("{days}", String(days));
  return d.daysToGoMany.replace("{days}", String(days));
}

