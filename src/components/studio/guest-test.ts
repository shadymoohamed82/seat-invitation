/**
 * Reply-as-guest test — pure state (Design42, hall doc §3.5 S4).
 * The organizer taps through sealed → open → reply exactly as a
 * guest (same renderer in StudioPreview guestTest mode); this
 * machine is the reply half. It records NOTHING: no fetch, no
 * storage, no send — state lives in the component and dies with
 * it. Clearly labelled a test on the surface, always.
 */
export interface GuestTestState {
  phase: "replying" | "accepted" | "declined";
  name: string;
}

export const GUEST_TEST_IDLE: GuestTestState = { phase: "replying", name: "" };

export type GuestTestAction =
  | { type: "name"; name: string }
  | { type: "accept" }
  | { type: "decline" }
  | { type: "reset" };

export function guestTestReply(
  state: GuestTestState,
  action: GuestTestAction,
): GuestTestState {
  switch (action.type) {
    case "name":
      return state.phase === "replying"
        ? { ...state, name: action.name }
        : state;
    case "accept":
      return { ...state, phase: "accepted" };
    case "decline":
      return { ...state, phase: "declined" };
    case "reset":
      return GUEST_TEST_IDLE;
  }
}
