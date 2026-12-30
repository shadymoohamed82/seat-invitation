/**
 * "Shared with you" (design3 slice 6 — account-based entry): team
 * events the signed-in organizer works on but does not own, each
 * with their role. Rendered only when the team flag is on and the
 * list is non-empty — flag-off home is byte-for-byte today's.
 * Data comes from listSharedWithMe (membership-scoped SQL); this
 * component only presents it.
 */
import Link from "next/link";
import type { Dict } from "@/lib/i18n-core";
import type { SharedEvent } from "@/features/team";

export default function HomeShared({
  shared,
  dict,
}: {
  shared: SharedEvent[];
  dict: Dict;
}) {
  if (shared.length === 0) return null;
  const roleLabel = (role: SharedEvent["role"]) =>
    role === "owner" ? dict.teamRoleOwner
    : role === "admin" ? dict.teamRoleAdmin
    : role === "member" ? dict.teamRoleMember
    : dict.teamRoleViewer;
  return (
    <section className="mt-8 border-t pt-4" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }} aria-label={dict.homeSharedTitle}>
      <h2 className="text-base font-bold">{dict.homeSharedTitle}</h2>
      <p className="mt-1 max-w-xl text-sm leading-relaxed chrome-ink-2">
        {dict.homeSharedWhat}
      </p>
      <ul className="mt-2 divide-y" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}>
        {shared.map((e) => (
          <li
            key={e.id}
            className="flex flex-wrap items-center justify-between gap-x-3 text-sm"
          >
            <Link href={`/events/${e.id}`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
              <bdi>{e.name}</bdi>
            </Link>
            <span className="chrome-ink-2">
              <bdi>{e.workspaceName}</bdi> · {roleLabel(e.role)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
