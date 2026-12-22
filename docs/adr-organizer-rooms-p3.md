# ADR — Organizer rooms (P3, 2026-12-20)

## Decision
The occasion dashboard is four rooms — Home · Guests · Invitation ·
Night — replacing five places (Overview/Guests/Hall/Door/Share).
Night exists only when the door is on (`nightVisible` =
`caps.hasDoor`, `dashboardPlaces.ts`; amended 2026-12-22 design
transformation — hall/seats in Home, meals in Guests, door PIN
only in Night); a confirmation-only occasion is complete with
three rooms and no ghost Night.
One Needs-you (ExceptionInbox) and counts once on Home; readiness
and AI-strip duplicate surfaces deleted. Door credential + PIN live
only in Night; Settings points there. Account surfaces live on the
account home, not inside an occasion. Invitation preview embeds the
real guest renderer component (GuestViewSample, embedded mode) —
not an iframe: `X-Frame-Options: DENY` / `frame-ancestors 'none'`
stay unweakened.

## Security / tenant-isolation self-review (pre-push)
- No new API route, no new authority. Door credential issue/revoke
  reuse `POST/DELETE /api/events/[id]/door-credential` (hostFetch,
  same auth); PIN reuses settings PATCH, whose server guard already
  refuses deputy/non-owner team PIN changes.
- Preview reads the same public payload as the guest link
  (`/api/events/[id]/public`); no guest data, no open beacon, works
  in private-link mode without exposing a general link. Share stays
  data-true in LinksPanel (96e7cf1 behaviour untouched).
- People & access rail entry points at the existing `/team`
  surface (independent accounts, per-event roles); no secret host
  link is re-homed as authority. HostAccessPanel (legacy link)
  remains only inside Night beside the door team — its removal is
  the separate auth slice, named, not silently kept as a door.
- Legacy hashes (`#place-share`, `#place-hall`, …) resolve to rooms
  client-side only; they grant nothing.
- No automatic sending added; credential link is copy-only.
- Risks accepted/named: settings dissolution beyond door access
  pending (SettingsForm still owns identity/guests/hall sections);
  editor redesign pending (Edit mounts existing editor via
  Settings); full-suite local run exceeded the session window —
  CI on the pushed head is the full-suite verdict.

## Alternatives rejected
Iframe preview (would require weakening frame headers); keeping
five places with new labels (dishonest IA); deleting Settings in
one package (orphan risk across ~6k lines, one shared save flow).
