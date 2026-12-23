# بحث السوق ونماذج العمل — الخلاصة بالعربية أولاً

تاريخ البحث: 2026-12-17. الأسعار المذكورة هنا أسعار المنافسين كما
نُشرت في مصادرها في ذلك التاريخ، وليست أسعارنا. أسعارنا لم تُقرَّر
بعد بقرار صاحب المنصة، ولا يوجد في هذه الوثيقة أي سعر لنا ولا عميل
مخترع ولا شهادة مخترعة. الدراسة للفهم فقط، لا للنسخ.

الخلاصة في سطور:

- لا توجد منصة واحدة تفعل ما نفعله كاملاً: دعوة جميلة تصل برابط
  واحد، تأكيد حضور، قاعة حقيقية بتوأم ثنائي وثلاثي الأبعاد، اختيار
  مقعد، وجبات، وباب بمسح رمز أو قائمة أسماء — وكل خاصية اختيارية
  مستقلة. كل منافس قوي في شريحة واحدة وضعيف خارجها، وهذا هو موضعنا.
- الدعوات الاجتماعية (Paperless Post وPartiful) تعلّمنا أن الضيف لا
  يثبّت تطبيقاً ولا يفتح حساباً، وأن رابطاً واحداً ينتقل في المحادثات
  هو وسيلة الانتشار. نموذج العملات لكل ضيف عند Paperless Post يفاجئ
  الناس عند الإرسال؛ نحن لن نفاجئ أحداً: أي سعر مستقبلي يظهر كاملاً
  قبل أي دفع، والضيف وفريق الباب لا يرون سعراً أبداً.
- المجتمعات المتكررة (Luma) تعلّمنا قيمة «البيت الدائم» للمنظم:
  صفحة/تقويم يتابعها الناس فيعودون للمناسبة التالية. عندنا هذا هو
  حساب المنظم وهويته وقاعاته وقوالبه المحفوظة، لا تقويم عام.
- الشركات الكبيرة (Cvent) وبرامج القاعات (Planning Pod) تعلّمنا أن
  المحترف يدفع مقابل التشغيل لا مقابل الدعوة: صلاحيات فريق، تقارير،
  قاعات محفوظة، وعدد مناسبات يعمل عليها في وقت واحد. لكن تعقيد
  Cvent وسعره بالتفاوض عكس وعدنا بالبساطة والسعر المعلن.
- المشاريع مفتوحة المصدر (Eventyay وIndico وopenPlan3D وReact Email
  وshadcn/ui وRadix UI) أغلبها لا يصلح للتركيب كما هو: إما لغة
  ومكدّس مختلفان (Django/Python مقابل Next.js/TypeScript عندنا)، أو
  يحل مشكلة لا نملكها بعد (بريد جماعي — ونحن لا نرسل تلقائياً أبداً)،
  أو يفرض شكلاً بصرياً ليس هويتنا. نأخذ الأفكار، ونبني بأنفسنا،
  ولا نضيف مكتبة إلا حين تحل مشكلة حقيقية مقاسة.
- اسم Triclinium لم نجد له منتج برمجيات قابلاً للتحقق في البحث؛
  النتيجة الصادقة: لا اعتماد ولا تقليد لشيء غير موثّق.
- نموذج العمل المرن مكتوب في `docs/business-model.md`: مناسبة واحدة،
  أو اشتراك، أو دفع لكل مناسبة، أو باقة قاعة/منظم متكرر — كلها تمر
  عبر نفس مفهوم «الاستحقاق» المبني أصلاً، من غير إعادة بناء، ومن
  غير تشغيل أي قفل الآن. كل الأعلام تبقى مطفية.

---

# SaaS research — segments, lessons, verdicts (2026-12-17)

