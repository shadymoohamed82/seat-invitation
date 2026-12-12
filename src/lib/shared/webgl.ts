// Shared (row 3, feature boundaries): the 3D probe is imported
// by VALUE from client components (SeatMap, ConfirmStep), so it
// lives in shared — never behind the seating barrel, which also
// carries server code (db) that would break the client build
// (1d lesson). The seating index re-exports it for server callers.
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
