# Stranger-alone + real-phone door protocol (prepared 2026-12-22)

Status: **NOT DONE with humans.** This is the exact execution
protocol. Automated rehearsal exists
(`tests/stranger-alone-journey.test.ts`: register →
confirmation-only wedding → edit → publish entry → guest RSVP,
zero operator rows, second stranger isolated) — that is route-
handler proof, **not** a stranger-alone or real-phone pass.
Nobody may claim either pass until a named human runs this and
the evidence below is recorded. No test data on live: use a
real occasion the participant owns, or a clearly-badged sample;
delete nothing of Shady's or another client's.

## A. Stranger-alone (one person, own phone, no help)

Participant: someone who has never seen the platform, Arabic
first; repeat in English with a second person. Observer stays
silent, records screen + time + every hesitation verbatim.
No hints, no "tap there" — a hint ends the run as FAIL at
that step (record step, keep going only for defect list).

Checklist (pass = unaided, understands each next step):
1. Opens `/ar` (then `/en` run): says in own words what this
   is and who it is for, within 30 seconds.
2. Finds pricing: states Entry 699 / Complete 1,999 EGP per
   occasion (live test amounts; business model reopened
   2026-12-22, pricing DEFERRED 2026-12-23 until finished) and that nothing is paid/locked yet.
3. Starts a wedding from the celebrating door; explores a
   template sample before signup without being forced in.
4. Registers an account unaided; lands back on their occasion.
5. Edits names/date/venue with live preview; saves; can tell
   it saved (and what failure would look like — ask).
6. Publishes / opens it to guests unaided, before sharing:
   finds the publish step (or its absence) themselves and
   says what state the occasion is in. Record the exact
   outcome verbatim. While the access lock is OFF and no
   payment is taken, a hidden publish funnel or an
   entitlement refusal is recorded as exactly that — it is
   not a publish pass, and sharing the guest link in the
   next step never evidences the gate's publish line. The
   publish line passes only when a stranger completes a
   real publish unaided in the shipped configuration.
7. Adds guests by paste; reviews rows; shares the one link
   manually (WhatsApp) — confirms nothing sent automatically.
8. Second phone/person opens the link as guest: seal ritual,
   confirms attendance (and a decline on a second guest);
   never sees price, lock, or registration.
9. Organizer sees replies/counts with units in Guests room;
   finds hall/seats + meals only if they turn them on;
   confirmation-only occasion shows no ghost Night/QR step.
10. Organizer variant (second run): organizing door → guests,
    hall/seats, meals, door team + PIN in Night only; invites
    a team member with own account + limited permission;
    member cannot export/delete beyond their role.
11. Returns next day (or fresh browser): signs in, finds the
    occasion, understands what needs them.

Record: device/browser, language, start/end time per step,
verbatim confusion quotes, screenshots of any dead end,
pass/fail per step. Any step needing explanation = defect
filed with screen + quote, fixed, then re-run with a NEW
stranger (never the same person for the pass claim).

## B. Real-phone door camera (night conditions)

Device: a mid-range Android + an iPhone if available, on
mobile data and on venue Wi-Fi. Real printed/screen QR from
a guest entry card; the full door link + PIN from Night room.

Checklist:
1. Organizer sends the door team the full door link from the
   Night room; door team opens that exact link,
   `/door?event=<id>#door=<credential>` — the credential rides
   the fragment, is captured for the tab and stripped from
   the address bar; there is no credential sign-in field.
   Then PIN entry works; PIN never in the URL. Negative
   check, recorded separately and never the pass path: the
   bare `/door?event=<id>` link alone (fresh tab, no stored
   credential) stays locked and offers pasting the full link.
   Never screenshot, photograph, or record the full door
   link or its credential in the run record.
2. Camera permission prompt is understandable in AR and EN;
   denying it offers typed-code fallback without dead end.
3. Scan a valid QR in bright light, dim light, and at arm's
   length: verdict colour + name + party size readable at a
   glance; duplicate scan says already-arrived, not error.
4. Scan an invalid/foreign-event QR: refused plainly, no
   guest data leaked.
5. Airplane mode: scan 3 guests offline, queue visible;
   reconnect: syncs once, no duplicates (same operation id).
6. Walk-in + typed entry code paths complete unaided.
7. Counts (arrived/expected, with units) match organizer
   view after sync; battery/heat noted over 30 minutes.

Record: device model/OS/browser, light conditions, scan
latency feel, failures with photos of the screen (never a
screenshot showing the door link/credential or the PIN).
Camera proof on an emulator or desktop webcam does NOT count.

## NOT done (named, 2026-12-22)

- No human stranger has run A; no real phone has run B.
- Email sender/domain decision still open (no email journey
  claim); access lock OFF, no payment taken yet — founding
  amounts Entry 699 / Complete 1,999 / done-for-you 4,999 /
  organizer 2,999 per event / venue 2,499/month after pilot are
  live test amounts only — business model reopened 2026-12-22
  19:24 EET, pricing DEFERRED by Shady 2026-12-23 until
  the platform is finished, no price/lock change before then;
  refund terms approved 2026-12-22 (see /pricing, /help).
- Verdict stays FIX-closer until Shady's eyes/phone PASS.
