/**
 * Guest journey — confirm / decline / rejoin / change actions
 * (feature-boundaries row 4C split of useInviteFlow).
 *
 * A plain factory, no React state of its own: useInviteFlow owns
 * every useState in its original order and hands the values and
 * setters in. The factory is called on every render, exactly as the
 * hook's inline function declarations were recreated on every
 * render, so each action closure captures the same render's values
 * it always did. Bodies are moved verbatim — same endpoints, same
 * payloads, same step transitions, same S-22 reconcile-on-throw.
 */
import type { Dispatch, SetStateAction } from "react";
import { noticeForCode } from "@/lib/error-ui";
import type { Dict } from "@/lib/i18n-client";
import type { SeatView } from "@/lib/types";
import {
  effectivePartyComing,
  type InviteData,
  type InviteStep,
} from "@/lib/shared/invite-flow-logic";
import type { MapNotice } from "./HallStep";

export interface InviteActionsDeps {
  token: string;
  dict: Dict;
  data: InviteData | null;
  meal: string | null;
  note: string;
  answers: Record<string, string>;
  accessRequest: "entrance" | "step-free" | null;
  partyComing: number | null;
  hasSeats: boolean;
  myHeld: SeatView[];
  myBooked: SeatView[];
  declineArmed: boolean;
  changeSeats: SeatView[];
  changeMeal: string | null;
  load: () => Promise<void>;
  loadData: () => Promise<InviteData | null>;
  applyActionPayload: (invite: unknown) => Promise<InviteData | null>;
  setBusy: Dispatch<SetStateAction<boolean>>;
  setNotice: Dispatch<SetStateAction<MapNotice | null>>;
  setStep: Dispatch<SetStateAction<InviteStep>>;
  setDeclineArmed: Dispatch<SetStateAction<boolean>>;
  setChangeSeats: Dispatch<SetStateAction<SeatView[]>>;
  setChangeMeal: Dispatch<SetStateAction<string | null>>;
  setChangeDone: Dispatch<SetStateAction<string | null>>;
}

