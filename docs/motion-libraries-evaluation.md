# Motion/UI libraries evaluation (2026-12-31)

Shared by Shady from a Facebook video. Honest accounting: these are
references, not adjectives. Nothing was installed wholesale; adoption
needs a named surface, bundle budget headroom, EN/AR + RTL proof,
reduced-motion behaviour, and axe/screenshot evidence.

| Library | Licence | Verdict | Why / where it could earn its place |
|---|---|---|---|
| Motion (`motion/react`) | MIT (Motion+ paid extras not needed) | **Adopted Efficiency37, removed WorldClass39 (CI549)** — its only consumer was a catalogue-card reveal that started product invisible on phones; component + dependency deleted, own Reveal (visible by default) is the one system | Springs/layout/exit are the real gap in studio + organizer rooms. Full component ~34kB+; use `LazyMotion`+`m`+`domAnimation` (~4.6kB + feature chunk) or `useAnimate` mini (~2.3kB), `MotionConfig reducedMotion="user"`. Never on guest/door critical path; pricing bundle margin is 0.1kB. |
| dnd kit | MIT | **Adopted Efficiency37 for studio programme drag** — `src/components/studio/ProgrammeOrder.tsx` (pointer+keyboard sensors, EN/AR announcements, non-drag inputs remain); seating drag still tap-to-assign until proven at 300 seats | Keyboard/touch sensors + live-region announcements fit guest-to-seat and table dragging. Legacy `@dnd-kit/core` stable (~13kB gz) vs 0.x rewrite (~35kB gz, pre-1.0): prefer core, localise announcements EN/AR, keep a non-drag alternative (WCAG 2.5.7). Current tap-to-assign stays until drag is proven at 300 seats/390px. |
| NumberFlow | MIT | **Reject for now** | Rolling counters are lovely and reduced-motion aware, but non-Latin digits and RTL locales are unsupported — our Arabic counters would break language purity. Revisit if Arabic-Indic + RTL land; until then counters stay tabular-nums text. |
| Bezier Easing | MIT | **No install** | CSS `cubic-bezier()` tokens already cover transitions; a JS easing solver only earns its place inside a JS animation loop we do not have. |
| Magic UI | MIT (Pro paid) | **Study only** | Landing effects (marquee, beams, shimmer) read as generic SaaS; copying them would dilute our identity. Borrow principles (one distinct element), not components. |
| React Bits | MIT + Commons Clause | **Study only** | Text/background showpieces; Commons Clause forbids redistributing components, engines vary per component (GSAP/Motion/OGL) = bundle roulette. |
| Animate UI | MIT + Commons Clause | **Study only** | Animated shadcn/Radix primitives; we do not run shadcn, and our primitives already have one grammar. |
| affectUI | Free items MIT, most Pro paid | **Study only** | Agent-UI catalogue (tool calls, approvals, traces) is relevant to the teddy/approvals surface as reference; no versioned releases and Pro gating make it a poor dependency. Our approval cards stay ours. |
| Liquid Glass (various) | Mostly MIT | **Reject** | Live-DOM refraction needs Chromium-only `backdrop-filter: url()`; Safari/Firefox degrade, ~33kB gz, GPU-heavy backdrop layers on phones, CSP friction. Glassmorphism is not our material; linen/velvet/dusk are. |

Rules that stay: one motion system (tokens in `tokens.css`), transform/
opacity only, reduced-motion honoured, no effect that hides content,
no library on the guest invitation or door first load.
