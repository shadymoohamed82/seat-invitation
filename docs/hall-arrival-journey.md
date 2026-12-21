# Hall arrival journey — one product, reel grammar

Shady shared a reel (DhOQ8BKIvPH) as inspiration only — study, never
copy assets or identity. Its grammar — arrival → doors → hall reveal
→ hero seat spotlight → map/POV → ticket QR — is folded into the
existing hall twin, not a new layer, route or library:

- **Arrival push.** Entering 3D starts pulled back along the view
  direction (`ARRIVAL_PUSH_FACTOR` 1.35, `geometry.ts`) and eases to
  the door/seat/table pose. A 44px **Skip the entrance / تخطي الدخول**
  control shows only while the push runs; reduced-motion guests jump
  straight to the pose and never see Skip. The final frame is
  identical either way.
- **Essential info immediate.** My-seat readout, focused-table
  readout, legend and toolbar are DOM, visible from the first frame
  (and during the loading skeleton) — nothing waits on the camera.
- **Seat state never colour-only.** The 3D view wears the same
  shape+text legend as the 2D map (`SeatMapLegend`, one component)
  whenever picking or a chosen seat is in play; the guest's seat also
  carries a ◆ readout, a floor ring and a still light beam in scene.
- **Portrait full-bleed.** Phone canvas is 3/4 portrait; the proven
  100/98 frame returns from `sm` up. No hover-only affordance is
  added; every control is a labelled tap target.
- **Sample coherence.** The sample seat step deleted its fake
  3-table grid and mounts the real `SeatMap` on the real demo layout
  (lazy, in-memory picking, a few seats booked so states read
  truthfully) — landing → sample → studio → hall is one product.
- **Performance budget.** No new dependency; 3D stays tap-only lazy;
  particles are one static `Points` draw capped at
  `HALL_PARTICLE_BUDGET` (140), hero spotlights cap at 12 seats,
  `frameloop="demand"` unchanged (idle scene costs nothing).
- **Static fallback unchanged.** No WebGL / chunk failure / context
  loss still return the guest to the 2D map with a reason; the 2D
  twin remains the default everywhere.

**Owed honestly:** real-phone FPS and the arrival feel are Shady's
eyes-and-phone pass (FIX-closer until then). Local bundle/render
numbers are reported per round; they are not phone proof.