Study, never copy. Competitor prices below are theirs, read from the
sources named at the end, checked 2026-12-17; they are market facts,
not our prices. Our pricing shape was approved 2026-12-21 and EGP founding
amounts 2026-12-22, then reopened 2026-12-22 19:24 EET — live test amounts only, pricing DEFERRED by Shady 2026-12-23 until the platform is finished, then costs recalculated before final amounts (organizer core, invitations niche, unit economics owed); no price/lock change before then (see docs/business-model.md); no final-forever
price, client,
testimonial or count for Seat Invitation is claimed
anywhere in this document. Stack context for every verdict: Next.js /
React / TypeScript / PostgreSQL, Tailwind, three.js for the hall twin,
free tiers only, no paid services, flags OFF until their own gate,
no automatic sending ever, guest and door never see price, lock or
registration, EN/AR language purity, tenant isolation.

## The segment map first (who each product really serves)

| Segment | Their real job | Closest studied product | Our persona door |
| --- | --- | --- | --- |
| Couple / family occasion | One beautiful link, confirmations, no fuss | Paperless Post, Partiful | Weddings (`/solutions/weddings`) + Egypt occasions |
| Social / community host | Recurring gatherings, audience that returns | Partiful, Luma | Companies / conferences, organizer identity |
| Company / conference organizer | Registration truth, door truth, reports | Luma (light), Cvent (heavy), Indico/Eventyay (academic) | Companies, conferences |
| Venue / hall owner | Many client nights, saved halls, operations | Planning Pod, Cvent diagramming | Venues (`/solutions/venues`) |
| Builder (us) | Accessible UI, email markup, floor-plan editing | Radix UI, shadcn/ui, React Email, openPlan3D | Internal only |

The gap none of them fills: invitation emotion + a faithful hall twin
(2D/3D) + optional seat picking + meals + QR-or-name-list door, with
every capability an independent opt-in and persona-true defaults
(wedding = one link, invitation + RSVP, hall/seating/QR only if
chosen; simple users never forced through professional features).
That composition, in EN + AR, is the product. Each verdict below is
judged against it.

## 1. Paperless Post — borrow the ritual, reject the coin surprise

- **Problem it solves:** stationery-grade digital invitations with
  RSVP tracking, sent by email/text/link; guests need no account.
  Pricing as published in late 2026: free designs free for the first
  50 direct recipients (shareable link free with unlimited RSVPs),
  paid designs in prepaid "Coins" per recipient (feature sets roughly
  2/5/8 coins per guest; coin packs roughly $12–$140), and an annual
  Pro subscription for frequent senders.
- **UX/workflow lesson:** the envelope-opening ritual is the product —
  emotion before features, exactly our seal-opening direction. Second
  lesson, negative: per-guest coin arithmetic discovered at send time
  is the most complained-about moment in every review we read. A price
  the host cannot predict before composing is a trust defect.
- **Licence:** proprietary SaaS; nothing to adopt.
- **Verdict: borrow-idea, build-own.** Borrow: opening ritual, guest
  needs no account, shareable-link vs named-invitation as an explicit
  choice with the tracking tradeoff stated plainly (we already have
  both link modes; keep the tradeoff copy honest). Reject: coins,
  per-element upsells, per-recipient metering of a wedding. Fit: our
  entitlement is per occasion, not per envelope element. Cost: zero —
  idea only. Maintenance: none.

## 2. Partiful — borrow the one-link social loop, reject phone-gated RSVP

- **Problem it solves:** free, mobile-first party invitations for
  social hosts; one link, RSVP, comments, photo album, text blasts,
  waitlist. Core free; monetization is optional extras and a fee on
  paid tickets (US-centric), per its help pages as read in 2026.
- **UX/workflow lesson:** distribution is the feature — the invite
  travels through group chats, the page shows who is coming, and the
  host's next party starts from the same identity. Friction lesson,
  negative for us: guests verify by phone code, which ties every
  answer to one person's number and breaks household/family replies —
  the opposite of an Egyptian wedding where one link serves a family.
- **Licence:** proprietary SaaS.
- **Verdict: borrow-idea.** Borrow: one-link virality, visible
  confirmed/declined in plain words, waitlist as an opt-in capability
  idea for capped events. Reject: phone-code guest identity, social
  feed/comments on a wedding invitation (persona worlds stay clean),
  automatic text blasts (our constant: no automatic sending, ever —
  the organizer sends, manually). Fit/cost/maintenance: idea only.

