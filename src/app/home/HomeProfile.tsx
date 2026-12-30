import Link from "next/link";
import type { Dict, Lang } from "@/lib/i18n";
import type { OrganizerProfile } from "@/features/organizer";
import {
  organizerMonogram,
  resolveDisplayName,
  resolveOrganizationName,
} from "@/features/organizer";

/**
 * "Your organizer profile" on the Organizer Home (Phase 4, O4).
 *
 * The profile's front door, not its editor: one compact card that
 * shows what the organizer's identity IS right now — mark, name,
 * organization, whether it shows on invitations — and links to the
 * full editor at /home/profile. The editor is a separate page
 * because the form (names in two scripts, logo, contact, colour,
 * defaults, show switch, live preview) is far too large for a
 * section on a page whose job is listing events.
 *
 * Unlike "My templates", this section NEVER hides when empty: a
 * host with no profile yet needs to discover it. The empty state
 * says what the profile is for and links to set it up.
 *
 * The demo has no organizer and no profile, so nothing here can
 * ever show a real organizer's identity on it — this section reads
 * the signed-in account's own row only.
 */
export default function HomeProfile({
  profile,
  dict,
  lang,
  personal = false,
}: {
  profile: OrganizerProfile | null;
  dict: Dict;
  lang: Lang;
  /**
   * Persona-true /home: a couple/family is never pushed to set up
   * an "organizer profile". When they already have one (a name
   * they chose to show on invitations), it stays visible and
   * editable under personal words; when they have none, the
   * section is simply absent — no empty shell, no nag. The
   * profile page itself is unchanged and reachable as before.
   */
  personal?: boolean;
}) {
  const name = profile ? resolveDisplayName(profile, lang) : null;
  const org = profile ? resolveOrganizationName(profile, lang) : null;
  const monogram = profile ? organizerMonogram(profile, lang) : null;

  if (personal && !profile) return null;

  const title = personal ? dict.homePersonalProfileTitle : dict.profileTitle;
  const what = personal ? dict.homePersonalProfileWhat : dict.profileWhat;

  return (
    <section aria-label={title}>
      <h2 className="text-base font-bold">{title}</h2>
      <p className="mt-1 text-sm leading-relaxed chrome-ink-2">{what}</p>
      <div
        className="mt-3 border-t pt-4"
        style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
      >
        {!profile ? (
          <>
            <p className="font-bold">{dict.profileEmpty}</p>
            <p className="mt-0.5 text-sm leading-relaxed chrome-ink-2">
              {dict.profileEmptyWhat}
            </p>
            <div className="mt-3">
              <Link
                href="/home/profile"
                className="inline-flex min-h-11 items-center rounded-full border px-4 py-2 text-sm font-semibold" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
              >
                {dict.profileSetUp}
              </Link>
            </div>
          </>
        ) : (
          <div className="flex items-start gap-4">
            {profile.logo ? (
              // The owner's own logo, small only, letterboxed — never
              // stretched (object-contain inside the square).
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={profile.logo}
                alt=""
                className="h-14 w-14 shrink-0 rounded-full border object-contain"
                style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
              />
            ) : (
              <span
                aria-hidden="true"
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border text-xl font-bold"
                style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))", color: "var(--chrome-accent-strong)" }}
              >
                {monogram ?? "·"}
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate font-bold" title={name?.value ?? undefined}>
                <bdi>{name?.value ?? dict.profileNoName}</bdi>
              </p>
              {org?.value && (
                <p className="mt-0.5 truncate text-sm chrome-ink-2" title={org.value}>
                  <bdi>{org.value}</bdi>
                </p>
              )}
              <p className="mt-1 flex flex-wrap items-center gap-2 text-sm chrome-ink-2">
                {profile.colours && (
                  <span
                    aria-hidden="true"
                    className="inline-block h-3.5 w-3.5 rounded-full border"
                    style={{
                      backgroundColor: profile.colours.accent,
                      borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))",
                    }}
                  />
                )}
                <span>
                  {profile.showOnInvitations ? dict.profileShowOn : dict.profileShowOff}
                </span>
              </p>
              <div className="mt-3">
                <Link
                  href="/home/profile"
                  className="inline-flex min-h-11 items-center rounded-full border px-4 py-2 text-sm font-semibold" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
                >
                  {dict.profileEdit}
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
      {/* Honest plan state (hybrid founding amounts approved
          2026-12-21, access lock NOT flipped): free to build,
          exact amount confirmed before manual payment — no
          no fake payment page, nothing locks occasions today. */}
      <div data-plan-state className="mt-4 rounded-2xl border p-4" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}>
        <p className="font-bold">{lang === "ar" ? "خطتك" : "Your plan"}</p>
        <p className="mt-0.5 text-sm leading-relaxed chrome-ink-2">
          {lang === "ar"
            ? "البناء والمعاينة مجانًا، ومناسباتك مش مقفولة عليك. مبالغ التأسيس بالجنيه في صفحة الأسعار، وبتتأكد معاك قبل أي دفع يدوي — وانت اللي تقرر."
            : "Building and previewing are free, and nothing locks your occasions. The EGP founding amounts are on the pricing page, confirmed with you before any manual payment — and the choice stays yours."}
        </p>
      </div>
    </section>
  );
}
