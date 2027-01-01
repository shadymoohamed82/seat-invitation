/**
 * Design40 — work ground wrapper for organizer/account/team/
 * operator rooms ONLY. Public scene + invitation worlds keep
 * their art; studio/guest/hall/door never mount this. See
 * globals.css [data-work-ground] for the shape system and the lane map
 * for the union path (fold into tokens, delete wrapper).
 */
import type { ReactNode } from "react";

export default function WorkGround({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div data-work-ground className={className}>
      {children}
    </div>
  );
}
