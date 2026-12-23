/**
 * Door viewpoint root fix: "enter with your eyes" must be an eye
 * at the door, not an elevated overview behind the entrance wall.
 *
 * Before: doorViewPose stood at y=4.2 (door lintel top is 1.375,
 * table top 0.56) and CameraRig re-scaled it to the whole-hall
 * fit distance — on a 390px portrait canvas the eye landed at
 * ~(3.6, 4.4, 12.1), 5.7 units behind the entrance wall, and the
 * arrival push started at y≈5.9. The first 3D frame read as a
 * doll's house, not as entering. The wave4 pin even asserted
 * y>4 under the name "eye-level".
 *
 * Contract now: the door pose is authored (like the seat pose)
 * and never fit-scaled; the arrival pull-back is a capped
 * distance behind the pose, not a multiple of the distance to
 * the target (which flew the eye up and out through the wall).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  arrivalStartPose,
  doorViewPose,
  planToWorld,
  seatViewPose,
  wholeHallPose,
} from "@/components/hall3d/geometry";

const stage = { x0: 15, x1: 85, y0: 2, y1: 9 };
const entrance = { x0: 37, x1: 63, y0: 94.5, y1: 98.5 };

describe("door viewpoint — an eye at the threshold", () => {
  it("stands just outside the doors, a step above eye level, looking to the stage", () => {
    const p = doorViewPose(entrance, stage);
    const door = planToWorld(50, entrance.y1);
    // Above the lintel (1.375) so the doors frame, not block;
    // far below the old 4.2 overview.
    expect(p.position[1]).toBeGreaterThan(2.2);
    expect(p.position[1]).toBeLessThan(3.0);
    // Just outside the threshold, not 5+ units behind the wall.
    expect(p.position[2] - door.z).toBeGreaterThan(-1.2);
    expect(p.position[2] - door.z).toBeLessThan(0.2);
    // Three-quarter from the door corner, inside the slab width.
    expect(Math.abs(p.position[0])).toBeGreaterThan(1.0);
    expect(Math.abs(p.position[0])).toBeLessThanOrEqual(4.2);
    expect(p.target[2]).toBeLessThan(p.position[2] - 4);
  });

  it("a side entrance keeps the eye inside the room, offset toward centre", () => {
    const side = { x0: 78, x1: 98, y0: 94.5, y1: 98.5 };
    const p = doorViewPose(side, stage);
    const door = planToWorld(88, side.y1);
    expect(p.position[0]).toBeLessThan(door.x); // toward centre, not out the side wall
    expect(p.position[0]).toBeLessThanOrEqual(4.2);
    expect(p.position[1]).toBeLessThan(3.0);
  });

  it("no listed entrance/stage still enters from the near end", () => {
    const p = doorViewPose(null, null);
    expect(p.position[1]).toBeLessThan(3.0);
    expect(p.position[2]).toBeGreaterThan(5.2);
    expect(p.position[2]).toBeLessThan(6.6);
    expect(p.target[2]).toBeLessThan(p.position[2] - 4);
  });

  it("CameraRig never fit-scales the door eye (authored pose, like seat)", () => {
    const rig = fs.readFileSync(
      path.join(process.cwd(), "src/components/hall3d/CameraRig.tsx"),
      "utf8",
    );
    expect(rig).toContain("return doorViewPose(entrance, stage);");
    expect(rig).not.toContain("fitDistance * 0.8");
  });
});

describe("arrival pull-back — capped distance, not target multiple", () => {
  it("starts a short step behind the door pose, same target", () => {
    const pose = doorViewPose(entrance, stage);
    const start = arrivalStartPose(pose);
    expect(start.target).toEqual(pose.target);
    const pull = Math.hypot(
      start.position[0] - pose.position[0],
      start.position[1] - pose.position[1],
      start.position[2] - pose.position[2],
    );
    expect(pull).toBeGreaterThan(1.2);
    expect(pull).toBeLessThanOrEqual(2.4 + 1e-9);
    expect(start.position[2]).toBeGreaterThan(pose.position[2]); // behind, outside
    expect(start.position[1]).toBeLessThan(4.0); // never the old y≈5.9 fly-in
  });
});

describe("characterisation — sibling viewpoints unchanged", () => {
  it("whole-hall overview and seat pose keep their exact values", () => {
    expect(wholeHallPose()).toEqual({ position: [42, 48, 42], target: [0, 0, 0] });
    const seat = seatViewPose({ x: -3, z: 2 }, stage);
    expect(seat.position).toEqual([-3, 1.25, 3.3]);
    expect(seat.target[2]).toBeLessThan(seat.position[2]);
  });
});
