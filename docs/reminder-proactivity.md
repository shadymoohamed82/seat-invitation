# Reminder proactivity — who reminds whom, and how (2026-12-18)

The principle (Shady, 2026-12-18): the system reminds the organizer
proactively from system state. The organizer should not have to come
and say "remind me" except as a special-case opt-in. Guests and the
door team are never burdened with reminder chores. Reminders prepare
drafts/inbox items for the organizer's approval — nothing is ever
sent automatically (the S5 law).

## Every reminder surface, classified

| Surface | Initiated by | What happens | Sending |
| --- | --- | --- | --- |
| Dashboard exception inbox (`ExceptionInbox`, `buildExceptionInbox`) | System state, every dashboard open | Non-responders, unapproved, walk-ins, seat/access requests are surfaced in one needs-you place with counts, before/during/after phase-aware | Organizer taps; nothing sent by the system |
| Guest-row send/remind (`guest-send.ts`, `chaseState`) | System state | Who has not been sent / not opened / not replied, on the one guest list (Rebuild38 removed the duplicate send queue) | Organizer taps WhatsApp; the message is built from the stored guest row (see below) |
| Proactive defaults (`/automation`, reminder-defaults) | System state, by default | Five visible, pausable default rules seeded at account event creation and on sweep: awaiting-reply draft (deadline within 72h or event within 7d, again inside 48h), approvals waiting, unseated confirmed (seating by data only), door not ready (QR door by data only), capacity reached | Awaiting-reply draft waits for exact organizer approval, then in the inbox; nothing is sent to guests |
| Automation rules + inbox (`/automation`, S5) | Organizer-authored rule (special-case opt-in), then system state | When a trigger happens (RSVP confirmed/declined, check-in, capacity, event created/published), the system prepares a reminder/draft in the organizer inbox | Draft waits for the organizer; a webhook leaves only after the organizer approves that exact body (S5b) |
| Producer cards (`ProducerCards`) | System state on the night | Draft reminder copy the organizer can copy | Organizer copies/sends personally |
| AI assistant reminder chips | Organizer asks (special case) | Writes a reminder draft into the queue | Draft only |
| Guest "remind" action (`markReminderSent`) | Organizer tap after sending | Records that the organizer reminded this guest (count + time) | Records only; sends nothing |

There is no surface where a guest must ask to be reminded, and none
where the door team carries reminder work. The manual "remind me"
shape exists only as the automation-rule opt-in and the assistant
draft request — both special cases the organizer chooses.

## A misspelled name cannot remind the wrong person

Verified in code: every reminder path is targeted by guest id, and
the name/phone/link interpolated into the message come from that
same stored guest row (`guestWhatsAppUrl`: `g.name`, `g.phone`,
`g.token` from one `GuestView`; `markReminderSent(guestId)` updates
by id). No path looks a guest up by a typed name to decide who gets
reminded. A spelling typo therefore shows in the greeting until
fixed — which is why guest rename exists (name-system package:
inline edit on the guests page, audit-logged by id) — but it can
never route a reminder to a different person.

## Named gaps (owner + sequence)

1. ~~**No default proactive inbox items without a rule.**~~ Done
   (reminder-defaults): five defaults seeded visible and pausable
   at account event creation and on sweep; a paused default is
   never reseeded. A per-decline default was rejected (inbox spam
   at scale; the dashboard exception inbox already surfaces
   declines proactively).
2. ~~**No time-based proactive reminder.**~~ Done: the bounded
   state sweep derives `reminder.*` moments (migration 051)
   from deadline/event proximity and guest/seat/door state,
   deduped per occasion, kind and bucket (early/final/near).
3. **Reminder drafts are templates, not per-guest drafts in the
   inbox.** The guest row builds the per-guest message at tap
   time (correct and ID-targeted); the inbox draft names a
   template + channel. Unifying them is polish, not correctness.
   Owner: automation slice, last.