## 3. Luma — borrow the returning-organizer home, reject public-calendar default

- **Problem it solves:** community event pages + registration +
  ticketing, organised around followable calendars. Published pricing
  in late 2026: free for unlimited events/guests with a percentage fee
  on paid tickets; a per-calendar monthly Plus tier removes the fee
  and raises send limits.
- **UX/workflow lesson:** the calendar is a retention asset — past
  attendees are the next event's audience, so organizers stay. The
  fee-or-subscription choice is presented as one honest trade ("pay
  per ticket, or pay monthly and keep the fee"), which is the clearest
  pricing UX in this study.
- **Licence:** proprietary SaaS.
- **Verdict: borrow-idea.** Borrow: organizer home as the returning
  asset (account + identity + saved venues/templates — already our
  model in `docs/account-model.md`), and the fee-vs-subscription
  trade presented in one line when pricing is decided. Reject: public
  discovery/calendar-follow as a default (our occasions are private by
  nature; a wedding is not a listing), percentage-of-ticket revenue
  (we do not sell tickets; guests never see price), newsletter sending
  machinery (no automatic sending). No reserved seating there — our
  hall/seating depth is precisely the differentiator.

## 4. Cvent — borrow the operations checklist, reject enterprise weight

- **Problem it solves:** enterprise event programmes: registration,
  venue sourcing, attendee app, onsite badging/check-in, reporting,
  integrations. No published pricing; third-party procurement data in
  2026 puts contracts in the tens of thousands per year plus
  per-registrant fees and implementation fees.
- **UX/workflow lesson:** professionals pay for operations truth —
  who registered, who arrived, what the room looks like, exports the
  team trusts — and for permissions/audit, not for invitation beauty.
  Negative lesson: quote-only pricing, multi-month onboarding and
  module sprawl are why smaller organizers flee it.
- **Licence:** proprietary SaaS.
- **Verdict: borrow-idea (checklist only), reject the model.** Borrow:
  the launch checklist for our professional door — team roles,
  exports, door truth, audit — most of which already exists behind
  flags. Reject: sales-led pricing, per-registrant metering, building
  sourcing/appointments/survey modules nobody in our segments asked
  for. Fit: our companies/conferences doors must feel like Luma to
  start and earn Cvent-grade trust in the door/report details.

## 5. Planning Pod — closest venue analogue; borrow volume pricing logic

- **Problem it solves:** venue/planner operations in one record:
  inquiries, proposals, contracts, payments, to-scale 2D floor plans,
  seating charts, client portal. Published listings in 2026 price it
  by how many events are managed at once (flat monthly tiers, unlimited
  users), with venue plans above planner plans.
- **UX/workflow lesson:** two. (1) Floor plan + seating + guest list in
  one record is the venue's real workflow — our venue → tables →
  guests → door chain is the same truth, plus a 3D twin they do not
  offer. (2) Pricing by concurrent-event volume with unlimited team
  users matches how venues think; per-seat user pricing punishes the
  team behaviour we want.
- **Licence:** proprietary SaaS.
- **Verdict: borrow-idea.** Borrow: concurrent-events as a candidate
  metering unit for the venue shape in `docs/business-model.md`, and
  unlimited team members within an entitlement (permissions, not
  headcount, are the control). Reject: CRM/contracts/invoicing scope
  creep before launch; 2D-only plans as a ceiling. Cost: idea only.

## 6. Eventyay (FOSSASIA) — honest reject for adoption, borrow CFP shape later

- **Problem it solves:** open-source conference platform: ticketing,
  call for proposals, scheduling, badges, check-in; hosted or
  self-hosted.
- **Licence/stack:** Apache-2.0 (permissive) for the current Eventyay;
  Django/Python + PostgreSQL + Redis + Celery. Its predecessor
  Open Event Server was GPL-3.0 and is archived — a reminder to check
  which repository a licence claim belongs to.
- **Verdict: reject adoption/integration; borrow-idea for conferences.**
  Fit: wrong stack (a second Python platform beside Next.js/TypeScript
  doubles operations on free tiers), wrong centre of gravity
  (ticketing/CFP for tech conferences, no invitation ritual, no hall
  twin, no wedding world). Maintenance: self-hosting means we own its
  upgrades, queues and security. Cost: "free" code, expensive
  operations. Borrow later, if conferences demand it: CFP/session
  shape as data concepts inside our own model — never a fork.

## 7. Indico (CERN) — honest reject; borrow hierarchy/permissions thinking

- **Problem it solves:** full academic conference lifecycle at CERN
  scale: abstracts, reviewing, registration, timetable, room booking,
  archival, hierarchical categories with per-level access control.
- **Licence/stack:** MIT; Python, self-hosted with PostgreSQL/Redis/
  Celery; maintained for two decades by a funded team.
- **Verdict: reject adoption.** Fit: an institution's archive is not a
  couple's wedding or a hall owner's client night; adopting it would
  import an academic workflow and a second stack. Maintenance/cost:
  same self-host burden as Eventyay, heavier. Borrow-idea: protection
  at every level of a hierarchy maps cleanly onto our four identity
  layers (account / organizer / occasion / permissions) — already
  designed that way; Indico is evidence the layering is right, not a
  reason to rebuild.

## 8. openPlan3D — borrow editor interactions, do not embed the editor

- **Problem it solves:** free browser 2D floor-plan editor with a 3D
  view: walls with snapping/angle constraints, measurements, grid,
  furniture models, SVG/JSON export, RoomPlan import.
- **Licence/stack:** MIT; SvelteKit + Three.js (we are React +
  three.js via react-three-fiber).
- **Verdict: borrow-idea, build-own.** Fit: it edits homes, not event
  halls — no tables/seats/guests/capacity/door semantics, and its
  data model is not our venue geometry model (one geometric source of
  truth is a standing decision). Embedding a Svelte editor inside a
  React product creates two UI systems and a permanent seam.
  Maintenance: MIT would allow adoption, but the seam costs more than
  the saved code. Borrow: snap/angle/measurement interaction patterns
  and export honesty (SVG/JSON out) for our own hall editor, judged
  against our twin, never copied.

## 9. Triclinium — unverifiable; no verdict beyond honest reject

- **Finding:** web research on 2026-12-17 found no identifiable
  software product, repository or licence under this name — results
  are the Roman dining room. If a specific project was meant, its
  exact repository/URL is needed before any evaluation.
- **Verdict: reject (nothing to adopt).** We do not borrow from, cite
  or imitate an unidentified source. The one transferable observation
  is historical, not product: assigned seating has always signalled
  honour and closeness — which is why our seating UX must let hosts
  express care (households together, honoured tables) and never expose
  a ranking to guests.

## 10. React Email — defer; no email-sending surface to style yet

- **Problem it solves:** build email markup as React components,
  rendered to table-based HTML + plain text that mail clients accept;
  preview tooling; works with any sending provider.
- **Licence/stack:** MIT, by Resend; React/TypeScript — stack fit is
  genuinely good.
- **Verdict: defer (integrate later only if a real need appears).**
  Today we send nothing automatically, ever, and there is no
  transactional-email template surface in the product that needs
  table-layout armour; adding ~20 component packages now is dependency
  weight for zero user value (knip discipline, `docs/open-source-adopted.md`).
  Revisit trigger: a decided, manual, organizer-triggered email
  feature (never automatic) whose markup must survive Outlook — then
  adopt the render/components packages, pinned, with a test. Reject
  for now is a timing verdict, not a quality verdict.

## 11. shadcn/ui — reject wholesale adoption; borrow ownership principle

- **Problem it solves:** styled, accessible components copied into your
  repo (not an npm dependency), Tailwind-styled, built on headless
  primitives; you own and edit the code.
- **Licence/stack:** MIT; Tailwind (ours is Tailwind 3.4 today; current
  shadcn/ui targets Tailwind v4), React.
- **Verdict: reject wholesale; borrow-idea.** Fit: our identity
  (Arch-in-the-Night, per-persona worlds, EN/AR RTL) is the product;
  importing a recognisable default component look would fight it, and
  a Tailwind major-version migration is not a research slice's call.
  Maintenance: copied code is ours to maintain forever — the ownership
  principle is right, the starting point is wrong for us. Borrow: the
  principle already in force — components live in our tree, styled by
  our tokens, no black-box UI dependency.

## 12. Radix UI — strongest adopt candidate, still gated on a measured need

- **Problem it solves:** unstyled, accessible primitives (dialog,
  dropdown, tabs, popover, switch…) with WAI-ARIA behaviour, keyboard
  support and focus management; you bring all styling.
- **Licence/stack:** MIT; React (peer range covers React 19), maintained
  under WorkOS.
- **Verdict: integrate-later, gated.** This is the one candidate whose
  fit is real: accessibility behaviour is hard to hand-roll correctly,
  it imposes no visual identity, and RTL/keyboard correctness matters
  in EN + AR. Why not now: no measured defect in this slice names a
  primitive we get wrong, bundle budget is gated, and parallel slices
  own the component surfaces a primitive swap would touch. Adoption
  rule, written down so it is a decision not a drift: when a dialog/
  menu/tabs surface fails an accessibility check we cannot fix cleanly
  by hand, adopt the single Radix primitive for that surface, pinned,
  bundle-checked, with keyboard/RTL tests — never the whole suite at
  once.

## Prioritized fixes from these findings

Implemented in this slice (owned files only):

1. This accounting (`docs/saas-research.md`) — every named product
   judged, honest rejects included, so no future round re-researches
   from zero or adopts on vibes.
2. `docs/business-model.md` — the flexible shapes (one-off occasion,
   per-event, subscription, venue/concurrent) over the existing
   entitlement concept, with decision criteria and no invented prices.
3. `tests/saas-research-docs.test.ts` — pins both documents'
   truthfulness: all twelve products named, referenced repo paths
   exist, business model carries only the labelled founding amounts,
   guest/door and no-automatic-sending constants stated.

Queued, with owners named by surface (not done here, honestly):

4. Segment-entry clarity on the market face (one distinct element +
   one next step per persona door) — landing/home/solutions surfaces,
   owned by parallel screen slices; this slice must not touch them.
5. Waitlist as an opt-in capability for capped events (Partiful/Luma
   lesson) — guest/booking feature slice, persona-true default off.
6. Radix single-primitive adoption on the first measured accessibility
   failure (rule above) — frontend slice owning that surface.
7. React Email only if a manual, organizer-triggered email feature is
   decided — never as a path to automatic sending.

Explicitly not done: no code change in this slice. Every clear
segment gap the research revealed lives in files parallel slices own
(landing, home, dashboard, solutions, entitlement code), and forcing
a code edit outside ownership would create the collision the brief
forbids. Docs + pinning test is the honest maximum here.

## Sources (read 2026-12-17, study never copy)

- Paperless Post pricing: Greenvelope and Lemonvite pricing guides
  summarising Paperless Post's own pricing/help pages (Nov–Dec 2026).
- Partiful: help-centre summaries in App Duo / letsparty comparisons
  (Nov 2026); core free, optional extras, ticket fee.
- Luma: pricing-page summaries by Event Tech News / TopToolAdvisor
  (Dec 2026); free + ticket fee, Plus per calendar.
- Cvent: InEvent / EventCloud / Docket procurement-data guides
  (2026); no published pricing, licence + per-registrant + implementation.
- Planning Pod: vendor-listing summaries (G2 via Softforja /
  DesignWithFocus, Dec 2026); priced by concurrent events.
- Eventyay: fossasia/eventyay repository data (Apache-2.0, Django);
  predecessor Open Event Server GPL-3.0, archived.
- Indico: PyPI / getindico.io project pages (MIT, CERN, Python).
- openPlan3D: laanlabs/openPlan3D repository (MIT, SvelteKit + Three.js).
- Triclinium: no software product found; Roman-history results only.
- React Email: resend/react-email repository (MIT).
- shadcn/ui + Radix UI: project repositories and Oct–Dec 2026
  comparisons (both MIT; shadcn copies styled source, Radix is
  unstyled primitives).
