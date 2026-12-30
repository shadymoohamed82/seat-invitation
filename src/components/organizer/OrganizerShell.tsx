/**
 * Identity33 Lane B — the ONE organizer shell.
 *
 * Every organizer surface (studio, home, profile, occasion
 * dashboard + guests/settings rooms, open, report, duplicate,
 * new event, halls/new, prepared/agent/automation, team,
 * integrations, operator) mounts inside this shell, so the
 * approved Design32 identity — sky/night ground, cloud
 * surfaces, bold sans display, one vivid pill primary, one
 * nav/back/footer/theme grammar, one state grammar — is
 * inherited, never re-invented per page. Guest, door and
 * public surfaces never mount it; their worlds stay theirs.
 *
 * Content distribution inside the shell follows the researched
 * hierarchy (NN/g empty states: status → teach → direct path;
 * GOV.UK errors: what happened → how to fix, verb+object
 * buttons; progressive disclosure: summary first, depth on
 * request; Waheed: emotion first, one distinct element, one
 * next step, choice diet): eyebrow, bold title, one plain
 * subline, one vivid next step, cloud cards sized by
 * importance, quiet secondaries, this one footer — rendered
 * through shared/page-intro.tsx, never hand-rolled per page.
 * Empty teaches, no-results explains the filter, errors say
 * what happened + how to fix (shared/state-notice.tsx).
 *
 * Server-safe. Copy is the caller's (dictionary brand/tagline,
 * EN/AR purity); no strings live here.
 */
import type { ReactNode } from "react";
import styles from "./organizer-identity.module.css";

export default function OrganizerShell({
  children,
  footerBrand,
  footerTagline,
  className = "",
}: {
  children: ReactNode;
  /** Dictionary brand, e.g. dict.brand. Omit = no footer
      (app-like surfaces whose rail/bottom bar is the footer:
      dashboard, studio). */
  footerBrand?: string;
  footerTagline?: string;
  className?: string;
}) {
  return (
    <div data-organizer-identity className={`${styles.shell} ${className}`}>
      {children}
      {footerBrand ? (
        <footer className={styles.footer}>
          <i aria-hidden="true" />
          <strong>{footerBrand}</strong>
          {footerTagline ? <span>{footerTagline}</span> : null}
        </footer>
      ) : null}
    </div>
  );
}
