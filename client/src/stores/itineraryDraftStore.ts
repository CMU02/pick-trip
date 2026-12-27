import { create } from "zustand";

import type { ParsedApiError } from "@/lib/errors";
import { withEmptyDays } from "@/lib/itineraryEdit";
import {
  activeVariantOf,
  applySuggestion,
  openSuggestions,
  suggestionKey,
} from "@/lib/itineraryVariants";
import type { BasketItem } from "@/types/basket";
import type {
  Day,
  ItineraryGenerateRequest,
  ItineraryGenerateResponse,
  ItineraryResponse,
  ItinerarySuggestion,
} from "@/types/itinerary";
import type { Region } from "@/types/region";
import type { CompanionCondition } from "@/types/travel-condition";

export interface DraftRequest {
  region: Region;
  startDate: string;
  nights: number;
  companions: CompanionCondition[];
  options: ItineraryGenerateRequest;
  // 만들 때의 바구니. 저장하면 이 장소들만 바구니에서 뺀다.
  items: BasketItem[];
}

export type DraftPhase =
  | { status: "idle" }
  | { status: "loading" }
  | {
      status: "preview";
      data: ItineraryGenerateResponse;
      error?: ParsedApiError;
    }
  | { status: "loginPreview"; data: ItineraryGenerateResponse }
  | { status: "saving"; data: ItineraryGenerateResponse }
  | { status: "saved"; data: ItineraryResponse }
  | { status: "error"; error: ParsedApiError };

interface ItineraryDraftState {
  phase: DraftPhase;
  request: DraftRequest | null;
  // start와 reset이 올린다. 요청을 보낼 때의 값과 다르면 늦게 온 응답이다.
  turn: number;
  variantIndex: number;
  // 안마다 고친 일정.
  edited: Record<number, Day[]>;
  // 저장한 뒤 고치고 아직 저장하지 않은 일정.
  savedEdit: Day[] | null;
  isSavingChanges: boolean;
  // 받아들였거나 괜찮다고 한 제안.
  closedSuggestions: string[];
  selectedDay: number;
  start: (request: DraftRequest) => number;
  // 차례가 지났으면 버리고 false를 준다.
  finish: (turn: number, phase: DraftPhase) => boolean;
  chooseVariant: (index: number) => void;
  selectDay: (index: number) => void;
  // change는 장소가 없는 날까지 여행 일수만큼 받는다. 저장하는 동안에는 고치지 않는다.
  edit: (change: (days: Day[]) => Day[]) => void;
  acceptSuggestion: (suggestion: ItinerarySuggestion) => void;
  rejectSuggestion: (suggestion: ItinerarySuggestion) => void;
  beginSave: () => { turn: number; data: ItineraryGenerateResponse } | null;
  beginSaveChanges: () => number | null;
  failSaveChanges: (turn: number) => void;
  replaceSaved: (turn: number, data: ItineraryResponse) => boolean;
  reset: () => void;
}

const EMPTY_DAYS: Day[] = [];

const EMPTY_DRAFT = {
  variantIndex: 0,
  edited: {},
  savedEdit: null,
  isSavingChanges: false,
  closedSuggestions: [],
  selectedDay: 0,
};

/** 지금 보일 일정. 고친 것이 있으면 고친 것이다. */
export function draftDays(state: ItineraryDraftState): Day[] {
  const { phase, variantIndex, edited, savedEdit } = state;
  switch (phase.status) {
    case "saved":
      return savedEdit ?? phase.data.days;
    case "preview":
    case "loginPreview":
    case "saving":
      return (
        edited[variantIndex] ?? activeVariantOf(phase.data, variantIndex).days
      );
    default:
      return EMPTY_DAYS;
  }
}

/**
 * 지금 물어볼 순서 바꾸기 제안. 서버는 첫 안의 시각으로만 제안한다. 부를 때마다 새
 * 배열을 주므로 스토어의 selector로 쓰면 끝없이 다시 그린다.
 */
export function draftSuggestions(
  state: ItineraryDraftState,
): ItinerarySuggestion[] {
  const { phase, variantIndex, closedSuggestions } = state;
  if (phase.status !== "preview" && phase.status !== "loginPreview") return [];
  if (variantIndex !== 0) return [];
  return openSuggestions(
    draftDays(state),
    phase.data.suggestions,
    closedSuggestions,
  );
}

// 저장하는 동안 고치면 보낸 일정과 달라지고, 응답이 오면 사라진다.
function editDays(
  state: ItineraryDraftState,
  change: (days: Day[]) => Day[],
): Partial<ItineraryDraftState> {
  const { phase, variantIndex, edited, isSavingChanges } = state;
  const next = (nights: number) =>
    change(withEmptyDays(draftDays(state), nights));
  if (phase.status === "saved") {
    return isSavingChanges ? {} : { savedEdit: next(phase.data.duration) };
  }
  if (phase.status !== "preview" && phase.status !== "loginPreview") return {};
  return { edited: { ...edited, [variantIndex]: next(phase.data.duration) } };
}

/** 만드는 중이거나 만든 일정. 화면을 옮겨도 남고, 새로고침하면 사라진다. */
export const useItineraryDraftStore = create<ItineraryDraftState>(
  (set, get) => ({
    phase: { status: "idle" },
    request: null,
    turn: 0,
    ...EMPTY_DRAFT,

    start: (request) => {
      const turn = get().turn + 1;
      set({ ...EMPTY_DRAFT, phase: { status: "loading" }, request, turn });
      return turn;
    },

    finish: (turn, phase) => {
      if (turn !== get().turn) return false;
      set({ phase });
      return true;
    },

    chooseVariant: (index) => {
      const { phase } = get();
      if (phase.status !== "preview" && phase.status !== "loginPreview") return;
      if (phase.data.variants[index]) set({ variantIndex: index });
    },

    selectDay: (index) => set({ selectedDay: index }),

    edit: (change) => set((state) => editDays(state, change)),

    acceptSuggestion: (suggestion) =>
      set((state) => {
        const key = suggestionKey(suggestion);
        if (!draftSuggestions(state).some((s) => suggestionKey(s) === key)) {
          return state;
        }
        return {
          ...editDays(state, (days) => applySuggestion(days, suggestion)),
          closedSuggestions: [...state.closedSuggestions, key],
        };
      }),

    rejectSuggestion: (suggestion) =>
      set(({ closedSuggestions }) => ({
        closedSuggestions: [...closedSuggestions, suggestionKey(suggestion)],
      })),

    beginSave: () => {
      const { phase, turn } = get();
      if (phase.status !== "preview") return null;
      set({ phase: { status: "saving", data: phase.data } });
      return { turn, data: phase.data };
    },

    beginSaveChanges: () => {
      const { savedEdit, isSavingChanges, turn } = get();
      if (!savedEdit || isSavingChanges) return null;
      set({ isSavingChanges: true });
      return turn;
    },

    failSaveChanges: (turn) => {
      if (turn === get().turn) set({ isSavingChanges: false });
    },

    replaceSaved: (turn, data) => {
      if (turn !== get().turn) return false;
      set({
        phase: { status: "saved", data },
        savedEdit: null,
        isSavingChanges: false,
      });
      return true;
    },

    reset: () =>
      set(({ turn }) => ({
        ...EMPTY_DRAFT,
        phase: { status: "idle" },
        request: null,
        turn: turn + 1,
      })),
  }),
);