export function createInviteActions(deps: InviteActionsDeps) {
  const {
    token,
    dict,
    data,
    meal,
    note,
    answers,
    accessRequest,
    partyComing,
    hasSeats,
    myHeld,
    myBooked,
    declineArmed,
    changeSeats,
    changeMeal,
    load,
    loadData,
    applyActionPayload,
    setBusy,
    setNotice,
    setStep,
    setDeclineArmed,
    setChangeSeats,
    setChangeMeal,
    setChangeDone,
  } = deps;

  async function confirm() {
    // Phase 3 (M3): the meal is required only when the event HAS
    // meals. A seatless, meal-less guest confirms with meal null —
    // the server already accepts meal: null (confirm/route.ts).
    if (!meal && data && data.event.mealOptions.length > 0) return;
    if (!data) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/invite/${token}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          meal,
          note: note.trim() || null,
          // v2.5 (A4): the host's custom questions, answered here.
          answers: Object.keys(answers).length > 0 ? answers : undefined,
          accessRequest: accessRequest ?? undefined,
          // v2.5 (A2): fewer coming than invited — the server shrinks
          // the party to this count in the same transaction. When the
          // guest never touches the selector, the held count is the
          // declaration (they held exactly the seats they need).
          // Phase 3 (M3): a seatless guest holds no seats by design
          // — the covered count is the FULL party, so no shortfall
          // is declared (the held count 0 would otherwise send
          // partyComing 0, which the route refuses with min(1)).
          partyComing: effectivePartyComing(
            partyComing,
            hasSeats ? myHeld.length + myBooked.length : data.guest.partySize,
            data.guest.partySize,
          ),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice(noticeForCode(dict, d.code, res.status));
        await load();
        if (d.code === "NO_VALID_HOLD" || d.code === "SEAT_UNAVAILABLE") {
          setStep("map");
        }
        return;
      }
      // S-22: the confirm response carries the fresh payload — apply
      // it instead of the follow-up GET (one round trip saved).
      const applied = await applyActionPayload(d.invite);
      if (!applied) return; // load-failed screen owns it; meal kept
      setStep("card");
    } catch {
      // S-22 (keep-alive loss mode, S-21): the confirm POST threw —
      // no response was received, so the booking may have committed
      // with the response lost. NEVER re-POST a confirm blindly. One
      // idempotent GET reconciles: a CONFIRMED guest is derived to
      // the entry card by the payload; if the GET fails too, loadData
      // shows the load-failed screen and the guest stays on confirm
      // with their meal choice intact.
      const next = await loadData();
      if (
        next &&
        (next.guest.status === "CONFIRMED" || next.guest.status === "ARRIVED")
      ) {
        setStep("card");
      }
    } finally {
      setBusy(false);
    }
  }

  async function decline() {
    // v2.5 (B): the first tap only arms the decline — the guest sees
    // "Are you sure?" with a way back. The second tap declines.
    if (!declineArmed) {
      setDeclineArmed(true);
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/invite/${token}/decline`, { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || d.declined !== true) {
        // Wave 6 (K2): the old code ignored the response and moved to
        // the "declined" step even when the decline had failed — the
        // guest believed they had declined while the host still
        // counted them as coming. A failure now shows the shared
        // notice and the guest stays on the current step; the reload
        // is what corrects the step if the server DID decline and
        // only the response was lost.
        setNotice(noticeForCode(dict, d.code, res.ok ? 0 : res.status));
        await load();
        return;
      }
      await load();
      setStep("declined");
    } catch {
      // Offline / the request never reached the server — the guest is
      // NOT declined; say so and stay put instead of crashing the tap.
      setNotice(noticeForCode(dict, undefined, 0));
    } finally {
      setBusy(false);
      setDeclineArmed(false);
    }
  }

  async function rejoin() {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/invite/${token}/rejoin`, { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.guest || typeof d.guest !== "object") {
        // Wave 6 (K2): same bug class as decline — the old code
        // ignored the response and moved back to the "invite" step
        // even when the rejoin had failed, so the guest believed they
        // were coming back while the host still counted them as
        // declined. A failure now shows the shared notice and the
        // guest stays on the declined step.
        setNotice(noticeForCode(dict, d.code, res.ok ? 0 : res.status));
        await load();
        return;
      }
      await load();
      setStep("invite");
    } catch {
      // Offline / the request never reached the server — the guest is
      // still declined; say so and stay put instead of crashing the tap.
      setNotice(noticeForCode(dict, undefined, 0));
    } finally {
      setBusy(false);
    }
  }

  function toggleChangeSeat(seat: SeatView) {
    setChangeDone(null);
    setNotice(null);
    setChangeSeats((prev) => {
      if (prev.some((x) => x.id === seat.id)) {
        return prev.filter((x) => x.id !== seat.id);
      }
      if (prev.length >= (data?.guest.partySize ?? 1)) return prev;
      return [...prev, seat];
    });
  }

  async function submitChange() {
    if (!data) return;
    // Meal-only change: no new seats, just the meal.
    const seatIds = changeSeats.map((x) => x.id);
    if (seatIds.length === 0 && !changeMeal) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/invite/${token}/change`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seatIds, meal: changeMeal }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(d.seats)) {
        // Selection + meal preserved for the retry.
        setNotice(noticeForCode(dict, d.code, res.ok ? 0 : res.status));
        await load();
        return;
      }
      setChangeDone(seatIds.length > 0 ? dict.changeDone : dict.changeMealDone);
      setChangeSeats([]);
      setChangeMeal(null);
      await load();
      setStep("card");
    } catch {
      // Offline / the request never reached the server — the change
      // did NOT happen; say so and stay put (selection + meal kept
      // for the retry), like decline/rejoin. The old try/finally
      // threw unhandled and showed the guest nothing (REC-6 union).
      setNotice(noticeForCode(dict, undefined, 0));
    } finally {
      setBusy(false);
    }
  }

  function startSeatChange() {
    setChangeSeats([]);
    setChangeMeal(data?.guest.meal ?? null);
    setChangeDone(null);
    setNotice(null);
    setStep("change-map");
  }

  function startMealChange() {
    setChangeSeats([]);
    setChangeMeal(data?.guest.meal ?? null);
    setChangeDone(null);
    setNotice(null);
    setStep("change-meal");
  }

  return {
    confirm,
    decline,
    rejoin,
    toggleChangeSeat,
    submitChange,
    startSeatChange,
    startMealChange,
  };
}
