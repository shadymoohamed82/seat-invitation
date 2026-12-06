/**
 * One shared WebGL probe — the 3D offer's availability gate.
 *
 * SeatMap (the map step's hero + hold-card buttons) and ConfirmStep
 * (DF-77: the confirm step's "my table in 3D" button) must agree on
 * whether this device can do 3D, so the probe lives here instead of
 * being copied in two components. Pure and safe anywhere: with no
 * document (SSR, node tests) it answers false instead of throwing.
 */
export function hasWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return !!(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}
