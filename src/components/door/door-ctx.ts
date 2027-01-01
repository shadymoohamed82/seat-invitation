/**
 * Door controller context (row 6): the one object the door-view
 * composer assembles from its state and hands to the controller
 * hooks and section builders in this folder. Shared-layer wiring
 * (components/door) because the boundary checker forbids sibling
 * imports inside a feature (R2) — the ai-panel precedent: feature
 * entry behind its index, composition pieces in shared.
 */
import type { Dispatch, MutableRefObject, RefObject, SetStateAction } from "react";
import type { Dict, Lang } from "@/lib/i18n-core";
import type { OutboxState } from "@/lib/checkin-queue";
import type { WalkinPolicy } from "@/lib/shared/door-rush";
import type {
  DoorGuest, DoorProgress, DoorScanResult, Notice, QueuedGuest, StillOutsideRow,
} from "@/lib/shared/door-types";
import type { SyncReport } from "./DoorRush";

export type Setter<T> = Dispatch<SetStateAction<T>>;

export interface DoorCtx {
  eventId: string;
  dict: Dict;
  lang: Lang;
  eventName: string | null; setEventName: Setter<string | null>;
  eventDate: string | null; setEventDate: Setter<string | null>;
  eventVenueId: string | null | undefined; setEventVenueId: Setter<string | null | undefined>;
  hasSeating: boolean;
  pinSet: boolean; setPinSet: Setter<boolean>;
  doorLocked: boolean; setDoorLocked: Setter<boolean>;
  mealOptions: string[]; setMealOptions: Setter<string[]>;
  mealOptionsAr: string[]; setMealOptionsAr: Setter<string[]>;
  doorMode: "qr" | "name-list"; setDoorMode: Setter<"qr" | "name-list">;
  walkinPolicy: WalkinPolicy; setWalkinPolicy: Setter<WalkinPolicy>;
  // E11: separated-hall labels (names only) + this gate's lane.
  hallSections: { id: "men" | "women"; labelEn: string; labelAr: string }[] | null;
  setHallSections: Setter<{ id: "men" | "women"; labelEn: string; labelAr: string }[] | null>;
  doorSection: "men" | "women" | null; setDoorSection: Setter<"men" | "women" | null>;
  rush: boolean; setRush: Setter<boolean>;
  online: boolean; setOnline: Setter<boolean>;
  syncReport: SyncReport | null; setSyncReport: Setter<SyncReport | null>;
  isNameList: boolean;
  scanOpen: boolean; setScanOpen: Setter<boolean>;
  typeCodeOpen: boolean; setTypeCodeOpen: Setter<boolean>;
  metaError: boolean; setMetaError: Setter<boolean>;
  metaLoading: boolean; setMetaLoading: Setter<boolean>;
  pin: string; setPin: Setter<string>;
  pinInput: string; setPinInput: Setter<string>;
  unlocked: boolean; setUnlocked: Setter<boolean>;
  pinError: string | null; setPinError: Setter<string | null>;
  pinBusy: boolean; setPinBusy: Setter<boolean>;
  progress: DoorProgress | null; setProgress: Setter<DoorProgress | null>;
  showStillOutside: boolean; setShowStillOutside: Setter<boolean>;
  showAllOutside: boolean; setShowAllOutside: Setter<boolean>;
  code: string; setCode: Setter<string>;
  busy: boolean; setBusy: Setter<boolean>;
  result: DoorScanResult | null; setResult: Setter<DoorScanResult | null>;
  queuedCode: string | null; setQueuedCode: Setter<string | null>;
  notice: Notice | null; setNotice: Setter<Notice | null>;
  cameraOn: boolean; setCameraOn: Setter<boolean>;
  cameraError: string | null; setCameraError: Setter<string | null>;
  cameraOpening: boolean; setCameraOpening: Setter<boolean>;
  query: string; setQuery: Setter<string>;
  searching: boolean; setSearching: Setter<boolean>;
  searched: boolean; setSearched: Setter<boolean>;
  searchResults: DoorGuest[]; setSearchResults: Setter<DoorGuest[]>;
  selected: DoorGuest | null; setSelected: Setter<DoorGuest | null>;
  manualBusy: boolean; setManualBusy: Setter<boolean>;
  manualArm: { guestId: string; hostConfirmed: boolean } | null;
  setManualArm: Setter<{ guestId: string; hostConfirmed: boolean } | null>;
  searchInputRef: RefObject<HTMLInputElement | null>;
  outbox: OutboxState | null; setOutbox: Setter<OutboxState | null>;
  pending: number;
  queuedGuest: QueuedGuest | null; setQueuedGuest: Setter<QueuedGuest | null>;
  arrivedList: DoorGuest[]; setArrivedList: Setter<DoorGuest[]>;
  // Finished-history load failure (REC-6 union): an empty list must
  // never read as "nobody arrived" when the fetch actually failed.
  historyError: boolean; retryHistory: () => void;
  finished: boolean;
  jsqrRef: MutableRefObject<typeof import("jsqr").default | null>;
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  streamRef: MutableRefObject<MediaStream | null>;
  scanningRef: MutableRefObject<boolean>;
  scanTimerRef: MutableRefObject<number | null>;
  startingCameraRef: MutableRefObject<boolean>;
  lastScanRef: MutableRefObject<{ code: string; at: number }>;
  // Controller functions (filled by the hooks; sections call them).
  refreshPending: () => void;
  refreshStillOutside: () => Promise<boolean>;
  sync: () => Promise<boolean>;
  tryPin: (candidate: string, silent: boolean) => Promise<boolean>;
  loadMeta: () => Promise<void>;
  stopCamera: () => void;
  startCamera: () => Promise<void>;
  submitCode: (rawCode: string, via?: "qr" | "typed-code") => Promise<void>;
  // Latest-wins card token, shared by scan / typed / invalid-code /
  // manual check-in: claiming supersedes every earlier claim, and
  // the returned check says whether this claim still owns the card.
  claimDoorCard: () => () => boolean;
  searchGuests: () => Promise<void>;
  openGuest: (guestId: string) => Promise<void>;
  manualCheckIn: (guest: DoorGuest, opts?: { hostConfirmed?: boolean }) => Promise<void>;
  recordWalkInAtDoor: (name: string, partySize: number, sectionId?: "men" | "women") => Promise<string>;
  accessLabel: (g: { accessRequest: "entrance" | "step-free" | null }) => string | null;
  partyLine: (g: { guestName: string; partySize: number }) => string | null;
  tableSeat: (g: { tableLabel: string | null; seatLabel: string | null }) => string | null;
  selectedSeat: string | null;
  sortedResults: DoorGuest[];
  sortedOutside: StillOutsideRow[];
  outsideParty: number;
  expected: number;
  arrivedParty: number;
  pct: number;
  nameCollator: (a: string, b: string) => number;
}
